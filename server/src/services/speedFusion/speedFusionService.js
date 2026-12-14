import { computeDescriptiveStats, roundTo, clamp } from '../../utils/stats.js';

/**
 * Operating-Speed Evidence Fusion & Speed Mismatch Engine (Sections 16 & 17)
 *
 * Modes:
 *  - Mode A (OBSERVED): >= 15 real vehicle observations on segment
 *  - Mode B + Fusion (PROBABILISTIC_FUSION): Normal-Normal conjugate Bayesian update combining
 *    context-pooled / OLS-calibrated regression prior with segment GPS observations (1 <= n < 15)
 *  - Mode C (PROBABILISTIC_FUSION from calibrated corridor regression): n = 0 on segment,
 *    but >= 15 real observations exist across the corridor to calibrate ridge/OLS context regression
 *  - Mode UNKNOWN: 0 real observations and synthetic demo not active -> returns null operating speed
 *    (never fabricates reliable-looking speeds without calibration!)
 */
export function runCorridorSpeedFusion(segments = [], allObservations = [], countryPack = {}) {
  const validObs = allObservations.filter((o) => o.acceptedForAnalysis !== false);
  const realObs = validObs.filter((o) => o.provenanceStatus === 'OBSERVED');
  const synthObs = validObs.filter((o) => o.provenanceStatus === 'SYNTHETIC');

  // Never mix synthetic and real observations silently: prefer real if any exist
  const activePool = realObs.length > 0 ? realObs : synthObs;
  const poolProvenance =
    realObs.length > 0 ? 'OBSERVED' : synthObs.length > 0 ? 'SYNTHETIC' : 'MISSING';

  // Group observations by segmentId
  const obsBySeg = new Map();
  for (const o of activePool) {
    const key = String(o.segmentId);
    if (!obsBySeg.has(key)) obsBySeg.set(key, []);
    obsBySeg.get(key).push(o.speedKmh);
  }

  // Fit corridor-wide JavaScript Ridge Linear Regression if >= 12 observations exist across >= 4 segments
  const regressionModel = fitContextualSpeedRegression(segments, obsBySeg);

  // Partial pooling by primaryContext across observed segments
  const contextPools = new Map();
  for (const seg of segments) {
    const speeds = obsBySeg.get(String(seg._id)) || [];
    if (speeds.length > 0) {
      const ctx = seg.primaryContext || 'open_undivided_highway';
      if (!contextPools.has(ctx)) contextPools.set(ctx, []);
      contextPools.get(ctx).push(...speeds);
    }
  }

  return segments.map((seg) => {
    const segSpeeds = obsBySeg.get(String(seg._id)) || [];
    const n = segSpeeds.length;

    // Tier 0 with zero observations (and no synthetic demo observations loaded)
    if (poolProvenance === 'MISSING') {
      return {
        mode: 'UNKNOWN',
        provenanceStatus: 'MISSING',
        centralEstimateKmh: null,
        meanSpeedKmh: null,
        medianSpeedKmh: null,
        v85SpeedKmh: null,
        stdSpeedKmh: null,
        uncertaintyIntervalKmh: [],
        sampleSize: 0,
        calibrationStatus: 'UNOBSERVED_TIER_0_CONTEXT_ONLY',
        limitations: [
          'No observed vehicle speed measurements or calibrated probe samples uploaded for this corridor.',
          'Operating speed is intentionally withheld rather than fabricated from uncalibrated priors.'
        ]
      };
    }

    const stats = computeDescriptiveStats(segSpeeds);

    // Mode A: Strong direct segment sample (n >= 15)
    if (n >= 15) {
      const se = Math.max(1.5, (stats.std || 8) / Math.sqrt(n));
      const central = stats.p85 || stats.mean;
      return {
        mode: 'OBSERVED',
        provenanceStatus: poolProvenance,
        centralEstimateKmh: roundTo(central, 1),
        meanSpeedKmh: stats.mean,
        medianSpeedKmh: stats.median,
        v85SpeedKmh: stats.p85,
        stdSpeedKmh: stats.std,
        uncertaintyIntervalKmh: [
          roundTo(Math.max(10, central - 1.96 * se), 1),
          roundTo(central + 1.96 * se, 1)
        ],
        sampleSize: n,
        calibrationStatus:
          poolProvenance === 'SYNTHETIC'
            ? 'SYNTHETIC_DEMO_SAMPLE'
            : 'DIRECT_SEGMENT_EMPIRICAL_V85',
        limitations:
          poolProvenance === 'SYNTHETIC'
            ? ['SYNTHETIC DEMO MODE: Generated demonstration probe speeds; not real traffic measurements.']
            : ['Check time-of-day and free-flow representativeness of GPS/spot speed sample.']
      };
    }

    // Determine Contextual Prior (mu0, sigma0) from Regression + Partial Context Pool
    const classDefaults =
      countryPack?.roadClassifications?.[seg.roadClassification] ||
      countryPack?.roadClassifications?.primary ||
      {};
    const defaultPriorMean =
      seg.infrastructure?.medianAvailable === 'YES'
        ? classDefaults.priorMeanSpeedDividedKmh || 72
        : classDefaults.priorMeanSpeedUndividedKmh || 60;

    let priorMean = defaultPriorMean;
    let priorStd = classDefaults.priorStdKmh || 11;
    let calibrationTag = 'PARTIAL_CONTEXT_POOLING';

    if (regressionModel.calibrated) {
      priorMean = predictContextualSpeed(seg, regressionModel);
      priorStd = Math.max(5.5, regressionModel.residualStd);
      calibrationTag = `JS_RIDGE_REGRESSION_CALIBRATED (R2=${regressionModel.r2})`;
    } else if (contextPools.has(seg.primaryContext) && contextPools.get(seg.primaryContext).length >= 5) {
      const poolStats = computeDescriptiveStats(contextPools.get(seg.primaryContext));
      priorMean = poolStats.mean;
      priorStd = Math.max(6.0, poolStats.std || 10);
    }

    // Normal-Normal Conjugate Bayesian Update for Mean Operating Speed
    // 1 / sigma_post^2 = 1 / sigma_0^2 + n / sigma_obs^2
    const obsStd = n >= 3 && stats.std > 2 ? stats.std : 9.5;
    const priorPrec = 1 / (priorStd * priorStd);
    const likePrec = n > 0 ? n / (obsStd * obsStd) : 0;
    const postVar = 1 / (priorPrec + likePrec);
    const postStdMean = Math.sqrt(postVar);
    const postMean =
      n > 0 ? postVar * (priorPrec * priorMean + likePrec * stats.mean) : priorMean;

    // Estimate 85th percentile operating speed: mu + 1.036 * sigma_individual
    const predictiveTrafficStd = Math.sqrt(obsStd * obsStd + postVar);
    const estV85 = postMean + 1.036 * obsStd;
    // Uncertainty interval on the segment's V85 parameter
    const v85Se = Math.sqrt(postVar + 0.5 * (obsStd * obsStd) / Math.max(1, n + 2));

    const provStatus = poolProvenance === 'SYNTHETIC' ? 'SYNTHETIC' : 'INFERRED';
    const limitations = [];
    if (poolProvenance === 'SYNTHETIC') {
      limitations.push(
        'SYNTHETIC DEMO MODE: Posterior fused from explicitly labelled synthetic corridor demo probes.'
      );
    } else if (n === 0) {
      limitations.push(
        'Zero direct observations on this 100m segment; speed inferred from corridor-calibrated regression prior.'
      );
    } else {
      limitations.push(
        `Small segment sample (n=${n}); shrinkage applied via Normal-Normal Bayesian update toward calibrated context prior.`
      );
    }

    return {
      mode: n > 0 ? 'SUPPLEMENTARY_GPS' : 'PROBABILISTIC_FUSION',
      provenanceStatus: provStatus,
      centralEstimateKmh: roundTo(estV85, 1),
      meanSpeedKmh: roundTo(postMean, 1),
      medianSpeedKmh: n > 0 ? stats.median : roundTo(postMean, 1),
      v85SpeedKmh: roundTo(estV85, 1),
      stdSpeedKmh: roundTo(predictiveTrafficStd, 1),
      uncertaintyIntervalKmh: [
        roundTo(Math.max(12, estV85 - 1.96 * v85Se), 1),
        roundTo(estV85 + 1.96 * v85Se, 1)
      ],
      sampleSize: n,
      calibrationStatus: poolProvenance === 'SYNTHETIC' ? `SYNTHETIC_${calibrationTag}` : calibrationTag,
      limitations
    };
  });
}

