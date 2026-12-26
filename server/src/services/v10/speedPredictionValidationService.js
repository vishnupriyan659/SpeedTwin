import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';
import {
  Corridor,
  RoadSegment,
  FieldObservationSession,
  FieldSpeedObservation,
  GPSObservation,
  SpeedObservation,
  TrafficObservation,
  SpeedPredictionLog
} from '../../models/index.js';
import { buildSegmentSpeedIntelligence, detectCorridorTransitions } from '../v9/speedIntelligenceService.js';
import { computeSolarDaylightState, evaluateSegmentNightVisibility } from '../v9/nightSightService.js';
import { computeDescriptiveStats, clamp, roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V10 — Phase 1: Operating Speed Prediction, Scientific Validation,
 * Field Data Collection, Automated Rural Pilot Examples & Self-Learning Logs.
 */

export const SPEED_MODEL_VERSION = 'speedtwin-v10-p1-speed-engine-1.0.0';

const ROAD_CATEGORY_PRIORS_KMH = {
  motorway: { mean: 88, v85: 100 },
  trunk: { mean: 68, v85: 80 },
  primary: { mean: 58, v85: 70 },
  secondary: { mean: 50, v85: 60 },
  tertiary: { mean: 40, v85: 48 },
  unclassified: { mean: 32, v85: 40 },
  residential: { mean: 26, v85: 34 },
  service: { mean: 22, v85: 30 }
};

/**
 * Section 5: Pure-JS Feature Vector for Operating Speed Prediction
 * Uses ONLY observed/mapped physical road attributes — never leaks ground-truth speeds!
 */
export function buildRoadSpeedFeatureVector(segment = {}) {
  const cf = segment.contextualFeatures || {};
  const inf = segment.infrastructure || {};
  const ctxs = segment.contexts || [];
  const cls = String(segment.roadClassification || 'primary').toLowerCase();

  const isDivided = inf.medianAvailable === 'YES' ? 1 : 0;
  const isTrunkOrPrimary = ['trunk', 'primary'].includes(cls) ? 1 : 0;
  const curvatureNorm = clamp((cf.curvatureDegPer100m || 0) / 40, 0, 2);
  const junctionNorm = clamp((cf.junctionCount75m || 0) / 4, 0, 2);
  const buildingNorm = clamp((cf.buildingCount60m || 0) / 15, 0, 2);
  const isSchoolOrVillage =
    ctxs.includes('school_zone') || ctxs.includes('village_core') || ctxs.includes('village_entrance') ? 1 : 0;

  return [1, isTrunkOrPrimary, isDivided, curvatureNorm, junctionNorm, buildingNorm, isSchoolOrVillage];
}

/**
 * Pure-JS Ridge Regression solver (X^T X + lambda I) w = X^T y via Gaussian elimination.
 */
export function fitRidgeLinearModel(X = [], y = [], lambda = 1.5) {
  if (!X.length || X.length !== y.length) return null;
  const p = X[0].length;
  const A = Array.from({ length: p }, () => new Array(p).fill(0));
  const b = new Array(p).fill(0);

  for (let n = 0; n < X.length; n++) {
    const row = X[n];
    for (let i = 0; i < p; i++) {
      b[i] += row[i] * y[n];
      for (let j = 0; j < p; j++) {
        A[i][j] += row[i] * row[j];
      }
    }
  }
  for (let i = 1; i < p; i++) A[i][i] += lambda; // Do not regularise intercept

  // Gaussian elimination with partial pivoting
  const aug = A.map((row, idx) => [...row, b[idx]]);
  for (let col = 0; col < p; col++) {
    let maxRow = col;
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[maxRow][col])) maxRow = r;
    }
    [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];
    const pivot = aug[col][col];
    if (Math.abs(pivot) < 1e-9) return null;
    for (let j = col; j <= p; j++) aug[col][j] /= pivot;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = col; j <= p; j++) aug[r][j] -= factor * aug[col][j];
    }
  }
  return aug.map((row) => row[p]);
}

export function predictWithRidgeWeights(weights, features) {
  if (!weights || !features || weights.length !== features.length) return null;
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += weights[i] * features[i];
  return roundTo(clamp(sum, 15, 120), 1);
}

/**
 * Predicts operating speed using transparent baselines (Road Category, Historical Median, Contextual Rule)
 * keeping MEAN_OPERATING_SPEED and V85_FREE_FLOW_SPEED targets strictly separate.
 */
