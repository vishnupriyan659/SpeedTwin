import { evaluateSafeSpeedBenchmark } from '../context/benchmarkService.js';
import { calculateSpeedMismatch } from '../speedFusion/speedFusionService.js';
import { evaluateSegmentRisk, classifySelectiveDecision } from '../risk/dualRiskService.js';
import { runCorridorMonteCarlo } from '../uncertainty/monteCarloService.js';
import { clamp, roundTo } from '../../utils/stats.js';

/**
 * Intervention Recommendation Engine & Interactive Scenario Simulator (Sections 29 & 30)
 */
export function recommendSegmentInterventions(segment, countryPack = {}) {
  const treatments = countryPack?.treatments || [];
  const contexts = segment.contexts || [segment.primaryContext];
  const cf = segment.contextualFeatures || {};
  const inf = segment.infrastructure || {};
  const vruRisk = segment.quickSummary?.vruRisk ?? 30;
  const hwyRisk = segment.quickSummary?.openHighwayRisk ?? 30;
  const exposure = segment.exposure?.relativeExposureIndex ?? 40;
  const comp = segment.quickSummary?.evidenceCompleteness ?? 0.5;

  const eligible = [];

  for (const trt of treatments) {
    const contextMatch = (trt.applicableContexts || []).some((c) => contexts.includes(c));
    if (!contextMatch) continue;

    const cond = trt.eligibilityConditions || {};
    if (cond.requiresSchoolWithinM && (cf.nearestSchoolDistM == null || cf.nearestSchoolDistM > cond.requiresSchoolWithinM)) {
      continue;
    }
    if (cond.requiresMissingOrUncontrolledCrossing && inf.crossingFacility === 'CONTROLLED') {
      continue;
    }
    if (cond.requiresUnconfirmedOrAbsentFootpath && inf.footpathAvailable === 'YES') {
      continue;
    }
    if (
      cond.requiresHighSpeedTrunkOrPrimary &&
      (!['trunk', 'primary'].includes(segment.roadClassification) || inf.pedestrianSeparation === 'CONFIRMED_PRESENT')
    ) {
      continue;
    }
    if (cond.requiresMissingOrNarrowShoulder && inf.pavedShoulder === 'YES') {
      continue;
    }
    if (cond.minLanesRecommended && inf.medianAvailable === 'YES') {
      continue;
    }
    if (
      cond.requiresCurveOrRoadsideHazard &&
      !contexts.includes('sharp_curve') &&
      inf.roadsideHazards !== 'HIGH'
    ) {
      continue;
    }
    if (cond.requiresJunction && (cf.junctionCount75m || 0) < 1) {
      continue;
    }
    if (
      cond.requiresFrontageOrBusStop &&
      (cf.buildingCount60m || 0) < 3 &&
      (cf.busStopCount100m || 0) < 1
    ) {
      continue;
    }

    // Calculate relative expected safety benefit (screening index units, NOT absolute crash reduction!)
    const vruEffRange = trt.effectivenessRange?.vruRiskReductionPct || [0, 0];
    const hwyEffRange = trt.effectivenessRange?.openHighwayRiskReductionPct || [0, 0];
    const vruMidPct = (vruEffRange[0] + vruEffRange[1]) / 200;
    const hwyMidPct = (hwyEffRange[0] + hwyEffRange[1]) / 200;

    const exposureFactor = 0.55 + 0.65 * (exposure / 100);
    const evidenceQualityDiscount = 0.65 + 0.35 * comp;

    const rawBenefit =
      (vruRisk * vruMidPct * 0.58 + hwyRisk * hwyMidPct * 0.42) *
      exposureFactor *
      evidenceQualityDiscount;

    const lowBenefit =
      (vruRisk * (vruEffRange[0] / 100) * 0.58 + hwyRisk * (hwyEffRange[0] / 100) * 0.42) *
      exposureFactor *
      evidenceQualityDiscount;
    const highBenefit =
      (vruRisk * (vruEffRange[1] / 100) * 0.58 + hwyRisk * (hwyEffRange[1] / 100) * 0.42) *
      exposureFactor *
      evidenceQualityDiscount;

    if (rawBenefit < 1.2) continue;

    const typicalCost = trt.costRangeINR?.typical || 500000;
    eligible.push({
      ...trt,
      segmentId: segment._id,
      segmentCode: segment.segmentCode,
      estimatedCostINR: typicalCost,
      estimatedRelativeBenefit: roundTo(rawBenefit, 2),
      benefitUncertaintyRange: [roundTo(lowBenefit, 2), roundTo(highBenefit, 2)],
      benefitPerLakhINR: roundTo(rawBenefit / (typicalCost / 100000), 3),
      evidenceQualityFactor: roundTo(evidenceQualityDiscount, 2)
    });
  }

  eligible.sort((a, b) => b.estimatedRelativeBenefit - a.estimatedRelativeBenefit);
  return eligible;
}

