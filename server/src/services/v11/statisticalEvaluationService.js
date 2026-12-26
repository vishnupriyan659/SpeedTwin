import jStatPkg from 'jstat';
import { createSeededRng, quantileSorted, roundTo } from '../../utils/stats.js';

const jStat = jStatPkg.jStat || jStatPkg;

/**
 * SpeedTwin V11 — Reusable Statistical Evaluation Engine
 *
 * Implements mathematically rigorous, deterministic, null-safe statistical metrics:
 *  - Descriptive statistics + Student-t 95% CIs + seeded (and cluster/grouped) bootstrap 95% CIs
 *  - Regression metrics (MAE, MSE, RMSE, MedAE, Bias, R^2, P90/P95 AE)
 *  - Binary & Multiclass Classification metrics (TP/TN/FP/FN, Precision, Recall, Specificity,
 *    F1, Balanced Accuracy, Macro/Weighted averages, Confusion Matrix)
 *  - Probability calibration metrics (Brier Score, ECE, Reliability Diagram bins)
 *  - OCR Character Error Rate (CER), Bounding-Box IoU & Detection Average Precision (AP)
 *  - Before-and-After Difference-in-Differences (DiD) with uncertainty intervals
 *
 * STRICT RULE: Never replaces undefined metrics with 0. Always returns `null` with an explicit reason.
 */

export const STATISTICAL_ENGINE_VERSION = 'speedtwin-v11-stats-1.0.0';

export function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Computes Student-t critical value for two-sided 95% CI with df = n - 1.
 */
function tCritical95(n) {
  if (n <= 1) return null;
  if (n > 200) return 1.959964;
  return jStat.studentt.inv(0.975, n - 1);
}

/**
 * Seeded deterministic percentile bootstrap 95% CI.
 * Supports cluster/grouped resampling when `groupIds` are supplied (e.g., journey-clustered GPS records).
 */
export function computeBootstrapCI(
  values = [],
  {
    statFn = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length,
    resamples = 500,
    alpha = 0.05,
    seed = 2027,
    groupIds = null,
    decimals = 3
  } = {}
) {
  const cleanIndices = [];
  for (let i = 0; i < values.length; i++) {
    if (isFiniteNumber(values[i])) cleanIndices.push(i);
  }
  const n = cleanIndices.length;
  if (n < 2) {
    return {
      ci: null,
      method: groupIds ? 'CLUSTER_PERCENTILE_BOOTSTRAP' : 'PERCENTILE_BOOTSTRAP',
      resamples: 0,
      reason: 'INSUFFICIENT_OBSERVATIONS_LT_2'
    };
  }

  const rng = createSeededRng(seed);
  const B = Math.max(100, Math.min(2000, Number(resamples) || 500));
  const estimates = [];

  if (Array.isArray(groupIds) && groupIds.length === values.length) {
    const groups = new Map();
    for (const idx of cleanIndices) {
      const gKey = String(groupIds[idx] ?? `row-${idx}`);
      if (!groups.has(gKey)) groups.set(gKey, []);
      groups.get(gKey).push(values[idx]);
    }
    const clusterList = Array.from(groups.values());
    if (clusterList.length < 2) {
      return {
        ci: null,
        method: 'CLUSTER_PERCENTILE_BOOTSTRAP',
        clusterCount: clusterList.length,
        resamples: 0,
        reason: 'INSUFFICIENT_INDEPENDENT_CLUSTERS_LT_2'
      };
    }

    for (let b = 0; b < B; b++) {
      const draw = [];
      for (let c = 0; c < clusterList.length; c++) {
        const pick = Math.floor(rng.uniform(0, clusterList.length));
        const cluster = clusterList[Math.min(clusterList.length - 1, pick)];
        for (const v of cluster) draw.push(v);
      }
      const est = statFn(draw);
      if (isFiniteNumber(est)) estimates.push(est);
    }

    if (estimates.length < 20) {
      return {
        ci: null,
        method: 'CLUSTER_PERCENTILE_BOOTSTRAP',
        clusterCount: clusterList.length,
        resamples: estimates.length,
        reason: 'BOOTSTRAP_ESTIMATES_UNDEFINED'
      };
    }
    estimates.sort((a, b) => a - b);
    return {
      ci: [
        roundTo(quantileSorted(estimates, alpha / 2), decimals),
        roundTo(quantileSorted(estimates, 1 - alpha / 2), decimals)
      ],
      method: 'CLUSTER_PERCENTILE_BOOTSTRAP',
      clusterCount: clusterList.length,
      resamples: estimates.length,
      seed,
      reason: null
    };
  }

  const clean = cleanIndices.map((idx) => values[idx]);
  for (let b = 0; b < B; b++) {
    const draw = new Array(n);
    for (let i = 0; i < n; i++) {
      const pick = Math.floor(rng.uniform(0, n));
      draw[i] = clean[Math.min(n - 1, pick)];
    }
    const est = statFn(draw);
    if (isFiniteNumber(est)) estimates.push(est);
  }

  if (estimates.length < 20) {
    return { ci: null, method: 'PERCENTILE_BOOTSTRAP', resamples: estimates.length, reason: 'BOOTSTRAP_ESTIMATES_UNDEFINED' };
  }
  estimates.sort((a, b) => a - b);
  return {
    ci: [
      roundTo(quantileSorted(estimates, alpha / 2), decimals),
      roundTo(quantileSorted(estimates, 1 - alpha / 2), decimals)
    ],
    method: 'PERCENTILE_BOOTSTRAP',
    resamples: estimates.length,
    seed,
    reason: null
  };
}

/**
 * Full descriptive statistical summary with Student-t 95% CI, IQR, percentiles & bootstrap CI.
 */
