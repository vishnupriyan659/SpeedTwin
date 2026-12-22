import crypto from 'crypto';
import mongoose from 'mongoose';
import * as turf from '@turf/turf';
import { NavigationRoute, NavigationSession } from '../../models/index.js';
import { calculateNavigationRoute } from './routingProviderService.js';
import { analyseNavigationRouteSafety } from './routeSafetyAnalysisService.js';
import { computeSolarDaylightState } from '../v9/nightSightService.js';
import { matchGpsUpdateToRoute, MATCH_STATUS } from '../v11/navigation/predictiveMapMatchingService.js';
import {
  computePredictiveSpeedTransition,
  anticipateUpcomingRouteHazards,
  evaluatePrioritisedAlertsAndVoice,
  buildUnifiedDriverGuidance
} from '../v11/navigation/predictiveHazardAndGuidanceService.js';
import { evaluateLocationAwareTraffic } from '../v11/navigation/trafficFreshnessService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V11 — Phase 3: Route-Aware Live Drive & Predictive Rural Safety Navigation Engine
 *
 * Performance & Reliability Guarantees:
 *  - In-memory LRU route cache avoids re-reading large NavigationRoute docs on every 1 Hz GPS fix.
 *  - ZERO external routing, Overpass, or weather HTTP calls during GPS location updates.
 *  - Strictly separates LIVE_GPS, RECORDED_JOURNEY, and SIMULATED_JOURNEY (`isEmpiricalEligible: false`).
 *  - Transient GPS handling by default; history is persisted ONLY when explicit consent is granted.
 *  - Never prints raw private GPS coordinates to server logs.
 */

const ALERT_COOLDOWN_MS = 35 * 1000;
const REROUTE_COOLDOWN_MS = 15 * 1000;
const ROUTE_CACHE_MAX = 40;
const ROUTE_CACHE_TTL_MS = 5 * 60 * 1000;

const routeMemoryCache = new Map();
const inFlightReroutes = new Map();

export function invalidateCachedNavigationRoute(routeId) {
  if (routeId) routeMemoryCache.delete(routeId);
}

export function clearNavigationRouteCache() {
  routeMemoryCache.clear();
}

async function getCachedNavigationRoute(routeId) {
  const hit = routeMemoryCache.get(routeId);
  if (hit && hit.expiresAtMs > Date.now()) {
    return hit.route;
  }
  const route = await NavigationRoute.findOne({ routeId }).lean();
  if (!route) return null;
  if (routeMemoryCache.size >= ROUTE_CACHE_MAX) {
    const oldestKey = routeMemoryCache.keys().next().value;
    if (oldestKey) routeMemoryCache.delete(oldestKey);
  }
  routeMemoryCache.set(routeId, { route, expiresAtMs: Date.now() + ROUTE_CACHE_TTL_MS });
  return route;
}

function mapModeToJourneySourceType(mode) {
  if (mode === 'SIMULATED_DEMONSTRATION_MODE') return 'SIMULATED_JOURNEY';
  if (mode === 'RECORDED_JOURNEY_REPLAY') return 'RECORDED_JOURNEY';
  return 'LIVE_GPS';
}

function assertDatabaseReady() {
  if (mongoose.connection.readyState !== 1) {
    const err = new Error('Navigation database is temporarily unavailable.');
    err.statusCode = 503;
    throw err;
  }
}

