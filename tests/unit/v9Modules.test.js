import { describe, it, expect } from 'vitest';
import { PNG } from 'pngjs';
import {
  evaluateSpeedComplianceAlert,
  computeSpeedSensitiveWarningDistance
} from '../../server/src/services/v9/speedGuardService.js';
import { generateContinuousSpeedZones } from '../../server/src/services/v9/speedIntelligenceService.js';
import {
  classifySegmentAlignmentRole,
  evaluateSegmentRoadAudit
} from '../../server/src/services/v9/roadAuditService.js';
import {
  computeSolarDaylightState,
  calculateStoppingSightDistance
} from '../../server/src/services/v9/nightSightService.js';
import { decodeImageBufferToRgb, CV_MODEL_REGISTRY } from '../../server/src/services/v9/cvDetectionService.js';

function makeSeg(i, overrides = {}) {
  const lng = 79.54 + i * 0.001;
  return {
    _id: `seg${i}`,
    segmentCode: `T-${String(i).padStart(3, '0')}`,
    sequenceIndex: i,
    chainageStartKm: i * 0.1,
    chainageEndKm: (i + 1) * 0.1,
    lengthMetres: 100,
    roadClassification: 'primary',
    contexts: [],
    contextualFeatures: {},
    infrastructure: { medianAvailable: 'NO', pavedShoulder: 'UNKNOWN' },
    benchmark: { candidateBenchmarkKmh: 70 },
    geometry: { type: 'LineString', coordinates: [[lng, 11.92], [lng + 0.001, 11.92]] },
    ...overrides
  };
}

describe('SpeedTwin v9 — Module 1 Speed Intelligence', () => {
  it('groups 100 m analysis segments into continuous zones and suppresses 1-segment oscillation', () => {
    const segs = [
      makeSeg(0, { contexts: ['village_core'], benchmark: { candidateBenchmarkKmh: 40 } }),
      makeSeg(1, { contexts: ['village_core'], benchmark: { candidateBenchmarkKmh: 40 } }),
      makeSeg(2), // isolated open-highway island between village cores -> smoothed
      makeSeg(3, { contexts: ['village_core'], benchmark: { candidateBenchmarkKmh: 40 } }),
      makeSeg(4),
      makeSeg(5),
      makeSeg(6)
    ];
    const zones = generateContinuousSpeedZones(segs);
    expect(zones.length).toBe(2);
    expect(zones[0].zoneCategory).toBe('VILLAGE_SETTLEMENT_ZONE');
    expect(zones[0].segmentCodes.length).toBe(4);
    expect(zones[0].recommendedZoneBenchmarkKmh).toBe(40);
    expect(zones[1].zoneCategory).toBe('OPEN_HIGHWAY_ZONE');
    expect(zones.length).toBeLessThan(segs.length);
  });

  it('returns an empty zone list (not fabricated zones) when no segments exist', () => {
    expect(generateContinuousSpeedZones([])).toEqual([]);
  });
});

describe('SpeedTwin v9 — Module 2 RoadAudit', () => {
  it('distinguishes the April 2025 4-lane NH-332 bypass from the bypassed settlement road and village roads', () => {
    expect(
      classifySegmentAlignmentRole({ roadClassification: 'trunk', highwayName: 'Viluppuram Therku Puravazhi Salai' })
    ).toBe('CURRENT_NH332_4LANE_BYPASS');
    expect(
      classifySegmentAlignmentRole(
        { roadClassification: 'primary', highwayName: 'Villupuram - Puducherry Saalai', infrastructure: { medianAvailable: 'NO' } },
        {}
      )
    ).toBe('BYPASSED_OLD_HIGHWAY_SETTLEMENT');
    expect(classifySegmentAlignmentRole({ roadClassification: 'tertiary' })).toBe('RURAL_VILLAGE_CONNECTOR');
    expect(classifySegmentAlignmentRole({ roadClassification: 'residential' })).toBe('VILLAGE_INTERNAL_HABITATION');
  });

  it('detects sharp curves, successive curves and junctions; treats UNKNOWN infrastructure as missing, not absent', () => {
    const segs = [
      makeSeg(0, { contextualFeatures: { curvatureDegPer100m: 22 } }),
      makeSeg(1, { contextualFeatures: { curvatureDegPer100m: 24, junctionCount75m: 1 }, infrastructure: { medianAvailable: 'UNKNOWN', pavedShoulder: 'UNKNOWN' } }),
      makeSeg(2)
    ];
    const curveOnly = evaluateSegmentRoadAudit(makeSeg(5, { contextualFeatures: { curvatureDegPer100m: 25 } }), [], {});
    expect(curveOnly.curveClassification).toBe('SHARP_CURVE');

    const successive = evaluateSegmentRoadAudit(segs[1], segs, {});
    expect(successive.curveClassification).toBe('SUCCESSIVE_REVERSE_CURVES');
    expect(successive.junctionClassification).toBe('T_JUNCTION_3WAY');
    expect(successive.missingInfrastructureData).toContain('medianAvailable');
    expect(successive.supportingEvidence).not.toContain('Median separation: CONFIRMED_ABSENT');

    const tangent = evaluateSegmentRoadAudit(segs[2], segs, {});
    expect(tangent.curveClassification).toBe('TANGENT_OR_GENTLE');
    expect(tangent.supportingEvidence).toContain('Median separation: CONFIRMED_ABSENT');
    expect(successive.confidence).toBeLessThan(tangent.confidence);
  });
});

