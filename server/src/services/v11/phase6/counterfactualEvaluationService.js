import { RoadSegment } from '../../../models/index.js';
import {
  computeStatisticalSummary,
  computeDifferenceInDifferences
} from '../statisticalEvaluationService.js';
import { roundTo } from '../../../utils/stats.js';

/**
 * SpeedTwin V11 — Phase 6:
 *  - Post-Intervention Monitoring Comparability & Confounding Engine (Task 5)
 *  - Counterfactual & Matched-Control Evaluation Engine — Methods A, B, C, D, E (Tasks 6 & 7)
 */

/**
 * Outcome polarity registry:
 *  - 'LOWER_IS_BETTER': negative delta (post - pre < 0) indicates improvement (e.g., speeds, variance, crashes).
 *  - 'HIGHER_IS_BETTER': positive delta (post - pre > 0) indicates improvement (e.g., compliance %, sight distance, lighting).
 */
export const OUTCOME_POLARITY = {
  meanOperatingSpeedKmh: 'LOWER_IS_BETTER',
  p85OperatingSpeedKmh: 'LOWER_IS_BETTER',
  speedVariance: 'LOWER_IS_BETTER',
  historicalCrashCount: 'LOWER_IS_BETTER',
  verifiedSpeedCompliancePct: 'HIGHER_IS_BETTER',
  signCorrectionRatePct: 'HIGHER_IS_BETTER',
  lightingAvailabilityPct: 'HIGHER_IS_BETTER',
  measuredSightDistanceM: 'HIGHER_IS_BETTER'
};

export function classifyOutcomeDirection(metricKey, absoluteDelta, ci95 = null) {
  if (absoluteDelta == null || !Number.isFinite(absoluteDelta)) {
    return { polarity: OUTCOME_POLARITY[metricKey] || 'LOWER_IS_BETTER', direction: 'UNAVAILABLE', isBeneficial: null, isAdverse: null };
  }
  const polarity = OUTCOME_POLARITY[metricKey] || 'LOWER_IS_BETTER';
  const improvedRaw = polarity === 'LOWER_IS_BETTER' ? absoluteDelta < -0.5 : absoluteDelta > 0.5;
  const worsenedRaw = polarity === 'LOWER_IS_BETTER' ? absoluteDelta > 0.5 : absoluteDelta < -0.5;
  const ciCrossesZero = Array.isArray(ci95) && ci95.length === 2 ? ci95[0] <= 0 && ci95[1] >= 0 : false;

  if (worsenedRaw) {
    return {
      polarity,
      direction: ciCrossesZero ? 'INCONCLUSIVE_ADVERSE_LEANING' : 'ADVERSE_OUTCOME',
      isBeneficial: false,
      isAdverse: true
    };
  }
  if (improvedRaw) {
    return {
      polarity,
      direction: ciCrossesZero ? 'INCONCLUSIVE_BENEFICIAL_LEANING' : 'APPARENT_IMPROVEMENT',
      isBeneficial: !ciCrossesZero,
      isAdverse: false
    };
  }
  return { polarity, direction: 'NO_CLEAR_CHANGE', isBeneficial: false, isAdverse: false };
}

/**
 * Assesses post-intervention monitoring comparability & confounding factors (Task 5).
 */
