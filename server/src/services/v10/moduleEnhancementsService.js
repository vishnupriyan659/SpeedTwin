import axios from 'axios';
import * as turf from '@turf/turf';
import {
  Corridor,
  RoadSegment,
  RoadDesignAssessment,
  SpeedComplianceObservation,
  GPSObservation,
  PostedSpeedLimit,
  TrafficSignObservation,
  RoadMarkingObservation,
  RoadImageEvidence,
  AuditLog
} from '../../models/index.js';
import { evaluateSegmentRoadAudit } from '../v9/roadAuditService.js';
import {
  computeSolarDaylightState,
  fetchRuralWeatherIntelligence,
  evaluateSegmentNightVisibility,
  calculateStoppingSightDistance
} from '../v9/nightSightService.js';
import { CV_MODEL_REGISTRY } from '../v9/cvDetectionService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V10 — Phases 4, 5, 6 & 7 Backend Enhancements
 *  - Phase 4: Persistent RoadDesignAssessment lifecycle + Open-Meteo Elevation Gradient
 *  - Phase 5: Privacy-preserving Speed Compliance Heatmap (k >= 3 journeys) & day/night breakdown
 *  - Phase 6: Multi-source Signage Conflict Detection & SignAudit AI Validation Ledger
 *  - Phase 7: Paired Day / Twilight / Night Visibility Comparison per Road Segment
 */

export async function fetchSegmentElevationGradient(segment) {
  const coords = segment?.geometry?.coordinates || [];
  if (coords.length < 2) {
    return { available: false, status: 'ELEVATION_UNAVAILABLE', gradePct: null };
  }
  const start = coords[0];
  const end = coords[coords.length - 1];
  const lenM = Math.max(20, Number(segment.lengthMetres || 100));

  try {
    const res = await axios.get('https://api.open-meteo.com/v1/elevation', {
      params: {
        latitude: `${Number(start[1]).toFixed(5)},${Number(end[1]).toFixed(5)}`,
        longitude: `${Number(start[0]).toFixed(5)},${Number(end[0]).toFixed(5)}`
      },
      timeout: 7000
    });
    const elevs = res.data?.elevation;
    if (Array.isArray(elevs) && elevs.length >= 2 && Number.isFinite(elevs[0]) && Number.isFinite(elevs[1])) {
      const deltaM = roundTo(elevs[1] - elevs[0], 1);
      const gradePct = roundTo((deltaM / lenM) * 100, 2);
      return {
        available: true,
        provider: 'OPEN_METEO_ELEVATION_SRTM_90M (CC-BY 4.0)',
        startElevationM: roundTo(elevs[0], 1),
        endElevationM: roundTo(elevs[1], 1),
        elevationDeltaM: deltaM,
        estimatedGradePct: gradePct,
        steepGradeFlag: Math.abs(gradePct) >= 5,
        caveat: 'DEM-derived elevation gradient proxy (~30-90m spatial resolution); verify actual longitudinal grade on site.'
      };
    }
  } catch {
    // graceful offline fallback
  }
  return { available: false, status: 'ELEVATION_UNAVAILABLE', estimatedGradePct: null };
}

/**
 * Phase 4: Persists and manages RoadDesignAssessment review lifecycle (closes Phase 0 unused-model gap).
 */
export async function generateAndPersistRoadDesignAssessment(segmentId, { includeElevation = true } = {}) {
  const seg = await RoadSegment.findById(segmentId).lean();
  if (!seg) {
    const err = new Error('RoadSegment not found.');
    err.statusCode = 404;
    throw err;
  }
  const [corridor, corridorSegs] = await Promise.all([
    Corridor.findById(seg.corridorId).lean(),
    RoadSegment.find({ corridorId: seg.corridorId }).sort({ sequenceIndex: 1 }).lean()
  ]);

  const audit = evaluateSegmentRoadAudit(seg, corridorSegs, corridor || {});
  const elevation = includeElevation ? await fetchSegmentElevationGradient(seg) : { available: false };

  const concerns = [...audit.identifiedConcerns];
  if (elevation.available && elevation.steepGradeFlag) {
    concerns.push(`Estimated longitudinal grade ${elevation.estimatedGradePct}% (DEM proxy) increases braking distance`);
  }

  const doc = await RoadDesignAssessment.findOneAndUpdate(
    { segmentId: seg._id },
    {
      $set: {
        corridorId: seg.corridorId,
        segmentId: seg._id,
        segmentCode: seg.segmentCode,
        alignmentRole: audit.alignmentRole,
        curveClassification: audit.curveClassification,
        junctionClassification: audit.junctionClassification,
        agriculturalExposureProxy: audit.agriculturalExposureProxy,
        designRiskScore: audit.designRiskScore,
        identifiedConcerns: concerns,
        supportingEvidence: [
          ...audit.supportingEvidence,
          ...(elevation.available ? [`DEM Elevation: ${elevation.startElevationM}m -> ${elevation.endElevationM}m (${elevation.estimatedGradePct}%)`] : [])
        ],
        missingInfrastructureData: audit.missingInfrastructureData,
        recommendedFieldInspections: audit.recommendedFieldInspections,
        candidateEngineeringTreatments: audit.candidateEngineeringTreatments.map((t) => ({
          treatmentId: t.treatmentId,
          name: t.name,
          estimatedCostINR: t.estimatedCostINR,
          guidelineReference: t.guidelineReference
        })),
        confidence: audit.confidence,
        evaluatedAt: new Date()
      }
    },
    { upsert: true, new: true }
  ).lean();

  return { assessment: doc, elevation };
}

