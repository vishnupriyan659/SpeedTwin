import { evaluateSafeSpeedBenchmark } from '../context/benchmarkService.js';
import { calculateSpeedMismatch } from '../speedFusion/speedFusionService.js';
import { evaluateSegmentRisk, classifySelectiveDecision } from '../risk/dualRiskService.js';
import { recommendSegmentInterventions } from '../interventions/interventionService.js';
import { roundTo } from '../../utils/stats.js';

const VERIFICATION_CATALOG = {
  pedestrianSeparation: {
    costUnits: 1.8,
    suggestedMethod: 'Site walkover audit or street-level imagery inspection of kerbed footpath / service-lane barrier',
    getOptions: () => [
      { label: 'No physical pedestrian separation / footpath absent', value: 'CONFIRMED_ABSENT' },
      { label: 'Continuous physical pedestrian separation / protected footpath present', value: 'CONFIRMED_PRESENT' }
    ],
    applyToSegment: (seg, val) => {
      const normalized =
        val === 'YES'
          ? 'CONFIRMED_PRESENT'
          : val === 'NO'
            ? 'CONFIRMED_ABSENT'
            : val;
      seg.infrastructure.pedestrianSeparation = normalized;
      seg.infrastructure.footpathAvailable = normalized === 'CONFIRMED_PRESENT' ? 'YES' : 'NO';
    }
  },
  operatingSpeedKmh: {
    costUnits: 4.2,
    suggestedMethod: 'Off-peak free-flow spot speed radar gun survey (min n=30 vehicles) or calibrated GPS fleet sample',
    getOptions: (seg) => {
      const bench = seg.benchmark?.candidateBenchmarkKmh || 50;
      return [
        { label: `Compliant / calmed operating speed (${bench - 2} km/h)`, value: Math.max(25, bench - 2) },
        { label: `Moderate excess operating speed (${bench + 16} km/h)`, value: bench + 16 },
        { label: `High free-flow operating speed (${bench + 28} km/h)`, value: Math.min(105, bench + 28) }
      ];
    },
    applyToSegment: (seg, val) => {
      const num = Number(val);
      seg.speedEstimate = {
        mode: 'OBSERVED',
        provenanceStatus: 'OBSERVED',
        centralEstimateKmh: num,
        meanSpeedKmh: roundTo(num - 7, 1),
        medianSpeedKmh: roundTo(num - 7.5, 1),
        v85SpeedKmh: num,
        stdSpeedKmh: 7.5,
        uncertaintyIntervalKmh: [roundTo(num - 4, 1), roundTo(num + 4, 1)],
        sampleSize: 35,
        calibrationStatus: 'FIELD_VERIFIED_SPOT_SPEED',
        limitations: ['Spot-speed verification submitted by authorised reviewer.']
      };
    }
  },
  medianAvailable: {
    costUnits: 1.4,
    suggestedMethod: 'Satellite orthophoto or street-level check for continuous physical median / barrier',
    getOptions: () => [
      { label: 'Undivided carriageway (no physical median)', value: 'NO' },
      { label: 'Divided carriageway (physical raised median / barrier present)', value: 'YES' }
    ],
    applyToSegment: (seg, val) => {
      seg.infrastructure.medianAvailable = val;
    }
  },
  postedSpeedKmh: {
    costUnits: 1.2,
    suggestedMethod: 'Roadside regulatory sign inventory or NHAI/State PWD speed limit gazette lookup',
    getOptions: () => [
      { label: 'Posted 30 km/h zone sign confirmed', value: 30 },
      { label: 'Posted 40 km/h zone sign confirmed', value: 40 },
      { label: 'Posted 60 km/h highway sign confirmed', value: 60 },
      { label: 'Posted 80 km/h highway sign confirmed', value: 80 }
    ],
    applyToSegment: (seg, val) => {
      seg.infrastructure.postedSpeedKmh = Number(val);
      seg.infrastructure.speedSignObserved = true;
    }
  },
  crossingFacility: {
    costUnits: 1.5,
    suggestedMethod: 'Field check at school/settlement desire line for zebra marking, table-top calming, or signal',
    getOptions: () => [
      { label: 'No marked or controlled pedestrian crossing present', value: 'NONE_OBSERVED' },
      { label: 'Marked at-grade zebra crossing present', value: 'MARKED' },
      { label: 'Signalised / raised table-top controlled crossing present', value: 'CONTROLLED' }
    ],
    applyToSegment: (seg, val) => {
      seg.infrastructure.crossingFacility = val;
    }
  },
  pavedShoulder: {
    costUnits: 1.6,
    suggestedMethod: 'Cross-section tape check for >=1.5m paved shoulder and edge-drop measurement',
    getOptions: () => [
      { label: 'No paved shoulder / severe earthen edge drop', value: 'NO' },
      { label: 'Adequate >=1.5m paved shoulder present', value: 'YES' }
    ],
    applyToSegment: (seg, val) => {
      seg.infrastructure.pavedShoulder = val;
    }
  }
};