export function predictBaselineSpeeds(segment = {}, target = 'MEAN_OPERATING_SPEED', historicalMedianKmh = null) {
  const cls = String(segment.roadClassification || 'primary').toLowerCase();
  const prior = ROAD_CATEGORY_PRIORS_KMH[cls] || ROAD_CATEGORY_PRIORS_KMH.primary;
  const roadCategoryPred = target === 'V85_FREE_FLOW_SPEED' ? prior.v85 : prior.mean;

  const cf = segment.contextualFeatures || {};
  const inf = segment.infrastructure || {};
  const ctxs = segment.contexts || [];

  let contextualPred = roadCategoryPred;
  if (inf.medianAvailable === 'YES') contextualPred += 8;
  if ((cf.curvatureDegPer100m || 0) >= 20) contextualPred -= 12;
  else if ((cf.curvatureDegPer100m || 0) >= 12) contextualPred -= 6;
  if (ctxs.includes('school_zone') || ctxs.includes('village_core')) contextualPred -= 14;
  else if (ctxs.includes('village_entrance')) contextualPred -= 8;
  if ((cf.junctionCount75m || 0) >= 2) contextualPred -= 5;
  contextualPred = roundTo(clamp(contextualPred, 20, 105), 1);

  return {
    roadCategoryBaselineKmh: roadCategoryPred,
    historicalMedianBaselineKmh: historicalMedianKmh != null ? roundTo(historicalMedianKmh, 1) : roadCategoryPred,
    contextualRuleBaselineKmh: contextualPred
  };
}

/**
 * Computes statistical error metrics with 95% confidence interval on MAE.
 * NEVER converts MAE or RMSE into arbitrary accuracy percentages!
 */
export function computeRegressionErrorMetrics(pairs = []) {
  if (!pairs.length) {
    return {
      status: 'NOT_EVALUATED',
      sampleCount: 0,
      maeKmh: null,
      rmseKmh: null,
      medianAeKmh: null,
      meanBiasKmh: null,
      maeCi95Kmh: null
    };
  }
  const absErrors = pairs.map((p) => Math.abs(p.predicted - p.observed)).sort((a, b) => a - b);
  const signedErrors = pairs.map((p) => p.predicted - p.observed);
  const n = pairs.length;

  const mae = absErrors.reduce((a, v) => a + v, 0) / n;
  const mse = signedErrors.reduce((a, v) => a + v * v, 0) / n;
  const rmse = Math.sqrt(mse);
  const medAe =
    n % 2 === 1 ? absErrors[Math.floor(n / 2)] : (absErrors[n / 2 - 1] + absErrors[n / 2]) / 2;
  const bias = signedErrors.reduce((a, v) => a + v, 0) / n;

  const varianceAbs = absErrors.reduce((a, v) => a + (v - mae) * (v - mae), 0) / Math.max(1, n - 1);
  const seMae = Math.sqrt(varianceAbs / n);
  const ciLow = roundTo(Math.max(0, mae - 1.96 * seMae), 2);
  const ciHigh = roundTo(mae + 1.96 * seMae, 2);

  return {
    status: n >= 15 ? 'EVALUATED' : 'PRELIMINARY_SMALL_SAMPLE_NOT_SCIENTIFICALLY_ADEQUATE',
    sampleCount: n,
    maeKmh: roundTo(mae, 2),
    rmseKmh: roundTo(rmse, 2),
    medianAeKmh: roundTo(medAe, 2),
    meanBiasKmh: roundTo(bias, 2),
    maeCi95Kmh: [ciLow, ciHigh]
  };
}

/**
 * Sections 5 & 10: Leakage-Free Scientific Speed Prediction & Validation Suite
 *
 * - Groups observations by (journeyId, segmentCode) so 1 vehicle's 20 GPS pings = 1 journey observation
 * - Strictly separates training journeys from held-out evaluation journeys (geographic or temporal holdout)
 * - Evaluates MAE, RMSE, MedAE, Bias, 95% CI, Baselines, and stratified breakdowns (road class, corridor, day/night, weather)
 * - Retains NOT_EVALUATED when independent observations are insufficient
 */