describe('SpeedTwin v9 — Module 3 SpeedGuard', () => {
  it('separates verified posted-limit, advisory-benchmark and unknown-limit alerts', () => {
    const posted = evaluateSpeedComplianceAlert({ currentSpeedKmh: 72, verifiedPostedLimitKmh: 60, advisoryBenchmarkKmh: 50, nowMs: 100000 });
    expect(posted.alertClass).toBe('POSTED_LIMIT_EXCEEDED');
    expect(posted.shouldNotifyDriver).toBe(true);

    const advisory = evaluateSpeedComplianceAlert({ currentSpeedKmh: 58, verifiedPostedLimitKmh: null, advisoryBenchmarkKmh: 50, nowMs: 100000 });
    expect(advisory.alertClass).toBe('ADVISORY_BENCHMARK_EXCEEDED');
    expect(advisory.alertClass).not.toBe('POSTED_LIMIT_EXCEEDED');

    const unknown = evaluateSpeedComplianceAlert({ currentSpeedKmh: 45, verifiedPostedLimitKmh: null, advisoryBenchmarkKmh: 50, nowMs: 100000 });
    expect(unknown.alertClass).toBe('POSTED_LIMIT_UNKNOWN');
    expect(unknown.shouldNotifyDriver).toBe(false);
  });

  it('applies cooldown and suppresses alerts on missing speed, poor accuracy or uncertain matching', () => {
    const cooled = evaluateSpeedComplianceAlert({ currentSpeedKmh: 72, verifiedPostedLimitKmh: 60, lastAlertTimestampMs: 90000, nowMs: 100000 });
    expect(cooled.shouldNotifyDriver).toBe(false);
    expect(cooled.audioCue).toBe('COOLDOWN_SUPPRESSED');

    expect(evaluateSpeedComplianceAlert({ currentSpeedKmh: null }).alertClass).toBe('SUPPRESSED_LOW_CONFIDENCE');
    expect(evaluateSpeedComplianceAlert({ currentSpeedKmh: 80, gpsAccuracyMetres: 80, verifiedPostedLimitKmh: 60 }).alertClass).toBe('SUPPRESSED_LOW_CONFIDENCE');
    expect(evaluateSpeedComplianceAlert({ currentSpeedKmh: 80, matchStatus: 'ROAD_MATCH_UNCERTAIN', verifiedPostedLimitKmh: 60 }).alertClass).toBe('SUPPRESSED_LOW_CONFIDENCE');
  });

  it('increases advance-warning distance with approach speed', () => {
    const slow = computeSpeedSensitiveWarningDistance({ currentSpeedKmh: 50, targetAdvisorySpeedKmh: 35 });
    const fast = computeSpeedSensitiveWarningDistance({ currentSpeedKmh: 90, targetAdvisorySpeedKmh: 35 });
    expect(fast.recommendedWarningDistanceM).toBeGreaterThan(slow.recommendedWarningDistanceM);
    expect(slow.recommendedWarningDistanceM).toBeGreaterThanOrEqual(140);
  });
});

describe('SpeedTwin v9 — Module 4 SignAudit AI decoder', () => {
  it('decodes a genuine PNG buffer into an RGB tensor-ready array and rejects invalid buffers', () => {
    const png = new PNG({ width: 4, height: 3 });
    for (let i = 0; i < png.data.length; i += 4) {
      png.data[i] = 220; png.data[i + 1] = 20; png.data[i + 2] = 20; png.data[i + 3] = 255;
    }
    const buf = PNG.sync.write(png);
    const out = decodeImageBufferToRgb(buf, 'image/png');
    expect(out.width).toBe(4);
    expect(out.height).toBe(3);
    expect(out.rgb.length).toBe(4 * 3 * 3);
    expect(out.colorHeuristics.redSignRingRatio).toBe(1);
    expect(() => decodeImageBufferToRgb(Buffer.from('bad'))).toThrow();
    expect(CV_MODEL_REGISTRY.objectDetector.licence).toMatch(/Apache/i);
  });
});

describe('SpeedTwin v9 — Module 5 NightSight', () => {
  it('computes day vs night for Villupuram from solar geometry', () => {
    const noon = computeSolarDaylightState({ latitude: 11.926, longitude: 79.546, date: new Date('2026-12-17T07:00:00Z') });
    const midnight = computeSolarDaylightState({ latitude: 11.926, longitude: 79.546, date: new Date('2026-12-17T18:00:00Z') });
    expect(noon.actualCondition).toBe('DAYTIME');
    expect(midnight.actualCondition).toBe('NIGHTTIME');
    expect(noon.sunriseLocal).toMatch(/^0[5-7]:\d\d IST$/);
    expect(noon.sunsetLocal).toMatch(/^1[7-8]:\d\d IST$/);
  });

  it('calculates stopping distance with transparent kinematics (v=V/3.6, d=v·t + v²/2gf)', () => {
    const r = calculateStoppingSightDistance({ speedKmh: 60, reactionTimeSec: 2.5, surfaceCondition: 'DRY_ASPHALT' });
    const v = 60 / 3.6;
    expect(r.reactionDistanceM).toBeCloseTo(v * 2.5, 1);
    expect(r.brakingDistanceM).toBeCloseTo((v * v) / (2 * 9.81 * 0.35), 1);
    expect(r.sightDistanceStatus).toBe('UNKNOWN_NOT_VERIFIED');
    expect(r.potentialVisibilityDeficitM).toBeNull();

    const wet = calculateStoppingSightDistance({ speedKmh: 60, surfaceCondition: 'WET_ASPHALT' });
    expect(wet.totalStoppingDistanceM).toBeGreaterThan(r.totalStoppingDistanceM);

    const hypo = calculateStoppingSightDistance({ speedKmh: 80, verifiedAvailableSightDistanceM: 70, isHypotheticalSightInput: true });
    expect(hypo.sightDistanceStatus).toBe('HYPOTHETICAL_SCENARIO_INPUT');
    expect(hypo.potentialVisibilityDeficitM).toBeGreaterThan(0);
  });
});