export function assessMonitoringComparability(postRecords = [], { minRequiredSamples = 20, minObservationDays = 14 } = {}) {
  if (!Array.isArray(postRecords) || postRecords.length === 0) {
    return {
      monitoringStatus: 'MONITORING_NOT_STARTED',
      totalPostSamples: 0,
      maxObservationDays: 0,
      confoundersDetected: [],
      nonComparableFactors: [],
      readyForEvaluation: false
    };
  }

  const totalPostSamples = postRecords.reduce((s, r) => s + Number(r.independentSampleCount || r.rawSpeedSamplesKmh?.length || 0), 0);
  const maxObservationDays = Math.max(...postRecords.map((r) => Number(r.observationPeriodDays || 0)));
  const confoundersDetected = [];
  const nonComparableFactors = [];

  for (const rec of postRecords) {
    const ctx = rec.comparabilityContext || {};
    if (ctx.nearbyRoadworks) confoundersDetected.push('NEARBY_ROADWORKS_ACTIVE');
    if (ctx.enforcementChanged) confoundersDetected.push('CONCURRENT_ENFORCEMENT_CHANGE');
    if (ctx.schoolHolidays) confoundersDetected.push('SCHOOL_HOLIDAY_TRAFFIC_SHIFT');
    if (ctx.methodologyChanged) nonComparableFactors.push('OBSERVATION_METHODOLOGY_CHANGED');
    if (ctx.weatherMatch && ctx.weatherMatch !== 'MATCHED') nonComparableFactors.push(`WEATHER_MISMATCH_${ctx.weatherMatch}`);
    if (ctx.seasonMatch && ctx.seasonMatch !== 'MATCHED') nonComparableFactors.push(`SEASON_MISMATCH_${ctx.seasonMatch}`);
    if (ctx.timeOfDayMix && ctx.timeOfDayMix !== 'MATCHED') nonComparableFactors.push(`TIME_OF_DAY_MISMATCH_${ctx.timeOfDayMix}`);
    if (ctx.dayOfWeekMix && ctx.dayOfWeekMix !== 'MATCHED') nonComparableFactors.push(`DAY_OF_WEEK_MISMATCH_${ctx.dayOfWeekMix}`);
    if (ctx.meanGpsAccuracyM != null && Number(ctx.meanGpsAccuracyM) > 30) {
      nonComparableFactors.push(`DEGRADED_POST_GPS_ACCURACY_${Math.round(ctx.meanGpsAccuracyM)}M`);
    }
  }

  const uniqueConfounders = Array.from(new Set(confoundersDetected));
  const uniqueNonComp = Array.from(new Set(nonComparableFactors));

  let monitoringStatus = 'READY_FOR_EVALUATION';
  if (totalPostSamples < minRequiredSamples || maxObservationDays < minObservationDays) {
    monitoringStatus = totalPostSamples === 0 ? 'MONITORING_IN_PROGRESS' : 'INSUFFICIENT_POST_DATA';
  } else if (uniqueNonComp.length > 0) {
    monitoringStatus = 'NON_COMPARABLE_PERIODS';
  } else if (uniqueConfounders.length > 0) {
    monitoringStatus = 'CONFOUNDING_DETECTED';
  }

  return {
    monitoringStatus,
    totalPostSamples,
    maxObservationDays,
    confoundersDetected: uniqueConfounders,
    nonComparableFactors: uniqueNonComp,
    readyForEvaluation: monitoringStatus === 'READY_FOR_EVALUATION' || monitoringStatus === 'CONFOUNDING_DETECTED'
  };
}

/**
 * METHOD B — Matched Control Segment Selection using PRE-INTERVENTION covariates ONLY (Task 6).
 * Computes standardized covariate distance and covariate balance (SMD); rejects unsuitable controls.
 */
