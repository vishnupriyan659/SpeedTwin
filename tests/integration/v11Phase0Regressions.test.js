import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import { Corridor, VerificationTask } from '../../server/src/models/index.js';
import { buildSegmentSpeedIntelligence } from '../../server/src/services/v9/speedIntelligenceService.js';

describe('SpeedTwin V11 Phase 0 — Stability Audit Regression Suite', () => {
  let app;
  let corridorId;

  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    await seedDemoCorridors({ skipDbConnect: true });
    app = createApp();
    const cor = await Corridor.findOne().lean();
    corridorId = String(cor._id);
  }, 60000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('BUG-P0-01: /api/health dynamically counts 162 routes, reports fallback honestly, and never leaks connection URIs or raw error strings', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.services.registeredEndpointsCount).toBe(162);
    expect(res.body.database.mode).toBe('embedded_mongodb_server');
    expect(res.body.database.cloudPrimaryConnected).toBe(false);
    expect(res.body.database.isFallbackDatabase).toBe(true);
    expect(res.body.database.uriSummary).toBeUndefined();
    expect(res.body.database.fallbackReason).toBeUndefined();
    const rawJson = JSON.stringify(res.body);
    expect(rawJson).not.toMatch(/mongodb(\+srv)?:\/\//i);
  });

  it('BUG-P0-04: returns HTTP 404 (not 500) for non-existent segment or prediction IDs', async () => {
    const fakeId = '650000000000000000000000';

    const unifiedRes = await request(app).get(`/api/v9/segments/${fakeId}/unified?probeTraffic=false`);
    expect(unifiedRes.status).toBe(404);

    const simRes = await request(app)
      .post('/api/v9/roadaudit/simulate')
      .send({ segmentId: fakeId, proposedModifications: { medianAvailable: 'YES' } });
    expect(simRes.status).toBe(404);

    const linkRes = await request(app)
      .post('/api/v10/predictions/PRED-DOES-NOT-EXIST/link-observation')
      .send({ observedSpeedKmh: 55 });
    expect(linkRes.status).toBe(404);
  });

  it('BUG-P0-04b: normalizes YES/NO values for pedestrianSeparation verification tasks without 500 ValidationError', async () => {
    const task = await VerificationTask.findOne({
      corridorId,
      missingAttribute: 'pedestrianSeparation',
      status: 'PENDING'
    }).lean();

    if (task) {
      const res = await request(app)
        .post(`/api/verification/${task._id}/confirm`)
        .send({ confirmedValue: 'YES', evidenceSourceNote: 'Phase 0 regression test' });
      expect(res.status).toBe(200);
      expect(res.body.segment.infrastructure.pedestrianSeparation).toBe('CONFIRMED_PRESENT');
    }
  });

  it('BUG-P0-03: buildSegmentSpeedIntelligence with skipDbLookup completes 100 synthetic route segments in < 250ms', async () => {
    const t0 = Date.now();
    for (let i = 0; i < 100; i++) {
      await buildSegmentSpeedIntelligence({
        segment: {
          segmentCode: `NAV-SYN-${i}`,
          roadClassification: 'primary',
          primaryContext: 'open_undivided_highway',
          contexts: ['open_undivided_highway'],
          infrastructure: { postedSpeedKmh: null, medianAvailable: 'UNKNOWN' },
          contextualFeatures: { curvatureDegPer100m: 5 },
          benchmark: { candidateBenchmarkKmh: 60, applicableRules: ['Rural primary highway'] },
          quickSummary: { evidenceCompleteness: 0.4 }
        },
        skipDbLookup: true
      });
    }
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(250);
  });
});
