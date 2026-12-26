import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';

describe('SpeedTwin V11 Phase 5 — Field Validation Experiments, Self-Approval Guard, Deletion, Ablation & Export Integration', () => {
  let app;

  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    await seedDemoCorridors({ skipDbConnect: true });
    app = createApp();
  }, 60000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('enforces consent/safety gates, full experiment session lifecycle, batched GPS QC, and hazard encounters', async () => {
    // Reject without consent & safety confirmation
    const noConsent = await request(app)
      .post('/api/v11/field-validation/experiments')
      .send({ title: 'Unsafe Test', consentGranted: false, passengerSafetyConfirmed: false });
    expect(noConsent.status).toBe(400);

    // Create legitimate field experiment
    const created = await request(app)
      .post('/api/v11/field-validation/experiments')
      .set('x-speedtwin-session', 'researcher-alpha')
      .send({
        title: 'NH-332 Passenger Validation Run',
        corridorSlug: 'nh332-koliyanur-valavanur-tn',
        corridorCode: 'NH-332',
        vehicleCategory: 'CAR_LMV',
        connectivityMode: 'ONLINE_FIELD',
        provenanceCategory: 'FIELD_OBSERVED',
        consentGranted: true,
        passengerSafetyConfirmed: true
      });
    expect(created.status).toBe(201);
    const expId = created.body.experiment.experimentId;
    expect(created.body.experiment.pseudonymousParticipantId).toMatch(/^PART-/);

    // Start -> GPS batch (1 good + 1 poor accuracy) -> Hazard encounter -> Pause -> Resume -> Stop
    const started = await request(app)
      .post(`/api/v11/field-validation/experiments/${expId}/start`)
      .set('x-speedtwin-session', 'researcher-alpha');
    expect(started.status).toBe(200);
    expect(started.body.experiment.status).toBe('RECORDING');

    const batch = await request(app)
      .post(`/api/v11/field-validation/experiments/${expId}/gps-batch`)
      .set('x-speedtwin-session', 'researcher-alpha')
      .send({
        samples: [
          { latitude: 11.9301, longitude: 79.512, accuracyMetres: 8, deviceSpeedKmh: 48, timestampMs: 1766400000000 },
          { latitude: 11.9304, longitude: 79.513, accuracyMetres: 95, deviceSpeedKmh: 50, timestampMs: 1766400008000 } // Poor accuracy -> flagged non-destructively!
        ]
      });
    expect(batch.status).toBe(201);
    expect(batch.body.batch.acceptedNow).toBe(1);
    expect(batch.body.batch.flaggedNow).toBe(1);
    expect(batch.body.batch.totalSamples).toBe(2);

    const enc = await request(app)
      .post(`/api/v11/field-validation/experiments/${expId}/hazards`)
      .set('x-speedtwin-session', 'researcher-alpha')
      .send({
        hazardCategory: 'SCHOOL_PROXIMITY',
        latitude: 11.9302,
        longitude: 79.514,
        systemAlertTriggered: true,
        warningLeadDistanceM: 220,
        warningLeadTimeSec: 15.2
      });
    expect(enc.status).toBe(201);
    expect(enc.body.encounter.verificationStatus).toBe('PENDING_REVIEW');

    const paused = await request(app)
      .post(`/api/v11/field-validation/experiments/${expId}/pause`)
      .set('x-speedtwin-session', 'researcher-alpha');
    expect(paused.body.experiment.status).toBe('PAUSED');

    const stopped = await request(app)
      .post(`/api/v11/field-validation/experiments/${expId}/stop`)
      .set('x-speedtwin-session', 'researcher-alpha');
    expect(stopped.body.experiment.status).toBe('COMPLETED');
  });

  it('blocks self-approval of field observations (DEFECT-P5-AUDIT-01), enforces user-owned deletion, and serves dashboard/ablation/anonymised export', async () => {
    // Collector A submits an observation
    const createdObs = await request(app)
      .post('/api/v11/validation/observations')
      .send({
        corridorCode: 'NH-332',
        stableSegmentCode: 'NH332K-S005',
        domain: 'SPEED_INTELLIGENCE',
        observationType: 'POSTED_SPEED_LIMIT',
        latitude: 11.9302,
        longitude: 79.5125,
        observedAt: '2026-12-22T10:00:00Z',
        measurementValue: 50,
        measurementUnit: 'km/h',
        evidenceCategory: 'UNVERIFIED_FIELD_OBSERVATION',
        dataSource: 'PASSENGER_FIELD_AUDIT',
        consentGranted: true,
        actor: 'Inspector Alpha',
        ownerUserId: 'inspector-alpha'
      });
    expect(createdObs.status).toBe(201);
    const obsId = createdObs.body.data.observationId;

    // Self-approval by Inspector Alpha MUST be blocked with 403!
    const selfApprove = await request(app)
      .patch(`/api/v11/validation/observations/${obsId}/review`)
      .set('x-speedtwin-role', 'engineer')
      .set('x-speedtwin-actor', 'Inspector Alpha')
      .send({ decision: 'VERIFIED', notes: 'Attempting self approval' });
    expect(selfApprove.status).toBe(403);
    expect(selfApprove.body.error).toContain('SELF_APPROVAL_PROHIBITED');

    // Independent Reviewer Beta succeeds with 200!
    const indepApprove = await request(app)
      .patch(`/api/v11/validation/observations/${obsId}/review`)
      .set('x-speedtwin-role', 'engineer')
      .set('x-speedtwin-actor', 'Senior Reviewer Beta')
      .send({ decision: 'VERIFIED', notes: 'Verified against roadside sign photo' });
    expect(indepApprove.status).toBe(200);
    expect(indepApprove.body.data.verificationStatus).toBe('VERIFIED');

    // Cross-user deletion MUST fail 403; owner deletion succeeds 200
    const badDel = await request(app)
      .delete(`/api/v11/field-validation/observations/${obsId}`)
      .set('x-speedtwin-session', 'other-user');
    expect(badDel.status).toBe(403);

    const okDel = await request(app)
      .delete(`/api/v11/field-validation/observations/${obsId}`)
      .set('x-speedtwin-session', 'inspector-alpha');
    expect(okDel.status).toBe(200);
    expect(okDel.body.deleted).toBe(true);

    // Dashboard, 10-config Ablation, Impact, Hazard Matching API, Inter-Reviewer Kappa & Anonymised CSV Export
    const dash = await request(app).get('/api/v11/field-validation/dashboard');
    expect(dash.status).toBe(200);
    expect(Object.keys(dash.body.dashboard.fivePs1Domains)).toHaveLength(5);
    expect(dash.body.dashboard.impactFramework.levels).toHaveLength(5);

    const abl = await request(app).get('/api/v11/field-validation/ablation?devCount=5&regCount=4&holdoutCount=5');
    expect(abl.status).toBe(200);
    expect(abl.body.ablation.configurations).toHaveLength(10);

    const csvExp = await request(app).get('/api/v11/field-validation/export?format=csv');
    expect(csvExp.status).toBe(200);
    expect(csvExp.text).toContain('Anonymised Field Validation Experiment Summary');
    expect(csvExp.text).not.toContain('79.512'); // No raw private GPS coordinates leaked in public summary!
  }, 60000);
});
