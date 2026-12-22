import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { NavigationRoute } from '../../server/src/models/index.js';
import {
  startNavigationSession,
  processNavigationGpsUpdate,
  clearNavigationRouteCache
} from '../../server/src/services/navigation/liveNavigationSessionService.js';
import { buildTaggedTrafficProbe } from '../../server/src/services/v11/navigation/trafficFreshnessService.js';

describe('SpeedTwin V11 Phase 3.5 — Long-Running Session Reliability (15m..4h), Restart Recovery & Stress API Integration', () => {
  let app;
  const longRouteId = 'NAVRT-PHASE35-LONG-JOURNEY';
  const coords = [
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

    const nowMs = Date.now();
    const initialTraffic = buildTaggedTrafficProbe({
      flow: { available: true, currentSpeedKmh: 46, freeFlowSpeedKmh: 62, provider: 'TOMTOM_TRAFFIC_FLOW_V4', lastUpdated: new Date(nowMs).toISOString() },
      probeCoordinate: coords[0],
      roadName: 'NH-332',
      directionDeg: 112,
      retrievedAtIso: new Date(nowMs).toISOString()
    });

    await NavigationRoute.create({
      routeId: longRouteId,
      cacheKey: 'phase35-long-journey',
      provider: 'TOMTOM_ROUTING_V1',
      vehicleCategory: 'car',
      origin: { label: 'Koliyanur', latitude: coords[0][1], longitude: coords[0][0] },
      destination: { label: 'Valavanur', latitude: coords[coords.length - 1][1], longitude: coords[coords.length - 1][0] },
      totalDistanceMetres: 5400,
      totalDistanceKm: 5.4,
      estimatedDurationSeconds: 3600,
      estimatedDurationMinutes: 60,
      geometry: { type: 'LineString', coordinates: coords },
      bbox: [79.505, 11.920, 79.560, 11.940],
      instructions: [],
      safetyAnalysisCompleted: true,
      trafficFlowSnapshot: initialTraffic,
      trafficFlowSnapshots: [initialTraffic],
      safetySegments: [
        {
          segmentIndex: 0,
          segmentCode: 'LONG-S01',
          roadName: 'NH-332',
          roadClassification: 'trunk',
          distanceFromStartM: 0,
          lengthMetres: 5400,
          bearingDeg: 112,
          geometry: { type: 'LineString', coordinates: coords }
        }
      ],
      hazards: [],
      // Unused route cache expires in 20 min, while active route persists 6 hours!
      cacheExpiresAt: new Date(nowMs + 20 * 60 * 1000),
      expiresAt: new Date(nowMs + 6 * 60 * 60 * 1000)
    });
  }, 60000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('Active navigation sessions continue cleanly across 15m, 30m, 60m, 120m, and 4h controlled clocks + survive backend LRU cache restart while suppressing stale traffic', async () => {
    const t0 = Date.now();
    const { session } = await startNavigationSession({
      routeId: longRouteId,
      anonymousSessionId: 'long-driver-1',
      mode: 'LIVE_GPS_MODE',
      consentGranted: true,
      persistHistoryConsented: false
    });

    // Checkpoints: 15 min, 30 min (past 20m cache expiry!), 60 min, 120 min, and 240 min (4 hours!)
    const offsetsMin = [1, 15, 30, 60, 120, 240];
    for (let i = 0; i < offsetsMin.length; i++) {
      const m = offsetsMin[i];
      if (m === 60) {
        // Simulate backend process restart by wiping in-memory LRU route cache!
        clearNavigationRouteCache();
      }
      const simNow = t0 + m * 60 * 1000;
      const pt = coords[Math.min(coords.length - 1, i)];
      const res = await processNavigationGpsUpdate({
        sessionCode: session.sessionCode,
        anonymousSessionId: 'long-driver-1',
        latitude: pt[1],
        longitude: pt[0],
        timestamp: simNow,
        nowMs: simNow,
        accuracyMetres: 9,
        speedKmh: 50,
        headingDeg: 112
      });
      expect(res.accepted).toBe(true);
      expect(res.matchStatus).toBe('MATCHED');
      if (m === 1) {
        expect(res.trafficFreshness.freshnessState).toBe('LIVE');
        expect(res.driverGuidance.observedTrafficSpeedKmh).toBe(46);
      } else if (m >= 30) {
        // After 30 min, initial traffic probe MUST be suppressed (CACHED_STALE or UNAVAILABLE — never shown as live!)
        expect(['CACHED_STALE', 'UNAVAILABLE']).toContain(res.trafficFreshness.freshnessState);
        expect(res.driverGuidance.observedTrafficSpeedKmh).toBeNull();
      }
    }
  });

  it('GET /api/v11/navigation/benchmark?suite=phase35 serves stress benchmark cleanly while keeping 181 total endpoints', async () => {
    const h = await request(app).get('/api/health');
    expect(h.status).toBe(200);
    expect(h.body.services.registeredEndpointsCount).toBe(181);

    const res = await request(app).get('/api/v11/navigation/benchmark?suite=phase35&devCount=6&regCount=4&holdoutCount=5');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.benchmark.isEmpiricalFieldValidation).toBe(false);
    expect(res.body.benchmark.totals.distinctSimulatedJourneys).toBe(15);
    expect(res.body.benchmark.splits.frozenHoldout.independentJourneys).toBe(5);
  });
});