export async function findMatchedControlSegments(
  treatedSegment,
  { candidateSegments = null, maxDistanceThreshold = 0.55, limit = 3 } = {}
) {
  if (!treatedSegment) {
    return { matched: false, selectedControl: null, candidates: [], reason: 'MISSING_TREATED_SEGMENT' };
  }

  const pool = Array.isArray(candidateSegments)
    ? candidateSegments.filter((s) => String(s.segmentCode) !== String(treatedSegment.segmentCode))
    : await RoadSegment.find({ segmentCode: { $ne: treatedSegment.segmentCode } }).limit(250).lean();

  if (pool.length === 0) {
    return { matched: false, selectedControl: null, candidates: [], reason: 'NO_CANDIDATE_SEGMENTS_AVAILABLE' };
  }

  const extractCovariates = (s) => {
    const cf = s.contextualFeatures || {};
    const inf = s.infrastructure || {};
    return {
      roadClass: s.roadClassification || 'primary',
      context: s.primaryContext || 'open_undivided_highway',
      curvature: Number(cf.curvatureDegPer100m || 0),
      lanes: Number(inf.laneCount || 2),
      buildings: Number(cf.buildingCount60m || 0),
      junctions: Number(cf.junctionCount75m || 0),
      schoolNearby: cf.nearestSchoolDistM != null && cf.nearestSchoolDistM <= 250 ? 1 : 0,
      baselineSpeed: Number(s.speedEstimate?.centralEstimateKmh ?? s.benchmark?.candidateBenchmarkKmh ?? 55),
      baselineRisk: Number(s.quickSummary?.personalRisk ?? s.quickSummary?.safetyPriorityScore ?? 35)
    };
  };

  const tCov = extractCovariates(treatedSegment);
  const scored = pool.map((cand) => {
    const cCov = extractCovariates(cand);
    const dClass = tCov.roadClass === cCov.roadClass ? 0 : 0.35;
    const dCtx = tCov.context === cCov.context ? 0 : 0.25;
    const dCurv = Math.min(1, Math.abs(tCov.curvature - cCov.curvature) / 30);
    const dLanes = Math.min(1, Math.abs(tCov.lanes - cCov.lanes) / 2);
    const dBldg = Math.min(1, Math.abs(tCov.buildings - cCov.buildings) / 15);
    const dJunc = Math.min(1, Math.abs(tCov.junctions - cCov.junctions) / 3);
    const dSch = Math.abs(tCov.schoolNearby - cCov.schoolNearby);
    const dSpd = Math.min(1, Math.abs(tCov.baselineSpeed - cCov.baselineSpeed) / 25);
    const dRisk = Math.min(1, Math.abs(tCov.baselineRisk - cCov.baselineRisk) / 35);

    const covariateDistance = roundTo(
      dClass * 0.18 + dCtx * 0.16 + dCurv * 0.14 + dLanes * 0.08 + dBldg * 0.10 + dJunc * 0.10 + dSch * 0.08 + dSpd * 0.08 + dRisk * 0.08,
      4
    );
    const balanceQuality = covariateDistance <= 0.2 ? 'GOOD_BALANCE' : covariateDistance <= maxDistanceThreshold ? 'ACCEPTABLE_BALANCE' : 'POOR_BALANCE_REJECTED';

    return {
      segmentId: cand._id || null,
      segmentCode: cand.segmentCode,
      corridorId: cand.corridorId || null,
      roadClassification: cCov.roadClass,
      primaryContext: cCov.context,
      covariateDistance,
      balanceQuality,
      covariateDifferences: {
        curvatureDiffDeg: roundTo(Math.abs(tCov.curvature - cCov.curvature), 1),
        baselineSpeedDiffKmh: roundTo(Math.abs(tCov.baselineSpeed - cCov.baselineSpeed), 1),
        baselineRiskDiff: roundTo(Math.abs(tCov.baselineRisk - cCov.baselineRisk), 1),
        sameRoadClass: tCov.roadClass === cCov.roadClass,
        sameContext: tCov.context === cCov.context
      }
    };
  });

  scored.sort((a, b) => a.covariateDistance - b.covariateDistance);
  const acceptable = scored.filter((s) => s.covariateDistance <= maxDistanceThreshold);

  return {
    matched: acceptable.length > 0,
    matchingMethod: 'PRE_INTERVENTION_COVARIATE_STANDARDIZED_DISTANCE',
    postOutcomeUsedForSelection: false,
    maxDistanceThreshold,
    selectedControl: acceptable[0] || null,
    rejectedNearestReason: acceptable.length === 0 ? `Nearest candidate distance (${scored[0]?.covariateDistance}) exceeds ${maxDistanceThreshold}; control rejected.` : null,
    candidates: scored.slice(0, limit)
  };
}

/**
 * METHOD A — Simple Before-and-After Comparison (Descriptive only, zero-denominator safe).
 */
