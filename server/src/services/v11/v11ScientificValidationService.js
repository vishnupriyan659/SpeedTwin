import { execSync } from 'child_process';
import {
  Corridor,
  RoadSegment,
  ScientificEvidenceObservation,
  PostedSpeedLimit,
  FieldSpeedObservation,
  SpeedObservation,
  RoadSurvey,
  RoadDesignAssessment,
  SpeedComplianceObservation,
  TrafficSignObservation,
  RoadImageEvidence,
  RoadMarkingObservation,
  HistoricalCrashRecord,
  InterventionTracker,
  EffectivenessKnowledgeBase,
  AdaptiveModelCandidate,
  ModelConfiguration,
  ValidationResult
} from '../../models/index.js';
import { env } from '../../config/env.js';
import { loadCountryPack } from '../../config/countryPack.js';
import { calculateStoppingSightDistance } from '../v9/nightSightService.js';
import { CV_MODEL_REGISTRY } from '../v9/cvDetectionService.js';
import { buildComprehensiveValidationReport } from '../v10/comprehensiveValidationService.js';
import { detectModelDriftStatus } from '../v10/selfLearningDigitalTwinService.js';
import {
  STATISTICAL_ENGINE_VERSION,
  computeStatisticalSummary,
  computeRegressionMetrics,
  computeClassificationMetrics,
  computeCharacterErrorRate,
  computeBoxIoU,
  computeDetectionAveragePrecision,
  computeDifferenceInDifferences
} from './statisticalEvaluationService.js';
import {
  VALIDATION_METHODOLOGY_VERSION,
  DOMAIN_EVIDENCE_REQUIREMENTS,
  AUTHORITATIVE_REFERENCES,
  filterEmpiricalObservations,
  determineEvaluationStatus
} from './validationMethodologyService.js';
import {
  runOperatingSpeedBaselineComparison,
  runHazardScreeningBaselineComparison,
  runBudgetBaselineComparison,
  runHazardWarningBaselineComparison,
  runExtendedUncertaintySensitivityAnalysis
} from './baselineAndUncertaintyService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V11 — Seven-Domain Scientific Validation Orchestrator
 *
 * Strictly separates SOFTWARE TEST RESULTS, SIMULATION RESULTS, EMPIRICAL FIELD RESULTS,
 * and PROPOSED FUTURE EVALUATION. Never fabricates metrics or merges distinct speed categories.
 */

export const V11_VALIDATION_ALGORITHM_VERSION = 'speedtwin-v11.1.0-scientific-validation';
export const V11_DATASET_VERSION = 'tn-rural-corridors-osm-2026-12+v11-field-schema-1.0';

function getGitCommitSafe() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: env.ROOT_DIR, encoding: 'utf8' }).trim();
  } catch {
    return 'UNAVAILABLE';
  }
}

function buildStandardEnvelope({
  domain,
  evaluationStatus,
  resultCategory = 'EMPIRICAL_FIELD_RESULTS',
  metricDefinitions = {},
  sampleSize = 0,
  eligibleObservations = 0,
  excludedObservations = 0,
  exclusionReasons = {},
  dataSources = [],
  baselineComparison = null,
  confidenceIntervals = null,
  limitations = [],
  recommendedNextAction = '',
  details = {}
}) {
  return {
    domain,
    evaluationStatus,
    resultCategory,
    certificationStatus: 'RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED',
    metricDefinitions,
    sampleSize,
    eligibleObservations,
    excludedObservations,
    exclusionReasons,
    dataSources: Array.from(new Set(dataSources.filter(Boolean))),
    calculatedAt: new Date().toISOString(),
    datasetVersion: V11_DATASET_VERSION,
    algorithmVersion: V11_VALIDATION_ALGORITHM_VERSION,
    statisticalEngineVersion: STATISTICAL_ENGINE_VERSION,
    methodologyVersion: VALIDATION_METHODOLOGY_VERSION,
    baselineComparison,
    confidenceIntervals,
    limitations,
    recommendedNextAction,
    ...details
  };
}

/**
 * INNOVATION 1 — SPEED INTELLIGENCE VALIDATION
 * Strictly separates all 6 speed categories and evaluates A (Operating Speed), B (Posted Limits),
 * C (Safety Benchmark Engineering Assessment), and D (Hazard Warning Evaluation).
 */
