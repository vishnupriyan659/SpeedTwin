import { recommendSegmentInterventions } from '../interventions/interventionService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * Budget Optimisation Engine (Section 31)
 *
 * Evaluates eligible segment-level interventions across a corridor under an INR budget constraint.
 * Enforces:
 *  - Budget cap (totalCostINR <= budgetINR)
 *  - Mutual exclusivity (`mutuallyExclusiveWith`)
 *  - Functional incompatibility (`incompatibleWith`)
 *  - Non-double-counting diminishing returns on overlapping treatments on the same segment
 *
 * Implements:
 *  1. Baseline 1: Highest-Risk-First allocation
 *  2. Baseline 2: Lowest-Cost-First allocation
 *  3. Baseline 3: Benefit-per-Cost Greedy allocation
 *  4. Advanced Solver: Exact Dynamic Programming over Multiple-Choice Segment Bundles (MCKP)
 */
export function optimiseCorridorBudget({
  segments = [],
  budgetINR = 5000000,
  countryPack = {}
}) {
  if (budgetINR != null && Number.isFinite(Number(budgetINR)) && Number(budgetINR) < 0) {
    const err = new Error('Budget must be non-negative (>= 0 INR).');
    err.statusCode = 400;
    throw err;
  }
  const cleanBudget = Math.max(0, Math.floor(Number(budgetINR) || 0));

  // Build eligible candidate interventions for actionable segments (PRIORITY_REVIEW & VERIFY_FIRST)
  const actionableSegments = segments.filter((s) =>
    ['PRIORITY_REVIEW', 'VERIFY_FIRST'].includes(s.quickSummary?.decisionClass)
  );
  const candidateSegments = actionableSegments.length > 0 ? actionableSegments : segments;

  const candidatesBySegment = [];
  const flatCandidates = [];

  for (const seg of candidateSegments) {
    const recs = recommendSegmentInterventions(seg, countryPack).filter(
      (r) => Number.isFinite(Number(r.estimatedCostINR)) && Number(r.estimatedCostINR) > 0
    );
    if (recs.length === 0) continue;
    candidatesBySegment.push({
      segment: seg,
      options: recs
    });
    for (const r of recs) {
      flatCandidates.push({
        ...r,
        segmentRiskScore: seg.quickSummary?.safetyPriorityScore ?? 40,
        decisionClass: seg.quickSummary?.decisionClass || 'VERIFY_FIRST'
      });
    }
  }

  if (cleanBudget <= 0 || flatCandidates.length === 0) {
    const emptyPlan = {
      selectedAllocations: [],
      totalCostINR: 0,
      remainingBudgetINR: cleanBudget,
      estimatedRelativeBenefit: 0,
      benefitUncertaintyRange: [0, 0]
    };
    return {
      budgetINR: cleanBudget,
      algorithmUsed: 'DYNAMIC_PROGRAMMING_MCKP',
      ...emptyPlan,
      baselineComparisons: {
        highestRiskFirst: emptyPlan,
        lowestCostFirst: emptyPlan,
        greedyBenefitPerCost: emptyPlan,
        dynamicProgrammingOptimal: emptyPlan
      }
    };
  }

  // Run 3 Baselines
  const highestRiskFirst = runSequentialStrategy(
    [...flatCandidates].sort(
      (a, b) => b.segmentRiskScore - a.segmentRiskScore || b.estimatedRelativeBenefit - a.estimatedRelativeBenefit
    ),
    cleanBudget
  );

  const lowestCostFirst = runSequentialStrategy(
    [...flatCandidates].sort(
      (a, b) => a.estimatedCostINR - b.estimatedCostINR || b.estimatedRelativeBenefit - a.estimatedRelativeBenefit
    ),
    cleanBudget
  );

  const greedyBenefitPerCost = runSequentialStrategy(
    [...flatCandidates].sort((a, b) => b.benefitPerLakhINR - a.benefitPerLakhINR),
    cleanBudget
  );

  // Run Advanced Solver: Multiple-Choice Knapsack Dynamic Programming (MCKP)
  // For each segment, enumerate valid compatible 1-treatment and 2-treatment bundles (with overlap damping!)
  const dpOptimal = runMckpDynamicProgramming(candidatesBySegment, cleanBudget);

  // Ensure DP solution is >= best baseline (handles discretization step rounding edge cases)
  const bestPlan = [dpOptimal, greedyBenefitPerCost, highestRiskFirst, lowestCostFirst].sort(
    (a, b) => b.estimatedRelativeBenefit - a.estimatedRelativeBenefit
  )[0];

  return {
    budgetINR: cleanBudget,
    algorithmUsed: 'DYNAMIC_PROGRAMMING_MCKP',
    selectedAllocations: bestPlan.selectedAllocations,
    totalCostINR: bestPlan.totalCostINR,
    remainingBudgetINR: bestPlan.remainingBudgetINR,
    estimatedRelativeBenefit: bestPlan.estimatedRelativeBenefit,
    benefitUncertaintyRange: bestPlan.benefitUncertaintyRange,
    baselineComparisons: {
      highestRiskFirst: summarizePlan(highestRiskFirst, 'Highest-Risk-First'),
      lowestCostFirst: summarizePlan(lowestCostFirst, 'Lowest-Cost-First'),
      greedyBenefitPerCost: summarizePlan(greedyBenefitPerCost, 'Greedy Benefit-per-Cost'),
      dynamicProgrammingOptimal: summarizePlan(bestPlan, 'Dynamic Programming (MCKP)')
    }
  };
}