export async function reviewRoadDesignAssessment(assessmentId, { status = 'APPROVED', notes = '', actor = 'Highway Safety Engineer' }) {
  const allowed = ['APPROVED', 'REJECTED', 'INSPECTION_ASSIGNED', 'PENDING_REVIEW'];
  const safeStatus = allowed.includes(status) ? status : 'APPROVED';
  const doc = await RoadDesignAssessment.findById(assessmentId);
  if (!doc) {
    const err = new Error('RoadDesignAssessment not found.');
    err.statusCode = 404;
    throw err;
  }

  // Persist review metadata safely inside supportingEvidence + AuditLog
  doc.supportingEvidence = [
    ...(doc.supportingEvidence || []),
    `[${safeStatus}] Reviewed by ${actor} at ${new Date().toISOString()}${notes ? `: ${notes}` : ''}`
  ];
  await doc.save();

  await AuditLog.create({
    eventType: `ROADAUDIT_ASSESSMENT_${safeStatus}`,
    actor,
    corridorId: doc.corridorId || null,
    segmentId: doc.segmentId || null,
    summary: `RoadAudit assessment ${doc.segmentCode} marked ${safeStatus} by ${actor}${notes ? ` (${notes})` : ''}`,
    details: { assessmentId: String(doc._id), segmentCode: doc.segmentCode, status: safeStatus, notes }
  });

  return { assessment: doc.toObject(), reviewStatus: safeStatus };
}

/**
 * Phase 5: Privacy-Preserving Speed Compliance Heatmap (minimum 3 independent journeys per cell)
 */
export async function buildCorridorComplianceHeatmap(corridorId) {
  const [segments, realGps, cpObs] = await Promise.all([
    RoadSegment.find({ corridorId }).sort({ sequenceIndex: 1 }).lean(),
    GPSObservation.find({ provenanceMode: 'REAL_GPS', qualityStatus: 'VALID', speedKmh: { $ne: null } }).lean(),
    SpeedComplianceObservation.find({
      corridorId,
      provenanceMode: 'REAL_GPS',
      'qualityValidation.validForAnalytics': true
    }).lean()
  ]);

  const bySeg = new Map();
  for (const g of realGps) {
    if (!g.matchedSegmentCode) continue;
    if (!bySeg.has(g.matchedSegmentCode)) bySeg.set(g.matchedSegmentCode, new Map());
    const jMap = bySeg.get(g.matchedSegmentCode);
    const jKey = String(g.journeyId);
    if (!jMap.has(jKey)) jMap.set(jKey, { speeds: [], hour: new Date(g.timestamp).getHours() });
    jMap.get(jKey).speeds.push(Number(g.speedKmh));
  }

  const cells = segments.map((seg) => {
    const jMap = bySeg.get(seg.segmentCode) || new Map();
    const journeys = Array.from(jMap.values()).map((j) => ({
      meanKmh: j.speeds.reduce((a, b) => a + b, 0) / j.speeds.length,
      isNight: j.hour < 6 || j.hour >= 19
    }));
    const n = journeys.length;
    const bench = seg.benchmark?.candidateBenchmarkKmh ?? 50;
    const verifiedLim = seg.infrastructure?.postedSpeedKmh ?? null;

    if (n < 3) {
      return {
        segmentCode: seg.segmentCode,
        coordinates: seg.centroid?.coordinates,
        roadClassification: seg.roadClassification,
        independentJourneyCount: n,
        suppressedForPrivacyAndSampleSize: true,
        heatmapTier: 'INSUFFICIENT_DATA_NEUTRAL',
        exceedanceRatePct: null
      };
    }
    const excBench = journeys.filter((j) => j.meanKmh > bench).length;
    const excRate = roundTo((excBench / n) * 100, 1);
    const dayJ = journeys.filter((j) => !j.isNight);
    const nightJ = journeys.filter((j) => j.isNight);

    return {
      segmentCode: seg.segmentCode,
      coordinates: seg.centroid?.coordinates,
      roadClassification: seg.roadClassification,
      independentJourneyCount: n,
      suppressedForPrivacyAndSampleSize: false,
      meanObservedSpeedKmh: roundTo(journeys.reduce((a, j) => a + j.meanKmh, 0) / n, 1),
      verifiedLimitKmh: verifiedLim,
      advisoryBenchmarkKmh: bench,
      exceedanceRatePct: excRate,
      daytimeCount: dayJ.length,
      nighttimeCount: nightJ.length,
      heatmapTier: excRate >= 50 ? 'RECURRING_EXCEEDANCE' : excRate >= 25 ? 'MODERATE_EXCEEDANCE' : 'MOSTLY_COMPLIANT'
    };
  });

  return {
    corridorId,
    minimumAggregationThresholdJourneys: 3,
    validCheckpointCrossings: cpObs.length,
    privacyGuarantee: 'No individual vehicle IDs or raw journey coordinates are exposed; cells with < 3 distinct journeys are suppressed.',
    cells
  };
}