export async function evaluateSpeedIntelligenceDomain({ corridorId = null, seed = 2027 } = {}) {
  const segFilter = corridorId ? { corridorId } : {};
  const obsFilter = {
    domain: { $in: ['SPEED_INTELLIGENCE', 'HAZARD_WARNING'] },
    ...(corridorId ? { corridorId } : {})
  };

  const [segments, sciObs, fieldObs, spotObs, postedAuthority] = await Promise.all([
    RoadSegment.find(segFilter).lean(),
    ScientificEvidenceObservation.find(obsFilter).lean(),
    FieldSpeedObservation.find({ acceptedForValidation: true, ...(corridorId ? { corridorId } : {}) }).lean(),
    SpeedObservation.find({ provenanceStatus: 'OBSERVED', acceptedForAnalysis: true, ...(corridorId ? { corridorId } : {}) }).lean(),
    PostedSpeedLimit.find().lean()
  ]);

  const segByCode = new Map(segments.map((s) => [s.segmentCode, s]));
  const segById = new Map(segments.map((s) => [String(s._id), s]));
  const filtered = filterEmpiricalObservations(sciObs);

  // Separate observations cleanly by type
  const opSpeedObs = filtered.eligible.filter((o) =>
    ['OPERATING_SPEED', 'GPS_OBSERVATION'].includes(o.observationType)
  );
  const postedLimitObs = filtered.eligible.filter((o) => o.observationType === 'POSTED_SPEED_LIMIT');
  const warningObs = filtered.eligible.filter((o) => o.observationType === 'HAZARD_WARNING_EVENT');

  // --- A. OPERATING SPEED PREDICTION ---
  const speedPairs = [];
  const dataSources = [];
  const distinctGroups = new Set();
  const coveredSegments = new Set();

  for (const o of opSpeedObs) {
    const seg = segById.get(String(o.segmentId)) || segByCode.get(o.stableSegmentCode);
    const observed = Number(o.measurementValue);
    const predicted =
      o.structuredPayload?.predictedSpeedKmh != null
        ? Number(o.structuredPayload.predictedSpeedKmh)
        : seg?.speedEstimate?.centralEstimateKmh ?? seg?.benchmark?.candidateBenchmarkKmh ?? null;
    if (Number.isFinite(observed) && Number.isFinite(predicted)) {
      const grp = o.journeyId || o.observationId;
      distinctGroups.add(grp);
      if (seg?.segmentCode || o.stableSegmentCode) coveredSegments.add(seg?.segmentCode || o.stableSegmentCode);
      dataSources.push(o.dataSource);
      speedPairs.push({
        predicted,
        observed,
        groupId: grp,
        roadType: seg?.roadClassification || 'unknown',
        isSchoolZone: (seg?.contexts || []).includes('school_zone') ? 'SCHOOL_ZONE' : 'NON_SCHOOL',
        isCurve: (seg?.contexts || []).includes('sharp_curve') ? 'SHARP_CURVE' : 'NON_CURVE',
        dayNight: o.dayNightCondition || 'UNKNOWN'
      });
    }
  }

  for (const fo of fieldObs) {
    const seg = segById.get(String(fo.segmentId)) || segByCode.get(fo.segmentCode);
    const observed = Number(fo.manualReferenceSpeedKmh ?? fo.observedSpeedKmh);
    const predicted = seg?.speedEstimate?.centralEstimateKmh ?? seg?.benchmark?.candidateBenchmarkKmh ?? null;
    if (Number.isFinite(observed) && Number.isFinite(predicted)) {
      distinctGroups.add(String(fo.journeyId));
      if (seg?.segmentCode) coveredSegments.add(seg.segmentCode);
      dataSources.push(fo.sourceType);
      speedPairs.push({
        predicted,
        observed,
        groupId: String(fo.journeyId),
        roadType: seg?.roadClassification || 'unknown',
        isSchoolZone: (seg?.contexts || []).includes('school_zone') ? 'SCHOOL_ZONE' : 'NON_SCHOOL',
        isCurve: (seg?.contexts || []).includes('sharp_curve') ? 'SHARP_CURVE' : 'NON_CURVE',
        dayNight: fo.daylightCondition || 'UNKNOWN'
      });
    }
  }

  for (const sp of spotObs) {
    const seg = segById.get(String(sp.segmentId));
    const observed = Number(sp.speedKmh);
    const predicted = seg?.speedEstimate?.centralEstimateKmh ?? seg?.benchmark?.candidateBenchmarkKmh ?? null;
    if (Number.isFinite(observed) && Number.isFinite(predicted)) {
      distinctGroups.add(`SPOT-${sp._id}`);
      if (seg?.segmentCode) coveredSegments.add(seg.segmentCode);
      dataSources.push('SPEED_OBSERVATION_OBSERVED');
      speedPairs.push({
        predicted,
        observed,
        groupId: `SPOT-${sp._id}`,
        roadType: seg?.roadClassification || 'unknown',
        isSchoolZone: (seg?.contexts || []).includes('school_zone') ? 'SCHOOL_ZONE' : 'NON_SCHOOL',
        isCurve: (seg?.contexts || []).includes('sharp_curve') ? 'SHARP_CURVE' : 'NON_CURVE',
        dayNight: 'UNKNOWN'
      });
    }
  }

  const overallSpeedMetrics = computeRegressionMetrics(speedPairs, { seed });
  const stratifyBy = (key) => {
    const map = new Map();
    for (const p of speedPairs) {
      const k = p[key] || 'UNKNOWN';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(p);
    }
    const out = {};
    for (const [k, arr] of map.entries()) out[k] = computeRegressionMetrics(arr, { seed });
    return out;
  };

  // --- B. POSTED SPEED LIMIT VERIFICATION ---
  const totalSegs = segments.length;
  const osmKnownCount = segments.filter((s) => s.infrastructure?.postedSpeedKmh != null).length;
  let exactMatches = 0;
  let incorrectMatches = 0;
  let conflictingEvidenceCount = 0;
  let verifiedPostedChecks = 0;

  const authByRoadKey = new Map();
  for (const a of postedAuthority) {
    if (a.maxspeedKmh != null) authByRoadKey.set(a.roadKey, a.maxspeedKmh);
  }

  for (const o of postedLimitObs) {
    const seg = segById.get(String(o.segmentId)) || segByCode.get(o.stableSegmentCode);
    const verifiedVal = Number(o.measurementValue);
    if (!Number.isFinite(verifiedVal)) continue;
    verifiedPostedChecks += 1;
    const mappedOsm = seg?.infrastructure?.postedSpeedKmh ?? null;
    if (mappedOsm != null) {
      if (Math.abs(mappedOsm - verifiedVal) < 0.5) exactMatches += 1;
      else {
        incorrectMatches += 1;
        conflictingEvidenceCount += 1;
      }
    }
  }

  const postedSpeedLimitVerification = {
    corridorSegmentsTotal: totalSegs,
    osmSpeedTagCoveragePct: totalSegs > 0 ? roundTo((osmKnownCount / totalSegs) * 100, 2) : null,
    unknownOsmLimitRatePct: totalSegs > 0 ? roundTo(((totalSegs - osmKnownCount) / totalSegs) * 100, 2) : null,
    verifiedGroundTruthChecks: verifiedPostedChecks,
    exactMatchRate: verifiedPostedChecks > 0 ? roundTo(exactMatches / verifiedPostedChecks, 4) : null,
    incorrectLimitRate: verifiedPostedChecks > 0 ? roundTo(incorrectMatches / verifiedPostedChecks, 4) : null,
    conflictingEvidenceCount,
    authorityRecordsOnFile: authByRoadKey.size,
    reason: verifiedPostedChecks === 0 ? 'NO_INDEPENDENT_VERIFIED_POSTED_LIMIT_SURVEYS' : null
  };

  // --- C. SAFETY BENCHMARK ENGINEERING ASSESSMENT ---
  const benchmarksPresent = segments.filter((s) => s.benchmark?.candidateBenchmarkKmh != null);
  const benchmarkConstraintViolations = benchmarksPresent.filter(
    (s) => s.benchmark.candidateBenchmarkKmh < 20 || s.benchmark.candidateBenchmarkKmh > 100
  ).length;
  const expertBenchmarkPairs = filtered.eligible
    .filter((o) => o.structuredPayload?.expertSafeBenchmarkKmh != null)
    .map((o) => {
      const seg = segById.get(String(o.segmentId)) || segByCode.get(o.stableSegmentCode);
      return {
        predicted: seg?.benchmark?.candidateBenchmarkKmh ?? null,
        observed: Number(o.structuredPayload.expertSafeBenchmarkKmh)
      };
    });
  const safetyBenchmarkAssessment = {
    segmentsWithExperimentalBenchmark: benchmarksPresent.length,
    evidenceCompletenessMean:
      segments.length > 0
        ? roundTo(
            segments.reduce((s, x) => s + (x.quickSummary?.evidenceCompleteness ?? 0), 0) / segments.length,
            3
          )
        : null,
    constraintViolationsCount: benchmarkConstraintViolations,
    expertAssessmentComparison: computeRegressionMetrics(expertBenchmarkPairs, { seed }),
    authoritativeReferences: [
      AUTHORITATIVE_REFERENCES.WHO_MANAGING_SPEED,
      AUTHORITATIVE_REFERENCES.IRC_99_TRAFFIC_CALMING,
      AUTHORITATIVE_REFERENCES.MORTH_SO_1522E
    ],
    governanceNotice:
      'Observed traffic speed is NEVER treated as proof that a speed is safe, and experimental safety benchmarks are NEVER legally enforceable speed limits.'
  };

  // --- D. HAZARD WARNING EVALUATION ---
  const warningPairs = [];
  const leadTimes = [];
  const warningDistances = [];
  let wrongRoadMatches = 0;
  let repeatedWarnings = 0;

  for (const o of warningObs) {
    const p = o.structuredPayload || {};
    warningPairs.push({
      predicted: String(Boolean(p.warningTriggered)),
      actual: String(Boolean(p.hazardActualPresent))
    });
    if (Number.isFinite(Number(p.warningLeadTimeSec))) leadTimes.push(Number(p.warningLeadTimeSec));
    if (Number.isFinite(Number(p.warningDistanceM))) warningDistances.push(Number(p.warningDistanceM));
    if (p.wrongRoadMatched === true) wrongRoadMatches += 1;
    if (Number(p.repeatedWarningCount) > 1) repeatedWarnings += Number(p.repeatedWarningCount) - 1;
  }
  const warningClassification = computeClassificationMetrics(warningPairs, { positiveLabel: 'true' });

  const [speedBaselines, warningBaselines] = await Promise.all([
    runOperatingSpeedBaselineComparison({ corridorId, seed }),
    runHazardWarningBaselineComparison({ corridorId })
  ]);

  const statusAssessment = determineEvaluationStatus({
    domain: 'SPEED_INTELLIGENCE',
    eligibleCount: speedPairs.length,
    independentGroupCount: distinctGroups.size,
    coveredSegmentsCount: coveredSegments.size
  });

  return buildStandardEnvelope({
    domain: 'SPEED_INTELLIGENCE',
    evaluationStatus: statusAssessment.status,
    sampleSize: speedPairs.length,
    eligibleObservations: speedPairs.length + verifiedPostedChecks + warningObs.length,
    excludedObservations: filtered.excludedCount,
    exclusionReasons: filtered.exclusionReasons,
    dataSources,
    baselineComparison: {
      operatingSpeedBaselines: speedBaselines,
      hazardWarningBaselines: warningBaselines
    },
    confidenceIntervals: {
      maeCi95Kmh: overallSpeedMetrics.maeCi95,
      bootstrapMaeCi95Kmh: overallSpeedMetrics.bootstrapMaeCi95,
      biasCi95Kmh: overallSpeedMetrics.biasCi95
    },
    metricDefinitions: {
      mae: 'Mean Absolute Error (km/h) = mean(|pred - obs|)',
      rmse: 'Root Mean Square Error (km/h) = sqrt(mean((pred - obs)^2))',
      meanSignedErrorBias: 'Mean Signed Error (km/h) = mean(pred - obs); positive = over-prediction',
      rSquared: 'Coefficient of determination; null when observed variance is 0 or n < 2'
    },
    limitations: [
      ...statusAssessment.shortfalls,
      'Six distinct speed concepts (vehicle GPS speed, observed traffic speed, verified posted legal limit, OSM maxspeed tag, predicted operating speed, experimental safety benchmark) are strictly segregated and never merged.'
    ],
    recommendedNextAction:
      statusAssessment.status === 'EVALUATED'
        ? 'Maintain temporal drift monitoring and independent peer audit.'
        : 'Collect >= 15 independent rural spot-speed / consented GNSS journeys across >= 10 segments on NH-332 and SH-58 using v11_speed_intelligence_template.csv.',
    details: {
      sixCategorySpeedSeparationSchema: [
        'vehicleGpsSpeed',
        'observedTrafficSpeed',
        'verifiedPostedLegalLimit',
        'osmSpeedTag',
        'predictedOperatingSpeed',
        'experimentalSafetyBenchmark'
      ],
      operatingSpeedPrediction: {
        overall: overallSpeedMetrics,
        breakdowns: {
          byRoadType: stratifyBy('roadType'),
          bySchoolZone: stratifyBy('isSchoolZone'),
          byCurve: stratifyBy('isCurve'),
          byDayNight: stratifyBy('dayNight')
        }
      },
      postedSpeedLimitVerification,
      safetyBenchmarkAssessment,
      hazardWarningEvaluation: {
        sampleSize: warningObs.length,
        classification: warningClassification,
        incorrectRoadMatchingCount: wrongRoadMatches,
        incorrectRoadMatchingRate: warningObs.length > 0 ? roundTo(wrongRoadMatches / warningObs.length, 4) : null,
        repeatedUnnecessaryWarningsCount: repeatedWarnings,
        warningLeadTimeSecStats: computeStatisticalSummary(leadTimes),
        warningDistanceMStats: computeStatisticalSummary(warningDistances)
      },
      evidenceRequirements: statusAssessment.requirements
    }
  });
}

