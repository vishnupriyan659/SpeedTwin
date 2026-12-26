/**
 * SpeedTwin V11 — Phase 4: Local Browser-Side Offline GPS Map Matching Engine
 *
 * Pure browser port of Phase 3.5 predictiveMapMatchingService.js:
 *  - ZERO external network calls during GPS processing
 *  - Supports browser navigator.geolocation.watchPosition & deterministic replay traces
 *  - 6 explicit match statuses: MATCHED | AMBIGUOUS | LOW_CONFIDENCE | OFF_ROUTE | GPS_UNAVAILABLE | STALE_LOCATION
 *  - 5 explicit GPS quality states: GPS_RELIABLE | GPS_DEGRADED | GPS_STALE | GPS_UNAVAILABLE | POSITION_UNCERTAIN
 *  - Explicitly labels position-derived speed as POSITION_DERIVED_ESTIMATE when device GPS speed is missing
 *  - Detects sustained route deviation (stops obsolete turn-by-turn guidance) and clean route rejoining
 */

import * as turf from '@turf/turf';

export type OfflineMatchStatus =
  | 'MATCHED'
  | 'AMBIGUOUS'
  | 'LOW_CONFIDENCE'
  | 'OFF_ROUTE'
  | 'GPS_UNAVAILABLE'
  | 'STALE_LOCATION';

export type OfflineGpsQualityState =
  | 'GPS_RELIABLE'
  | 'GPS_DEGRADED'
  | 'GPS_STALE'
  | 'GPS_UNAVAILABLE'
  | 'POSITION_UNCERTAIN';

export interface OfflineGpsFixInput {
  latitude: number | null;
  longitude: number | null;
  accuracyMetres?: number | null;
  timestampMs?: number;
  nowMs?: number;
  deviceSpeedMs?: number | null;
  deviceSpeedKmh?: number | null;
  headingDeg?: number | null;
  permissionDenied?: boolean;
  signalLost?: boolean;
}

export interface OfflineMatchResult {
  matchStatus: OfflineMatchStatus;
  gpsQualityState: OfflineGpsQualityState;
  abstained: boolean;
  confidence: number;
  confidenceType: 'UNCALIBRATED_HEURISTIC';
  snappedCoordinate: [number, number] | null;
  rawCoordinate: [number, number] | null;
  distanceAlongRouteM: number;
  remainingDistanceM: number;
  progressPct: number;
  lateralDeviationM: number | null;
  matchedSegmentIndex: number | null;
  matchedSegmentCode: string | null;
  roadName: string | null;
  speedKmh: number | null;
  speedSource: 'DEVICE_GPS_SPEED' | 'POSITION_DERIVED_ESTIMATE' | 'UNAVAILABLE';
  speedIsEstimate: boolean;
  headingDeg: number | null;
  stationary: boolean;
  sustainedDeviation: boolean;
  consecutiveOffRouteCount: number;
  rejoinedRoute: boolean;
  gpsSamplingIntervalSec: number | null;
  timestampMs: number;
  reason: string;
}

const MATCH_CFG = {
  reliableAccuracyMaxM: 25,
  maxValidAccuracyM: 55,
  offRouteThresholdM: 75,
  rejoinThresholdM: 48,
  sustainedOffRouteCount: 2,
  staleAgeSec: 20,
  impossibleJumpSpeedKmh: 180,
  impossibleJumpMinDistM: 80,
  wrongDirectionHeadingDiffDeg: 135,
  stationaryThresholdKmh: 2.2,
};

