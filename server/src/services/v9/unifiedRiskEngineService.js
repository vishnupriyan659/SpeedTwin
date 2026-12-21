import {
  Corridor,
  RoadSegment,
  EvidenceRecord,
  RiskAssessment,
  UncertaintyResult,
  VerificationTask,
  RoadSurvey,
  RoadImageEvidence,
  TrafficSignObservation,
  SignageAudit,
  SpeedComplianceStatistics,
  HistoricalCrashRecord,
  TransitionZone
} from '../../models/index.js';
import { loadCountryPack } from '../../config/countryPack.js';
import { fetchTrafficFlowForPoint } from '../chennai/trafficProviderService.js';
import { recommendSegmentInterventions } from '../interventions/interventionService.js';
import { optimiseCorridorBudget } from '../optimisation/budgetOptimiserService.js';
import {
  buildSegmentSpeedIntelligence,
  generateContinuousSpeedZones,
  generateAndPersistTransitionZones,
  getRuralTrafficCoverageAudit
} from './speedIntelligenceService.js';
import { evaluateSegmentRoadAudit } from './roadAuditService.js';
import { evaluateSpeedComplianceAlert } from './speedGuardService.js';
import { runCorridorSignageGapAudit } from './signAuditService.js';
import {
  computeSolarDaylightState,
  fetchRuralWeatherIntelligence,
  evaluateSegmentNightVisibility
} from './nightSightService.js';
import { clamp, roundTo } from '../../utils/stats.js';

/**
 * SECTION 11 & 10 — UNIFIED 5-MODULE RURAL ROAD RISK ENGINE
 *
 * Integrates:
 *  A. Speed Intelligence (Module 1)
 *  B. RoadAudit Infrastructure & Design (Module 2)
 *  C. SpeedGuard Compliance & Checkpoints (Module 3)
 *  D. SignAudit AI Inventory & Gap Screening (Module 4)
 *  E. NightSight Solar, Weather, Lighting & SSD (Module 5)
 *  F. Weather & Historical Crash Supporting Evidence
 *
 * De-correlation Guarantee:
 *  Base VRU & Open-Highway Dual Risk (`dualRiskService.js`) already accounts for settlement
 *  building density, curvature, and junctions ONCE. Module contributions add ONLY orthogonal
 *  incremental evidence (observed speeding non-compliance, degraded/unobserved critical signage,
 *  unlit nighttime visibility deficit when active, wet/fog friction deficit, and verified
 *  historical crash corroboration) — NEVER double-counting settlement exposure!
 */