/**
 * INNOVATION 2 — ROADAUDIT VALIDATION
 */
export async function evaluateRoadAuditDomain({ corridorId = null } = {}) {
  const segFilter = corridorId ? { corridorId } : {};
  const [segments, sciObs, legacySurveys, assessments] = await Promise.all([
    RoadSegment.find(segFilter).lean(),
    ScientificEvidenceObservation.find({
      domain: 'ROAD_AUDIT',
      ...(corridorId ? { corridorId } : {})
    }).lean(),
    RoadSurvey.find({ provenanceStatus: 'FIELD_VERIFIED', ...(corridorId ? { corridorId } : {}) }).lean(),
    RoadDesignAssessment.find(segFilter).lean()
  ]);

  const filtered = filterEmpiricalObservations(sciObs);
  const segByCode = new Map(segments.map((s) => [s.segmentCode, s]));

  const curvePairs = [];
  const junctionPairs = [];
  const schoolPairs = [];
  const pedPairs = [];
  const lanePairs = [];
  const widthSurveyed = [];
  const gradientPairs = [];
  const segmentComparisonReports = [];
  const coveredSegments = new Set();

  let adjudicationPending = 0;
  let reviewerDisagreements = 0;
  for (const o of sciObs) {
    if (o.verificationStatus === 'ADJUDICATION_REQUIRED') adjudicationPending += 1;
    if ((o.adjudicationHistory || []).some((h) => h.decision === 'FLAGGED_DISAGREEMENT')) {
      reviewerDisagreements += 1;
    }
  }

  for (const o of filtered.eligible) {
    const seg = segByCode.get(o.stableSegmentCode);
    if (!seg) continue;
    coveredSegments.add(seg.segmentCode);
    const p = o.structuredPayload || {};
    const ctxs = seg.contexts || [];

    if (p.measuredCurveRadiusM != null && Number.isFinite(Number(p.measuredCurveRadiusM))) {
      const actualSharp = Number(p.measuredCurveRadiusM) <= 250;
      const predSharp = ctxs.includes('sharp_curve');
      curvePairs.push({ predicted: String(predSharp), actual: String(actualSharp) });
    }
    if (p.junctionPresent !== undefined && p.junctionPresent !== '') {
      const actualJ = p.junctionPresent === true || String(p.junctionPresent).toLowerCase() === 'true';
      junctionPairs.push({ predicted: String(ctxs.includes('junction')), actual: String(actualJ) });
    }
    if (p.schoolZonePresent !== undefined && p.schoolZonePresent !== '') {
      const actualS = p.schoolZonePresent === true || String(p.schoolZonePresent).toLowerCase() === 'true';
      schoolPairs.push({ predicted: String(ctxs.includes('school_zone')), actual: String(actualS) });
    }
    if (p.pedestrianSeparation && p.pedestrianSeparation !== 'UNKNOWN') {
      pedPairs.push({
        predicted: String(seg.infrastructure?.pedestrianSeparation || 'UNKNOWN'),
        actual: String(p.pedestrianSeparation)
      });
    }
    if (p.laneCount != null && Number.isFinite(Number(p.laneCount)) && seg.infrastructure?.laneCount != null) {
      lanePairs.push({ predicted: Number(seg.infrastructure.laneCount), observed: Number(p.laneCount) });
    }
    if (p.carriagewayWidthM != null && Number.isFinite(Number(p.carriagewayWidthM))) {
      widthSurveyed.push(Number(p.carriagewayWidthM));
    }
    if (p.measuredGradePct != null && Number.isFinite(Number(p.measuredGradePct))) {
      // Compare against DEM proxy ONLY if explicitly tagged as DEM proxy; never label DEM proxy as surveyed grade!
      gradientPairs.push({
        observedMeasuredGradePct: Number(p.measuredGradePct),
        segmentCode: seg.segmentCode
      });
    }

    segmentComparisonReports.push({
      segmentCode: seg.segmentCode,
      observationId: o.observationId,
      automated: {
        mapDerivedCurvatureDegPer100m: seg.contextualFeatures?.curvatureDegPer100m ?? null,
        mapDerivedEstimatedCurveRadiusM: seg.contextualFeatures?.estimatedCurveRadiusM ?? null,
        mapDerivedJunctionCount75m: seg.contextualFeatures?.junctionCount75m ?? null,
        mapDerivedLaneCount: seg.infrastructure?.laneCount ?? null,
        mapDerivedPedestrianSeparation: seg.infrastructure?.pedestrianSeparation ?? 'UNKNOWN',
        mapDerivedSchoolZone: ctxs.includes('school_zone')
      },
      surveyedGroundTruth: {
        measuredCarriagewayWidthM: p.carriagewayWidthM ?? null,
        measuredLaneCount: p.laneCount ?? null,
        measuredCurveRadiusM: p.measuredCurveRadiusM ?? null,
        measuredGradePct: p.measuredGradePct ?? null,
        junctionPresent: p.junctionPresent ?? null,
        schoolZonePresent: p.schoolZonePresent ?? null,
        pedestrianSeparation: p.pedestrianSeparation ?? null,
        roadsideHazardLevel: p.roadsideHazardLevel ?? null
      }
    });
  }

  const totalEligible = filtered.eligibleCount + legacySurveys.length;
  const statusAssessment = determineEvaluationStatus({
    domain: 'ROAD_AUDIT',
    eligibleCount: totalEligible,
    independentGroupCount: coveredSegments.size + legacySurveys.length,
    coveredSegmentsCount: coveredSegments.size + legacySurveys.length,
    hasConflictingOrAnomalousResults: adjudicationPending > 0
  });

  const baselineComp = await runHazardScreeningBaselineComparison({ corridorId });

  return buildStandardEnvelope({
    domain: 'ROAD_AUDIT',
    evaluationStatus: statusAssessment.status,
    sampleSize: totalEligible,
    eligibleObservations: totalEligible,
    excludedObservations: filtered.excludedCount,
    exclusionReasons: filtered.exclusionReasons,
    dataSources: filtered.eligible.map((o) => o.dataSource),
    baselineComparison: baselineComp,
    confidenceIntervals: {
      surveyedCarriagewayWidthMCi95: computeStatisticalSummary(widthSurveyed).ci95
    },
    metricDefinitions: {
      classification: 'Binary/multiclass Precision, Recall, F1, Specificity, Balanced Accuracy',
      laneCountError: 'MAE/RMSE comparing OSM mapped laneCount against physically surveyed lane count'
    },
    limitations: [
      ...statusAssessment.shortfalls,
      'Terrain elevation derived from Open-Meteo SRTM DEM is strictly classified as TERRAIN_ELEVATION_PROXY and NEVER treated as a physically surveyed road gradient.',
      'OSM centreline geometry, unknown width, and unmapped shoulders are separated from physical tape/laser survey records.'
    ],
    recommendedNextAction:
      'Perform physical tape/laser carriageway width, shoulder, curve radius, and gradient verification across >= 30 segments using v11_roadaudit_geometry_template.csv.',
    details: {
      attributeProvenanceSeparation: {
        surveyedGeometryCount: filtered.eligibleCount + legacySurveys.length,
        mapDerivedSegmentsCount: segments.length,
        persistedDesignAssessmentsCount: assessments.length,
        terrainElevationProxyNotice: 'DEM elevation proxies are excluded from surveyed gradient claims.'
      },
      metrics: {
        curveIdentification: computeClassificationMetrics(curvePairs, { positiveLabel: 'true' }),
        junctionIdentification: computeClassificationMetrics(junctionPairs, { positiveLabel: 'true' }),
        schoolZonePresence: computeClassificationMetrics(schoolPairs, { positiveLabel: 'true' }),
        pedestrianInfrastructure: computeClassificationMetrics(pedPairs),
        laneCountRegression: computeRegressionMetrics(lanePairs),
        surveyedCarriagewayWidthM: computeStatisticalSummary(widthSurveyed),
        verifiedGradientSamplesCount: gradientPairs.length
      },
      reviewerGovernance: {
        adjudicationRequiredCount: adjudicationPending,
        reviewerDisagreementsLogged: reviewerDisagreements
      },
      segmentSurveyComparisonReports: segmentComparisonReports.slice(0, 50),
      evidenceRequirements: statusAssessment.requirements
    }
  });
}

