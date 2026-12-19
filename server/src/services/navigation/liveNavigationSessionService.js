import crypto from 'crypto';
import * as turf from '@turf/turf';
import { NavigationRoute, NavigationSession } from '../../models/index.js';
import { calculateNavigationRoute } from './routingProviderService.js';
import { analyseNavigationRouteSafety } from './routeSafetyAnalysisService.js';
import { computeSpeedSensitiveWarningDistance } from '../v9/speedGuardService.js';
import { computeSolarDaylightState, fetchRuralWeatherIntelligence } from '../v9/nightSightService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * PHASE 3 — ROUTE-AWARE LIVE DRIVE & PREDICTIVE NAVIGATION ENGINE
 *
 * Supports:
 *  - LIVE_GPS_MODE (consented real device GPS)
 *  - RECORDED_JOURNEY_REPLAY (replaying saved consented observations)
 *  - SIMULATED_DEMONSTRATION_MODE (clearly labelled route replay for hackathon demo)
 *
 * Features:
 *  - Route-aware snapping & automatic active segment switching
 *  - Remaining distance & dynamic ETA along connected route
 *  - Upcoming turn-by-turn maneuver + ahead-only hazards along route with EN/TA voice text
 *  - GPS accuracy filtering, impossible-jump rejection, alert cooldown & duplicate suppression
 *  - Confirmed route deviation detection (>75m for 2 fixes) + automatic rerouting endpoint
 *  - ODbL-clean offline route safety package
 */

const ALERT_COOLDOWN_MS = 35 * 1000;

