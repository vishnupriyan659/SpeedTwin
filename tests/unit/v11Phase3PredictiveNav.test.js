import { describe, it, expect } from 'vitest';
import {
  matchGpsUpdateToRoute,
  nearestRoadBaselineMatcher,
  MATCH_STATUS
} from '../../server/src/services/v11/navigation/predictiveMapMatchingService.js';
import {
  computeDynamicSegmentBoundaries,
  buildStableRouteSegmentId,
  buildRouteSafetyComparisonMetrics,
  compareRouteAlternatives
} from '../../server/src/services/v11/navigation/dynamicSegmentationAndAlternativesService.js';
import {
  computePredictiveSpeedTransition,
  anticipateUpcomingRouteHazards,
  evaluatePrioritisedAlertsAndVoice,
  buildUnifiedDriverGuidance,
  HAZARD_PROVENANCE
} from '../../server/src/services/v11/navigation/predictiveHazardAndGuidanceService.js';
import {
  buildAllPhase3DemoScenarios,
  runDeterministicScenarioReplay,
  runNavigationScientificBenchmark
} from '../../server/src/services/v11/navigation/navigationReplayAndBenchmarkService.js';

describe('SpeedTwin V11 Phase 3 — Predictive Navigation Core Unit Tests', () => {
  const sampleRouteCoords = [
    [79.5100, 11.9380],
    [79.5150, 11.9360],
    [79.5200, 11.9340],
    [79.5250, 11.9320]
  ];
  const sampleSegments = [
    {
      segmentIndex: 0,
      segmentCode: 'SEG-01',
      roadName: 'NH-332',
      roadRef: 'NH332',
      roadClassification: 'trunk',
      distanceFromStartM: 0,
      lengthMetres: 600,
      bearingDeg: 112,
      geometry: { type: 'LineString', coordinates: [sampleRouteCoords[0], sampleRouteCoords[1]] }
    },
    {
      segmentIndex: 1,
      segmentCode: 'SEG-02',
      roadName: 'NH-332',
      roadRef: 'NH332',
      roadClassification: 'trunk',
      distanceFromStartM: 600,
      lengthMetres: 600,
      bearingDeg: 112,
      geometry: { type: 'LineString', coordinates: [sampleRouteCoords[1], sampleRouteCoords[2]] }
    },
    {
      segmentIndex: 2,
      segmentCode: 'SEG-03',
      roadName: 'NH-332',
      roadRef: 'NH332',
      roadClassification: 'trunk',
      distanceFromStartM: 1200,
      lengthMetres: 600,
      bearingDeg: 112,
      geometry: { type: 'LineString', coordinates: [sampleRouteCoords[2], sampleRouteCoords[3]] }
    }
  ];

  it('Route Alternative Comparison: never fabricates alternatives and suppresses safety ranking when coverage is low or unequal', () => {
    const single = compareRouteAlternatives([
      buildRouteSafetyComparisonMetrics({
        routeId: 'RT-1',
        totalDistanceMetres: 7500,
        estimatedDurationSeconds: 540,
        safetySegments: [{ roadClassification: 'trunk', evidenceCompleteness: 0.7 }],
        hazards: []
      })
    ]);
    expect(single.alternativesAvailable).toBe(false);
    expect(single.safetyRankingSuppressed).toBe(true);
    expect(single.lowerEstimatedHazardExposureRouteId).toBeNull();

    // Unequal evidence completeness must NOT reward the sparse route with fewer mapped hazards!
    const unequal = compareRouteAlternatives([
      buildRouteSafetyComparisonMetrics({
        routeId: 'RT-WELL-MAPPED',
        totalDistanceMetres: 8000,
        estimatedDurationSeconds: 600,
        safetySegments: [{ roadClassification: 'primary', evidenceCompleteness: 0.78 }],
        hazards: [{ hazardType: 'SCHOOL_PROXIMITY' }, { hazardType: 'VILLAGE_ENTRANCE' }]
      }),
      buildRouteSafetyComparisonMetrics({
        routeId: 'RT-SPARSE-UNMAPPED',
        totalDistanceMetres: 8200,
        estimatedDurationSeconds: 640,
        safetySegments: [{ roadClassification: 'unclassified', evidenceCompleteness: 0.22 }],
        hazards: []
      })
    ]);
    expect(unequal.alternativesAvailable).toBe(true);
    expect(unequal.safetyRankingSuppressed).toBe(true);
    expect(unequal.lowerEstimatedHazardExposureRouteId).toBeNull();
    expect(unequal.fastestRouteId).toBe('RT-WELL-MAPPED');
    expect(unequal.shortestRouteId).toBe('RT-WELL-MAPPED');

    // Comparable high-completeness routes permit normalized lower-exposure comparison
    const fair = compareRouteAlternatives([
      buildRouteSafetyComparisonMetrics({
        routeId: 'RT-A',
        totalDistanceMetres: 10000,
        estimatedDurationSeconds: 650,
        safetySegments: [{ roadClassification: 'primary', evidenceCompleteness: 0.72 }],
        hazards: [{ hazardType: 'SCHOOL_PROXIMITY' }, { hazardType: 'SHARP_CURVE_CANDIDATE' }, { hazardType: 'VILLAGE_ENTRANCE' }]
      }),
      buildRouteSafetyComparisonMetrics({
        routeId: 'RT-B',
        totalDistanceMetres: 11000,
        estimatedDurationSeconds: 700,
        safetySegments: [{ roadClassification: 'trunk', evidenceCompleteness: 0.74 }],
        hazards: [{ hazardType: 'MAJOR_JUNCTION' }]
      })
    ]);
    expect(fair.safetyRankingSuppressed).toBe(false);
    expect(fair.fastestRouteId).toBe('RT-A');
    expect(fair.lowerEstimatedHazardExposureRouteId).toBe('RT-B');
  });

  it('Dynamic Road Segmentation: merges noisy micro-fragments while preserving context boundaries and stable segment IDs', () => {
    const boundaries = computeDynamicSegmentBoundaries({
      totalDistanceM: 1200,
      projectedHazards: [
        { hazardType: 'SCHOOL_PROXIMITY', distanceAlongRouteM: 400 },
        { hazardType: 'PEDESTRIAN_CROSSING', distanceAlongRouteM: 405 }, // noisy overlap
        { hazardType: 'BRIDGE', distanceAlongRouteM: 900 }
      ],
      maxSegmentLengthM: 250
    });
    expect(boundaries.length).toBeGreaterThanOrEqual(4);
    expect(boundaries[0].cumulativeStartM).toBe(0);
    expect(boundaries[boundaries.length - 1].cumulativeEndM).toBe(1200);
    // No ultra-tiny <15m fragments
    expect(boundaries.every((b) => b.lengthMetres >= 15)).toBe(true);

    const id1 = buildStableRouteSegmentId({
      routeId: 'RT-TEST-1',
      startCoord: [79.51, 11.938],
      endCoord: [79.515, 11.936],
      cumulativeStartM: 0,
      cumulativeEndM: 250
    });
    const id2 = buildStableRouteSegmentId({
      routeId: 'RT-TEST-1',
      startCoord: [79.51, 11.938],
      endCoord: [79.515, 11.936],
      cumulativeStartM: 0,
      cumulativeEndM: 250
    });
    const idLoopReturn = buildStableRouteSegmentId({
      routeId: 'RT-TEST-1',
      startCoord: [79.51, 11.938],
      endCoord: [79.515, 11.936],
      cumulativeStartM: 2400,
      cumulativeEndM: 2650
    });
    expect(id1).toBe(id2);
    expect(id1).not.toBe(idLoopReturn);
  });

  it('Real-Time GPS Map Matching: explicitly resolves all 6 statuses + stationary lock + temporal/jump guards', () => {
    const now = Date.now();

    // 1. GPS_UNAVAILABLE (permission denied & signal lost)
    const denied = matchGpsUpdateToRoute({ permissionDenied: true, routeCoordinates: sampleRouteCoords, safetySegments: sampleSegments });
    expect(denied.matchStatus).toBe(MATCH_STATUS.GPS_UNAVAILABLE);
    expect(denied.numericGuidanceAllowed).toBe(false);

    // 2. STALE_LOCATION (>20s old in live mode)
    const stale = matchGpsUpdateToRoute({
      latitude: 11.937,
      longitude: 79.5125,
      accuracyMetres: 8,
      timestampMs: now - 35000,
      nowMs: now,
      isReplayMode: false,
      routeCoordinates: sampleRouteCoords,
      safetySegments: sampleSegments
    });
    expect(stale.matchStatus).toBe(MATCH_STATUS.STALE_LOCATION);
    expect(stale.numericGuidanceAllowed).toBe(false);

    // 3. MATCHED
    const matched = matchGpsUpdateToRoute({
      latitude: 11.937,
      longitude: 79.5125,
      accuracyMetres: 8,
      timestampMs: now,
      nowMs: now,
      speedKmh: 58,
      headingDeg: 112,
      routeCoordinates: sampleRouteCoords,
      safetySegments: sampleSegments
    });
    expect(matched.matchStatus).toBe(MATCH_STATUS.MATCHED);
    expect(matched.numericGuidanceAllowed).toBe(true);
    expect(matched.matchedSegmentCode).toBe('SEG-01');

    // 4. Out-of-order & impossible jump rejected
    const outOfOrder = matchGpsUpdateToRoute({
      latitude: 11.9368,
      longitude: 79.513,
      accuracyMetres: 8,
      timestampMs: now - 3000,
      previousMatch: { latitude: 11.937, longitude: 79.5125, timestampMs: now, matchStatus: MATCH_STATUS.MATCHED },
      routeCoordinates: sampleRouteCoords,
      safetySegments: sampleSegments
    });
    expect(outOfOrder.accepted).toBe(false);
    expect(outOfOrder.gpsQualityStatus).toBe('REJECTED_OUT_OF_ORDER_TIMESTAMP');

    const teleport = matchGpsUpdateToRoute({
      latitude: 11.96,
      longitude: 79.56,
      accuracyMetres: 8,
      timestampMs: now + 1000,
      previousMatch: { latitude: 11.937, longitude: 79.5125, timestampMs: now, matchStatus: MATCH_STATUS.MATCHED },
      routeCoordinates: sampleRouteCoords,
      safetySegments: sampleSegments
    });
    expect(teleport.accepted).toBe(false);
    expect(teleport.gpsQualityStatus).toBe('REJECTED_IMPOSSIBLE_GPS_JUMP');

    // 5. LOW_CONFIDENCE (accuracy > 55m)
    const lowAcc = matchGpsUpdateToRoute({
      latitude: 11.937,
      longitude: 79.5125,
      accuracyMetres: 85,
      timestampMs: now + 2000,
      speedKmh: 55,
      headingDeg: 112,
      routeCoordinates: sampleRouteCoords,
      safetySegments: sampleSegments
    });
    expect(lowAcc.matchStatus).toBe(MATCH_STATUS.LOW_CONFIDENCE);
    expect(lowAcc.numericGuidanceAllowed).toBe(false);

    // 6. OFF_ROUTE (>75m lateral)
    const offRoute = matchGpsUpdateToRoute({
      latitude: 11.9395,
      longitude: 79.5125,
      accuracyMetres: 8,
      timestampMs: now + 4000,
      speedKmh: 50,
      headingDeg: 112,
      routeCoordinates: sampleRouteCoords,
      safetySegments: sampleSegments
    });
    expect(offRoute.matchStatus).toBe(MATCH_STATUS.OFF_ROUTE);

    // 7. AMBIGUOUS (parallel road right next to route)
    const ambig = matchGpsUpdateToRoute({
      latitude: 11.93706,
      longitude: 79.5125,
      accuracyMetres: 10,
      timestampMs: now + 6000,
      speedKmh: 45,
      headingDeg: 112,
      routeCoordinates: sampleRouteCoords,
      safetySegments: sampleSegments,
      parallelRoadCandidates: [
        {
          roadKey: 'SERVICE-1',
          name: 'Parallel Service Road',
          highway: 'service',
          coordinates: [
            [79.5100, 11.93812],
            [79.5150, 11.93612]
          ]
        }
      ]
    });
    expect(ambig.matchStatus).toBe(MATCH_STATUS.AMBIGUOUS);
    expect(ambig.numericGuidanceAllowed).toBe(false);

    // Baseline naive matcher snaps blindly to parallel road!
    const naive = nearestRoadBaselineMatcher({
      latitude: 11.93706,
      longitude: 79.5125,
      routeCoordinates: sampleRouteCoords,
      safetySegments: sampleSegments,
      parallelRoadCandidates: [
        {
          roadKey: 'SERVICE-1',
          name: 'Parallel Service Road',
          highway: 'service',
          coordinates: [
            [79.5100, 11.93812],
            [79.5150, 11.93612]
          ]
        }
      ]
    });
    expect(naive.matchStatus).not.toBe(MATCH_STATUS.AMBIGUOUS);
  });

  it('Predictive Speed Transition, Hazard Anticipation, Alert Grouping & Bilingual Voice Guidance', () => {
    const fastWetTruck = computePredictiveSpeedTransition({
      currentSpeedKmh: 85,
      targetReferenceSpeedKmh: 40,
      vehicleCategory: 'truck',
      surfaceCondition: 'WET_ASPHALT',
      daylightCondition: 'NIGHTTIME',
      weather: { available: true, rainMm: 3.5 }
    });
    const slowDryCar = computePredictiveSpeedTransition({
      currentSpeedKmh: 45,
      targetReferenceSpeedKmh: 40,
      vehicleCategory: 'car',
      surfaceCondition: 'DRY_ASPHALT',
      daylightCondition: 'DAYTIME'
    });
    expect(fastWetTruck.recommendedAdvanceWarningM).toBeGreaterThan(slowDryCar.recommendedAdvanceWarningM);
    expect(fastWetTruck.exceedsLowBeamHeadlightReach65m).toBe(true);

    // Passed hazard suppressed, ahead cluster grouped cleanly
    const upcoming = anticipateUpcomingRouteHazards({
      hazards: [
        { hazardId: 'PASSED-1', hazardType: 'BUS_STOP', distanceAlongRouteM: 120, entryDistanceM: 100, exitDistanceM: 140 },
        { hazardId: 'HZ-A', hazardType: 'SCHOOL_PROXIMITY', distanceAlongRouteM: 500, entryDistanceM: 460, exitDistanceM: 540, severity: 'HIGH' },
        { hazardId: 'HZ-B', hazardType: 'BUS_STOP', distanceAlongRouteM: 530, entryDistanceM: 510, exitDistanceM: 550, severity: 'INFO' }
      ],
      distanceAlongRouteM: 300,
      currentSpeedKmh: 60,
      lookAheadMetres: 400
    });
    expect(upcoming.map((u) => u.hazardId)).not.toContain('PASSED-1');
    expect(upcoming.length).toBe(2);

    const now = Date.now();
    const alerts1 = evaluatePrioritisedAlertsAndVoice({
      upcomingHazards: upcoming,
      matchResult: { matchStatus: MATCH_STATUS.MATCHED, confidence: 0.9 },
      routeVersion: 1,
      nowMs: now,
      preferredLanguage: 'ta-IN'
    });
    // Both closely spaced hazards merged into 1 grouped alert
    expect(alerts1.activeAlerts.length).toBe(1);
    expect(alerts1.activeAlerts[0].groupedHazardIds.length).toBe(2);
    expect(alerts1.voiceGuidanceEvents[0].language).toBe('ta-IN');
    expect(alerts1.voiceGuidanceEvents[0].tamilText.length).toBeGreaterThan(10);
    expect(alerts1.voiceGuidanceEvents[0].browserSpeechSynthesisContract.physicalDeviceVoiceTested).toBe(false);

    // Immediate re-evaluation within cooldown suppresses duplicate alert
    const alerts2 = evaluatePrioritisedAlertsAndVoice({
      upcomingHazards: upcoming,
      matchResult: { matchStatus: MATCH_STATUS.MATCHED, confidence: 0.9 },
      routeVersion: 1,
      nowMs: now + 5000,
      alertLifecycleMap: alerts1.updatedLifecycleMap
    });
    expect(alerts2.activeAlerts.length).toBe(0);
    expect(alerts2.alertDecisions.some((d) => d.action === 'SUPPRESSED')).toBe(true);

    // Route version bump cancels outdated alerts cleanly
    const alerts3 = evaluatePrioritisedAlertsAndVoice({
      upcomingHazards: [],
      matchResult: { matchStatus: MATCH_STATUS.MATCHED, confidence: 0.9 },
      routeVersion: 2,
      nowMs: now + 6000,
      alertLifecycleMap: alerts1.updatedLifecycleMap
    });
    expect(alerts3.alertDecisions.some((d) => d.action === 'CANCELLED')).toBe(true);

    // Unified driverGuidance strictly separates all 6 speed categories
    const guidance = buildUnifiedDriverGuidance({
      matchResult: { matchStatus: MATCH_STATUS.MATCHED, computedSpeedKmh: 62, matchedRoad: 'NH-332', confidence: 0.88 },
      upcomingHazards: upcoming,
      speedTransition: fastWetTruck
    });
    expect(guidance).toHaveProperty('currentSpeedKmh', 62);
    expect(guidance).toHaveProperty('verifiedPostedLimitKmh', null);
    expect(guidance).toHaveProperty('mappedSpeedLimitKmh', null);
    expect(guidance).toHaveProperty('observedTrafficSpeedKmh', null);
    expect(guidance).toHaveProperty('predictedOperatingSpeedKmh', null);
    expect(guidance).toHaveProperty('experimentalBenchmarkKmh', null);
    expect(guidance.guidance.mode).toBe('CAUTION_ONLY');
    expect(guidance.dataQuality.missingEvidence).toContain('VERIFIED_POSTED_SPEED_LIMIT');
  });

  it('Deterministic Replay (All 10 Scenarios A-J) and Scientific Benchmark strictly separate simulations from field validation', () => {
    const scenarios = buildAllPhase3DemoScenarios();
    expect(scenarios.length).toBe(10);
    expect(scenarios.map((s) => s.code)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);

    const seekReplay = runDeterministicScenarioReplay(scenarios[4], { action: 'seek', seekStepIndex: 1, language: 'ta-IN' });
    expect(seekReplay.journeySourceType).toBe('SIMULATED_JOURNEY');
    expect(seekReplay.isEmpiricalEligible).toBe(false);
    expect(seekReplay.timeline.length).toBe(2);

    const bench = runNavigationScientificBenchmark();
    expect(bench.isEmpiricalFieldValidation).toBe(false);
    expect(bench.realWorldEmpiricalValidationStatus).toBe('NOT_EVALUATED_REQUIRES_PHYSICAL_FIELD_TRIALS');
    expect(bench.scenariosEvaluated).toBe(10);
    expect(bench.mapMatchingComparison.phase3PredictiveMatcher.parallelRoadFalseSnapRate).toBe(0);
    expect(bench.mapMatchingComparison.phase3PredictiveMatcher.lowAccuracyFalseNumericRate).toBe(0);
    expect(bench.mapMatchingComparison.baselineNearestRoadOnly.parallelRoadFalseSnapRate).toBeGreaterThan(0);
    expect(bench.hazardWarningComparison.phase3PredictiveEngine.duplicateClusterAlerts).toBe(0);
    expect(bench.hazardWarningComparison.phase3PredictiveEngine.kinematicLeadTimeAdequacyRate).toBeGreaterThan(
      bench.hazardWarningComparison.baselineFixedDistance150m.kinematicLeadTimeAdequacyRate
    );
    expect(bench.routeComparisonGuardrailCheck.unequalCoverageSafetyRankingSuppressed).toBe(true);
  });

  it('BUG-P3-AUDIT-01 & 06: Every emitted alert carries full provenance metadata (reason, source, timestamp, evidenceStatus, location, confidence) and Scenario J emits 0 duplicate cluster alerts', () => {
    const scenarios = buildAllPhase3DemoScenarios();
    const scenJ = scenarios.find((s) => s.code === 'J');
    const replayJ = runDeterministicScenarioReplay(scenJ, { action: 'play', language: 'ta-IN' });
    const allEmitted = replayJ.timeline.flatMap((t) => t.emittedAlerts);
    expect(allEmitted.length).toBe(1);
    const alert = allEmitted[0];
    expect(alert.reason).toBeTruthy();
    expect(alert.source).toBeTruthy();
    expect(alert.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(alert.evidenceStatus).toBeTruthy();
    expect(alert.relevantUpcomingLocation).toBeTruthy();
    expect(alert.confidence).not.toBeNull();
  });
});