/**
 * INNOVATION 3 — SPEEDGUARD VALIDATION
 * Enforces strict suppression of enforcement claims when posted legal limits or references are unverified!
 */
export async function evaluateSpeedGuardDomain({ corridorId = null, seed = 2027 } = {}) {
  const segFilter = corridorId ? { corridorId } : {};
  const [segments, sciObs, cpObs] = await Promise.all([
    RoadSegment.find(segFilter).lean(),
    ScientificEvidenceObservation.find({
      domain: 'SPEED_GUARD',
      ...(corridorId ? { corridorId } : {})
    }).lean(),
    SpeedComplianceObservation.find({
      provenanceMode: 'REAL_GPS',
      'qualityValidation.validForAnalytics': true,
      ...(corridorId ? { corridorId } : {})
    }).lean()
  ]);

  const filtered = filterEmpiricalObservations(sciObs);
  const segByCode = new Map(segments.map((s) => [s.segmentCode, s]));

  const speedingPairs = [];
  const validSpeeds = [];
  const validGroupIds = [];
  const distinctGroups = new Set();
  const coveredSegments = new Set();
  let suppressedUnverifiedLimitCount = 0;

  for (const o of filtered.eligible) {
    const p = o.structuredPayload || {};
    const verifiedLimit = p.verifiedPostedLimitKmh != null ? Number(p.verifiedPostedLimitKmh) : null;
    const measuredSpeed = o.measurementValue != null ? Number(o.measurementValue) : null;
    const referenceSpeed = p.referenceSpeedKmh != null ? Number(p.referenceSpeedKmh) : null;

    if (!Number.isFinite(verifiedLimit) || !Number.isFinite(measuredSpeed) || !Number.isFinite(referenceSpeed)) {
      suppressedUnverifiedLimitCount += 1;
      continue;
    }

    const grp = o.journeyId || o.observationId;
    distinctGroups.add(grp);
    if (o.stableSegmentCode) coveredSegments.add(o.stableSegmentCode);

    const predSpeeding = measuredSpeed > verifiedLimit;
    const actualSpeeding = referenceSpeed > verifiedLimit;
    speedingPairs.push({ predicted: String(predSpeeding), actual: String(actualSpeeding) });
    validSpeeds.push(referenceSpeed);
    validGroupIds.push(grp);
  }

  const speedingClassification = computeClassificationMetrics(speedingPairs, { positiveLabel: 'true' });
  const speedDistribution = computeStatisticalSummary(validSpeeds, { groupIds: validGroupIds, seed });
  const compliantCount = speedingPairs.filter((x) => x.actual === 'false').length;
  const aggregateComplianceRatePct =
    speedingPairs.length > 0 ? roundTo((compliantCount / speedingPairs.length) * 100, 2) : null;

  const statusAssessment = determineEvaluationStatus({
    domain: 'SPEED_GUARD',
    eligibleCount: speedingPairs.length,
    independentGroupCount: distinctGroups.size,
    coveredSegmentsCount: coveredSegments.size
  });

  return buildStandardEnvelope({
    domain: 'SPEED_GUARD',
    evaluationStatus: statusAssessment.status,
    sampleSize: speedingPairs.length,
    eligibleObservations: speedingPairs.length,
    excludedObservations: filtered.excludedCount + suppressedUnverifiedLimitCount,
    exclusionReasons: {
      ...filtered.exclusionReasons,
      ...(suppressedUnverifiedLimitCount > 0
        ? { SUPPRESSED_UNVERIFIED_LEGAL_LIMIT_OR_REFERENCE: suppressedUnverifiedLimitCount }
        : {})
    },
    dataSources: filtered.eligible.map((o) => o.dataSource),
    confidenceIntervals: {
      meanSpeedCi95Kmh: speedDistribution.ci95,
      bootstrapMeanSpeedCi95Kmh: speedDistribution.bootstrapCi95
    },
    metricDefinitions: {
      falsePositiveRate: 'FP / (FP + TN) — falsely flagged speeding events against verified reference & legal limit',
      falseNegativeRate: 'FN / (FN + TP) — missed speeding events',
      v85Kmh: '85th-percentile operating speed across verified reference observations'
    },
    limitations: [
      ...statusAssessment.shortfalls,
      'Enforcement compliance metrics are strictly SUPPRESSED whenever verified posted legal limits or independent reference speeds are missing.',
      'Zero vehicle registration numbers or personal identities are collected; SpeedTwin does NOT issue automated fines.'
    ],
    recommendedNextAction:
      'Verify official posted speed limits on NH-332/SH-58 checkpoint sections and collect >= 100 time- and direction-matched reference observations via v11_speedguard_compliance_template.csv.',
    details: {
      enforcementPolicyGuardrails: {
        unverifiedLimitsSuppressed: true,
        suppressedRecordsMissingVerifiedLimitOrRef: suppressedUnverifiedLimitCount,
        vehicleRegistrationCollected: false,
        automaticFinesEnabled: false,
        minimumPrivacyClusterThresholdK: 3
      },
      legacyValidRealGpsCheckpointCrossings: cpObs.length,
      metrics: {
        speedingEventDetection: speedingClassification,
        aggregateComplianceRatePct,
        v85OperatingSpeedKmh: speedDistribution.p85,
        speedDistributionStats: speedDistribution,
        segmentSampleCoveragePct:
          segments.length > 0 ? roundTo((coveredSegments.size / segments.length) * 100, 2) : null
      },
      evidenceRequirements: statusAssessment.requirements
    }
  });
}

/**
 * INNOVATION 4 — SIGNAUDIT AI VALIDATION
 * Separates automated predictions from human confirmations, computes CER, IoU & AP ONLY when true bboxes exist!
 */
