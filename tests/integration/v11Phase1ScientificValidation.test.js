import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/src/app.js';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { env } from '../../server/src/config/env.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import { runReadOnlyRiskAudit } from '../../scripts/auditRiskClassification.mjs';
import { Corridor, RoadSegment } from '../../server/src/models/index.js';

describe('SpeedTwin V11 Phase 1 — Scientific Validation API, Field Collection & Risk Audit Integration Suite', () => {
  let app;
  let engineerToken;
  let viewerToken;
  let nh332;
  let nh332Segments;

  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    await seedDemoCorridors({ skipDbConnect: true });
    app = createApp();

    nh332 = await Corridor.findOne({ slug: 'nh332-koliyanur-valavanur-tn' }).lean();
    nh332Segments = await RoadSegment.find({ corridorId: nh332._id }).sort({ sequenceIndex: 1 }).lean();

    // Provision engineer & viewer accounts in isolated test DB
    const bootstrapKey = process.env.ADMIN_BOOTSTRAP_KEY || 'speedtwin-local-bootstrap-dev';
    const engReg = await request(app)
      .post('/api/auth/register')
      .set('x-speedtwin-admin-key', bootstrapKey)
      .send({
        name: 'V11 Research Engineer',
        email: 'v11-eng@speedtwin.test',
        password: 'TestPassword!123',
        role: 'engineer'
      });
    engineerToken = engReg.body.token;

    const viewReg = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'V11 Viewer',
        email: 'v11-viewer@speedtwin.test',
        password: 'TestPassword!123'
      });
    viewerToken = viewReg.body.token;
  }, 120000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('Phase 0.6 read-only risk audit script produces deterministic counts, completeness stats, and zero credentials', async () => {
    const audit = await runReadOnlyRiskAudit({ skipDbConnect: true });
    expect(audit.readOnlyAudit).toBe(true);
    expect(JSON.stringify(audit)).not.toMatch(/mongodb(\+srv)?:\/\//i);
    expect(audit.totals.corridorCount).toBe(2);
    expect(audit.totals.totalSegments).toBe(182);

    const nh = audit.corridors.find((c) => c.slug === 'nh332-koliyanur-valavanur-tn');
    const sh = audit.corridors.find((c) => c.slug === 'sh58-chengalpattu-thirukazhukundram-tn');
    expect(nh.recomputedSegmentCounts.classificationDistribution).toEqual({
      PRIORITY_REVIEW: 0,
      VERIFY_FIRST: 2,
      MONITOR: 74,
      CANNOT_ASSESS: 0
    });
    expect(sh.recomputedSegmentCounts.classificationDistribution).toEqual({
      PRIORITY_REVIEW: 0,
      VERIFY_FIRST: 103,
      MONITOR: 3,
      CANNOT_ASSESS: 0
    });
    expect(sh.evidenceCompletenessStats.countBelowDecisionGate).toBe(103);
    expect(nh.reproducibleFingerprints.inputAttributesSha256).toMatch(/^[a-f0-9]{24}$/);
  });

  it('honestly reports 0/7 NOT_EVALUATED across all V11 validation GET endpoints when no empirical field observations exist', async () => {
    const endpoints = [
      '/api/v11/validation/overview',
      '/api/v11/validation/domains',
      '/api/v11/validation/speed',
      '/api/v11/validation/roadaudit',
      '/api/v11/validation/speedguard',
      '/api/v11/validation/signaudit',
      '/api/v11/validation/nightsight',
      '/api/v11/validation/budget',
      '/api/v11/validation/interventions',
      '/api/v11/validation/baselines',
      '/api/v11/validation/uncertainty',
      '/api/v11/validation/evidence-quality',
      '/api/v11/validation/reproducibility'
    ];

    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status, `GET ${ep}`).toBe(200);
      expect(res.body.success).toBe(true);
    }

    const overview = await request(app).get('/api/v11/validation/overview');
    expect(overview.body.data.summary.empiricallyEvaluatedDomains).toBe(0);
    expect(overview.body.data.summary.domainStatuses.speed).toBe('NOT_EVALUATED');
    expect(overview.body.data.summary.domainStatuses.signaudit).toBe('NOT_EVALUATED');
    expect(overview.body.data.summary.domainStatuses.interventions).toBe('NOT_EVALUATED');

    // Invalid corridorId rejected cleanly with 400
    const badId = await request(app).get('/api/v11/validation/speed?corridorId=not-an-objectid');
    expect(badId.status).toBe(400);
  });

  it('validates observation ingestion, converts units, blocks duplicates & PII, isolates synthetic data, and enforces RBAC on review', async () => {
    const seg = nh332Segments[5];
    const [lng, lat] = seg.centroid.coordinates;

    // 1. Invalid coordinates rejected
    const bad = await request(app).post('/api/v11/validation/observations').send({
      domain: 'SPEED_INTELLIGENCE',
      observationType: 'OPERATING_SPEED',
      latitude: 999,
      longitude: lng,
      observedAt: '2026-12-20T10:00:00Z',
      measurementValue: 60,
      measurementUnit: 'km/h'
    });
    expect(bad.status).toBe(400);

    // 2. PII email rejected
    const pii = await request(app).post('/api/v11/validation/observations').send({
      domain: 'SPEED_INTELLIGENCE',
      observationType: 'OPERATING_SPEED',
      latitude: lat,
      longitude: lng,
      observedAt: '2026-12-20T10:00:00Z',
      measurementValue: 60,
      measurementUnit: 'km/h',
      notes: 'Collector contact driver@example.com'
    });
    expect(pii.status).toBe(400);
    expect(pii.body.errors).toContain('PII_EMAIL_DETECTED_IN_FIELD_OBSERVATION');

    // 3. Valid m/s observation converts cleanly to km/h and starts PENDING_REVIEW (not auto-approved)
    const validPayload = {
      domain: 'SPEED_INTELLIGENCE',
      observationType: 'OPERATING_SPEED',
      corridorId: String(nh332._id),
      stableSegmentCode: seg.segmentCode,
      latitude: lat,
      longitude: lng,
      observedAt: '2026-12-20T10:05:00Z',
      journeyId: 'V11-TEST-JRN-01',
      measurementValue: 15,
      measurementUnit: 'm/s',
      evidenceCategory: 'UNVERIFIED_FIELD_OBSERVATION',
      dataSource: 'INDEPENDENT_RADAR_SURVEY',
      gpsAccuracyMetres: 4.5,
      consentGranted: true
    };
    const created = await request(app).post('/api/v11/validation/observations').send(validPayload);
    expect(created.status).toBe(201);
    expect(created.body.data.measurementValue).toBe(54); // 15 m/s = 54 km/h
    expect(created.body.data.measurementUnit).toBe('km/h');
    expect(created.body.data.originalMeasurementValue).toBe(15);
    expect(created.body.data.originalMeasurementUnit).toBe('m/s');
    expect(created.body.data.isEmpiricalEligible).toBe(false); // pending human review!

    // 4. Duplicate submission rejected with 409
    const dup = await request(app).post('/api/v11/validation/observations').send(validPayload);
    expect(dup.status).toBe(409);

    // 5. Viewer role blocked from reviewer approval (403); engineer succeeds and preserves original snapshot on correction
    const obsId = created.body.data.observationId;
    const viewerAttempt = await request(app)
      .patch(`/api/v11/validation/observations/${obsId}/review`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ decision: 'VERIFIED' });
    expect(viewerAttempt.status).toBe(403);

    const engReview = await request(app)
      .patch(`/api/v11/validation/observations/${obsId}/review`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        decision: 'VERIFIED',
        notes: 'Confirmed against radar calibration log',
        correctedMeasurementValue: 55,
        correctedMeasurementUnit: 'km/h'
      });
    expect(engReview.status).toBe(200);
    expect(engReview.body.data.verificationStatus).toBe('VERIFIED');
    expect(engReview.body.data.evidenceCategory).toBe('VERIFIED_FIELD_OBSERVATION');
    expect(engReview.body.data.isEmpiricalEligible).toBe(true);
    expect(engReview.body.data.measurementValue).toBe(55);
    expect(engReview.body.data.originalMeasurementSnapshot.measurementValue).toBe(15);
    expect(engReview.body.data.correctionHistory.length).toBe(1);

    // 6. Simulated record cannot be approved into verified empirical data
    const simCreate = await request(app).post('/api/v11/validation/observations').send({
      ...validPayload,
      observedAt: '2026-12-20T10:10:00Z',
      evidenceCategory: 'SIMULATED_DATA'
    });
    expect(simCreate.status).toBe(201);
    expect(simCreate.body.data.isEmpiricalEligible).toBe(false);

    const simVerifyBlock = await request(app)
      .patch(`/api/v11/validation/observations/${simCreate.body.data.observationId}/review`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ decision: 'VERIFIED' });
    expect(simVerifyBlock.status).toBe(400);
  });

  it('imports verified observations across domains, enforces SpeedGuard unverified-limit suppression, evaluates SignAudit/DiD, and exports JSON/CSV/PDF + 7 templates', async () => {
    // Batch import authoritative speed, SpeedGuard (one verified + one missing legal limit), SignAudit, and DiD Intervention observations
    const records = [];
    for (let i = 0; i < 16; i++) {
      const seg = nh332Segments[i % 12];
      const [lng, lat] = seg.centroid.coordinates;
      records.push({
        domain: 'SPEED_INTELLIGENCE',
        observationType: 'OPERATING_SPEED',
        corridorId: String(nh332._id),
        stableSegmentCode: seg.segmentCode,
        latitude: lat,
        longitude: lng,
        observedAt: new Date(Date.UTC(2026, 11, 10 + Math.floor(i / 2), 9, i)).toISOString(),
        journeyId: `AUTH-JRN-${i % 8}`,
        measurementValue: 52 + (i % 5) * 4,
        measurementUnit: 'km/h',
        evidenceCategory: 'AUTHORITATIVE_DATA',
        dataSource: 'INDEPENDENT_RADAR_PILOT',
        dayNightCondition: i % 2 === 0 ? 'DAYTIME' : 'NIGHTTIME',
        structuredPayload: { predictedSpeedKmh: 54 + (i % 4) * 3 }
      });
    }

    // SpeedGuard: 2 with verified legal limit + 1 missing legal limit (MUST be suppressed!)
    const seg0 = nh332Segments[0];
    records.push(
      {
        domain: 'SPEED_GUARD',
        observationType: 'SPEED_COMPLIANCE_REFERENCE',
        corridorId: String(nh332._id),
        stableSegmentCode: seg0.segmentCode,
        latitude: seg0.centroid.coordinates[1],
        longitude: seg0.centroid.coordinates[0],
        observedAt: '2026-12-18T08:00:00Z',
        journeyId: 'SG-1',
        measurementValue: 64,
        measurementUnit: 'km/h',
        evidenceCategory: 'AUTHORITATIVE_DATA',
        dataSource: 'CALIBRATED_SPEED_CHECK',
        structuredPayload: { verifiedPostedLimitKmh: 50, referenceSpeedKmh: 65 }
      },
      {
        domain: 'SPEED_GUARD',
        observationType: 'SPEED_COMPLIANCE_REFERENCE',
        corridorId: String(nh332._id),
        stableSegmentCode: seg0.segmentCode,
        latitude: seg0.centroid.coordinates[1],
        longitude: seg0.centroid.coordinates[0],
        observedAt: '2026-12-18T08:05:00Z',
        journeyId: 'SG-2',
        measurementValue: 70,
        measurementUnit: 'km/h',
        evidenceCategory: 'AUTHORITATIVE_DATA',
        dataSource: 'CALIBRATED_SPEED_CHECK',
        structuredPayload: { referenceSpeedKmh: 71 } // NO verifiedPostedLimitKmh!
      }
    );

    // SignAudit with ground-truth bbox + OCR
    records.push({
      domain: 'SIGN_AUDIT',
      observationType: 'ROAD_SIGN_INSPECTION',
      corridorId: String(nh332._id),
      stableSegmentCode: seg0.segmentCode,
      latitude: seg0.centroid.coordinates[1],
      longitude: seg0.centroid.coordinates[0],
      observedAt: '2026-12-18T09:00:00Z',
      evidenceCategory: 'AUTHORITATIVE_DATA',
      dataSource: 'LABELLED_SIGN_BENCHMARK',
      dayNightCondition: 'DAYTIME',
      structuredPayload: {
        referenceSignCategory: 'SPEED_LIMIT_50',
        predictedSignCategory: 'SPEED_LIMIT_50',
        humanConfirmedSignCategory: 'SPEED_LIMIT_50',
        verifiedSignText: '50',
        ocrOutputText: '50',
        gtBbox: { x: 100, y: 80, width: 60, height: 60 },
        predBbox: { x: 102, y: 82, width: 58, height: 58 },
        predScore: 0.91,
        occlusionLevel: 'NONE'
      }
    });

    // Intervention DiD: treated + control before/after
    const didRows = [
      { siteRole: 'TREATED', phase: 'BEFORE', val: 72, t: '2026-11-01T08:00:00Z' },
      { siteRole: 'TREATED', phase: 'BEFORE', val: 70, t: '2026-11-02T08:00:00Z' },
      { siteRole: 'TREATED', phase: 'AFTER', val: 60, t: '2026-12-01T08:00:00Z' },
      { siteRole: 'TREATED', phase: 'AFTER', val: 58, t: '2026-12-02T08:00:00Z' },
      { siteRole: 'CONTROL', phase: 'BEFORE', val: 68, t: '2026-11-01T09:00:00Z' },
      { siteRole: 'CONTROL', phase: 'BEFORE', val: 66, t: '2026-11-02T09:00:00Z' },
      { siteRole: 'CONTROL', phase: 'AFTER', val: 66, t: '2026-12-01T09:00:00Z' },
      { siteRole: 'CONTROL', phase: 'AFTER', val: 64, t: '2026-12-02T09:00:00Z' }
    ];
    for (const d of didRows) {
      records.push({
        domain: 'INTERVENTION_EFFECTIVENESS',
        observationType: 'INTERVENTION_BEFORE_AFTER',
        corridorId: String(nh332._id),
        stableSegmentCode: seg0.segmentCode,
        latitude: seg0.centroid.coordinates[1],
        longitude: seg0.centroid.coordinates[0],
        observedAt: d.t,
        measurementValue: d.val,
        measurementUnit: 'km/h',
        evidenceCategory: 'AUTHORITATIVE_DATA',
        dataSource: 'BEFORE_AFTER_PILOT',
        structuredPayload: { siteRole: d.siteRole, phase: d.phase }
      });
    }

    const impRes = await request(app)
      .post('/api/v11/validation/import')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ format: 'json', records });
    expect(impRes.status).toBe(201);
    expect(impRes.body.data.acceptedCount).toBe(records.length);

    // Speed Intelligence transitions to PRELIMINARY_EVALUATION with leakage-free baselines
    const speedRes = await request(app).get(`/api/v11/validation/speed?corridorId=${nh332._id}`);
    expect(speedRes.status).toBe(200);
    expect(speedRes.body.data.evaluationStatus).toBe('PRELIMINARY_EVALUATION');
    expect(speedRes.body.data.operatingSpeedPrediction.overall.mae).toBeTypeOf('number');
    expect(speedRes.body.data.baselineComparison.operatingSpeedBaselines.leakageAudit.leakageFree).toBe(true);

    // SpeedGuard suppresses the record missing verifiedPostedLimitKmh
    const sgRes = await request(app).get(`/api/v11/validation/speedguard?corridorId=${nh332._id}`);
    expect(sgRes.body.data.sampleSize).toBe(1);
    expect(sgRes.body.data.enforcementPolicyGuardrails.suppressedRecordsMissingVerifiedLimitOrRef).toBe(1);

    // SignAudit computes CER=0, IoU>0.8, AP@0.5=1
    const signRes = await request(app).get(`/api/v11/validation/signaudit?corridorId=${nh332._id}`);
    expect(signRes.body.data.automatedModelEvaluation.ocrCharacterErrorRate.mean).toBe(0);
    expect(signRes.body.data.automatedModelEvaluation.detectionAveragePrecisionAt50.averagePrecision).toBe(1);

    // Interventions computes exact DiD = (-12) - (-2) = -10
    const intRes = await request(app).get(`/api/v11/validation/interventions?corridorId=${nh332._id}`);
    expect(intRes.body.data.beforeAfterAndControlEvaluation.differenceInDifferences.didEstimate).toBe(-10);

    // Trigger persisted evaluation run
    const evalRun = await request(app)
      .post('/api/v11/validation/evaluate')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ corridorId: String(nh332._id) });
    expect(evalRun.status).toBe(201);
    expect(evalRun.body.data.runCode).toMatch(/^V11-VAL-/);

    // Exports: JSON, CSV, PDF, Observations CSV, and all 7 domain templates
    const expJson = await request(app).get('/api/v11/validation/export?format=json');
    expect(expJson.status).toBe(200);
    expect(expJson.body.data.strictCategorySections).toHaveProperty('SOFTWARE_TEST_RESULTS');
    expect(expJson.body.data.strictCategorySections).toHaveProperty('SIMULATION_RESULTS');
    expect(expJson.body.data.strictCategorySections).toHaveProperty('EMPIRICAL_FIELD_RESULTS');
    expect(expJson.body.data.strictCategorySections).toHaveProperty('PROPOSED_FUTURE_EVALUATION');

    const expCsv = await request(app).get('/api/v11/validation/export?format=csv');
    expect(expCsv.status).toBe(200);
    expect(expCsv.text).toContain('EMPIRICAL_FIELD_RESULTS');

    const expPdf = await request(app).get('/api/v11/validation/export?format=pdf');
    expect(expPdf.status).toBe(200);
    expect(expPdf.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(expPdf.body).subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const expObs = await request(app).get('/api/v11/validation/export?scope=observations');
    expect(expObs.status).toBe(200);
    expect(expObs.text).toContain('observationId');

    for (const tplKey of ['speed', 'roadaudit', 'speedguard', 'signaudit', 'nightsight', 'budget', 'interventions']) {
      const tplRes = await request(app).get(`/api/v11/validation/export?template=${tplKey}`);
      expect(tplRes.status, `template ${tplKey}`).toBe(200);
      expect(tplRes.text).toContain('DEMONSTRATION_FIXTURE');
    }
  }, 60000);
});
