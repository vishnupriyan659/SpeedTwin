import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import {
  AuditLog,
  FieldSpeedObservation,
  HistoricalCrashRecord,
  ModelConfiguration,
  NavigationRoute
} from '../../server/src/models/index.js';
import { signAuthToken } from '../../server/src/controllers/authController.js';
import { computeRegressionErrorMetrics } from '../../server/src/services/v10/speedPredictionValidationService.js';
import { optimiseCorridorBudget } from '../../server/src/services/optimisation/budgetOptimiserService.js';
import { loadCountryPack } from '../../server/src/config/countryPack.js';

let app;
let nhCorrId;
let nhSegments = [];
let engineerToken;
let viewerToken;

describe('SpeedTwin Final Independent Backend QA Audit — Bug-Fix Regression & Oracle Suite', () => {
  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    app = createApp();
    const seeded = await seedDemoCorridors({ skipDbConnect: true, forceReseed: true });
    nhCorrId = String(seeded[0]._id);
    const bundle = await request(app).get(`/api/corridors/${nhCorrId}/map-bundle`);
    nhSegments = bundle.body.segments;

    // Provision engineer via authorized bootstrap key
    const engReg = await request(app)
      .post('/api/auth/register')
      .set('x-speedtwin-admin-key', 'speedtwin-local-bootstrap-dev')
      .send({
        name: 'QA Lead Engineer',
        email: 'qa.engineer@speedtwin.test',
        password: 'StrongPassword#2027',
        role: 'engineer'
      });
    engineerToken = engReg.body.token;
  }, 120000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('BUG-QA-01: blocks self-assigned privileged roles, enforces viewer default, blocks production header spoofing, and never exposes passwordHash', async () => {
    // 1. Public attempt to self-assign engineer or admin MUST return 403
    const escEng = await request(app).post('/api/auth/register').send({
      name: 'Attacker',
      email: 'attacker@evil.test',
      password: 'Password1234',
      role: 'engineer'
    });
    expect(escEng.status).toBe(403);

    const escAdmin = await request(app).post('/api/auth/register').send({
      name: 'Attacker2',
      email: 'attacker2@evil.test',
      password: 'Password1234',
      role: 'admin'
    });
    expect(escAdmin.status).toBe(403);

    // 2. Invalid email rejected with 400
    const badEmail = await request(app).post('/api/auth/register').send({
      name: 'Bad Email',
      email: 'not-an-email',
      password: 'Password1234'
    });
    expect(badEmail.status).toBe(400);

    // 3. Public registration without role defaults to read-only viewer & never returns passwordHash
    const pubReg = await request(app).post('/api/auth/register').send({
      name: 'Public Citizen',
      email: 'citizen@public.test',
      password: 'Password1234'
    });
    expect(pubReg.status).toBe(201);
    expect(pubReg.body.user.role).toBe('viewer');
    expect(pubReg.body.user.passwordHash).toBeUndefined();
    viewerToken = pubReg.body.token;

    // 4. Viewer JWT blocked from privileged engineering writes (403)
    const viewerWrite = await request(app)
      .post('/api/v10/self-learning/interventions')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ segmentId: nhSegments[0]._id, interventionCode: 'TEST', interventionName: 'Test' });
    expect(viewerWrite.status).toBe(403);

    // 5. Expired token rejected (401)
    const expired = signAuthToken({ sub: 'expired-user', role: 'engineer' }, -60);
    const expRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(expRes.status).toBe(401);

    // 6. Production mode rejects x-speedtwin-role header spoofing without Bearer JWT (401)
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const spoofed = await request(app)
        .post('/api/v10/self-learning/interventions')
        .set('x-speedtwin-role', 'engineer')
        .send({ segmentId: nhSegments[0]._id, interventionCode: 'SPOOF', interventionName: 'Spoof' });
      expect(spoofed.status).toBe(401);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('BUG-QA-03: /api/health reports accurate database fallback status and service readiness', async () => {
    const h = await request(app).get('/api/health');
    expect(h.status).toBe(200);
    expect(h.body.version).toBe('v9.0.0');
    expect(h.body.apiVersion).toBe('v10.0.0-phases0to9');
    expect(h.body.database.cloudPrimaryConnected).toBe(false);
    expect(h.body.database.isFallbackDatabase).toBe(true);
    expect(h.body.services.registeredEndpointsCount).toBe(181);
  });

  it('BUG-QA-04, 05, 08, 10, 11, 12, 15: verifies non-null frozen baseline, real AuditLog persistence, INSUFFICIENT_SAMPLE KB gate, terminal candidate lock, ModelConfiguration persistence & rollback', async () => {
    const seg = nhSegments[2];
    const segId = String(seg._id);

    // Seed an isolated pre-intervention baseline speed observation so before/after speed delta is computable
    await FieldSpeedObservation.create({
      observationCode: 'OBS-QA-BASE-001',
      dedupeHash: 'qa-base-hash-001',
      journeyId: 'QA-BASE-JRN-1',
      anonymousCollectorId: 'qa-collector',
      corridorId: nhCorrId,
      segmentId: seg._id,
      segmentCode: seg.segmentCode,
      location: { type: 'Point', coordinates: seg.centroid.coordinates },
      observedSpeedKmh: 62.5,
      vehicleCategory: 'CAR_LMV',
      sourceType: 'INDEPENDENT_TRAFFIC_SURVEY',
      gpsAccuracyMetres: 6,
      acceptedForValidation: true,
      observedAt: new Date('2026-10-01T10:00:00Z')
    });

    // Create tracker -> baselineFrozen must capture REAL RoadSegment values (not null!)
    const tr = await request(app)
      .post('/api/v10/self-learning/interventions')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        segmentId: segId,
        interventionCode: 'QA_SPEED_HUMPS',
        interventionName: 'QA Village Approach Traffic Calming',
        estimatedCostINR: 350000
      });
    expect(tr.status).toBe(201);
    const trackerId = tr.body.tracker._id;
    expect(tr.body.tracker.baselineFrozen.personalRiskScore).not.toBeNull();
    expect(tr.body.tracker.baselineFrozen.evidenceCompletenessPct).not.toBeNull();

    // Verify AuditLog actually persisted in MongoDB (BUG-QA-10)
    const auditCreated = await AuditLog.findOne({ eventType: 'INTERVENTION_TRACKER_CREATED', segmentId: seg._id }).lean();
    expect(auditCreated).toBeTruthy();

    // BUG-QA-05: Record INSUFFICIENT_SAMPLE (n=4) verified outcome -> MUST NOT enter verified KB
    const smallOut = await request(app)
      .post(`/api/v10/self-learning/interventions/${trackerId}/outcomes`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        dataSourceMode: 'VERIFIED_FIELD_DATA',
        observationWindowDays: 10,
        sampleObservationCount: 4,
        meanOperatingSpeedKmh: 45
      });
    expect(smallOut.status).toBe(200);
    expect(smallOut.body.tracker.evaluationSummary.outcomeStatus).toBe('INSUFFICIENT_SAMPLE');

    const kbBefore = await request(app).get('/api/v10/self-learning/knowledge-base');
    const qaEntryBefore = kbBefore.body.entries.find((e) => e.interventionCode === 'QA_SPEED_HUMPS');
    expect(qaEntryBefore).toBeUndefined();

    // Now record valid VERIFIED_FIELD_DATA (n=60, 40 days) -> enters verified KB
    const goodOut = await request(app)
      .post(`/api/v10/self-learning/interventions/${trackerId}/outcomes`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        dataSourceMode: 'VERIFIED_FIELD_DATA',
        observationWindowDays: 40,
        sampleObservationCount: 60,
        meanOperatingSpeedKmh: 46.5,
        p85OperatingSpeedKmh: 53.0
      });
    expect(goodOut.status).toBe(200);
    expect(goodOut.body.tracker.evaluationSummary.outcomeStatus).toBe('EVALUATED_VERIFIED');

    // Propose candidate, reject it, then verify re-approving a REJECTED candidate is blocked (BUG-QA-04)
    const prop1 = await request(app)
      .post('/api/v10/self-learning/adaptive-candidates/propose')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({});
    expect(prop1.status).toBe(201);
    const rej = await request(app)
      .post(`/api/v10/self-learning/adaptive-candidates/${prop1.body.candidate._id}/review`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ decision: 'REJECT', notes: 'Hold for additional monsoon data' });
    expect(rej.status).toBe(200);
    expect(rej.body.candidate.status).toBe('REJECTED');

    const reApprove = await request(app)
      .post(`/api/v10/self-learning/adaptive-candidates/${prop1.body.candidate._id}/review`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ decision: 'APPROVE' });
    expect(reApprove.status).toBe(400);

    // Propose fresh candidate, approve it -> verify ModelConfiguration actually persists calibrationVersion & adaptivePriors (BUG-QA-12)
    const prop2 = await request(app)
      .post('/api/v10/self-learning/adaptive-candidates/propose')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({});
    const app2 = await request(app)
      .post(`/api/v10/self-learning/adaptive-candidates/${prop2.body.candidate._id}/review`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ decision: 'APPROVE', notes: 'Verified single-site calibration' });
    expect(app2.status).toBe(200);

    const cfgAfterApprove = await ModelConfiguration.findOne().sort({ updatedAt: -1 }).lean();
    expect(cfgAfterApprove.calibrationVersion).toBe(prop2.body.candidate.versionTag);
    expect(Object.keys(cfgAfterApprove.adaptivePriors || {}).length).toBeGreaterThanOrEqual(1);

    // Roll back -> verify ModelConfiguration cleanly restored to baseline
    const rb = await request(app)
      .post(`/api/v10/self-learning/adaptive-candidates/${prop2.body.candidate._id}/rollback`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ reason: 'QA rollback check' });
    expect(rb.status).toBe(200);
    const cfgAfterRollback = await ModelConfiguration.findOne().sort({ updatedAt: -1 }).lean();
    expect(cfgAfterRollback.calibrationVersion).toBe('baseline');

    // Verify similar-roads returns real non-null personalRiskScore & genuine cosine similarity (BUG-QA-08)
    const sim = await request(app).get(`/api/v10/self-learning/similar-roads/${segId}?limit=5`);
    expect(sim.status).toBe(200);
    expect(sim.body.similarSegments[0].personalRiskScore).not.toBeNull();
    expect(sim.body.similarSegments[0].similarityScore).toBeGreaterThan(0.5);
  });

  it('BUG-QA-06 & 07: rejects out-of-order timestamps, ignores duplicates, detects wrong-way travel & stationary state, and handles route re-entry', async () => {
    const routeId = 'ROUTE-QA-EDGE-001';
    await NavigationRoute.create({
      routeId,
      cacheKey: 'qa-edge-route',
      provider: 'TOMTOM_ROUTING_V1',
      vehicleCategory: 'car',
      origin: { label: 'Start', latitude: 13.1000, longitude: 80.1500 },
      destination: { label: 'End', latitude: 13.1000, longitude: 80.1700 }, // Due East (~90 deg bearing)
      totalDistanceMetres: 2160,
      totalDistanceKm: 2.16,
      estimatedDurationSeconds: 180,
      estimatedDurationMinutes: 3.0,
      geometry: {
        type: 'LineString',
        coordinates: [
          [80.1500, 13.1000],
          [80.1550, 13.1000],
          [80.1600, 13.1000],
          [80.1650, 13.1000],
          [80.1700, 13.1000]
        ]
      },
      instructions: [],
      expiresAt: new Date(Date.now() + 3600000)
    });
    await request(app).post(`/api/nav/routes/${routeId}/analyse?skipOverpass=true`);

    const start = await request(app)
      .post('/api/nav/sessions/start')
      .set('x-speedtwin-session', 'qa-driver-edge')
      .send({ routeId, mode: 'LIVE_GPS_MODE', consentGranted: true });
    const code = start.body.session.sessionCode;

    // Initial valid fix heading East (90 deg)
    const f1 = await request(app)
      .post(`/api/nav/sessions/${code}/update`)
      .set('x-speedtwin-session', 'qa-driver-edge')
      .send({ latitude: 13.1000, longitude: 80.1520, horizontalAccuracyM: 6, speedKmh: 45, headingDeg: 90, timestamp: 1766200010000 });
    expect(f1.body.accepted).toBe(true);
    expect(f1.body.wrongDirectionDetected).toBe(false);
    expect(f1.body.isStationary).toBe(false);

    // Out-of-order timestamp (10 seconds EARLIER) -> rejected!
    const ooo = await request(app)
      .post(`/api/nav/sessions/${code}/update`)
      .set('x-speedtwin-session', 'qa-driver-edge')
      .send({ latitude: 13.1000, longitude: 80.1510, horizontalAccuracyM: 6, speedKmh: 45, headingDeg: 90, timestamp: 1766200000000 });
    expect(ooo.body.accepted).toBe(false);
    expect(ooo.body.gpsQualityStatus).toBe('REJECTED_OUT_OF_ORDER_TIMESTAMP');

    // Duplicate exact timestamp & position -> ignored!
    const dup = await request(app)
      .post(`/api/nav/sessions/${code}/update`)
      .set('x-speedtwin-session', 'qa-driver-edge')
      .send({ latitude: 13.1000, longitude: 80.1520, horizontalAccuracyM: 6, speedKmh: 45, headingDeg: 90, timestamp: 1766200010000 });
    expect(dup.body.accepted).toBe(false);
    expect(dup.body.gpsQualityStatus).toBe('DUPLICATE_GPS_FIX_IGNORED');

    // Wrong travel direction (heading West = 270 deg on an Eastbound 90 deg segment at 40 km/h)
    const wrongWay = await request(app)
      .post(`/api/nav/sessions/${code}/update`)
      .set('x-speedtwin-session', 'qa-driver-edge')
      .send({ latitude: 13.1000, longitude: 80.1525, horizontalAccuracyM: 6, speedKmh: 40, headingDeg: 270, timestamp: 1766200018000 });
    expect(wrongWay.body.accepted).toBe(true);
    expect(wrongWay.body.wrongDirectionDetected).toBe(true);

    // Stationary fix
    const stat = await request(app)
      .post(`/api/nav/sessions/${code}/update`)
      .set('x-speedtwin-session', 'qa-driver-edge')
      .send({ latitude: 13.1000, longitude: 80.1525, horizontalAccuracyM: 6, speedKmh: 0.5, headingDeg: 90, timestamp: 1766200028000 });
    expect(stat.body.isStationary).toBe(true);

    // Route deviation (2 off-route fixes) followed by Route Re-Entry -> deviation resets to false!
    await request(app)
      .post(`/api/nav/sessions/${code}/update`)
      .set('x-speedtwin-session', 'qa-driver-edge')
      .send({ latitude: 13.1020, longitude: 80.1550, horizontalAccuracyM: 6, speedKmh: 35, headingDeg: 90, timestamp: 1766200060000 });
    const devConfirmed = await request(app)
      .post(`/api/nav/sessions/${code}/update`)
      .set('x-speedtwin-session', 'qa-driver-edge')
      .send({ latitude: 13.1021, longitude: 80.1555, horizontalAccuracyM: 6, speedKmh: 35, headingDeg: 90, timestamp: 1766200070000 });
    expect(devConfirmed.body.navigationProgress.deviationDetected).toBe(true);

    const reEntry = await request(app)
      .post(`/api/nav/sessions/${code}/update`)
      .set('x-speedtwin-session', 'qa-driver-edge')
      .send({ latitude: 13.1000, longitude: 80.1570, horizontalAccuracyM: 6, speedKmh: 40, headingDeg: 90, timestamp: 1766200100000 });
    expect(reEntry.body.navigationProgress.deviationDetected).toBe(false);
  });

  it('BUG-QA-09, 11 & 13: independently verifies exact statistical math, crash-ranking evaluation, and negative budget rejection', async () => {
    // BUG-QA-09: Even-n MedAE, MAE, RMSE, Bias exact oracle
    // Pairs: errors = [+2, -4, +6, -8] -> abs = [2, 4, 6, 8]
    // MAE = (2+4+6+8)/4 = 5.0; RMSE = sqrt((4+16+36+64)/4) = sqrt(30) = 5.48; MedAE = (4+6)/2 = 5.0; Bias = -1.0
    const stats = computeRegressionErrorMetrics([
      { predicted: 52, observed: 50 },
      { predicted: 46, observed: 50 },
      { predicted: 56, observed: 50 },
      { predicted: 42, observed: 50 }
    ]);
    expect(stats.maeKmh).toBe(5);
    expect(stats.rmseKmh).toBe(5.48);
    expect(stats.medianAeKmh).toBe(5);
    expect(stats.meanBiasKmh).toBe(-1);

    // BUG-QA-13: Negative budget throws 400 in service AND API
    const pack = loadCountryPack('india');
    expect(() => optimiseCorridorBudget({ segments: nhSegments.slice(0, 5), budgetINR: -1000, countryPack: pack })).toThrow();
    const negApi = await request(app)
      .post('/api/budget/optimise')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ corridorId: nhCorrId, budgetINR: -50000 });
    expect(negApi.status).toBe(400);

    // Zero budget -> 0 cost & 0 allocations
    const zeroPlan = optimiseCorridorBudget({ segments: nhSegments.slice(0, 5), budgetINR: 0, countryPack: pack });
    expect(zeroPlan.totalCostINR).toBe(0);
    expect(zeroPlan.selectedAllocations).toHaveLength(0);

    // BUG-QA-11: Crash ranking validation genuinely evaluates non-demo HistoricalCrashRecords on real RoadSegments
    const topRiskSegs = [...nhSegments]
      .sort((a, b) => (b.quickSummary?.personalRisk || 0) - (a.quickSummary?.personalRisk || 0))
      .slice(0, 5);
    const syntheticDocs = [];
    for (let i = 0; i < 12; i++) {
      const s = topRiskSegs[i % topRiskSegs.length];
      syntheticDocs.push({
        crashCode: `QA-CR-${i}`,
        corridorId: nhCorrId,
        segmentId: s._id,
        segmentCode: s.segmentCode,
        location: { type: 'Point', coordinates: s.centroid.coordinates },
        occurredAt: new Date('2025-07-01T18:00:00Z'),
        reportedSeverity: 'GRIEVOUS_INJURY',
        sourceDataset: 'QA_ISOLATED_ORACLE_DATASET',
        provenanceStatus: 'AUTHORISED_IMPORT'
      });
    }
    await HistoricalCrashRecord.insertMany(syntheticDocs);
    try {
      const val = await request(app).get(`/api/v10/validation/comprehensive?corridorId=${nhCorrId}`);
      expect(val.status).toBe(200);
      const cr = val.body.report.domains.riskRankingVsHistoricalCrashes;
      expect(cr.status).toBe('PRELIMINARY_EVALUATION');
      expect(cr.matchedToSegmentsCount).toBe(12);
      expect(cr.metrics.top20PctCrashCaptureRate).toBeGreaterThan(0.5);
      expect(cr.metrics.liftOverRandomBaseline).toBeGreaterThan(2);
      expect(cr.metrics.prAuc).toBeGreaterThan(cr.metrics.randomBaselinePrAuc);
    } finally {
      await HistoricalCrashRecord.deleteMany({ sourceDataset: 'QA_ISOLATED_ORACLE_DATASET' });
    }
  });
});
