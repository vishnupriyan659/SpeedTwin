import { describe, it, expect } from 'vitest';
import {
  computeStatisticalSummary,
  computeRegressionMetrics,
  computeClassificationMetrics,
  computeProbabilityMetrics,
  computeCharacterErrorRate,
  computeBoxIoU,
  computeDetectionAveragePrecision,
  computeDifferenceInDifferences,
  computeSpearmanRankCorrelation
} from '../../server/src/services/v11/statisticalEvaluationService.js';
import {
  filterEmpiricalObservations,
  determineEvaluationStatus,
  buildLeakageFreeHoldoutSplit
} from '../../server/src/services/v11/validationMethodologyService.js';
import {
  normalizeMeasurementUnit,
  validateObservationInput,
  getV11DomainCsvTemplate,
  parseCsvText
} from '../../server/src/services/v11/scientificEvidenceService.js';
import { verifyBudgetOptimiserExactExhaustive } from '../../server/src/services/v11/baselineAndUncertaintyService.js';

describe('SpeedTwin V11 Phase 1 — Statistical Engine & Validation Methodology Unit Suite', () => {
  it('computes exact regression metrics and handles zero variance / empty datasets without fabricating zeros', () => {
    const pairs = [
      { predicted: 10, observed: 12, groupId: 'J1' },
      { predicted: 20, observed: 18, groupId: 'J2' },
      { predicted: 30, observed: 33, groupId: 'J3' },
      { predicted: 40, observed: 37, groupId: 'J4' }
    ];
    // Signed errors: -2, +2, -3, +3 => abs: 2,2,3,3 => MAE=2.5, MSE=(4+4+9+9)/4=6.5, RMSE=2.55, Bias=0
    const res = computeRegressionMetrics(pairs, { seed: 42 });
    expect(res.sampleSize).toBe(4);
    expect(res.mae).toBe(2.5);
    expect(res.mse).toBe(6.5);
    expect(res.rmse).toBeCloseTo(Math.sqrt(6.5), 2);
    expect(res.medianAbsoluteError).toBe(2.5);
    expect(res.meanSignedErrorBias).toBe(0);
    expect(res.rSquared).toBeGreaterThan(0.9);
    expect(Array.isArray(res.maeCi95)).toBe(true);
    expect(Array.isArray(res.bootstrapMaeCi95)).toBe(true);

    // Deterministic reproducibility with identical seed
    const res2 = computeRegressionMetrics(pairs, { seed: 42 });
    expect(res2.bootstrapMaeCi95).toEqual(res.bootstrapMaeCi95);

    // Empty dataset -> null metrics, never 0
    const empty = computeRegressionMetrics([]);
    expect(empty.mae).toBeNull();
    expect(empty.rmse).toBeNull();
    expect(empty.rSquared).toBeNull();
    expect(empty.reasons.all).toBe('EMPTY_OR_NO_VALID_PAIRS');

    // Constant observed values -> zero variance -> rSquared MUST be null with explicit reason
    const zeroVar = computeRegressionMetrics([
      { predicted: 48, observed: 50 },
      { predicted: 52, observed: 50 },
      { predicted: 51, observed: 50 }
    ]);
    expect(zeroVar.mae).toBeCloseTo(1.667, 2);
    expect(zeroVar.rSquared).toBeNull();
    expect(zeroVar.reasons.rSquared).toBe('ZERO_OBSERVED_VARIANCE_UNDEFINED_R2');
  });

  it('computes exact binary and multiclass classification metrics and guards division by zero', () => {
    // TP=4, TN=3, FP=1, FN=2
    const pairs = [
      { predicted: 'pos', actual: 'pos' },
      { predicted: 'pos', actual: 'pos' },
      { predicted: 'pos', actual: 'pos' },
      { predicted: 'pos', actual: 'pos' },
      { predicted: 'neg', actual: 'neg' },
      { predicted: 'neg', actual: 'neg' },
      { predicted: 'neg', actual: 'neg' },
      { predicted: 'pos', actual: 'neg' }, // FP
      { predicted: 'neg', actual: 'pos' }, // FN
      { predicted: 'neg', actual: 'pos' } // FN
    ];
    const m = computeClassificationMetrics(pairs, { positiveLabel: 'pos' });
    expect(m.tp).toBe(4);
    expect(m.tn).toBe(3);
    expect(m.fp).toBe(1);
    expect(m.fn).toBe(2);
    expect(m.precision).toBeCloseTo(4 / 5, 4);
    expect(m.recall).toBeCloseTo(4 / 6, 4);
    expect(m.specificity).toBeCloseTo(3 / 4, 4);
    expect(m.f1Score).toBeCloseTo((2 * 0.8 * (4 / 6)) / (0.8 + 4 / 6), 3);
    expect(m.balancedAccuracy).toBeCloseTo((4 / 6 + 3 / 4) / 2, 4);
    expect(m.falsePositiveRate).toBeCloseTo(0.25, 4);
    expect(m.falseNegativeRate).toBeCloseTo(2 / 6, 4);

    // Zero predicted positives -> precision MUST be null, not 0
    const allNegPred = computeClassificationMetrics(
      [
        { predicted: 'neg', actual: 'pos' },
        { predicted: 'neg', actual: 'neg' }
      ],
      { positiveLabel: 'pos' }
    );
    expect(allNegPred.precision).toBeNull();
    expect(allNegPred.reasons.precision).toBe('UNDEFINED_ZERO_PREDICTED_POSITIVES');
  });

  it('computes probability calibration (Brier & ECE), OCR CER, 2D IoU, Detection AP, and Difference-in-Differences', () => {
    const prob = computeProbabilityMetrics([
      { probability: 0.8, outcome: 1 },
      { probability: 0.2, outcome: 0 }
    ]);
    // ((0.8-1)^2 + (0.2-0)^2)/2 = (0.04 + 0.04)/2 = 0.04
    expect(prob.brierScore).toBe(0.04);
    expect(prob.reliabilityDiagram.length).toBe(10);

    // OCR CER
    expect(computeCharacterErrorRate('50', '60').cer).toBe(0.5);
    expect(computeCharacterErrorRate('STOP', 'STOP').cer).toBe(0);
    expect(computeCharacterErrorRate('', '50').cer).toBeNull();

    // Box IoU: 10x10 overlapping 5x10 => inter=50, union=150 => 1/3
    const iou = computeBoxIoU(
      { x: 0, y: 0, width: 10, height: 10 },
      { x: 5, y: 0, width: 10, height: 10 }
    );
    expect(iou).toBeCloseTo(1 / 3, 3);

    // Detection AP@0.5
    const apPerfect = computeDetectionAveragePrecision(
      [{ imageId: '1', label: 'SPEED_LIMIT', score: 0.9, bbox: { x: 10, y: 10, width: 40, height: 40 } }],
      [{ imageId: '1', label: 'SPEED_LIMIT', bbox: { x: 12, y: 10, width: 40, height: 40 } }],
      { iouThreshold: 0.5 }
    );
    expect(apPerfect.averagePrecision).toBe(1);

    const apNoGt = computeDetectionAveragePrecision(
      [{ imageId: '1', label: 'SPEED_LIMIT', score: 0.9, bbox: { x: 10, y: 10, width: 40, height: 40 } }],
      []
    );
    expect(apNoGt.averagePrecision).toBeNull();
    expect(apNoGt.reason).toBe('NO_GROUND_TRUTH_BOUNDING_BOXES');

    // Difference-in-Differences: treated drops -10, control drops -2 => net DiD = -8
    const did = computeDifferenceInDifferences({
      treatedBefore: [70, 72, 68, 70],
      treatedAfter: [60, 62, 58, 60],
      controlBefore: [65, 67, 63, 65],
      controlAfter: [63, 65, 61, 63]
    });
    expect(did.status).toBe('DIFFERENCE_IN_DIFFERENCES_COMPUTED');
    expect(did.didEstimate).toBe(-8);
    expect(Array.isArray(did.didCi95)).toBe(true);

    // Spearman rank correlation
    expect(computeSpearmanRankCorrelation([1, 2, 3, 4], [10, 20, 30, 40])).toBe(1);
    expect(computeSpearmanRankCorrelation([1, 2, 3, 4], [40, 30, 20, 10])).toBe(-1);

    // Descriptive summary with missing values
    const desc = computeStatisticalSummary([10, 20, null, 30, undefined, 40]);
    expect(desc.sampleSize).toBe(4);
    expect(desc.missingCount).toBe(2);
    expect(desc.mean).toBe(25);
  });

  it('enforces leakage-free grouped/spatial/temporal splits and strictly excludes simulated/demo data', () => {
    const filtered = filterEmpiricalObservations([
      { observationId: 'O1', evidenceCategory: 'VERIFIED_FIELD_OBSERVATION', verificationStatus: 'VERIFIED' },
      { observationId: 'O2', evidenceCategory: 'AUTHORITATIVE_DATA', verificationStatus: 'VERIFIED' },
      { observationId: 'O3', evidenceCategory: 'SIMULATED_DATA', verificationStatus: 'VERIFIED' },
      { observationId: 'O4', evidenceCategory: 'DEMONSTRATION_FIXTURE', verificationStatus: 'VERIFIED' },
      { observationId: 'O5', evidenceCategory: 'MODEL_PREDICTION', verificationStatus: 'VERIFIED' },
      { observationId: 'O6', evidenceCategory: 'VERIFIED_FIELD_OBSERVATION', verificationStatus: 'VERIFIED', isSyntheticExample: true },
      { observationId: 'O7', evidenceCategory: 'VERIFIED_FIELD_OBSERVATION', verificationStatus: 'VERIFIED', usedAsModelInput: true },
      { observationId: 'O8', evidenceCategory: 'UNVERIFIED_FIELD_OBSERVATION', verificationStatus: 'PENDING_REVIEW' }
    ]);
    expect(filtered.eligibleCount).toBe(2);
    expect(filtered.excludedCount).toBe(6);

    const rows = Array.from({ length: 20 }, (_, i) => ({
      observationId: `OBS-${i}`,
      journeyId: `JRN-${Math.floor(i / 4)}`, // 5 journeys x 4 pings
      stableSegmentCode: `SEG-${i % 5}`,
      observedAt: new Date(Date.UTC(2026, 11, 1 + Math.floor(i / 4))).toISOString()
    }));

    const jSplit = buildLeakageFreeHoldoutSplit(rows, { strategy: 'GROUPED_JOURNEY_HOLDOUT', seed: 99 });
    expect(jSplit.feasible).toBe(true);
    expect(jSplit.leakageAudit.journeyOverlapCount).toBe(0);
    expect(jSplit.leakageAudit.leakageFree).toBe(true);

    const sSplit = buildLeakageFreeHoldoutSplit(rows, { strategy: 'SPATIAL_SEGMENT_HOLDOUT', seed: 99 });
    expect(sSplit.feasible).toBe(true);
    expect(sSplit.leakageAudit.segmentOverlapCount).toBe(0);
    expect(sSplit.leakageAudit.leakageFree).toBe(true);

    const tSplit = buildLeakageFreeHoldoutSplit(rows, { strategy: 'TEMPORAL_HOLDOUT', seed: 99 });
    expect(tSplit.feasible).toBe(true);
    expect(tSplit.leakageAudit.journeyOverlapCount).toBe(0);
    expect(tSplit.leakageAudit.leakageFree).toBe(true);

    // Domain status transitions
    expect(determineEvaluationStatus({ domain: 'SPEED_INTELLIGENCE', eligibleCount: 0 }).status).toBe('NOT_EVALUATED');
    expect(
      determineEvaluationStatus({ domain: 'SPEED_INTELLIGENCE', eligibleCount: 8, independentGroupCount: 2 }).status
    ).toBe('INSUFFICIENT_EVIDENCE');
    expect(
      determineEvaluationStatus({ domain: 'SPEED_INTELLIGENCE', eligibleCount: 20, independentGroupCount: 6 }).status
    ).toBe('PRELIMINARY_EVALUATION');
    expect(
      determineEvaluationStatus({
        domain: 'SPEED_INTELLIGENCE',
        eligibleCount: 65,
        independentGroupCount: 16,
        coveredSegmentsCount: 12
      }).status
    ).toBe('EVALUATED');
  });

  it('normalizes measurement units, rejects invalid observations, quarantines CSV template example rows, and verifies synthetic budget solver', () => {
    expect(normalizeMeasurementUnit(10, 'm/s', 'OPERATING_SPEED')).toMatchObject({ valid: true, value: 36, unit: 'km/h' });
    expect(normalizeMeasurementUnit(50, 'mph', 'OPERATING_SPEED').value).toBeCloseTo(80.4672, 3);
    expect(normalizeMeasurementUnit(100, 'ft', 'ROAD_GEOMETRY_SURVEY').value).toBeCloseTo(30.48, 2);
    expect(normalizeMeasurementUnit(50, 'lux', 'OPERATING_SPEED').valid).toBe(false);

    const badCoord = validateObservationInput({
      latitude: 120,
      longitude: 80,
      observedAt: '2026-12-20T10:00:00Z',
      domain: 'SPEED_INTELLIGENCE',
      observationType: 'OPERATING_SPEED'
    });
    expect(badCoord.valid).toBe(false);
    expect(badCoord.errors).toContain('INVALID_COORDINATES');

    // All 7 domain CSV templates contain a synthetic example row explicitly flagged isSyntheticExample=true
    for (const key of ['speed', 'roadaudit', 'speedguard', 'signaudit', 'nightsight', 'budget', 'interventions']) {
      const tpl = getV11DomainCsvTemplate(key);
      const parsed = parseCsvText(tpl.csv);
      expect(parsed.length).toBe(1);
      expect(parsed[0].isSyntheticExample).toBe('true');
      expect(parsed[0].evidenceCategory).toBe('DEMONSTRATION_FIXTURE');
    }

    // Synthetic budget solver exact verification
    const budgetCheck = verifyBudgetOptimiserExactExhaustive();
    expect(budgetCheck.dpMatchesOrBeatsAllBaselines).toBe(true);
    expect(budgetCheck.constraintViolations).toBe(0);
  });
});
