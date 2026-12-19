import {
  RoadSegment,
  HistoricalCrashRecord,
  RoadSurvey,
  RoadDesignAssessment,
  SpeedComplianceObservation,
  RoadImageEvidence,
  RoadMarkingObservation,
  InterventionTracker,
  EffectivenessKnowledgeBase
} from '../../models/index.js';
import { runV10SpeedPredictionValidation } from './speedPredictionValidationService.js';
import { getSignAuditValidationSummary } from './moduleEnhancementsService.js';
import { detectModelDriftStatus } from './selfLearningDigitalTwinService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V10 — Phase 9: Comprehensive Scientific Validation & Field Collection Framework
 *
 * Strictly enforces the 6-state scientific validation taxonomy:
 *   - NOT_EVALUATED
 *   - INSUFFICIENT_DATA
 *   - PRELIMINARY_EVALUATION
 *   - INDEPENDENTLY_EVALUATED
 *   - FIELD_VERIFIED
 *   - VALIDATION_FAILED
 *
 * Never fabricates accuracy metrics or confuses passing unit tests with empirical accuracy.
 */

export const VALIDATION_STATUS_TAXONOMY = [
  'NOT_EVALUATED',
  'INSUFFICIENT_DATA',
  'PRELIMINARY_EVALUATION',
  'INDEPENDENTLY_EVALUATED',
  'FIELD_VERIFIED',
  'VALIDATION_FAILED'
];

export const FIELD_COLLECTION_CSV_TEMPLATES = {
  speeds: {
    filename: 'speedtwin_field_speeds_template.csv',
    headers: [
      'segmentCode',
      'corridorCode',
      'latitude',
      'longitude',
      'observedSpeedKmh',
      'speedType',
      'vehicleCategory',
      'measurementMethod',
      'gpsAccuracyMetres',
      'lightingCondition',
      'weatherCondition',
      'recordedAtIso',
      'collectorNotes'
    ],
    exampleRow:
      'NH332-012,NH-332-VILLUPURAM,11.9261,79.5462,64.5,MEAN_OPERATING_SPEED,car,RADAR_GUN,4.2,DAYTIME,CLEAR,2026-12-20T09:15:00Z,Clear dry pavement'
  },
  gps_journeys: {
    filename: 'speedtwin_field_gps_journeys_template.csv',
    headers: [
      'journeyCode',
      'timestampIso',
      'latitude',
      'longitude',
      'speedKmh',
      'headingDeg',
      'horizontalAccuracyM',
      'vehicleCategory',
      'consentGranted',
      'deviceModel'
    ],
    exampleRow:
      'JRN-2026-001,2026-12-20T09:15:00Z,13.1018,80.1612,48.2,265,6.5,car,true,Android-GNSS-L1L5'
  },
  road_geometry: {
    filename: 'speedtwin_field_road_geometry_template.csv',
    headers: [
      'segmentCode',
      'latitude',
      'longitude',
      'measuredCarriagewayWidthM',
      'measuredLaneCount',
      'shoulderType',
      'shoulderWidthM',
      'medianType',
      'surfaceCondition',
      'gradePctMeasured',
      'sightDistanceM',
      'surveyedAtIso',
      'surveyorName'
    ],
    exampleRow:
      'NH332-012,11.9261,79.5462,7.2,2,UNPAVED_GRANULAR,1.2,NONE,FAIR,1.5,115,2026-12-20T10:00:00Z,Field Engineer A'
  },
  signs: {
    filename: 'speedtwin_field_signs_template.csv',
    headers: [
      'segmentCode',
      'latitude',
      'longitude',
      'irc67SignCode',
      'signCategory',
      'numericSpeedLimitKmh',
      'direction',
      'physicalCondition',
      'retroreflectivityStatus',
      'visibilityObstruction',
      'photoRefId',
      'observedAtIso'
    ],
    exampleRow:
      'NH332-012,11.9261,79.5462,IRC67-14.1,SPEED_LIMIT,50,FORWARD,GOOD,UNMEASURED_VISUAL_OK,NONE,IMG-001,2026-12-20T10:15:00Z'
  },
  night_visibility: {
    filename: 'speedtwin_field_night_visibility_template.csv',
    headers: [
      'segmentCode',
      'latitude',
      'longitude',
      'streetlightsPresent',
      'workingLightsCount',
      'nonWorkingLightsCount',
      'edgeLineVisibility',
      'centerLineVisibility',
      'delineatorStudsPresent',
      'glareHazardReported',
      'measuredLuxIfAvailable',
      'observedAtIso'
    ],
    exampleRow:
      'NH332-012,11.9261,79.5462,true,2,3,FADED,PARTIAL,false,true,,2026-12-20T20:30:00Z'
  },
  crashes: {
    filename: 'speedtwin_official_crashes_template.csv',
    headers: [
      'crashRefId',
      'corridorCode',
      'segmentCode',
      'latitude',
      'longitude',
      'crashDateIso',
      'severity',
      'fatalities',
      'grievousInjuries',
      'minorInjuries',
      'lightingCondition',
      'collisionType',
      'dataSourceAuthority'
    ],
    exampleRow:
      'TN-IRAD-2025-001,NH-332-VILLUPURAM,NH332-012,11.9261,79.5462,2025-08-14T19:40:00Z,FATAL,1,1,0,DARK_UNLIT,PEDESTRIAN_STRUCK,TN_POLICE_IRAD'
  },
  intervention_outcomes: {
    filename: 'speedtwin_intervention_outcomes_template.csv',
    headers: [
      'trackerCode',
      'segmentCode',
      'interventionCode',
      'dataSourceMode',
      'observationWindowDays',
      'sampleObservationCount',
      'postMeanSpeedKmh',
      'postP85SpeedKmh',
      'postExceedanceRatePct',
      'postCrashCount',
      'postMonitoringMonths',
      'seasonalityNotes'
    ],
    exampleRow:
      'INT-NH332-012-A1B2C3,NH332-012,GATEWAY_RUMBLE_SIGNAGE,VERIFIED_FIELD_DATA,45,82,49.8,56.2,18.3,0,6,Post-monsoon dry period'
  }
};

