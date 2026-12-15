import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';

let app;
const SESSION_ID = 'anon-integration-v8-session';

describe('SpeedTwin v8 Live Road Intelligence Integration Suite', () => {
  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    app = createApp();
    await seedDemoCorridors({ skipDbConnect: true, forceReseed: true });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('retrieves nearby real OSM roads around NH-332 and assesses a clicked road on the fly', async () => {
    const nearby = await request(app)
      .get('/api/live/nearby-roads')
      .query({ lat: 11.9272, lng: 79.546, radius: 800 });

    expect(nearby.status).toBe(200);
    expect(nearby.body.roads.length).toBeGreaterThan(0);

    const assess = await request(app)
      .post('/api/live/assess-road')
      .send({
        road: nearby.body.roads[0],
        osmFeatures: nearby.body.osmFeatures,
        osmRetrievedAt: nearby.body.retrievedAt
      });

    expect(assess.status).toBe(200);
    expect(assess.body.assessment.benchmark.candidateBenchmarkKmh).toBeGreaterThan(0);
    expect(assess.body.assessment.postedSpeedLimit).toBeTruthy();
  });

  it('matches live GPS points, computes speed & upcoming hazards, and stores field-verified limit overrides', async () => {
    const live = await request(app)
      .post('/api/live/match-and-assess')
      .send({
        latitude: 11.9272,
        longitude: 79.546,
        timestamp: Date.now(),
        accuracyMetres: 9,
        speedMs: 16.5,
        headingDeg: 290,
        lookAheadMetres: 500
      });

    expect(live.status).toBe(200);
    expect(live.body.speedResult.measurementSource).toBe('DEVICE_GPS');
    expect(live.body.speedResult.speedKmh).toBeCloseTo(59.4, 0);
    expect(['MATCHED', 'ROAD_MATCH_UNCERTAIN']).toContain(live.body.matchResult.status);

    if (live.body.matchResult.roadKey) {
      const saveLimit = await request(app)
        .post('/api/live/speed-limits')
        .send({
          roadKey: live.body.matchResult.roadKey,
          maxspeedKmh: 40,
          provenanceClass: 'FIELD_VERIFIED_LIMIT',
          sourceTag: 'Integration Field Sign Check'
        });
      expect(saveLimit.status).toBe(201);
      expect(saveLimit.body.postedSpeedLimit.maxspeedKmh).toBe(40);
    }
  });

  it('rejects disconnected custom corridor points and creates connected OSM custom corridors cleanly', async () => {
    // Disconnected coordinate far from mapped OSM ways
    const bad = await request(app)
      .post('/api/live/custom-corridor')
      .send({
        name: 'Disconnected Test',
        startCoord: [79.546, 11.9272],
        endCoord: [79.750, 12.100]
      });
    expect(bad.status).toBe(400);

    // Valid connected endpoints along NH-332 cached network
    const good = await request(app)
      .post('/api/live/custom-corridor')
      .send({
        name: 'Koliyanur School Stretch Custom',
        startCoord: [79.549, 11.9264],
        endCoord: [79.542, 11.9291]
      });
    expect(good.status).toBe(201);
    expect(good.body.dynamicCorridor.connectivityVerified).toBe(true);
    expect(good.body.segmentCount).toBeGreaterThanOrEqual(4);
  });

  it('enforces consent for journeys, isolates synthetic traces from operating stats, exports CSV, and deletes cleanly', async () => {
    // Consent required for REAL_GPS
    const denied = await request(app)
      .post('/api/live/journeys/start')
      .send({ anonymousSessionId: SESSION_ID, consentGranted: false, mode: 'REAL_GPS' });
    expect(denied.status).toBe(403);

    // Start Synthetic journey -> must NOT pollute real OperatingSpeedStatistics
    const synthStart = await request(app)
      .post('/api/live/journeys/start')
      .send({ anonymousSessionId: SESSION_ID, consentGranted: true, mode: 'SYNTHETIC_DEMO' });
    expect(synthStart.status).toBe(201);
    const synthId = synthStart.body.journey._id;

    await request(app)
      .post(`/api/live/journeys/${synthId}/observe`)
      .set('x-speedtwin-session', SESSION_ID)
      .send({
        fix: { latitude: 11.9272, longitude: 79.546, timestamp: Date.now(), accuracyMetres: 8, speedMs: 18 },
        speedResult: { speedKmh: 64.8, measurementSource: 'SYNTHETIC_DEMO', qualityStatus: 'VALID', speedConfidence: 0.4 },
        matchResult: { status: 'MATCHED', confidence: 0.9, selected: { candidate: { roadKey: 'way/synth-only', highwayName: 'NH-332' } } }
      });

    await request(app)
      .post(`/api/live/journeys/${synthId}/stop`)
      .set('x-speedtwin-session', SESSION_ID)
      .send({});

    const statsAfterSynth = await request(app)
      .get('/api/live/operating-stats')
      .query({ roadKey: 'way/synth-only' });
    expect(statsAfterSynth.body.statistics.length).toBe(0);

    // Start REAL_GPS journey
    const realStart = await request(app)
      .post('/api/live/journeys/start')
      .send({ anonymousSessionId: SESSION_ID, consentGranted: true, mode: 'REAL_GPS', retentionDays: 7 });
    const jId = realStart.body.journey._id;

    await request(app)
      .post(`/api/live/journeys/${jId}/observe`)
      .set('x-speedtwin-session', SESSION_ID)
      .send({
        fix: { latitude: 11.9272, longitude: 79.546, timestamp: Date.now(), accuracyMetres: 8, speedMs: 15 },
        speedResult: { speedKmh: 54, measurementSource: 'DEVICE_GPS', qualityStatus: 'VALID', speedConfidence: 0.9 },
        matchResult: { status: 'MATCHED', confidence: 0.9, selected: { candidate: { roadKey: 'way/real-test', highwayName: 'NH-332' } } }
      });

    const stopRes = await request(app)
      .post(`/api/live/journeys/${jId}/stop`)
      .set('x-speedtwin-session', SESSION_ID)
      .send({});
    expect(stopRes.status).toBe(200);
    expect(stopRes.body.journey.summary.validObservations).toBe(1);

    const statsReal = await request(app)
      .get('/api/live/operating-stats')
      .query({ roadKey: 'way/real-test' });
    expect(statsReal.body.statistics.length).toBe(1);
    expect(statsReal.body.statistics[0].isRepresentativeTraffic).toBe(false); // 1 journey != traffic-wide

    const csv = await request(app)
      .get(`/api/live/journeys/${jId}/export/csv`)
      .query({ sessionId: SESSION_ID });
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('DEVICE_GPS');

    // Verify unauthenticated caller (missing x-speedtwin-session) is blocked from another user's journey
    const unauthDel = await request(app).delete(`/api/live/journeys/${jId}`);
    expect(unauthDel.status).toBe(403);
    const unauthStop = await request(app).post(`/api/live/journeys/${jId}/stop`).send({});
    expect(unauthStop.status).toBe(403);

    const del = await request(app)
      .delete(`/api/live/journeys/${jId}`)
      .set('x-speedtwin-session', SESSION_ID);
    expect(del.status).toBe(200);
  });

  it('retrieves cached real OSM roads around Chennai Institute of Technology, Kundrathur', async () => {
    const cit = await request(app)
      .get('/api/live/nearby-roads')
      .query({ lat: 12.9718, lng: 80.0434, radius: 900 });
    expect(cit.status).toBe(200);
    expect(cit.body.roads.length).toBeGreaterThan(0);
    expect(['REAL_DATA', 'CACHED_REAL_DATA']).toContain(cit.body.provenanceMode);
  });
});