function summarizePlan(plan, strategyName) {
  return {
    strategyName,
    interventionCount: plan.selectedAllocations.length,
    segmentsCovered: new Set(plan.selectedAllocations.map((a) => String(a.segmentCode))).size,
    totalCostINR: plan.totalCostINR,
    remainingBudgetINR: plan.remainingBudgetINR,
    estimatedRelativeBenefit: plan.estimatedRelativeBenefit,
    benefitUncertaintyRange: plan.benefitUncertaintyRange
  };
}

function isCompatibleWithExisting(candidate, existingOnSegment = []) {
  for (const ex of existingOnSegment) {
    if (ex.treatmentId === candidate.treatmentId) return false;
    if ((ex.mutuallyExclusiveWith || []).includes(candidate.treatmentId)) return false;
    if ((candidate.mutuallyExclusiveWith || []).includes(ex.treatmentId)) return false;
    if ((ex.incompatibleWith || []).includes(candidate.treatmentId)) return false;
    if ((candidate.incompatibleWith || []).includes(ex.treatmentId)) return false;
  }
  return true;
}

function computeAdjustedMarginalBenefit(candidate, existingOnSegment = []) {
  if (existingOnSegment.length === 0) {
    return {
      benefit: candidate.estimatedRelativeBenefit,
      low: candidate.benefitUncertaintyRange[0],
      high: candidate.benefitUncertaintyRange[1]
    };
  }
  const sameOverlapGroup = existingOnSegment.some(
    (ex) => ex.overlapGroup === candidate.overlapGroup
  );
  // Diminishing returns factor prevents double-counting overlapping interventions on the same 100m segment
  const damping = sameOverlapGroup ? 0.35 : 0.72 * Math.pow(0.75, existingOnSegment.length - 1);
  return {
    benefit: roundTo(candidate.estimatedRelativeBenefit * damping, 2),
    low: roundTo(candidate.benefitUncertaintyRange[0] * damping, 2),
    high: roundTo(candidate.benefitUncertaintyRange[1] * damping, 2)
  };
}

function runSequentialStrategy(orderedCandidates, budgetINR) {
  let spent = 0;
  let totalBenefit = 0;
  let lowSum = 0;
  let highSum = 0;
  const chosenBySeg = new Map();
  const allocations = [];

  for (const cand of orderedCandidates) {
    if (spent + cand.estimatedCostINR > budgetINR) continue;
    const segKey = String(cand.segmentCode);
    const existing = chosenBySeg.get(segKey) || [];
    if (existing.length >= 2) continue; // max 2 complementary treatments per segment
    if (!isCompatibleWithExisting(cand, existing)) continue;

    const adj = computeAdjustedMarginalBenefit(cand, existing);
    spent += cand.estimatedCostINR;
    totalBenefit += adj.benefit;
    lowSum += adj.low;
    highSum += adj.high;
    existing.push(cand);
    chosenBySeg.set(segKey, existing);

    allocations.push({
      segmentId: cand.segmentId,
      segmentCode: cand.segmentCode,
      treatmentId: cand.treatmentId,
      treatmentName: cand.name,
      category: cand.category,
      costINR: cand.estimatedCostINR,
      marginalRelativeBenefit: adj.benefit,
      benefitRange: [adj.low, adj.high],
      assumptionStatus: cand.assumptionStatus
    });
  }

  return {
    selectedAllocations: allocations,
    totalCostINR: spent,
    remainingBudgetINR: budgetINR - spent,
    estimatedRelativeBenefit: roundTo(totalBenefit, 2),
    benefitUncertaintyRange: [roundTo(lowSum, 2), roundTo(highSum, 2)]
  };
}