export function generateFieldCsvTemplate(type) {
  const key = String(type || '').toLowerCase().trim();
  const tpl = FIELD_COLLECTION_CSV_TEMPLATES[key];
  if (!tpl) {
    const err = new Error(
      `Unknown template type "${type}". Valid types: ${Object.keys(FIELD_COLLECTION_CSV_TEMPLATES).join(', ')}`
    );
    err.statusCode = 400;
    throw err;
  }
  const csv = `${tpl.headers.join(',')}\n${tpl.exampleRow}\n`;
  return { filename: tpl.filename, csv, headers: tpl.headers };
}

/**
 * Evaluates SpeedTwin's risk ranking against genuine (non-demo) HistoricalCrashRecord entries.
 * Computes Top-20% risk-segment capture rate, Precision@20%, Recall@20%, Lift vs random, and PR-AUC.
 */
export async function evaluateRiskRankingVsHistoricalCrashes(corridorId = null) {
  const segFilter = corridorId ? { corridorId } : {};
  // BUG-QA-16 FIX: HistoricalCrashRecord uses provenanceStatus, not isSampleDemo
  const crashFilter = {
    provenanceStatus: { $in: ['AUTHORISED_IMPORT', 'PUBLIC_BLACKSPOT_RECORD'] },
    ...(corridorId ? { corridorId } : {})
  };

  const [segments, realCrashes] = await Promise.all([
    RoadSegment.find(segFilter).lean(),
    HistoricalCrashRecord.find(crashFilter).lean()
  ]);

  if (realCrashes.length === 0) {
    return {
      status: 'NOT_EVALUATED',
      genuineCrashRecordsCount: 0,
      segmentsEvaluated: segments.length,
      metrics: null,
      reason:
        'No genuine (non-demo) historical crash records imported yet. Import official FIR/iRAD/NHAI crash data to evaluate top-risk capture, lift, and PR-AUC.'
    };
  }

  const crashesBySeg = new Map();
  for (const c of realCrashes) {
    const code = c.segmentCode || String(c.segmentId || '');
    if (!code) continue;
    crashesBySeg.set(code, (crashesBySeg.get(code) || 0) + 1);
  }

  const getSegRisk = (s) => {
    const val = s.quickSummary?.personalRisk ?? s.quickSummary?.safetyPriorityScore ?? s.risk?.personalRiskScore;
    return val != null && Number.isFinite(Number(val)) ? Number(val) : null;
  };
  const ranked = [...segments]
    .filter((s) => getSegRisk(s) != null)
    .sort((a, b) => getSegRisk(b) - getSegRisk(a));

  const matchedCrashTotal = ranked.reduce((sum, s) => sum + (crashesBySeg.get(s.segmentCode) || 0), 0);
  if (matchedCrashTotal < 10 || ranked.length < 10) {
    return {
      status: 'INSUFFICIENT_DATA',
      genuineCrashRecordsCount: realCrashes.length,
      matchedToSegmentsCount: matchedCrashTotal,
      segmentsEvaluated: ranked.length,
      metrics: null,
      reason: `Requires >= 10 genuine segment-matched historical crashes for statistical ranking validation (currently ${matchedCrashTotal}).`
    };
  }

  const topK = Math.max(1, Math.ceil(ranked.length * 0.2));
  const topSlice = ranked.slice(0, topK);
  const topCrashes = topSlice.reduce((sum, s) => sum + (crashesBySeg.get(s.segmentCode) || 0), 0);
  const topPosSegs = topSlice.filter((s) => (crashesBySeg.get(s.segmentCode) || 0) > 0).length;
  const totalPosSegs = ranked.filter((s) => (crashesBySeg.get(s.segmentCode) || 0) > 0).length;

  const top20CrashCaptureRate = roundTo(topCrashes / matchedCrashTotal, 3);
  const precisionAt20 = roundTo(topPosSegs / topK, 3);
  const recallAt20 = totalPosSegs > 0 ? roundTo(topPosSegs / totalPosSegs, 3) : 0;
  const randomBaselineCapture = roundTo(topK / ranked.length, 3);
  const liftOverRandom = randomBaselineCapture > 0 ? roundTo(top20CrashCaptureRate / randomBaselineCapture, 2) : null;

  // Trapezoidal PR-AUC over binary crash-presence segments
  let tp = 0;
  let prevRecall = 0;
  let prAuc = 0;
  for (let i = 0; i < ranked.length; i++) {
    const isPos = (crashesBySeg.get(ranked[i].segmentCode) || 0) > 0;
    if (isPos) tp += 1;
    const prec = tp / (i + 1);
    const rec = totalPosSegs > 0 ? tp / totalPosSegs : 0;
    if (isPos) {
      prAuc += prec * (rec - prevRecall);
      prevRecall = rec;
    }
  }
  prAuc = roundTo(prAuc, 3);
  const baselinePrAuc = roundTo(totalPosSegs / ranked.length, 3);

  const status =
    matchedCrashTotal >= 50
      ? liftOverRandom >= 1.25
        ? 'INDEPENDENTLY_EVALUATED'
        : 'VALIDATION_FAILED'
      : 'PRELIMINARY_EVALUATION';

  return {
    status,
    genuineCrashRecordsCount: realCrashes.length,
    matchedToSegmentsCount: matchedCrashTotal,
    segmentsEvaluated: ranked.length,
    positiveCrashSegments: totalPosSegs,
    metrics: {
      top20PctCrashCaptureRate: top20CrashCaptureRate,
      precisionAtTop20Pct: precisionAt20,
      recallAtTop20Pct: recallAt20,
      randomBaselineCaptureRate: randomBaselineCapture,
      liftOverRandomBaseline: liftOverRandom,
      prAuc,
      randomBaselinePrAuc: baselinePrAuc
    }
  };
}

