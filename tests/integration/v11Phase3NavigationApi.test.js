import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { NavigationRoute, NavigationSession, PostedSpeedLimit } from '../../server/src/models/index.js';
import { clearNavigationRouteCache } from '../../server/src/services/navigation/liveNavigationSessionService.js';

describe('SpeedTwin V11 Phase 3 — Predictive Navigation API Integration Suite', () => {
  let app;
  const routeId = 'NAVRT-PHASE3-INTEG-NH332';
  const nhCoords = [
    [79.5078, 11.9372],
    [79.5150, 11.9346],
    [79.5230, 11.9320],
    [79.5310, 11.9295],
    [79.5390, 11.9270],
    [79.5470, 11.9245],
    [79.5550, 11.9220]
  ];

  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    clearNavigationRouteCache();
    app = createApp();

    await NavigationRoute.create({
      routeId,
      cacheKey: 'phase3-integ-nh332',
      provider: 'OSRM_PUBLIC_DRIVING',
      vehicleCategory: 'car',
      origin: { label: 'Koliyanur, NH-332', latitude: nhCoords[0][1], longitude: nhCoords[0][0] },
      destination: { label: 'Valavanur, NH-332', latitude: nhCoords[nhCoords.length - 1][1], longitude: nhCoords[nhCoords.length - 1][0] },
      totalDistanceMetres: 5400,
      totalDistanceKm: 5.4,
      estimatedDurationSeconds: 420,
      estimatedDurationMinutes: 7.0,
      geometry: { type: 'LineString', coordinates: nhCoords },
      bbox: [79.505, 11.920, 79.560, 11.940],
      instructions: [
        { index: 0, text: 'Continue east on NH-332', maneuverType: 'STRAIGHT', routeOffsetMetres: 0, distanceToNextMetres: 2400, roadName: 'NH-332', location: nhCoords[0] },
        { index: 1, text: 'Turn slight right at Valavanur junction', maneuverType: 'TURN_RIGHT', routeOffsetMetres: 2400, distanceToNextMetres: 3000, roadName: 'NH-332', location: nhCoords[3] }
      ],
      alternatives: [
        {
          alternativeIndex: 1,
          totalDistanceMetres: 5900,
          totalDistanceKm: 5.9,
          estimatedDurationSeconds: 480,
          estimatedDurationMinutes: 8.0,
          trafficDelaySeconds: 0,
          geometry: {
            type: 'LineString',
            coordinates: nhCoords.map(([lng, lat]) => [lng, lat + 0.002])
          }
        }
      ],
      expiresAt: new Date(Date.now() + 3600000)
    });
  }, 60000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('POST /api/nav/routes/:routeId/analyse integrates Phase 2 enrichment, dynamic segments & alternative comparison', async () => {
    const res = await request(app).post(`/api/nav/routes/${routeId}/analyse?skipOverpass=true&skipWeather=true&skipIncidents=true`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.route.safetyAnalysisCompleted).toBe(true);
    expect(res.body.route.safetySegments.length).toBeGreaterThan(5);
    expect(res.body.route.safetySegments[0].stableSegmentId).toMatch(/^RSEG-/);
    expect(res.body.route.enrichmentSources.length).toBeGreaterThanOrEqual(1);
    expect(res.body.route.alternativeComparison.alternativesAvailable).toBe(true);

    const profRes = await request(app).get(`/api/nav/routes/${routeId}/safety-profile`);
    expect(profRes.status).toBe(200);
    expect(profRes.body.safetySegments.length).toBeGreaterThan(5);

    const hzRes = await request(app).get(`/api/nav/routes/${routeId}/upcoming-hazards?distanceAlongRouteM=100&lookAheadM=2500&speedKmh=60`);
    expect(hzRes.status).toBe(200);
    expect(hzRes.body.upcomingHazards.length).toBeGreaterThanOrEqual(1);
  });

  it('Full Navigation Session Lifecycle: consent, ownership, location matching, pause/resume, deviation, offline-pack & privacy delete', async () => {
    // 1. LIVE_GPS_MODE without consent is rejected (400)
    const noConsent = await request(app)
      .post('/api/nav/sessions')
      .set('x-speedtwin-session', 'driver-alpha')
      .send({ routeId, mode: 'LIVE_GPS_MODE', consentGranted: false });
    expect(noConsent.status).toBe(400);

    // 2. Start consented LIVE_GPS_MODE session with Tamil voice preference
    const startRes = await request(app)
      .post('/api/nav/sessions')
      .set('x-speedtwin-session', 'driver-alpha')
      .send({ routeId, mode: 'LIVE_GPS_MODE', consentGranted: true, preferredLanguage: 'ta-IN', persistHistoryConsented: false });
    expect(startRes.status).toBe(201);
    const sessionCode = startRes.body.session.sessionCode;
    expect(startRes.body.session.journeySourceType).toBe('LIVE_GPS');

    // 3. Ownership check: another caller cannot inspect or mutate driver-alpha's session
    const otherCaller = await request(app)
      .get(`/api/nav/sessions/${sessionCode}`)
      .set('x-speedtwin-session', 'intruder-beta');
    expect(otherCaller.status).toBe(404);

    // 4. Valid GPS location update returns unified driverGuidance + 6 speed categories + voice events
    const now = Date.now();
    const loc1 = await request(app)
      .post(`/api/nav/sessions/${sessionCode}/location`)
      .set('x-speedtwin-session', 'driver-alpha')
      .send({ latitude: 11.9355, longitude: 79.5125, accuracyMetres: 9, speedKmh: 62, headingDeg: 110, timestamp: now });
    expect(loc1.status).toBe(200);
    expect(loc1.body.matchStatus).toBe('MATCHED');
    expect(loc1.body.driverGuidance).toHaveProperty('currentSpeedKmh', 62);
    expect(loc1.body.driverGuidance).toHaveProperty('verifiedPostedLimitKmh');
    expect(loc1.body.driverGuidance).toHaveProperty('experimentalBenchmarkKmh');
    expect(Array.isArray(loc1.body.voiceGuidanceEvents)).toBe(true);

    // 5. Low GPS accuracy (~50m ahead in 3s -> plausible 60 km/h) -> LOW_CONFIDENCE + numeric suppression
    const locLow = await request(app)
      .post(`/api/nav/sessions/${sessionCode}/location`)
      .set('x-speedtwin-session', 'driver-alpha')
      .send({ latitude: 11.93535, longitude: 79.51295, accuracyMetres: 85, speedKmh: 58, headingDeg: 110, timestamp: now + 3000 });
    expect(locLow.status).toBe(200);
    expect(locLow.body.accepted).toBe(true);
    expect(locLow.body.matchStatus).toBe('LOW_CONFIDENCE');
    expect(locLow.body.driverGuidance.numericGuidanceSuppressed).toBe(true);

    // 5b. Impossible coordinate jump (>180 km/h) is safely rejected
    const locJump = await request(app)
      .post(`/api/nav/sessions/${sessionCode}/location`)
      .set('x-speedtwin-session', 'driver-alpha')
      .send({ latitude: 11.9220, longitude: 79.5550, accuracyMetres: 10, speedKmh: 58, headingDeg: 110, timestamp: now + 4000 });
    expect(locJump.status).toBe(200);
    expect(locJump.body.accepted).toBe(false);
    expect(locJump.body.gpsQualityStatus).toBe('REJECTED_IMPOSSIBLE_GPS_JUMP');

    // 6. Pause -> location rejected while paused -> Resume -> active again
    const pauseRes = await request(app)
      .post(`/api/nav/sessions/${sessionCode}/pause`)
      .set('x-speedtwin-session', 'driver-alpha');
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.session.status).toBe('PAUSED');

    const locWhilePaused = await request(app)
      .post(`/api/nav/sessions/${sessionCode}/location`)
      .set('x-speedtwin-session', 'driver-alpha')
      .send({ latitude: 11.9340, longitude: 79.5170, accuracyMetres: 9, speedKmh: 55, timestamp: now + 6000 });
    expect(locWhilePaused.status).toBe(400);

    const resumeRes = await request(app)
      .post(`/api/nav/sessions/${sessionCode}/resume`)
      .set('x-speedtwin-session', 'driver-alpha');
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.session.status).toBe('ACTIVE');

    // 7. Transient privacy check: history is empty when persistHistoryConsented=false
    const getSess = await request(app)
      .get(`/api/nav/sessions/${sessionCode}?includeHistory=true`)
      .set('x-speedtwin-session', 'driver-alpha');
    expect(getSess.status).toBe(200);
    expect(getSess.body.session.consentedHistory).toEqual([]);

    // 8. Complete, Stop & Delete session (privacy right to delete)
    const compRes = await request(app)
      .post(`/api/nav/sessions/${sessionCode}/complete`)
      .set('x-speedtwin-session', 'driver-alpha');
    expect(compRes.status).toBe(200);
    expect(compRes.body.session.status).toBe('COMPLETED');

    const delRes = await request(app)
      .delete(`/api/nav/sessions/${sessionCode}`)
      .set('x-speedtwin-session', 'driver-alpha');
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(true);

    // 9. Licence-clean Phase 4 Offline Pack contract
    const packRes = await request(app).get(`/api/nav/routes/${routeId}/offline-pack`);
    expect(packRes.status).toBe(200);
    expect(packRes.body.offlinePack.packageVersion).toBe('SpeedTwin-V11-OfflinePack-1.0');
    expect(packRes.body.offlinePack.excludedThirdPartyData).toContain('TOMTOM_TRAFFIC_FLOW_TILES');
    expect(packRes.body.offlinePack.attribution.length).toBeGreaterThanOrEqual(2);
    expect(packRes.body.offlinePack.expiresAt).toBeTruthy();
  });

  it('Phase 3 Demo Scenarios (A-J), Interactive Replay Controls & Scientific Benchmark API endpoints work cleanly', async () => {
    const listRes = await request(app).get('/api/v11/navigation/demo-scenarios');
    expect(listRes.status).toBe(200);
    expect(listRes.body.totalScenarios).toBe(10);
    expect(listRes.body.journeySourceType).toBe('SIMULATED_JOURNEY');
    expect(listRes.body.isEmpiricalEligible).toBe(false);

    const scenERes = await request(app).get('/api/v11/navigation/demo-scenarios?scenario=E&lang=ta-IN');
    expect(scenERes.status).toBe(200);
    expect(scenERes.body.replay.code).toBe('E');
    expect(scenERes.body.replay.isEmpiricalEligible).toBe(false);

    const replayCtrlRes = await request(app)
      .post('/api/v11/navigation/demo-scenarios/replay')
      .send({ code: 'J', action: 'seek', seekStepIndex: 2, speedMultiplier: 2, language: 'en-IN' });
    expect(replayCtrlRes.status).toBe(200);
    expect(replayCtrlRes.body.replay.timeline.length).toBe(3);

    const benchRes = await request(app).get('/api/v11/navigation/benchmark');
    expect(benchRes.status).toBe(200);
    expect(benchRes.body.benchmark.isEmpiricalFieldValidation).toBe(false);
    expect(benchRes.body.benchmark.scenariosEvaluated).toBe(10);
    expect(benchRes.body.benchmark.mapMatchingComparison.phase3PredictiveMatcher.parallelRoadFalseSnapRate).toBe(0);
    expect(benchRes.body.benchmark.hazardWarningComparison.phase3PredictiveEngine.duplicateClusterAlerts).toBe(0);
  });

  it('BUG-P3-AUDIT-03 & 04: detects VERIFIED_SPEED_LIMIT_TRANSITION hazards and enforces 400/404/410 on invalid coordinates, missing sessions, expired routes & expired sessions', async () => {
    // 1. Seed two adjacent verified posted speed limits along a test route to verify VERIFIED_SPEED_LIMIT_TRANSITION generation
    const vslRouteId = 'NAVRT-VSL-TRANS-TEST';
    await NavigationRoute.create({
      routeId: vslRouteId,
      cacheKey: 'vsl-trans-test',
      provider: 'OSRM_PUBLIC_DRIVING',
      vehicleCategory: 'car',
      origin: { label: 'Start', latitude: 11.9372, longitude: 79.5078 },
      destination: { label: 'End', latitude: 11.9346, longitude: 79.5150 },
      totalDistanceMetres: 850,
      totalDistanceKm: 0.85,
      estimatedDurationSeconds: 70,
      estimatedDurationMinutes: 1.2,
      geometry: { type: 'LineString', coordinates: [[79.5078, 11.9372], [79.5114, 11.9359], [79.5150, 11.9346]] },
      bbox: [79.505, 11.933, 79.517, 11.939],
      instructions: [],
      expiresAt: new Date(Date.now() + 3600000)
    });
    await PostedSpeedLimit.create([
      {
        roadKey: `${vslRouteId.slice(-6)}-R001`,
        roadName: 'NH-332 Open',
        maxspeedKmh: 70,
        provenanceClass: 'FIELD_VERIFIED_LIMIT',
        sourceTag: 'AUDIT_TEST_SIGN_70',
        location: { type: 'Point', coordinates: [79.5090, 11.9367] }
      },
      {
        roadKey: `${vslRouteId.slice(-6)}-R002`,
        roadName: 'NH-332 Village Entry',
        maxspeedKmh: 40,
        provenanceClass: 'FIELD_VERIFIED_LIMIT',
        sourceTag: 'AUDIT_TEST_SIGN_40',
        location: { type: 'Point', coordinates: [79.5120, 11.9356] }
      }
    ]);

    const anRes = await request(app).post(`/api/nav/routes/${vslRouteId}/analyse?skipOverpass=true&skipWeather=true&skipIncidents=true&skipTraffic=true`);
    expect(anRes.status).toBe(200);
    const vslHazards = (anRes.body.route.hazards || []).filter((h) => h.hazardType === 'VERIFIED_SPEED_LIMIT_TRANSITION');
    expect(vslHazards.length).toBeGreaterThanOrEqual(1);
    expect(vslHazards[0].verificationStatus).toBe('FIELD_VERIFIED_HAZARD');

    // 2. Missing coordinates on POST /api/nav/routes -> 400
    const badRoute = await request(app).post('/api/nav/routes').send({ origin: null, destination: null });
    expect(badRoute.status).toBe(400);

    // 3. Invalid session -> 404
    const badSess = await request(app)
      .post('/api/nav/sessions/NAVSESS-DOES-NOT-EXIST/location')
      .set('x-speedtwin-session', 'driver-alpha')
      .send({ latitude: 11.935, longitude: 79.512 });
    expect(badSess.status).toBe(404);

    // 4. Expired route -> 410 Gone
    const expRouteId = 'NAVRT-EXPIRED-410';
    await NavigationRoute.create({
      routeId: expRouteId,
      cacheKey: 'expired-410',
      provider: 'OSRM_PUBLIC_DRIVING',
      origin: { label: 'A', latitude: 11.93, longitude: 79.51 },
      destination: { label: 'B', latitude: 11.92, longitude: 79.55 },
      totalDistanceMetres: 4500,
      totalDistanceKm: 4.5,
      estimatedDurationSeconds: 300,
      estimatedDurationMinutes: 5,
      geometry: { type: 'LineString', coordinates: [[79.51, 11.93], [79.55, 11.92]] },
      safetyAnalysisCompleted: true,
      safetySegments: [{ segmentCode: 'EXP-S1', distanceFromStartM: 0, lengthMetres: 4500 }],
      expiresAt: new Date(Date.now() - 60000)
    });
    const expRouteStart = await request(app)
      .post('/api/nav/sessions')
      .set('x-speedtwin-session', 'driver-exp')
      .send({ routeId: expRouteId, mode: 'SIMULATED_DEMONSTRATION_MODE', consentGranted: true });
    expect(expRouteStart.status).toBe(410);

    // 5. Expired session -> 410 Gone
    const expSess = await NavigationSession.create({
      sessionCode: 'NAVSESS-EXPIRED-410',
      anonymousSessionId: 'driver-exp',
      routeId: vslRouteId,
      mode: 'SIMULATED_DEMONSTRATION_MODE',
      status: 'ACTIVE',
      consentGranted: true,
      expiresAt: new Date(Date.now() - 60000)
    });
    const expLoc = await request(app)
      .post(`/api/nav/sessions/${expSess.sessionCode}/location`)
      .set('x-speedtwin-session', 'driver-exp')
      .send({ latitude: 11.936, longitude: 79.510 });
    expect(expLoc.status).toBe(410);
  });
});