export async function buildUnifiedSegmentAssessment(
  segmentId,
  {
    daylightScenario = 'ACTUAL', // ACTUAL | DAYTIME | TWILIGHT | NIGHTTIME
    probeLiveTraffic = true
  } = {}
) {
  const segment = await RoadSegment.findById(segmentId).lean();
  if (!segment) {
    const err = new Error('RoadSegment not found.');
    err.statusCode = 404;
    throw err;
  }

  const [
    corridor,
    allSegments,
    baseRisk,
    baseUnc,
    evidenceRecords,
    verificationTasks,
    surveys,
    images,
    signs,
    signAuditDoc,
    complianceStat,
    crashes
  ] = await Promise.all([
    Corridor.findById(segment.corridorId).lean(),
    RoadSegment.find({ corridorId: segment.corridorId }).sort({ sequenceIndex: 1 }).lean(),
    segment.latestRiskId ? RiskAssessment.findById(segment.latestRiskId).lean() : null,
    segment.latestUncertaintyId ? UncertaintyResult.findById(segment.latestUncertaintyId).lean() : null,
    EvidenceRecord.find({ segmentId: segment._id }).lean(),
    VerificationTask.find({ segmentId: segment._id, status: 'PENDING' }).lean(),
    RoadSurvey.find({ segmentCode: segment.segmentCode }).sort({ surveyDate: -1 }).limit(10).lean(),
    RoadImageEvidence.find({ segmentCode: segment.segmentCode, isSampleDemo: false }).sort({ capturedAt: -1 }).limit(10).lean(),
    TrafficSignObservation.find({ segmentCode: segment.segmentCode, isSampleDemo: false }).sort({ observedAt: -1 }).lean(),
    SignageAudit.findOne({ segmentCode: segment.segmentCode }).lean(),
    SpeedComplianceStatistics.findOne({ segmentCode: segment.segmentCode }).lean(),
    HistoricalCrashRecord.find({ segmentCode: segment.segmentCode, provenanceStatus: { $ne: 'SYNTHETIC_DEMO' } }).lean()
  ]);

  const countryPack = loadCountryPack(corridor?.countryPack || 'india');
  const coord = segment.centroid?.coordinates || [79.546, 11.926];

  // Solar + Weather + Optional Live Traffic
  const solar = computeSolarDaylightState({ latitude: coord[1], longitude: coord[0] });
  const effectiveLightingPhase =
    daylightScenario && daylightScenario !== 'ACTUAL' ? daylightScenario : solar.actualCondition;
  const isScenarioOverride = Boolean(daylightScenario && daylightScenario !== 'ACTUAL');

  const [weather, liveTraffic] = await Promise.all([
    fetchRuralWeatherIntelligence({
      latitude: coord[1],
      longitude: coord[0],
      corridorId: segment.corridorId
    }),
    probeLiveTraffic
      ? fetchTrafficFlowForPoint({
          lat: coord[1],
          lng: coord[0],
          roadKey: segment.osmWayIds?.[0] || segment.segmentCode,
          roadName: segment.highwayName || segment.segmentCode,
          roadClass: segment.roadClassification
        })
      : Promise.resolve({ available: false, status: 'LIVE_TRAFFIC_UNAVAILABLE' })
  ]);

  // Module 2: RoadAudit
  const roadAudit = evaluateSegmentRoadAudit(segment, allSegments, corridor || {}, countryPack);

  // Module 4: SignAudit summary for this segment
  const signGapLabel = signAuditDoc?.auditLabel || (signs.length > 0 ? 'SIGN_CONDITION_REVIEW' : 'SIGN_NOT_OBSERVED');

  // Module 5: NightSight
  const osmFeatures = corridor?.spatialContextCache?.osmFeatures || {};
  const streetLamps = osmFeatures.streetLamps || [];
  const nearbyLamps = streetLamps.filter(
    (l) => Math.hypot((l.coordinates?.[0] || 0) - coord[0], (l.coordinates?.[1] || 0) - coord[1]) < 0.0006
  ).length;
  const nightSight = await evaluateSegmentNightVisibility({
    segment,
    nearbyStreetLampsCount: nearbyLamps,
    weather,
    signGapStatus: signGapLabel,
    persist: true
  });

  // Module 1: Speed Intelligence (6 separated categories)
  const speedIntel = await buildSegmentSpeedIntelligence({
    segment,
    liveTraffic,
    daylightCondition: effectiveLightingPhase,
    weather,
    nightAssessment: nightSight,
    historicalCrashCount: crashes.length
  });

  // Orthogonal De-Correlated Risk Fusion (avoids counting settlement density twice!)
  const basePriorityScore = segment.quickSummary?.safetyPriorityScore ?? 40;
  const incrementalFactors = [];
  let orthogonalDelta = 0;

  if (complianceStat?.sufficientCoverage && complianceStat.recurringSpeedingObserved) {
    orthogonalDelta += 7;
    incrementalFactors.push(
      `SpeedGuard: Recurring volunteer GPS speeding (${complianceStat.pctJourneysExceedingBenchmark}% above benchmark across ${complianceStat.independentJourneyCount} journeys)`
    );
  }

  if (signGapLabel === 'POSSIBLE_SIGNAGE_GAP' || signGapLabel === 'SIGN_CONDITION_REVIEW') {
    orthogonalDelta += 4;
    incrementalFactors.push(`SignAudit: ${signGapLabel} requires signage verification/maintenance`);
  }

  if (
    (effectiveLightingPhase === 'NIGHTTIME' || effectiveLightingPhase === 'TWILIGHT') &&
    nightSight.nightAttentionScore >= 50 &&
    nightSight.lightingStatus !== 'LIGHTING_CONFIRMED'
  ) {
    orthogonalDelta += 6;
    incrementalFactors.push(
      `NightSight (${effectiveLightingPhase}${isScenarioOverride ? ' SCENARIO' : ''}): Unverified/absent lighting at curve/junction/settlement`
    );
  }

  if (weather?.rainMm > 0.3 || weather?.fogIndicator) {
    orthogonalDelta += 4;
    incrementalFactors.push('Weather: Wet pavement / fog stopping-distance friction reduction');
  }

  if (crashes.length > 0) {
    orthogonalDelta += Math.min(8, crashes.length * 4);
    incrementalFactors.push(`Historical Crash Intelligence: ${crashes.length} geolocated crash/blackspot record(s)`);
  }

  const unifiedPriorityScore = roundTo(clamp(basePriorityScore + orthogonalDelta, 0, 100), 1);

  // Preserve selective decision logic (insufficient evidence -> VERIFY_FIRST / CANNOT_ASSESS, never proof of safety!)
  const completeness = segment.quickSummary?.evidenceCompleteness ?? 0.4;
  let unifiedDecision = segment.quickSummary?.decisionClass || 'VERIFY_FIRST';
  if (completeness < 0.22) {
    unifiedDecision = 'CANNOT_ASSESS';
  } else if (completeness < 0.42) {
    unifiedDecision = 'VERIFY_FIRST';
  } else if (unifiedPriorityScore >= 58) {
    unifiedDecision = 'PRIORITY_REVIEW';
  } else if (unifiedPriorityScore >= 40) {
    unifiedDecision = 'VERIFY_FIRST';
  }

  // Categorized Interventions across all 5 PS1 Focus Areas
  const allInterventions = recommendSegmentInterventions(segment, countryPack);
  const byPs1 = {
    speedManagement: allInterventions.filter(
      (t) => t.ps1FocusArea === 'SPEED_MANAGEMENT' || t.category === 'Speed Transition Management'
    ),
    roadDesign: allInterventions.filter((t) =>
      ['Pedestrian Separation', 'VRU Crossing Facility', 'Cross-Section & Recovery', 'Head-On & Conflict Separation', 'Roadside Forgiveness', 'Intersection Safety', 'Access & Friction Control'].includes(t.category)
    ),
    lowCostEnforcement: allInterventions.filter((t) => t.ps1FocusArea === 'LOW_COST_ENFORCEMENT'),
    signage: allInterventions.filter(
      (t) => t.ps1FocusArea === 'SIGNAGE' || t.category === 'Traffic Control & Warning'
    ),
    nightVisibility: allInterventions.filter(
      (t) => t.ps1FocusArea === 'NIGHT_VISIBILITY' || t.category === 'Delineation & Guidance'
    )
  };

  // Primary & Secondary Safety Concerns
  const allConcerns = [
    ...roadAudit.identifiedConcerns,
    ...incrementalFactors,
    ...(nightSight.nightRiskFactors || []).slice(0, 2)
  ];
  const primaryConcern =
    allConcerns[0] ||
    (completeness < 0.45
      ? 'Incomplete infrastructure & operating-speed evidence — field verification required before clearing.'
      : 'Routine rural highway monitoring context.');

  return {
    segment,
    corridor: corridor ? { _id: corridor._id, name: corridor.name, highwayRef: corridor.highwayRef, slug: corridor.slug } : null,
    daylightContext: {
      ...solar,
      effectiveCondition: effectiveLightingPhase,
      isHypotheticalScenario: isScenarioOverride
    },
    weather,
    unifiedAssessment: {
      unifiedPriorityScore,
      basePriorityScore,
      orthogonalModuleDelta: orthogonalDelta,
      decisionClass: unifiedDecision,
      vruRiskScore: segment.quickSummary?.vruRisk ?? 0,
      openHighwayRiskScore: segment.quickSummary?.openHighwayRisk ?? 0,
      evidenceCompletenessPct: Math.round(completeness * 100),
      confidenceScore: segment.quickSummary?.confidenceScore ?? 0.4,
      uncertaintyInterval: [
        segment.quickSummary?.uncertaintyLower ?? null,
        segment.quickSummary?.uncertaintyUpper ?? null
      ],
      primaryConcern,
      secondaryConcerns: allConcerns.slice(1, 6),
      decorrelationNote:
        'Settlement density, curvature, and junctions are scored once in Dual Risk; modules add only orthogonal compliance, sign-condition, night-illumination, weather, and crash corroboration.',
      recommendedDriverAssistance: buildDriverAdvisorySummary(segment, speedIntel, nightSight, effectiveLightingPhase),
      enforcementRecommendation:
        completeness < 0.42
          ? 'Targeted speed survey & infrastructure verification prior to patrol deployment'
          : unifiedPriorityScore >= 55
            ? 'High-priority mobile speed-advisory patrol & virtual checkpoint monitoring'
            : 'Periodic compliance sampling'
    },
    tabs: {
      speedIntelligence: speedIntel,
      roadDesign: {
        ...roadAudit,
        surveys,
        images
      },
      speedCompliance: {
        statistics: complianceStat || {
          sufficientCoverage: false,
          independentJourneyCount: 0,
          coverageNote: 'Insufficient consented REAL_GPS journeys (< 3 vehicles) — shown neutral.'
        },
        sampleAlertCheck: evaluateSpeedComplianceAlert({
          currentSpeedKmh:
            segment.speedEstimate?.centralEstimateKmh ??
            (speedIntel.categories.candidateSafetyBenchmark.valueKmh + 8),
          verifiedPostedLimitKmh: speedIntel.categories.verifiedLegalPostedSpeedLimit.valueKmh,
          advisoryBenchmarkKmh: speedIntel.categories.candidateSafetyBenchmark.valueKmh
        })
      },
      signage: {
        auditLabel: signGapLabel,
        auditDetails: signAuditDoc || null,
        observedSigns: signs,
        surveyImagesCount: images.length
      },
      nightVisibility: nightSight
    },
    historicalCrashes: crashes,
    evidenceRecords,
    verificationTasks,
    interventionsByPs1: byPs1,
    allRecommendedInterventions: allInterventions
  };
}