/**
 * Unified 7-Domain Scientific Validation Dashboard Response (Phase 9)
 */
export async function buildComprehensiveValidationReport({ corridorId = null } = {}) {
  const [
    speedVal,
    crashVal,
    signVal,
    driftStatus,
    realSurveys,
    reviewedDesignCount,
    validCheckpointObs,
    nightImgs,
    dayImgs,
    markingObs,
    verifiedTrackers,
    verifiedKb
  ] = await Promise.all([
    runV10SpeedPredictionValidation({ corridorId }),
    evaluateRiskRankingVsHistoricalCrashes(corridorId),
    getSignAuditValidationSummary(corridorId),
    detectModelDriftStatus(),
    RoadSurvey.countDocuments({ provenanceStatus: { $ne: 'SYNTHETIC_DEMO' } }),
    RoadDesignAssessment.countDocuments({
      supportingEvidence: /\[(APPROVED|REJECTED|INSPECTION_ASSIGNED)\]/
    }),
    SpeedComplianceObservation.countDocuments({
      provenanceMode: 'REAL_GPS',
      'qualityValidation.validForAnalytics': true
    }),
    RoadImageEvidence.countDocuments({ isSampleDemo: false, lightingContext: 'NIGHTTIME' }),
    RoadImageEvidence.countDocuments({ isSampleDemo: false, lightingContext: 'DAYTIME' }),
    RoadMarkingObservation.countDocuments({ provenanceStatus: { $ne: 'SYNTHETIC_DEMO' } }),
    InterventionTracker.countDocuments({ 'evaluationSummary.dataSourceMode': 'VERIFIED_FIELD_DATA' }),
    EffectivenessKnowledgeBase.countDocuments({ dataOrigin: 'VERIFIED_FIELD_OUTCOME' })
  ]);

  const mapSpeedStatus = (s) => {
    if (VALIDATION_STATUS_TAXONOMY.includes(s)) return s;
    if (s === 'EVALUATED') return 'INDEPENDENTLY_EVALUATED';
    return 'NOT_EVALUATED';
  };

  return {
    generatedAt: new Date().toISOString(),
    taxonomy: VALIDATION_STATUS_TAXONOMY,
    scientificIntegrityNotice:
      'Passing automated software unit/integration/E2E tests verifies engineering correctness ONLY — never empirical road-safety or crash-reduction accuracy. Every domain below reports its true empirical validation state.',
    availableFieldCsvTemplates: Object.keys(FIELD_COLLECTION_CSV_TEMPLATES).map((k) => ({
      type: k,
      endpoint: `/api/v10/field/templates/${k}.csv`,
      filename: FIELD_COLLECTION_CSV_TEMPLATES[k].filename
    })),
    domains: {
      operatingSpeedPrediction: {
        status: mapSpeedStatus(speedVal?.validationStatus || speedVal?.status),
        drift: driftStatus,
        details: speedVal
      },
      riskRankingVsHistoricalCrashes: crashVal,
      roadDesignAudit: {
        status:
          reviewedDesignCount >= 30 && realSurveys >= 20
            ? 'FIELD_VERIFIED'
            : reviewedDesignCount > 0 || realSurveys > 0
              ? 'INSUFFICIENT_DATA'
              : 'NOT_EVALUATED',
        realFieldSurveysCount: realSurveys,
        humanReviewedAssessmentsCount: reviewedDesignCount,
        reason:
          reviewedDesignCount < 30
            ? 'Requires independent physical geometry field audits (width, shoulder, curve radius, median) across >= 30 segments.'
            : null
      },
      speedComplianceMonitoring: {
        status:
          validCheckpointObs >= 50
            ? 'PRELIMINARY_EVALUATION'
            : validCheckpointObs > 0
              ? 'INSUFFICIENT_DATA'
              : 'NOT_EVALUATED',
        validRealGpsCheckpointTraversals: validCheckpointObs,
        reason:
          validCheckpointObs < 50
            ? 'Requires >= 50 genuine smartphone GPS checkpoint traversals cross-checked against independent speed reference.'
            : null
      },
      signAuditAi: signVal,
      nightVisibilityAssessment: {
        status:
          dayImgs >= 20 && nightImgs >= 20 && markingObs >= 20
            ? 'PRELIMINARY_EVALUATION'
            : dayImgs + nightImgs + markingObs > 0
              ? 'INSUFFICIENT_DATA'
              : 'NOT_EVALUATED',
        realDaytimeImages: dayImgs,
        realNighttimeImages: nightImgs,
        realMarkingInspections: markingObs,
        reason:
          dayImgs < 20 || nightImgs < 20
            ? 'Requires paired daytime/nighttime physical visibility audits and retroreflectometer calibration (not ordinary smartphone photos alone).'
            : null
      },
      interventionEffectiveness: {
        status:
          verifiedTrackers >= 5
            ? 'PRELIMINARY_EVALUATION'
            : verifiedTrackers > 0
              ? 'INSUFFICIENT_DATA'
              : 'NOT_EVALUATED',
        verifiedPostImplementationTrackers: verifiedTrackers,
        verifiedKnowledgeBaseEntries: verifiedKb,
        reason:
          verifiedTrackers === 0
            ? 'No verified post-implementation field outcomes recorded yet; simulated outcomes are excluded from empirical validation.'
            : null
      }
    }
  };
}