export async function evaluateSignAuditDomain({ corridorId = null } = {}) {
  const [sciObs, legacySigns] = await Promise.all([
    ScientificEvidenceObservation.find({
      domain: 'SIGN_AUDIT',
      ...(corridorId ? { corridorId } : {})
    }).lean(),
    TrafficSignObservation.find({ isSampleDemo: false, ...(corridorId ? { corridorId } : {}) }).lean()
  ]);

  const filtered = filterEmpiricalObservations(sciObs);
  const autoCategoryPairs = [];
  const humanConfirmationAgreementPairs = [];
  const cerValues = [];
  const detectionsForAp = [];
  const groundTruthsForAp = [];
  const iouList = [];
  const strataLighting = new Map();
  const strataOcclusion = new Map();
  const coveredSegments = new Set();

  for (const o of filtered.eligible) {
    const p = o.structuredPayload || {};
    if (o.stableSegmentCode) coveredSegments.add(o.stableSegmentCode);

    if (p.referenceSignCategory && p.predictedSignCategory) {
      const pair = { predicted: String(p.predictedSignCategory), actual: String(p.referenceSignCategory) };
      autoCategoryPairs.push(pair);

      const light = o.dayNightCondition || 'UNKNOWN';
      if (!strataLighting.has(light)) strataLighting.set(light, []);
      strataLighting.get(light).push(pair);

      const occ = String(p.occlusionLevel || 'UNKNOWN').toUpperCase();
      if (!strataOcclusion.has(occ)) strataOcclusion.set(occ, []);
      strataOcclusion.get(occ).push(pair);
    }

    if (p.referenceSignCategory && p.humanConfirmedSignCategory) {
      humanConfirmationAgreementPairs.push({
        predicted: String(p.humanConfirmedSignCategory),
        actual: String(p.referenceSignCategory)
      });
    }

    if (p.verifiedSignText != null && String(p.verifiedSignText).trim() !== '') {
      const cerRes = computeCharacterErrorRate(p.verifiedSignText, p.ocrOutputText ?? '');
      if (cerRes.cer != null) cerValues.push(cerRes.cer);
    }

    // Bounding-box metrics ONLY when true gtBbox annotations exist
    if (p.gtBbox && p.gtBbox.width > 0 && p.gtBbox.height > 0) {
      groundTruthsForAp.push({
        imageId: o.observationId,
        label: p.referenceSignCategory || 'SIGN',
        bbox: p.gtBbox
      });
      if (p.predBbox && p.predBbox.width > 0 && p.predBbox.height > 0) {
        detectionsForAp.push({
          imageId: o.observationId,
          label: p.predictedSignCategory || 'SIGN',
          score: Number(p.predScore ?? 0.5),
          bbox: p.predBbox
        });
        const iou = computeBoxIoU(p.predBbox, p.gtBbox);
        if (iou != null) iouList.push(iou);
      }
    }
  }

  const autoClassification = computeClassificationMetrics(autoCategoryPairs);
  const humanAuditClassification = computeClassificationMetrics(humanConfirmationAgreementPairs);
  const detectionAp = computeDetectionAveragePrecision(detectionsForAp, groundTruthsForAp, { iouThreshold: 0.5 });
  const ocrCerStats = computeStatisticalSummary(cerValues);

  const byLighting = {};
  for (const [k, arr] of strataLighting.entries()) byLighting[k] = computeClassificationMetrics(arr);
  const byOcclusion = {};
  for (const [k, arr] of strataOcclusion.entries()) byOcclusion[k] = computeClassificationMetrics(arr);

  const statusAssessment = determineEvaluationStatus({
    domain: 'SIGN_AUDIT',
    eligibleCount: autoCategoryPairs.length,
    independentGroupCount: filtered.eligibleCount,
    coveredSegmentsCount: coveredSegments.size
  });

  return buildStandardEnvelope({
    domain: 'SIGN_AUDIT',
    evaluationStatus: statusAssessment.status,
    sampleSize: autoCategoryPairs.length,
    eligibleObservations: filtered.eligibleCount,
    excludedObservations: filtered.excludedCount,
    exclusionReasons: filtered.exclusionReasons,
    dataSources: filtered.eligible.map((o) => o.dataSource),
    confidenceIntervals: {
      ocrCerCi95: ocrCerStats.ci95,
      bboxIoUCi95: computeStatisticalSummary(iouList).ci95
    },
    metricDefinitions: {
      ocrCharacterErrorRate: 'Levenshtein edit distance / length(verifiedSignText)',
      detectionAveragePrecision: 'All-point interpolated Precision-Recall envelope AP@IoU=0.50 (computed ONLY when true ground-truth bounding boxes exist)'
    },
    limitations: [
      ...statusAssessment.shortfalls,
      'Pretrained TensorFlow.js COCO-SSD detects only generic COCO classes (stop sign, traffic light) and is NOT a specialised Indian IRC:67 traffic-sign detector.',
      'Manual human sign identifications are reported strictly separately from automated model predictions.'
    ],
    recommendedNextAction:
      'Annotate >= 150 real Tamil Nadu road sign images (IRC:67 taxonomy + bounding boxes + OCR text) using v11_signaudit_labelled_template.csv.',
    details: {
      modelCapabilityDisclosure: {
        activeDetector: CV_MODEL_REGISTRY.objectDetector,
        activeOcr: CV_MODEL_REGISTRY.ocrEngine,
        isSpecialisedIndianIrc67Model: false
      },
      automatedModelEvaluation: {
        classification: autoClassification,
        ocrCharacterErrorRate: ocrCerStats,
        boundingBoxIoU: computeStatisticalSummary(iouList),
        detectionAveragePrecisionAt50: detectionAp,
        stratifiedByLighting: byLighting,
        stratifiedByOcclusion: byOcclusion
      },
      manualHumanReviewSeparation: {
        humanVsReferenceClassification: humanAuditClassification,
        legacyRealTrafficSignObservationsCount: legacySigns.length
      },
      authoritativeReferences: [AUTHORITATIVE_REFERENCES.IRC_67_SIGNS],
      evidenceRequirements: statusAssessment.requirements
    }
  });
}

/**
 * INNOVATION 5 — NIGHTSIGHT VALIDATION
 * Strictly distinguishes atmospheric visibility, available road sight distance, required SSD,
 * image brightness proxy, and calibrated lux.
 */
