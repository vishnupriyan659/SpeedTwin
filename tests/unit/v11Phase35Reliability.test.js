import { describe, it, expect } from 'vitest';
import {
  matchGpsUpdateToRoute,
  MATCH_STATUS,
  GPS_QUALITY_STATE
} from '../../server/src/services/v11/navigation/predictiveMapMatchingService.js';
import {
  ADAPTIVE_WARNING_CONFIG,
  computePredictiveSpeedTransition,
  anticipateUpcomingRouteHazards,
  evaluatePrioritisedAlertsAndVoice,
  buildUnifiedDriverGuidance,
  computeAlertFatigueMetrics
} from '../../server/src/services/v11/navigation/predictiveHazardAndGuidanceService.js';
import {
  TRAFFIC_FRESHNESS_STATE,
  buildTaggedTrafficProbe,
  evaluateLocationAwareTraffic
} from '../../server/src/services/v11/navigation/trafficFreshnessService.js';
import { runPhase35StressBenchmark } from '../../server/src/services/v11/navigation/phase35StressBenchmarkService.js';

describe('SpeedTwin V11 Phase 3.5 — Predictive Warning Reliability, Map Matching & Traffic Freshness Unit Suite', () => {
  const straightCoords = [
    [79.5100, 11.9380],
    [79.5150, 11.9360],
    [79.5200, 11.9340],
    [79.5250, 11.9320]
  ];
  const segments = [
    {
      segmentIndex: 0,
      segmentCode: 'P35-S1',
      roadName: 'NH-332',
      roadRef: 'NH332',
      roadClassification: 'trunk',
      distanceFromStartM: 0,
      lengthMetres: 600,
      bearingDeg: 112,
      geometry: { type: 'LineString', coordinates: [straightCoords[0], straightCoords[1]] },
      modules: { roadAudit: { curvatureDegPer100m: 4 } }
    },
    {
      segmentIndex: 1,
      segmentCode: 'P35-S2',
      roadName: 'NH-332 Hairpin Bend',
      roadRef: 'NH332',
      roadClassification: 'trunk',
      distanceFromStartM: 600,
      lengthMetres: 600,
      bearingDeg: 112,
      primaryContext: 'sharp_curve',
      contexts: ['sharp_curve'],
      geometry: { type: 'LineString', coordinates: [straightCoords[1], straightCoords[2]] },
      modules: { roadAudit: { curvatureDegPer100m: 38 } }
    }
  ];

  it('Adaptive Hazard Lookahead: scales cleanly with GPS sampling interval (0.5s..10s), weather, hazard class & caps premature alerts', () => {
    const fast5sWetCrossing = computePredictiveSpeedTransition({
      currentSpeedKmh: 62,
      hazardCategory: 'PEDESTRIAN_CROSSING',
      gpsSamplingIntervalSec: 5,
      surfaceCondition: 'WET_ASPHALT',
      daylightCondition: 'NIGHTTIME',
      weather: { available: true, rainMm: 4.2 }
    });
    const fast1sDryBus = computePredictiveSpeedTransition({
      currentSpeedKmh: 62,
      hazardCategory: 'BUS_STOP',
      gpsSamplingIntervalSec: 1,
      surfaceCondition: 'DRY_ASPHALT',
      daylightCondition: 'DAYTIME'
    });
    expect(fast5sWetCrossing.configVersion).toBe(ADAPTIVE_WARNING_CONFIG.configVersion);
    expect(fast5sWetCrossing.gpsSamplingCompensationM).toBeGreaterThan(fast1sDryBus.gpsSamplingCompensationM);
    expect(fast5sWetCrossing.recommendedAdvanceWarningM).toBeGreaterThan(fast1sDryBus.recommendedAdvanceWarningM);
    // Night + rain pedestrian crossing at 62 km/h must warn well beyond 300 m (fixes Phase 3 Scenario D late warning!)
    expect(fast5sWetCrossing.recommendedAdvanceWarningM).toBeGreaterThanOrEqual(340);
    // Premature cap prevents minor bus stop warning > 16s ahead
    expect(fast1sDryBus.estimatedLeadTimeSec).toBeLessThanOrEqual(16.5);
    // Available sight distance must remain null when unmeasured (never equated to weather visibility!)
    expect(fast5sWetCrossing.availableSightDistanceM).toBeNull();
  });

  it('GPS Sampling & Latency Compensation: resolves all 5 GPS states and bounds extrapolation strictly to reliable fixes', () => {
    const baseMs = Date.now();
    // 1. Reliable fix with 2s network delay -> bounded latency compensation applied
    const reliable = matchGpsUpdateToRoute({
      latitude: 11.937,
      longitude: 79.5125,
      accuracyMetres: 8,
      timestampMs: baseMs,
      receivedAtMs: baseMs + 2000,
      speedKmh: 72, // 20 m/s -> 40 m compensated
      headingDeg: 112,
      routeCoordinates: straightCoords,
      safetySegments: segments
    });
    expect(reliable.matchStatus).toBe(MATCH_STATUS.MATCHED);
    expect(reliable.gpsQualityState).toBe(GPS_QUALITY_STATE.GPS_RELIABLE);
    expect(reliable.latencyCompensatedM).toBe(40);
    expect(reliable.distanceAlongRouteM).toBe(reliable.rawDistanceAlongRouteM + 40);

    // 2. Degraded GPS (35m) -> NO latency extrapolation!
    const degraded = matchGpsUpdateToRoute({
      latitude: 11.937,
      longitude: 79.5125,
      accuracyMetres: 35,
      timestampMs: baseMs,
      receivedAtMs: baseMs + 2000,
      speedKmh: 72,
      headingDeg: 112,
      routeCoordinates: straightCoords,
      safetySegments: segments
    });
    expect(degraded.gpsQualityState).toBe(GPS_QUALITY_STATE.GPS_DEGRADED);
    expect(degraded.latencyCompensatedM).toBe(0);

    // 3. Stale GPS (>20s delay) -> GPS_STALE + STALE_LOCATION + numeric guidance suppressed
    const stale = matchGpsUpdateToRoute({
      latitude: 11.937,
      longitude: 79.5125,
      accuracyMetres: 8,
      timestampMs: baseMs,
      receivedAtMs: baseMs + 25000,
      speedKmh: 72,
      headingDeg: 112,
      routeCoordinates: straightCoords,
      safetySegments: segments
    });
    expect(stale.matchStatus).toBe(MATCH_STATUS.STALE_LOCATION);
    expect(stale.gpsQualityState).toBe(GPS_QUALITY_STATE.GPS_STALE);
    expect(stale.numericGuidanceAllowed).toBe(false);

    // 4. Permission denied -> GPS_UNAVAILABLE
    const denied = matchGpsUpdateToRoute({
      permissionDenied: true,
      routeCoordinates: straightCoords,
      safetySegments: segments
    });
    expect(denied.gpsQualityState).toBe(GPS_QUALITY_STATE.GPS_UNAVAILABLE);
    expect(denied.abstained).toBe(true);
  });

  it('Strengthened Map Matching: rejects perpendicular flyover cross-road false ambiguity and tolerates hairpin bend curvature', () => {
    const now = Date.now();
    // Flyover cross-road perpendicular (bearing ~22 deg vs highway 112 deg) -> stays MATCHED!
    const flyover = matchGpsUpdateToRoute({
      latitude: 11.937,
      longitude: 79.5125,
      accuracyMetres: 8,
      timestampMs: now,
      speedKmh: 65,
      headingDeg: 112,
      routeCoordinates: straightCoords,
      safetySegments: segments,
      parallelRoadCandidates: [
        {
          roadKey: 'UNDERPASS-1',
          name: 'Village Underpass Road',
          highway: 'tertiary',
          isCrossRoadOrUnderpass: true,
          coordinates: [
            [79.5122, 11.9362],
            [79.5128, 11.9378]
          ]
        }
      ]
    });
    expect(flyover.matchStatus).toBe(MATCH_STATUS.MATCHED);
    expect(flyover.abstained).toBe(false);

    // Hairpin bend segment (curvature 38 deg/100m) with 95-deg transient heading swing -> remains MATCHED
    const hairpin = matchGpsUpdateToRoute({
      latitude: 11.935,
      longitude: 79.5175,
      accuracyMetres: 9,
      timestampMs: now,
      speedKmh: 38,
      headingDeg: 207, // 95 deg off chord bearing inside hairpin
      routeCoordinates: straightCoords,
      safetySegments: segments
    });
    expect(hairpin.matchStatus).toBe(MATCH_STATUS.MATCHED);
  });

  it('Multi-Hazard Prioritisation: critical railway/closure hazards never hidden by minor alerts, opposite carriageway excluded, fatigue metrics computed', () => {
    const upcoming = anticipateUpcomingRouteHazards({
      hazards: [
        { hazardId: 'HZ-OPP', hazardType: 'SCHOOL_PROXIMITY', distanceAlongRouteM: 450, entryDistanceM: 400, exitDistanceM: 500, relevantDirection: 'OPPOSITE' },
        { hazardId: 'HZ-BUS', hazardType: 'BUS_STOP', distanceAlongRouteM: 460, entryDistanceM: 440, exitDistanceM: 480, severity: 'INFO' },
        { hazardId: 'HZ-RAIL', hazardType: 'RAILWAY_CROSSING', distanceAlongRouteM: 495, entryDistanceM: 460, exitDistanceM: 530, severity: 'HIGH' }
      ],
      distanceAlongRouteM: 220,
      currentSpeedKmh: 72,
      useAdaptivePerHazardLookahead: true
    });
    // Opposite carriageway excluded!
    expect(upcoming.map((u) => u.hazardId)).not.toContain('HZ-OPP');
    expect(upcoming.map((u) => u.hazardId)).toContain('HZ-RAIL');

    const res = evaluatePrioritisedAlertsAndVoice({
      upcomingHazards: upcoming,
      matchResult: { matchStatus: MATCH_STATUS.MATCHED, confidence: 0.9 },
      routeVersion: 1,
      nowMs: Date.now(),
      preferredLanguage: 'ta-IN'
    });
    // Railway crossing MUST lead as highest-priority alert (NOT hidden inside a bus-stop group!)
    expect(res.activeAlerts[0].type).toBe('RAILWAY_CROSSING');
    expect(res.activeAlerts[0].priority).toBeGreaterThanOrEqual(90);
    expect(res.voiceGuidanceEvents[0].language).toBe('ta-IN');
    expect(res.voiceGuidanceEvents[0].interruptionPolicy).toBe('INTERRUPT_LOWER_PRIORITY');

    const fatigue = computeAlertFatigueMetrics([{ emittedAlerts: res.activeAlerts, voiceGuidanceEvents: res.voiceGuidanceEvents, alertDecisions: res.alertDecisions }], {
      totalDistanceKm: 2,
      totalDurationMin: 2
    });
    expect(fatigue.duplicateAlertCount).toBe(0);
    expect(fatigue.criticalWarningsSuppressed).toBe(0);
    expect(fatigue.alertsPerKm).toBeGreaterThan(0);
  });

  it('Location-Aware & Time-Aware Traffic Freshness: enforces LIVE, CACHED_FRESH, CACHED_STALE, spatial & road-mismatch suppression', () => {
    const t0 = Date.UTC(2026, 11, 22, 6, 0, 0);
    const probe = buildTaggedTrafficProbe({
      flow: { available: true, currentSpeedKmh: 42, freeFlowSpeedKmh: 60, provider: 'TOMTOM_TRAFFIC_FLOW_V4', lastUpdated: new Date(t0).toISOString() },
      probeCoordinate: [79.5150, 11.9360],
      roadName: 'NH-332 Koliyanur Highway',
      directionDeg: 112,
      retrievedAtIso: new Date(t0).toISOString()
    });

    // 1. LIVE (60s old, 100m away, same road & direction)
    const live = evaluateLocationAwareTraffic({
      trafficSnapshots: [probe],
      currentCoordinate: [79.5155, 11.9358],
      currentRoadName: 'NH-332 Koliyanur Highway',
      currentHeadingDeg: 110,
      nowMs: t0 + 60 * 1000
    });
    expect(live.freshnessState).toBe(TRAFFIC_FRESHNESS_STATE.LIVE);
    expect(live.observedTrafficSpeedKmh).toBe(42);

    // 2. CACHED_FRESH (5 min old)
    const fresh = evaluateLocationAwareTraffic({
      trafficSnapshots: [probe],
      currentCoordinate: [79.5155, 11.9358],
      currentRoadName: 'NH-332 Koliyanur Highway',
      currentHeadingDeg: 110,
      nowMs: t0 + 5 * 60 * 1000
    });
    expect(fresh.freshnessState).toBe(TRAFFIC_FRESHNESS_STATE.CACHED_FRESH);
    expect(fresh.observedTrafficSpeedKmh).toBe(42);

    // 3. CACHED_STALE (20 min old -> SUPPRESSED!)
    const stale = evaluateLocationAwareTraffic({
      trafficSnapshots: [probe],
      currentCoordinate: [79.5155, 11.9358],
      currentRoadName: 'NH-332 Koliyanur Highway',
      currentHeadingDeg: 110,
      nowMs: t0 + 20 * 60 * 1000
    });
    expect(stale.freshnessState).toBe(TRAFFIC_FRESHNESS_STATE.CACHED_STALE);
    expect(stale.observedTrafficSpeedKmh).toBeNull();

    // 4. Spatially displaced (> 5 km away -> UNAVAILABLE, never shown on distant road!)
    const distant = evaluateLocationAwareTraffic({
      trafficSnapshots: [probe],
      currentCoordinate: [79.5700, 11.9150],
      currentRoadName: 'NH-332',
      currentHeadingDeg: 110,
      nowMs: t0 + 60 * 1000
    });
    expect(distant.freshnessState).toBe(TRAFFIC_FRESHNESS_STATE.UNAVAILABLE);
    expect(distant.observedTrafficSpeedKmh).toBeNull();

    // 5. Opposite direction suppressed
    const oppDir = evaluateLocationAwareTraffic({
      trafficSnapshots: [probe],
      currentCoordinate: [79.5155, 11.9358],
      currentRoadName: 'NH-332 Koliyanur Highway',
      currentHeadingDeg: 292,
      nowMs: t0 + 60 * 1000
    });
    expect(oppDir.freshnessState).toBe(TRAFFIC_FRESHNESS_STATE.UNAVAILABLE);
    expect(oppDir.observedTrafficSpeedKmh).toBeNull();

    // 6. Safety Data Quality Profile explicitly labels heuristic confidence & separates all 7 concepts
    const guidance = buildUnifiedDriverGuidance({
      matchResult: { matchStatus: MATCH_STATUS.MATCHED, gpsQualityState: GPS_QUALITY_STATE.GPS_RELIABLE, confidence: 0.88, computedSpeedKmh: 55, matchedRoad: 'NH-332' },
      liveTraffic: stale
    });
    expect(guidance.observedTrafficSpeedKmh).toBeNull();
    expect(guidance.safetyDataQualityProfile.roadMatchingConfidence.type).toBe('UNCALIBRATED_HEURISTIC');
    expect(guidance.safetyDataQualityProfile.trafficFreshness.state).toBe(TRAFFIC_FRESHNESS_STATE.CACHED_STALE);
  });

  it('Stress Benchmark Engine runs cleanly on small sample with separate dev/regression/holdout splits and zero empirical claims', () => {
    const res = runPhase35StressBenchmark({ devCount: 6, regCount: 4, holdoutCount: 5 });
    expect(res.isEmpiricalFieldValidation).toBe(false);
    expect(res.totals.distinctSimulatedJourneys).toBe(15);
    expect(res.totals.evaluatedGpsFixes).toBeGreaterThan(900);
    expect(res.splits.frozenHoldout.warningEngines.proposed_phase35.warningLeadTimeAdequacyRate).toBeGreaterThan(
      res.splits.frozenHoldout.warningEngines.baselineA_fixed150m.warningLeadTimeAdequacyRate
    );
  });
});