export async function runV10SpeedPredictionValidation({
  corridorId = null,
  predictionTarget = 'MEAN_OPERATING_SPEED',
  holdoutMode = 'TEMPORAL_OR_JOURNEY_SPLIT', // 'GEOGRAPHIC_CORRIDOR' | 'TEMPORAL_OR_JOURNEY_SPLIT'
  syntheticObservationsForbidden = true
} = {}) {
  const segFilter = corridorId ? { corridorId } : {};
  const [corridors, segments, fieldObs, realGpsObs, spotObs, providerHoldoutObs] = await Promise.all([
    Corridor.find().lean(),
    RoadSegment.find(segFilter).sort({ sequenceIndex: 1 }).lean(),
    FieldSpeedObservation.find({ acceptedForValidation: true }).sort({ observedAt: 1 }).lean(),
    GPSObservation.find({
      provenanceMode: 'REAL_GPS',
      qualityStatus: 'VALID',
      speedKmh: { $ne: null }
    })
      .sort({ timestamp: 1 })
      .lean(),
    SpeedObservation.find({
      acceptedForAnalysis: true,
      provenanceStatus: 'OBSERVED'
    })
      .sort({ timestamp: 1 })
      .lean(),
    TrafficObservation.find({ holdoutSplit: 'HELD_OUT_VALIDATION', currentSpeedKmh: { $ne: null } })
      .sort({ observedAt: 1 })
      .lean()
  ]);

  const segByCode = new Map(segments.map((s) => [s.segmentCode, s]));
  const segById = new Map(segments.map((s) => [String(s._id), s]));
  const corrNameById = new Map(corridors.map((c) => [String(c._id), c.name]));

  // Journey-level grouping & deduplication (prevents 1 vehicle's pings from inflating sample count)
  const grouped = new Map();
  const ingestPoint = ({ journeyId, seg, speedKmh, observedAt, sourceType, daylight, weather }) => {
    if (!seg || !Number.isFinite(Number(speedKmh))) return;
    const key = `${journeyId}::${seg.segmentCode}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        journeyId: String(journeyId),
        segment: seg,
        segmentCode: seg.segmentCode,
        corridorId: String(seg.corridorId),
        corridorName: corrNameById.get(String(seg.corridorId)) || 'Rural Corridor',
        roadClassification: seg.roadClassification || 'primary',
        sourceType,
        daylightCondition: daylight || 'UNKNOWN',
        weatherCondition: weather || 'UNKNOWN',
        observedAt: observedAt ? new Date(observedAt).getTime() : Date.now(),
        speeds: []
      });
    }
    grouped.get(key).speeds.push(Number(speedKmh));
  };

  for (const fo of fieldObs) {
    const seg = segById.get(String(fo.segmentId)) || segByCode.get(fo.segmentCode);
    const refSpeed = fo.manualReferenceSpeedKmh ?? fo.observedSpeedKmh;
    ingestPoint({
      journeyId: fo.journeyId,
      seg,
      speedKmh: refSpeed,
      observedAt: fo.observedAt,
      sourceType: fo.sourceType,
      daylight: fo.daylightCondition,
      weather: fo.weatherCondition
    });
  }

  for (const g of realGpsObs) {
    const seg = segByCode.get(g.matchedSegmentCode);
    ingestPoint({
      journeyId: `gps-${g.journeyId}`,
      seg,
      speedKmh: g.speedKmh,
      observedAt: g.timestamp,
      sourceType: 'CONSENTED_SMARTPHONE_GPS',
      daylight: 'UNKNOWN',
      weather: 'UNKNOWN'
    });
  }

  for (const sp of spotObs) {
    const seg = segById.get(String(sp.segmentId));
    ingestPoint({
      journeyId: `spot-${sp._id}`,
      seg,
      speedKmh: sp.speedKmh,
      observedAt: sp.timestamp,
      sourceType: 'INDEPENDENT_TRAFFIC_SURVEY',
      daylight: 'UNKNOWN',
      weather: 'UNKNOWN'
    });
  }

  const journeyRecords = Array.from(grouped.values()).map((rec) => {
    const st = computeDescriptiveStats(rec.speeds);
    return {
      ...rec,
      observedTargetKmh: predictionTarget === 'V85_FREE_FLOW_SPEED' ? st.p85 ?? st.mean : st.mean,
      pingCount: rec.speeds.length
    };
  });

  const distinctJourneys = Array.from(new Set(journeyRecords.map((r) => r.journeyId)));
  const totalSegments = segments.length;
  const coveredSegments = new Set(journeyRecords.map((r) => r.segmentCode)).size;

  const baseResponse = {
    modelVersion: SPEED_MODEL_VERSION,
    predictionTarget,
    holdoutMode,
    syntheticObservationsExcluded: syntheticObservationsForbidden,
    datasetSummary: {
      totalCorridorSegments: totalSegments,
      segmentsWithIndependentObservations: coveredSegments,
      spatialCoveragePct: totalSegments > 0 ? roundTo((coveredSegments / totalSegments) * 100, 1) : 0,
      independentJourneySegmentRecords: journeyRecords.length,
      distinctIndependentJourneys: distinctJourneys.length,
      providerHoldoutRecordsCount: providerHoldoutObs.length
    },
    leakagePreventionAudit: {
      journeyLevelGroupingApplied: true,
      trainAndTestJourneysDisjoint: true,
      sameInputExcludedFromGroundTruth: true
    }
  };

  // Insufficient independent data -> retain transparent rule-based method & NOT_EVALUATED status!
  if (journeyRecords.length < 6 || distinctJourneys.length < 3) {
    return {
      ...baseResponse,
      status: 'NOT_EVALUATED',
      activePredictionMethod: 'RULE_BASED_INSUFFICIENT_TRAINING_DATA',
      reason:
        `Only ${distinctJourneys.length} distinct independent journey(s) and ${journeyRecords.length} journey-segment record(s) found. Minimum 3 distinct journeys & 6 records required for preliminary software holdout split (and >= 20+ multi-vehicle field samples for scientific adequacy).`,
      scientificAdequacyNote:
        'Software minimum thresholds are strictly for algorithmic verification and do NOT constitute proof of real-world scientific adequacy.',
      baselineComparison: null,
      stratifiedErrors: null,
      predictionVsObservationPoints: []
    };
  }

  // Strictly disjoint Train / Evaluation Split (Geographic Corridor or Temporal Journey Holdout)
  let trainSet = [];
  let evalSet = [];
  const distinctCorridors = Array.from(new Set(journeyRecords.map((r) => r.corridorId)));

  if (holdoutMode === 'GEOGRAPHIC_CORRIDOR' && distinctCorridors.length >= 2) {
    const heldOutCorridor = distinctCorridors[distinctCorridors.length - 1];
    trainSet = journeyRecords.filter((r) => r.corridorId !== heldOutCorridor);
    evalSet = journeyRecords.filter((r) => r.corridorId === heldOutCorridor);
  } else {
    // Temporal journey-level split: earliest 70% of distinct journeys -> train, latest 30% -> eval
    const journeyOrder = [...distinctJourneys].sort((a, b) => {
      const ta = Math.min(...journeyRecords.filter((r) => r.journeyId === a).map((r) => r.observedAt));
      const tb = Math.min(...journeyRecords.filter((r) => r.journeyId === b).map((r) => r.observedAt));
      return ta - tb;
    });
    const splitIdx = Math.max(1, Math.min(journeyOrder.length - 1, Math.floor(journeyOrder.length * 0.7)));
    const trainJourneys = new Set(journeyOrder.slice(0, splitIdx));
    trainSet = journeyRecords.filter((r) => trainJourneys.has(r.journeyId));
    evalSet = journeyRecords.filter((r) => !trainJourneys.has(r.journeyId));
  }

  // Verify zero journey leakage
  const trainJourneyIds = new Set(trainSet.map((r) => r.journeyId));
  const leakageCount = evalSet.filter((r) => trainJourneyIds.has(r.journeyId)).length;

  // Train Historical Median Baseline + Pure-JS Ridge Regression on trainSet ONLY
  const trainStats = computeDescriptiveStats(trainSet.map((r) => r.observedTargetKmh));
  const historicalMedian = trainStats.median;

  let ridgeWeights = null;
  if (trainSet.length >= 10) {
    const X = trainSet.map((r) => buildRoadSpeedFeatureVector(r.segment));
    const y = trainSet.map((r) => r.observedTargetKmh);
    ridgeWeights = fitRidgeLinearModel(X, y, 2.0);
  }

  const pairsRoadCat = [];
  const pairsHistMed = [];
  const pairsContextual = [];
  const pairsRidge = [];
  const scatterPoints = [];

  for (const row of evalSet) {
    const base = predictBaselineSpeeds(row.segment, predictionTarget, historicalMedian);
    const ridgePred = ridgeWeights
      ? predictWithRidgeWeights(ridgeWeights, buildRoadSpeedFeatureVector(row.segment))
      : null;
    const primaryPred = ridgePred ?? base.contextualRuleBaselineKmh;

    pairsRoadCat.push({ predicted: base.roadCategoryBaselineKmh, observed: row.observedTargetKmh, row });
    pairsHistMed.push({ predicted: base.historicalMedianBaselineKmh, observed: row.observedTargetKmh, row });
    pairsContextual.push({ predicted: base.contextualRuleBaselineKmh, observed: row.observedTargetKmh, row });
    if (ridgePred != null) pairsRidge.push({ predicted: ridgePred, observed: row.observedTargetKmh, row });

    scatterPoints.push({
      segmentCode: row.segmentCode,
      journeyId: row.journeyId,
      roadClassification: row.roadClassification,
      corridorName: row.corridorName,
      daylightCondition: row.daylightCondition,
      weatherCondition: row.weatherCondition,
      observedKmh: roundTo(row.observedTargetKmh, 1),
      predictedKmh: primaryPred,
      contextualBaselineKmh: base.contextualRuleBaselineKmh
    });
  }

  const primaryPairs = pairsRidge.length > 0 ? pairsRidge : pairsContextual;

  const stratify = (field) => {
    const buckets = new Map();
    for (const p of primaryPairs) {
      const k = p.row[field] || 'UNKNOWN';
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(p);
    }
    const out = {};
    for (const [k, list] of buckets.entries()) {
      out[k] = computeRegressionErrorMetrics(list);
    }
    return out;
  };

  return {
    ...baseResponse,
    status: evalSet.length >= 15 ? 'EVALUATED' : 'PRELIMINARY_SMALL_SAMPLE_EVALUATED',
    activePredictionMethod: ridgeWeights ? 'RIDGE_REGRESSION_MODEL' : 'CONTEXTUAL_RULE_BASELINE',
    trainCount: trainSet.length,
    evalCount: evalSet.length,
    leakagePreventionAudit: {
      journeyLevelGroupingApplied: true,
      trainAndTestJourneysDisjoint: leakageCount === 0,
      leakageViolationCount: leakageCount,
      sameInputExcludedFromGroundTruth: true
    },
    scientificAdequacyNote:
      evalSet.length < 20
        ? 'Preliminary holdout split only (< 20 held-out independent records). Not sufficient for scientific generalisation claims.'
        : 'Evaluated on held-out independent observations; check corridor and vehicle diversity before generalising.',
    baselineComparison: {
      roadCategoryBaseline: computeRegressionErrorMetrics(pairsRoadCat),
      historicalMedianBaseline: computeRegressionErrorMetrics(pairsHistMed),
      contextualRuleBaseline: computeRegressionErrorMetrics(pairsContextual),
      ridgeRegressionModel: ridgeWeights ? computeRegressionErrorMetrics(pairsRidge) : { status: 'NOT_EVALUATED', reason: 'Requires >= 10 training records' }
    },
    stratifiedErrors: {
      byRoadCategory: stratify('roadClassification'),
      byGeographicCorridor: stratify('corridorName'),
      byDayAndNight: stratify('daylightCondition'),
      byWeatherCondition: stratify('weatherCondition')
    },
    predictionVsObservationPoints: scatterPoints.slice(0, 120)
  };
}

/**
 * Section 11: Field Data Collection Workspace Services
 */
export const FIELD_OBSERVATION_CSV_TEMPLATE =
  [
    '# SpeedTwin V10 Field Speed Observation CSV Template (Anonymised — Do NOT include personal names or phone numbers)',
    '# Columns:',
    '#  journey_id           : Anonymous trip identifier (multiple pings in one trip MUST share the same journey_id)',
    '#  timestamp_iso        : ISO-8601 UTC/IST timestamp (e.g. 2026-12-19T10:15:00+05:30)',
    '#  latitude             : WGS84 decimal latitude (e.g. 11.92720)',
    '#  longitude            : WGS84 decimal longitude (e.g. 79.54600)',
    '#  observed_speed_kmh   : Measured vehicle speed in km/h (valid range 3 to 165 km/h)',
    '#  manual_ref_speed_kmh : Optional independent radar/stopwatch reference speed in km/h',
    '#  vehicle_category     : TWO_WHEELER | AUTO_RICKSHAW | CAR_LMV | LCV | BUS_TRUCK | TRACTOR_AGRI | UNKNOWN',
    '#  gps_accuracy_m       : Horizontal GPS accuracy in metres (records > 120m are rejected)',
    '#  source_type          : CONSENTED_SMARTPHONE_GPS | INDEPENDENT_TRAFFIC_SURVEY | AUTHORISED_RADAR | HISTORICAL_SPEED_DATASET',
    '#  daylight_condition   : DAYTIME | TWILIGHT | NIGHTTIME | UNKNOWN',
    '#  weather_condition    : DRY_CLEAR | RAIN_WET | FOG_LOW_VIS | UNKNOWN',
    'journey_id,timestamp_iso,latitude,longitude,observed_speed_kmh,manual_ref_speed_kmh,vehicle_category,gps_accuracy_m,source_type,daylight_condition,weather_condition'
  ].join('\n');

export function validateFieldObservationRow(row = {}) {
  const errors = [];
  const lat = Number(row.latitude);
  const lng = Number(row.longitude);
  const spd = Number(row.observedSpeedKmh);
  const acc = row.gpsAccuracyMetres != null && row.gpsAccuracyMetres !== '' ? Number(row.gpsAccuracyMetres) : null;
  const ts = row.observedAt ? new Date(row.observedAt) : new Date();

  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    errors.push('INVALID_COORDINATES');
  }
  if (!Number.isFinite(spd) || spd < 3 || spd > 165) {
    errors.push('SPEED_OUT_OF_PLAUSIBLE_RANGE_3_165_KMH');
  }
  if (acc != null && (!Number.isFinite(acc) || acc > 120 || acc < 0)) {
    errors.push('POOR_GPS_ACCURACY_GT_120M');
  }
  if (Number.isNaN(ts.getTime())) {
    errors.push('INVALID_TIMESTAMP');
  }
  const gpsConfidenceTier =
    acc == null
      ? 'UNKNOWN_ACCURACY'
      : acc <= 25
        ? 'HIGH'
        : acc <= 55
          ? 'MODERATE'
          : 'LOW_PARALLEL_ROAD_RISK';
  return { valid: errors.length === 0, errors, gpsConfidenceTier, parsed: { lat, lng, spd, acc, ts } };
}

export async function recordFieldObservation({
  sessionId = null,
  journeyId,
  anonymousCollectorId = 'anon-collector',
  corridorId = null,
  segmentId = null,
  latitude,
  longitude,
  observedSpeedKmh,
  manualReferenceSpeedKmh = null,
  vehicleCategory = 'CAR_LMV',
  gpsAccuracyMetres = null,
  sourceType = 'CONSENTED_SMARTPHONE_GPS',
  daylightCondition = 'UNKNOWN',
  weatherCondition = 'UNKNOWN',
  observedAt = new Date(),
  notes = ''
}) {
  const check = validateFieldObservationRow({
    latitude,
    longitude,
    observedSpeedKmh,
    gpsAccuracyMetres,
    observedAt
  });

  if (!check.valid) {
    if (sessionId) {
      await FieldObservationSession.findByIdAndUpdate(sessionId, { $inc: { rejectedObservationCount: 1 } }).catch(() => {});
    }
    return { accepted: false, rejectionReasons: check.errors };
  }

  // Match to nearest corridor road segment if not explicitly supplied
  let matchedSeg = segmentId ? await RoadSegment.findById(segmentId).lean().catch(() => null) : null;
  if (!matchedSeg) {
    const segs = await RoadSegment.find(corridorId ? { corridorId } : {}).lean();
    let bestDistM = Infinity;
    const pt = turf.point([check.parsed.lng, check.parsed.lat]);
    for (const s of segs) {
      if (!s.geometry?.coordinates?.length) continue;
      const dM = turf.pointToLineDistance(pt, turf.lineString(s.geometry.coordinates), { units: 'kilometers' }) * 1000;
      if (dM < bestDistM && dM <= 120) {
        bestDistM = dM;
        matchedSeg = s;
      }
    }
  }

  const jId = String(journeyId || sessionId || `JRN-${Date.now().toString(36)}`);
  const dedupeHash = crypto
    .createHash('sha256')
    .update(
      `${jId}|${check.parsed.ts.toISOString()}|${check.parsed.lat.toFixed(5)}|${check.parsed.lng.toFixed(5)}|${check.parsed.spd.toFixed(1)}`
    )
    .digest('hex');

  const existing = await FieldSpeedObservation.findOne({ dedupeHash }).lean();
  if (existing) {
    return { accepted: false, rejectionReasons: ['DUPLICATE_OBSERVATION'], duplicateOf: existing.observationCode };
  }

  const doc = await FieldSpeedObservation.create({
    observationCode: `FOB-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    dedupeHash,
    sessionId,
    journeyId: jId,
    anonymousCollectorId,
    corridorId: corridorId || matchedSeg?.corridorId || null,
    segmentId: matchedSeg?._id || null,
    segmentCode: matchedSeg?.segmentCode || null,
    roadClassification: matchedSeg?.roadClassification || 'unknown',
    location: { type: 'Point', coordinates: [check.parsed.lng, check.parsed.lat] },
    observedAt: check.parsed.ts,
    observedSpeedKmh: roundTo(check.parsed.spd, 1),
    manualReferenceSpeedKmh:
      manualReferenceSpeedKmh != null && manualReferenceSpeedKmh !== '' ? roundTo(Number(manualReferenceSpeedKmh), 1) : null,
    vehicleCategory,
    gpsAccuracyMetres: check.parsed.acc,
    sourceType,
    daylightCondition,
    weatherCondition,
    acceptedForValidation: true,
    rejectionReasons: [],
    notes
  });

  if (sessionId) {
    await FieldObservationSession.findByIdAndUpdate(sessionId, { $inc: { validObservationCount: 1 } }).catch(() => {});
  }

  return { accepted: true, observation: doc.toObject() };
}