export function computeStatisticalSummary(
  rawValues = [],
  { totalExpectedCount = null, excludedCount = 0, groupIds = null, seed = 2027, decimals = 3 } = {}
) {
  const valid = [];
  const validGroupIds = [];
  let missingCount = 0;

  for (let i = 0; i < rawValues.length; i++) {
    const v = rawValues[i];
    if (v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) {
      missingCount += 1;
      continue;
    }
    const num = Number(v);
    if (!Number.isFinite(num)) {
      missingCount += 1;
      continue;
    }
    valid.push(num);
    if (Array.isArray(groupIds)) validGroupIds.push(groupIds[i]);
  }

  const n = valid.length;
  const denom = totalExpectedCount != null && totalExpectedCount > 0 ? totalExpectedCount : rawValues.length;
  const dataCoveragePct = denom > 0 ? roundTo((n / denom) * 100, 2) : null;

  if (n === 0) {
    return {
      sampleSize: 0,
      mean: null,
      median: null,
      stdDev: null,
      variance: null,
      q25: null,
      q75: null,
      iqr: null,
      p10: null,
      p15: null,
      p85: null,
      p90: null,
      p95: null,
      min: null,
      max: null,
      ci95: null,
      bootstrapCi95: null,
      missingCount,
      excludedCount,
      dataCoveragePct,
      reasons: { summary: 'EMPTY_DATASET' }
    };
  }

  const sorted = [...valid].sort((a, b) => a - b);
  const mean = sorted.reduce((s, v) => s + v, 0) / n;
  const variance = n > 1 ? sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1) : null;
  const stdDev = variance != null ? Math.sqrt(variance) : null;
  const q25 = quantileSorted(sorted, 0.25);
  const q75 = quantileSorted(sorted, 0.75);
  const iqr = q25 != null && q75 != null ? q75 - q25 : null;

  const reasons = {};
  let ci95 = null;
  if (n >= 2 && stdDev != null) {
    const tCrit = tCritical95(n);
    const halfWidth = tCrit * (stdDev / Math.sqrt(n));
    ci95 = [roundTo(mean - halfWidth, decimals), roundTo(mean + halfWidth, decimals)];
  } else {
    reasons.ci95 = 'REQUIRES_SAMPLE_SIZE_GE_2';
    reasons.stdDev = 'REQUIRES_SAMPLE_SIZE_GE_2';
  }

  const boot = computeBootstrapCI(valid, {
    groupIds: Array.isArray(groupIds) ? validGroupIds : null,
    seed,
    decimals
  });
  if (!boot.ci) reasons.bootstrapCi95 = boot.reason;

  return {
    sampleSize: n,
    mean: roundTo(mean, decimals),
    median: roundTo(quantileSorted(sorted, 0.5), decimals),
    stdDev: stdDev != null ? roundTo(stdDev, decimals) : null,
    variance: variance != null ? roundTo(variance, decimals) : null,
    q25: roundTo(q25, decimals),
    q75: roundTo(q75, decimals),
    iqr: iqr != null ? roundTo(iqr, decimals) : null,
    p10: roundTo(quantileSorted(sorted, 0.1), decimals),
    p15: roundTo(quantileSorted(sorted, 0.15), decimals),
    p85: roundTo(quantileSorted(sorted, 0.85), decimals),
    p90: roundTo(quantileSorted(sorted, 0.9), decimals),
    p95: roundTo(quantileSorted(sorted, 0.95), decimals),
    min: roundTo(sorted[0], decimals),
    max: roundTo(sorted[n - 1], decimals),
    ci95,
    bootstrapCi95: boot.ci,
    bootstrapMethod: boot.method,
    missingCount,
    excludedCount,
    dataCoveragePct,
    reasons
  };
}

/**
 * Regression Evaluation Metrics (MAE, MSE, RMSE, MedAE, Mean Bias, R^2, P90/P95 AE + CIs)
 * Input: array of `{ predicted, observed, groupId?, unit? }`
 */
