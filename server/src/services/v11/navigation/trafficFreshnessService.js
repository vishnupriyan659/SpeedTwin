import * as turf from '@turf/turf';
import { roundTo } from '../../../utils/stats.js';

/**
 * SpeedTwin V11 — Phase 3.5: Location-Aware & Time-Aware Traffic Freshness Policy
 *
 * Prevents a traffic speed observed at one point or earlier in a long journey
 * from being displayed as current traffic speed on another road or after expiry.
 *
 * Explicit Data States:
 *  - LIVE           (observed <= 180 s ago, spatially relevant <= 2500 m, compatible road/direction)
 *  - CACHED_FRESH   (observed 181..900 s ago, spatially relevant <= 2500 m)
 *  - CACHED_STALE   (observed > 900 s ago -> SUPPRESSED from real-time decisions)
 *  - UNAVAILABLE    (no probe coverage, spatially displaced > 2500 m, or mismatched road)
 *  - PROVIDER_ERROR (upstream traffic provider returned error / timeout)
 */

export const TRAFFIC_FRESHNESS_STATE = {
  LIVE: 'LIVE',
  CACHED_FRESH: 'CACHED_FRESH',
  CACHED_STALE: 'CACHED_STALE',
  UNAVAILABLE: 'UNAVAILABLE',
  PROVIDER_ERROR: 'PROVIDER_ERROR'
};

export const TRAFFIC_FRESHNESS_POLICY = {
  policyVersion: 'speedtwin-v11-phase35-traffic-freshness-1.0.0',
  liveMaxAgeSec: 180,
  cachedFreshMaxAgeSec: 900,
  maxSpatialRelevanceM: 2500,
  minBackgroundRefreshGapSec: 180,
  maxDirectionDeltaDeg: 70
};

function angleDiffDeg(a, b) {
  let d = Math.abs(Number(a) - Number(b)) % 360;
  return d > 180 ? 360 - d : d;
}