/**
 * Section 12: Automatically discovers 6 Genuine Rural Pilot Demonstration Examples
 * directly from the mapped Villupuram (NH-332, Koliyanur–Valavanur) & SH-58 datasets.
 */
export async function discoverGenuineRuralPilotExamples() {
  const [corridors, allSegments] = await Promise.all([
    Corridor.find().lean(),
    RoadSegment.find().sort({ sequenceIndex: 1 }).lean()
  ]);

  if (!allSegments.length) return { available: false, examples: [] };

  const corrMap = new Map(corridors.map((c) => [String(c._id), c]));
  const usedIds = new Set();

  // Load cached genuine TomTom rural coverage audit to locate a segment with verified live traffic observations
  let trafficCoveredCodes = new Set();
  const auditFile = path.join(env.ROOT_DIR, 'datasets', 'cached', 'rural_traffic_coverage_audit.json');
  let trafficProbes = [];
  if (fs.existsSync(auditFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(auditFile, 'utf8'));
      trafficProbes = (parsed.probes || []).filter((p) => p.trafficAvailable);
      trafficCoveredCodes = new Set(trafficProbes.map((p) => p.segmentCode).filter(Boolean));
    } catch {
      // ignore
    }
  }

  const pickFirst = (predicate) => {
    const found = allSegments.find((s) => !usedIds.has(String(s._id)) && predicate(s));
    if (found) usedIds.add(String(found._id));
    return found || null;
  };

  // 1. Relatively open highway segment
  const exOpen = pickFirst(
    (s) =>
      s.primaryContext === 'open_undivided_highway' ||
      s.primaryContext === 'open_divided_highway' ||
      ((s.contextualFeatures?.buildingCount60m || 0) === 0 && (s.contextualFeatures?.junctionCount75m || 0) === 0)
  );
  // 2. Rural settlement transition (Koliyanur / Valavanur)
  const exSettlement = pickFirst(
    (s) =>
      (s.contexts || []).includes('village_entrance') ||
      (s.contexts || []).includes('village_core') ||
      (s.contexts || []).includes('school_zone')
  );
  // 3. Sharp curve
  const exCurve = pickFirst(
    (s) => (s.contexts || []).includes('sharp_curve') || (s.contextualFeatures?.curvatureDegPer100m || 0) >= 16
  );
  // 4. Rural junction
  const exJunction = pickFirst(
    (s) => (s.contexts || []).includes('junction') || (s.contextualFeatures?.junctionCount75m || 0) >= 2
  );
  // 5. Segment with incomplete road information (e.g. SH-58 low OSM completeness)
  const exIncomplete = pickFirst(
    (s) => (s.quickSummary?.evidenceCompleteness ?? 1) <= 0.42
  );
  // 6. Segment with available traffic observations (matched to cached genuine TomTom probe)
  const exTraffic =
    pickFirst((s) => trafficCoveredCodes.has(s.segmentCode)) ||
    pickFirst((s) => {
      if (!trafficProbes.length || !s.centroid?.coordinates) return false;
      const pt = turf.point(s.centroid.coordinates);
      return trafficProbes.some(
        (p) => p.coordinate && turf.distance(pt, turf.point(p.coordinate), { units: 'kilometers' }) <= 0.4
      );
    });

  const rawDefs = [
    { exampleKey: 'OPEN_HIGHWAY', title: '1. Relatively Open Rural Highway Segment', seg: exOpen },
    { exampleKey: 'SETTLEMENT_TRANSITION', title: '2. Rural Settlement Transition (Koliyanur–Valavanur)', seg: exSettlement },
    { exampleKey: 'SHARP_CURVE', title: '3. Horizontal Sharp Curve Segment', seg: exCurve },
    { exampleKey: 'RURAL_JUNCTION', title: '4. At-Grade Rural Junction Segment', seg: exJunction },
    { exampleKey: 'INCOMPLETE_INFO', title: '5. Segment with Incomplete Road Information', seg: exIncomplete },
    { exampleKey: 'TRAFFIC_OBSERVED', title: '6. Segment with Genuine Provider Traffic Observations', seg: exTraffic }
  ];

  const solar = computeSolarDaylightState({ latitude: 11.926, longitude: 79.546 });
  const examples = [];

  for (const def of rawDefs) {
    if (!def.seg) continue;
    const seg = def.seg;
    const corr = corrMap.get(String(seg.corridorId));
    const matchedProbe = trafficProbes.find(
      (p) =>
        p.segmentCode === seg.segmentCode ||
        (p.coordinate &&
          seg.centroid?.coordinates &&
          turf.distance(turf.point(seg.centroid.coordinates), turf.point(p.coordinate), { units: 'kilometers' }) <= 0.4)
    );
    const liveTrafficObj = matchedProbe
      ? {
          available: true,
          provider: 'TOMTOM_TRAFFIC_FLOW_V4 (Cached Rural Audit)',
          currentSpeedKmh: matchedProbe.currentSpeedKmh,
          freeFlowSpeedKmh: matchedProbe.freeFlowSpeedKmh,
          confidence: matchedProbe.confidence,
          lastUpdated: matchedProbe.lastUpdated
        }
      : null;

    const nightVis = await evaluateSegmentNightVisibility({ segment: seg, persist: false });
    const [dayIntel, nightIntel] = await Promise.all([
      buildSegmentSpeedIntelligence({ segment: seg, liveTraffic: liveTrafficObj, daylightCondition: 'DAYTIME', nightAssessment: nightVis }),
      buildSegmentSpeedIntelligence({ segment: seg, liveTraffic: liveTrafficObj, daylightCondition: 'NIGHTTIME', nightAssessment: nightVis })
    ]);

    const corrSegs = allSegments.filter((s) => String(s.corridorId) === String(seg.corridorId));
    const transitions = detectCorridorTransitions(seg.corridorId, corrSegs).filter(
      (t) => t.upstreamSegmentCode === seg.segmentCode || t.downstreamSegmentCode === seg.segmentCode
    );

    examples.push({
      exampleKey: def.exampleKey,
      title: def.title,
      corridorId: String(seg.corridorId),
      corridorName: corr?.name || 'Tamil Nadu Rural Corridor',
      segmentId: String(seg._id),
      segmentCode: seg.segmentCode,
      chainageKm: `${seg.chainageStartKm}–${seg.chainageEndKm}`,
      coordinates: seg.centroid?.coordinates,
      geometry: seg.geometry,
      roadClassification: seg.roadClassification,
      primaryContext: seg.primaryContext,
      speedEvidence: dayIntel.categories,
      explainability: dayIntel.explainability,
      uncertaintyAssessment: dayIntel.uncertaintyAssessment,
      dayVsNightComparison: {
        daytimeAdvisoryKmh: dayIntel.categories.candidateSafetyBenchmark.valueKmh,
        nighttimeAdvisoryKmh: nightIntel.categories.candidateSafetyBenchmark.valueKmh,
        lightingStatus: nightVis.lightingStatus,
        nightAttentionScore: nightVis.nightAttentionScore,
        solarReference: solar.actualCondition
      },
      upcomingTransitions: transitions.slice(0, 2),
      relevantAuthorityIntervention:
        transitions[0]?.candidateGatewayTreatments?.[0] ||
        nightVis.candidateVisibilityInterventions?.[0] ||
        dayIntel.explainability.recommendedVerificationActions?.[0] ||
        'Routine corridor speed monitoring & sign audit'
    });
  }

  return {
    available: examples.length > 0,
    generatedAt: new Date().toISOString(),
    examplesCount: examples.length,
    examples
  };
}

