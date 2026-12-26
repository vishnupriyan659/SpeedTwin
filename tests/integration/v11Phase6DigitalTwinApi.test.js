import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import { Phase6InterventionCase, AuditLog } from '../../server/src/models/index.js';

describe('SpeedTwin V11 Phase 6 — Self-Learning Digital Twin API, Governance, Concurrency & Rollback Integration Suite', () => {
  let app;
  let nhCorridorId;
  let targetSegment;
  let creatorToken;
  let reviewerAToken;
  let reviewerBToken;
  let viewerToken;

  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    app = createApp();
    const seeded = await seedDemoCorridors({ skipDbConnect: true, forceReseed: true });
    nhCorridorId = String(seeded[0]._id);

    const segsRes = await request(app).get(`/api/corridors/${nhCorridorId}/segments`);
    targetSegment =
      segsRes.body.segments.find((s) => (s.contextualFeatures?.buildingCount60m || 0) >= 4) ||
      segsRes.body.segments[0];

    // Provision distinct engineer creator, two independent reviewers, and a read-only viewer
    const regCreator = await request(app)
      .post('/api/auth/register')
      .set('x-speedtwin-admin-key', 'speedtwin-local-bootstrap-dev')
      .send({
        name: 'Phase 6 Proposal Creator',
        email: 'p6.creator@speedtwin.test',
        password: 'StrongPassword#2027',
        role: 'engineer'
      });
    creatorToken = regCreator.body.token;

    const regRevA = await request(app)
      .post('/api/auth/register')
      .set('x-speedtwin-admin-key', 'speedtwin-local-bootstrap-dev')
      .send({
        name: 'Phase 6 Independent Reviewer A',
        email: 'p6.reviewer.a@speedtwin.test',
        password: 'StrongPassword#2027',
        role: 'admin'
      });
    reviewerAToken = regRevA.body.token;

    const regRevB = await request(app)
      .post('/api/auth/register')
      .set('x-speedtwin-admin-key', 'speedtwin-local-bootstrap-dev')
      .send({
        name: 'Phase 6 Independent Reviewer B',
        email: 'p6.reviewer.b@speedtwin.test',
        password: 'StrongPassword#2027',
        role: 'admin'
      });
    reviewerBToken = regRevB.body.token;

    const regViewer = await request(app).post('/api/auth/register').send({
      name: 'Phase 6 Public Viewer',
      email: 'p6.viewer@speedtwin.test',
      password: 'StrongPassword#2027'
    });
    viewerToken = regViewer.body.token;
  }, 120000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('registers 215 endpoints, serves the 5-domain PS1 library, and enforces viewer RBAC (403) & validation (400/404)', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.services.registeredEndpointsCount).toBe(215);

    const lib = await request(app).get('/api/v11/digital-twin/library');
    expect(lib.status).toBe(200);
    expect(lib.body.domainsCovered).toHaveLength(5);

    // Read-only viewer blocked from creating intervention proposals
    const viewerBlocked = await request(app)
      .post('/api/v11/digital-twin/interventions')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        segmentCode: targetSegment.segmentCode,
        interventionTypeId: 'P6_SPD_FEEDBACK_SIGN',
        identifiedProblem: 'Unauthorised viewer write test'
      });
    expect(viewerBlocked.status).toBe(403);

    // Unknown interventionTypeId rejected with 400
    const badType = await request(app)
      .post('/api/v11/digital-twin/interventions')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        segmentCode: targetSegment.segmentCode,
        interventionTypeId: 'NON_EXISTENT_TREATMENT',
        identifiedProblem: 'Invalid library ID check'
      });
    expect(badType.status).toBe(400);

    // Unknown segment recommendation returns 404
    const notFoundSeg = await request(app).get('/api/v11/digital-twin/recommendations/DOES-NOT-EXIST-999');
    expect(notFoundSeg.status).toBe(404);

    // Negative budget rejected with 400
    const negBudget = await request(app)
      .post('/api/v11/digital-twin/budget/compare')
      .send({ corridorId: nhCorridorId, budgetINR: -25000 });
    expect(negBudget.status).toBe(400);
  });

  it('executes the complete closed-loop lifecycle, blocks stage skipping & self-approval, enforces SHA-256 baseline immutability, and evaluates counterfactual DiD', async () => {
    // 1. Check initial baseline recommendations before any approved learning
    const beforeRec = await request(app).get(`/api/v11/digital-twin/recommendations/${targetSegment.segmentCode}`);
    expect(beforeRec.status).toBe(200);
    expect(beforeRec.body.empiricalLearningActive).toBe(false);
    const dsfsBefore = beforeRec.body.recommendations.find((r) => r.interventionTypeId === 'P6_SPD_FEEDBACK_SIGN');
    expect(dsfsBefore).toBeDefined();

    // 2. Creator creates intervention proposal
    const createRes = await request(app)
      .post('/api/v11/digital-twin/interventions')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        corridorId: nhCorridorId,
        segmentCode: targetSegment.segmentCode,
        interventionTypeId: 'P6_SPD_FEEDBACK_SIGN',
        identifiedProblem: 'High settlement approach speed requiring solar feedback sign'
      });
    expect(createRes.status).toBe(201);
    const intId = createRes.body.intervention.interventionId;
    expect(createRes.body.intervention.status).toBe('INTERVENTION_RECOMMENDED');

    // 3. Stage-skipping attempt (INTERVENTION_RECOMMENDED -> IMPLEMENTED) MUST be rejected with 400
    const skipRes = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/transition`)
      .set('Authorization', `Bearer ${reviewerAToken}`)
      .send({ targetStatus: 'IMPLEMENTED' });
    expect(skipRes.status).toBe(400);
    expect(skipRes.body.error).toContain('INVALID_LIFECYCLE_TRANSITION');

    // 4. Transition to UNDER_ENGINEERING_REVIEW
    const revStep = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/transition`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ targetStatus: 'UNDER_ENGINEERING_REVIEW' });
    expect(revStep.status).toBe(200);

    // 5. Creator self-approval attempt (UNDER_ENGINEERING_REVIEW -> APPROVED) MUST be blocked with 403
    const selfApprove = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/transition`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ targetStatus: 'APPROVED' });
    expect(selfApprove.status).toBe(403);
    expect(selfApprove.body.error).toContain('SELF_APPROVAL_PROHIBITED');

    // 6. Independent Reviewer A approves proposal
    const approved = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/transition`)
      .set('Authorization', `Bearer ${reviewerAToken}`)
      .send({ targetStatus: 'APPROVED', notes: 'IRC:67 & solar sight-line verified' });
    expect(approved.status).toBe(200);
    expect(approved.body.intervention.status).toBe('APPROVED');

    // 7. Freeze immutable SHA-256 baseline v1 (auto-transitions APPROVED -> BASELINE_FROZEN)
    const freezeV1 = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/freeze-baseline`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        independentSampleCount: 30,
        metrics: {
          rawSpeedSamplesKmh: [65, 64, 66, 63, 67, 65, 64, 66, 65, 63, 66, 64]
        }
      });
    expect(freezeV1.status).toBe(200);
    expect(freezeV1.body.activeBaselineVersion).toBe(1);
    expect(freezeV1.body.baseline.integrityChecksum).toMatch(/^[a-f0-9]{64}$/);

    // 8. Silent baseline overwrite without correctionReason MUST fail with 400
    const silentOverwrite = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/freeze-baseline`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ metrics: { meanOperatingSpeedKmh: 70 } });
    expect(silentOverwrite.status).toBe(400);
    expect(silentOverwrite.body.error).toContain('IMMUTABLE_BASELINE_GUARD');

    // 9. Explicit correctionReason appends baseline v2 while preserving v1
    const freezeV2 = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/freeze-baseline`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        correctionReason: 'Added 4 calibrated evening radar passes before installation',
        independentSampleCount: 34,
        metrics: {
          rawSpeedSamplesKmh: [65, 64, 66, 63, 67, 65, 64, 66, 65, 63, 66, 64, 65, 66, 64, 65]
        }
      });
    expect(freezeV2.status).toBe(200);
    expect(freezeV2.body.activeBaselineVersion).toBe(2);

    // 10. Progress through IMPLEMENTATION_IN_PROGRESS -> IMPLEMENTED -> IMPLEMENTATION_VERIFIED (by Reviewer A)
    await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/transition`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ targetStatus: 'IMPLEMENTATION_IN_PROGRESS' });
    await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/transition`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ targetStatus: 'IMPLEMENTED', actualCostINR: 248000 });
    const verRes = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/transition`)
      .set('Authorization', `Bearer ${reviewerAToken}`)
      .send({ targetStatus: 'IMPLEMENTATION_VERIFIED', notes: 'Physical pole & radar calibration verified' });
    expect(verRes.status).toBe(200);

    // 11. Matched untreated control lookup
    const ctrlRes = await request(app).get(`/api/v11/digital-twin/interventions/${intId}/control-match`);
    expect(ctrlRes.status).toBe(200);
    expect(ctrlRes.body.controlMatch.matched).toBe(true);

    // 12. Append post-intervention monitoring batch & evaluate Difference-in-Differences
    const monRes = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/monitoring`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        observationPeriodDays: 45,
        independentSampleCount: 36,
        rawSpeedSamplesKmh: [55, 54, 56, 53, 57, 55, 54, 56, 55, 53, 56, 54, 55, 56, 54, 55]
      });
    expect(monRes.status).toBe(201);
    expect(monRes.body.monitoringStatus).toBe('READY_FOR_EVALUATION');

    const evalRes = await request(app)
      .post(`/api/v11/digital-twin/interventions/${intId}/evaluate`)
      .set('Authorization', `Bearer ${reviewerAToken}`)
      .send({
        metricKey: 'meanOperatingSpeedKmh',
        controlPreSamples: [64, 65, 63, 66, 64, 65, 63, 64, 65, 64, 66, 63],
        controlPostSamples: [63.5, 64.5, 63, 65, 64, 64.5, 63, 64, 64.5, 63.5, 65, 63]
      });
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.evaluationResult.selectedMethod).toBe('METHOD_C_DIFFERENCE_IN_DIFFERENCES');
    expect(evalRes.body.evaluationResult.primaryEffectEstimate).toBeLessThan(-6);
    expect(evalRes.body.learningEligibility.status).toBe('ELIGIBLE_FOR_SHADOW_LEARNING');

    // 13. Create shadow candidate model, block self-promotion, enforce atomic 409 concurrency guard, shift ranking, and rollback!
    const candRes = await request(app)
      .post('/api/v11/digital-twin/models/candidates')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ interventionIds: [intId] });
    expect(candRes.status).toBe(201);
    const modelId = candRes.body.model.modelId;

    const shadowRes = await request(app)
      .post(`/api/v11/digital-twin/models/${modelId}/shadow-evaluate`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({});
    expect(shadowRes.status).toBe(200);
    expect(shadowRes.body.shadowEvaluation.productionAffected).toBe(false);

    // Creator self-promotion MUST fail with 403
    const selfPromote = await request(app)
      .post(`/api/v11/digital-twin/models/${modelId}/promote`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ notes: 'Trying to self-promote' });
    expect(selfPromote.status).toBe(403);

    // Concurrent promotion race between Reviewer A and Reviewer B -> one 200, one 409!
    const [raceA, raceB] = await Promise.all([
      request(app)
        .post(`/api/v11/digital-twin/models/${modelId}/promote`)
        .set('Authorization', `Bearer ${reviewerAToken}`)
        .send({ notes: 'Reviewer A concurrent approval' }),
      request(app)
        .post(`/api/v11/digital-twin/models/${modelId}/promote`)
        .set('Authorization', `Bearer ${reviewerBToken}`)
        .send({ notes: 'Reviewer B concurrent approval' })
    ]);
    const statuses = [raceA.status, raceB.status].sort();
    expect(statuses).toEqual([200, 409]);

    // Duplicate candidate creation from the already-consumed intervention MUST be blocked!
    const dupCand = await request(app)
      .post('/api/v11/digital-twin/models/candidates')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ interventionIds: [intId] });
    expect(dupCand.status).toBe(200);
    expect(dupCand.body.created).toBe(false);
    expect(dupCand.body.status).toBe('NO_ELIGIBLE_INTERVENTIONS');

    // Recommendations on targetSegment now reflect the approved learned model!
    const afterRec = await request(app).get(`/api/v11/digital-twin/recommendations/${targetSegment.segmentCode}`);
    expect(afterRec.body.empiricalLearningActive).toBe(true);
    const dsfsAfter = afterRec.body.recommendations.find((r) => r.interventionTypeId === 'P6_SPD_FEEDBACK_SIGN');
    expect(dsfsAfter.evidenceAdjustedScore).toBeGreaterThan(dsfsBefore.originalScore);

    // Rollback restores baseline and preserves audit logs!
    const rbRes = await request(app)
      .post(`/api/v11/digital-twin/models/${modelId}/rollback`)
      .set('Authorization', `Bearer ${reviewerBToken}`)
      .send({ reason: 'Integration test rollback verification' });
    expect(rbRes.status).toBe(200);
    expect(rbRes.body.auditPreserved).toBe(true);

    const postRollbackRec = await request(app).get(`/api/v11/digital-twin/recommendations/${targetSegment.segmentCode}`);
    expect(postRollbackRec.body.empiricalLearningActive).toBe(false);
    expect(postRollbackRec.body.modelVersion).toBe('speedtwin-v11.6.0-baseline');

    const auditCount = await AuditLog.countDocuments({ eventType: /^V11_PHASE6_/ });
    expect(auditCount).toBeGreaterThanOrEqual(6);
  });

  it('detects DB baseline tampering with 409, blocks simulated model promotion with 403, and serves isolated Demo, Experiments, Drift, Inspection & Anonymised Exports', async () => {
    // Create a simulated shadow candidate and verify promotion is strictly blocked with 403
    const simProp = await request(app)
      .post('/api/v11/digital-twin/interventions')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        corridorId: nhCorridorId,
        segmentCode: targetSegment.segmentCode,
        interventionTypeId: 'P6_SPD_VILLAGE_GATEWAY',
        identifiedProblem: 'Isolated simulated demo test',
        isSimulatedDemo: true
      });
    const simId = simProp.body.intervention.interventionId;

    await request(app)
      .post(`/api/v11/digital-twin/interventions/${simId}/freeze-baseline`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ metrics: { rawSpeedSamplesKmh: [64, 65, 63, 66, 64, 65] } });

    await request(app)
      .post(`/api/v11/digital-twin/interventions/${simId}/monitoring`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ observationPeriodDays: 30, independentSampleCount: 30, rawSpeedSamplesKmh: [55, 56, 54, 55, 56, 54] });

    await request(app)
      .post(`/api/v11/digital-twin/interventions/${simId}/evaluate`)
      .set('Authorization', `Bearer ${reviewerAToken}`)
      .send({});

    const simCand = await request(app)
      .post('/api/v11/digital-twin/models/candidates')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ interventionIds: [simId], allowSimulatedShadowDemo: true });
    expect(simCand.status).toBe(201);

    const blockedSimPromote = await request(app)
      .post(`/api/v11/digital-twin/models/${simCand.body.model.modelId}/promote`)
      .set('Authorization', `Bearer ${reviewerAToken}`)
      .send({ notes: 'Must be blocked' });
    expect(blockedSimPromote.status).toBe(403);
    expect(blockedSimPromote.body.error).toContain('SIMULATED_MODEL_PROMOTION_BLOCKED');

    // Tamper directly with frozen baseline in DB and verify /evaluate catches SHA-256 mismatch with 409!
    await Phase6InterventionCase.updateOne(
      { interventionId: simId },
      { $set: { 'baselineVersions.0.metrics.meanOperatingSpeedKmh': 99.9 } }
    );
    const tamperEval = await request(app)
      .post(`/api/v11/digital-twin/interventions/${simId}/evaluate`)
      .set('Authorization', `Bearer ${reviewerAToken}`)
      .send({});
    expect(tamperEval.status).toBe(409);
    expect(tamperEval.body.error).toContain('BASELINE_INTEGRITY_VIOLATION');

    // Verify Demo, Experiments, Drift, Inspection Priorities, What-If, and Anonymised Exports
    const [demo, exps, drift, insp, whatIf, jsonExp, csvExp] = await Promise.all([
      request(app).get('/api/v11/digital-twin/demo'),
      request(app).get('/api/v11/digital-twin/experiments'),
      request(app).get('/api/v11/digital-twin/drift'),
      request(app).get(`/api/v11/digital-twin/inspection-priorities?corridorId=${nhCorridorId}`),
      request(app)
        .post('/api/v11/digital-twin/scenarios/simulate')
        .send({ segmentCode: targetSegment.segmentCode, interventionTypeIds: ['P6_SPD_VILLAGE_GATEWAY'] }),
      request(app).get('/api/v11/digital-twin/export?format=json'),
      request(app).get('/api/v11/digital-twin/export?format=csv')
    ]);

    expect(demo.status).toBe(200);
    expect(demo.body.demo.banner).toBe('SIMULATED RESEARCH DEMONSTRATION — NOT REAL-WORLD INTERVENTION EVIDENCE');
    expect(demo.body.demo.isolatedShadowLearningPreview.productionPromotionBlocked).toBe(true);

    expect(exps.status).toBe(200);
    expect(exps.body.suite.isEmpiricalFieldValidation).toBe(false);
    expect(exps.body.suite.experiments.I_simulatedAndUnverifiedLearningPrevention.falsePromotionRate).toBe(0);

    expect(drift.status).toBe(200);
    expect(drift.body.drift.automaticWeightUpdateExecuted).toBe(false);

    expect(insp.status).toBe(200);
    expect(insp.body.rankedQueue.length).toBeGreaterThan(0);

    expect(whatIf.status).toBe(200);
    expect(whatIf.body.simulation.scenarioClassification).toBe('HYPOTHETICAL_SCENARIO');

    expect(jsonExp.status).toBe(200);
    expect(jsonExp.body.anonymised).toBe(true);
    const serializedExport = JSON.stringify(jsonExp.body);
    expect(serializedExport).not.toContain('p6.creator@speedtwin.test');
    expect(serializedExport).not.toContain('p6.reviewer.a@speedtwin.test');

    expect(csvExp.status).toBe(200);
    expect(csvExp.headers['content-type']).toContain('text/csv');
    expect(csvExp.text).toContain('interventionId,corridorCode,segmentCode');
  });
});