export function evaluateMethodASimpleBeforeAfter({
  metricKey = 'meanOperatingSpeedKmh',
  preValue = null,
  postValue = null,
  preSamples = [],
  postSamples = [],
  seed = 2027
} = {}) {
  const cleanPre = (preSamples || []).map(Number).filter(Number.isFinite);
  const cleanPost = (postSamples || []).map(Number).filter(Number.isFinite);

  const preStat = cleanPre.length > 0 ? computeStatisticalSummary(cleanPre, { seed, decimals: 3 }) : null;
  const postStat = cleanPost.length > 0 ? computeStatisticalSummary(cleanPost, { seed, decimals: 3 }) : null;

  const base = preValue != null && Number.isFinite(Number(preValue)) ? Number(preValue) : preStat?.mean ?? null;
  const after = postValue != null && Number.isFinite(Number(postValue)) ? Number(postValue) : postStat?.mean ?? null;

  if (base == null || after == null) {
    return {
      method: 'METHOD_A_SIMPLE_BEFORE_AFTER',
      classification: 'DESCRIPTIVE_ONLY',
      status: 'INSUFFICIENT_DATA',
      metricKey,
      baselineValue: base,
      postValue: after,
      absoluteDifference: null,
      relativeDifferencePct: null,
      ci95: null,
      reason: 'MISSING_PRE_OR_POST_VALUE'
    };
  }

  const absDiff = roundTo(after - base, 3);
  const relPct = Math.abs(base) > 1e-9 ? roundTo(((after - base) / Math.abs(base)) * 100, 2) : null;
  const relPctReason = Math.abs(base) <= 1e-9 ? 'ZERO_DENOMINATOR_RELATIVE_CHANGE_UNDEFINED' : null;

  let ci95 = null;
  if (preStat?.variance != null && postStat?.variance != null && cleanPre.length >= 2 && cleanPost.length >= 2) {
    const se = Math.sqrt(preStat.variance / cleanPre.length + postStat.variance / cleanPost.length);
    ci95 = [roundTo(absDiff - 1.96 * se, 3), roundTo(absDiff + 1.96 * se, 3)];
  }

  const dir = classifyOutcomeDirection(metricKey, absDiff, ci95);

  return {
    method: 'METHOD_A_SIMPLE_BEFORE_AFTER',
    classification: 'DESCRIPTIVE_ONLY_NOT_CAUSAL',
    status: 'COMPUTED',
    metricKey,
    baselineValue: roundTo(base, 3),
    postValue: roundTo(after, 3),
    absoluteDifference: absDiff,
    relativeDifferencePct: relPct,
    relativeDifferenceReason: relPctReason,
    ci95,
    sampleSizes: { pre: cleanPre.length || 1, post: cleanPost.length || 1 },
    directionAssessment: dir,
    limitations: 'Simple before-after lacks an untreated control group and cannot isolate regression-to-the-mean or secular/seasonal traffic shifts.'
  };
}

/**
 * METHOD D — Interrupted Time Series (Segmented OLS Regression with Lag-1 Autocorrelation Check).
 * Model: Y_t = b0 + b1*t + b2*I(post) + b3*(t - t_int)*I(post) + e_t
 */
