import { describe, it, expect } from 'vitest';
import {
  computeRegressionMetrics,
  computeWilsonCI,
  computePearsonCorrelation,
  computePairedComparison,
  computeCohensKappa,
  computeSampleSizePlan
} from '../../server/src/services/v11/statisticalEvaluationService.js';
import {
  evaluateObservationQualityControl,
  matchHazardsOneToOne
} from '../../server/src/services/v11/phase5FieldValidationService.js';

describe('SpeedTwin V11 Phase 5 — Statistical Primitives, 14-Check QC & One-to-One Hazard Matching Unit Tests', () => {
  it('computes regression bands (±5/±10 km/h), Pearson r, Spearman rho, omits unstable MAPE, and computes Wilson 95% CI', () => {
    const pairs = [
      { predicted: 42, observed: 40, groupId: 'J1' },
      { predicted: 53, observed: 50, groupId: 'J1' },
      { predicted: 66, observed: 60, groupId: 'J2' },
      { predicted: 31, observed: 30, groupId: 'J2' },
      { predicted: 2, observed: 0, groupId: 'J3' } // Near-zero reference speed!
    ];
    const reg = computeRegressionMetrics(pairs, { seed: 2027 });
    expect(reg.sampleSize).toBe(5);
    expect(reg.within5KmhPct).toBe(80);
    expect(reg.within10KmhPct).toBe(100);
    expect(reg.nearZeroReferenceCount).toBe(1);
    expect(reg.mape).toBeNull();
    expect(reg.mapeOmittedReason).toBe('MAPE_OMITTED_ZERO_NEAR_ZERO_UNSTABLE');
    expect(reg.pearsonR).toBeGreaterThan(0.98);
    expect(reg.spearmanRho).toBe(1);

    const wilson = computeWilsonCI(18, 20);
    expect(wilson.proportion).toBe(0.9);
    expect(wilson.ci[0]).toBeGreaterThan(0.68);
    expect(wilson.ci[1]).toBeLessThan(0.98);

    const emptyWilson = computeWilsonCI(0, 0);
    expect(emptyWilson.proportion).toBeNull();
    expect(emptyWilson.ci).toBeNull();
    expect(computePearsonCorrelation([1, 2], [1, 2])).toBeNull();
  });

  it('computes paired Wilcoxon signed-rank test, Cohen dz, Cohen kappa, and cluster-adjusted sample-size power plan', () => {
    // Model A consistently has lower absolute error than Model B across 10 paired observations
    const errsA = [2.1, 1.8, 3.0, 2.5, 1.2, 2.0, 3.1, 1.5, 2.4, 1.9];
    const errsB = [6.5, 5.2, 7.1, 6.0, 4.8, 5.5, 7.4, 4.9, 6.2, 5.1];
    const paired = computePairedComparison(errsA, errsB, { seed: 2027 });
    expect(paired.sampleSize).toBe(10);
    expect(paired.meanDifference).toBeLessThan(-3);
    expect(paired.winsALowerError).toBe(10);
    expect(paired.winsBLowerError).toBe(0);
    expect(paired.wilcoxonTwoSidedP).toBeLessThan(0.01);
    expect(paired.cohensDz).toBeLessThan(-2);

    const kappa = computeCohensKappa(
      ['SCHOOL', 'CURVE', 'VILLAGE', 'SCHOOL', 'CURVE', 'VILLAGE'],
      ['SCHOOL', 'CURVE', 'VILLAGE', 'SCHOOL', 'CURVE', 'SCHOOL']
    );
    expect(kappa.observedAgreement).toBeCloseTo(0.8333, 3);
    expect(kappa.kappa).toBeGreaterThan(0.7);
    expect(kappa.interpretation).toBe('SUBSTANTIAL');

    const plan = computeSampleSizePlan({ mode: 'MEAN_CI_WIDTH', stdDev: 8.5, targetHalfWidth: 2.5, icc: 0.25, avgClusterSize: 4 });
    expect(plan.designEffect).toBe(1.75);
    expect(plan.clusterAdjustedObservations).toBeGreaterThan(plan.unadjustedIndependentSamples);
    expect(plan.requiredIndependentClusters).toBeGreaterThanOrEqual(15);
  });

  it('runs all 14 non-destructive ground-truth QC checks without silently dropping records', () => {
    const seen = new Set();
    const prev = { latitude: 11.93, longitude: 79.51, timestampMs: 1766400000000, journeyId: 'J1' };

    const badJumpAndAcc = evaluateObservationQualityControl(
      {
        latitude: 11.95, // ~2.2 km jump in 5 s = 1600 km/h!
        longitude: 79.51,
        timestampMs: 1766400005000,
        gpsAccuracyMetres: 72,
        deviceSpeedKmh: 210,
        journeyId: 'J1',
        travelDirection: 'REVERSE',
        measurementValue: 60
      },
      {
        previousSample: prev,
        seenHashes: seen,
        corridorBbox: [79.5, 11.9, 79.58, 11.94],
        expectedDirection: 'FORWARD',
        existingVerifiedValue: 50
      }
    );
    expect(badJumpAndAcc.qcAccepted).toBe(false);
    expect(badJumpAndAcc.qcFlags).toContain('POOR_GPS_ACCURACY_EXCLUDED');
    expect(badJumpAndAcc.qcFlags).toContain('IMPLAUSIBLE_LOCATION_JUMP');
    expect(badJumpAndAcc.qcFlags).toContain('IMPLAUSIBLE_SPEED_OBSERVATION');
    expect(badJumpAndAcc.qcFlags).toContain('WRONG_TRAVEL_DIRECTION');
    expect(badJumpAndAcc.qcFlags).toContain('CONFLICTING_WITH_VERIFIED_OBSERVATION');
    expect(badJumpAndAcc.qcFlags).toContain('SAME_JOURNEY_CLUSTERED_OBSERVATION');

    const valid = evaluateObservationQualityControl(
      {
        latitude: 11.9301,
        longitude: 79.5105,
        timestampMs: 1766400010000,
        gpsAccuracyMetres: 8,
        deviceSpeedKmh: 48,
        dataSource: 'FIELD_GPS'
      },
      { previousSample: prev, seenHashes: seen, corridorBbox: [79.5, 11.9, 79.58, 11.94] }
    );
    expect(valid.qcAccepted).toBe(true);
    expect(valid.exclusionReasons).toHaveLength(0);
  });

  it('enforces one-to-one hazard encounter matching so duplicate alerts cannot inflate true positives', () => {
    const gt = [
      { encounterId: 'GT-1', hazardCategory: 'SCHOOL_PROXIMITY', distanceAlongRouteM: 1000 },
      { encounterId: 'GT-2', hazardCategory: 'SHARP_CURVE_CANDIDATE', distanceAlongRouteM: 2500 }
    ];
    const detected = [
      { hazardId: 'DET-1A', hazardCategory: 'SCHOOL_PROXIMITY', distanceAlongRouteM: 1010, warningLeadDistanceM: 240 },
      { hazardId: 'DET-1B', hazardCategory: 'SCHOOL_PROXIMITY', distanceAlongRouteM: 1025, warningLeadDistanceM: 210 }, // Duplicate near GT-1!
      { hazardId: 'DET-FP', hazardCategory: 'VILLAGE_ENTRANCE', distanceAlongRouteM: 1800 }, // Unmatched FP
      { hazardId: 'DET-OPP', hazardCategory: 'SCHOOL_PROXIMITY', distanceAlongRouteM: 1005, directionCompatibility: 'OPPOSITE_CARRIAGEWAY' } // Excluded
    ];

    const res = matchHazardsOneToOne(detected, gt, { toleranceM: 75, routeLengthKm: 3.0 });
    expect(res.counts.truePositives).toBe(1);
    expect(res.counts.falsePositives).toBe(2); // DET-1B + DET-FP
    expect(res.counts.falseNegatives).toBe(1); // GT-2 missed
    expect(res.duplicateAlertCount).toBe(1);
    expect(res.precision).toBeCloseTo(1 / 3, 3);
    expect(res.recall).toBe(0.5);
    expect(res.locationErrorMetres.mean).toBe(10);
  });
});