export function computeRegressionMetrics(
  rawPairs = [],
  { expectedUnit = null, seed = 2027, resamples = 500, decimals = 3 } = {}
) {
  const valid = [];
  let missingCount = 0;
  let invalidUnitCount = 0;

  for (const p of rawPairs || []) {
    if (!p || p.predicted === null || p.predicted === undefined || p.observed === null || p.observed === undefined) {
      missingCount += 1;
      continue;
    }
    if (expectedUnit && p.unit && String(p.unit).toLowerCase() !== String(expectedUnit).toLowerCase()) {
      invalidUnitCount += 1;
      continue;
    }
    const pred = Number(p.predicted);
    const obs = Number(p.observed);
    if (!Number.isFinite(pred) || !Number.isFinite(obs)) {
      missingCount += 1;
      continue;
    }
    valid.push({ pred, obs, groupId: p.groupId ?? null });
  }

  const n = valid.length;
  const totalRows = (rawPairs || []).length;
  const coveragePct = totalRows > 0 ? roundTo((n / totalRows) * 100, 2) : null;

  if (n === 0) {
    return {
      sampleSize: 0,
      missingCount,
      excludedCount: invalidUnitCount,
      dataCoveragePct: coveragePct,
      mae: null,
      mse: null,
      rmse: null,
      medianAbsoluteError: null,
      meanSignedErrorBias: null,
      rSquared: null,
      p90AbsoluteError: null,
      p95AbsoluteError: null,
      maeCi95: null,
      bootstrapMaeCi95: null,
      biasCi95: null,
      reasons: {
        all: invalidUnitCount > 0 ? 'INCOMPATIBLE_MEASUREMENT_UNITS' : 'EMPTY_OR_NO_VALID_PAIRS'
      }
    };
  }

  const signedErrors = valid.map((x) => x.pred - x.obs);
  const absErrors = signedErrors.map((e) => Math.abs(e));
  const sortedAbs = [...absErrors].sort((a, b) => a - b);
  const observedVals = valid.map((x) => x.obs);
  const predictedVals = valid.map((x) => x.pred);

  const mae = absErrors.reduce((s, e) => s + e, 0) / n;
  const mse = signedErrors.reduce((s, e) => s + e * e, 0) / n;
  const rmse = Math.sqrt(mse);
  const medianAbsoluteError = quantileSorted(sortedAbs, 0.5);
  const meanSignedErrorBias = signedErrors.reduce((s, e) => s + e, 0) / n;
  const p90AbsoluteError = quantileSorted(sortedAbs, 0.9);
  const p95AbsoluteError = quantileSorted(sortedAbs, 0.95);
  const within5Count = absErrors.filter((e) => e <= 5).length;
  const within10Count = absErrors.filter((e) => e <= 10).length;
  const within5KmhPct = roundTo((within5Count / n) * 100, 2);
  const within10KmhPct = roundTo((within10Count / n) * 100, 2);
  const nearZeroReferenceCount = observedVals.filter((v) => Math.abs(v) < 5).length;
  const pearsonR = computePearsonCorrelation(predictedVals, observedVals);
  const spearmanRho = computeSpearmanRankCorrelation(predictedVals, observedVals);

  const reasons = {};
  const meanObs = observedVals.reduce((s, v) => s + v, 0) / n;
  const ssTot = observedVals.reduce((s, v) => s + (v - meanObs) ** 2, 0);
  const ssRes = signedErrors.reduce((s, e) => s + e * e, 0);

  let rSquared = null;
  if (n < 2) {
    reasons.rSquared = 'INSUFFICIENT_OBSERVATIONS_LT_2';
  } else if (ssTot <= 1e-12) {
    reasons.rSquared = 'ZERO_OBSERVED_VARIANCE_UNDEFINED_R2';
  } else {
    rSquared = roundTo(1 - ssRes / ssTot, decimals);
  }

  let maeCi95 = null;
  let biasCi95 = null;
  if (n >= 2) {
    const tCrit = tCritical95(n);
    const varAbs = absErrors.reduce((s, e) => s + (e - mae) ** 2, 0) / (n - 1);
    const seAbs = Math.sqrt(varAbs / n);
    maeCi95 = [roundTo(Math.max(0, mae - tCrit * seAbs), decimals), roundTo(mae + tCrit * seAbs, decimals)];

    const varSigned = signedErrors.reduce((s, e) => s + (e - meanSignedErrorBias) ** 2, 0) / (n - 1);
    const seSigned = Math.sqrt(varSigned / n);
    biasCi95 = [
      roundTo(meanSignedErrorBias - tCrit * seSigned, decimals),
      roundTo(meanSignedErrorBias + tCrit * seSigned, decimals)
    ];
  } else {
    reasons.maeCi95 = 'REQUIRES_SAMPLE_SIZE_GE_2';
    reasons.biasCi95 = 'REQUIRES_SAMPLE_SIZE_GE_2';
  }

  const hasGroups = valid.some((v) => v.groupId != null);
  const bootMae = computeBootstrapCI(absErrors, {
    groupIds: hasGroups ? valid.map((v) => v.groupId) : null,
    resamples,
    seed,
    decimals
  });
  if (!bootMae.ci) reasons.bootstrapMaeCi95 = bootMae.reason;

  return {
    sampleSize: n,
    missingCount,
    excludedCount: invalidUnitCount,
    dataCoveragePct: coveragePct,
    mae: roundTo(mae, decimals),
    mse: roundTo(mse, decimals),
    rmse: roundTo(rmse, decimals),
    medianAbsoluteError: roundTo(medianAbsoluteError, decimals),
    meanSignedErrorBias: roundTo(meanSignedErrorBias, decimals),
    rSquared,
    pearsonR,
    spearmanRho,
    within5KmhPct,
    within10KmhPct,
    within5WilsonCi95: computeWilsonCI(within5Count, n, { decimals: 4 }).ci,
    within10WilsonCi95: computeWilsonCI(within10Count, n, { decimals: 4 }).ci,
    nearZeroReferenceCount,
    mape: null,
    mapeOmittedReason: 'MAPE_OMITTED_ZERO_NEAR_ZERO_UNSTABLE',
    p90AbsoluteError: roundTo(p90AbsoluteError, decimals),
    p95AbsoluteError: roundTo(p95AbsoluteError, decimals),
    maeCi95,
    bootstrapMaeCi95: bootMae.ci,
    bootstrapMethod: bootMae.method,
    biasCi95,
    reasons
  };
}

/**
 * Binary and Multiclass Classification Evaluation Metrics
 * Input: array of `{ predicted, actual }`
 */
