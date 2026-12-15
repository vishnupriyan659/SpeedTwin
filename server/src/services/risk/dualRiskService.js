import { clamp, roundTo } from '../../utils/stats.js';

/**
 * Dual Risk Assessment, Personal Risk, Collective Harm, Speed Safety Score & Selective Decision Engine
 * (Sections 19, 20, 21, 24, 28)
 *
 * Explicitly documented screening formula:
 *  - Module A (VRU Risk, 0-100): evaluates pedestrian/child/2W activity generators, separation status,
 *    crossing availability, frontage continuity, and speed kinetic excess relative to 30 km/h VRU tolerance.
 *  - Module B (Open-Highway Risk, 0-100): evaluates undivided head-on potential, junction side-impact conflicts,
 *    horizontal curvature, missing paved shoulders, roadside hazards, and high operating speeds.
 *  - Personal Risk (0-100): conflict severity potential per exposed user (independent of aggregate volume).
 *  - Collective Harm (0-100): Personal Risk modulated by Relative Exposure Index.
 *  - Speed Safety Score (0-100): configurable weighted linear combination (with partial-contextual fallback
 *    when operating speed is unobserved, or withheld when evidence completeness < minimum gate).
 */
export function evaluateSegmentRisk({
  segment,
  benchmark,
  speedEstimate,
  mismatch,
  exposure,
  evidenceCompleteness = 0.5,
  confidenceScore = 0.4,
  countryPack = {},
  paramOverrides = {}
}) {
  const cf = segment.contextualFeatures || {};
  const inf = segment.infrastructure || {};
  const contexts = segment.contexts || [];

  const weights = {
    ...(countryPack?.riskModelConfig?.scoreWeights || {
      operatingSpeedMismatch: 0.26,
      postedLimitMismatch: 0.10,
      vruRisk: 0.28,
      openHighwayRisk: 0.22,
      relativeExposure: 0.14
    }),
    ...(paramOverrides.scoreWeights || {})
  };

  const severityAlpha = paramOverrides.severityAlpha ?? 1.0;
  const opSpeed = speedEstimate?.centralEstimateKmh;
  const candBench = benchmark?.candidateBenchmarkKmh || 60;

  // --- MODULE A: Vulnerable Road-User (VRU) Risk ---
  const vruFactors = [];
  const vruEvidence = [];
  const vruMissing = [];
  let vruRaw = 0;

  if (contexts.includes('school_zone')) {
    vruRaw += 28;
    vruFactors.push(`School zone within ${cf.nearestSchoolDistM}m (${cf.nearestSchoolName || 'School'})`);
    vruEvidence.push(`OSM school distance = ${cf.nearestSchoolDistM}m`);
  }
  if (contexts.includes('hospital_zone')) {
    vruRaw += 16;
    vruFactors.push(`Hospital / medical frontage within ${cf.nearestHospitalDistM}m`);
    vruEvidence.push(`OSM hospital distance = ${cf.nearestHospitalDistM}m`);
  }
  if (contexts.includes('village_core') || contexts.includes('market_zone')) {
    vruRaw += 24;
    vruFactors.push('Dense rural settlement core / market pedestrian & two-wheeler activity');
    vruEvidence.push(`60m building count = ${cf.buildingCount60m}, continuity = ${cf.frontageContinuityRatio}`);
  } else if (
    contexts.includes('village_entrance') ||
    contexts.includes('commercial_frontage') ||
    contexts.includes('residential_frontage')
  ) {
    vruRaw += 15;
    vruFactors.push('Active roadside frontage / settlement gateway transition');
    vruEvidence.push(`Transition = ${cf.settlementTransition}, buildings(60m) = ${cf.buildingCount60m}`);
  }

  if (cf.busStopCount100m > 0) {
    vruRaw += 10;
    vruFactors.push('Roadside bus-stop boarding and crossing activity');
    vruEvidence.push(`${cf.busStopCount100m} mapped bus stop(s) within 100m`);
  }

  // Pedestrian separation effect
  if (inf.pedestrianSeparation === 'CONFIRMED_PRESENT') {
    vruRaw *= 0.52;
    vruEvidence.push('Confirmed physical pedestrian separation reduces longitudinal VRU conflict');
  } else if (inf.pedestrianSeparation === 'CONFIRMED_ABSENT') {
    vruRaw += 16;
    vruFactors.push('Confirmed absence of physical pedestrian separation / footpath');
    vruEvidence.push('Confirmed absent pedestrian separation');
  } else {
    if (vruRaw > 0) vruRaw += 9;
    vruMissing.push('pedestrianSeparation');
  }

  if (inf.crossingFacility === 'CONTROLLED') {
    vruRaw *= 0.78;
    vruEvidence.push('Controlled pedestrian crossing facility present');
  } else if (inf.crossingFacility === 'UNKNOWN' && vruRaw >= 15) {
    vruMissing.push('crossingFacility');
  }

  // Speed kinetic multiplier on VRU conflicts (referenced to 30 km/h biomechanical threshold)
  if (opSpeed != null) {
    const vruSpeedExcess = Math.max(0, opSpeed - 30);
    const kineticBoost = clamp(Math.pow(1 + vruSpeedExcess / 40, 1.35 * severityAlpha) - 1, 0, 1.1) * 26;
    if (vruRaw >= 10 && vruSpeedExcess > 5) {
      vruRaw += kineticBoost;
      vruFactors.push(`Operating speed (${opSpeed} km/h) above 30 km/h VRU survivability threshold`);
    }
  } else {
    vruMissing.push('operatingSpeedKmh');
    // On high-order highways passing through schools/villages without observed speed, flag design-speed hazard potential
    if (vruRaw >= 15 && ['trunk', 'primary'].includes(segment.roadClassification)) {
      vruRaw += 14;
      vruFactors.push('High-speed primary/trunk highway class passing directly through VRU zone');
    }
  }

  const vruRisk = roundTo(clamp(vruRaw, 0, 100), 1);
  const vruUncertainty = roundTo(clamp(0.2 + vruMissing.length * 0.22, 0.1, 0.95), 2);

  // --- MODULE B: Open-Highway Risk ---
  const hwyFactors = [];
  const hwyEvidence = [];
  const hwyMissing = [];
  let hwyRaw = 0;

  if (inf.medianAvailable === 'NO') {
    const baseHeadOn = ['trunk', 'primary'].includes(segment.roadClassification) ? 28 : 18;
    hwyRaw += baseHeadOn;
    hwyFactors.push('Undivided carriageway with opposing-flow head-on overtaking conflict potential');
    hwyEvidence.push(`Inferred/observed undivided ${segment.roadClassification} cross-section`);
  } else if (inf.medianAvailable === 'UNKNOWN') {
    hwyRaw += 14;
    hwyMissing.push('medianAvailable');
  } else {
    hwyEvidence.push('Divided carriageway reduces opposing head-on lane crossover');
  }

  if (contexts.includes('junction')) {
    const jBoost = cf.majorJunctionNearby ? 24 : 15;
    hwyRaw += jBoost;
    hwyFactors.push(
      cf.majorJunctionNearby
        ? 'Major at-grade highway junction with high-angle lateral side-impact potential'
        : `At-grade side-road junction conflict (${cf.junctionCount75m} junction node(s))`
    );
    hwyEvidence.push(`Topological OSM junction count (75m) = ${cf.junctionCount75m}`);
  }

  if (contexts.includes('sharp_curve')) {
    hwyRaw += 22;
    hwyFactors.push(
      `Sharp horizontal alignment curvature (${cf.curvatureDegPer100m}°/100m${
        cf.estimatedCurveRadiusM ? `, est. R≈${cf.estimatedCurveRadiusM}m` : ''
      })`
    );
    hwyEvidence.push(`Centreline deflection = ${cf.curvatureDegPer100m}°/100m`);
  }

  if (inf.pavedShoulder === 'NO') {
    hwyRaw += 12;
    hwyFactors.push('Absent paved shoulder limits errant vehicle recovery and 2W/slow-vehicle margin');
  } else if (inf.pavedShoulder === 'UNKNOWN') {
    hwyMissing.push('pavedShoulder');
  }

  if (inf.roadsideHazards === 'HIGH') {
    hwyRaw += 14;
    hwyFactors.push('Unshielded roadside hazard proximity / severe curve runoff exposure');
  }

  if (opSpeed != null) {
    if (opSpeed > 70 && inf.medianAvailable !== 'YES') {
      const headOnKinetic = clamp(((opSpeed - 70) / 30) * 24 * severityAlpha, 0, 26);
      hwyRaw += headOnKinetic;
      hwyFactors.push(`Operating speed (${opSpeed} km/h) exceeds 70 km/h Safe System head-on benchmark`);
    } else if (opSpeed > 50 && contexts.includes('junction')) {
      const sideKinetic = clamp(((opSpeed - 50) / 35) * 20 * severityAlpha, 0, 22);
      hwyRaw += sideKinetic;
      hwyFactors.push(`Operating speed (${opSpeed} km/h) exceeds 50 km/h junction side-impact benchmark`);
    }
  } else {
    hwyMissing.push('operatingSpeedKmh');
  }

  const openHighwayRisk = roundTo(clamp(hwyRaw, 0, 100), 1);
  const hwyUncertainty = roundTo(clamp(0.18 + hwyMissing.length * 0.22, 0.1, 0.95), 2);

  // --- PERSONAL RISK vs COLLECTIVE HARM (Section 20) ---
  const mismatchSeverityNorm =
    mismatch?.operatingSpeedGapKmh != null
      ? clamp((mismatch.operatingSpeedGapKmh / Math.max(25, candBench)) * 100, 0, 100)
      : null;

  const postedMismatchNorm =
    mismatch?.postedLimitGapKmh != null
      ? clamp((mismatch.postedLimitGapKmh / Math.max(25, candBench)) * 100, 0, 100)
      : null;

  const maxModuleRisk = Math.max(vruRisk, openHighwayRisk);
  const minModuleRisk = Math.min(vruRisk, openHighwayRisk);
  const combinedConflictBase = 0.72 * maxModuleRisk + 0.28 * minModuleRisk;

  const personalRiskIndicator = roundTo(
    clamp(
      mismatchSeverityNorm != null
        ? 0.68 * combinedConflictBase + 0.32 * mismatchSeverityNorm
        : combinedConflictBase,
      0,
      100
    ),
    1
  );

  const expNorm = clamp((exposure?.relativeExposureIndex ?? 40) / 100, 0.05, 1.0);
  // Collective Harm scales Personal Risk by a damped exposure factor (0.45 + 0.75 * expNorm)
  const collectiveHarmIndicator = roundTo(
    clamp(personalRiskIndicator * (0.45 + 0.75 * expNorm), 0, 100),
    1
  );

  // --- SPEED SAFETY SCORE (0-100, Section 21) ---
  const minAssessGate =
    countryPack?.riskModelConfig?.decisionThresholds?.minCompletenessForAssessment ?? 0.22;

  let safetyPriorityScore = null;
  let scoreType = 'WITHHELD_INSUFFICIENT_EVIDENCE';
  let activeWeightsUsed = {};

  if (evidenceCompleteness >= minAssessGate) {
    const componentsAvailable = [
      { key: 'vruRisk', val: vruRisk, w: weights.vruRisk },
      { key: 'openHighwayRisk', val: openHighwayRisk, w: weights.openHighwayRisk },
      { key: 'relativeExposure', val: exposure?.relativeExposureIndex ?? 40, w: weights.relativeExposure }
    ];

    if (mismatchSeverityNorm != null) {
      componentsAvailable.push({
        key: 'operatingSpeedMismatch',
        val: mismatchSeverityNorm,
        w: weights.operatingSpeedMismatch
      });
      scoreType = 'FULL_SPEED_EVIDENCE_SCORE';
    } else {
      scoreType = 'PARTIAL_CONTEXTUAL_SCORE';
    }

    if (postedMismatchNorm != null) {
      componentsAvailable.push({
        key: 'postedLimitMismatch',
        val: postedMismatchNorm,
        w: weights.postedLimitMismatch
      });
    }

    const wSum = componentsAvailable.reduce((acc, c) => acc + c.w, 0) || 1;
    let accum = 0;
    for (const c of componentsAvailable) {
      const nw = c.w / wSum;
      activeWeightsUsed[c.key] = roundTo(nw, 3);
      accum += nw * c.val;
    }
    safetyPriorityScore = roundTo(clamp(accum, 0, 100), 1);
  }

  return {
    vruModule: {
      relativeRiskIndicator: vruRisk,
      contributingFactors: vruFactors,
      supportingEvidence: vruEvidence,
      missingInformation: Array.from(new Set(vruMissing)),
      uncertaintyScore: vruUncertainty
    },
    openHighwayModule: {
      relativeRiskIndicator: openHighwayRisk,
      contributingFactors: hwyFactors,
      supportingEvidence: hwyEvidence,
      missingInformation: Array.from(new Set(hwyMissing)),
      uncertaintyScore: hwyUncertainty
    },
    personalRiskIndicator,
    collectiveHarmIndicator,
    safetyPriorityScore,
    scoreType,
    scoreBreakdown: {
      normalizedWeights: activeWeightsUsed,
      operatingSpeedMismatchComponent: mismatchSeverityNorm != null ? roundTo(mismatchSeverityNorm, 1) : null,
      postedLimitMismatchComponent: postedMismatchNorm != null ? roundTo(postedMismatchNorm, 1) : null,
      vruRiskComponent: vruRisk,
      openHighwayRiskComponent: openHighwayRisk,
      exposureComponent: exposure?.relativeExposureIndex ?? null
    },
    evidenceCompleteness,
    confidenceScore
  };
}

