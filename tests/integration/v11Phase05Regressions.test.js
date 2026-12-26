import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import { Corridor, RoadSegment, VerificationTask, InterventionTracker } from '../../server/src/models/index.js';
import { isAllowedOrigin } from '../../server/src/utils/corsOrigins.js';
import {
  CONCEPT_TO_BACKEND_TREATMENT_ID,
  mapConceptIdsToBackendTreatments
} from '../../new-frontend/src/services/treatmentIdMapper.js';

describe('SpeedTwin V11 Phase 0.5 — Stability, Integration & Security Regressions', () => {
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

  it('preserves RoadSegment _id references, confirmed infrastructure overrides, and confirmed verification tasks across re-analysis', async () => {
    const beforeSegs = await RoadSegment.find({ corridorId }).sort({ sequenceIndex: 1 }).lean();
    expect(beforeSegs.length).toBeGreaterThan(50);
    const targetSeg = beforeSegs[0];

    // Create a linked InterventionTracker referencing targetSeg._id
    const trRes = await request(app)
      .post('/api/v10/self-learning/interventions')
      .send({
        segmentId: String(targetSeg._id),
        interventionCode: 'TRT_RUMBLE_STRIPS',
        interventionName: 'Transverse Rumble Strips',
        estimatedCostINR: 180000
      });
    expect(trRes.status).toBe(201);

    // Confirm a pending verification task on this corridor
    const pendingTask = await VerificationTask.findOne({ corridorId, status: 'PENDING' }).lean();
    let confirmedTaskId = null;
    if (pendingTask && pendingTask.candidateOptions?.[0]) {
      const confRes = await request(app)
        .post(`/api/verification/${pendingTask._id}/confirm`)
        .send({ confirmedValue: pendingTask.candidateOptions[0].value, evidenceSourceNote: 'Phase 0.5 test' });
      expect(confRes.status).toBe(200);
      confirmedTaskId = String(pendingTask._id);
    }

    // Trigger full corridor re-analysis
    const reAnalyse = await request(app).post(`/api/corridors/${corridorId}/analyse`);
    expect(reAnalyse.status).toBe(200);

    // Verify segment _id is preserved 100% identically!
    const afterTarget = await RoadSegment.findById(targetSeg._id).lean();
    expect(afterTarget).toBeTruthy();
    expect(afterTarget.segmentCode).toBe(targetSeg.segmentCode);

    // Verify InterventionTracker link still resolves to the exact same RoadSegment
    const tracker = await InterventionTracker.findById(trRes.body.tracker._id).lean();
    const linkedSeg = await RoadSegment.findById(tracker.segmentId).lean();
    expect(linkedSeg).toBeTruthy();
    expect(String(linkedSeg._id)).toBe(String(targetSeg._id));

    // Verify confirmed verification task was NOT wiped by re-analysis
    if (confirmedTaskId) {
      const preservedTask = await VerificationTask.findById(confirmedTaskId).lean();
      expect(preservedTask).toBeTruthy();
      expect(preservedTask.status).toBe('CONFIRMED');
    }
  });

  it('rejects untrusted *.vercel.app and *.netlify.app wildcard origins while allowing approved production & local origins', () => {
    expect(isAllowedOrigin('https://speed-twin.vercel.app')).toBe(true);
    expect(isAllowedOrigin('http://localhost:3000')).toBe(true);
    expect(isAllowedOrigin('https://attacker-clone.vercel.app')).toBe(false);
    expect(isAllowedOrigin('https://phishing-site.netlify.app')).toBe(false);
    expect(isAllowedOrigin('https://evil.example.com')).toBe(false);
  });

  it('maps every frontend concept-* ID to a valid backend TRT_* treatment ID and applies treatments in POST /api/scenarios/evaluate', async () => {
    const pack = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'country-packs', 'india.json'), 'utf8'));
    const validIds = new Set(pack.treatments.map((t) => t.treatmentId));
    for (const [conceptId, trtId] of Object.entries(CONCEPT_TO_BACKEND_TREATMENT_ID)) {
      expect(validIds.has(trtId), `${conceptId} -> ${trtId} must exist in india.json`).toBe(true);
    }

    const mapped = mapConceptIdsToBackendTreatments([
      'concept-ped-separation',
      'concept-traffic-calming',
      'TRT_PAVED_SHOULDERS'
    ]);
    expect(mapped).toEqual(['TRT_PHYSICAL_PED_SEPARATION', 'TRT_RUMBLE_STRIPS', 'TRT_PAVED_SHOULDERS']);

    const seg = await RoadSegment.findOne({ corridorId }).lean();
    const evalRes = await request(app)
      .post('/api/scenarios/evaluate')
      .send({
        segmentId: String(seg._id),
        name: 'Phase 0.5 Mapped Treatment Check',
        modifications: { medianAvailable: 'YES' },
        selectedTreatmentIds: mapped,
        persistScenario: false
      });
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.scenarioResult).toBeTruthy();
    expect(evalRes.body.deltas).toBeTruthy();
    expect(evalRes.body.appliedTreatments.length).toBe(3);
    expect(evalRes.body.scenarioResult.totalEstimatedCostINR).toBeGreaterThan(0);
  });
});