export function computeClassificationMetrics(
  rawPairs = [],
  { positiveLabel = null, labels: explicitLabels = null, decimals = 4 } = {}
) {
  const valid = [];
  let missingCount = 0;

  for (const p of rawPairs || []) {
    if (
      !p ||
      p.predicted === null ||
      p.predicted === undefined ||
      p.predicted === '' ||
      p.actual === null ||
      p.actual === undefined ||
      p.actual === ''
    ) {
      missingCount += 1;
      continue;
    }
    valid.push({ predicted: String(p.predicted), actual: String(p.actual) });
  }

  const n = valid.length;
  const total = (rawPairs || []).length;
  const dataCoveragePct = total > 0 ? roundTo((n / total) * 100, 2) : null;

  if (n === 0) {
    return {
      sampleSize: 0,
      missingCount,
      dataCoveragePct,
      isBinary: positiveLabel != null,
      tp: null,
      tn: null,
      fp: null,
      fn: null,
      precision: null,
      recall: null,
      specificity: null,
      f1Score: null,
      balancedAccuracy: null,
      accuracy: null,
      macroPrecision: null,
      macroRecall: null,
      macroF1: null,
      weightedPrecision: null,
      weightedRecall: null,
      weightedF1: null,
      confusionMatrix: {},
      perClass: [],
      reasons: { all: 'EMPTY_OR_NO_VALID_LABEL_PAIRS' }
    };
  }

  const discoveredLabels = Array.from(
    new Set(
      [
        ...(Array.isArray(explicitLabels) ? explicitLabels.map(String) : []),
        ...valid.flatMap((v) => [v.actual, v.predicted])
      ]
    )
  ).sort();

  const confusionMatrix = {};
  for (const a of discoveredLabels) {
    confusionMatrix[a] = {};
    for (const b of discoveredLabels) confusionMatrix[a][b] = 0;
  }
  let exactMatches = 0;
  for (const { actual, predicted } of valid) {
    confusionMatrix[actual][predicted] += 1;
    if (actual === predicted) exactMatches += 1;
  }

  const safeDiv = (num, den) => (den > 0 ? num / den : null);
  const perClass = discoveredLabels.map((cls) => {
    const tp = confusionMatrix[cls][cls];
    let fp = 0;
    let fn = 0;
    let tn = 0;
    for (const a of discoveredLabels) {
      for (const b of discoveredLabels) {
        const c = confusionMatrix[a][b];
        if (a !== cls && b === cls) fp += c;
        if (a === cls && b !== cls) fn += c;
        if (a !== cls && b !== cls) tn += c;
      }
    }
    const support = tp + fn;
    const prec = safeDiv(tp, tp + fp);
    const rec = safeDiv(tp, tp + fn);
    const spec = safeDiv(tn, tn + fp);
    const f1 = prec != null && rec != null && prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : null;

    const classReasons = {};
    if (prec === null) classReasons.precision = 'UNDEFINED_ZERO_PREDICTED_POSITIVES';
    if (rec === null) classReasons.recall = 'UNDEFINED_ZERO_ACTUAL_POSITIVES';
    if (spec === null) classReasons.specificity = 'UNDEFINED_ZERO_ACTUAL_NEGATIVES';
    if (f1 === null) classReasons.f1Score = 'UNDEFINED_ZERO_PRECISION_AND_RECALL';

    return {
      label: cls,
      support,
      tp,
      tn,
      fp,
      fn,
      precision: prec != null ? roundTo(prec, decimals) : null,
      recall: rec != null ? roundTo(rec, decimals) : null,
      specificity: spec != null ? roundTo(spec, decimals) : null,
      f1Score: f1 != null ? roundTo(f1, decimals) : null,
      _rawRecall: rec,
      _rawSpecificity: spec,
      reasons: classReasons
    };
  });

  const avgDefined = (vals) => {
    const defined = vals.filter((v) => v != null);
    return defined.length > 0 ? roundTo(defined.reduce((s, v) => s + v, 0) / defined.length, decimals) : null;
  };
  const weightedAvg = (key) => {
    let wSum = 0;
    let totalSupport = 0;
    for (const c of perClass) {
      if (c.support > 0 && c[key] != null) {
        wSum += c[key] * c.support;
        totalSupport += c.support;
      }
    }
    return totalSupport > 0 ? roundTo(wSum / totalSupport, decimals) : null;
  };

  const activeForMacro = perClass.filter((c) => c.support > 0);
  const macroPrecision = avgDefined(activeForMacro.map((c) => c.precision));
  const macroRecall = avgDefined(activeForMacro.map((c) => c.recall));
  const macroF1 = avgDefined(activeForMacro.map((c) => c.f1Score));
  const weightedPrecision = weightedAvg('precision');
  const weightedRecall = weightedAvg('recall');
  const weightedF1 = weightedAvg('f1Score');
  const balancedAccuracy = macroRecall;

  // Binary focus when positiveLabel is explicitly given or exactly 2 labels exist
  const isBinary = positiveLabel != null || discoveredLabels.length === 2;
  const posCls =
    positiveLabel != null
      ? String(positiveLabel)
      : discoveredLabels.includes('true')
        ? 'true'
        : discoveredLabels.includes('1')
          ? '1'
          : discoveredLabels[discoveredLabels.length - 1];

  const posRow = isBinary ? perClass.find((c) => c.label === posCls) : null;
  const reasons = {};

  let binBalancedAcc = balancedAccuracy;
  if (posRow) {
    if (posRow._rawRecall != null && posRow._rawSpecificity != null) {
      binBalancedAcc = roundTo((posRow._rawRecall + posRow._rawSpecificity) / 2, decimals);
    } else {
      binBalancedAcc = null;
      reasons.balancedAccuracy = 'REQUIRES_BOTH_POSITIVE_AND_NEGATIVE_ACTUAL_CLASSES';
    }
    Object.assign(reasons, posRow.reasons);
  }

  const cleanPerClass = perClass.map(({ _rawRecall, _rawSpecificity, ...rest }) => rest);

  return {
    sampleSize: n,
    missingCount,
    dataCoveragePct,
    isBinary,
    positiveLabel: posRow ? posCls : null,
    labels: discoveredLabels,
    tp: posRow ? posRow.tp : null,
    tn: posRow ? posRow.tn : null,
    fp: posRow ? posRow.fp : null,
    fn: posRow ? posRow.fn : null,
    precision: posRow ? posRow.precision : macroPrecision,
    recall: posRow ? posRow.recall : macroRecall,
    specificity: posRow ? posRow.specificity : null,
    f1Score: posRow ? posRow.f1Score : macroF1,
    falsePositiveRate: posRow && posRow.fp + posRow.tn > 0 ? roundTo(posRow.fp / (posRow.fp + posRow.tn), decimals) : null,
    falseNegativeRate: posRow && posRow.fn + posRow.tp > 0 ? roundTo(posRow.fn / (posRow.fn + posRow.tp), decimals) : null,
    balancedAccuracy: binBalancedAcc,
    accuracy: roundTo(exactMatches / n, decimals),
    macroPrecision,
    macroRecall,
    macroF1,
    weightedPrecision,
    weightedRecall,
    weightedF1,
    confusionMatrix,
    perClass: cleanPerClass,
    reasons
  };
}