/**
 * Intelligent & Regret-Based Verification Planner (Sections 25 & 26)
 *
 * Uses actual counterfactual recalculations across candidate attribute states to compute:
 *  - Probability of Decision Change
 *  - Estimated Harm at Stake
 *  - Verification Priority = (ProbDecisionChange * HarmAtStake) / VerificationCost
 *  - Regret-Based Plan Sensitivity: whether confirming the attribute changes the top optimal intervention!
 */
export function generateCorridorVerificationTasks({
  corridorId,
  segments = [],
  evidenceBySegment = new Map(),
  countryPack = {}
}) {
  const tasks = [];

  for (const seg of segments) {
    const records = evidenceBySegment.get(String(seg._id)) || [];
    const currentDecision = seg.quickSummary?.decisionClass || 'VERIFY_FIRST';
    const baseScore = seg.quickSummary?.safetyPriorityScore ?? 45;
    const baseHarm = Math.max(12, seg.quickSummary?.collectiveHarm ?? 35);

    const baseInterventions = recommendSegmentInterventions(seg, countryPack);
    const currentTopTreatment = baseInterventions[0]?.treatmentId || null;

    for (const rec of records) {
      if (!rec.requiresVerification && !['MISSING', 'CONFLICTING', 'SYNTHETIC'].includes(rec.status)) {
        continue;
      }
      const spec = VERIFICATION_CATALOG[rec.attribute];
      if (!spec) continue;

      const options = spec.getOptions(seg);
      let decisionChanges = 0;
      let maxScoreSwing = 0;
      let planChanged = false;
      let maxPlanBenefitSwing = 0;

      for (const opt of options) {
        const clone = structuredClone(seg);
        spec.applyToSegment(clone, opt.value);

        const cfBench = evaluateSafeSpeedBenchmark(clone, countryPack);
        clone.benchmark = cfBench;
        const cfMismatch = calculateSpeedMismatch(
          clone.speedEstimate,
          cfBench,
          clone.infrastructure.postedSpeedKmh
        );
        clone.mismatch = cfMismatch;

        const boostedComp = Math.min(1, (seg.quickSummary?.evidenceCompleteness || 0.5) + 0.12);
        const cfRisk = evaluateSegmentRisk({
          segment: clone,
          benchmark: cfBench,
          speedEstimate: clone.speedEstimate,
          mismatch: cfMismatch,
          exposure: clone.exposure,
          evidenceCompleteness: boostedComp,
          confidenceScore: Math.min(1, (seg.quickSummary?.confidenceScore || 0.4) + 0.14),
          countryPack
        });

        const cfDecision = classifySelectiveDecision({
          riskResult: cfRisk,
          uncertaintyResult: {
            interdecileSpread: Math.max(10, (seg.quickSummary?.uncertaintyUpper || 65) - (seg.quickSummary?.uncertaintyLower || 35) - 6),
            probExceedReviewThreshold: (cfRisk.safetyPriorityScore || 0) >= 58 ? 0.72 : 0.25,
            robustnessLabel: 'LIKELY'
          },
          segment: clone,
          countryPack
        });

        if (cfDecision.decisionClass !== currentDecision) {
          decisionChanges += 1;
        }
        const swing = Math.abs((cfRisk.safetyPriorityScore ?? 0) - baseScore);
        if (swing > maxScoreSwing) maxScoreSwing = swing;

        const cfInterventions = recommendSegmentInterventions(clone, countryPack);
        const cfTop = cfInterventions[0]?.treatmentId || null;
        if (cfTop !== currentTopTreatment) {
          planChanged = true;
          const bDiff = Math.abs(
            (cfInterventions[0]?.estimatedRelativeBenefit || 0) -
              (baseInterventions[0]?.estimatedRelativeBenefit || 0)
          );
          if (bDiff > maxPlanBenefitSwing) maxPlanBenefitSwing = bDiff;
        }
      }

      // Probability of decision or material tier change across counterfactual branches
      const rawBranchChangeProb = options.length > 0 ? decisionChanges / options.length : 0;
      const swingInducedProb = Math.min(0.85, maxScoreSwing / 28);
      const probDecisionChange = roundTo(
        Math.max(rawBranchChangeProb, swingInducedProb * 0.75),
        3
      );

      // Only queue tasks that have non-trivial decision influence or high stake
      if (probDecisionChange < 0.12 && baseHarm < 40 && !planChanged) {
        continue;
      }

      const estimatedHarmAtStake = roundTo(baseHarm * (0.6 + maxScoreSwing / 40), 2);
      const verificationPriorityScore = roundTo(
        (Math.max(0.1, probDecisionChange) * estimatedHarmAtStake) / spec.costUnits,
        2
      );
      const regretReductionScore = roundTo(
        planChanged ? (maxPlanBenefitSwing + maxScoreSwing * 0.5) / spec.costUnits : (maxScoreSwing * 0.2) / spec.costUnits,
        2
      );

      tasks.push({
        corridorId,
        segmentId: seg._id,
        segmentCode: seg.segmentCode,
        location: seg.centroid,
        missingAttribute: rec.attribute,
        currentEvidenceStatus: ['MISSING', 'CONFLICTING', 'INFERRED', 'SYNTHETIC'].includes(rec.status)
          ? rec.status
          : 'MISSING',
        currentValue: rec.value,
        reasonForVerification: buildVerificationReason(rec.attribute, seg, maxScoreSwing, planChanged),
        probDecisionChange,
        estimatedHarmAtStake,
        verificationCostUnits: spec.costUnits,
        verificationPriorityScore,
        regretReductionScore,
        canChangeInterventionPlan: planChanged,
        suggestedMethod: spec.suggestedMethod,
        candidateOptions: options,
        status: 'PENDING'
      });
    }
  }

  tasks.sort((a, b) => b.verificationPriorityScore - a.verificationPriorityScore);
  return tasks;
}