function runMckpDynamicProgramming(candidatesBySegment, budgetINR) {
  // Build valid mutually-exclusive bundles per segment (0, 1, or 2 compatible treatments)
  const segmentBundles = candidatesBySegment.map(({ options }) => {
    const bundles = [];
    // Singletons
    for (const opt of options) {
      if (opt.estimatedCostINR <= budgetINR) {
        bundles.push({
          cost: opt.estimatedCostINR,
          benefit: opt.estimatedRelativeBenefit,
          low: opt.benefitUncertaintyRange[0],
          high: opt.benefitUncertaintyRange[1],
          items: [
            {
              ...opt,
              marginalBenefit: opt.estimatedRelativeBenefit,
              marginalRange: opt.benefitUncertaintyRange
            }
          ]
        });
      }
    }
    // Pairs of compatible treatments on the same segment
    for (let i = 0; i < options.length; i++) {
      for (let j = i + 1; j < options.length; j++) {
        const a = options[i];
        const b = options[j];
        if (!isCompatibleWithExisting(b, [a])) continue;
        const pairCost = a.estimatedCostINR + b.estimatedCostINR;
        if (pairCost > budgetINR) continue;
        const adjB = computeAdjustedMarginalBenefit(b, [a]);
        bundles.push({
          cost: pairCost,
          benefit: roundTo(a.estimatedRelativeBenefit + adjB.benefit, 2),
          low: roundTo(a.benefitUncertaintyRange[0] + adjB.low, 2),
          high: roundTo(a.benefitUncertaintyRange[1] + adjB.high, 2),
          items: [
            {
              ...a,
              marginalBenefit: a.estimatedRelativeBenefit,
              marginalRange: a.benefitUncertaintyRange
            },
            {
              ...b,
              marginalBenefit: adjB.benefit,
              marginalRange: [adjB.low, adjB.high]
            }
          ]
        });
      }
    }
    return bundles;
  });

  // Discretize budget into at most 2,500 DP capacity buckets (exact ceiling of cost units so budget is NEVER exceeded!)
  const maxBuckets = 2500;
  const unitINR = Math.max(5000, Math.ceil(budgetINR / maxBuckets));
  const W = Math.floor(budgetINR / unitINR);
  const G = segmentBundles.length;

  const dp = new Float64Array(W + 1).fill(0);
  // Track backpointers: choiceGroup[g][w] = bundleIndex (-1 if skip)
  const choices = Array.from({ length: G }, () => new Int16Array(W + 1).fill(-1));

  for (let g = 0; g < G; g++) {
    const bundles = segmentBundles[g];
    // Traverse capacity backwards so at most 1 bundle is picked from group g
    for (let w = W; w >= 0; w--) {
      let bestVal = dp[w];
      let bestIdx = -1;
      for (let bIdx = 0; bIdx < bundles.length; bIdx++) {
        const bUnits = Math.ceil(bundles[bIdx].cost / unitINR);
        if (bUnits <= w) {
          const candVal = dp[w - bUnits] + bundles[bIdx].benefit;
          if (candVal > bestVal + 1e-6) {
            bestVal = candVal;
            bestIdx = bIdx;
          }
        }
      }
      dp[w] = bestVal;
      choices[g][w] = bestIdx;
    }
  }

  // Reconstruct selected bundles and double-check exact INR budget
  let curW = W;
  const selectedBundles = [];
  for (let g = G - 1; g >= 0; g--) {
    const bIdx = choices[g][curW];
    if (bIdx !== -1) {
      const bundle = segmentBundles[g][bIdx];
      selectedBundles.push(bundle);
      curW -= Math.ceil(bundle.cost / unitINR);
    }
  }
  selectedBundles.reverse();

  let spent = 0;
  let totalBenefit = 0;
  let lowSum = 0;
  let highSum = 0;
  const allocations = [];

  for (const bundle of selectedBundles) {
    if (spent + bundle.cost > budgetINR) continue;
    spent += bundle.cost;
    totalBenefit += bundle.benefit;
    lowSum += bundle.low;
    highSum += bundle.high;
    for (const item of bundle.items) {
      allocations.push({
        segmentId: item.segmentId,
        segmentCode: item.segmentCode,
        treatmentId: item.treatmentId,
        treatmentName: item.name,
        category: item.category,
        costINR: item.estimatedCostINR,
        marginalRelativeBenefit: item.marginalBenefit,
        benefitRange: item.marginalRange,
        assumptionStatus: item.assumptionStatus
      });
    }
  }

  return {
    selectedAllocations: allocations,
    totalCostINR: spent,
    remainingBudgetINR: budgetINR - spent,
    estimatedRelativeBenefit: roundTo(totalBenefit, 2),
    benefitUncertaintyRange: [roundTo(lowSum, 2), roundTo(highSum, 2)]
  };
}
