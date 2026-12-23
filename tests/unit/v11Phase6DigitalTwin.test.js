import { describe, it, expect } from 'vitest';
import {
  PHASE6_INTERVENTION_LIBRARY,
  listInterventionLibrary,
  computeBaselineChecksum,
  verifyBaselineIntegrity,
  ALLOWED_LIFECYCLE_TRANSITIONS
} from '../../server/src/services/v11/phase6/interventionLibraryAndLifecycleService.js';
import {
  OUTCOME_POLARITY,
  classifyOutcomeDirection,
  assessMonitoringComparability,
  findMatchedControlSegments,
  evaluateMethodASimpleBeforeAfter,
  evaluateMethodDInterruptedTimeSeries,
  evaluateMethodECrashOutcome,
  evaluateInterventionEffectiveness
} from '../../server/src/services/v11/phase6/counterfactualEvaluationService.js';
import {
  evaluateLearningEligibility,
  aggregateInterventionEvidence,
  rankSegmentInterventionsWithLearning,
  optimisePhase6CorridorBudget,
  runPhase6WhatIfScenario
} from '../../server/src/services/v11/phase6/selfLearningAndGovernanceService.js';

describe('SpeedTwin V11 Phase 6 — Self-Learning Digital Twin & Counterfactual Statistical Engine Unit Suite', () => {
  it('covers all 5 PS1 rural safety domains in the Intervention Knowledge Library with explicit cost provenance and zero fabricated crash reductions', () => {
    const res = listInterventionLibrary();
    expect(res.totalInterventions).toBe(PHASE6_INTERVENTION_LIBRARY.length);
    expect(res.totalInterventions).toBeGreaterThanOrEqual(19);
    expect(res.domainsCovered).toEqual(
      expect.arrayContaining([
        'SPEED_MANAGEMENT',
        'ROAD_DESIGN',
        'LOW_COST_ENFORCEMENT',
        'SIGNAGE',
        'NIGHT_VISIBILITY'
      ])
    );

    for (const item of res.interventions) {
      expect(item.estimatedCostSource).toBe('HYPOTHETICAL_DEMO');
      expect(Array.isArray(item.references)).toBe(true);
      expect(item.references.length).toBeGreaterThan(0);
      expect(item?.crashModificationFactor).toBeUndefined();
    }

    const speedOnly = listInterventionLibrary({ domain: 'SPEED_MANAGEMENT' });
    expect(speedOnly.interventions.every((i) => i.domain === 'SPEED_MANAGEMENT')).toBe(true);
  });

  it('enforces closed-loop lifecycle FSM without shortcuts and detects SHA-256 baseline tampering', () => {
    // Cannot jump from INTERVENTION_RECOMMENDED directly to APPROVED or IMPLEMENTED
    expect(ALLOWED_LIFECYCLE_TRANSITIONS.INTERVENTION_RECOMMENDED).not.toContain('APPROVED');
    expect(ALLOWED_LIFECYCLE_TRANSITIONS.INTERVENTION_RECOMMENDED).not.toContain('IMPLEMENTED');
    expect(ALLOWED_LIFECYCLE_TRANSITIONS.APPROVED).toContain('BASELINE_FROZEN');
    expect(ALLOWED_LIFECYCLE_TRANSITIONS.APPROVED).not.toContain('IMPLEMENTATION_IN_PROGRESS');

    const snapshot = {
      version: 1,
      frozenBy: 'Engineer A',
      metrics: { meanOperatingSpeedKmh: 64.2, p85OperatingSpeedKmh: 71.5 }
    };
    const checksum = computeBaselineChecksum(snapshot);
    const validRecord = { ...snapshot, integrityChecksum: checksum };
    expect(verifyBaselineIntegrity(validRecord)).toEqual({ valid: true, reason: 'SHA256_VERIFIED' });

    const tampered = {
      ...validRecord,
      metrics: { meanOperatingSpeedKmh: 72.0, p85OperatingSpeedKmh: 71.5 }
    };
    const tamperedCheck = verifyBaselineIntegrity(tampered);
    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.reason).toBe('BASELINE_CHECKSUM_MISMATCH_TAMPERING_DETECTED');
  });

  it('handles zero-denominator before-after safely and classifies outcome polarity accurately', () => {
    const zeroBase = evaluateMethodASimpleBeforeAfter({
      metricKey: 'verifiedSpeedCompliancePct',
      preValue: 0,
      postValue: 48
    });
    expect(zeroBase.status).toBe('COMPUTED');
    expect(zeroBase.absoluteDifference).toBe(48);
    expect(zeroBase.relativeDifferencePct).toBeNull();
    expect(zeroBase.relativeDifferenceReason).toBe('ZERO_DENOMINATOR_RELATIVE_CHANGE_UNDEFINED');
    expect(zeroBase.directionAssessment.isBeneficial).toBe(true);

    // Speed increase (+5 km/h) on LOWER_IS_BETTER metric is ADVERSE_OUTCOME
    expect(OUTCOME_POLARITY.meanOperatingSpeedKmh).toBe('LOWER_IS_BETTER');
    const speedWorsened = classifyOutcomeDirection('meanOperatingSpeedKmh', 5.2, [2.1, 8.3]);
    expect(speedWorsened.direction).toBe('ADVERSE_OUTCOME');
    expect(speedWorsened.isAdverse).toBe(true);

    // Wide CI crossing zero is marked inconclusive
    const noisyImprovement = classifyOutcomeDirection('meanOperatingSpeedKmh', -2.4, [-7.1, 2.3]);
    expect(noisyImprovement.direction).toBe('INCONCLUSIVE_BENEFICIAL_LEANING');
    expect(noisyImprovement.isBeneficial).toBe(false);
  });

  it('matches untreated control segments using pre-intervention covariates ONLY and rejects poor matches', async () => {
    const treated = {
      segmentCode: 'NH332K-S012',
      roadClassification: 'trunk',
      primaryContext: 'village_entrance',
      contextualFeatures: { curvatureDegPer100m: 18, buildingCount60m: 8, junctionCount75m: 1 },
      infrastructure: { laneCount: 2 },
      speedEstimate: { centralEstimateKmh: 62 },
      quickSummary: { personalRisk: 58 }
    };

    const goodCandidate = {
      segmentCode: 'NH332K-S019',
      roadClassification: 'trunk',
      primaryContext: 'village_entrance',
      contextualFeatures: { curvatureDegPer100m: 19, buildingCount60m: 7, junctionCount75m: 1 },
      infrastructure: { laneCount: 2 },
      speedEstimate: { centralEstimateKmh: 61 },
      quickSummary: { personalRisk: 56 }
    };

    const poorCandidate = {
      segmentCode: 'URBAN-MISMATCH-99',
      roadClassification: 'tertiary',
      primaryContext: 'open_undivided_highway',
      contextualFeatures: { curvatureDegPer100m: 0, buildingCount60m: 30, junctionCount75m: 5, nearestSchoolDistM: 50 },
      infrastructure: { laneCount: 6 },
      speedEstimate: { centralEstimateKmh: 28 },
      quickSummary: { personalRisk: 10 }
    };

    const match = await findMatchedControlSegments(treated, {
      candidateSegments: [poorCandidate, goodCandidate]
    });
    expect(match.matched).toBe(true);
    expect(match.postOutcomeUsedForSelection).toBe(false);
    expect(match.selectedControl.segmentCode).toBe('NH332K-S019');
    expect(match.selectedControl.balanceQuality).toBe('GOOD_BALANCE');

    const rejected = await findMatchedControlSegments(treated, {
      candidateSegments: [poorCandidate],
      maxDistanceThreshold: 0.3
    });
    expect(rejected.matched).toBe(false);
    expect(rejected.selectedControl).toBeNull();
    expect(rejected.rejectedNearestReason).toContain('exceeds');
  });

  it('isolates secular corridor-wide speed drops via Difference-in-Differences, runs ITS segmented regression, and guards Empirical Bayes crash math', () => {
    // Both treated and control drop by -5 km/h due to monsoon/fuel shift -> true DiD effect ~ 0!
    const evalSecular = evaluateInterventionEffectiveness({
      metricKey: 'meanOperatingSpeedKmh',
      treatedPreSamples: [65, 64, 66, 65, 63, 67, 65, 64, 66, 65],
      treatedPostSamples: [60, 59, 61, 60, 58, 62, 60, 59, 61, 60],
      controlPreSamples: [64, 63, 65, 64, 62, 66, 64, 63, 65, 64],
      controlPostSamples: [59, 58, 60, 59, 57, 61, 59, 58, 60, 59],
      postMonitoringRecords: [{ independentSampleCount: 30, observationPeriodDays: 30, comparabilityContext: {} }]
    });
    expect(evalSecular.selectedMethod).toBe('METHOD_C_DIFFERENCE_IN_DIFFERENCES');
    expect(evalSecular.methods.methodA_simpleBeforeAfter.absoluteDifference).toBe(-5);
    expect(Math.abs(evalSecular.primaryEffectEstimate)).toBeLessThan(0.01);

    // ITS requires >= 6 pre and >= 6 post periods
    const shortIts = evaluateMethodDInterruptedTimeSeries({ preSeries: [64, 63, 65], postSeries: [56, 55, 54] });
    expect(shortIts.status).toBe('INSUFFICIENT_DATA');

    // Valid 6+6 ITS with -8 km/h immediate drop (zero pre/post linear slope)
    const validIts = evaluateMethodDInterruptedTimeSeries({
      preSeries: [64.0, 64.1, 63.9, 63.9, 64.1, 64.0],
      postSeries: [56.0, 56.1, 55.9, 55.9, 56.1, 56.0]
    });
    expect(validIts.status).toBe('COMPUTED');
    expect(validIts.immediateLevelChange).toBeCloseTo(-8.0, 2);

    // Empirical Bayes guard without local SPF
    const eb = evaluateMethodECrashOutcome({ preCrashCount: 4, postCrashCount: 2, preExposureYears: 2, postExposureYears: 2, validatedSpfAvailable: false });
    expect(eb.empiricalBayesStatus).toBe('EMPIRICAL_BAYES_UNAVAILABLE');
  });

  it('detects post-monitoring confounding and blocks simulated, unverified, sparse, self-approved, and duplicate cases in 13-gate eligibility', () => {
    const confComp = assessMonitoringComparability([
      {
        independentSampleCount: 35,
        observationPeriodDays: 30,
        comparabilityContext: { nearbyRoadworks: true, enforcementChanged: true }
      }
    ]);
    expect(confComp.monitoringStatus).toBe('CONFOUNDING_DETECTED');
    expect(confComp.confoundersDetected).toContain('NEARBY_ROADWORKS_ACTIVE');

    const baseSnap = { version: 1, metrics: { meanOperatingSpeedKmh: 64 } };
    baseSnap.integrityChecksum = computeBaselineChecksum(baseSnap);

    const validCase = {
      interventionId: 'INT-VALID-1',
      domain: 'SPEED_MANAGEMENT',
      interventionTypeId: 'P6_SPD_FEEDBACK_SIGN',
      interventionName: 'DSFS',
      roadCategory: 'trunk',
      roadContext: 'village_entrance',
      status: 'EFFECTIVENESS_EVALUATED',
      isSimulatedDemo: false,
      createdBy: 'Engineer Alice',
      reviewerIdentity: 'Reviewer Bob',
      implementationEvidence: { verified: true },
      activeBaselineVersion: 1,
      baselineVersions: [baseSnap],
      postMonitoringRecords: [{ independentSampleCount: 32, observationPeriodDays: 30, isSimulated: false }],
      evaluationResult: {
        selectedMethod: 'METHOD_C_DIFFERENCE_IN_DIFFERENCES',
        metricKey: 'meanOperatingSpeedKmh',
        primaryEffectEstimate: -6.5,
        primaryCi95: [-8.4, -4.6],
        directionAssessment: { direction: 'APPARENT_IMPROVEMENT' },
        comparability: { monitoringStatus: 'READY_FOR_EVALUATION', totalPostSamples: 32, maxObservationDays: 30 }
      },
      learningEligibility: { status: 'NOT_ELIGIBLE', usedInModelVersions: [] }
    };

    const okElig = evaluateLearningEligibility(validCase);
    expect(okElig.status).toBe('ELIGIBLE_FOR_SHADOW_LEARNING');

    // Simulated blocked
    expect(evaluateLearningEligibility({ ...validCase, isSimulatedDemo: true }).status).toBe('NOT_ELIGIBLE');
    // Unverified implementation blocked
    expect(evaluateLearningEligibility({ ...validCase, implementationEvidence: { verified: false } }).status).toBe('NOT_ELIGIBLE');
    // Duplicate already used in approved model blocked
    expect(
      evaluateLearningEligibility({
        ...validCase,
        learningEligibility: { status: 'APPROVED_FOR_LEARNING', usedInModelVersions: ['v11.6-cand-1'] }
      }).status
    ).toBe('NOT_ELIGIBLE');
    // Sparse sample blocked
    expect(
      evaluateLearningEligibility({
        ...validCase,
        evaluationResult: {
          ...validCase.evaluationResult,
          comparability: { monitoringStatus: 'INSUFFICIENT_POST_DATA', totalPostSamples: 9, maxObservationDays: 7 }
        }
      }).status
    ).toBe('INSUFFICIENT_EVIDENCE');
  });

  it('applies conservative zero-prior shrinkage, demotes adverse outcomes, preserves legal speed limits, and classifies What-If & 5-strategy budgets', () => {
    const makeEvaluated = (id, effect, ci) => ({
      interventionId: id,
      interventionTypeId: 'P6_SPD_VILLAGE_GATEWAY',
      interventionName: 'Village Gateway',
      roadContext: 'village_entrance',
      isSimulatedDemo: false,
      evaluationResult: {
        metricKey: 'meanOperatingSpeedKmh',
        selectedMethod: 'METHOD_C_DIFFERENCE_IN_DIFFERENCES',
        primaryEffectEstimate: effect,
        primaryCi95: ci,
        comparability: { totalPostSamples: 35 }
      }
    });

    // Single site with -8.0 km/h effect MUST shrink conservatively toward 0 (magnitude < 8.0)
    const priorsBeneficial = aggregateInterventionEvidence([makeEvaluated('C1', -8.0, [-10.0, -6.0])]);
    const key = 'P6_SPD_VILLAGE_GATEWAY::village_entrance::meanOperatingSpeedKmh';
    expect(priorsBeneficial[key].rawPooledEffect).toBe(-8);
    expect(Math.abs(priorsBeneficial[key].shrunkEffectEstimate)).toBeLessThan(8);
    expect(priorsBeneficial[key].beneficialMagnitude).toBeGreaterThan(0);

    // Adverse site (+6.5 km/h speed worsening) MUST demote recommendation score & rank
    const priorsAdverse = aggregateInterventionEvidence([makeEvaluated('C2', 6.5, [4.0, 9.0])]);
    expect(priorsAdverse[key].isAdverse).toBe(true);

    const seg = {
      segmentCode: 'NH332K-S005',
      roadClassification: 'trunk',
      primaryContext: 'village_entrance',
      contextualFeatures: { buildingCount60m: 8, curvatureDegPer100m: 10 },
      quickSummary: { personalRisk: 65, safetyPriorityScore: 65 }
    };

    const unlearned = rankSegmentInterventionsWithLearning({ segment: seg, learnedPriors: {} });
    expect(unlearned.recommendations[0].explanation).toContain(
      'No independently verified local effectiveness evidence is currently available'
    );
    expect(unlearned.recommendations.every((r) => r.legalSpeedLimitUnchangedGuarantee === true)).toBe(true);

    const withAdverse = rankSegmentInterventionsWithLearning({ segment: seg, learnedPriors: priorsAdverse });
    const demotedGateway = withAdverse.recommendations.find((r) => r.interventionTypeId === 'P6_SPD_VILLAGE_GATEWAY');
    expect(demotedGateway.evidenceAdjustmentPts).toBeLessThan(0);
    expect(demotedGateway.explanation).toContain('DEMOTED');

    // Budget optimisation at ₹0 and ₹5,00,000
    const zeroBudget = optimisePhase6CorridorBudget({ segments: [seg], budgetINR: 0, learnedPriors: priorsBeneficial });
    expect(zeroBudget.strategies.evidenceInformedOptimisation.totalCostINR).toBe(0);

    const fiveLakh = optimisePhase6CorridorBudget({ segments: [seg], budgetINR: 500000, learnedPriors: priorsBeneficial });
    expect(fiveLakh.strategies.evidenceInformedOptimisation.totalCostINR).toBeLessThanOrEqual(500000);
    expect(fiveLakh.strategies.conservativeUncertaintyAwareOptimisation.conservativeLowerBoundIndex).toBeLessThanOrEqual(
      fiveLakh.strategies.conservativeUncertaintyAwareOptimisation.expectedMeasurableIndex
    );

    // What-If classification: HYPOTHETICAL_SCENARIO without priors vs EMPIRICALLY_INFORMED_ESTIMATE with real priors
    const hypoSim = runPhase6WhatIfScenario({ segment: seg, interventionTypeIds: ['P6_SPD_VILLAGE_GATEWAY'], learnedPriors: {} });
    expect(hypoSim.scenarioClassification).toBe('HYPOTHETICAL_SCENARIO');

    const empSim = runPhase6WhatIfScenario({
      segment: seg,
      interventionTypeIds: ['P6_SPD_VILLAGE_GATEWAY'],
      learnedPriors: priorsBeneficial
    });
    expect(empSim.scenarioClassification).toBe('EMPIRICALLY_INFORMED_ESTIMATE');
  });
});
