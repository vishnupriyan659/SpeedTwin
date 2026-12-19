import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import { FieldObservationSession, SpeedPredictionLog } from '../../server/src/models/index.js';
import { optimiseCorridorBudget } from '../../server/src/services/optimisation/budgetOptimiserService.js';

let app;
let nhCorrId;
let nhSegments = [];

describe('SpeedTwin Phase 0 — Backend Audit Bug-Fix Regression Suite', () => {
  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    app = createApp();
    const seeded = await seedDemoCorridors({ skipDbConnect: true, forceReseed: true });
    nhCorrId = String(seeded[0]._id);
    const bundle = await request(app).get(`/api/corridors/${nhCorrId}/map-bundle`);
    nhSegments = bundle.body.segments;
  }, 120000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('BUG-01 & BUG-02: enforces collector ownership on session stop and marks session DELETED by sessionCode', async () => {
    const start = await request(app)
      .post('/api/v10/field/sessions/start')
      .set('x-speedtwin-session', 'owner-session-A')
      .send({ consentGranted: true, corridorId: nhCorrId, vehicleCategory: 'CAR_LMV' });
    expect(start.status).toBe(201);
    const sessId = start.body.session._id;
    const sessCode = start.body.session.sessionCode;

    // Different collector must NOT be able to stop owner-session-A's session (BUG-01)
    const hijack = await request(app)
      .post(`/api/v10/field/sessions/${sessId}/stop`)
      .set('x-speedtwin-session', 'attacker-session-B');
    expect(hijack.status).toBe(404);

    // Legitimate owner can stop it
    const okStop = await request(app)
      .post(`/api/v10/field/sessions/${sessId}/stop`)
      .set('x-speedtwin-session', 'owner-session-A');
    expect(okStop.status).toBe(200);
    expect(okStop.body.session.status).toBe('STOPPED');

    // Deleting by sessionCode must actually mark FieldObservationSession DELETED (BUG-02)
    const del = await request(app)
      .delete(`/api/v10/field/journeys/${sessCode}`)
      .set('x-speedtwin-session', 'owner-session-A');
    expect(del.status).toBe(200);
    expect(del.body.deletedSessions).toBe(1);

    const dbDoc = await FieldObservationSession.findById(sessId).lean();
    expect(dbDoc.status).toBe('DELETED');
  });

  it('BUG-03 & BUG-04: auto-logs throttled SpeedPredictionLog on explain and flags OSM/benchmark limit conflicts', async () => {
    await SpeedPredictionLog.deleteMany({});
    const target = nhSegments.find((s) => s.segmentCode === 'NH332K-S005') || nhSegments[0];

    const res = await request(app).get(`/api/v10/speed/explain/${target._id}`);
    expect(res.status).toBe(200);
    expect(res.body.predictionLog).toBeTruthy();
    expect(res.body.predictionLog.autoAlterRecommendationBlocked).toBe(true);

    // Second immediate call reuses recent throttled log rather than duplicating
    const res2 = await request(app).get(`/api/v10/speed/explain/${target._id}`);
    expect(res2.body.predictionLog.predictionId).toBe(res.body.predictionLog.predictionId);

    // If OSM recorded limit < contextual benchmark (e.g. NH332K-S005 osm=40 vs bench=80), conflict factor must be surfaced (BUG-04)
    if (
      res.body.categories.mapRecordedSpeedLimit.valueKmh != null &&
      res.body.categories.candidateSafetyBenchmark.valueKmh > res.body.categories.mapRecordedSpeedLimit.valueKmh
    ) {
      expect(
        res.body.explainability.contributingRiskFactors.some((f) => f.category === 'LIMIT_BENCHMARK_CONFLICT')
      ).toBe(true);
    }
  });

  it('BUG-05 & BUG-06: serves accurate V10 Phase 1 root/health metadata and handles zero/invalid budget costs safely', async () => {
    const rootRes = await request(app).get('/');
    if (rootRes.headers['content-type']?.includes('json')) {
      expect(rootRes.body.version).toBe('v10.0.0-phase1');
    }
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.phase).toBe('V10-Phase-1');

    const zeroBudget = optimiseCorridorBudget({ segments: nhSegments, budgetINR: 0, countryPack: { treatments: [] } });
    expect(zeroBudget.totalCostINR).toBe(0);
    expect(zeroBudget.selectedAllocations).toEqual([]);
  });

  it('BUG-07: enforces 500-row cap on CSV field observation imports with explicit truncation indicator', async () => {
    const seg = nhSegments[1];
    const header = 'journey_id,timestamp_iso,latitude,longitude,observed_speed_kmh,manual_ref_speed_kmh,vehicle_category,gps_accuracy_m,source_type,daylight_condition,weather_condition';
    const row = `JRN-CAP,2026-12-19T10:00:00Z,${seg.centroid.coordinates[1]},${seg.centroid.coordinates[0]},55,,CAR_LMV,10,CONSENTED_SMARTPHONE_GPS,DAYTIME,DRY_CLEAR`;
    const bigCsv = [header, ...Array(505).fill(row)].join('\n');

    const res = await request(app)
      .post('/api/v10/field/observations/import-csv')
      .set('x-speedtwin-session', 'anon-cap-test')
      .send({ corridorId: nhCorrId, csvContent: bigCsv });
    expect(res.status).toBe(201);
    expect(res.body.truncated).toBe(true);
    expect(res.body.maxRowsPerImport).toBe(500);
    // Deduplication accepts only 1 unique row and rejects 499 duplicates
    expect(res.body.acceptedCount).toBe(1);
    expect(res.body.rejectedCount).toBe(499);
  });
});