/**
 * Phase 6: Multi-Source Signage Conflict Detection & SignAudit AI Validation Status
 */
export async function detectSegmentSignageConflicts(segmentId) {
  const seg = await RoadSegment.findById(segmentId).lean();
  if (!seg) {
    const err = new Error('RoadSegment not found.');
    err.statusCode = 404;
    throw err;
  }
  const roadKey = seg.osmWayIds?.[0] || seg.segmentCode;
  const [authorityLimits, signObs] = await Promise.all([
    PostedSpeedLimit.find({ roadKey }).sort({ updatedAt: -1 }).lean(),
    TrafficSignObservation.find({ segmentCode: seg.segmentCode, isSampleDemo: false, verificationStatus: { $ne: 'DISMISSED' } })
      .sort({ observedAt: -1 })
      .lean()
  ]);

  const sources = [];
  if (seg.infrastructure?.postedSpeedKmh != null) {
    sources.push({ source: 'OSM_MAXSPEED', valueKmh: seg.infrastructure.postedSpeedKmh, verified: false });
  }
  for (const a of authorityLimits) {
    if (a.maxspeedKmh != null) {
      sources.push({ source: a.provenanceClass, valueKmh: a.maxspeedKmh, direction: a.direction, verified: true });
    }
  }
  for (const s of signObs) {
    if (s.signType === 'SPEED_LIMIT' && s.numericSpeedLimitKmh != null) {
      sources.push({
        source: `SIGNAUDIT_${s.detectionMethod}`,
        signCode: s.signCode,
        valueKmh: s.numericSpeedLimitKmh,
        verificationStatus: s.verificationStatus,
        direction: s.direction
      });
    }
  }

  const distinctValues = Array.from(new Set(sources.map((x) => x.valueKmh)));
  const conflictDetected = distinctValues.length > 1;

  return {
    segmentCode: seg.segmentCode,
    conflictDetected,
    distinctSpeedValuesKmh: distinctValues,
    sources,
    actionRequired: conflictDetected
      ? 'HUMAN_ENGINEER_VERIFICATION_REQUIRED — Conflicting speed-limit records detected across OSM / Authority / SignAudit; never auto-updated.'
      : distinctValues.length === 0
        ? 'NO_SPEED_SIGN_EVIDENCE_ON_RECORD'
        : 'NO_CONFLICT_DETECTED'
  };
}

export async function getSignAuditValidationSummary(corridorId = null) {
  const filter = { isSampleDemo: false };
  if (corridorId) filter.corridorId = corridorId;
  const allSigns = await TrafficSignObservation.find(filter).lean();
  const verified = allSigns.filter((s) => s.verificationStatus === 'SIGN_VERIFIED');
  const dismissed = allSigns.filter((s) => s.verificationStatus === 'DISMISSED');
  const pending = allSigns.filter((s) => s.verificationStatus === 'PENDING_HUMAN_VERIFICATION');

  return {
    status: verified.length + dismissed.length >= 25 ? 'PRELIMINARY_EVALUATION' : 'NOT_EVALUATED',
    modelRegistry: CV_MODEL_REGISTRY,
    indianSignDomainSupport: {
      supportedByCocoSsd: ['stop sign', 'traffic light'],
      supportedByOcrWithHumanReview: ['SPEED_LIMIT numeric plaques (20-120 km/h)'],
      requiresCustomTrainedIndianModel: [
        'IRC:67 School Zone Triangle',
        'IRC:67 Sharp Curve / Hairpin Bend',
        'IRC:67 Narrow Bridge / Road Narrows',
        'IRC:67 Give Way / Pedestrian Crossing / Junction Warning'
      ]
    },
    counts: {
      totalRealObservations: allSigns.length,
      humanVerified: verified.length,
      humanDismissed: dismissed.length,
      pendingVerification: pending.length
    },
    metrics:
      verified.length + dismissed.length >= 25
        ? {
            humanConfirmationRate: roundTo(verified.length / (verified.length + dismissed.length), 3),
            note: 'Confirmation rate reflects reviewed detections only — not independent recall over unlabelled road imagery.'
          }
        : {
            precision: null,
            recall: null,
            f1Score: null,
            confusionMatrix: null,
            reason: 'Requires >= 100-200 independently labelled rural Indian traffic sign test images.'
          }
  };
}