function normalizeRoadToken(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(road|rd|salai|highway|street|st|primary|secondary|trunk)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Normalizes a raw traffic flow probe into a timestamped, location-tagged snapshot entry.
 */
export function buildTaggedTrafficProbe({
  flow,
  probeCoordinate, // [lng, lat]
  segmentCode = null,
  roadName = null,
  roadClass = null,
  directionDeg = null,
  retrievedAtIso = new Date().toISOString()
}) {
  if (!flow) {
    return {
      available: false,
      freshnessState: TRAFFIC_FRESHNESS_STATE.UNAVAILABLE,
      provider: null,
      observedAt: null,
      retrievedAt: retrievedAtIso,
      probeCoordinate: probeCoordinate || null,
      segmentCode,
      roadName,
      roadClass,
      directionDeg,
      currentSpeedKmh: null,
      freeFlowSpeedKmh: null,
      confidence: null,
      reason: 'NO_TRAFFIC_PROBE_AVAILABLE'
    };
  }

  const isError = ['PROVIDER_REQUEST_FAILED', 'TIMEOUT_UNAVAILABLE', 'PROVIDER_ERROR'].includes(flow.status);
  if (!flow.available) {
    return {
      available: false,
      freshnessState: isError ? TRAFFIC_FRESHNESS_STATE.PROVIDER_ERROR : TRAFFIC_FRESHNESS_STATE.UNAVAILABLE,
      provider: flow.provider || null,
      observedAt: flow.lastUpdated || null,
      retrievedAt: retrievedAtIso,
      probeCoordinate: probeCoordinate || null,
      segmentCode,
      roadName,
      roadClass,
      directionDeg,
      currentSpeedKmh: null,
      freeFlowSpeedKmh: null,
      confidence: null,
      reason: flow.status || 'NO_PROVIDER_COVERAGE'
    };
  }

  return {
    available: true,
    freshnessState: flow.cacheHit ? TRAFFIC_FRESHNESS_STATE.CACHED_FRESH : TRAFFIC_FRESHNESS_STATE.LIVE,
    provider: flow.provider || 'TOMTOM_TRAFFIC_FLOW_V4',
    observedAt: flow.lastUpdated || retrievedAtIso,
    retrievedAt: retrievedAtIso,
    probeCoordinate: probeCoordinate || null,
    segmentCode,
    roadName: roadName || null,
    roadClass: roadClass || null,
    directionDeg: directionDeg != null ? Number(directionDeg) : null,
    currentSpeedKmh: flow.currentSpeedKmh != null ? Number(flow.currentSpeedKmh) : null,
    freeFlowSpeedKmh: flow.freeFlowSpeedKmh != null ? Number(flow.freeFlowSpeedKmh) : null,
    congestionLevel: flow.congestionLevel || 'GREY',
    confidence: flow.confidence ?? null,
    expiresAt: new Date(new Date(flow.lastUpdated || retrievedAtIso).getTime() + TRAFFIC_FRESHNESS_POLICY.cachedFreshMaxAgeSec * 1000).toISOString()
  };
}

/**
 * Selects the best spatially & temporally valid traffic snapshot for the vehicle's current position.
 * Suppresses stale (>900s), distant (>2500m), wrong-road, or opposite-direction snapshots!
 */
export function evaluateLocationAwareTraffic({
  trafficSnapshots = [],
  singleFallbackSnapshot = null,
  currentCoordinate = null, // [lng, lat]
  currentRoadName = null,
  currentHeadingDeg = null,
  nowMs = Date.now(),
  policy = TRAFFIC_FRESHNESS_POLICY
}) {
  const cfg = { ...TRAFFIC_FRESHNESS_POLICY, ...(policy || {}) };
  const pool = Array.isArray(trafficSnapshots) && trafficSnapshots.length > 0
    ? trafficSnapshots
    : singleFallbackSnapshot
      ? [singleFallbackSnapshot]
      : [];

  if (pool.length === 0) {
    return {
      available: false,
      freshnessState: TRAFFIC_FRESHNESS_STATE.UNAVAILABLE,
      observedTrafficSpeedKmh: null,
      freeFlowSpeedKmh: null,
      provider: null,
      observedAt: null,
      retrievedAt: null,
      ageSeconds: null,
      distanceFromProbeM: null,
      suppressedReason: 'NO_TRAFFIC_SNAPSHOTS_ON_ROUTE',
      backgroundRefreshEligible: true,
      policyVersion: cfg.policyVersion
    };
  }

  // Pick nearest spatially compatible probe
  let best = null;
  let bestDistM = Infinity;

  for (const snap of pool) {
    if (!snap) continue;
    let distM = 0;
    if (
      Array.isArray(currentCoordinate) &&
      currentCoordinate.length === 2 &&
      Array.isArray(snap.probeCoordinate) &&
      snap.probeCoordinate.length === 2
    ) {
      distM =
        turf.distance(turf.point(currentCoordinate), turf.point(snap.probeCoordinate), { units: 'kilometers' }) *
        1000;
    }
    if (distM < bestDistM) {
      bestDistM = distM;
      best = snap;
    }
  }

  if (!best || !best.available) {
    const isErr = best?.freshnessState === TRAFFIC_FRESHNESS_STATE.PROVIDER_ERROR || best?.status === 'PROVIDER_REQUEST_FAILED';
    return {
      available: false,
      freshnessState: isErr ? TRAFFIC_FRESHNESS_STATE.PROVIDER_ERROR : TRAFFIC_FRESHNESS_STATE.UNAVAILABLE,
      observedTrafficSpeedKmh: null,
      freeFlowSpeedKmh: null,
      provider: best?.provider || null,
      observedAt: best?.observedAt || best?.lastUpdated || null,
      retrievedAt: best?.retrievedAt || null,
      ageSeconds: null,
      distanceFromProbeM: Number.isFinite(bestDistM) ? Math.round(bestDistM) : null,
      suppressedReason: best?.reason || 'NO_LIVE_TRAFFIC_COVERAGE',
      backgroundRefreshEligible: true,
      policyVersion: cfg.policyVersion
    };
  }

  // 1. Spatial distance gate — never display traffic speed from >2.5 km away!
  if (Number.isFinite(bestDistM) && bestDistM > cfg.maxSpatialRelevanceM) {
    return {
      available: false,
      freshnessState: TRAFFIC_FRESHNESS_STATE.UNAVAILABLE,
      observedTrafficSpeedKmh: null,
      freeFlowSpeedKmh: null,
      provider: best.provider || null,
      observedAt: best.observedAt || best.lastUpdated || null,
      retrievedAt: best.retrievedAt || null,
      ageSeconds: null,
      distanceFromProbeM: Math.round(bestDistM),
      suppressedReason: `SPATIALLY_OUT_OF_RANGE (${Math.round(bestDistM)}m > ${cfg.maxSpatialRelevanceM}m max relevance)`,
      backgroundRefreshEligible: true,
      policyVersion: cfg.policyVersion
    };
  }

  // 2. Road-name mismatch gate (when both names are non-generic and clearly distinct roads)
  const curTok = normalizeRoadToken(currentRoadName);
  const probeTok = normalizeRoadToken(best.roadName);
  if (
    curTok.length >= 4 &&
    probeTok.length >= 4 &&
    !curTok.includes(probeTok) &&
    !probeTok.includes(curTok) &&
    bestDistM > 350
  ) {
    return {
      available: false,
      freshnessState: TRAFFIC_FRESHNESS_STATE.UNAVAILABLE,
      observedTrafficSpeedKmh: null,
      freeFlowSpeedKmh: null,
      provider: best.provider || null,
      observedAt: best.observedAt || best.lastUpdated || null,
      retrievedAt: best.retrievedAt || null,
      ageSeconds: null,
      distanceFromProbeM: Math.round(bestDistM),
      suppressedReason: `DIFFERENT_ROAD_SUPPRESSED (probe on "${best.roadName}", vehicle on "${currentRoadName}")`,
      backgroundRefreshEligible: true,
      policyVersion: cfg.policyVersion
    };
  }

  // 3. Direction compatibility check (when probe has directional heading)
  if (
    best.directionDeg != null &&
    currentHeadingDeg != null &&
    Number.isFinite(Number(currentHeadingDeg)) &&
    angleDiffDeg(best.directionDeg, currentHeadingDeg) > cfg.maxDirectionDeltaDeg
  ) {
    return {
      available: false,
      freshnessState: TRAFFIC_FRESHNESS_STATE.UNAVAILABLE,
      observedTrafficSpeedKmh: null,
      freeFlowSpeedKmh: null,
      provider: best.provider || null,
      observedAt: best.observedAt || best.lastUpdated || null,
      retrievedAt: best.retrievedAt || null,
      ageSeconds: null,
      distanceFromProbeM: Math.round(bestDistM),
      suppressedReason: `OPPOSITE_DIRECTION_TRAFFIC_SUPPRESSED (${Math.round(angleDiffDeg(best.directionDeg, currentHeadingDeg))}° delta)`,
      backgroundRefreshEligible: true,
      policyVersion: cfg.policyVersion
    };
  }

  // 4. Temporal freshness check
  const obsIso = best.observedAt || best.lastUpdated || best.retrievedAt;
  const obsMs = obsIso ? new Date(obsIso).getTime() : null;
  const ageSec = obsMs != null && Number.isFinite(obsMs) ? Math.max(0, roundTo((nowMs - obsMs) / 1000, 1)) : null;

  if (ageSec == null || ageSec > cfg.cachedFreshMaxAgeSec) {
    return {
      available: false,
      freshnessState: TRAFFIC_FRESHNESS_STATE.CACHED_STALE,
      observedTrafficSpeedKmh: null, // Strictly suppressed from real-time decisions when stale!
      staleSpeedReferenceKmh: best.currentSpeedKmh ?? null,
      freeFlowSpeedKmh: null,
      provider: best.provider || null,
      observedAt: obsIso || null,
      retrievedAt: best.retrievedAt || null,
      ageSeconds: ageSec,
      distanceFromProbeM: Number.isFinite(bestDistM) ? Math.round(bestDistM) : null,
      suppressedReason: `TRAFFIC_STALE (${ageSec ?? 'unknown'}s > ${cfg.cachedFreshMaxAgeSec}s max age)`,
      backgroundRefreshEligible: true,
      policyVersion: cfg.policyVersion
    };
  }

  const state =
    ageSec <= cfg.liveMaxAgeSec
      ? TRAFFIC_FRESHNESS_STATE.LIVE
      : TRAFFIC_FRESHNESS_STATE.CACHED_FRESH;

  return {
    available: true,
    freshnessState: state,
    observedTrafficSpeedKmh: best.currentSpeedKmh ?? null,
    currentSpeedKmh: best.currentSpeedKmh ?? null,
    freeFlowSpeedKmh: best.freeFlowSpeedKmh ?? null,
    congestionLevel: best.congestionLevel || 'GREY',
    confidence: best.confidence ?? null,
    provider: best.provider || 'TOMTOM_TRAFFIC_FLOW_V4',
    observedAt: obsIso,
    retrievedAt: best.retrievedAt || obsIso,
    ageSeconds: ageSec,
    distanceFromProbeM: Number.isFinite(bestDistM) ? Math.round(bestDistM) : 0,
    suppressedReason: null,
    backgroundRefreshEligible: ageSec >= cfg.minBackgroundRefreshGapSec,
    policyVersion: cfg.policyVersion
  };
}