function angleDiffDeg(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function roundTo(val: number, digits = 2): number {
  const f = Math.pow(10, digits);
  return Math.round(val * f) / f;
}

export function matchOfflineGpsToPackage(
  fix: OfflineGpsFixInput,
  pkg: {
    geometry?: { coordinates?: [number, number][] };
    totalDistanceMetres?: number;
    totalDistanceKm?: number;
    safetySegments?: Array<Record<string, any>>;
  },
  previousMatch: OfflineMatchResult | null = null
): OfflineMatchResult {
  const nowMs = fix.nowMs ?? Date.now();
  const tsMs = fix.timestampMs ?? nowMs;
  const coords = pkg?.geometry?.coordinates || [];
  const totalRouteM = Math.max(
    1,
    Number(pkg?.totalDistanceMetres || (pkg?.totalDistanceKm ? pkg.totalDistanceKm * 1000 : 0)) ||
      (coords.length >= 2 ? turf.length(turf.lineString(coords), { units: 'kilometers' }) * 1000 : 1)
  );
  const prevDistM = previousMatch?.distanceAlongRouteM ?? 0;

  const baseAbstain = (
    matchStatus: OfflineMatchStatus,
    gpsQualityState: OfflineGpsQualityState,
    reason: string
  ): OfflineMatchResult => ({
    matchStatus,
    gpsQualityState,
    abstained: true,
    confidence: 0,
    confidenceType: 'UNCALIBRATED_HEURISTIC',
    snappedCoordinate: previousMatch?.snappedCoordinate || null,
    rawCoordinate:
      fix.latitude != null && fix.longitude != null ? [fix.longitude, fix.latitude] : null,
    distanceAlongRouteM: prevDistM,
    remainingDistanceM: Math.max(0, Math.round(totalRouteM - prevDistM)),
    progressPct: roundTo((prevDistM / totalRouteM) * 100, 1),
    lateralDeviationM: null,
    matchedSegmentIndex: previousMatch?.matchedSegmentIndex ?? null,
    matchedSegmentCode: previousMatch?.matchedSegmentCode ?? null,
    roadName: previousMatch?.roadName ?? null,
    speedKmh: null,
    speedSource: 'UNAVAILABLE',
    speedIsEstimate: false,
    headingDeg: fix.headingDeg ?? null,
    stationary: false,
    sustainedDeviation: previousMatch?.sustainedDeviation ?? false,
    consecutiveOffRouteCount: previousMatch?.consecutiveOffRouteCount ?? 0,
    rejoinedRoute: false,
    gpsSamplingIntervalSec: null,
    timestampMs: tsMs,
    reason,
  });

  // 1. GPS unavailable / permission denied / missing coordinates
  if (
    fix.permissionDenied ||
    fix.signalLost ||
    fix.latitude == null ||
    fix.longitude == null ||
    !Number.isFinite(fix.latitude) ||
    !Number.isFinite(fix.longitude) ||
    coords.length < 2
  ) {
    return baseAbstain(
      'GPS_UNAVAILABLE',
      'GPS_UNAVAILABLE',
      fix.permissionDenied
        ? 'Browser geolocation permission denied by user.'
        : 'GPS signal unavailable or route geometry missing.'
    );
  }

  // 2. Stale location check (evaluated BEFORE out-of-order check so genuinely stale fixes never silently echo MATCHED)
  const ageSec = (nowMs - tsMs) / 1000;
  if (ageSec > MATCH_CFG.staleAgeSec) {
    return baseAbstain(
      'STALE_LOCATION',
      'GPS_STALE',
      `GPS reading is ${Math.round(ageSec)}s old (> ${MATCH_CFG.staleAgeSec}s limit); suppressed from live guidance.`
    );
  }

  // 3. Duplicate / out-of-order timestamps
  let dtSec: number | null = null;
  if (previousMatch && previousMatch.timestampMs != null) {
    const dtMs = tsMs - previousMatch.timestampMs;
    if (dtMs <= 0) {
      return {
        ...previousMatch,
        reason: 'Duplicate or out-of-order GPS timestamp ignored; retaining previous valid match.',
      };
    }
    dtSec = roundTo(dtMs / 1000, 2);
  }

  // 4. Accuracy & impossible jump screening
  const accM = fix.accuracyMetres != null && Number.isFinite(fix.accuracyMetres) ? fix.accuracyMetres : null;
  if (accM != null && accM > MATCH_CFG.maxValidAccuracyM) {
    return baseAbstain(
      'LOW_CONFIDENCE',
      'POSITION_UNCERTAIN',
      `GPS accuracy ±${Math.round(accM)}m exceeds ${MATCH_CFG.maxValidAccuracyM}m threshold; abstaining from forced road match.`
    );
  }

  const rawPt = turf.point([fix.longitude, fix.latitude]);
  if (previousMatch?.rawCoordinate && dtSec != null && dtSec > 0) {
    const stepM = turf.distance(turf.point(previousMatch.rawCoordinate), rawPt, { units: 'kilometers' }) * 1000;
    const impliedSpeedKmh = (stepM / dtSec) * 3.6;
    if (stepM >= MATCH_CFG.impossibleJumpMinDistM && impliedSpeedKmh > MATCH_CFG.impossibleJumpSpeedKmh) {
      return baseAbstain(
        'LOW_CONFIDENCE',
        'POSITION_UNCERTAIN',
        `Implausible GPS jump (${Math.round(stepM)}m in ${dtSec}s = ${Math.round(impliedSpeedKmh)} km/h) rejected.`
      );
    }
  }

  // 5. Snap to saved route LineString (efficient local Turf projection — zero network calls)
  const routeLine = turf.lineString(coords);
  const snapped = turf.nearestPointOnLine(routeLine, rawPt, { units: 'kilometers' });
  const lateralM = Math.round((snapped.properties?.dist ?? 0) * 1000);
  const distAlongM = Math.min(Math.round(totalRouteM), Math.max(0, Math.round((snapped.properties?.location ?? 0) * 1000)));
  const snappedCoord = snapped.geometry.coordinates as [number, number];

  // 6. Resolve matched segment
  const segs = pkg.safetySegments || [];
  let matchedIdx = 0;
  for (let i = 0; i < segs.length; i++) {
    const startM = Number(segs[i].cumulativeStartM ?? segs[i].distanceFromStartM ?? 0);
    const endM = Number(segs[i].cumulativeEndM ?? startM + Number(segs[i].lengthMetres || 100));
    if (distAlongM >= startM && distAlongM <= endM) {
      matchedIdx = i;
      break;
    }
    if (distAlongM > endM) matchedIdx = i;
  }
  const activeSeg = segs[matchedIdx] || null;
  const segBearing = activeSeg?.bearingDeg != null ? Number(activeSeg.bearingDeg) : null;

  // 7. Speed extraction — NEVER invent a speed; label position-derived speed explicitly as an estimate!
  let speedKmh: number | null = null;
  let speedSource: 'DEVICE_GPS_SPEED' | 'POSITION_DERIVED_ESTIMATE' | 'UNAVAILABLE' = 'UNAVAILABLE';
  let speedIsEstimate = false;

  if (fix.deviceSpeedKmh != null && Number.isFinite(fix.deviceSpeedKmh) && fix.deviceSpeedKmh >= 0) {
    speedKmh = roundTo(fix.deviceSpeedKmh, 1);
    speedSource = 'DEVICE_GPS_SPEED';
  } else if (fix.deviceSpeedMs != null && Number.isFinite(fix.deviceSpeedMs) && fix.deviceSpeedMs >= 0) {
    speedKmh = roundTo(fix.deviceSpeedMs * 3.6, 1);
    speedSource = 'DEVICE_GPS_SPEED';
  } else if (previousMatch?.rawCoordinate && dtSec != null && dtSec >= 0.5 && dtSec <= 15) {
    const movedM = turf.distance(turf.point(previousMatch.rawCoordinate), rawPt, { units: 'kilometers' }) * 1000;
    const estKmh = (movedM / dtSec) * 3.6;
    if (estKmh <= 160) {
      speedKmh = roundTo(estKmh, 1);
      speedSource = 'POSITION_DERIVED_ESTIMATE';
      speedIsEstimate = true;
    }
  }

  const stationary = speedKmh != null && speedKmh < MATCH_CFG.stationaryThresholdKmh;

  // 8. Opposite-carriageway / wrong-direction heading check
  if (
    !stationary &&
    fix.headingDeg != null &&
    segBearing != null &&
    angleDiffDeg(fix.headingDeg, segBearing) >= MATCH_CFG.wrongDirectionHeadingDiffDeg
  ) {
    const nextOffCount = (previousMatch?.consecutiveOffRouteCount || 0) + 1;
    return {
      matchStatus: 'OFF_ROUTE',
      gpsQualityState: accM != null && accM > MATCH_CFG.reliableAccuracyMaxM ? 'GPS_DEGRADED' : 'GPS_RELIABLE',
      abstained: true,
      confidence: 0.2,
      confidenceType: 'UNCALIBRATED_HEURISTIC',
      snappedCoordinate: snappedCoord,
      rawCoordinate: [fix.longitude, fix.latitude],
      distanceAlongRouteM: distAlongM,
      remainingDistanceM: Math.max(0, Math.round(totalRouteM - distAlongM)),
      progressPct: roundTo((distAlongM / totalRouteM) * 100, 1),
      lateralDeviationM: lateralM,
      matchedSegmentIndex: matchedIdx,
      matchedSegmentCode: activeSeg?.segmentCode || null,
      roadName: activeSeg?.roadName || null,
      speedKmh,
      speedSource,
      speedIsEstimate,
      headingDeg: fix.headingDeg,
      stationary,
      sustainedDeviation: nextOffCount >= MATCH_CFG.sustainedOffRouteCount,
      consecutiveOffRouteCount: nextOffCount,
      rejoinedRoute: false,
      gpsSamplingIntervalSec: dtSec,
      timestampMs: tsMs,
      reason: `Heading (${Math.round(fix.headingDeg)}°) opposes saved route direction (${Math.round(segBearing)}°).`,
    };
  }

  // 9. Lateral route deviation vs clean route rejoining
  const wasSustainedOffRoute = Boolean(previousMatch?.sustainedDeviation);
  const offRouteThreshold = wasSustainedOffRoute ? MATCH_CFG.rejoinThresholdM : MATCH_CFG.offRouteThresholdM;
  if (lateralM > offRouteThreshold) {
    const nextOffCount = (previousMatch?.consecutiveOffRouteCount || 0) + 1;
    const sustained = nextOffCount >= MATCH_CFG.sustainedOffRouteCount || lateralM > 110;
    return {
      matchStatus: 'OFF_ROUTE',
      gpsQualityState: accM != null && accM > MATCH_CFG.reliableAccuracyMaxM ? 'GPS_DEGRADED' : 'GPS_RELIABLE',
      abstained: true,
      confidence: 0.15,
      confidenceType: 'UNCALIBRATED_HEURISTIC',
      snappedCoordinate: snappedCoord,
      rawCoordinate: [fix.longitude, fix.latitude],
      distanceAlongRouteM: distAlongM,
      remainingDistanceM: Math.max(0, Math.round(totalRouteM - distAlongM)),
      progressPct: roundTo((distAlongM / totalRouteM) * 100, 1),
      lateralDeviationM: lateralM,
      matchedSegmentIndex: matchedIdx,
      matchedSegmentCode: activeSeg?.segmentCode || null,
      roadName: activeSeg?.roadName || null,
      speedKmh,
      speedSource,
      speedIsEstimate,
      headingDeg: fix.headingDeg ?? segBearing,
      stationary,
      sustainedDeviation: sustained,
      consecutiveOffRouteCount: nextOffCount,
      rejoinedRoute: false,
      gpsSamplingIntervalSec: dtSec,
      timestampMs: tsMs,
      reason: sustained
        ? `Sustained route deviation (${lateralM}m off saved route). Obsolete guidance stopped; connectivity required for rerouting.`
        : `Temporary lateral drift (${lateralM}m off saved route).`,
    };
  }

  // 10. Confident MATCHED (or GPS_DEGRADED with honest confidence)
  const gpsQuality: OfflineGpsQualityState =
    accM != null && accM > MATCH_CFG.reliableAccuracyMaxM ? 'GPS_DEGRADED' : 'GPS_RELIABLE';
  const confidence = roundTo(
    Math.max(0.45, Math.min(0.98, 1 - lateralM / 120 - (accM != null ? accM / 180 : 0.05))),
    2
  );

  return {
    matchStatus: 'MATCHED',
    gpsQualityState: gpsQuality,
    abstained: false,
    confidence,
    confidenceType: 'UNCALIBRATED_HEURISTIC',
    snappedCoordinate: snappedCoord,
    rawCoordinate: [fix.longitude, fix.latitude],
    distanceAlongRouteM: distAlongM,
    remainingDistanceM: Math.max(0, Math.round(totalRouteM - distAlongM)),
    progressPct: roundTo((distAlongM / totalRouteM) * 100, 1),
    lateralDeviationM: lateralM,
    matchedSegmentIndex: matchedIdx,
    matchedSegmentCode: activeSeg?.segmentCode || null,
    roadName: activeSeg?.roadName || null,
    speedKmh,
    speedSource,
    speedIsEstimate,
    headingDeg: fix.headingDeg ?? segBearing,
    stationary,
    sustainedDeviation: false,
    consecutiveOffRouteCount: 0,
    rejoinedRoute: wasSustainedOffRoute,
    gpsSamplingIntervalSec: dtSec,
    timestampMs: tsMs,
    reason: wasSustainedOffRoute
      ? 'Vehicle rejoined saved offline route geometry.'
      : `Matched locally to ${activeSeg?.segmentCode || 'saved route'} (${lateralM}m lateral offset).`,
  };
}

/**
 * Starts browser Geolocation watchPosition cleanly without any backend HTTP calls.
 */
export function startBrowserOfflineGpsWatch(
  onFix: (fix: OfflineGpsFixInput) => void
): { stop: () => void; supported: boolean } {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onFix({
      latitude: null,
      longitude: null,
      signalLost: true,
      timestampMs: Date.now(),
    });
    return { stop: () => {}, supported: false };
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      onFix({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyMetres: pos.coords.accuracy,
        deviceSpeedMs: pos.coords.speed,
        headingDeg: pos.coords.heading,
        timestampMs: pos.timestamp || Date.now(),
        nowMs: Date.now(),
      });
    },
    (err) => {
      onFix({
        latitude: null,
        longitude: null,
        permissionDenied: err.code === 1,
        signalLost: err.code !== 1,
        timestampMs: Date.now(),
        nowMs: Date.now(),
      });
    },
    {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 12000,
    }
  );

  return {
    supported: true,
    stop: () => navigator.geolocation.clearWatch(watchId),
  };
}
