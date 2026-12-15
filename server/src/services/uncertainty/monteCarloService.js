import {
  createSeededRng,
  clamp,
  roundTo,
  quantileSorted,
  buildHistogram
} from '../../utils/stats.js';

/**
 * Monte Carlo Uncertainty Engine & Three-Layer Uncertainty Framework (Sections 22 & 23)
 *
 * Uses seeded PRNG for 100% deterministic reproducibility.
 * Samples shared corridor-level structural/model parameters + segment-level uncertain data variables
 * across N iterations (default 1,000) to compute:
 *  - Score quantiles (P05, P10, P25, Median, P75, P90, P95)
 *  - Corridor rank intervals [P10 rank, P90 rank]
 *  - Probability of exceeding review threshold & belonging to top-quartile priority group
 *  - Attribute-level conditional swing sensitivity
 *  - Three-layer uncertainty decomposition (Data, Model, Structural) & Robustness label
 */
export function runCorridorMonteCarlo({
  segments = [],
  baseRisks = [],
  countryPack = {},
  iterations = 1000,
  randomSeed = 42
}) {
  const nSeg = segments.length;
  if (nSeg === 0) return [];

  const iters = Math.max(100, Math.min(5000, Number(iterations) || 1000));
  const rng = createSeededRng(randomSeed);
  const thresholds = countryPack?.riskModelConfig?.decisionThresholds || {
    priorityReviewScoreMin: 58
  };
  const reviewThreshold = thresholds.priorityReviewScoreMin || 58;

  // 1. Pre-draw shared corridor-wide model & structural parameters for each iteration
  const sharedDraws = new Array(iters);
  for (let m = 0; m < iters; m++) {
    sharedDraws[m] = {
      severityExponentFactor: rng.truncatedNormal(1.0, 0.14, 0.72, 1.35),
      vruWeightTilt: rng.truncatedNormal(0, 0.05, -0.1, 0.1),
      benchmarkPhilosophyShift: rng.uniform(-3.5, 4.5) // structural uncertainty between strict Safe System & operational design
    };
  }

  // Matrix: simScores[segIdx][iterIdx]
  const simScores = Array.from({ length: nSeg }, () => new Float64Array(iters));
  const sensitivityTracker = Array.from({ length: nSeg }, () => ({
    sepAbsentSum: 0,
    sepAbsentCnt: 0,
    sepPresentSum: 0,
    sepPresentCnt: 0,
    highSpeedSum: 0,
    highSpeedCnt: 0,
    lowSpeedSum: 0,
    lowSpeedCnt: 0,
    medAbsentSum: 0,
    medAbsentCnt: 0,
    medPresentSum: 0,
    medPresentCnt: 0
  }));

  // 2. Simulate each segment across all iterations
  for (let i = 0; i < nSeg; i++) {
    const seg = segments[i];
    const baseRisk = baseRisks[i];
    const inf = seg.infrastructure || {};
    const cf = seg.contextualFeatures || {};
    const bench = seg.benchmark || {};
    const spd = seg.speedEstimate || {};
    const exp = seg.exposure || {};
    const contexts = seg.contexts || [];

    const hasBuiltVru = contexts.some((c) =>
      [
        'school_zone',
        'hospital_zone',
        'market_zone',
        'village_core',
        'village_entrance',
        'commercial_frontage',
        'residential_frontage'
      ].includes(c)
    );

    const speedKnown = spd.centralEstimateKmh != null;
    const speedMean = speedKnown
      ? spd.centralEstimateKmh
      : ['trunk', 'primary'].includes(seg.roadClassification)
        ? 68
        : 52;
    const speedStd =
      !speedKnown
        ? 15.5
        : spd.provenanceStatus === 'SYNTHETIC'
          ? 12.5
          : spd.uncertaintyIntervalKmh?.length === 2
            ? Math.max(3.0, (spd.uncertaintyIntervalKmh[1] - spd.uncertaintyIntervalKmh[0]) / 3.92)
            : 8.5;

    const baseBenchUnsep =
      bench.alternativeScenarios?.ifPedestrianUnseparatedKmh ?? bench.candidateBenchmarkKmh ?? 50;
    const baseBenchSep =
      bench.alternativeScenarios?.ifPedestrianSeparatedKmh ?? bench.candidateBenchmarkKmh ?? 60;

    const tracker = sensitivityTracker[i];

    for (let m = 0; m < iters; m++) {
      const sh = sharedDraws[m];

      // Sample pedestrian separation if UNKNOWN
      let sepIsPresent = inf.pedestrianSeparation === 'CONFIRMED_PRESENT';
      if (inf.pedestrianSeparation === 'UNKNOWN') {
        sepIsPresent = rng.bernoulli(0.32); // rural highways rarely have full grade/barrier pedestrian separation unless mapped
      }

      // Sample median if UNKNOWN
      let medianIsPresent = inf.medianAvailable === 'YES';
      if (inf.medianAvailable === 'UNKNOWN') {
        medianIsPresent = rng.bernoulli(['trunk', 'primary'].includes(seg.roadClassification) ? 0.45 : 0.15);
      }

      // Sample operating speed
      const drawnSpeed = rng.truncatedNormal(speedMean, speedStd, 18, 125);

      // Sample candidate benchmark incorporating structural uncertainty
      const nominalBench = sepIsPresent ? baseBenchSep : baseBenchUnsep;
      const drawnBench = clamp(nominalBench + sh.benchmarkPhilosophyShift, 20, 100);

      // Sample exposure perturbation
      const expStd = exp.isProxyEstimated ? 11 : 5;
      const drawnExp = rng.truncatedNormal(exp.relativeExposureIndex || 40, expStd, 5, 100);

      // Fast parametric perturbation around base dual risk modules
      let vruDraw = baseRisk.vruModule.relativeRiskIndicator;
      if (inf.pedestrianSeparation === 'UNKNOWN' && hasBuiltVru) {
        vruDraw += sepIsPresent ? -14 : 9;
      }
      if (drawnSpeed > 32 && hasBuiltVru) {
        const kinDelta = ((drawnSpeed - speedMean) / 25) * 18 * sh.severityExponentFactor;
        vruDraw += kinDelta;
      } else {
        vruDraw *= 0.92 + 0.12 * sh.severityExponentFactor;
      }
      vruDraw = clamp(vruDraw, 0, 100);

      let hwyDraw = baseRisk.openHighwayModule.relativeRiskIndicator;
      if (inf.medianAvailable === 'UNKNOWN') {
        hwyDraw += medianIsPresent ? -13 : 12;
      }
      if (!medianIsPresent && drawnSpeed > 65) {
        hwyDraw += ((drawnSpeed - speedMean) / 25) * 16 * sh.severityExponentFactor;
      }
      if (inf.pavedShoulder === 'UNKNOWN') {
        hwyDraw += rng.bernoulli(0.5) ? 6 : -4;
      }
      hwyDraw = clamp(hwyDraw, 0, 100);

      const mismatchGap = Math.max(0, drawnSpeed - drawnBench);
      const mismatchNorm = clamp((mismatchGap / Math.max(25, drawnBench)) * 100, 0, 100);

      const wVru = clamp(0.31 + sh.vruWeightTilt, 0.18, 0.44);
      const wHwy = clamp(0.25 - sh.vruWeightTilt, 0.14, 0.38);
      const wMis = speedKnown ? 0.29 : 0.16; // dampened weight when speed is latent prior draw
      const wExp = 1 - (wVru + wHwy + wMis);

      const totalScore = clamp(
        wVru * vruDraw + wHwy * hwyDraw + wMis * mismatchNorm + wExp * drawnExp,
        0,
        100
      );

      simScores[i][m] = totalScore;

      // Track conditional expectations for sensitivity decomposition
      if (sepIsPresent) {
        tracker.sepPresentSum += totalScore;
        tracker.sepPresentCnt += 1;
      } else {
        tracker.sepAbsentSum += totalScore;
        tracker.sepAbsentCnt += 1;
      }
      if (drawnSpeed >= speedMean) {
        tracker.highSpeedSum += totalScore;
        tracker.highSpeedCnt += 1;
      } else {
        tracker.lowSpeedSum += totalScore;
        tracker.lowSpeedCnt += 1;
      }
      if (medianIsPresent) {
        tracker.medPresentSum += totalScore;
        tracker.medPresentCnt += 1;
      } else {
        tracker.medAbsentSum += totalScore;
        tracker.medAbsentCnt += 1;
      }
    }
  }

  // 3. Compute corridor-wide rank distributions across iterations
  const topQuartileCutoff = Math.max(1, Math.ceil(nSeg * 0.25));
  const segRanks = Array.from({ length: nSeg }, () => new Uint16Array(iters));
  const idxBuffer = Array.from({ length: nSeg }, (_, idx) => idx);

  for (let m = 0; m < iters; m++) {
    idxBuffer.sort((a, b) => simScores[b][m] - simScores[a][m]);
    for (let rankZero = 0; rankZero < nSeg; rankZero++) {
      segRanks[idxBuffer[rankZero]][m] = rankZero + 1;
    }
  }

  // 4. Summarize quantiles, three-layer uncertainty, and robustness for each segment
  return segments.map((seg, i) => {
    const baseRisk = baseRisks[i];
    const inf = seg.infrastructure || {};
    const spd = seg.speedEstimate || {};
    const sortedScores = Array.from(simScores[i]).sort((a, b) => a - b);
    const sortedRanks = Array.from(segRanks[i]).sort((a, b) => a - b);

    let exceedCnt = 0;
    let topQuartCnt = 0;
    for (let m = 0; m < iters; m++) {
      if (simScores[i][m] >= reviewThreshold) exceedCnt += 1;
      if (segRanks[i][m] <= topQuartileCutoff) topQuartCnt += 1;
    }

    const p05 = roundTo(quantileSorted(sortedScores, 0.05), 1);
    const p10 = roundTo(quantileSorted(sortedScores, 0.10), 1);
    const p25 = roundTo(quantileSorted(sortedScores, 0.25), 1);
    const median = roundTo(quantileSorted(sortedScores, 0.50), 1);
    const p75 = roundTo(quantileSorted(sortedScores, 0.75), 1);
    const p90 = roundTo(quantileSorted(sortedScores, 0.90), 1);
    const p95 = roundTo(quantileSorted(sortedScores, 0.95), 1);
    const spread = roundTo(p90 - p10, 1);

    const p10Rank = Math.round(quantileSorted(sortedRanks, 0.10));
    const p90Rank = Math.round(quantileSorted(sortedRanks, 0.90));

    const probExceed = roundTo(exceedCnt / iters, 3);
    const probTopQuartile = roundTo(topQuartCnt / iters, 3);

    // Three-Layer Uncertainty Framework (Section 23)
    const dataUnc = roundTo(clamp(1 - baseRisk.evidenceCompleteness, 0.08, 0.95), 2);
    const modelUnc = roundTo(
      clamp(
        (spd.centralEstimateKmh == null
          ? 0.78
          : spd.provenanceStatus === 'SYNTHETIC'
            ? 0.72
            : spd.mode === 'OBSERVED'
              ? 0.22
              : 0.46) *
          0.65 +
          (seg.exposure?.isProxyEstimated ? 0.25 : 0.08),
        0.1,
        0.95
      ),
      2
    );

    const benchGap = Math.abs(
      (seg.benchmark?.alternativeScenarios?.ifPedestrianSeparatedKmh ?? 50) -
        (seg.benchmark?.alternativeScenarios?.ifPedestrianUnseparatedKmh ?? 50)
    );
    const structuralUnc = roundTo(
      clamp(0.18 + (benchGap / 40) * 0.45 + (inf.postedSpeedKmh == null ? 0.12 : 0), 0.12, 0.88),
      2
    );

    const dominantSource =
      dataUnc >= modelUnc && dataUnc >= structuralUnc
        ? 'dataUncertainty'
        : modelUnc >= structuralUnc
          ? 'modelUncertainty'
          : 'structuralUncertainty';

    const influencingAssumptions = [];
    if (inf.pedestrianSeparation === 'UNKNOWN') {
      influencingAssumptions.push('Unconfirmed pedestrian separation switches Safe System benchmark between 30–40 and 50–60 km/h.');
    }
    if (spd.centralEstimateKmh == null || spd.provenanceStatus === 'SYNTHETIC') {
      influencingAssumptions.push('Operating speed lacks direct real-traffic calibration on this segment.');
    }
    if (seg.exposure?.isProxyEstimated) {
      influencingAssumptions.push('Collective harm uses geospatial building/POI exposure proxy rather than pedestrian/AADT counts.');
    }
    influencingAssumptions.push('Nilsson/Elvik kinetic power exponent uncertainty (±14% parameter spread).');

    // Robustness Classification (Section 23)
    const minCompDecision =
      countryPack?.riskModelConfig?.decisionThresholds?.minCompletenessForDecision ?? 0.42;
    const decisionConsistency = Math.max(probExceed, 1 - probExceed);
    let robustnessLabel = 'CONTESTED';
    if (
      decisionConsistency >= 0.82 &&
      spread <= 19 &&
      baseRisk.evidenceCompleteness >= 0.55 &&
      spd.provenanceStatus !== 'SYNTHETIC'
    ) {
      robustnessLabel = 'ROBUST';
    } else if (
      decisionConsistency >= 0.64 &&
      spread <= 27 &&
      baseRisk.evidenceCompleteness >= minCompDecision
    ) {
      robustnessLabel = 'LIKELY';
    }

    // Sensitivity breakdown
    const tr = sensitivityTracker[i];
    const sepSwing =
      tr.sepPresentCnt > 5 && tr.sepAbsentCnt > 5
        ? Math.abs(tr.sepAbsentSum / tr.sepAbsentCnt - tr.sepPresentSum / tr.sepPresentCnt)
        : 0;
    const spdSwing =
      tr.highSpeedCnt > 5 && tr.lowSpeedCnt > 5
        ? Math.abs(tr.highSpeedSum / tr.highSpeedCnt - tr.lowSpeedSum / tr.lowSpeedCnt)
        : 0;
    const medSwing =
      tr.medPresentCnt > 5 && tr.medAbsentCnt > 5
        ? Math.abs(tr.medAbsentSum / tr.medAbsentCnt - tr.medPresentSum / tr.medPresentCnt)
        : 0;

    const attributeSensitivity = [
      {
        attribute: 'operatingSpeedKmh',
        meanScoreSwing: roundTo(spdSwing, 1),
        status: spd.provenanceStatus || 'MISSING'
      },
      {
        attribute: 'pedestrianSeparation',
        meanScoreSwing: roundTo(sepSwing, 1),
        status: inf.pedestrianSeparation === 'UNKNOWN' ? 'MISSING' : 'OBSERVED'
      },
      {
        attribute: 'medianAvailable',
        meanScoreSwing: roundTo(medSwing, 1),
        status: inf.medianAvailable === 'UNKNOWN' ? 'MISSING' : 'INFERRED'
      }
    ].sort((a, b) => b.meanScoreSwing - a.meanScoreSwing);

    return {
      iterations: iters,
      randomSeed,
      medianScore: median,
      p05Score: p05,
      p10Score: p10,
      p25Score: p25,
      p75Score: p75,
      p90Score: p90,
      p95Score: p95,
      interdecileSpread: spread,
      rankInterval: [p10Rank, p90Rank],
      probExceedReviewThreshold: probExceed,
      probTopQuartilePriority: probTopQuartile,
      threeLayerUncertainty: {
        dataUncertainty: dataUnc,
        modelUncertainty: modelUnc,
        structuralUncertainty: structuralUnc,
        dominantSource,
        influencingAssumptions
      },
      robustnessLabel,
      attributeSensitivity,
      histogramBins: buildHistogram(sortedScores, 8, 0, 100)
    };
  });
}