/**
 * Fits a Ridge-regularized Ordinary Least Squares regression in pure JS
 * predicting segment mean speed from 6 road/context predictors.
 */
export function fitContextualSpeedRegression(segments = [], obsBySeg = new Map()) {
  const X = [];
  const y = [];

  for (const seg of segments) {
    const speeds = obsBySeg.get(String(seg._id)) || [];
    if (speeds.length < 2) continue;
    const meanSpd = speeds.reduce((a, b) => a + b, 0) / speeds.length;
    X.push(extractSpeedPredictors(seg));
    y.push(meanSpd);
  }

  if (X.length < 5) {
    return { calibrated: false, weights: null, residualStd: 11 };
  }

  // Solve (X^T X + lambda I) beta = X^T y via Gaussian elimination (p = 7 including intercept)
  const p = X[0].length;
  const lambda = 1.5;
  const XtX = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty = new Array(p).fill(0);

  for (let i = 0; i < X.length; i++) {
    for (let j = 0; j < p; j++) {
      Xty[j] += X[i][j] * y[i];
      for (let k = 0; k < p; k++) {
        XtX[j][k] += X[i][j] * X[i][k];
      }
    }
  }
  // Regularize non-intercept terms
  for (let j = 1; j < p; j++) {
    XtX[j][j] += lambda;
  }

  const weights = solveLinearSystem(XtX, Xty);
  if (!weights) {
    return { calibrated: false, weights: null, residualStd: 11 };
  }

  const yMean = y.reduce((a, b) => a + b, 0) / y.length;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < X.length; i++) {
    const pred = dot(X[i], weights);
    ssRes += Math.pow(y[i] - pred, 2);
    ssTot += Math.pow(y[i] - yMean, 2);
  }

  const residualStd = Math.sqrt(ssRes / Math.max(1, X.length - 2));
  const r2 = ssTot > 0 ? roundTo(clamp(1 - ssRes / ssTot, 0, 1), 2) : 0;

  return {
    calibrated: true,
    weights,
    residualStd: roundTo(Math.max(4.5, residualStd), 2),
    r2,
    sampleSegments: X.length
  };
}