/**
 * Probability Calibration Metrics (Brier Score, ECE, Reliability Diagram)
 * Strictly requires meaningful probabilities in [0, 1] and binary outcomes in {0, 1}.
 */
export function computeProbabilityMetrics(rawPairs = [], { binCount = 10, decimals = 4 } = {}) {
  const valid = [];
  let invalidCount = 0;

  for (const p of rawPairs || []) {
    const prob = Number(p?.probability);
    const outcome = p?.outcome === true ? 1 : p?.outcome === false ? 0 : Number(p?.outcome);
    if (!Number.isFinite(prob) || prob < 0 || prob > 1 || (outcome !== 0 && outcome !== 1)) {
      invalidCount += 1;
      continue;
    }
    valid.push({ prob, outcome });
  }

  const n = valid.length;
  if (n === 0) {
    return {
      sampleSize: 0,
      excludedCount: invalidCount,
      brierScore: null,
      expectedCalibrationError: null,
      calibrationStatus: 'NOT_EVALUATED',
      reliabilityDiagram: [],
      reasons: { all: 'NO_VALID_PROBABILITY_OUTCOME_PAIRS' }
    };
  }

  const brierScore = valid.reduce((s, x) => s + (x.prob - x.outcome) ** 2, 0) / n;
  const B = Math.max(2, Math.min(20, Number(binCount) || 10));
  const bins = Array.from({ length: B }, (_, idx) => ({
    binIndex: idx,
    binLower: roundTo(idx / B, 2),
    binUpper: roundTo((idx + 1) / B, 2),
    probs: [],
    outcomes: []
  }));

  for (const { prob, outcome } of valid) {
    const idx = Math.min(B - 1, Math.floor(prob * B));
    bins[idx].probs.push(prob);
    bins[idx].outcomes.push(outcome);
  }

  let ece = 0;
  const reliabilityDiagram = bins.map((b) => {
    const cnt = b.probs.length;
    if (cnt === 0) {
      return {
        binRange: `${b.binLower.toFixed(1)}-${b.binUpper.toFixed(1)}`,
        count: 0,
        meanPredictedProbability: null,
        observedFrequency: null,
        calibrationGap: null
      };
    }
    const meanP = b.probs.reduce((s, v) => s + v, 0) / cnt;
    const obsFreq = b.outcomes.reduce((s, v) => s + v, 0) / cnt;
    const gap = Math.abs(meanP - obsFreq);
    ece += (cnt / n) * gap;
    return {
      binRange: `${b.binLower.toFixed(1)}-${b.binUpper.toFixed(1)}`,
      count: cnt,
      meanPredictedProbability: roundTo(meanP, decimals),
      observedFrequency: roundTo(obsFreq, decimals),
      calibrationGap: roundTo(gap, decimals)
    };
  });

  return {
    sampleSize: n,
    excludedCount: invalidCount,
    brierScore: roundTo(brierScore, decimals),
    expectedCalibrationError: roundTo(ece, decimals),
    calibrationStatus:
      n < 20
        ? 'PRELIMINARY_SMALL_SAMPLE'
        : ece <= 0.05
          ? 'WELL_CALIBRATED'
          : ece <= 0.12
            ? 'MODERATELY_CALIBRATED'
            : 'MISCALIBRATED_REVIEW_REQUIRED',
    reliabilityDiagram,
    reasons: {}
  };
}

/**
 * Levenshtein edit distance & OCR Character Error Rate (CER = editDistance / refLength)
 */
export function computeCharacterErrorRate(referenceText, hypothesisText) {
  if (referenceText === null || referenceText === undefined) {
    return { cer: null, editDistance: null, referenceLength: 0, reason: 'MISSING_REFERENCE_TEXT' };
  }
  const ref = String(referenceText).trim();
  const hyp = String(hypothesisText ?? '').trim();
  if (ref.length === 0) {
    return { cer: null, editDistance: null, referenceLength: 0, reason: 'EMPTY_REFERENCE_TEXT_ZERO_DENOMINATOR' };
  }

  const m = ref.length;
  const n = hyp.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  const dist = dp[m][n];
  return {
    cer: roundTo(dist / m, 4),
    editDistance: dist,
    referenceLength: m,
    reason: null
  };
}

/**
 * 2D Bounding-Box Intersection over Union (IoU) for `{ x, y, width, height }`
 */
export function computeBoxIoU(boxA, boxB) {
  if (!boxA || !boxB) return null;
  const ax1 = Number(boxA.x);
  const ay1 = Number(boxA.y);
  const aw = Number(boxA.width);
  const ah = Number(boxA.height);
  const bx1 = Number(boxB.x);
  const by1 = Number(boxB.y);
  const bw = Number(boxB.width);
  const bh = Number(boxB.height);

  if (![ax1, ay1, aw, ah, bx1, by1, bw, bh].every(Number.isFinite) || aw <= 0 || ah <= 0 || bw <= 0 || bh <= 0) {
    return null;
  }

  const ax2 = ax1 + aw;
  const ay2 = ay1 + ah;
  const bx2 = bx1 + bw;
  const by2 = by1 + bh;

  const ix1 = Math.max(ax1, bx1);
  const iy1 = Math.max(ay1, by1);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);

  const interW = Math.max(0, ix2 - ix1);
  const interH = Math.max(0, iy2 - iy1);
  const interArea = interW * interH;
  const unionArea = aw * ah + bw * bh - interArea;
  if (unionArea <= 0) return null;
  return roundTo(interArea / unionArea, 4);
}

/**
 * All-point interpolated Detection Average Precision (PASCAL VOC 2010+ / COCO single-threshold AP@IoU).
 * Strictly returns null when no ground-truth bounding boxes exist.
 */