/**
 * Builds complete 5-Layer Rural Command Centre Corridor Overview Bundle
 */
export async function buildRuralCommandCentreBundle(corridorId, { daylightScenario = 'ACTUAL' } = {}) {
  const corridor = corridorId
    ? await Corridor.findById(corridorId).lean()
    : await Corridor.findOne({ slug: /nh332|villupuram|koliyanur/i }).lean() ||
      (await Corridor.findOne().lean());

  if (!corridor) throw new Error('No rural pilot corridor found.');

  const [
    segments,
    transitionsExisting,
    complianceStats,
    signs,
    signAuditsExisting,
    crashes,
    surveys
  ] = await Promise.all([
    RoadSegment.find({ corridorId: corridor._id }).sort({ sequenceIndex: 1 }).lean(),
    TransitionZone.find({ corridorId: corridor._id }).lean(),
    SpeedComplianceStatistics.find({ corridorId: corridor._id }).lean(),
    TrafficSignObservation.find({ corridorId: corridor._id, isSampleDemo: false }).lean(),
    SignageAudit.find({ corridorId: corridor._id }).lean(),
    HistoricalCrashRecord.find({ corridorId: corridor._id, provenanceStatus: { $ne: 'SYNTHETIC_DEMO' } }).lean(),
    RoadSurvey.find({ corridorId: corridor._id }).lean()
  ]);

  const countryPack = loadCountryPack(corridor.countryPack || 'india');
  const centerCoord = segments[Math.floor(segments.length / 2)]?.centroid?.coordinates || [79.546, 11.926];

  const [solar, weather, trafficAudit] = await Promise.all([
    Promise.resolve(computeSolarDaylightState({ latitude: centerCoord[1], longitude: centerCoord[0] })),
    fetchRuralWeatherIntelligence({ latitude: centerCoord[1], longitude: centerCoord[0], corridorId: corridor._id }),
    getRuralTrafficCoverageAudit({ liveProbeSample: false, segments })
  ]);

  const effectiveCondition =
    daylightScenario && daylightScenario !== 'ACTUAL' ? daylightScenario : solar.actualCondition;

  const continuousSpeedZones = generateContinuousSpeedZones(segments);
  const transitionZones =
    transitionsExisting.length > 0
      ? transitionsExisting
      : await generateAndPersistTransitionZones(corridor._id, segments);

  const signAudits =
    signAuditsExisting.length === segments.length
      ? signAuditsExisting
      : (await runCorridorSignageGapAudit(corridor._id)).audits;

  const compBySeg = new Map(complianceStats.map((c) => [c.segmentCode, c]));
  const signAuditBySeg = new Map(signAudits.map((a) => [a.segmentCode, a]));
  const crashBySeg = new Map();
  for (const cr of crashes) {
    if (cr.segmentCode) crashBySeg.set(cr.segmentCode, (crashBySeg.get(cr.segmentCode) || 0) + 1);
  }

  // Enrich segments with lightweight 5-layer attributes for immediate map-first GIS rendering
  const enrichedSegments = await Promise.all(
    segments.map(async (seg) => {
      const ra = evaluateSegmentRoadAudit(seg, segments, corridor, countryPack);
      const sa = signAuditBySeg.get(seg.segmentCode);
      const cs = compBySeg.get(seg.segmentCode);
      const nv = await evaluateSegmentNightVisibility({
        segment: seg,
        weather,
        signGapStatus: sa?.auditLabel || 'INSUFFICIENT_SURVEY_COVERAGE',
        persist: false
      });

      return {
        ...seg,
        v9Layers: {
          alignmentRole: ra.alignmentRole,
          designRiskScore: ra.designRiskScore,
          curveClassification: ra.curveClassification,
          junctionClassification: ra.junctionClassification,
          complianceState: cs?.sufficientCoverage
            ? cs.recurringSpeedingObserved
              ? 'RECURRING_SPEEDING'
              : 'COMPLIANT'
            : 'INSUFFICIENT_DATA_NEUTRAL',
          v85ObservedKmh: cs?.v85ObservedSpeedKmh ?? null,
          signageAuditLabel: sa?.auditLabel || 'INSUFFICIENT_SURVEY_COVERAGE',
          lightingStatus: nv.lightingStatus,
          nightAttentionScore: nv.nightAttentionScore,
          historicalCrashCount: crashBySeg.get(seg.segmentCode) || 0
        }
      };
    })
  );

  // Integrated 5-PS1 Budget Preview (e.g. ₹40 Lakhs default screening preview)
  const budgetPreview = optimiseCorridorBudget({
    segments,
    budgetINR: 4000000,
    countryPack
  });

  return {
    pilotTitle: 'VILLUPURAM RURAL ROAD SAFETY COMMAND CENTRE',
    tagline: 'Detect the Risk. Adapt the Speed. Prevent the Crash.',
    corridor,
    daylightContext: {
      ...solar,
      effectiveCondition,
      isHypotheticalScenario: Boolean(daylightScenario && daylightScenario !== 'ACTUAL')
    },
    weather,
    ruralTrafficCoverage: trafficAudit,
    summaryMetrics: {
      totalLengthKm: corridor.totalLengthKm,
      segmentCount: segments.length,
      continuousZonesCount: continuousSpeedZones.length,
      transitionZonesCount: transitionZones.length,
      sharpCurvesCount: enrichedSegments.filter((s) => s.v9Layers.curveClassification !== 'TANGENT_OR_GENTLE').length,
      junctionSegmentsCount: enrichedSegments.filter((s) => s.v9Layers.junctionClassification !== 'NO_MAPPED_JUNCTION').length,
      observedSignsCount: signs.length,
      nightInspectionSegmentsCount: enrichedSegments.filter((s) => s.v9Layers.nightAttentionScore >= 45).length,
      fieldSurveysCount: surveys.length,
      historicalCrashesCount: crashes.length,
      evidenceCompletenessPct: Math.round((corridor.coverageSummary?.overallCompleteness || 0) * 100)
    },
    segments: enrichedSegments,
    continuousSpeedZones,
    transitionZones,
    observedSigns: signs,
    historicalCrashes: crashes,
    poiOverlays: corridor.spatialContextCache?.osmFeatures || {},
    integratedBudgetPreview: budgetPreview
  };
}

function buildDriverAdvisorySummary(segment, speedIntel, nightSight, lightingPhase) {
  const bench = speedIntel.categories.candidateSafetyBenchmark.valueKmh;
  const ctx = segment.contexts || [];
  const parts = [`Advisory safety benchmark ${bench} km/h`];
  if (ctx.includes('school_zone')) parts.push('School zone pedestrian caution');
  else if (ctx.includes('village_core') || ctx.includes('village_entrance')) parts.push('Rural village habitation entry');
  if (ctx.includes('sharp_curve')) parts.push('Sharp curve ahead');
  if ((lightingPhase === 'NIGHTTIME' || lightingPhase === 'TWILIGHT') && nightSight.nightAttentionScore >= 45) {
    parts.push(`Night visibility caution (${nightSight.lightingStatus})`);
  }
  return parts.join(' · ');
}
