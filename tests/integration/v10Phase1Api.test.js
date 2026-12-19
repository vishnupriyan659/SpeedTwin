import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import { FieldSpeedObservation, SpeedPredictionLog } from '../../server/src/models/index.js';

let app;
let nh332Id;
let sh58Id;
let nhSegments = [];
let shSegments = [];

describe('SpeedTwin V10 Phase 1 — Integration Suite (Prediction, Leakage-Free Validation, Field Collection & Rural Examples)', () => {
  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    app = createApp();
    const seeded = await seedDemoCorridors({ skipDbConnect: true, forceReseed: true });
    nh332Id = String(seeded[0]._id);
    sh58Id = String(seeded[1]._id);
    const [b1, b2] = await Promise.all([
      request(app).get(`/api/corridors/${nh332Id}/map-bundle`),
      request(app).get(`/api/corridors/${sh58Id}/map-bundle`)
    ]);
    nhSegments = b1.body.segments;
    shSegments = b2.body.segments;
  }, 120000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('returns configurable speed rules, explainable segment speed, and logs immutable self-learning predictions', async () => {
    const cfg = await request(app).get('/api/v10/speed/config');
    expect(cfg.status).toBe(200);
    expect(cfg.body.config.configVersion).toContain('v10');

    const exp = await request(app)
      .get(`/api/v10/speed/explain/${nhSegments[0]._id}`)
      .query({ logPrediction: 'true' });
    expect(exp.status).toBe(200);
    expect(exp.body.explainability.contributingRiskFactors.length).toBeGreaterThan(0);
    expect(exp.body.predictionLog.predictionId).toMatch(/^PRED-/);
    expect(exp.body.predictionLog.autoAlterRecommendationBlocked).toBe(true);

    // Link an independent observation and verify audit trail preserves autoAlterRecommendationBlocked
    const linked = await request(app)
      .post(`/api/v10/predictions/${exp.body.predictionLog.predictionId}/link-observation`)
      .send({ observedSpeedKmh: 54.5, source: 'AUTHORISED_RADAR' });
    expect(linked.status).toBe(200);
    expect(linked.body.predictionLog.subsequentIndependentObservationKmh).toBe(54.5);
    expect(linked.body.predictionLog.autoAlterRecommendationBlocked).toBe(true);
    expect(linked.body.predictionLog.auditHistory.length).toBeGreaterThanOrEqual(2);
  });

  it('discovers genuine rural pilot demonstration examples across Villupuram NH-332 & SH-58 with day/night comparisons', async () => {
    const res = await request(app).get('/api/v10/pilot/examples');
    expect(res.status).toBe(200);
    expect(res.body.examplesCount).toBeGreaterThanOrEqual(5);
    const keys = res.body.examples.map((e) => e.exampleKey);
    expect(keys).toContain('SETTLEMENT_TRANSITION');
    expect(keys).toContain('INCOMPLETE_INFO');
    expect(res.body.examples[0].dayVsNightComparison).toBeTruthy();
    expect(res.body.examples[0].explainability.contributingRiskFactors.length).toBeGreaterThan(0);
  });

  it('enforces consent, rejects duplicate/low-accuracy field observations, serves CSV template, and deletes journeys cleanly', async () => {
    const noConsent = await request(app).post('/api/v10/field/sessions/start').send({ consentGranted: false });
    expect(noConsent.status).toBe(400);

    const start = await request(app)
      .post('/api/v10/field/sessions/start')
      .set('x-speedtwin-session', 'anon-v10-test')
      .send({ consentGranted: true, corridorId: nh332Id, vehicleCategory: 'TWO_WHEELER' });
    expect(start.status).toBe(201);

    const seg = nhSegments[2];
    const ts = new Date().toISOString();
    const obsPayload = {
      sessionId: start.body.session._id,
      journeyId: 'JRN-DEDUPE-1',
      corridorId: nh332Id,
      latitude: seg.centroid.coordinates[1],
      longitude: seg.centroid.coordinates[0],
      observedSpeedKmh: 52,
      gpsAccuracyMetres: 9,
      observedAt: ts
    };

    const first = await request(app)
      .post('/api/v10/field/observations')
      .set('x-speedtwin-session', 'anon-v10-test')
      .send(obsPayload);
    expect(first.status).toBe(201);

    // Identical duplicate observation must be rejected
    const dup = await request(app)
      .post('/api/v10/field/observations')
      .set('x-speedtwin-session', 'anon-v10-test')
      .send(obsPayload);
    expect(dup.status).toBe(400);
    expect(dup.body.rejectionReasons).toContain('DUPLICATE_OBSERVATION');

    // Poor GPS accuracy (>120m) must be rejected
    const poor = await request(app)
      .post('/api/v10/field/observations')
      .set('x-speedtwin-session', 'anon-v10-test')
      .send({ ...obsPayload, gpsAccuracyMetres: 195, observedSpeedKmh: 53 });
    expect(poor.status).toBe(400);
    expect(poor.body.rejectionReasons).toContain('POOR_GPS_ACCURACY_GT_120M');

    const tpl = await request(app).get('/api/v10/field/template.csv');
    expect(tpl.status).toBe(200);
    expect(tpl.text).toContain('journey_id,timestamp_iso,latitude,longitude');

    const del = await request(app)
      .delete('/api/v10/field/journeys/JRN-DEDUPE-1')
      .set('x-speedtwin-session', 'anon-v10-test');
    expect(del.status).toBe(200);
    expect(del.body.deletedObservations).toBe(1);
  });

  it('retains NOT_EVALUATED below threshold and runs leakage-free geographic & temporal holdout validation when independent journeys exist', async () => {
    await FieldSpeedObservation.deleteMany({});
    const emptyVal = await request(app).get('/api/v10/validation/speed');
    expect(emptyVal.status).toBe(200);
    expect(emptyVal.body.validation.status).toBe('NOT_EVALUATED');

    // Insert 4 distinct journeys across NH-332 and SH-58 (strictly cleaned up after test)
    const rows = [
      { j: 'J-1', seg: nhSegments[0], spd: 58, ts: '2026-12-10T09:00:00Z', dl: 'DAYTIME', wx: 'DRY_CLEAR' },
      { j: 'J-1', seg: nhSegments[1], spd: 55, ts: '2026-12-10T09:01:00Z', dl: 'DAYTIME', wx: 'DRY_CLEAR' },
      { j: 'J-2', seg: nhSegments[2], spd: 46, ts: '2026-12-11T10:00:00Z', dl: 'DAYTIME', wx: 'DRY_CLEAR' },
      { j: 'J-2', seg: nhSegments[3], spd: 44, ts: '2026-12-11T10:01:00Z', dl: 'DAYTIME', wx: 'DRY_CLEAR' },
      { j: 'J-3', seg: shSegments[0], spd: 52, ts: '2026-12-12T20:00:00Z', dl: 'NIGHTTIME', wx: 'RAIN_WET' },
      { j: 'J-3', seg: shSegments[1], spd: 50, ts: '2026-12-12T20:01:00Z', dl: 'NIGHTTIME', wx: 'RAIN_WET' },
      { j: 'J-4', seg: shSegments[2], spd: 48, ts: '2026-12-13T21:00:00Z', dl: 'NIGHTTIME', wx: 'DRY_CLEAR' },
      { j: 'J-4', seg: shSegments[3], spd: 47, ts: '2026-12-13T21:01:00Z', dl: 'NIGHTTIME', wx: 'DRY_CLEAR' }
    ];

    for (const r of rows) {
      await request(app)
        .post('/api/v10/field/observations')
        .set('x-speedtwin-session', 'anon-val-test')
        .send({
          journeyId: r.j,
          corridorId: r.seg.corridorId,
          segmentId: r.seg._id,
          latitude: r.seg.centroid.coordinates[1],
          longitude: r.seg.centroid.coordinates[0],
          observedSpeedKmh: r.spd,
          gpsAccuracyMetres: 8,
          daylightCondition: r.dl,
          weatherCondition: r.wx,
          observedAt: r.ts
        });
    }

    const tempVal = await request(app)
      .get('/api/v10/validation/speed')
      .query({ target: 'MEAN_OPERATING_SPEED', holdoutMode: 'TEMPORAL_OR_JOURNEY_SPLIT' });
    expect(tempVal.status).toBe(200);
    expect(tempVal.body.validation.leakagePreventionAudit.trainAndTestJourneysDisjoint).toBe(true);
    expect(tempVal.body.validation.leakagePreventionAudit.leakageViolationCount).toBe(0);
    expect(tempVal.body.validation.baselineComparison.contextualRuleBaseline.maeKmh).toBeGreaterThanOrEqual(0);
    expect(tempVal.body.validation.stratifiedErrors.byDayAndNight).toBeTruthy();

    const geoVal = await request(app)
      .get('/api/v10/validation/speed')
      .query({ target: 'V85_FREE_FLOW_SPEED', holdoutMode: 'GEOGRAPHIC_CORRIDOR' });
    expect(geoVal.status).toBe(200);
    expect(geoVal.body.validation.leakagePreventionAudit.trainAndTestJourneysDisjoint).toBe(true);

    await FieldSpeedObservation.deleteMany({});
    await SpeedPredictionLog.deleteMany({});
  });
});