export function evaluateMethodDInterruptedTimeSeries({ preSeries = [], postSeries = [], metricKey = 'meanOperatingSpeedKmh' } = {}) {
  const pre = (preSeries || []).map(Number).filter(Number.isFinite);
  const post = (postSeries || []).map(Number).filter(Number.isFinite);
  if (pre.length < 6 || post.length < 6) {
    return {
      method: 'METHOD_D_INTERRUPTED_TIME_SERIES',
      status: 'INSUFFICIENT_DATA',
      sampleSizes: { prePeriods: pre.length, postPeriods: post.length },
      reason: 'Interrupted Time Series requires at least 6 pre-intervention and 6 post-intervention repeated time periods.'
    };
  }

  const nPre = pre.length;
  const y = [...pre, ...post];
  const n = y.length;
  // Design matrix X: [1, t, D_post, (t - nPre)*D_post]
  const X = y.map((_, idx) => {
    const t = idx + 1;
    const d = idx >= nPre ? 1 : 0;
    const tAfter = d ? idx - nPre + 1 : 0;
    return [1, t, d, tAfter];
  });

  // Solve normal equations (X'X) beta = X'y via 4x4 Gaussian elimination
  const p = 4;
  const XtX = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty = new Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let r = 0; r < p; r++) {
      Xty[r] += X[i][r] * y[i];
      for (let c = 0; c < p; c++) XtX[r][c] += X[i][r] * X[i][c];
    }
  }
  const aug = XtX.map((row, r) => [...row, Xty[r]]);
  for (let col = 0; col < p; col++) {
    let pivot = col;
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
    }
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];
    const diag = aug[col][col];
    if (Math.abs(diag) < 1e-10) {
      return { method: 'METHOD_D_INTERRUPTED_TIME_SERIES', status: 'SINGULAR_DESIGN_MATRIX', reason: 'Collinear time-series inputs.' };
    }
    for (let c = col; c <= p; c++) aug[col][c] /= diag;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let c = col; c <= p; c++) aug[r][c] -= factor * aug[col][c];
    }
  }
  const beta = aug.map((row) => row[p]);
  const residuals = y.map((yi, i) => yi - (beta[0] + beta[1] * X[i][1] + beta[2] * X[i][2] + beta[3] * X[i][3]));

  // Lag-1 residual autocorrelation diagnostic (Durbin-Watson proxy)
  let num = 0;
  let den = 0;
  for (let i = 1; i < n; i++) num += residuals[i] * residuals[i - 1];
  for (let i = 0; i < n; i++) den += residuals[i] * residuals[i];
  const lag1Autocorr = den > 1e-12 ? roundTo(num / den, 4) : 0;

  return {
    method: 'METHOD_D_INTERRUPTED_TIME_SERIES',
    status: 'COMPUTED',
    metricKey,
    sampleSizes: { prePeriods: nPre, postPeriods: post.length },
    intercept: roundTo(beta[0], 3),
    preTrendSlopePerPeriod: roundTo(beta[1], 4),
    immediateLevelChange: roundTo(beta[2], 3),
    postTrendSlopeChangePerPeriod: roundTo(beta[3], 4),
    lag1ResidualAutocorrelation: lag1Autocorr,
    autocorrelationWarning: Math.abs(lag1Autocorr) > 0.35 ? 'HIGH_SERIAL_AUTOCORRELATION_DETECTED_OLS_SE_UNDERSTATED' : null,
    directionAssessment: classifyOutcomeDirection(metricKey, beta[2])
  };
}

/**
 * METHOD E — Crash Outcome Evaluation (strict Empirical Bayes availability guard).
 */
export function evaluateMethodECrashOutcome({
  preCrashCount = null,
  postCrashCount = null,
  preExposureYears = null,
  postExposureYears = null,
  validatedSpfAvailable = false
} = {}) {
  if (!validatedSpfAvailable) {
    return {
      method: 'METHOD_E_CRASH_OUTCOME_EVALUATION',
      empiricalBayesStatus: 'EMPIRICAL_BAYES_UNAVAILABLE',
      reason:
        'Empirical Bayes crash evaluation requires a locally calibrated Safety Performance Function (SPF), dispersion parameter, and multi-year official exposure-linked crash counts (3-5 years pre & post). Neither is currently available for NH-332/SH-58.',
      descriptiveCountRateChange:
        preCrashCount != null && postCrashCount != null && preExposureYears > 0 && postExposureYears > 0
          ? {
              preRatePerYear: roundTo(preCrashCount / preExposureYears, 3),
              postRatePerYear: roundTo(postCrashCount / postExposureYears, 3),
              caveat: 'Raw count comparison is NOT adjusted for regression-to-the-mean.'
            }
          : null
    };
  }
  return { method: 'METHOD_E_CRASH_OUTCOME_EVALUATION', empiricalBayesStatus: 'READY_FOR_SPF_EVALUATION' };
}