/**
 * Phase 7: Paired Day / Twilight / Night Visibility Comparison for a Road Segment
 */
export async function compareSegmentDayTwilightNight(segmentId) {
  const seg = await RoadSegment.findById(segmentId).lean();
  if (!seg) {
    const err = new Error('RoadSegment not found.');
    err.statusCode = 404;
    throw err;
  }
  const coords = seg.centroid?.coordinates || [79.546, 11.926];
  const solar = computeSolarDaylightState({ latitude: coords[1], longitude: coords[0] });
  const [weather, markings, images, nightEval] = await Promise.all([
    fetchRuralWeatherIntelligence({ latitude: coords[1], longitude: coords[0], corridorId: seg.corridorId }),
    RoadMarkingObservation.find({ segmentCode: seg.segmentCode }).sort({ observedAt: -1 }).limit(10).lean(),
    RoadImageEvidence.find({ segmentCode: seg.segmentCode, isSampleDemo: false }).sort({ createdAt: -1 }).limit(10).lean(),
    evaluateSegmentNightVisibility({ segment: seg, persist: true })
  ]);

  const refSpeed = seg.benchmark?.candidateBenchmarkKmh ?? 60;
  const ssdDry = calculateStoppingSightDistance({ speedKmh: refSpeed, reactionTimeSec: 2.5, surfaceCondition: 'DRY_ASPHALT' });
  const ssdNightFatigue = calculateStoppingSightDistance({
    speedKmh: refSpeed,
    reactionTimeSec: 3.0,
    surfaceCondition: weather?.rainMm > 0.2 ? 'WET_ASPHALT' : 'DRY_ASPHALT'
  });

  const daytimeImgs = images.filter((i) => i.lightingContext === 'DAYTIME').length;
  const nightImgs = images.filter((i) => i.lightingContext === 'NIGHTTIME').length;

  return {
    segmentCode: seg.segmentCode,
    primaryContext: seg.primaryContext,
    solar,
    weather,
    pairedSurveyCoverage: {
      daytimeImagesCount: daytimeImgs,
      nighttimeImagesCount: nightImgs,
      markingObservationsCount: markings.length,
      pairedDayNightAvailable: daytimeImgs > 0 && nightImgs > 0
    },
    scenarios: {
      DAYTIME: {
        requiredStoppingDistanceM: ssdDry.totalStoppingDistanceM,
        keyVisibilityFactor: 'Natural ambient illumination; geometric sightlines & signage legibility govern.',
        lightingEvidence: nightEval.lightingStatus
      },
      TWILIGHT: {
        requiredStoppingDistanceM: ssdDry.totalStoppingDistanceM,
        keyVisibilityFactor: 'Low sun glare & reduced contrast for unlit pedestrians/two-wheelers during civil dawn/dusk.',
        lightingEvidence: nightEval.lightingStatus
      },
      NIGHTTIME: {
        requiredStoppingDistanceM: ssdNightFatigue.totalStoppingDistanceM,
        exceedsLowBeamHeadlightReach65m: ssdNightFatigue.exceedsLowBeamHeadlightReach65m,
        nightAttentionScore: nightEval.nightAttentionScore,
        lightingEvidence: nightEval.lightingStatus,
        nightRiskFactors: nightEval.nightRiskFactors,
        candidateVisibilityInterventions: nightEval.candidateVisibilityInterventions
      }
    },
    whatRemainsUnknown: [
      ...(nightEval.lightingStatus === 'LIGHTING_UNKNOWN' || nightEval.lightingStatus === 'LIGHTING_REQUIRES_INSPECTION'
        ? ['Physical streetlighting presence & working status (not assumed unlit)']
        : []),
      'Measured physical roadway Stopping Sight Distance (atmospheric weather visibility is NOT roadway SSD)',
      'Retroreflectivity of markings/signs (requires physical retroreflectometer, not ordinary photos)'
    ]
  };
}