export async function startNavigationSession({
  routeId,
  anonymousSessionId = 'anon-driver',
  mode = 'LIVE_GPS_MODE',
  vehicleCategory = 'car',
  consentGranted = false
}) {
  let route = await NavigationRoute.findOne({ routeId }).lean();
  if (!route) {
    const err = new Error(`NavigationRoute "${routeId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (!route.safetyAnalysisCompleted || !(route.safetySegments || []).length) {
    route = await analyseNavigationRouteSafety(routeId);
  }

  const validMode = ['LIVE_GPS_MODE', 'RECORDED_JOURNEY_REPLAY', 'SIMULATED_DEMONSTRATION_MODE'].includes(mode)
    ? mode
    : 'LIVE_GPS_MODE';

  if (validMode === 'LIVE_GPS_MODE' && !consentGranted) {
    const err = new Error('Explicit user consent (consentGranted: true) is required to start LIVE_GPS_MODE.');
    err.statusCode = 400;
    throw err;
  }

  const sessionCode = `NAVSESS-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const firstSeg = route.safetySegments?.[0] || null;

  const doc = await NavigationSession.create({
    sessionCode,
    anonymousSessionId,
    routeId: route.routeId,
    mode: validMode,
    vehicleCategory: route.vehicleCategory || vehicleCategory,
    status: 'ACTIVE',
    consentGranted: Boolean(consentGranted),
    activeSegmentIndex: 0,
    activeSegmentCode: firstSeg?.segmentCode || null,
    distanceTravelledMetres: 0,
    remainingDistanceMetres: route.totalDistanceMetres,
    remainingEtaSeconds: route.estimatedDurationSeconds,
    consecutiveDeviationCount: 0,
    deviationDetected: false,
    replayCursorIndex: 0,
    recentAlertMap: {}
  });

  return {
    session: doc.toObject(),
    routeSummary: {
      routeId: route.routeId,
      origin: route.origin,
      destination: route.destination,
      totalDistanceKm: route.totalDistanceKm,
      estimatedDurationMinutes: route.estimatedDurationMinutes,
      totalSegments: route.safetySegments?.length || 0,
      totalHazards: route.hazards?.length || 0
    }
  };
}

export async function processNavigationGpsUpdate({
  sessionCode,
  anonymousSessionId = 'anon-driver',
  latitude,
  longitude,
  timestamp = null,
  timestampIso = null,
  accuracyMetres = null,
  horizontalAccuracyM = null,
  speedMs = null,
  speedKmh = null,
  headingDeg = null
}) {
  const session = await NavigationSession.findOne({ sessionCode, anonymousSessionId });
  if (!session) {
    const err = new Error('Navigation session not found for this caller session.');
    err.statusCode = 404;
    throw err;
  }
  if (session.status !== 'ACTIVE') {
    const err = new Error(`Navigation session is already ${session.status}.`);
    err.statusCode = 400;
    throw err;
  }

  const lat = Number(latitude);
  const lng = Number(longitude);
  const rawTs = timestamp ?? timestampIso ?? Date.now();
  const tsMs = typeof rawTs === 'number' ? rawTs : new Date(rawTs).getTime();
  const rawAcc = accuracyMetres ?? horizontalAccuracyM ?? 15;
  const acc = rawAcc != null ? Number(rawAcc) : 15;
  const resolvedSpeedMs =
    speedMs != null && Number.isFinite(Number(speedMs))
      ? Number(speedMs)
      : speedKmh != null && Number.isFinite(Number(speedKmh))
        ? Number(speedKmh) / 3.6
        : null;

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    const err = new Error('Invalid GPS latitude/longitude.');
    err.statusCode = 400;
    throw err;
  }

  const route = await NavigationRoute.findOne({ routeId: session.routeId }).lean();
  if (!route) {
    const err = new Error('Associated NavigationRoute expired or missing.');
    err.statusCode = 404;
    throw err;
  }

  // 1. Reject impossible GPS teleportation jumps (> 180 km/h implied speed)
  let gpsQualityStatus = 'VALID';
  let computedSpeedKmh = resolvedSpeedMs != null && resolvedSpeedMs >= 0
    ? roundTo(resolvedSpeedMs * 3.6, 1)
    : null;
  let speedSource =
    session.mode === 'SIMULATED_DEMONSTRATION_MODE'
      ? 'SIMULATED_DEMO'
      : computedSpeedKmh != null
        ? 'DEVICE_GPS'
        : 'UNAVAILABLE';

  if (session.lastFix?.latitude != null && session.lastFix?.timestampMs != null) {
    const dtSec = (tsMs - session.lastFix.timestampMs) / 1000;
    const jumpM =
      turf.distance(
        turf.point([session.lastFix.longitude, session.lastFix.latitude]),
        turf.point([lng, lat]),
        { units: 'kilometers' }
      ) * 1000;

    // BUG-QA-06 FIX: Reject out-of-order timestamps & ignore duplicate GPS fixes without corrupting lastFix
    if (dtSec < -0.5) {
      return {
        accepted: false,
        gpsQualityStatus: 'REJECTED_OUT_OF_ORDER_TIMESTAMP',
        sessionCode: session.sessionCode,
        mode: session.mode,
        deltaSeconds: roundTo(dtSec, 2)
      };
    }
    if (Math.abs(dtSec) <= 0.1 && jumpM < 2) {
      return {
        accepted: false,
        gpsQualityStatus: 'DUPLICATE_GPS_FIX_IGNORED',
        sessionCode: session.sessionCode,
        mode: session.mode
      };
    }

    if (dtSec > 0.2) {
      const impliedKmh = (jumpM / dtSec) * 3.6;
      if (impliedKmh > 180 && jumpM > 80) {
        return {
          accepted: false,
          gpsQualityStatus: 'REJECTED_IMPOSSIBLE_GPS_JUMP',
          impliedSpeedKmh: roundTo(impliedKmh, 1),
          sessionCode: session.sessionCode,
          mode: session.mode
        };
      }
      if (computedSpeedKmh == null && dtSec >= 1 && dtSec <= 30) {
        computedSpeedKmh = impliedKmh < 2.2 ? 0 : roundTo(impliedKmh, 1);
        speedSource = session.mode === 'SIMULATED_DEMONSTRATION_MODE' ? 'SIMULATED_DEMO' : 'GPS_DISTANCE_ESTIMATE';
      }
    }
  }

  const lowGpsConfidence = !Number.isFinite(acc) || acc > 55;
  if (lowGpsConfidence) gpsQualityStatus = 'LOW_ACCURACY_GPS';

  // 2. Route-aware snapping via turf.nearestPointOnLine
  const routeLine = turf.lineString(route.geometry.coordinates);
  const snap = turf.nearestPointOnLine(routeLine, turf.point([lng, lat]), { units: 'kilometers' });
  const lateralDeviationM = Math.round((snap.properties?.dist || 0) * 1000);
  const distAlongRouteM = Math.round((snap.properties?.location || 0) * 1000);
  const remainingDistM = Math.max(0, route.totalDistanceMetres - distAlongRouteM);

  // 3. Confirmed Route Deviation Detection (> 75m off route for 2 consecutive valid-accuracy fixes)
  if (!lowGpsConfidence && lateralDeviationM > 75) {
    session.consecutiveDeviationCount = (session.consecutiveDeviationCount || 0) + 1;
  } else if (lateralDeviationM <= 65) {
    session.consecutiveDeviationCount = 0;
  }
  const deviationDetected = session.consecutiveDeviationCount >= 2;
  session.deviationDetected = deviationDetected;

  // 4. Automatic Active Segment Switching & Upcoming Segment Identification
  const segs = route.safetySegments || [];
  let activeSegIdx = segs.findIndex(
    (s) => distAlongRouteM >= s.distanceFromStartM && distAlongRouteM <= s.distanceFromStartM + s.lengthMetres
  );
  if (activeSegIdx === -1) {
    activeSegIdx = distAlongRouteM >= route.totalDistanceMetres ? Math.max(0, segs.length - 1) : 0;
  }
  const activeSegment = segs[activeSegIdx] || null;
  const upcomingSegment = segs[activeSegIdx + 1] || null;
  const segmentSwitched = session.activeSegmentCode !== activeSegment?.segmentCode;

  // 5. Dynamic ETA calculation
  const effectiveSpeedKmh =
    computedSpeedKmh != null && computedSpeedKmh >= 12
      ? computedSpeedKmh
      : route.estimatedDurationSeconds > 0
        ? (route.totalDistanceMetres / route.estimatedDurationSeconds) * 3.6
        : 45;
  const remainingEtaSeconds = Math.round((remainingDistM / 1000 / Math.max(10, effectiveSpeedKmh)) * 3600);

  // 6. Arrival detection (< 60 m from destination)
  const destDistM =
    turf.distance(
      turf.point([lng, lat]),
      turf.point([route.destination.longitude, route.destination.latitude]),
      { units: 'kilometers' }
    ) * 1000;
  if (destDistM <= 60 && distAlongRouteM > route.totalDistanceMetres * 0.7) {
    session.status = 'ARRIVED';
    session.endedAt = new Date();
  }

  // 7. Next turn-by-turn instruction along the route
  const nextInstruction =
    (route.instructions || []).find((ins) => Number(ins.routeOffsetMetres || 0) > distAlongRouteM + 15) || null;
  const distanceToNextTurnM = nextInstruction
    ? Math.max(0, Math.round(Number(nextInstruction.routeOffsetMetres) - distAlongRouteM))
    : null;

  // 8. Speed-sensitive ahead-only hazards along route + Night/Weather caution + Cooldown suppression
  const targetAdv = activeSegment?.modules?.speedIntelligence?.driverGuidance?.driverFacingAdvisoryKmh || 40;
  const leadInfo = computeSpeedSensitiveWarningDistance({
    currentSpeedKmh: computedSpeedKmh ?? 60,
    targetAdvisorySpeedKmh: targetAdv
  });
  const lookAheadM = Math.max(300, leadInfo.recommendedWarningDistanceM || 450);

  const recentMap = { ...(session.recentAlertMap || {}) };
  const activeAlerts = [];
  const upcomingHazards = (route.hazards || [])
    .filter((h) => h.distanceAlongRouteM >= distAlongRouteM && h.distanceAlongRouteM - distAlongRouteM <= lookAheadM)
    .map((h) => ({
      ...h,
      distanceAheadAlongRouteM: Math.round(h.distanceAlongRouteM - distAlongRouteM)
    }));

  for (const h of upcomingHazards.slice(0, 5)) {
    const lastFired = Number(recentMap[h.hazardId] || 0);
    if (tsMs - lastFired >= ALERT_COOLDOWN_MS) {
      recentMap[h.hazardId] = tsMs;
      activeAlerts.push({
        alertId: h.hazardId,
        type: h.hazardType,
        severity: h.severity,
        distanceAheadM: h.distanceAheadAlongRouteM,
        voiceEn: `${h.titleEn} in ${h.distanceAheadAlongRouteM} metres.`,
        voiceTa: `${h.titleTa} (${h.distanceAheadAlongRouteM} மீட்டரில்).`,
        accessConnectivityStatus: h.accessConnectivityStatus
      });
    }
  }

  // Live solar & weather caution (non-spammy cooldown)
  const solar = computeSolarDaylightState({ latitude: lat, longitude: lng });
  const weather = route.weatherSnapshot?.available
    ? route.weatherSnapshot
    : await fetchRuralWeatherIntelligence({ latitude: lat, longitude: lng }).catch(() => ({ available: false }));

  if (solar.actualCondition === 'NIGHTTIME' || solar.actualCondition === 'TWILIGHT') {
    const k = `ENV_NIGHT_${solar.actualCondition}`;
    if (tsMs - Number(recentMap[k] || 0) >= 5 * 60 * 1000) {
      recentMap[k] = tsMs;
      activeAlerts.push({
        alertId: k,
        type: 'NIGHTTIME_CAUTION',
        severity: 'MEDIUM',
        distanceAheadM: 0,
        voiceEn: `${solar.actualCondition === 'NIGHTTIME' ? 'Nighttime' : 'Twilight'} visibility caution — drive within headlight stopping distance.`,
        voiceTa: 'இரவு நேர எச்சரிக்கை — குறைந்த பார்வைத் தூரத்தில் கவனமாகச் செல்லவும்.'
      });
    }
  }
  if (weather?.available && (weather.rainMm > 0.5 || weather.fogIndicator)) {
    const k = `ENV_WEATHER_${weather.fogIndicator ? 'FOG' : 'RAIN'}`;
    if (tsMs - Number(recentMap[k] || 0) >= 5 * 60 * 1000) {
      recentMap[k] = tsMs;
      activeAlerts.push({
        alertId: k,
        type: 'WEATHER_CAUTION',
        severity: 'HIGH',
        distanceAheadM: 0,
        voiceEn: weather.fogIndicator
          ? 'Fog reported ahead — reduce speed.'
          : `Rainfall reported (${weather.rainMm} mm) — wet road stopping distance increased.`,
        voiceTa: 'மழை / மூடுபனி எச்சரிக்கை — ஈரமான சாலையில் மெதுவாகச் செல்லவும்.'
      });
    }
  }

  // Persist updated session state
  session.activeSegmentIndex = activeSegIdx;
  session.activeSegmentCode = activeSegment?.segmentCode || null;
  session.distanceTravelledMetres = distAlongRouteM;
  session.remainingDistanceMetres = remainingDistM;
  session.remainingEtaSeconds = remainingEtaSeconds;
  session.recentAlertMap = recentMap;
  session.lastFix = {
    latitude: lat,
    longitude: lng,
    timestampMs: tsMs,
    accuracyMetres: acc,
    speedKmh: computedSpeedKmh,
    headingDeg: headingDeg ?? null
  };
  await session.save();

  // Respect Phase 0 low-GPS-confidence fallback
  const baseGuidance = activeSegment?.modules?.speedIntelligence?.driverGuidance || null;
  const driverGuidance = lowGpsConfidence
    ? {
        driverFacingAdvisoryKmh: null,
        numericGuidanceSuppressed: true,
        guidanceStatus: 'SUPPRESSED_LOW_GPS_ACCURACY',
        cautionMessage: `GPS accuracy (±${Math.round(acc)}m) is too low for road-specific numeric speed guidance — obey roadside signs.`,
        cautionMessageTa: 'ஜி.பி.எஸ் துல்லியம் குறைவாக உள்ளது — சாலையோர பலகைகளைப் பின்பற்றவும்.'
      }
    : baseGuidance;

  // BUG-QA-07 FIX: Wrong-way travel direction detection & stationary state indicator
  let wrongDirectionDetected = false;
  if (
    !lowGpsConfidence &&
    headingDeg != null &&
    Number.isFinite(Number(headingDeg)) &&
    activeSegment?.bearingDeg != null &&
    computedSpeedKmh != null &&
    computedSpeedKmh >= 10
  ) {
    const hDiffRaw = Math.abs(((Number(headingDeg) - Number(activeSegment.bearingDeg)) % 360 + 540) % 360 - 180);
    if (hDiffRaw >= 135) {
      wrongDirectionDetected = true;
    }
  }
  const isStationary = computedSpeedKmh != null && computedSpeedKmh < 2.2;

  return {
    accepted: true,
    sessionCode: session.sessionCode,
    mode: session.mode,
    status: session.status,
    gpsQualityStatus,
    isStationary,
    wrongDirectionDetected,
    currentVehicleSpeed: {
      valueKmh: computedSpeedKmh,
      source: speedSource,
      accuracyMetres: acc
    },
    navigationProgress: {
      distanceTravelledMetres: distAlongRouteM,
      remainingDistanceMetres: remainingDistM,
      remainingDistanceKm: roundTo(remainingDistM / 1000, 2),
      remainingEtaSeconds,
      remainingEtaMinutes: roundTo(remainingEtaSeconds / 60, 1),
      lateralDeviationMetres: lateralDeviationM,
      deviationDetected,
      rerouteRecommended: deviationDetected
    },
    activeSegment: activeSegment
      ? {
          segmentIndex: activeSegment.segmentIndex,
          segmentCode: activeSegment.segmentCode,
          segmentSwitched,
          primaryContext: activeSegment.primaryContext,
          roadClassification: activeSegment.roadClassification,
          speedCategories: activeSegment.modules?.speedIntelligence?.categories,
          explainability: activeSegment.modules?.speedIntelligence?.explainability,
          nightSight: activeSegment.modules?.nightSight
        }
      : null,
    upcomingSegment: upcomingSegment
      ? {
          segmentIndex: upcomingSegment.segmentIndex,
          segmentCode: upcomingSegment.segmentCode,
          primaryContext: upcomingSegment.primaryContext,
          distanceAheadM: Math.max(0, upcomingSegment.distanceFromStartM - distAlongRouteM)
        }
      : null,
    nextTurnInstruction: nextInstruction
      ? { ...nextInstruction, distanceToNextTurnM }
      : null,
    driverGuidance,
    leadLookAheadMetres: lookAheadM,
    upcomingHazards: upcomingHazards.slice(0, 8),
    activeVoiceAlerts: activeAlerts,
    environmentalContext: {
      daylightCondition: solar.actualCondition,
      weatherAvailable: Boolean(weather?.available),
      weatherLabel: weather?.conditionLabel || 'UNAVAILABLE'
    }
  };
}

export async function rerouteNavigationSession({ sessionCode, anonymousSessionId = 'anon-driver', latitude, longitude }) {
  const session = await NavigationSession.findOne({ sessionCode, anonymousSessionId });
  if (!session) {
    const err = new Error('Navigation session not found for this caller session.');
    err.statusCode = 404;
    throw err;
  }
  const oldRoute = await NavigationRoute.findOne({ routeId: session.routeId }).lean();
  if (!oldRoute) {
    const err = new Error('Previous NavigationRoute not found.');
    err.statusCode = 404;
    throw err;
  }

  const newRoute = await calculateNavigationRoute({
    origin: { latitude: Number(latitude), longitude: Number(longitude), label: 'Current Reroute Position' },
    destination: oldRoute.destination,
    vehicleCategory: session.vehicleCategory,
    includeAlternatives: false,
    forceRefresh: true
  });
  const analysed = await analyseNavigationRouteSafety(newRoute.routeId);

  session.rerouteHistory.push({
    previousRouteId: session.routeId,
    newRouteId: analysed.routeId,
    reroutedAt: new Date(),
    position: [Number(longitude), Number(latitude)]
  });
  session.routeId = analysed.routeId;
  session.activeSegmentIndex = 0;
  session.activeSegmentCode = analysed.safetySegments?.[0]?.segmentCode || null;
  session.consecutiveDeviationCount = 0;
  session.deviationDetected = false;
  session.remainingDistanceMetres = analysed.totalDistanceMetres;
  session.remainingEtaSeconds = analysed.estimatedDurationSeconds;
  await session.save();

  return {
    rerouted: true,
    session: session.toObject(),
    newRoute: analysed
  };
}

/**
 * Clearly labelled SIMULATED_DEMONSTRATION_MODE / RECORDED_JOURNEY_REPLAY step progression
 * along genuine Phase 1/2 route coordinates (never disguised as LIVE_GPS_MODE).
 */
export async function stepNavigationReplay({ sessionCode, anonymousSessionId = 'anon-driver', stepMeters = 500, simulatedSpeedKmh = 54 }) {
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
  const route = await NavigationRoute.findOne({ routeId: session.routeId }).lean();
  if (!route) {
    const err = new Error('Associated NavigationRoute not found.');
    err.statusCode = 404;
    throw err;
  }

  const routeLine = turf.lineString(route.geometry.coordinates);
  const nextDistM = Math.min(route.totalDistanceMetres, (session.distanceTravelledMetres || 0) + Number(stepMeters || 500));
  const pt = turf.along(routeLine, nextDistM / 1000, { units: 'kilometers' }).geometry.coordinates;

  const update = await processNavigationGpsUpdate({
    sessionCode: session.sessionCode,
    anonymousSessionId,
    latitude: pt[1],
    longitude: pt[0],
    timestamp: Date.now() + 25000,
    accuracyMetres: 8,
    speedMs: Number(simulatedSpeedKmh || 54) / 3.6
  });

  return {
    isSimulatedReplay: session.mode === 'SIMULATED_DEMONSTRATION_MODE',
    disclaimer:
      'SIMULATED DEMONSTRATION REPLAY along real routed road coordinates — NOT genuine smartphone GPS movement.',
    ...update
  };
}

export async function buildOfflineRouteSafetyPack(routeId) {
  let route = await NavigationRoute.findOne({ routeId }).lean();
  if (!route) {
    const err = new Error(`NavigationRoute "${routeId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (!route.safetyAnalysisCompleted) {
    route = await analyseNavigationRouteSafety(routeId);
  }
  return {
    packageVersion: 'SpeedTwin-V10-OfflineRoute-1.0',
    downloadedAt: new Date().toISOString(),
    licenceNotice:
      'Contains route safety segments, OpenStreetMap ODbL 1.0 hazards, and SpeedTwin advisory benchmarks ONLY. Excludes proprietary third-party live traffic tiles.',
    routeId: route.routeId,
    origin: route.origin,
    destination: route.destination,
    totalDistanceKm: route.totalDistanceKm,
    estimatedDurationMinutes: route.estimatedDurationMinutes,
    geometry: route.geometry,
    instructions: route.instructions,
    continuousZones: route.continuousZones,
    hazards: route.hazards,
    safetySegments: (route.safetySegments || []).map((s) => ({
      segmentCode: s.segmentCode,
      distanceFromStartM: s.distanceFromStartM,
      lengthMetres: s.lengthMetres,
      primaryContext: s.primaryContext,
      driverGuidance: s.modules?.speedIntelligence?.driverGuidance,
      lightingStatus: s.modules?.nightSight?.lightingStatus
    }))
  };
}