export function applyConfirmedAttributeToSegment(segmentDoc, attribute, confirmedValue) {
  const spec = VERIFICATION_CATALOG[attribute];
  if (spec) {
    spec.applyToSegment(segmentDoc, confirmedValue);
    return true;
  }
  return false;
}

function buildVerificationReason(attr, seg, maxSwing, planChanged) {
  const ctx = (seg.contexts || [seg.primaryContext]).join(', ');
  const planText = planChanged ? ' Confirming this value can change the recommended engineering treatment.' : '';
  switch (attr) {
    case 'pedestrianSeparation':
      return `Segment (${ctx}) lacks confirmed footpath/barrier separation data; confirming separation shifts Safe System benchmark and swings priority score by up to ${roundTo(maxSwing, 1)} pts.${planText}`;
    case 'operatingSpeedKmh':
      return `Operating speed is uncalibrated/synthetic on ${ctx}; field spot-speed survey can shift priority score by up to ${roundTo(maxSwing, 1)} pts.${planText}`;
    case 'medianAvailable':
      return `Physical median status is uncertain on ${seg.roadClassification} stretch; directly governs 70 km/h head-on conflict risk.${planText}`;
    case 'postedSpeedKmh':
      return `Official posted speed limit sign is unmapped; required before legal speed-limit review or enforcement assessment.${planText}`;
    default:
      return `Unverified ${attr} introduces ${roundTo(maxSwing, 1)}-pt score sensitivity on ${ctx}.${planText}`;
  }
}