export async function evaluateNightSightDomain({ corridorId = null, seed = 2027 } = {}) {
  const [sciObs, realDayImgs, realNightImgs, markingObs] = await Promise.all([
    ScientificEvidenceObservation.find({
      domain: 'NIGHT_SIGHT',
      ...(corridorId ? { corridorId } : {})
    }).lean(),
    RoadImageEvidence.countDocuments({ isSampleDemo: false, lightingContext: 'DAYTIME', ...(corridorId ? { corridorId } : {}) }),
    RoadImageEvidence.countDocuments({ isSampleDemo: false, lightingContext: 'NIGHTTIME', ...(corridorId ? { corridorId } : {}) }),
    RoadMarkingObservation.countDocuments({ provenanceStatus: { $ne: 'SYNTHETIC_DEMO' }, ...(corridorId ? { corridorId } : {}) })
  ]);

  const filtered = filterEmpiricalObservations(sciObs);

  // Authoritative SSD physics formula software benchmark checks (AASHTO 2018 / IRC:73)
  const ssdReferenceChecks = [
    { speedKmh: 50, gradePct: 0, surface: 'DRY_ASPHALT', expectedFormulaM: roundTo(0.278 * 50 * 2.5 + (50 * 50) / (254 * 0.35), 1) },
    { speedKmh: 60, gradePct: 0, surface: 'DRY_ASPHALT', expectedFormulaM: roundTo(0.278 * 60 * 2.5 + (60 * 60) / (254 * 0.35), 1) },
    { speedKmh: 80, gradePct: 0, surface: 'WET_ASPHALT', expectedFormulaM: roundTo(0.278 * 80 * 2.5 + (80 * 80) / (254 * 0.25), 1) }
  ].map((c) => {
    const computed = calculateStoppingSightDistance({
      speedKmh: c.speedKmh,
      reactionTimeSec: 2.5,
      surfaceCondition: c.surface,
      gradePct: c.gradePct
    });
    return {
      ...c,
      computedTotalSsdM: computed.totalStoppingDistanceM,
      deltaM: roundTo(computed.totalStoppingDistanceM - c.expectedFormulaM, 2)
    };
  });

  const sightDistancePairs = [];
  const calibratedLuxValues = [];
  const atmosphericVisValues = [];
  const deficitFlags = [];
  const coveredSegments = new Set();

  for (const o of filtered.eligible) {
    const p = o.structuredPayload || {};
    if (o.stableSegmentCode) coveredSegments.add(o.stableSegmentCode);

    const speed = Number(p.vehicleSpeedKmh);
    const availSsd = Number(p.verifiedAvailableSightDistanceM ?? o.measurementValue);
    const grade = Number.isFinite(Number(p.verifiedGradePct)) ? Number(p.verifiedGradePct) : 0;
    const surface = o.environmentalConditions?.surfaceCondition || 'DRY_ASPHALT';

    if (Number.isFinite(speed) && Number.isFinite(availSsd)) {
      const reqSsd = calculateStoppingSightDistance({
        speedKmh: speed,
        reactionTimeSec: 2.5,
        surfaceCondition: surface,
        gradePct: grade
      }).totalStoppingDistanceM;

      sightDistancePairs.push({
        predicted: reqSsd,
        observed: availSsd
      });
      deficitFlags.push(availSsd < reqSsd);
    }

    if (p.calibratedLuxReading != null && Number.isFinite(Number(p.calibratedLuxReading))) {
      calibratedLuxValues.push(Number(p.calibratedLuxReading));
    }
    if (o.environmentalConditions?.atmosphericVisibilityM != null) {
      atmosphericVisValues.push(Number(o.environmentalConditions.atmosphericVisibilityM));
    }
  }

  const statusAssessment = determineEvaluationStatus({
    domain: 'NIGHT_SIGHT',
    eligibleCount: filtered.eligibleCount,
    independentGroupCount: coveredSegments.size,
    coveredSegmentsCount: coveredSegments.size
  });

  return buildStandardEnvelope({
    domain: 'NIGHT_SIGHT',
    evaluationStatus: statusAssessment.status,
    sampleSize: filtered.eligibleCount,
    eligibleObservations: filtered.eligibleCount,
    excludedObservations: filtered.excludedCount,
    exclusionReasons: filtered.exclusionReasons,
    dataSources: filtered.eligible.map((o) => o.dataSource),
    confidenceIntervals: {
      calibratedLuxCi95: computeStatisticalSummary(calibratedLuxValues, { seed }).ci95,
      availableSightDistanceCi95M: computeStatisticalSummary(
        sightDistancePairs.map((x) => x.observed),
        { seed }
      ).ci95
    },
    metricDefinitions: {
      requiredStoppingSightDistance: 'SSD = 0.278*V*t + V^2 / (254*(f +/- G)) in metres',
      sightDistanceDeficitRate: 'Proportion of verified field sites where measured available sight distance < required SSD'
    },
    limitations: [
      ...statusAssessment.shortfalls,
      'Five visibility quantities are strictly separated: atmospheric meteorological visibility, available roadway sight distance, required stopping sight distance, uncalibrated image brightness proxy, and calibrated illuminance (lux).',
      'Ordinary smartphone photos are NEVER converted into lux estimates without a calibrated lux-meter procedure.'
    ],
    recommendedNextAction:
      'Conduct paired daytime/nighttime visibility surveys with calibrated lux-meter and laser sight-distance measurements across >= 20 rural segments using v11_nightsight_visibility_template.csv.',
    details: {
      distinctVisibilityConcepts: [
        'atmosphericVisibilityM',
        'verifiedAvailableSightDistanceM',
        'requiredStoppingSightDistanceM',
        'uncalibratedImageBrightnessProxy',
        'calibratedIlluminationLux'
      ],
      softwareEngineeringFormulaVerification: {
        resultCategory: 'SOFTWARE_TEST_RESULTS',
        checks: ssdReferenceChecks,
        authoritativeReferences: [
          AUTHORITATIVE_REFERENCES.IRC_73_SSD,
          AUTHORITATIVE_REFERENCES.AASHTO_GREEN_BOOK_SSD
        ]
      },
      empiricalFieldMeasurements: {
        resultCategory: 'EMPIRICAL_FIELD_RESULTS',
        sightDistanceComparison: computeRegressionMetrics(sightDistancePairs, { seed }),
        sightDistanceDeficitRatePct:
          deficitFlags.length > 0
            ? roundTo((deficitFlags.filter(Boolean).length / deficitFlags.length) * 100, 2)
            : null,
        calibratedLuxStats: computeStatisticalSummary(calibratedLuxValues, { seed }),
        atmosphericVisibilityStatsM: computeStatisticalSummary(atmosphericVisValues, { seed }),
        legacyPairedImages: {
          daytimeRealImages: realDayImgs,
          nighttimeRealImages: realNightImgs,
          markingObservations: markingObs
        }
      },
      evidenceRequirements: statusAssessment.requirements
    }
  });
}

/**
 * INNOVATION 6 — BUDGET OPTIMISER VALIDATION
 */
export async function evaluateBudgetOptimiserDomain({ corridorId = null, budgetINR = 5000000 } = {}) {
  const [baselineComp, sciBudgetObs, trackers] = await Promise.all([
    runBudgetBaselineComparison({ corridorId, budgetINR }),
    ScientificEvidenceObservation.find({
      domain: 'BUDGET_OPTIMISER',
      ...(corridorId ? { corridorId } : {})
    }).lean(),
    InterventionTracker.find(corridorId ? { corridorId } : {}).lean()
  ]);

  const filtered = filterEmpiricalObservations(sciBudgetObs);
  const costPairs = [];
  for (const o of filtered.eligible) {
    const p = o.structuredPayload || {};
    if (Number.isFinite(Number(p.estimatedCostINR)) && Number.isFinite(Number(p.actualExpenditureINR))) {
      costPairs.push({ predicted: Number(p.estimatedCostINR), observed: Number(p.actualExpenditureINR) });
    }
  }
  for (const t of trackers) {
    if (t.actualCostINR != null && t.estimatedCostINR != null && t.status === 'EVALUATED') {
      costPairs.push({ predicted: Number(t.estimatedCostINR), observed: Number(t.actualCostINR) });
    }
  }

  const statusAssessment = determineEvaluationStatus({
    domain: 'BUDGET_OPTIMISER',
    eligibleCount: costPairs.length,
    independentGroupCount: costPairs.length,
    coveredSegmentsCount: costPairs.length
  });

  return buildStandardEnvelope({
    domain: 'BUDGET_OPTIMISER',
    evaluationStatus: statusAssessment.status,
    resultCategory: 'EMPIRICAL_FIELD_RESULTS',
    sampleSize: costPairs.length,
    eligibleObservations: costPairs.length,
    excludedObservations: filtered.excludedCount,
    exclusionReasons: filtered.exclusionReasons,
    dataSources: filtered.eligible.map((o) => o.dataSource),
    baselineComparison: baselineComp,
    confidenceIntervals: {
      costEstimationMaeCi95INR: computeRegressionMetrics(costPairs).maeCi95
    },
    metricDefinitions: {
      algorithmicOptimality: 'Verified via exact solver comparison against Lowest-Cost, Highest-Priority, and Greedy baselines on identical candidates/constraints',
      empiricalCostCalibration: 'Estimated vs actual PWD/NHAI expenditure MAE/Bias in INR'
    },
    limitations: [
      ...statusAssessment.shortfalls,
      'Algorithmic optimality on synthetic or planning benefit indices is strictly separated from real-world safety impact and MUST NEVER be translated into a claimed percentage reduction in deaths.'
    ],
    recommendedNextAction:
      'Record actual PWD/NHAI BoQ implementation costs and verified post-implementation outcomes via v11_budget_expenditure_template.csv.',
    details: {
      empiricalCostTracking: computeRegressionMetrics(costPairs),
      evidenceRequirements: statusAssessment.requirements
    }
  });
}

/**
 * INNOVATION 7 — SELF-LEARNING DIGITAL TWIN & INTERVENTION EFFECTIVENESS VALIDATION
 */