export function computeDetectionAveragePrecision(detections = [], groundTruths = [], { iouThreshold = 0.5 } = {}) {
  const validGts = (groundTruths || []).filter((g) => g?.bbox && g.bbox.width > 0 && g.bbox.height > 0);
  if (validGts.length === 0) {
    return {
      averagePrecision: null,
      iouThreshold,
      groundTruthCount: 0,
      detectionCount: (detections || []).length,
      meanMatchedIoU: null,
      definition: 'ALL_POINT_INTERPOLATED_PR_ENVELOPE',
      reason: 'NO_GROUND_TRUTH_BOUNDING_BOXES'
    };
  }

  const validDets = (detections || [])
    .filter((d) => d?.bbox && d.bbox.width > 0 && d.bbox.height > 0)
    .sort((a, b) => Number(b.score ?? 0) - Number(a.score ?? 0));

  const matchedGtIdx = new Set();
  const tpFlags = [];
  const fpFlags = [];
  const matchedIoUs = [];

  for (const det of validDets) {
    let bestIoU = -1;
    let bestGt = -1;
    for (let i = 0; i < validGts.length; i++) {
      if (matchedGtIdx.has(i)) continue;
      if (det.imageId != null && validGts[i].imageId != null && String(det.imageId) !== String(validGts[i].imageId)) {
        continue;
      }
      if (det.label && validGts[i].label && String(det.label) !== String(validGts[i].label)) {
        continue;
      }
      const iou = computeBoxIoU(det.bbox, validGts[i].bbox);
      if (iou != null && iou > bestIoU) {
        bestIoU = iou;
        bestGt = i;
      }
    }
    if (bestGt >= 0 && bestIoU >= iouThreshold) {
      matchedGtIdx.add(bestGt);
      tpFlags.push(1);
      fpFlags.push(0);
      matchedIoUs.push(bestIoU);
    } else {
      tpFlags.push(0);
      fpFlags.push(1);
    }
  }

  let cumTp = 0;
  let cumFp = 0;
  const recalls = [0];
  const precisions = [0];
  for (let i = 0; i < tpFlags.length; i++) {
    cumTp += tpFlags[i];
    cumFp += fpFlags[i];
    recalls.push(cumTp / validGts.length);
    precisions.push(cumTp / (cumTp + cumFp));
  }
  recalls.push(1);
  precisions.push(0);

  // Monotone precision envelope from right to left
  for (let i = precisions.length - 2; i >= 0; i--) {
    precisions[i] = Math.max(precisions[i], precisions[i + 1]);
  }

  let ap = 0;
  for (let i = 1; i < recalls.length; i++) {
    if (recalls[i] !== recalls[i - 1]) {
      ap += (recalls[i] - recalls[i - 1]) * precisions[i];
    }
  }

  return {
    averagePrecision: roundTo(ap, 4),
    iouThreshold,
    groundTruthCount: validGts.length,
    detectionCount: validDets.length,
    truePositives: cumTp,
    falsePositives: cumFp,
    falseNegatives: validGts.length - cumTp,
    meanMatchedIoU:
      matchedIoUs.length > 0
        ? roundTo(matchedIoUs.reduce((s, v) => s + v, 0) / matchedIoUs.length, 4)
        : null,
    definition: 'ALL_POINT_INTERPOLATED_PR_ENVELOPE',
    reason: null
  };
}

/**
 * Before-and-After Difference-in-Differences (DiD) Estimator with Welch & Bootstrap 95% CI
 */