/**
 * Selective Decision Engine & Action Classification (Sections 24 & 28)
 */
export function classifySelectiveDecision({
  riskResult,
  uncertaintyResult,
  segment,
  countryPack = {}
}) {
  const thresholds = countryPack?.riskModelConfig?.decisionThresholds || {
    priorityReviewScoreMin: 58,
    priorityReviewProbExceedMin: 0.60,
    minCompletenessForDecision: 0.42,
    minCompletenessForAssessment: 0.22,
    highUncertaintySpreadMin: 26,
    verifyFirstScoreMin: 40
  };

  const score = riskResult.safetyPriorityScore;
  const comp = riskResult.evidenceCompleteness;
  const spread = uncertaintyResult?.interdecileSpread ?? 20;
  const probExceed = uncertaintyResult?.probExceedReviewThreshold ?? 0;
  const isSyntheticSpeed = segment.speedEstimate?.provenanceStatus === 'SYNTHETIC';

  let decisionClass = 'MONITOR';
  let explanation = '';

  if (score === null || comp < thresholds.minCompletenessForAssessment) {
    decisionClass = 'CANNOT_ASSESS';
    explanation = `Insufficient reliable evidence (${Math.round(comp * 100)}% completeness < ${Math.round(
      thresholds.minCompletenessForAssessment * 100
    )}% minimum gate). Field survey required before safety ranking.`;
  } else if (
    score >= thresholds.priorityReviewScoreMin &&
    comp >= thresholds.minCompletenessForDecision &&
    probExceed >= thresholds.priorityReviewProbExceedMin &&
    uncertaintyResult?.robustnessLabel !== 'CONTESTED' &&
    !isSyntheticSpeed
  ) {
    decisionClass = 'PRIORITY_REVIEW';
    explanation = `Priority engineering review warranted: safety priority score ${score}/100 (P(exceed threshold)=${Math.round(
      probExceed * 100
    )}%) supported by ${Math.round(comp * 100)}% evidence completeness.`;
  } else if (
    comp < thresholds.minCompletenessForDecision ||
    score >= thresholds.verifyFirstScoreMin ||
    probExceed >= 0.35 ||
    (score >= thresholds.priorityReviewScoreMin &&
      (isSyntheticSpeed ||
        spread >= thresholds.highUncertaintySpreadMin ||
        uncertaintyResult?.robustnessLabel === 'CONTESTED'))
  ) {
    decisionClass = 'VERIFY_FIRST';
    const reasons = [];
    if (isSyntheticSpeed) reasons.push('operating speed uses SYNTHETIC demo probes');
    if (comp < thresholds.minCompletenessForDecision) {
      reasons.push(
        `evidence completeness is ${Math.round(comp * 100)}% (< ${Math.round(
          thresholds.minCompletenessForDecision * 100
        )}% decision gate; missing speed/infrastructure tags)`
      );
    }
    if (
      spread >= thresholds.highUncertaintySpreadMin ||
      uncertaintyResult?.robustnessLabel === 'CONTESTED'
    ) {
      reasons.push(`wide/contested uncertainty band (P10-P90 spread = ${roundTo(spread, 1)} pts)`);
    }
    if (reasons.length === 0) reasons.push('moderate-to-high concern sensitive to unverified attributes');
    explanation = `Classified Verify First (preliminary score ${score}/100) because ${reasons.join(
      ', '
    )}. Missing evidence is not treated as safe—confirm missing attributes before clearing as Monitor or committing budget.`;
  } else {
    decisionClass = 'MONITOR';
    explanation = `Lower relative screening priority (${score}/100) supported by ${Math.round(
      comp * 100
    )}% evidence completeness. Note: Monitor is not proof of absolute road safety.`;
  }

  // Action Classification (Section 28)
  const actionCategories = [];
  const hasRealSpeed =
    segment.speedEstimate?.provenanceStatus === 'OBSERVED' &&
    (segment.speedEstimate?.sampleSize || 0) >= 10;
  const hasVerifiedPostedLimit = segment.infrastructure?.postedSpeedKmh != null;

  const postedGap = segment.mismatch?.postedLimitGapKmh || 0;
  const opGap = segment.mismatch?.operatingSpeedGapKmh || 0;

  if (decisionClass === 'PRIORITY_REVIEW' || decisionClass === 'VERIFY_FIRST') {
    const needsLimitReview =
      postedGap > 5 ||
      (!hasVerifiedPostedLimit &&
        (segment.contexts || []).some((c) =>
          ['school_zone', 'hospital_zone', 'village_core', 'market_zone', 'junction'].includes(c)
        ));
    const needsInfraReview =
      riskResult.vruModule.relativeRiskIndicator >= 42 ||
      riskResult.openHighwayModule.relativeRiskIndicator >= 45;

    if (needsLimitReview && needsInfraReview) {
      actionCategories.push('COMBINED REVIEW');
    }
    if (needsLimitReview) {
      actionCategories.push('LIMIT REVIEW');
    }
    if (needsInfraReview) {
      actionCategories.push('INFRASTRUCTURE DESIGN REVIEW');
    }
    // Strict rule: Enforcement review requires BOTH credible observed speed data AND verified posted speed limit!
    if (
      hasRealSpeed &&
      hasVerifiedPostedLimit &&
      segment.speedEstimate.centralEstimateKmh > segment.infrastructure.postedSpeedKmh + 8
    ) {
      actionCategories.push('ENFORCEMENT REVIEW');
    }
  }

  return {
    decisionClass,
    actionCategories,
    explanation
  };
}