export async function evaluateInterventionsDomain({ corridorId = null, seed = 2027 } = {}) {
  const filter = corridorId ? { corridorId } : {};
  const [trackers, verifiedKb, simulatedKb, candidates, driftStatus, sciObs] = await Promise.all([
    InterventionTracker.find(filter).lean(),
    EffectivenessKnowledgeBase.find({ dataOrigin: 'VERIFIED_FIELD_OUTCOME' }).lean(),
    EffectivenessKnowledgeBase.find({ dataOrigin: 'SIMULATED_DEMO' }).lean(),
    AdaptiveModelCandidate.find().sort({ createdAt: -1 }).limit(20).lean(),
    detectModelDriftStatus(),
    ScientificEvidenceObservation.find({
      domain: 'INTERVENTION_EFFECTIVENESS',
      ...(corridorId ? { corridorId } : {})
    }).lean()
  ]);

  const filtered = filterEmpiricalObservations(sciObs);

  // Extract Treated vs Untreated Control Before/After arrays for Difference-in-Differences
  const treatedBefore = [];
  const treatedAfter = [];
  const controlBefore = [];
  const controlAfter = [];
  const treatedV85Before = [];
  const treatedV85After = [];
  const complianceBefore = [];
  const complianceAfter = [];
  const pedYieldBefore = [];
  const pedYieldAfter = [];
  const coveredSites = new Set();

  for (const o of filtered.eligible) {
    const p = o.structuredPayload || {};
    const role = String(p.siteRole || 'TREATED').toUpperCase();
    const phase = String(p.phase || '').toUpperCase();
    const val = Number(o.measurementValue);
    if (o.stableSegmentCode) coveredSites.add(o.stableSegmentCode);

    if (Number.isFinite(val)) {
      if (role === 'CONTROL' && phase === 'BEFORE') controlBefore.push(val);
      else if (role === 'CONTROL' && phase === 'AFTER') controlAfter.push(val);
      else if (role === 'TREATED' && phase === 'BEFORE') treatedBefore.push(val);
      else if (role === 'TREATED' && phase === 'AFTER') treatedAfter.push(val);
    }
    if (role === 'TREATED' && Number.isFinite(Number(p.v85SpeedKmh))) {
      if (phase === 'BEFORE') treatedV85Before.push(Number(p.v85SpeedKmh));
      if (phase === 'AFTER') treatedV85After.push(Number(p.v85SpeedKmh));
    }
    if (role === 'TREATED' && Number.isFinite(Number(p.complianceRatePct))) {
      if (phase === 'BEFORE') complianceBefore.push(Number(p.complianceRatePct));
      if (phase === 'AFTER') complianceAfter.push(Number(p.complianceRatePct));
    }
    if (role === 'TREATED' && Number.isFinite(Number(p.pedestrianYieldRatePct))) {
      if (phase === 'BEFORE') pedYieldBefore.push(Number(p.pedestrianYieldRatePct));
      if (phase === 'AFTER') pedYieldAfter.push(Number(p.pedestrianYieldRatePct));
    }
  }

  const verifiedTrackers = trackers.filter((t) => t.evaluationSummary?.dataSourceMode === 'VERIFIED_FIELD_DATA');
  const simulatedTrackersExcluded = trackers.filter((t) => t.evaluationSummary?.dataSourceMode === 'SIMULATED_DEMO').length;

  const didAnalysis = computeDifferenceInDifferences({
    treatedBefore,
    treatedAfter,
    controlBefore,
    controlAfter,
    seed
  });

  const totalEmpiricalCount =
    filtered.eligibleCount +
    verifiedTrackers.reduce(
      (s, t) =>
        s +
        (t.postMeasurements || [])
          .filter((m) => m.dataSourceMode === 'VERIFIED_FIELD_DATA')
          .reduce((a, m) => a + Number(m.sampleObservationCount || 0), 0),
      0
    );

  const statusAssessment = determineEvaluationStatus({
    domain: 'INTERVENTION_EFFECTIVENESS',
    eligibleCount: totalEmpiricalCount,
    independentGroupCount: coveredSites.size + verifiedTrackers.length,
    coveredSegmentsCount: coveredSites.size + verifiedTrackers.length
  });

  return buildStandardEnvelope({
    domain: 'INTERVENTION_EFFECTIVENESS',
    evaluationStatus: statusAssessment.status,
    sampleSize: totalEmpiricalCount,
    eligibleObservations: totalEmpiricalCount,
    excludedObservations: filtered.excludedCount + simulatedTrackersExcluded,
    exclusionReasons: {
      ...filtered.exclusionReasons,
      ...(simulatedTrackersExcluded > 0 ? { SIMULATED_DEMO_TRACKERS_EXCLUDED: simulatedTrackersExcluded } : {})
    },
    dataSources: filtered.eligible.map((o) => o.dataSource),
    confidenceIntervals: {
      didCi95Kmh: didAnalysis.didCi95 ?? didAnalysis.simpleBeforeAfterCi95 ?? null,
      bootstrapDidCi95Kmh: didAnalysis.bootstrapDidCi95 ?? null
    },
    metricDefinitions: {
      differenceInDifferences: '(Mean_Treated_After - Mean_Treated_Before) - (Mean_Control_After - Mean_Control_Before)',
      v85SpeedChange: 'Change in 85th-percentile speed at treated sites (km/h)'
    },
    limitations: [
      ...statusAssessment.shortfalls,
      'Confounding threats that simple before-after studies cannot eliminate: regression-to-the-mean (RTM), seasonality/monsoon shifts, weather differences, traffic volume changes, concurrent road construction, observation bias, selection bias, and violations of the parallel-trends assumption.',
      'Causal impact is NEVER claimed from simple before-after observations alone.',
      'Production model updates NEVER execute automatically — human engineer review, version history, audit trail, and rollback are mandatory.'
    ],
    recommendedNextAction:
      'Freeze pre-implementation baselines on >= 3 treated rural segments and >= 3 comparable untreated control segments, then collect >= 30-day post-implementation field data using v11_intervention_before_after_template.csv.',
    details: {
      governanceAndIsolation: {
        autoProductionUpdatesAllowed: false,
        simulatedOutcomesExcludedFromLearning: true,
        verifiedTrackersCount: verifiedTrackers.length,
        simulatedTrackersIsolatedCount: simulatedTrackersExcluded,
        verifiedKnowledgeBaseEntries: verifiedKb.length,
        simulatedKnowledgeBaseEntriesIsolated: simulatedKb.length,
        adaptiveCandidatesTotal: candidates.length,
        approvedActiveCandidates: candidates.filter((c) => c.status === 'APPROVED_ACTIVE').length,
        rolledBackCandidates: candidates.filter((c) => c.status === 'ROLLED_BACK').length,
        modelDriftStatus: driftStatus
      },
      beforeAfterAndControlEvaluation: {
        differenceInDifferences: didAnalysis,
        treatedBaselineSpeedStats: computeStatisticalSummary(treatedBefore, { seed }),
        treatedFollowUpSpeedStats: computeStatisticalSummary(treatedAfter, { seed }),
        v85BeforeStats: computeStatisticalSummary(treatedV85Before, { seed }),
        v85AfterStats: computeStatisticalSummary(treatedV85After, { seed }),
        complianceBeforeStats: computeStatisticalSummary(complianceBefore, { seed }),
        complianceAfterStats: computeStatisticalSummary(complianceAfter, { seed }),
        pedestrianYieldBeforeStats: computeStatisticalSummary(pedYieldBefore, { seed }),
        pedestrianYieldAfterStats: computeStatisticalSummary(pedYieldAfter, { seed })
      },
      authoritativeReferences: [AUTHORITATIVE_REFERENCES.FHWA_HSM_EVALUATION],
      evidenceRequirements: statusAssessment.requirements
    }
  });
}

/**
 * Evidence Quality Dashboard Report
 */
export async function getEvidenceQualityReport({ corridorId = null } = {}) {
  const filter = corridorId ? { corridorId } : {};
  const [segments, sciObs, fieldSpeedCount, crashCount] = await Promise.all([
    RoadSegment.find(filter).lean(),
    ScientificEvidenceObservation.find(filter).lean(),
    FieldSpeedObservation.countDocuments({ acceptedForValidation: true, ...filter }),
    HistoricalCrashRecord.countDocuments({
      provenanceStatus: { $in: ['AUTHORISED_IMPORT', 'PUBLIC_BLACKSPOT_RECORD'] },
      ...filter
    })
  ]);

  const byCategory = {};
  const byDomain = {};
  const byVerificationStatus = {};
  const gpsAccuracies = [];
  let consentGrantedCount = 0;

  for (const o of sciObs) {
    byCategory[o.evidenceCategory] = (byCategory[o.evidenceCategory] || 0) + 1;
    byDomain[o.domain] = (byDomain[o.domain] || 0) + 1;
    byVerificationStatus[o.verificationStatus] = (byVerificationStatus[o.verificationStatus] || 0) + 1;
    if (o.gpsAccuracyMetres != null) gpsAccuracies.push(o.gpsAccuracyMetres);
    if (o.privacyAndConsent?.consentGranted) consentGrantedCount += 1;
  }

  const filtered = filterEmpiricalObservations(sciObs);
  const segCompleteness = segments.map((s) => s.quickSummary?.evidenceCompleteness).filter((v) => typeof v === 'number');

  return {
    calculatedAt: new Date().toISOString(),
    datasetVersion: V11_DATASET_VERSION,
    corridorSegmentsAudited: segments.length,
    segmentEvidenceCompletenessStats: computeStatisticalSummary(segCompleteness),
    universalObservations: {
      totalStored: sciObs.length,
      empiricalEligibleCount: filtered.eligibleCount,
      excludedNonEmpiricalOrUnverifiedCount: filtered.excludedCount,
      exclusionReasons: filtered.exclusionReasons,
      byEvidenceCategory: byCategory,
      byDomain,
      byVerificationStatus,
      gpsAccuracyMetresStats: computeStatisticalSummary(gpsAccuracies),
      consentGrantedPct: sciObs.length > 0 ? roundTo((consentGrantedCount / sciObs.length) * 100, 2) : null
    },
    legacyEmpiricalCounts: {
      acceptedFieldSpeedObservations: fieldSpeedCount,
      authorisedHistoricalCrashRecords: crashCount
    }
  };
}