export function computeDifferenceInDifferences({
  treatedBefore = [],
  treatedAfter = [],
  controlBefore = [],
  controlAfter = [],
  seed = 2027,
  decimals = 3
} = {}) {
  const tb = treatedBefore.filter(isFiniteNumber);
  const ta = treatedAfter.filter(isFiniteNumber);
  const cb = controlBefore.filter(isFiniteNumber);
  const ca = controlAfter.filter(isFiniteNumber);

  const meanOf = (arr) => (arr.length > 0 ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
  const varOf = (arr, m) => (arr.length > 1 ? arr.reduce((s, v) => s + (v - m) ** 2, 0) / (arr.length - 1) : null);

  if (tb.length === 0 || ta.length === 0) {
    return {
      status: 'INSUFFICIENT_TREATED_DATA',
      simpleBeforeAfterDelta: null,
      didEstimate: null,
      didCi95: null,
      reason: 'REQUIRES_NON_EMPTY_TREATED_BEFORE_AND_AFTER'
    };
  }

  const mTb = meanOf(tb);
  const mTa = meanOf(ta);
  const treatedDelta = mTa - mTb;

  if (cb.length === 0 || ca.length === 0) {
    const vTb = varOf(tb, mTb);
    const vTa = varOf(ta, mTa);
    let simpleCi = null;
    if (vTb != null && vTa != null) {
      const se = Math.sqrt(vTb / tb.length + vTa / ta.length);
      simpleCi = [roundTo(treatedDelta - 1.96 * se, decimals), roundTo(treatedDelta + 1.96 * se, decimals)];
    }
    return {
      status: 'SIMPLE_BEFORE_AFTER_ONLY_NO_CONTROL_SITE',
      treatedBeforeMean: roundTo(mTb, decimals),
      treatedAfterMean: roundTo(mTa, decimals),
      simpleBeforeAfterDelta: roundTo(treatedDelta, decimals),
      simpleBeforeAfterCi95: simpleCi,
      didEstimate: null,
      didCi95: null,
      reason: 'NO_COMPARABLE_UNTREATED_CONTROL_OBSERVATIONS',
      caveat:
        'Simple before-after comparisons cannot separate treatment effects from regression-to-the-mean, seasonality, weather shifts, or corridor traffic trends.'
    };
  }

  const mCb = meanOf(cb);
  const mCa = meanOf(ca);
  const controlDelta = mCa - mCb;
  const didEstimate = treatedDelta - controlDelta;

  const vTb = varOf(tb, mTb);
  const vTa = varOf(ta, mTa);
  const vCb = varOf(cb, mCb);
  const vCa = varOf(ca, mCa);

  let didCi95 = null;
  if ([vTb, vTa, vCb, vCa].every((v) => v != null)) {
    const se = Math.sqrt(vTb / tb.length + vTa / ta.length + vCb / cb.length + vCa / ca.length);
    didCi95 = [roundTo(didEstimate - 1.96 * se, decimals), roundTo(didEstimate + 1.96 * se, decimals)];
  }

  // Deterministic bootstrap DiD CI
  let bootstrapDidCi95 = null;
  if (tb.length >= 2 && ta.length >= 2 && cb.length >= 2 && ca.length >= 2) {
    const rng = createSeededRng(seed);
    const sampleMean = (arr) => {
      let s = 0;
      for (let i = 0; i < arr.length; i++) {
        s += arr[Math.min(arr.length - 1, Math.floor(rng.uniform(0, arr.length)))];
      }
      return s / arr.length;
    };
    const draws = [];
    for (let b = 0; b < 500; b++) {
      draws.push((sampleMean(ta) - sampleMean(tb)) - (sampleMean(ca) - sampleMean(cb)));
    }
    draws.sort((a, b) => a - b);
    bootstrapDidCi95 = [roundTo(quantileSorted(draws, 0.025), decimals), roundTo(quantileSorted(draws, 0.975), decimals)];
  }

  return {
    status: 'DIFFERENCE_IN_DIFFERENCES_COMPUTED',
    sampleSizes: {
      treatedBefore: tb.length,
      treatedAfter: ta.length,
      controlBefore: cb.length,
      controlAfter: ca.length
    },
    treatedBeforeMean: roundTo(mTb, decimals),
    treatedAfterMean: roundTo(mTa, decimals),
    treatedDelta: roundTo(treatedDelta, decimals),
    controlBeforeMean: roundTo(mCb, decimals),
    controlAfterMean: roundTo(mCa, decimals),
    controlDelta: roundTo(controlDelta, decimals),
    didEstimate: roundTo(didEstimate, decimals),
    didCi95,
    bootstrapDidCi95,
    caveat:
      'Difference-in-differences requires the parallel-trends assumption and comparable untreated sites; observational quasi-experiments do not by themselves establish deterministic causality.'
  };
}

export function computeSpearmanRankCorrelation(a = [], b = []) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  const rank = (arr) => {
    const sorted = arr.map((v, i) => ({ v, i })).sort((x, y) => x.v - y.v);
    const ranks = new Array(arr.length);
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j + 1 < sorted.length && sorted[j + 1].v === sorted[i].v) j += 1;
      const avgRank = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) ranks[sorted[k].i] = avgRank;
      i = j + 1;
    }
    return ranks;
  };
  const ra = rank(a.slice(0, n));
  const rb = rank(b.slice(0, n));
  const ma = ra.reduce((s, v) => s + v, 0) / n;
  const mb = rb.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  if (da <= 1e-12 || db <= 1e-12) return null;
  return roundTo(num / Math.sqrt(da * db), 4);
}

/**
 * Pearson linear correlation coefficient (returns null when n < 3 or zero variance).
 */
export function computePearsonCorrelation(a = [], b = []) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  if (da <= 1e-12 || db <= 1e-12) return null;
  return roundTo(num / Math.sqrt(da * db), 4);
}

/**
 * Wilson score 95% confidence interval for binomial proportions (safe near 0 and 1).
 */
export function computeWilsonCI(successes, total, { z = 1.959964, decimals = 4 } = {}) {
  const n = Number(total);
  const k = Number(successes);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(k) || k < 0 || k > n) {
    return { proportion: null, ci: null, method: 'WILSON_SCORE_95', reason: 'INVALID_OR_EMPTY_DENOMINATOR' };
  }
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return {
    proportion: roundTo(p, decimals),
    ci: [roundTo(Math.max(0, center - half), decimals), roundTo(Math.min(1, center + half), decimals)],
    sampleSize: n,
    successes: k,
    method: 'WILSON_SCORE_95',
    reason: null
  };
}

/**
 * Paired non-parametric algorithm comparison on identical evaluation units:
 * computes paired differences (modelA - modelB), Wilcoxon signed-rank normal approximation,
 * sign-test win/tie/loss counts, paired Cohen's dz effect size, and paired bootstrap 95% CI.
 * Negative meanDifference means modelA has lower error (better) than modelB.
 */
