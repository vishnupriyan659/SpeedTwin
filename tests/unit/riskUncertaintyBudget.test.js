import { describe, it, expect } from 'vitest';
import { runCorridorSpeedFusion } from '../../server/src/services/speedFusion/speedFusionService.js';
import { evaluateSegmentRisk } from '../../server/src/services/risk/dualRiskService.js';
import { runCorridorMonteCarlo } from '../../server/src/services/uncertainty/monteCarloService.js';
import { optimiseCorridorBudget } from '../../server/src/services/optimisation/budgetOptimiserService.js';
import { loadCountryPack } from '../../server/src/config/countryPack.js';

describe('Speed Fusion, Seeded Monte Carlo & Budget Optimisation', () => {
  const pack = loadCountryPack('india');

  it('withholds operating speed when no real or synthetic observations exist', () => {
    const segs = [
      {
        _id: 'seg1',
        roadClassification: 'primary',
        primaryContext: 'school_zone',
        contexts: ['school_zone'],
        contextualFeatures: { nearestSchoolDistM: 60, buildingCount60m: 6, junctionCount75m: 1 },
        infrastructure: { pedestrianSeparation: 'UNKNOWN', medianAvailable: 'NO' }
      }
    ];
    const res = runCorridorSpeedFusion(segs, [], pack);
    expect(res[0].provenanceStatus).toBe('MISSING');
    expect(res[0].centralEstimateKmh).toBeNull();
  });

  it('produces deterministic Monte Carlo quantiles and 3-layer uncertainty for a fixed seed', () => {
    const seg = {
      _id: 'seg1',
      segmentCode: 'TEST-S001',
      roadClassification: 'primary',
      primaryContext: 'school_zone',
      contexts: ['school_zone', 'junction'],
      contextualFeatures: {
        nearestSchoolDistM: 55,
        buildingCount60m: 8,
        frontageContinuityRatio: 0.65,
        junctionCount75m: 1,
        curvatureDegPer100m: 6
      },
      infrastructure: {
        pedestrianSeparation: 'UNKNOWN',
        medianAvailable: 'NO',
        pavedShoulder: 'UNKNOWN',
        crossingFacility: 'NONE_OBSERVED',
        postedSpeedKmh: null
      },
      benchmark: {
        candidateBenchmarkKmh: 30,
        alternativeScenarios: { ifPedestrianUnseparatedKmh: 30, ifPedestrianSeparatedKmh: 40 }
      },
      speedEstimate: { centralEstimateKmh: 62, provenanceStatus: 'OBSERVED', mode: 'OBSERVED' },
      mismatch: { operatingSpeedGapKmh: 32, postedLimitGapKmh: null },
      exposure: { relativeExposureIndex: 72, isProxyEstimated: true }
    };

    const baseRisk = evaluateSegmentRisk({
      segment: seg,
      benchmark: seg.benchmark,
      speedEstimate: seg.speedEstimate,
      mismatch: seg.mismatch,
      exposure: seg.exposure,
      evidenceCompleteness: 0.55,
      confidenceScore: 0.5,
      countryPack: pack
    });

    const [mc1] = runCorridorMonteCarlo({
      segments: [seg],
      baseRisks: [baseRisk],
      countryPack: pack,
      iterations: 300,
      randomSeed: 42
    });
    const [mc2] = runCorridorMonteCarlo({
      segments: [seg],
      baseRisks: [baseRisk],
      countryPack: pack,
      iterations: 300,
      randomSeed: 42
    });

    expect(mc1.medianScore).toBe(mc2.medianScore);
    expect(mc1.p10Score).toBe(mc2.p10Score);
    expect(mc1.p90Score).toBe(mc2.p90Score);
    expect(mc1.p05Score).toBeLessThanOrEqual(mc1.p10Score);
    expect(mc1.p10Score).toBeLessThanOrEqual(mc1.medianScore);
    expect(mc1.medianScore).toBeLessThanOrEqual(mc1.p90Score);
    expect(mc1.p90Score).toBeLessThanOrEqual(mc1.p95Score);
    expect(mc1.threeLayerUncertainty.dominantSource).toBeTruthy();
  });

  it('optimises corridor budget via MCKP without exceeding budget or choosing mutually exclusive treatments', () => {
    const segs = [
      {
        _id: 's1',
        segmentCode: 'C-S001',
        roadClassification: 'primary',
        primaryContext: 'school_zone',
        contexts: ['school_zone', 'village_core'],
        contextualFeatures: { nearestSchoolDistM: 50, buildingCount60m: 9, junctionCount75m: 1 },
        infrastructure: { pedestrianSeparation: 'CONFIRMED_ABSENT', footpathAvailable: 'NO', crossingFacility: 'NONE_OBSERVED', medianAvailable: 'NO', pavedShoulder: 'NO' },
        exposure: { relativeExposureIndex: 78 },
        quickSummary: { vruRisk: 72, openHighwayRisk: 54, safetyPriorityScore: 68, evidenceCompleteness: 0.65, decisionClass: 'PRIORITY_REVIEW' }
      },
      {
        _id: 's2',
        segmentCode: 'C-S002',
        roadClassification: 'primary',
        primaryContext: 'village_core',
        contexts: ['village_core', 'junction'],
        contextualFeatures: { buildingCount60m: 7, junctionCount75m: 1 },
        infrastructure: { pedestrianSeparation: 'UNKNOWN', footpathAvailable: 'UNKNOWN', crossingFacility: 'NONE_OBSERVED', medianAvailable: 'NO', pavedShoulder: 'NO' },
        exposure: { relativeExposureIndex: 62 },
        quickSummary: { vruRisk: 58, openHighwayRisk: 49, safetyPriorityScore: 55, evidenceCompleteness: 0.52, decisionClass: 'VERIFY_FIRST' }
      }
    ];

    const budget = 1800000;
    const plan = optimiseCorridorBudget({ segments: segs, budgetINR: budget, countryPack: pack });
    expect(plan.totalCostINR).toBeLessThanOrEqual(budget);
    expect(plan.selectedAllocations.length).toBeGreaterThan(0);
    expect(plan.estimatedRelativeBenefit).toBeGreaterThanOrEqual(
      plan.baselineComparisons.lowestCostFirst.estimatedRelativeBenefit
    );

    // Ensure TRT_FOOTPATH and TRT_PHYSICAL_PED_SEPARATION are never both picked on the same segment
    const bySeg = new Map();
    for (const a of plan.selectedAllocations) {
      const arr = bySeg.get(a.segmentCode) || [];
      arr.push(a.treatmentId);
      bySeg.set(a.segmentCode, arr);
    }
    for (const [, ids] of bySeg.entries()) {
      expect(ids.includes('TRT_FOOTPATH') && ids.includes('TRT_PHYSICAL_PED_SEPARATION')).toBe(false);
    }
  });
});
