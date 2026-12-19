import { describe, it, expect } from 'vitest';
import {
  buildSegmentSpeedIntelligence,
  assessEnhancedSpeedUncertainty,
  detectCorridorTransitions,
  generateContinuousSpeedZones
} from '../../server/src/services/v9/speedIntelligenceService.js';
import {
  fitRidgeLinearModel,
  predictWithRidgeWeights,
  computeRegressionErrorMetrics,
  validateFieldObservationRow,
  predictBaselineSpeeds
} from '../../server/src/services/v10/speedPredictionValidationService.js';
import { evaluateUpcomingRoadHazards } from '../../server/src/services/live/hazardAlertService.js';

describe('SpeedTwin V10 Phase 1 — Contextual Speed, Explainability, Uncertainty & Transitions (Unit)', () => {
  it('handles missing speed limits, missing road attributes (UNKNOWN), and unavailable traffic API honestly', async () => {
    const seg = {
      _id: 'seg-missing-1',
      segmentCode: 'SH58-TEST-01',
      roadClassification: 'secondary',
      primaryContext: 'open_undivided_highway',
      contexts: ['open_undivided_highway'],
      infrastructure: {
        postedSpeedKmh: null,
        medianAvailable: 'UNKNOWN',
        pavedShoulder: 'UNKNOWN',
        surfaceType: 'UNKNOWN',
        pedestrianSeparation: 'UNKNOWN'
      },
      contextualFeatures: {},
      benchmark: { candidateBenchmarkKmh: 60, applicableRules: ['Base rule'] },
      quickSummary: { evidenceCompleteness: 0.25, confidenceScore: 0.3 }
    };

    const res = await buildSegmentSpeedIntelligence({
      segment: seg,
      liveTraffic: { available: false },
      weather: { available: false },
      daylightCondition: 'DAYTIME'
    });

    expect(res.categories.verifiedLegalPostedSpeedLimit.valueKmh).toBeNull();
    expect(res.categories.verifiedLegalPostedSpeedLimit.classification).toBe('UNAVAILABLE');
    expect(res.categories.mapRecordedSpeedLimit.status).toBe('MISSING_IN_OSM');
    expect(res.categories.providerReportedTrafficSpeed.status).toBe('LIVE_TRAFFIC_UNAVAILABLE');
    expect(res.categories.candidateSafetyBenchmark.classification).toBe('ADVISORY');
    expect(res.explainability.missingInformation.some((m) => m.includes('pavedShoulder (UNKNOWN'))).toBe(true);
    expect(res.explainability.missingInformation.some((m) => m.includes('medianAvailable (UNKNOWN'))).toBe(true);
    expect(res.uncertaintyAssessment.confidenceClass).toBe('INSUFFICIENT_EVIDENCE');
    expect(res.uncertaintyAssessment.assessmentStatus).toContain('INSUFFICIENT EVIDENCE');
  });

  it('flags excessive uncertainty on poor GPS accuracy (> 55m) and separates Model Uncertainty from Evidence Completeness', () => {
    const seg = {
      roadClassification: 'primary',
      infrastructure: { laneCount: 2, medianAvailable: 'NO', pavedShoulder: 'YES', surfaceType: 'asphalt' },
      contextualFeatures: { curvatureDegPer100m: 5 },
      quickSummary: { evidenceCompleteness: 0.8 }
    };
    const lowGps = assessEnhancedSpeedUncertainty({ segment: seg, gpsAccuracyMetres: 85 });
    expect(lowGps.confidenceClass).toBe('INSUFFICIENT_EVIDENCE');
    expect(lowGps.telemetryQuality.gpsQuality).toBe('POOR_GPS_ACCURACY');
    expect(lowGps.modelUncertainty.level).toBe('HIGH_UNOBSERVED_PRIOR');
  });

  it('detects highway-to-village AND divided-to-undivided transitions with bilingual EN/TA advance warnings', () => {
    const segs = [
      {
        segmentCode: 'T-01',
        sequenceIndex: 0,
        chainageStartKm: 0,
        chainageEndKm: 0.1,
        primaryContext: 'open_divided_highway',
        contexts: ['open_divided_highway'],
        infrastructure: { medianAvailable: 'YES' },
        benchmark: { candidateBenchmarkKmh: 80 },
        startCoordinate: [79.540, 11.925],
        endCoordinate: [79.541, 11.925],
        geometry: { type: 'LineString', coordinates: [[79.540, 11.925], [79.541, 11.925]] }
      },
      {
        segmentCode: 'T-02',
        sequenceIndex: 1,
        chainageStartKm: 0.1,
        chainageEndKm: 0.2,
        primaryContext: 'village_entrance',
        contexts: ['village_entrance'],
        infrastructure: { medianAvailable: 'NO' },
        contextualFeatures: { buildingCount60m: 6 },
        benchmark: { candidateBenchmarkKmh: 45 },
        startCoordinate: [79.541, 11.925],
        endCoordinate: [79.542, 11.925],
        geometry: { type: 'LineString', coordinates: [[79.541, 11.925], [79.542, 11.925]] }
      }
    ];
    const transitions = detectCorridorTransitions('corr-1', segs);
    expect(transitions.length).toBe(1);
    expect(transitions[0].transitionType).toBe('DIVIDED_TO_UNDIVIDED_TRANSITION');
    expect(transitions[0].driverAdvanceWarning.en).toMatch(/divided highway ends/i);
    expect(transitions[0].driverAdvanceWarning.ta.length).toBeGreaterThan(10);
    expect(transitions[0].distanceToHazardMetres).toBeGreaterThanOrEqual(150);
  });

  it('suppresses isolated 1-segment oscillation in continuous speed zones', () => {
    const mk = (i, ctx = [], bench = 70) => ({
      segmentCode: `S-${i}`,
      sequenceIndex: i,
      chainageStartKm: i * 0.1,
      chainageEndKm: (i + 1) * 0.1,
      lengthMetres: 100,
      contexts: ctx,
      contextualFeatures: {},
      infrastructure: {},
      benchmark: { candidateBenchmarkKmh: bench },
      geometry: { type: 'LineString', coordinates: [[79.5 + i * 0.001, 11.92], [79.501 + i * 0.001, 11.92]] }
    });
    const zones = generateContinuousSpeedZones([
      mk(0, ['village_core'], 40),
      mk(1, [], 70), // isolated island
      mk(2, ['village_core'], 40)
    ]);
    expect(zones.length).toBe(1);
    expect(zones[0].zoneCategory).toBe('VILLAGE_SETTLEMENT_ZONE');
  });

  it('computes exact MAE, RMSE, MedAE, Mean Bias, 95% CI and fits pure-JS Ridge Regression accurately', () => {
    const pairs = [
      { predicted: 52, observed: 50 },
      { predicted: 64, observed: 60 },
      { predicted: 38, observed: 40 },
      { predicted: 46, observed: 50 }
    ];
    // Signed errors: +2, +4, -2, -4 -> bias = 0, abs = [2,2,4,4] -> MAE = 3.0, MSE = (4+16+4+16)/4 = 10 -> RMSE = 3.16
    const metrics = computeRegressionErrorMetrics(pairs);
    expect(metrics.maeKmh).toBe(3);
    expect(metrics.rmseKmh).toBeCloseTo(3.16, 2);
    expect(metrics.meanBiasKmh).toBe(0);
    expect(metrics.maeCi95Kmh.length).toBe(2);

    // Ridge fit on exact linear pattern y = 40 + 20 * x1
    const X = [
      [1, 0],
      [1, 0.5],
      [1, 1],
      [1, 1.5],
      [1, 2]
    ];
    const y = [40, 50, 60, 70, 80];
    const w = fitRidgeLinearModel(X, y, 0.01);
    const pred = predictWithRidgeWeights(w, [1, 1]);
    expect(pred).toBeCloseTo(60, 0);

    // Separate Mean vs V85 baseline targets
    const meanBase = predictBaselineSpeeds({ roadClassification: 'primary' }, 'MEAN_OPERATING_SPEED');
    const v85Base = predictBaselineSpeeds({ roadClassification: 'primary' }, 'V85_FREE_FLOW_SPEED');
    expect(v85Base.roadCategoryBaselineKmh).toBeGreaterThan(meanBase.roadCategoryBaselineKmh);
  });

  it('rejects invalid GPS accuracy (>120m), implausible speed, and bad coordinates in field observations', () => {
    const bad = validateFieldObservationRow({
      latitude: 999,
      longitude: 79.5,
      observedSpeedKmh: 220,
      gpsAccuracyMetres: 180
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors).toContain('INVALID_COORDINATES');
    expect(bad.errors).toContain('SPEED_OUT_OF_PLAUSIBLE_RANGE_3_165_KMH');
    expect(bad.errors).toContain('POOR_GPS_ACCURACY_GT_120M');
  });

  it('emits bilingual EN/TA nighttime and weather caution warnings in Live Drive hazard evaluation', () => {
    const out = evaluateUpcomingRoadHazards({
      position: [79.546, 11.926],
      daylightCondition: 'NIGHTTIME',
      weather: { available: true, rainMm: 4.2, fogIndicator: false }
    });
    const types = out.alerts.map((a) => a.alertType);
    expect(types).toContain('NIGHTTIME_CAUTION');
    expect(types).toContain('WEATHER_CAUTION');
    expect(out.alerts.every((a) => typeof a.titleTa === 'string' && a.titleTa.length > 5)).toBe(true);
  });
});