export function computePairedComparison(
  valuesA = [],
  valuesB = [],
  { groupIds = null, seed = 2027, resamples = 500, decimals = 4 } = {}
) {
  const diffs = [];
  const validGroups = [];
  const len = Math.min(valuesA.length, valuesB.length);
  for (let i = 0; i < len; i++) {
    const a = Number(valuesA[i]);
    const b = Number(valuesB[i]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      diffs.push(a - b);
      if (Array.isArray(groupIds)) validGroups.push(groupIds[i]);
    }
  }
  const n = diffs.length;
  if (n < 2) {
    return {
      sampleSize: n,
      meanDifference: null,
      medianDifference: null,
      pairedBootstrapCi95: null,
      cohensDz: null,
      wilcoxonZ: null,
      wilcoxonTwoSidedP: null,
      winsA: 0,
      winsB: 0,
      ties: 0,
      reason: 'INSUFFICIENT_PAIRED_SAMPLES_LT_2'
    };
  }

  const meanDiff = diffs.reduce((s, d) => s + d, 0) / n;
  const sortedDiffs = [...diffs].sort((x, y) => x - y);
  const medianDiff = quantileSorted(sortedDiffs, 0.5);
  const varDiff = diffs.reduce((s, d) => s + (d - meanDiff) ** 2, 0) / (n - 1);
  const sdDiff = Math.sqrt(varDiff);
  const cohensDz = sdDiff > 1e-12 ? roundTo(meanDiff / sdDiff, decimals) : null;

  // Wilcoxon signed-rank test on non-zero differences
  const nonZero = diffs.filter((d) => Math.abs(d) > 1e-12);
  const winsA = nonZero.filter((d) => d < 0).length; // lower error for A
  const winsB = nonZero.filter((d) => d > 0).length;
  const ties = n - nonZero.length;

  let wilcoxonZ = null;
  let wilcoxonTwoSidedP = null;
  const nr = nonZero.length;
  if (nr >= 5) {
    const absRanked = nonZero
      .map((d) => ({ sign: d > 0 ? 1 : -1, abs: Math.abs(d) }))
      .sort((x, y) => x.abs - y.abs);
    let i = 0;
    while (i < nr) {
      let j = i;
      while (j + 1 < nr && Math.abs(absRanked[j + 1].abs - absRanked[i].abs) < 1e-12) j += 1;
      const avgRank = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) absRanked[k].rank = avgRank;
      i = j + 1;
    }
    const wPlus = absRanked.filter((x) => x.sign > 0).reduce((s, x) => s + x.rank, 0);
    const expectedW = (nr * (nr + 1)) / 4;
    const sigmaW = Math.sqrt((nr * (nr + 1) * (2 * nr + 1)) / 24);
    if (sigmaW > 1e-12) {
      const z = (wPlus - expectedW) / sigmaW;
      wilcoxonZ = roundTo(z, decimals);
      // Two-sided normal p-value via error function approximation (jStat.normal.cdf)
      const pTwo = 2 * (1 - jStat.normal.cdf(Math.abs(z), 0, 1));
      wilcoxonTwoSidedP = roundTo(Math.max(0, Math.min(1, pTwo)), 6);
    }
  }

  const boot = computeBootstrapCI(diffs, {
    groupIds: Array.isArray(groupIds) ? validGroups : null,
    resamples,
    seed,
    decimals
  });

  return {
    sampleSize: n,
    nonZeroPairs: nr,
    meanDifference: roundTo(meanDiff, decimals),
    medianDifference: roundTo(medianDiff, decimals),
    pairedBootstrapCi95: boot.ci,
    cohensDz,
    wilcoxonZ,
    wilcoxonTwoSidedP,
    winsALowerError: winsA,
    winsBLowerError: winsB,
    ties,
    reason: nr < 5 ? 'WILCOXON_REQUIRES_AT_LEAST_5_NONZERO_PAIRS' : null
  };
}

/**
 * Inter-reviewer agreement (Cohen's kappa) for categorical annotations.
 */
export function computeCohensKappa(raterA = [], raterB = [], { decimals = 4 } = {}) {
  const n = Math.min(raterA.length, raterB.length);
  if (n < 2) {
    return { sampleSize: n, observedAgreement: null, expectedChanceAgreement: null, kappa: null, interpretation: 'INSUFFICIENT_SAMPLES' };
  }
  const countsA = new Map();
  const countsB = new Map();
  let agree = 0;
  for (let i = 0; i < n; i++) {
    const a = String(raterA[i]);
    const b = String(raterB[i]);
    if (a === b) agree += 1;
    countsA.set(a, (countsA.get(a) || 0) + 1);
    countsB.set(b, (countsB.get(b) || 0) + 1);
  }
  const labels = new Set([...countsA.keys(), ...countsB.keys()]);
  const p0 = agree / n;
  let pe = 0;
  for (const lbl of labels) {
    pe += ((countsA.get(lbl) || 0) / n) * ((countsB.get(lbl) || 0) / n);
  }
  const kappa = 1 - pe > 1e-12 ? (p0 - pe) / (1 - pe) : null;
  let interpretation = 'UNDEFINED_ZERO_VARIANCE';
  if (kappa != null) {
    if (kappa >= 0.81) interpretation = 'ALMOST_PERFECT';
    else if (kappa >= 0.61) interpretation = 'SUBSTANTIAL';
    else if (kappa >= 0.41) interpretation = 'MODERATE';
    else if (kappa >= 0.21) interpretation = 'FAIR';
    else interpretation = 'SLIGHT_OR_POOR';
  }
  return {
    sampleSize: n,
    observedAgreement: roundTo(p0, decimals),
    expectedChanceAgreement: roundTo(pe, decimals),
    kappa: kappa != null ? roundTo(kappa, decimals) : null,
    interpretation
  };
}

/**
 * Statistical sample-size & cluster-design-effect planner (never uses arbitrary universal n=10).
 */
export function computeSampleSizePlan({
  mode = 'MEAN_CI_WIDTH',
  stdDev = 8.0,
  targetHalfWidth = 2.5,
  proportion = 0.5,
  icc = 0.25,
  avgClusterSize = 4,
  z = 1.959964
} = {}) {
  const deff = 1 + Math.max(0, avgClusterSize - 1) * Math.max(0, Math.min(1, icc));
  let baseN = 0;
  if (mode === 'PROPORTION_CI_WIDTH') {
    baseN = (z * z * proportion * (1 - proportion)) / Math.max(1e-6, targetHalfWidth * targetHalfWidth);
  } else {
    baseN = (z * z * stdDev * stdDev) / Math.max(1e-6, targetHalfWidth * targetHalfWidth);
  }
  const adjustedObservations = Math.ceil(baseN * deff);
  const requiredIndependentClusters = Math.ceil(adjustedObservations / Math.max(1, avgClusterSize));
  return {
    mode,
    designEffect: roundTo(deff, 3),
    unadjustedIndependentSamples: Math.ceil(baseN),
    clusterAdjustedObservations: adjustedObservations,
    requiredIndependentClusters,
    assumptions: { stdDev, targetHalfWidth, proportion, icc, avgClusterSize, confidenceLevel: '95%' }
  };
}