/**
 * Hypothetical Engineering Scenario Evaluator (Section 30)
 * Recalculates benchmark, mismatch, dual risk, collective harm, Monte Carlo uncertainty,
 * and candidate decision classification under user-specified modifications & treatments.
 */
export function simulateHypotheticalScenario({
  segment,
  modifications = {},
  selectedTreatmentIds = [],
  effectivenessPosition = 0.5, // 0 = conservative low end, 0.5 = mid, 1.0 = optimistic upper end
  countryPack = {}
}) {
  const effPos = clamp(Number(effectivenessPosition ?? 0.5), 0, 1);
  const allTreatments = countryPack?.treatments || [];
  const chosenTreatments = allTreatments.filter((t) =>
    selectedTreatmentIds.includes(t.treatmentId)
  );

  // Check incompatibility warnings
  const compatibilityWarnings = [];
  for (const t of chosenTreatments) {
    for (const ex of t.mutuallyExclusiveWith || []) {
      if (selectedTreatmentIds.includes(ex)) {
        compatibilityWarnings.push(
          `${t.name} is mutually exclusive with ${ex}; overlapping longitudinal benefits are damped.`
        );
      }
    }
    for (const inc of t.incompatibleWith || []) {
      if (selectedTreatmentIds.includes(inc)) {
        compatibilityWarnings.push(
          `${t.name} conflicts functionally with ${inc} (e.g., continuous barrier vs frontage access).`
        );
      }
    }
  }

  // 1. Baseline computation
  const baseBench = evaluateSafeSpeedBenchmark(segment, countryPack);
  const baseMismatch = calculateSpeedMismatch(
    segment.speedEstimate,
    baseBench,
    segment.infrastructure?.postedSpeedKmh
  );
  const baseComp = segment.quickSummary?.evidenceCompleteness ?? 0.55;
  const baseConf = segment.quickSummary?.confidenceScore ?? 0.45;

  const baseRisk = evaluateSegmentRisk({
    segment,
    benchmark: baseBench,
    speedEstimate: segment.speedEstimate,
    mismatch: baseMismatch,
    exposure: segment.exposure,
    evidenceCompleteness: baseComp,
    confidenceScore: baseConf,
    countryPack
  });
  const [baseUnc] = runCorridorMonteCarlo({
    segments: [segment],
    baseRisks: [baseRisk],
    countryPack,
    iterations: 400,
    randomSeed: 42
  });
  const baseDec = classifySelectiveDecision({
    riskResult: baseRisk,
    uncertaintyResult: baseUnc,
    segment,
    countryPack
  });

  // 2. Build modified hypothetical segment state
  const simSeg = structuredClone(segment);
  if (modifications.pedestrianSeparation) {
    simSeg.infrastructure.pedestrianSeparation = modifications.pedestrianSeparation;
    if (modifications.pedestrianSeparation === 'CONFIRMED_PRESENT') {
      simSeg.infrastructure.footpathAvailable = 'YES';
    }
  }
  if (modifications.crossingFacility) {
    simSeg.infrastructure.crossingFacility = modifications.crossingFacility;
  }
  if (modifications.medianAvailable) {
    simSeg.infrastructure.medianAvailable = modifications.medianAvailable;
  }
  if (modifications.pavedShoulder) {
    simSeg.infrastructure.pavedShoulder = modifications.pavedShoulder;
  }
  if (modifications.postedSpeedKmh !== undefined && modifications.postedSpeedKmh !== null) {
    simSeg.infrastructure.postedSpeedKmh = Number(modifications.postedSpeedKmh);
  }

  // Apply infrastructure upgrades implied by selected treatments
  let cumulativeSpeedDrop = 0;
  let vruMultiplicativeResidual = 1.0;
  let hwyMultiplicativeResidual = 1.0;
  const usedOverlapGroups = new Set();
  let totalEstimatedCostINR = 0;

  for (const trt of chosenTreatments) {
    totalEstimatedCostINR += trt.costRangeINR?.typical || 0;
    const overlapPenalty = usedOverlapGroups.has(trt.overlapGroup) ? 0.45 : 1.0;
    usedOverlapGroups.add(trt.overlapGroup);

    const spdRange = trt.effectivenessRange?.speedReductionKmh || [0, 0];
    const spdDelta = (spdRange[0] + effPos * (spdRange[1] - spdRange[0])) * overlapPenalty;
    cumulativeSpeedDrop += spdDelta;

    const vruRange = trt.effectivenessRange?.vruRiskReductionPct || [0, 0];
    const vruPct = ((vruRange[0] + effPos * (vruRange[1] - vruRange[0])) / 100) * overlapPenalty;
    vruMultiplicativeResidual *= 1 - clamp(vruPct, 0, 0.65);

    const hwyRange = trt.effectivenessRange?.openHighwayRiskReductionPct || [0, 0];
    const hwyPct = ((hwyRange[0] + effPos * (hwyRange[1] - hwyRange[0])) / 100) * overlapPenalty;
    hwyMultiplicativeResidual *= 1 - clamp(hwyPct, 0, 0.65);

    if (trt.treatmentId === 'TRT_PHYSICAL_PED_SEPARATION') {
      simSeg.infrastructure.pedestrianSeparation = 'CONFIRMED_PRESENT';
      simSeg.infrastructure.footpathAvailable = 'YES';
    }
    if (trt.treatmentId === 'TRT_FOOTPATH') {
      simSeg.infrastructure.footpathAvailable = 'YES';
    }
    if (trt.treatmentId === 'TRT_PED_CROSSING') {
      simSeg.infrastructure.crossingFacility = 'CONTROLLED';
    }
    if (trt.treatmentId === 'TRT_MEDIAN_IMPROVEMENT') {
      simSeg.infrastructure.medianAvailable = 'YES';
    }
    if (trt.treatmentId === 'TRT_PAVED_SHOULDERS') {
      simSeg.infrastructure.pavedShoulder = 'YES';
    }
  }

  // Apply hypothetical operating speed override or treatment-induced speed reduction
  const baseSpeed =
    segment.speedEstimate?.centralEstimateKmh ??
    (['trunk', 'primary'].includes(segment.roadClassification) ? 68 : 54);
  const targetSpeed =
    modifications.hypotheticalOperatingSpeedKmh != null
      ? clamp(Number(modifications.hypotheticalOperatingSpeedKmh) - cumulativeSpeedDrop, 15, 130)
      : clamp(baseSpeed - cumulativeSpeedDrop, 15, 130);

  simSeg.speedEstimate = {
    mode: 'PROBABILISTIC_FUSION',
    provenanceStatus: 'SYNTHETIC', // Hypothetical scenario speed
    centralEstimateKmh: roundTo(targetSpeed, 1),
    meanSpeedKmh: roundTo(Math.max(15, targetSpeed - 7), 1),
    medianSpeedKmh: roundTo(Math.max(15, targetSpeed - 7), 1),
    v85SpeedKmh: roundTo(targetSpeed, 1),
    stdSpeedKmh: 7.0,
    uncertaintyIntervalKmh: [roundTo(Math.max(12, targetSpeed - 6), 1), roundTo(targetSpeed + 6, 1)],
    sampleSize: segment.speedEstimate?.sampleSize || 0,
    calibrationStatus: 'HYPOTHETICAL_SCENARIO_ASSUMPTION',
    limitations: ['Hypothetical planning scenario speed — not an empirical observation.']
  };

  const scenBench = evaluateSafeSpeedBenchmark(simSeg, countryPack);
  simSeg.benchmark = scenBench;
  const scenMismatch = calculateSpeedMismatch(
    simSeg.speedEstimate,
    scenBench,
    simSeg.infrastructure.postedSpeedKmh
  );
  simSeg.mismatch = scenMismatch;

  const rawScenRisk = evaluateSegmentRisk({
    segment: simSeg,
    benchmark: scenBench,
    speedEstimate: simSeg.speedEstimate,
    mismatch: scenMismatch,
    exposure: simSeg.exposure,
    evidenceCompleteness: Math.max(baseComp, 0.58),
    confidenceScore: baseConf,
    countryPack
  });

  // Apply multiplicative residual effectiveness from engineering countermeasures without double-counting
  const adjVru = roundTo(rawScenRisk.vruModule.relativeRiskIndicator * vruMultiplicativeResidual, 1);
  const adjHwy = roundTo(
    rawScenRisk.openHighwayModule.relativeRiskIndicator * hwyMultiplicativeResidual,
    1
  );
  rawScenRisk.vruModule.relativeRiskIndicator = adjVru;
  rawScenRisk.openHighwayModule.relativeRiskIndicator = adjHwy;

  const maxMod = Math.max(adjVru, adjHwy);
  const minMod = Math.min(adjVru, adjHwy);
  const misComp = rawScenRisk.scoreBreakdown.operatingSpeedMismatchComponent ?? 0;
  rawScenRisk.personalRiskIndicator = roundTo(
    clamp(0.68 * (0.72 * maxMod + 0.28 * minMod) + 0.32 * misComp, 0, 100),
    1
  );
  const expNorm = clamp((simSeg.exposure?.relativeExposureIndex ?? 40) / 100, 0.05, 1.0);
  rawScenRisk.collectiveHarmIndicator = roundTo(
    clamp(rawScenRisk.personalRiskIndicator * (0.45 + 0.75 * expNorm), 0, 100),
    1
  );

  // Recompute composite safetyPriorityScore cleanly
  const nw = rawScenRisk.scoreBreakdown.normalizedWeights || {};
  let newPriority =
    (nw.vruRisk || 0.3) * adjVru +
    (nw.openHighwayRisk || 0.24) * adjHwy +
    (nw.operatingSpeedMismatch || 0.28) * misComp +
    (nw.postedLimitMismatch || 0) * (rawScenRisk.scoreBreakdown.postedLimitMismatchComponent || 0) +
    (nw.relativeExposure || 0.15) * (simSeg.exposure?.relativeExposureIndex || 40);
  rawScenRisk.safetyPriorityScore = roundTo(clamp(newPriority, 0, 100), 1);

  // For hypothetical comparison, evaluate candidate classification without synthetic-demo block
  const evalSegCopy = {
    ...simSeg,
    speedEstimate: { ...simSeg.speedEstimate, provenanceStatus: 'INFERRED' }
  };
  const [scenUnc] = runCorridorMonteCarlo({
    segments: [evalSegCopy],
    baseRisks: [rawScenRisk],
    countryPack,
    iterations: 400,
    randomSeed: 42
  });
  const scenDec = classifySelectiveDecision({
    riskResult: rawScenRisk,
    uncertaintyResult: scenUnc,
    segment: evalSegCopy,
    countryPack
  });

  const baselineSummary = {
    operatingSpeedKmh: segment.speedEstimate?.centralEstimateKmh ?? baseSpeed,
    candidateBenchmarkKmh: baseBench.candidateBenchmarkKmh,
    operatingSpeedGapKmh: baseMismatch.operatingSpeedGapKmh,
    vruRisk: baseRisk.vruModule.relativeRiskIndicator,
    openHighwayRisk: baseRisk.openHighwayModule.relativeRiskIndicator,
    personalRisk: baseRisk.personalRiskIndicator,
    collectiveHarm: baseRisk.collectiveHarmIndicator,
    safetyPriorityScore: baseRisk.safetyPriorityScore,
    uncertaintyInterval: [baseUnc.p10Score, baseUnc.p90Score],
    decisionClass: baseDec.decisionClass
  };

  const scenarioSummary = {
    operatingSpeedKmh: simSeg.speedEstimate.centralEstimateKmh,
    candidateBenchmarkKmh: scenBench.candidateBenchmarkKmh,
    operatingSpeedGapKmh: scenMismatch.operatingSpeedGapKmh,
    vruRisk: adjVru,
    openHighwayRisk: adjHwy,
    personalRisk: rawScenRisk.personalRiskIndicator,
    collectiveHarm: rawScenRisk.collectiveHarmIndicator,
    safetyPriorityScore: rawScenRisk.safetyPriorityScore,
    uncertaintyInterval: [scenUnc.p10Score, scenUnc.p90Score],
    decisionClass: scenDec.decisionClass,
    totalEstimatedCostINR
  };

  return {
    isHypotheticalScenario: true,
    disclaimer:
      'HYPOTHETICAL SCENARIO SIMULATION — Results represent screening model sensitivity under assumed engineering interventions, NOT a real-time physical digital twin or guaranteed accident reduction.',
    compatibilityWarnings,
    appliedTreatments: chosenTreatments.map((t) => ({
      treatmentId: t.treatmentId,
      name: t.name,
      category: t.category
    })),
    baselineResult: baselineSummary,
    scenarioResult: scenarioSummary,
    deltas: {
      operatingSpeedDeltaKmh: roundTo(
        scenarioSummary.operatingSpeedKmh - baselineSummary.operatingSpeedKmh,
        1
      ),
      vruRiskDelta: roundTo(scenarioSummary.vruRisk - baselineSummary.vruRisk, 1),
      openHighwayRiskDelta: roundTo(
        scenarioSummary.openHighwayRisk - baselineSummary.openHighwayRisk,
        1
      ),
      personalRiskDelta: roundTo(scenarioSummary.personalRisk - baselineSummary.personalRisk, 1),
      collectiveHarmDelta: roundTo(
        scenarioSummary.collectiveHarm - baselineSummary.collectiveHarm,
        1
      ),
      safetyPriorityScoreDelta:
        baselineSummary.safetyPriorityScore != null
          ? roundTo(scenarioSummary.safetyPriorityScore - baselineSummary.safetyPriorityScore, 1)
          : null
    }
  };
}