/**
 * Reproducibility Manifest
 */
export async function getReproducibilityManifest() {
  const [cfg, corridors] = await Promise.all([
    ModelConfiguration.findOne({ active: true }).lean(),
    Corridor.find().sort({ slug: 1 }).lean()
  ]);
  const pack = loadCountryPack('india');

  return {
    generatedAt: new Date().toISOString(),
    gitCommit: getGitCommitSafe(),
    nodeVersion: process.version,
    algorithmVersion: V11_VALIDATION_ALGORITHM_VERSION,
    statisticalEngineVersion: STATISTICAL_ENGINE_VERSION,
    methodologyVersion: VALIDATION_METHODOLOGY_VERSION,
    datasetVersion: V11_DATASET_VERSION,
    countryPackVersion: pack.packVersion,
    modelConfigVersion: cfg?.versionTag || 'v7.0.0',
    calibrationVersion: cfg?.calibrationVersion || 'baseline',
    deterministicSeeds: {
      monteCarloDefaultSeed: cfg?.randomSeed || env.RANDOM_SEED,
      statisticalBootstrapDefaultSeed: 2027,
      holdoutSplitDefaultSeed: 2027
    },
    corridorsSnapshot: corridors.map((c) => ({
      id: String(c._id),
      slug: c.slug,
      name: c.name,
      segmentCount: c.segmentCount,
      evidenceTier: c.evidenceTier,
      provenanceMode: c.provenanceMode,
      summaryCounts: c.summaryCounts
    })),
    domainMinimumEvidenceRequirements: DOMAIN_EVIDENCE_REQUIREMENTS,
    authoritativeReferences: AUTHORITATIVE_REFERENCES
  };
}

/**
 * Unified Overview across all 7 domains + legacy Phase 9 comprehensive ledger
 */
export async function getV11ValidationOverview({ corridorId = null, seed = 2027 } = {}) {
  const [speed, roadaudit, speedguard, signaudit, nightsight, budget, interventions, evidenceQuality, legacyV10] =
    await Promise.all([
      evaluateSpeedIntelligenceDomain({ corridorId, seed }),
      evaluateRoadAuditDomain({ corridorId }),
      evaluateSpeedGuardDomain({ corridorId, seed }),
      evaluateSignAuditDomain({ corridorId }),
      evaluateNightSightDomain({ corridorId, seed }),
      evaluateBudgetOptimiserDomain({ corridorId }),
      evaluateInterventionsDomain({ corridorId, seed }),
      getEvidenceQualityReport({ corridorId }),
      buildComprehensiveValidationReport({ corridorId })
    ]);

  const domainsMap = {
    speed,
    roadaudit,
    speedguard,
    signaudit,
    nightsight,
    budget,
    interventions
  };

  const domainStatuses = Object.fromEntries(
    Object.entries(domainsMap).map(([k, v]) => [k, v.evaluationStatus])
  );
  const empiricallyEvaluatedCount = Object.values(domainStatuses).filter((s) => s === 'EVALUATED').length;
  const preliminaryCount = Object.values(domainStatuses).filter((s) => s === 'PRELIMINARY_EVALUATION').length;

  return {
    generatedAt: new Date().toISOString(),
    algorithmVersion: V11_VALIDATION_ALGORITHM_VERSION,
    datasetVersion: V11_DATASET_VERSION,
    certificationStatus: 'RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED',
    strictEvidenceSeparationNotice:
      'SpeedTwin strictly separates SOFTWARE TEST RESULTS, SIMULATION RESULTS, EMPIRICAL FIELD RESULTS, and PROPOSED FUTURE EVALUATION. No overall combined accuracy percentage is computed across incompatible evidence types.',
    summary: {
      totalDomains: 7,
      empiricallyEvaluatedDomains: empiricallyEvaluatedCount,
      preliminaryDomains: preliminaryCount,
      notEvaluatedOrInsufficientDomains: 7 - empiricallyEvaluatedCount - preliminaryCount,
      domainStatuses
    },
    evidenceQuality,
    legacyV10RiskRankingVsHistoricalCrashes: legacyV10.domains.riskRankingVsHistoricalCrashes,
    domains: domainsMap
  };
}

export async function triggerV11ValidationEvaluationRun({ corridorId = null, seed = 2027, actor = 'Research Engineer' } = {}) {
  const overview = await getV11ValidationOverview({ corridorId, seed });
  const baselines = await runAllBaselinesBundle({ corridorId, seed });
  const uncertainty = await runExtendedUncertaintySensitivityAnalysis({ corridorId, seed });

  const persisted = await ValidationResult.create({
    runCode: `V11-VAL-${Date.now().toString(36).toUpperCase()}`,
    executedAt: new Date(),
    referenceDatasetSummary: {
      corridorEvaluated: corridorId ? String(corridorId) : 'ALL_CORRIDORS',
      datasetVersion: V11_DATASET_VERSION,
      algorithmVersion: V11_VALIDATION_ALGORITHM_VERSION,
      actor
    },
    contextClassificationMetrics: {
      v11DomainStatuses: overview.summary.domainStatuses
    },
    speedEstimationMetrics: overview.domains.speed.operatingSpeedPrediction.overall,
    selectivePredictionAnalysis: {
      status: 'V11_PHASE1_EVALUATION_RUN',
      empiricallyEvaluatedDomains: overview.summary.empiricallyEvaluatedDomains
    },
    missingDataStressTest: {
      status: 'SENSITIVITY_EVALUATED',
      segmentsEvaluated: uncertainty.segmentsEvaluated || 0,
      mostInfluentialVariables: uncertainty.mostInfluentialVariables || []
    },
    verificationStrategyComparison: {
      status: 'EVIDENCE_QUALITY_SNAPSHOT',
      universalObservations: overview.evidenceQuality.universalObservations
    },
    budgetStrategyComparison: baselines.budgetAllocation,
    ps1FiveModuleValidation: {
      v11OverviewSummary: overview.summary,
      evidenceQuality: overview.evidenceQuality,
      uncertaintyTopDrivers: uncertainty.mostInfluentialVariables || []
    },
    limitations: [
      overview.strictEvidenceSeparationNotice,
      `Empirically evaluated domains: ${overview.summary.empiricallyEvaluatedDomains}/7.`
    ]
  });

  return {
    runCode: persisted.runCode,
    executedAt: persisted.executedAt,
    overview,
    baselines,
    uncertainty
  };
}

export async function runAllBaselinesBundle({ corridorId = null, seed = 2027, budgetINR = 5000000 } = {}) {
  const [operatingSpeed, roadHazardScreening, budgetAllocation, hazardWarnings] = await Promise.all([
    runOperatingSpeedBaselineComparison({ corridorId, seed }),
    runHazardScreeningBaselineComparison({ corridorId }),
    runBudgetBaselineComparison({ corridorId, budgetINR }),
    runHazardWarningBaselineComparison({ corridorId })
  ]);

  return {
    calculatedAt: new Date().toISOString(),
    datasetVersion: V11_DATASET_VERSION,
    algorithmVersion: V11_VALIDATION_ALGORITHM_VERSION,
    operatingSpeed,
    roadHazardScreening,
    budgetAllocation,
    hazardWarnings
  };
}