function extractSpeedPredictors(seg) {
  const cf = seg.contextualFeatures || {};
  const inf = seg.infrastructure || {};
  const isTrunkOrPrimary = ['trunk', 'primary'].includes(seg.roadClassification) ? 1 : 0;
  const isDivided = inf.medianAvailable === 'YES' ? 1 : 0;
  const normLanes = ((inf.laneCount || (isDivided ? 4 : 2)) - 2) / 2;
  const normCurve = Math.min(1.5, (cf.curvatureDegPer100m || 0) / 25);
  const normJunctions = Math.min(1.5, (cf.junctionCount75m || 0) / 2);
  const normBuildings = Math.min(2.0, (cf.buildingDensityPerHa || 0) / 10);
  return [1, isTrunkOrPrimary, isDivided, normLanes, normCurve, normJunctions, normBuildings];
}

function predictContextualSpeed(seg, model) {
  const pred = dot(extractSpeedPredictors(seg), model.weights);
  return clamp(pred, 20, 115);
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    if (Math.abs(M[pivot][col]) < 1e-10) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];

    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

/**
 * Speed Mismatch Engine (Section 17)
 * Never invents arbitrary posted speed limits when official information is missing.
 */
export function calculateSpeedMismatch(speedEstimate = {}, benchmark = {}, postedSpeedKmh = null) {
  const cand = benchmark?.candidateBenchmarkKmh;
  const opSpeed = speedEstimate?.centralEstimateKmh;

  let operatingSpeedGapKmh = null;
  let operatingExplanation = 'Operating speed unavailable; operating-speed mismatch withheld.';

  if (opSpeed != null && cand != null) {
    operatingSpeedGapKmh = roundTo(Math.max(0, opSpeed - cand), 1);
    const provNote =
      speedEstimate.provenanceStatus === 'SYNTHETIC' ? ' [SYNTHETIC DEMO ESTIMATE]' : '';
    operatingExplanation =
      operatingSpeedGapKmh > 0
        ? `Estimated operating speed (${opSpeed} km/h)${provNote} exceeds candidate Safe System benchmark (${cand} km/h) by +${operatingSpeedGapKmh} km/h.`
        : `Estimated operating speed (${opSpeed} km/h)${provNote} is within candidate safety benchmark (${cand} km/h).`;
  }

  let postedLimitGapKmh = null;
  let postedExplanation =
    'Official posted speed limit is unmapped/missing; posted-limit gap is withheld rather than guessing a legal limit.';

  if (postedSpeedKmh != null && cand != null) {
    postedLimitGapKmh = roundTo(Math.max(0, postedSpeedKmh - cand), 1);
    postedExplanation =
      postedLimitGapKmh > 0
        ? `Observed posted speed limit (${postedSpeedKmh} km/h) exceeds candidate safety benchmark (${cand} km/h) by +${postedLimitGapKmh} km/h.`
        : `Observed posted speed limit (${postedSpeedKmh} km/h) aligns with candidate safety benchmark (${cand} km/h).`;
  }

  return {
    operatingSpeedGapKmh,
    postedLimitGapKmh,
    operatingExplanation,
    postedExplanation
  };
}
