import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import { FieldSpeedObservation, NavigationRoute } from '../../server/src/models/index.js';
import { createVirtualCheckpointSection, evaluateCheckpointTraversal } from '../../server/src/services/v9/speedGuardService.js';

let app;
let nhCorrId;
let nhSegments = [];
let engineerToken;

describe('SpeedTwin Master Phases 0-9 — End-to-End Backend API Integration Suite', () => {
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

  it('Phase 0: registers engineer account, logs in, verifies /api/auth/me, and authenticates Bearer JWT', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .set('x-speedtwin-admin-key', 'speedtwin-local-bootstrap-dev')
      .send({
        name: 'Tamil Nadu Highway Engineer',
        email: 'engineer.tn@speedtwin.test',
        password: 'SafeRoads#2027',
        role: 'engineer'
      });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();

    const login = await request(app).post('/api/auth/login').send({
      email: 'engineer.tn@speedtwin.test',
      password: 'SafeRoads#2027'
    });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();
    engineerToken = login.body.token;

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${engineerToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('engineer.tn@speedtwin.test');
    expect(me.body.user.role).toBe('engineer');
  });

  it('Phases 2 & 3: dynamically analyses a route, generates offline pack, enforces GPS consent/accuracy/deviation, and isolates replay', async () => {
    // Seed a realistic 2.4 km Ambattur->Tiruvallur route segment geometry in MongoDB (no external dependency in unit test)
    const testRouteId = 'ROUTE-TEST-AMB-TRV-001';
    await NavigationRoute.create({
      routeId: testRouteId,
      cacheKey: 'test-amb-trv-car',
      provider: 'TOMTOM_ROUTING_V1',
      vehicleCategory: 'car',
      origin: { label: 'Ambattur, Tamil Nadu', latitude: 13.1018, longitude: 80.1612 },
      destination: { label: 'Tiruvallur, Tamil Nadu', latitude: 13.1120, longitude: 80.1410 },
      totalDistanceMetres: 2450,
      totalDistanceKm: 2.45,
      estimatedDurationSeconds: 210,
      estimatedDurationMinutes: 3.5,
      trafficDelaySeconds: 20,
      geometry: {
        type: 'LineString',
        coordinates: [
          [80.1612, 13.1018],
          [80.1565, 13.1045],
          [80.1515, 13.1068],
          [80.1462, 13.1095],
          [80.1410, 13.1120]
        ]
      },
      instructions: [
        {
          index: 0,
          text: 'Head west on CTH Road toward Avadi',
          maneuverType: 'DEPART',
          roadName: 'CTH Road',
          routeOffsetMetres: 0,
          location: [80.1612, 13.1018]
        },
        {
          index: 1,
          text: 'Continue onto Tiruvallur High Road',
          maneuverType: 'STRAIGHT',
          roadName: 'NH-716',
          routeOffsetMetres: 1200,
          location: [80.1515, 13.1068]
        },
        {
          index: 2,
          text: 'Arrive at Tiruvallur',
          maneuverType: 'ARRIVE',
          roadName: 'Tiruvallur Main Road',
          routeOffsetMetres: 2450,
          location: [80.1410, 13.1120]
        }
      ],
      expiresAt: new Date(Date.now() + 3600000)
    });

    // Dynamic Route Safety Analysis
    const analyse = await request(app).post(`/api/nav/routes/${testRouteId}/analyse?skipOverpass=true`);
    expect(analyse.status).toBe(200);
    expect(analyse.body.route.safetyAnalysisCompleted).toBe(true);
    expect(analyse.body.route.safetySegments.length).toBeGreaterThanOrEqual(4);
    expect(analyse.body.route.continuousZones.length).toBeGreaterThanOrEqual(1);
    expect(analyse.body.route.safetySegments[0].driverGuidance.doesNotGuaranteeSafeDriving).toBe(true);

    // Offline Route Safety Pack
    const pack = await request(app).get(`/api/nav/routes/${testRouteId}/offline-pack`);
    expect(pack.status).toBe(200);
    expect(pack.body.offlinePack.safetySegments.length).toBe(analyse.body.route.safetySegments.length);
    expect(pack.body.offlinePack.licenceNotice).toContain('ODbL');

    // Consent gate for LIVE_GPS_MODE
    const noConsent = await request(app).post('/api/nav/sessions/start').send({
      routeId: testRouteId,
      mode: 'LIVE_GPS_MODE',
      consentGranted: false
    });
    expect(noConsent.status).toBe(400);

    // Start LIVE_GPS_MODE with consent
    const liveStart = await request(app)
      .post('/api/nav/sessions/start')
      .set('x-speedtwin-session', 'driver-live-1')
      .send({ routeId: testRouteId, mode: 'LIVE_GPS_MODE', consentGranted: true });
    expect(liveStart.status).toBe(201);
    const liveCode = liveStart.body.session.sessionCode;

    // Replay step MUST be rejected on LIVE_GPS_MODE
    const illegalReplay = await request(app)
      .post(`/api/nav/sessions/${liveCode}/replay-step`)
      .set('x-speedtwin-session', 'driver-live-1')
      .send({ stepMeters: 400 });
    expect(illegalReplay.status).toBe(400);

    // Low GPS accuracy (> 55m) MUST suppress active safety guidance
    const poorGps = await request(app)
      .post(`/api/nav/sessions/${liveCode}/update`)
      .set('x-speedtwin-session', 'driver-live-1')
      .send({ latitude: 13.1018, longitude: 80.1612, horizontalAccuracyM: 88, speedKmh: 45 });
    expect(poorGps.status).toBe(200);
    expect(poorGps.body.gpsQualityStatus).toBe('LOW_ACCURACY_GPS');
    expect(poorGps.body.driverGuidance.guidanceStatus).toBe('SUPPRESSED_LOW_GPS_ACCURACY');

    // Accurate on-route fix (use timestamps relative to now with realistic ~35 km/h travel time across ~590m)
    const baseFixMs = Date.now() + 60000;
    const goodFix = await request(app)
      .post(`/api/nav/sessions/${liveCode}/update`)
      .set('x-speedtwin-session', 'driver-live-1')
      .send({
        latitude: 13.1045,
        longitude: 80.1565,
        horizontalAccuracyM: 7,
        speedKmh: 52,
        timestampIso: new Date(baseFixMs).toISOString()
      });
    expect(goodFix.status).toBe(200);
    expect(goodFix.body.gpsQualityStatus).toBe('VALID');
    expect(goodFix.body.activeSegment).toBeTruthy();
    expect(goodFix.body.navigationProgress.remainingDistanceMetres).toBeGreaterThan(0);

    // 2 consecutive off-route fixes trigger CONFIRMED route deviation
    await request(app)
      .post(`/api/nav/sessions/${liveCode}/update`)
      .set('x-speedtwin-session', 'driver-live-1')
      .send({
        latitude: 13.1080,
        longitude: 80.1650,
        horizontalAccuracyM: 8,
        speedKmh: 40,
        timestampIso: new Date(baseFixMs + 60000).toISOString()
      });
    const dev2 = await request(app)
      .post(`/api/nav/sessions/${liveCode}/update`)
      .set('x-speedtwin-session', 'driver-live-1')
      .send({
        latitude: 13.1085,
        longitude: 80.1655,
        horizontalAccuracyM: 8,
        speedKmh: 40,
        timestampIso: new Date(baseFixMs + 70000).toISOString()
      });
    expect(dev2.status).toBe(200);
    expect(dev2.body.navigationProgress.deviationDetected).toBe(true);
    expect(dev2.body.navigationProgress.rerouteRecommended).toBe(true);

    // Simulated Demonstration Mode works with explicit simulated banner
    const simStart = await request(app)
      .post('/api/nav/sessions/start')
      .set('x-speedtwin-session', 'demo-driver-1')
      .send({ routeId: testRouteId, mode: 'SIMULATED_DEMONSTRATION_MODE', consentGranted: false });
    expect(simStart.status).toBe(201);
    const simStep = await request(app)
      .post(`/api/nav/sessions/${simStart.body.session.sessionCode}/replay-step`)
      .set('x-speedtwin-session', 'demo-driver-1')
      .send({ stepMeters: 500, simulatedSpeedKmh: 55 });
    expect(simStep.status).toBe(200);
    expect(simStep.body.isSimulatedReplay).toBe(true);
    expect(simStep.body.disclaimer).toContain('SIMULATED DEMONSTRATION REPLAY');
  });

  it('Phases 4-7: persists & reviews RoadDesignAssessment, returns k>=3 SpeedGuard heatmap, SignAudit conflicts/validation, and NightSight comparison', async () => {
    const segId = String(nhSegments[0]._id);

    // Phase 4: Generate & Persist RoadDesignAssessment + Review
    const gen = await request(app)
      .post(`/api/v9/roadaudit/assessments/${segId}?includeElevation=false`)
      .set('Authorization', `Bearer ${engineerToken}`);
    expect(gen.status).toBe(200);
    expect(gen.body.assessment._id).toBeTruthy();

    const rev = await request(app)
      .post(`/api/v9/roadaudit/assessments/${gen.body.assessment._id}/review`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ status: 'APPROVED', notes: 'Verified rural shoulder condition' });
    expect(rev.status).toBe(200);
    expect(rev.body.reviewStatus).toBe('APPROVED');

    // Phase 5: Privacy-preserving SpeedGuard heatmap + WRONG_CROSSING_ORDER & DUPLICATE_CROSSING
    const hm = await request(app).get(`/api/v9/speedguard/heatmap/${nhCorrId}`);
    expect(hm.status).toBe(200);
    expect(hm.body.heatmap.minimumAggregationThresholdJourneys).toBe(3);
    expect(hm.body.heatmap.cells.length).toBe(nhSegments.length);
    expect(hm.body.heatmap.cells[0].suppressedForPrivacyAndSampleSize).toBe(true);

    const cp = await createVirtualCheckpointSection({
      corridorId: nhCorrId,
      name: 'NH-332 Phase 5 Quality Gate Checkpoint',
      entrySegmentCode: nhSegments[0].segmentCode,
      exitSegmentCode: nhSegments[3].segmentCode
    });
    const entryCoord = cp.entryLocation.coordinates;
    const exitCoord = cp.exitLocation.coordinates;
    const wrongOrder = await evaluateCheckpointTraversal({
      checkpointId: cp._id,
      journeyId: 'JRN-REV-1',
      gpsPoints: [
        { longitude: exitCoord[0], latitude: exitCoord[1], timestamp: 1766100000000, accuracyMetres: 8 },
        { longitude: entryCoord[0], latitude: entryCoord[1], timestamp: 1766100025000, accuracyMetres: 8 }
      ]
    });
    expect(wrongOrder.qualityValidation.validForAnalytics).toBe(false);
    expect(wrongOrder.qualityValidation.rejectionFlags).toContain('WRONG_CROSSING_ORDER');

    const okCross = await evaluateCheckpointTraversal({
      checkpointId: cp._id,
      journeyId: 'JRN-DUP-1',
      gpsPoints: [
        { longitude: entryCoord[0], latitude: entryCoord[1], timestamp: 1766100000000, accuracyMetres: 8 },
        { longitude: exitCoord[0], latitude: exitCoord[1], timestamp: 1766100025000, accuracyMetres: 8 }
      ]
    });
    expect(okCross.qualityValidation.validForAnalytics).toBe(true);

    const dupCross = await evaluateCheckpointTraversal({
      checkpointId: cp._id,
      journeyId: 'JRN-DUP-1',
      gpsPoints: [
        { longitude: entryCoord[0], latitude: entryCoord[1], timestamp: 1766100100000, accuracyMetres: 8 },
        { longitude: exitCoord[0], latitude: exitCoord[1], timestamp: 1766100125000, accuracyMetres: 8 }
      ]
    });
    expect(dupCross.qualityValidation.validForAnalytics).toBe(false);
    expect(dupCross.qualityValidation.rejectionFlags).toContain('DUPLICATE_CROSSING');

    // Phase 6: SignAudit conflicts & honest validation ledger
    const conf = await request(app).get(`/api/v9/signaudit/conflicts/${segId}`);
    expect(conf.status).toBe(200);
    expect(typeof conf.body.conflictDetected).toBe('boolean');

    const signVal = await request(app).get('/api/v9/signaudit/validation');
    expect(signVal.status).toBe(200);
    expect(signVal.body.validation.status).toBe('NOT_EVALUATED');

    // Phase 7: NightSight paired Day / Twilight / Night comparison
    const night = await request(app).get(`/api/v9/nightsight/day-night-compare/${segId}`);
    expect(night.status).toBe(200);
    expect(night.body.comparison.scenarios.DAYTIME).toBeTruthy();
    expect(night.body.comparison.scenarios.TWILIGHT).toBeTruthy();
    expect(night.body.comparison.scenarios.NIGHTTIME).toBeTruthy();
  });

  it('Phase 8: full Self-Learning Digital Twin lifecycle, simulated isolation guardrail, human approval, and safe rollback', async () => {
    const seg = nhSegments[1];
    const segId = String(seg._id);

    // Seed isolated pre-intervention baseline field speed observation so before/after speed delta is computable
    await FieldSpeedObservation.create({
      observationCode: 'OBS-MASTER-P8-001',
      dedupeHash: 'master-p8-hash-001',
      journeyId: 'MASTER-P8-BASE-1',
      anonymousCollectorId: 'master-p8-collector',
      corridorId: nhCorrId,
      segmentId: seg._id,
      segmentCode: seg.segmentCode,
      location: { type: 'Point', coordinates: seg.centroid.coordinates },
      observedSpeedKmh: 61.0,
      vehicleCategory: 'CAR_LMV',
      sourceType: 'INDEPENDENT_TRAFFIC_SURVEY',
      gpsAccuracyMetres: 6,
      acceptedForValidation: true,
      observedAt: new Date('2026-10-01T10:00:00Z')
    });

    // 1. Create intervention tracker with frozen baseline
    const created = await request(app)
      .post('/api/v10/self-learning/interventions')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        segmentId: segId,
        interventionCode: 'GATEWAY_RUMBLE_SIGNAGE',
        interventionName: 'Village Gateway Rumble Strips & Warning Signs',
        estimatedCostINR: 450000
      });
    expect(created.status).toBe(201);
    const trackerId = created.body.tracker._id;
    expect(created.body.tracker.baselineFrozen).toBeTruthy();

    // 2. Advance status to IMPLEMENTED
    const impl = await request(app)
      .patch(`/api/v10/self-learning/interventions/${trackerId}/status`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ status: 'IMPLEMENTED', actualCostINR: 430000, notes: 'Installed on NH-332 village approach' });
    expect(impl.status).toBe(200);
    expect(impl.body.tracker.status).toBe('IMPLEMENTED');

    // 3. Record SIMULATED_DEMO outcome -> must stay isolated and CANNOT be approved into production weights
    const simOutcome = await request(app)
      .post(`/api/v10/self-learning/interventions/${trackerId}/outcomes`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        dataSourceMode: 'SIMULATED_DEMO',
        observationWindowDays: 30,
        sampleObservationCount: 80,
        meanOperatingSpeedKmh: 48.0,
        p85OperatingSpeedKmh: 55.0
      });
    expect(simOutcome.status).toBe(200);
    expect(simOutcome.body.tracker.evaluationSummary.outcomeStatus).toBe('SIMULATED_DEMO_ONLY');

    const dryRunCand = await request(app)
      .post('/api/v10/self-learning/adaptive-candidates/propose')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ allowSimulatedDryRun: true });
    expect(dryRunCand.status).toBe(201);
    expect(dryRunCand.body.candidate.trainingDataOrigin).toBe('SIMULATED_DRY_RUN_BLOCKED_FROM_PROD');

    // Attempt to approve simulated candidate -> MUST BE REJECTED (400 SAFETY GUARDRAIL)
    const blockedApprove = await request(app)
      .post(`/api/v10/self-learning/adaptive-candidates/${dryRunCand.body.candidate._id}/review`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ decision: 'APPROVE' });
    expect(blockedApprove.status).toBe(400);

    // 4. Now record VERIFIED_FIELD_DATA outcome -> populates verified KB, allows proposal, approval, and rollback
    const verifiedOutcome = await request(app)
      .post(`/api/v10/self-learning/interventions/${trackerId}/outcomes`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        dataSourceMode: 'VERIFIED_FIELD_DATA',
        observationWindowDays: 45,
        sampleObservationCount: 75,
        meanOperatingSpeedKmh: 49.5,
        p85OperatingSpeedKmh: 56.0
      });
    expect(verifiedOutcome.status).toBe(200);
    expect(verifiedOutcome.body.tracker.evaluationSummary.outcomeStatus).toBe('EVALUATED_VERIFIED');
    expect(verifiedOutcome.body.tracker.status).toBe('EVALUATED');

    const kb = await request(app).get('/api/v10/self-learning/knowledge-base');
    expect(kb.status).toBe(200);
    expect(kb.body.verifiedCount).toBeGreaterThanOrEqual(1);

    const similar = await request(app).get(`/api/v10/self-learning/similar-roads/${segId}?limit=3`);
    expect(similar.status).toBe(200);
    expect(similar.body.similarSegments.length).toBe(3);
    expect(similar.body.similarSegments[0].whySimilar.length).toBeGreaterThan(0);

    const drift = await request(app).get('/api/v10/self-learning/drift');
    expect(drift.status).toBe(200);
    expect(drift.body.drift.status).toBe('INSUFFICIENT_DATA');

    const realCand = await request(app)
      .post('/api/v10/self-learning/adaptive-candidates/propose')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({});
    expect(realCand.status).toBe(201);
    expect(realCand.body.candidate.trainingDataOrigin).toBe('VERIFIED_FIELD_OUTCOMES_ONLY');

    const approve = await request(app)
      .post(`/api/v10/self-learning/adaptive-candidates/${realCand.body.candidate._id}/review`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ decision: 'APPROVE', notes: 'Approved verified gateway effect prior' });
    expect(approve.status).toBe(200);
    expect(approve.body.candidate.status).toBe('APPROVED_ACTIVE');

    const rollback = await request(app)
      .post(`/api/v10/self-learning/adaptive-candidates/${realCand.body.candidate._id}/rollback`)
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ reason: 'Verification rollback test' });
    expect(rollback.status).toBe(200);
    expect(rollback.body.candidate.status).toBe('ROLLED_BACK');
  });

  it('Phase 9: returns 7-domain comprehensive scientific validation report and downloadable CSV templates', async () => {
    const val = await request(app).get('/api/v10/validation/comprehensive');
    expect(val.status).toBe(200);
    expect(val.body.report.taxonomy).toHaveLength(6);
    expect(val.body.report.availableFieldCsvTemplates).toHaveLength(7);
    expect(val.body.report.domains.riskRankingVsHistoricalCrashes.status).toBe('NOT_EVALUATED');
    expect(val.body.report.domains.signAuditAi.status).toBe('NOT_EVALUATED');

    const csv = await request(app).get('/api/v10/field/templates/crashes.csv');
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('crashRefId');
    expect(csv.text).toContain('TN_POLICE_IRAD');
  });
});