/**
 * Unified Counterfactual Evaluator — automatically selects the strongest defensible method
 * among Methods A, B+C (Matched Control + DiD), D (ITS), and E (Crash) and explains why.
 */
export function evaluateInterventionEffectiveness({
  metricKey = 'meanOperatingSpeedKmh',
  treatedPreSamples = [],
  treatedPostSamples = [],
  treatedPreValue = null,
  treatedPostValue = null,
  controlPreSamples = [],
  controlPostSamples = [],
  preTimeSeries = [],
  postTimeSeries = [],
  postMonitoringRecords = [],
  matchedControlInfo = null,
  independentSiteCount = 1,
  seed = 2027
} = {}) {
  const comparability = assessMonitoringComparability(postMonitoringRecords);
  const methodA = evaluateMethodASimpleBeforeAfter({
    metricKey,
    preValue: treatedPreValue,
    postValue: treatedPostValue,
    preSamples: treatedPreSamples,
    postSamples: treatedPostSamples,
    seed
  });

  const hasControlSamples = controlPreSamples.length >= 2 && controlPostSamples.length >= 2 && treatedPreSamples.length >= 2 && treatedPostSamples.length >= 2;
  const methodC = hasControlSamples
    ? computeDifferenceInDifferences({
        treatedBefore: treatedPreSamples,
        treatedAfter: treatedPostSamples,
        controlBefore: controlPreSamples,
        controlAfter: controlPostSamples,
        seed,
        decimals: 3
      })
    : { status: 'CONTROL_DATA_UNAVAILABLE', reason: 'Requires pre & post samples for both treated and matched untreated control segments.' };

  const methodD = evaluateMethodDInterruptedTimeSeries({
    preSeries: preTimeSeries,
    postSeries: postTimeSeries,
    metricKey
  });
  const methodE = evaluateMethodECrashOutcome({ validatedSpfAvailable: false });

  let selectedMethod = 'METHOD_A_SIMPLE_BEFORE_AFTER';
  let selectionRationale = 'No matched untreated control observations or 6+6 time-series periods available; falling back to descriptive simple before-and-after.';
  let primaryEffectEstimate = methodA.absoluteDifference;
  let primaryCi95 = methodA.ci95;

  if (methodC.status === 'DIFFERENCE_IN_DIFFERENCES_COMPUTED') {
    selectedMethod = 'METHOD_C_DIFFERENCE_IN_DIFFERENCES';
    selectionRationale =
      'Selected Difference-in-Differences with matched untreated control segment to control for corridor-wide secular and seasonal shifts.';
    primaryEffectEstimate = methodC.didEstimate;
    primaryCi95 = methodC.bootstrapDidCi95 || methodC.didCi95;
  } else if (methodD.status === 'COMPUTED') {
    selectedMethod = 'METHOD_D_INTERRUPTED_TIME_SERIES';
    selectionRationale =
      'Selected Interrupted Time Series segmented regression because >=6 pre and >=6 post repeated periods were available without a matched control.';
    primaryEffectEstimate = methodD.immediateLevelChange;
  }

  const direction = classifyOutcomeDirection(metricKey, primaryEffectEstimate, primaryCi95);
  const clusteredCausalInferenceWarning =
    independentSiteCount < 3
      ? `Only ${independentSiteCount} treated site(s) observed; site-clustered causal confidence intervals require >= 3 independent treated sites.`
      : null;

  return {
    evaluatedAt: new Date().toISOString(),
    metricKey,
    selectedMethod,
    selectionRationale,
    primaryEffectEstimate,
    primaryCi95,
    directionAssessment: direction,
    comparability,
    matchedControlInfo,
    clusteredCausalInferenceWarning,
    methods: {
      methodA_simpleBeforeAfter: methodA,
      methodC_differenceInDifferences: methodC,
      methodD_interruptedTimeSeries: methodD,
      methodE_crashEvaluation: methodE
    }
  };
}