export async function startNavigationSession({
  routeId,
  anonymousSessionId = 'anon-driver',
  mode = 'LIVE_GPS_MODE',
  vehicleCategory = 'car',
  preferredLanguage = 'en-IN',
  consentGranted = false,
  persistHistoryConsented = false
}) {
  assertDatabaseReady();
  let route = await getCachedNavigationRoute(routeId);
  if (!route) {
    const err = new Error(`NavigationRoute "${routeId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (route.expiresAt && new Date(route.expiresAt).getTime() < Date.now()) {
    const err = new Error(`NavigationRoute "${routeId}" has expired; recalculate route before starting a new session.`);
    err.statusCode = 410;
    throw err;
  }
  if (!route.safetyAnalysisCompleted || !(route.safetySegments || []).length) {
    route = await analyseNavigationRouteSafety(routeId);
    routeMemoryCache.set(routeId, { route, expiresAtMs: Date.now() + ROUTE_CACHE_TTL_MS });
  }

  const validMode = ['LIVE_GPS_MODE', 'RECORDED_JOURNEY_REPLAY', 'SIMULATED_DEMONSTRATION_MODE'].includes(mode)
    ? mode
    : 'LIVE_GPS_MODE';

  if (validMode === 'LIVE_GPS_MODE' && !consentGranted) {
    const err = new Error('Explicit user consent (consentGranted: true) is required to start LIVE_GPS_MODE.');
    err.statusCode = 400;
    throw err;
  }

  const journeySourceType = mapModeToJourneySourceType(validMode);
  const lang = String(preferredLanguage || 'en-IN').toLowerCase().startsWith('ta') ? 'ta-IN' : 'en-IN';
  const sessionCode = `NAVSESS-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const firstSeg = route.safetySegments?.[0] || null;

  const doc = await NavigationSession.create({
    sessionCode,
    anonymousSessionId,
    routeId: route.routeId,
    routeVersion: route.routeVersion || 1,
    mode: validMode,
    journeySourceType,
    isEmpiricalEligible: journeySourceType === 'LIVE_GPS' && Boolean(consentGranted),
    preferredLanguage: lang,
    vehicleCategory: route.vehicleCategory || vehicleCategory,
    status: 'ACTIVE',
    consentGranted: Boolean(consentGranted),
    persistHistoryConsented: Boolean(consentGranted && persistHistoryConsented),
    activeSegmentIndex: 0,
    activeSegmentCode: firstSeg?.segmentCode || null,
    distanceTravelledMetres: 0,
    remainingDistanceMetres: route.totalDistanceMetres,
    remainingEtaSeconds: route.estimatedDurationSeconds,
    consecutiveDeviationCount: 0,
    deviationDetected: false,
    replayCursorIndex: 0,
    recentAlertMap: {},
    alertLifecycleMap: {},
    emittedAlertCount: 0,
    suppressedAlertCount: 0,
    recentAlertAudit: [],
    consentedHistory: []
  });

  return {
    session: doc.toObject(),
    routeSummary: {
      routeId: route.routeId,
      routeVersion: route.routeVersion || 1,
      origin: route.origin,
      destination: route.destination,
      totalDistanceKm: route.totalDistanceKm,
      estimatedDurationMinutes: route.estimatedDurationMinutes,
      totalSegments: route.safetySegments?.length || 0,
      totalHazards: route.hazards?.length || 0,
      alternativeComparison: route.alternativeComparison || null
    }
  };
}

export async function getNavigationSessionState({ sessionCode, anonymousSessionId = 'anon-driver', includeHistory = false }) {
  const session = await NavigationSession.findOne({ sessionCode, anonymousSessionId }).lean();
  if (!session) {
    const err = new Error('Navigation session not found for this caller session.');
    err.statusCode = 404;
    throw err;
  }
  const safeSession = { ...session };
  if (!includeHistory || !session.persistHistoryConsented) {
    safeSession.consentedHistory = [];
  }
  const route = await getCachedNavigationRoute(session.routeId);
  return {
    session: safeSession,
    routeSummary: route
      ? {
          routeId: route.routeId,
          routeVersion: route.routeVersion || 1,
          totalDistanceKm: route.totalDistanceKm,
          estimatedDurationMinutes: route.estimatedDurationMinutes,
          totalHazards: route.hazards?.length || 0
        }
      : null
  };
}

export async function pauseNavigationSession({ sessionCode, anonymousSessionId = 'anon-driver' }) {
  const session = await NavigationSession.findOneAndUpdate(
    { sessionCode, anonymousSessionId, status: 'ACTIVE' },
    { $set: { status: 'PAUSED', pausedAt: new Date() } },
    { new: true }
  ).lean();
  if (!session) {
    const err = new Error('Active navigation session not found for pause.');
    err.statusCode = 404;
    throw err;
  }
  return { session };
}

export async function resumeNavigationSession({ sessionCode, anonymousSessionId = 'anon-driver' }) {
  const session = await NavigationSession.findOneAndUpdate(
    { sessionCode, anonymousSessionId, status: 'PAUSED' },
    { $set: { status: 'ACTIVE', pausedAt: null } },
    { new: true }
  ).lean();
  if (!session) {
    const err = new Error('Paused navigation session not found for resume.');
    err.statusCode = 404;
    throw err;
  }
  return { session };
}

export async function completeNavigationSession({ sessionCode, anonymousSessionId = 'anon-driver' }) {
  const session = await NavigationSession.findOneAndUpdate(
    { sessionCode, anonymousSessionId, status: { $in: ['ACTIVE', 'PAUSED', 'ARRIVED'] } },
    { $set: { status: 'COMPLETED', endedAt: new Date() } },
    { new: true }
  ).lean();
  if (!session) {
    const err = new Error('Navigation session not found.');
    err.statusCode = 404;
    throw err;
  }
  return { session };
}

export async function stopNavigationSession({ sessionCode, anonymousSessionId = 'anon-driver' }) {
  const session = await NavigationSession.findOneAndUpdate(
    { sessionCode, anonymousSessionId },
    { $set: { status: 'STOPPED', endedAt: new Date() } },
    { new: true }
  ).lean();
  if (!session) {
    const err = new Error('Navigation session not found.');
    err.statusCode = 404;
    throw err;
  }
  return { session };
}

export async function deleteNavigationSession({ sessionCode, anonymousSessionId = 'anon-driver' }) {
  const deleted = await NavigationSession.findOneAndDelete({ sessionCode, anonymousSessionId }).lean();
  if (!deleted) {
    const err = new Error('Navigation session not found for deletion.');
    err.statusCode = 404;
    throw err;
  }
  return { deleted: true, sessionCode };
}

export async function processNavigationGpsUpdate({
  sessionCode,
  anonymousSessionId = 'anon-driver',
  latitude = null,
  longitude = null,
  timestamp = null,
  timestampIso = null,
  receivedAtMs = null,
  nowMs = null,
  accuracyMetres = null,
  horizontalAccuracyM = null,
  speedMs = null,
  speedKmh = null,
  headingDeg = null,
  permissionDenied = false,
  signalLost = false,
  preferredLanguage = null,
  parallelRoadCandidates = [],
  autoReroute = false,
  overrideSolarCondition = null,
  overrideWeather = null
}) {
  assertDatabaseReady();
  const evalNowMs = nowMs != null && Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const session = await NavigationSession.findOne({ sessionCode, anonymousSessionId });
  if (!session) {
    const err = new Error('Navigation session not found for this caller session.');
    err.statusCode = 404;
    throw err;
  }
  if (session.expiresAt && new Date(session.expiresAt).getTime() < evalNowMs) {
    session.status = 'ENDED';
    session.endedAt = new Date(evalNowMs);
    await session.save().catch(() => {});
    const err = new Error('Navigation session has expired. Start a new navigation session.');
    err.statusCode = 410;
    throw err;
  }
  if (session.status !== 'ACTIVE') {
    const err = new Error(`Navigation session is currently ${session.status}.`);
    err.statusCode = 400;
    throw err;
  }

  // Active journeys reload route cleanly even after backend restarts or >20m unused cache expiry!
  const route = await getCachedNavigationRoute(session.routeId);
  if (!route) {
    const err = new Error('Associated NavigationRoute expired or missing.');
    err.statusCode = 404;
    throw err;
  }

  const rawTs = timestamp ?? timestampIso ?? evalNowMs;
  const tsMs = typeof rawTs === 'number' ? rawTs : new Date(rawTs).getTime();
  const acc = accuracyMetres ?? horizontalAccuracyM ?? null;
  const isReplay = session.mode !== 'LIVE_GPS_MODE';

  // 1. Strengthened HMM/Continuity Real-Time Map Matching with Bounded Latency Compensation (ZERO external calls!)
  const matchResult = matchGpsUpdateToRoute({
    latitude,
    longitude,
    accuracyMetres: acc,
    timestampMs: tsMs,
    receivedAtMs,
    nowMs: isReplay ? null : evalNowMs,
    speedKmh,
    speedMs,
    headingDeg,
    permissionDenied,
    signalLost,
    isReplayMode: isReplay,
    previousMatch: session.lastMatchState || session.lastFix,
    routeCoordinates: route.geometry?.coordinates || [],
    totalRouteDistanceM: route.totalDistanceMetres,
    safetySegments: route.safetySegments || [],
    parallelRoadCandidates
  });

  if (!matchResult.accepted) {
    return {
      accepted: false,
      matchStatus: matchResult.matchStatus,
      gpsQualityStatus: matchResult.gpsQualityStatus,
      reason: matchResult.reason,
      impliedSpeedKmh: matchResult.impliedSpeedKmh,
      deltaSeconds: matchResult.deltaSeconds,
      sessionCode: session.sessionCode,
      mode: session.mode,
      journeySourceType: session.journeySourceType
    };
  }

  const distAlongRouteM = matchResult.distanceAlongRouteM ?? session.distanceTravelledMetres ?? 0;
  const lateralDeviationM = matchResult.lateralDeviationM ?? 0;
  const remainingDistM = Math.max(0, route.totalDistanceMetres - distAlongRouteM);

  // 2. Confirmed Route Deviation Detection (sustained >= 2 valid fixes off route > 75m)
  if (matchResult.matchStatus === MATCH_STATUS.OFF_ROUTE) {
    session.consecutiveDeviationCount = (session.consecutiveDeviationCount || 0) + 1;
  } else if (matchResult.matchStatus === MATCH_STATUS.MATCHED && lateralDeviationM <= 65) {
    session.consecutiveDeviationCount = 0;
  }
  const deviationDetected = session.consecutiveDeviationCount >= 2;
  session.deviationDetected = deviationDetected;

  // 3. Active & Upcoming Dynamic Route Segments
  const segs = route.safetySegments || [];
  const activeSegIdx = matchResult.matchedSegmentIndex != null ? matchResult.matchedSegmentIndex : session.activeSegmentIndex || 0;
  const activeSegment = segs[activeSegIdx] || null;
  const upcomingSegment = segs[activeSegIdx + 1] || null;
  const segmentSwitched = session.activeSegmentCode !== activeSegment?.segmentCode;

  // 4. Dynamic ETA Calculation
  const effectiveSpeedKmh =
    matchResult.computedSpeedKmh != null && matchResult.computedSpeedKmh >= 12
      ? matchResult.computedSpeedKmh
      : route.estimatedDurationSeconds > 0
        ? (route.totalDistanceMetres / route.estimatedDurationSeconds) * 3.6
        : 45;
  const remainingEtaSeconds = Math.round((remainingDistM / 1000 / Math.max(10, effectiveSpeedKmh)) * 3600);

  // 5. Arrival Detection (< 60m from destination after 70% route progress)
  if (latitude != null && longitude != null && matchResult.matchStatus !== MATCH_STATUS.GPS_UNAVAILABLE) {
    const destDistM =
      turf.distance(
        turf.point([Number(longitude), Number(latitude)]),
        turf.point([route.destination.longitude, route.destination.latitude]),
        { units: 'kilometers' }
      ) * 1000;
    if (destDistM <= 60 && distAlongRouteM > route.totalDistanceMetres * 0.7) {
      session.status = 'ARRIVED';
      session.endedAt = new Date();
    }
  }

  // 6. Next Turn-by-Turn Instruction
  const nextInstruction =
    (route.instructions || []).find((ins) => Number(ins.routeOffsetMetres || 0) > distAlongRouteM + 15) || null;
  const distanceToNextTurnM = nextInstruction
    ? Math.max(0, Math.round(Number(nextInstruction.routeOffsetMetres) - distAlongRouteM))
    : null;

  // 7. Environmental Context (Local NOAA solar calculation + CACHED route weather only — zero HTTP calls!)
  const solar = overrideSolarCondition
    ? { actualCondition: overrideSolarCondition, evaluatedTimestamp: new Date(tsMs).toISOString(), source: 'SCENARIO_OVERRIDE' }
    : computeSolarDaylightState({
        latitude: Number(latitude ?? route.origin.latitude),
        longitude: Number(longitude ?? route.origin.longitude),
        date: new Date(tsMs)
      });
  const weather = overrideWeather || route.weatherSnapshot || { available: false, conditionLabel: 'UNAVAILABLE' };

  // 8. Phase 3.5 Adaptive Kinematic Speed Transition Engine (with GPS interval & latency compensation)
  const upcomingRefLimit =
    upcomingSegment?.modules?.speedIntelligence?.categories?.verifiedLegalPostedSpeedLimit?.valueKmh ?? null;
  const upcomingRefBench =
    upcomingSegment?.modules?.speedIntelligence?.categories?.candidateSafetyBenchmark?.valueKmh ??
    activeSegment?.modules?.speedIntelligence?.categories?.candidateSafetyBenchmark?.valueKmh ??
    null;
  const targetRefSpeed = upcomingRefLimit ?? upcomingRefBench;
  const targetRefSource = upcomingRefLimit != null ? 'VERIFIED_POSTED_SPEED_LIMIT' : upcomingRefBench != null ? 'EXPERIMENTAL_SAFE_SYSTEM_BENCHMARK' : null;

  const speedTransition = computePredictiveSpeedTransition({
    currentSpeedKmh: matchResult.computedSpeedKmh,
    targetReferenceSpeedKmh: targetRefSpeed,
    targetReferenceSource: targetRefSource,
    vehicleCategory: session.vehicleCategory,
    surfaceCondition: weather?.rainMm > 0.3 ? 'WET_ASPHALT' : 'DRY_ASPHALT',
    gpsAccuracyMetres: acc ?? 15,
    gpsSamplingIntervalSec: matchResult.gpsSamplingIntervalSec ?? 1.5,
    daylightCondition: solar.actualCondition,
    weather
  });
  const lookAheadM = Math.max(300, speedTransition.recommendedAdvanceWarningM || 450);

  // 9. Phase 3.5 Per-Hazard Adaptive Route-Relative Hazard Anticipation
  const upcomingHazards = anticipateUpcomingRouteHazards({
    hazards: route.hazards || [],
    distanceAlongRouteM: distAlongRouteM,
    currentSpeedKmh: matchResult.computedSpeedKmh,
    lookAheadMetres: lookAheadM,
    useAdaptivePerHazardLookahead: true,
    vehicleCategory: session.vehicleCategory,
    surfaceCondition: weather?.rainMm > 0.3 ? 'WET_ASPHALT' : 'DRY_ASPHALT',
    gpsAccuracyMetres: acc ?? 15,
    gpsSamplingIntervalSec: matchResult.gpsSamplingIntervalSec ?? 1.5,
    daylightCondition: solar.actualCondition,
    weather,
    travelDirection: matchResult.travelDirection || 'FORWARD',
    isSimulatedRoute: session.journeySourceType === 'SIMULATED_JOURNEY'
  });

  // 10. Alert Prioritisation, Fatigue Prevention & Bilingual EN/TA Voice Guidance
  const lang = preferredLanguage || session.preferredLanguage || 'en-IN';
  const alertOutcome = evaluatePrioritisedAlertsAndVoice({
    upcomingHazards,
    nextTurnInstruction: nextInstruction,
    distanceToNextTurnM,
    matchResult,
    daylightCondition: solar.actualCondition,
    weather,
    routeVersion: session.routeVersion || route.routeVersion || 1,
    nowMs: tsMs,
    alertLifecycleMap: session.alertLifecycleMap || {},
    preferredLanguage: lang,
    cooldownMs: ALERT_COOLDOWN_MS
  });

  // 10b. Phase 3.5 Location-Aware & Time-Aware Traffic Freshness Gate (never displays stale or wrong-road traffic!)
  const locationAwareTraffic = evaluateLocationAwareTraffic({
    trafficSnapshots: route.trafficFlowSnapshots || [],
    singleFallbackSnapshot: route.trafficFlowSnapshot || null,
    currentCoordinate: matchResult.snappedCoordinate || (latitude != null && longitude != null ? [Number(longitude), Number(latitude)] : null),
    currentRoadName: activeSegment?.roadName || matchResult.matchedRoad || null,
    currentHeadingDeg: matchResult.headingDeg ?? null,
    nowMs: evalNowMs
  });

  // 11. Unified Explainable Driver Guidance (strict 6-category speed separation + fresh location-aware traffic)
  const driverGuidance = buildUnifiedDriverGuidance({
    matchResult,
    activeSegment,
    upcomingHazards,
    speedTransition,
    liveTraffic: locationAwareTraffic,
    daylightCondition: solar.actualCondition,
    weather
  });

  // 12. Persist session state (transient GPS by default; history stored ONLY if explicitly consented)
  const emittedN = alertOutcome.alertDecisions.filter((d) => d.action === 'EMITTED').length;
  const suppressedN = alertOutcome.alertDecisions.filter((d) => d.action === 'SUPPRESSED').length;

  session.activeSegmentIndex = activeSegIdx;
  session.activeSegmentCode = activeSegment?.segmentCode || null;
  session.distanceTravelledMetres = distAlongRouteM;
  session.remainingDistanceMetres = remainingDistM;
  session.remainingEtaSeconds = remainingEtaSeconds;
  session.alertLifecycleMap = alertOutcome.updatedLifecycleMap;
  session.emittedAlertCount = (session.emittedAlertCount || 0) + emittedN;
  session.suppressedAlertCount = (session.suppressedAlertCount || 0) + suppressedN;
  session.recentAlertAudit = [...(session.recentAlertAudit || []), ...alertOutcome.alertDecisions].slice(-50);

  if (latitude != null && longitude != null) {
    session.lastFix = {
      latitude: Number(latitude),
      longitude: Number(longitude),
      timestampMs: tsMs,
      accuracyMetres: acc ?? 15,
      speedKmh: matchResult.computedSpeedKmh,
      headingDeg: matchResult.headingDeg ?? null
    };
    session.lastMatchState = {
      latitude: Number(latitude),
      longitude: Number(longitude),
      timestampMs: tsMs,
      matchStatus: matchResult.matchStatus,
      confidence: matchResult.confidence,
      snappedCoordinate: matchResult.snappedCoordinate,
      distanceAlongRouteM: distAlongRouteM,
      lateralDeviationM,
      matchedSegmentIndex: activeSegIdx,
      matchedSegmentCode: activeSegment?.segmentCode || null,
      matchedRoad: matchResult.matchedRoad,
      gpsSamplingIntervalSec: matchResult.gpsSamplingIntervalSec,
      gpsQualityState: matchResult.gpsQualityState,
      headingDeg: matchResult.headingDeg ?? null,
      travelDirection: matchResult.travelDirection
    };
  }
  session.lastActivityAt = new Date(evalNowMs);

  if (session.persistHistoryConsented && latitude != null && longitude != null) {
    session.consentedHistory.push({
      timestampMs: tsMs,
      distanceAlongRouteM: distAlongRouteM,
      matchStatus: matchResult.matchStatus,
      speedKmh: matchResult.computedSpeedKmh,
      segmentCode: activeSegment?.segmentCode || null,
      emittedAlerts: alertOutcome.activeAlerts.map((a) => a.alertId)
    });
    if (session.consentedHistory.length > 500) {
      session.consentedHistory = session.consentedHistory.slice(-500);
    }
  }

  session.markModified('alertLifecycleMap');
  await session.save();

  // Optional inline automatic rerouting when sustained deviation is confirmed and caller enables autoReroute
  let autoRerouteResult = null;
  if (autoReroute === true && deviationDetected && latitude != null && longitude != null) {
    autoRerouteResult = await rerouteNavigationSession({
      sessionCode: session.sessionCode,
      anonymousSessionId,
      latitude: Number(latitude),
      longitude: Number(longitude),
      forceReroute: false
    }).catch((err) => ({
      rerouted: false,
      recoveredWithPreviousRoute: true,
      error: err.message
    }));
  }

  return {
    accepted: true,
    sessionCode: session.sessionCode,
    routeId: autoRerouteResult?.rerouted ? autoRerouteResult.newRoute?.routeId || route.routeId : route.routeId,
    routeVersion: autoRerouteResult?.rerouted ? autoRerouteResult.routeVersion : (session.routeVersion || route.routeVersion || 1),
    autoRerouteResult,
    mode: session.mode,
    journeySourceType: session.journeySourceType,
    isEmpiricalEligible: session.isEmpiricalEligible,
    status: session.status,
    matchStatus: matchResult.matchStatus,
    matchConfidence: matchResult.confidence,
    matchReason: matchResult.reason,
    matchDiagnostics: matchResult.diagnostics,
    gpsQualityState: matchResult.gpsQualityState,
    gpsQualityStatus: matchResult.gpsQualityStatus,
    gpsSamplingIntervalSec: matchResult.gpsSamplingIntervalSec,
    latencyCompensatedM: matchResult.latencyCompensatedM,
    trafficFreshness: locationAwareTraffic,
    isStationary: matchResult.isStationary,
    wrongDirectionDetected: matchResult.wrongDirectionDetected,
    currentVehicleSpeed: {
      valueKmh: matchResult.computedSpeedKmh,
      source: matchResult.speedSource,
      accuracyMetres: acc ?? 15
    },
    navigationProgress: {
      distanceTravelledMetres: distAlongRouteM,
      remainingDistanceMetres: remainingDistM,
      remainingDistanceKm: roundTo(remainingDistM / 1000, 2),
      remainingEtaSeconds,
      remainingEtaMinutes: roundTo(remainingEtaSeconds / 60, 1),
      lateralDeviationMetres: lateralDeviationM,
      consecutiveDeviationCount: session.consecutiveDeviationCount,
      deviationDetected,
      rerouteRecommended: deviationDetected
    },
    activeSegment: activeSegment
      ? {
          segmentIndex: activeSegment.segmentIndex,
          stableSegmentId: activeSegment.stableSegmentId,
          segmentCode: activeSegment.segmentCode,
          roadName: activeSegment.roadName,
          segmentSwitched,
          primaryContext: activeSegment.primaryContext,
          roadClassification: activeSegment.roadClassification,
          attributes: activeSegment.attributes,
          speedCategories: activeSegment.modules?.speedIntelligence?.categories,
          explainability: activeSegment.modules?.speedIntelligence?.explainability,
          nightSight: activeSegment.modules?.nightSight
        }
      : null,
    upcomingSegment: upcomingSegment
      ? {
          segmentIndex: upcomingSegment.segmentIndex,
          stableSegmentId: upcomingSegment.stableSegmentId,
          segmentCode: upcomingSegment.segmentCode,
          primaryContext: upcomingSegment.primaryContext,
          distanceAheadM: Math.max(0, upcomingSegment.distanceFromStartM - distAlongRouteM)
        }
      : null,
    nextTurnInstruction: nextInstruction ? { ...nextInstruction, distanceToNextTurnM } : null,
    driverGuidance,
    predictiveSpeedTransition: speedTransition,
    leadLookAheadMetres: lookAheadM,
    upcomingHazards: upcomingHazards.slice(0, 8),
    activeVoiceAlerts: alertOutcome.activeAlerts,
    voiceGuidanceEvents: alertOutcome.voiceGuidanceEvents,
    alertDecisions: alertOutcome.alertDecisions,
    environmentalContext: {
      daylightCondition: solar.actualCondition,
      weatherAvailable: Boolean(weather?.available),
      weatherLabel: weather?.conditionLabel || 'UNAVAILABLE',
      atmosphericVisibilityMetres: weather?.atmosphericVisibilityMetres ?? null,
      lightingStatus: activeSegment?.modules?.nightSight?.lightingStatus || 'LIGHTING_UNKNOWN',
      nightSightCaveat:
        'Atmospheric visibility is NOT measured roadway stopping sight distance; unmapped lighting remains LIGHTING_UNKNOWN.'
    }
  };
}

/**
 * Automatic & Manual Route Deviation Rerouting with:
 *  - Cooldown gating (15s) to prevent reroute oscillation spam
 *  - In-flight request deduplication & stale response rejection
 *  - Route version increment & automatic cancellation of outdated route alerts
 *  - Failure recovery preserving the previous active route if providers fail
 */
export async function rerouteNavigationSession({
  sessionCode,
  anonymousSessionId = 'anon-driver',
  latitude,
  longitude,
  forceReroute = false,
  skipOverpass = false
}) {
  const session = await NavigationSession.findOne({ sessionCode, anonymousSessionId });
  if (!session) {
    const err = new Error('Navigation session not found for this caller session.');
    err.statusCode = 404;
    throw err;
  }

  // Deduplicate concurrent reroute requests for the same session
  if (inFlightReroutes.has(sessionCode)) {
    return inFlightReroutes.get(sessionCode);
  }

  // Cooldown gate (unless explicitly forced)
  if (!forceReroute && session.lastRerouteAt) {
    const sinceMs = Date.now() - new Date(session.lastRerouteAt).getTime();
    if (sinceMs < REROUTE_COOLDOWN_MS) {
      return {
        rerouted: false,
        suppressedReason: 'REROUTE_COOLDOWN_ACTIVE',
        retryAfterSeconds: Math.ceil((REROUTE_COOLDOWN_MS - sinceMs) / 1000),
        session: session.toObject()
      };
    }
  }

  const oldRoute = await getCachedNavigationRoute(session.routeId);
  if (!oldRoute) {
    const err = new Error('Previous NavigationRoute not found.');
    err.statusCode = 404;
    throw err;
  }

  const requestVersionBefore = session.routeVersion || 1;

  const work = (async () => {
    try {
      const newRoute = await calculateNavigationRoute({
        origin: { latitude: Number(latitude), longitude: Number(longitude), label: 'Current Reroute Position' },
        destination: oldRoute.destination,
        vehicleCategory: session.vehicleCategory,
        includeAlternatives: false,
        forceRefresh: true
      });
      const analysed = await analyseNavigationRouteSafety(newRoute.routeId, { skipOverpass });

      // Stale response check: re-fetch session to ensure no newer reroute already won
      const freshSession = await NavigationSession.findOne({ sessionCode, anonymousSessionId });
      if (!freshSession || (freshSession.routeVersion || 1) !== requestVersionBefore) {
        return {
          rerouted: false,
          suppressedReason: 'STALE_REROUTE_RESPONSE_REJECTED',
          routeVersion: freshSession?.routeVersion || requestVersionBefore
        };
      }

      const nextVersion = requestVersionBefore + 1;
      // Cancel all pending alerts from superseded route version
      const cancelledMap = {};
      for (const [k, v] of Object.entries(freshSession.alertLifecycleMap || {})) {
        cancelledMap[k] = { ...v, state: 'CANCELLED', cancelReason: 'REROUTED_SUPERSEDED' };
      }

      freshSession.rerouteHistory.push({
        previousRouteId: freshSession.routeId,
        newRouteId: analysed.routeId,
        previousVersion: requestVersionBefore,
        newVersion: nextVersion,
        reroutedAt: new Date()
      });
      freshSession.routeId = analysed.routeId;
      freshSession.routeVersion = nextVersion;
      freshSession.activeSegmentIndex = 0;
      freshSession.activeSegmentCode = analysed.safetySegments?.[0]?.segmentCode || null;
      freshSession.consecutiveDeviationCount = 0;
      freshSession.deviationDetected = false;
      freshSession.remainingDistanceMetres = analysed.totalDistanceMetres;
      freshSession.remainingEtaSeconds = analysed.estimatedDurationSeconds;
      freshSession.lastRerouteAt = new Date();
      freshSession.alertLifecycleMap = cancelledMap;
      freshSession.markModified('alertLifecycleMap');
      await freshSession.save();

      routeMemoryCache.set(analysed.routeId, { route: analysed, expiresAtMs: Date.now() + ROUTE_CACHE_TTL_MS });

      return {
        rerouted: true,
        routeVersion: nextVersion,
        outdatedAlertsCancelledCount: Object.keys(cancelledMap).length,
        session: freshSession.toObject(),
        newRoute: analysed
      };
    } catch (err) {
      // Failure recovery: keep existing active route intact and report honest failure!
      return {
        rerouted: false,
        recoveredWithPreviousRoute: true,
        error: `Rerouting failed (${err.message}); retaining active route ${oldRoute.routeId}.`,
        routeId: oldRoute.routeId,
        routeVersion: requestVersionBefore,
        session: session.toObject()
      };
    } finally {
      inFlightReroutes.delete(sessionCode);
    }
  })();

  inFlightReroutes.set(sessionCode, work);
  return work;
}

/**
 * Clearly labelled SIMULATED_DEMONSTRATION_MODE / RECORDED_JOURNEY_REPLAY step progression
 * along genuine routed coordinates (never disguised as LIVE_GPS_MODE).
 */
export async function stepNavigationReplay({
  sessionCode,
  anonymousSessionId = 'anon-driver',
  stepMeters = 500,
  simulatedSpeedKmh = 54,
  preferredLanguage = null
}) {
  const session = await NavigationSession.findOne({ sessionCode, anonymousSessionId });
  if (!session) {
    const err = new Error('Navigation session not found.');
    err.statusCode = 404;
    throw err;
  }
  if (session.mode === 'LIVE_GPS_MODE') {
    const err = new Error('Replay stepping is forbidden on LIVE_GPS_MODE sessions — start a SIMULATED_DEMONSTRATION_MODE session instead.');
    err.statusCode = 400;
    throw err;
  }
  const route = await getCachedNavigationRoute(session.routeId);
  if (!route) {
    const err = new Error('Associated NavigationRoute not found.');
    err.statusCode = 404;
    throw err;
  }

  const routeLine = turf.lineString(route.geometry.coordinates);
  const nextDistM = Math.min(route.totalDistanceMetres, (session.distanceTravelledMetres || 0) + Number(stepMeters || 500));
  const pt = turf.along(routeLine, nextDistM / 1000, { units: 'kilometers' }).geometry.coordinates;
  const dtMs = Math.max(5000, Math.round((Number(stepMeters || 500) / Math.max(5, Number(simulatedSpeedKmh || 54) / 3.6)) * 1000));
  const prevTs = session.lastFix?.timestampMs || Date.now();

  const update = await processNavigationGpsUpdate({
    sessionCode: session.sessionCode,
    anonymousSessionId,
    latitude: pt[1],
    longitude: pt[0],
    timestamp: prevTs + dtMs,
    accuracyMetres: 8,
    speedMs: Number(simulatedSpeedKmh || 54) / 3.6,
    preferredLanguage
  });

  return {
    isSimulatedReplay: session.mode === 'SIMULATED_DEMONSTRATION_MODE',
    journeySourceType: session.journeySourceType,
    isEmpiricalEligible: false,
    disclaimer:
      'SIMULATED DEMONSTRATION REPLAY along real routed road coordinates — NOT genuine smartphone GPS movement and excluded from empirical validation.',
    ...update
  };
}

export async function getRouteSafetyProfile(routeId) {
  let route = await getCachedNavigationRoute(routeId);
  if (!route) {
    const err = new Error(`NavigationRoute "${routeId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (!route.safetyAnalysisCompleted) {
    route = await analyseNavigationRouteSafety(routeId);
    routeMemoryCache.set(routeId, { route, expiresAtMs: Date.now() + ROUTE_CACHE_TTL_MS });
  }
  return {
    routeId: route.routeId,
    routeVersion: route.routeVersion || 1,
    provider: route.provider,
    origin: route.origin,
    destination: route.destination,
    totalDistanceKm: route.totalDistanceKm,
    estimatedDurationMinutes: route.estimatedDurationMinutes,
    safetySummary: route.safetySummary,
    alternativeComparison: route.alternativeComparison,
    continuousZones: route.continuousZones,
    safetySegments: route.safetySegments,
    hazards: route.hazards,
    trafficIncidents: route.trafficIncidents || [],
    enrichmentSources: route.enrichmentSources || [],
    weatherSnapshot: route.weatherSnapshot,
    solarSnapshot: route.solarSnapshot
  };
}

export async function getRouteUpcomingHazards(routeId, { distanceAlongRouteM = 0, latitude = null, longitude = null, lookAheadM = 600, currentSpeedKmh = null } = {}) {
  let route = await getCachedNavigationRoute(routeId);
  if (!route) {
    const err = new Error(`NavigationRoute "${routeId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (!route.safetyAnalysisCompleted) {
    route = await analyseNavigationRouteSafety(routeId);
  }
  let curDistM = Number(distanceAlongRouteM) || 0;
  if (latitude != null && longitude != null && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude))) {
    const snap = turf.nearestPointOnLine(
      turf.lineString(route.geometry.coordinates),
      turf.point([Number(longitude), Number(latitude)]),
      { units: 'kilometers' }
    );
    curDistM = Math.round((snap.properties?.location || 0) * 1000);
  }
  const upcoming = anticipateUpcomingRouteHazards({
    hazards: route.hazards || [],
    distanceAlongRouteM: curDistM,
    currentSpeedKmh: currentSpeedKmh != null ? Number(currentSpeedKmh) : null,
    lookAheadMetres: Math.min(5000, Math.max(100, Number(lookAheadM) || 600))
  });
  return {
    routeId: route.routeId,
    distanceAlongRouteM: curDistM,
    lookAheadMetres: Number(lookAheadM) || 600,
    totalUpcoming: upcoming.length,
    upcomingHazards: upcoming
  };
}

/**
 * Phase 4 Preparation: Licence-Clean Offline Route Safety Pack Contract.
 * Strictly includes ONLY permitted data (route geometry, ordered segments, permitted instructions,
 * OSM ODbL 1.0 hazards, verified speed limits, experimental benchmarks) and EXCLUDES
 * proprietary third-party live traffic tiles/feeds.
 */
export async function buildOfflineRouteSafetyPack(routeId) {
  let route = await getCachedNavigationRoute(routeId);
  if (!route) {
    const err = new Error(`NavigationRoute "${routeId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (!route.safetyAnalysisCompleted) {
    route = await analyseNavigationRouteSafety(routeId);
  }
  const generatedAt = new Date();
  const expiresAt = new Date(generatedAt.getTime() + 7 * 24 * 60 * 60 * 1000);

  return {
    packageVersion: 'SpeedTwin-V11-OfflinePack-1.0',
    schemaContract: 'v11.phase4.offline_pack_prep',
    downloadedAt: generatedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    attribution: [
      '© OpenStreetMap contributors (ODbL 1.0)',
      'SpeedTwin Experimental Safe System Benchmarks (CC-BY 4.0 / Research Prototype)'
    ],
    licenceNotice:
      'Contains licence-clean route geometry, ordered safety segments, OSM ODbL 1.0 mapped hazards, verified posted speed limits, and SpeedTwin advisory benchmarks ONLY. Strictly excludes prohibited third-party live traffic tiles, proprietary probe speeds, and commercial map tiles.',
    excludedThirdPartyData: ['TOMTOM_TRAFFIC_FLOW_TILES', 'TOMTOM_LIVE_PROBE_SPEEDS', 'PROPRIETARY_MAP_TILES'],
    routeId: route.routeId,
    routeVersion: route.routeVersion || 1,
    origin: route.origin,
    destination: route.destination,
    totalDistanceKm: route.totalDistanceKm,
    estimatedDurationMinutes: route.estimatedDurationMinutes,
    geometry: route.geometry,
    instructions: (route.instructions || []).map((ins) => ({
      index: ins.index,
      text: ins.text,
      maneuverType: ins.maneuverType,
      routeOffsetMetres: ins.routeOffsetMetres,
      distanceToNextMetres: ins.distanceToNextMetres,
      roadName: ins.roadName,
      location: ins.location
    })),
    continuousZones: route.continuousZones,
    // Exclude any live third-party provider incidents from offline pack
    hazards: (route.hazards || []).filter((h) => h.verificationStatus !== 'LIVE_PROVIDER_INCIDENT'),
    safetySegments: (route.safetySegments || []).map((s) => ({
      stableSegmentId: s.stableSegmentId,
      segmentCode: s.segmentCode,
      cumulativeStartM: s.cumulativeStartM ?? s.distanceFromStartM,
      cumulativeEndM: s.cumulativeEndM ?? (s.distanceFromStartM + s.lengthMetres),
      distanceFromStartM: s.distanceFromStartM,
      lengthMetres: s.lengthMetres,
      bearingDeg: s.bearingDeg,
      roadName: s.roadName,
      roadClassification: s.roadClassification,
      primaryContext: s.primaryContext,
      verifiedPostedLimitKmh: s.modules?.speedIntelligence?.categories?.verifiedLegalPostedSpeedLimit?.valueKmh ?? null,
      mappedSpeedLimitKmh: s.modules?.speedIntelligence?.categories?.mapRecordedSpeedLimit?.valueKmh ?? null,
      experimentalBenchmarkKmh: s.modules?.speedIntelligence?.categories?.candidateSafetyBenchmark?.valueKmh ?? null,
      driverGuidance: s.modules?.speedIntelligence?.driverGuidance,
      lightingStatus: s.modules?.nightSight?.lightingStatus || 'LIGHTING_UNKNOWN',
      evidenceCompleteness: s.evidenceCompleteness ?? null
    }))
  };
}
