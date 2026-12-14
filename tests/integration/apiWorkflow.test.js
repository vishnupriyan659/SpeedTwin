import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';

let app;
let corridorId;
let firstSegmentId;
let pendingTaskId;

describe('SpeedTwin v7 Express + MongoDB Integration Suite', () => {
  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    app = createApp();
    const seeded = await seedDemoCorridors({ skipDbConnect: true, forceReseed: true });
    corridorId = String(seeded[0]._id);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('serves /api/health and seeded Tamil Nadu corridors', async () => {
    const h = await request(app).get('/api/health');
    expect(h.status).toBe(200);
    expect(h.body.success).toBe(true);
    expect(h.body.database.connected).toBe(true);

    const list = await request(app).get('/api/corridors');
    expect(list.status).toBe(200);
    expect(list.body.corridors.length).toBeGreaterThanOrEqual(2);
  });

  it('loads map-bundle, segment details, and enforces viewer role permissions', async () => {
    const bundle = await request(app).get(`/api/corridors/${corridorId}/map-bundle`);
    expect(bundle.status).toBe(200);
    expect(bundle.body.segments.length).toBeGreaterThan(20);
    firstSegmentId = bundle.body.segments[0]._id;

    const segRes = await request(app).get(`/api/segments/${firstSegmentId}`);
    expect(segRes.status).toBe(200);
    expect(segRes.body.evidenceRecords.length).toBeGreaterThan(0);
    expect(segRes.body.uncertaintyResult).toBeTruthy();

    // Viewer role must be blocked from mutating endpoints
    const forbidden = await request(app)
      .post(`/api/corridors/${corridorId}/analyse`)
      .set('x-speedtwin-role', 'viewer');
    expect(forbidden.status).toBe(403);
  });

  it('confirms a verification task and executes the 7-step backend recalculation', async () => {
    const q = await request(app)
      .get('/api/verification')
      .query({ corridorId, status: 'PENDING' });
    expect(q.status).toBe(200);
    expect(q.body.tasks.length).toBeGreaterThan(0);

    pendingTaskId = q.body.tasks[0]._id;
    const optVal = q.body.tasks[0].candidateOptions?.[0]?.value ?? 'NO';

    const confirm = await request(app)
      .post(`/api/verification/${pendingTaskId}/confirm`)
      .send({
        confirmedValue: optVal,
        confirmedBy: 'Integration Test Engineer',
        evidenceSourceNote: 'Verified in integration suite'
      });

    expect(confirm.status).toBe(200);
    expect(confirm.body.task.status).toBe('CONFIRMED');
    expect(confirm.body.afterSnapshot).toBeTruthy();
    expect(confirm.body.afterSnapshot.evidenceCompleteness).toBeGreaterThanOrEqual(
      confirm.body.beforeSnapshot.evidenceCompleteness
    );
  });

  it('evaluates hypothetical scenarios, optimises budget, runs scientific validation, and exports PDF/CSV/GeoJSON', async () => {
    const scen = await request(app)
      .post('/api/scenarios/evaluate')
      .send({
        segmentId: firstSegmentId,
        modifications: { hypotheticalOperatingSpeedKmh: 72 },
        selectedTreatmentIds: ['TRT_GATEWAY_TREATMENT'],
        persistScenario: true
      });
    expect(scen.status).toBe(200);
    expect(scen.body.isHypotheticalScenario).toBe(true);

    const budget = await request(app)
      .post('/api/budget/optimise')
      .send({ corridorId, budgetINR: 2500000, persistPlan: true });
    expect(budget.status).toBe(200);
    expect(budget.body.totalCostINR).toBeLessThanOrEqual(2500000);

    const val = await request(app)
      .post('/api/validation/run')
      .send({ corridorId });
    expect(val.status).toBe(201);
    expect(val.body.validationResult.speedEstimationMetrics.realWorldStatus).toBe('NOT_EVALUATED');

    const pdf = await request(app).get(`/api/corridors/${corridorId}/export/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.body.slice(0, 4).toString()).toBe('%PDF');

    const csv = await request(app).get(`/api/corridors/${corridorId}/export/csv`);
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('segmentCode');

    const gj = await request(app).get(`/api/corridors/${corridorId}/export/geojson`);
    expect(gj.status).toBe(200);
    expect(gj.body.type).toBe('FeatureCollection');
  });
});