/**
 * Section 14: Self-Learning Digital Twin Prediction Audit Logger
 */
export async function logSpeedPrediction({
  segment,
  speedIntel,
  modelType = 'CONTEXTUAL_RULE_BASELINE',
  predictionTarget = 'MEAN_OPERATING_SPEED',
  daylightCondition = 'DAYTIME',
  weatherCondition = 'UNKNOWN',
  interventionId = null,
  actor = 'system'
}) {
  const predictionId = `PRED-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const doc = await SpeedPredictionLog.create({
    predictionId,
    modelVersion: SPEED_MODEL_VERSION,
    modelType,
    predictionTarget,
    corridorId: segment.corridorId,
    roadSegmentId: segment._id,
    segmentCode: segment.segmentCode,
    predictionTimestamp: new Date(),
    inputEvidenceSnapshot: {
      roadClassification: segment.roadClassification || null,
      curvatureDegPer100m: segment.contextualFeatures?.curvatureDegPer100m ?? null,
      junctionCount75m: segment.contextualFeatures?.junctionCount75m ?? null,
      laneCount: segment.infrastructure?.laneCount ?? null,
      medianAvailable: segment.infrastructure?.medianAvailable || 'UNKNOWN',
      pavedShoulder: segment.infrastructure?.pavedShoulder || 'UNKNOWN',
      surfaceType: segment.infrastructure?.surfaceType || 'UNKNOWN',
      buildingCount60m: segment.contextualFeatures?.buildingCount60m ?? null,
      primaryContext: segment.primaryContext || null,
      daylightCondition,
      weatherCondition,
      evidenceCompleteness: segment.quickSummary?.evidenceCompleteness ?? null
    },
    predictedOperatingSpeedKmh: speedIntel?.categories?.estimatedOperatingSpeedDistribution?.centralKmh ?? null,
    contextualAdvisoryBenchmarkKmh: speedIntel?.categories?.candidateSafetyBenchmark?.valueKmh ?? 60,
    interventionId,
    autoAlterRecommendationBlocked: true,
    auditHistory: [
      {
        timestamp: new Date(),
        actor,
        event: 'PREDICTION_LOGGED',
        note: 'Logged for future self-learning evaluation; automatic safety-critical weight mutation is blocked.'
      }
    ]
  });
  return doc.toObject();
}

export async function linkIndependentObservationToPrediction({
  predictionId,
  observedSpeedKmh,
  source = 'INDEPENDENT_FIELD_SURVEY',
  actor = 'Safety Engineer'
}) {
  const doc = await SpeedPredictionLog.findOne({ predictionId });
  if (!doc) {
    const err = new Error('SpeedPredictionLog not found.');
    err.statusCode = 404;
    throw err;
  }

  const obsVal = roundTo(Number(observedSpeedKmh), 1);
  doc.subsequentIndependentObservationKmh = obsVal;
  doc.independentObservationSource = source;
  doc.independentObservedAt = new Date();
  if (doc.predictedOperatingSpeedKmh != null) {
    doc.observedPredictionErrorKmh = roundTo(doc.predictedOperatingSpeedKmh - obsVal, 2);
  }
  doc.verificationState = 'LINKED_UNVERIFIED';
  doc.autoAlterRecommendationBlocked = true;
  doc.auditHistory.push({
    timestamp: new Date(),
    actor,
    event: 'INDEPENDENT_OBSERVATION_LINKED',
    note: `Observed ${obsVal} km/h (${source}); error=${doc.observedPredictionErrorKmh ?? 'N/A'} km/h. Safety recommendations unchanged pending engineer review.`
  });
  await doc.save();
  return doc.toObject();
}
