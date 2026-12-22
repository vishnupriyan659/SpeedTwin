import * as turf from '@turf/turf';
import { clamp, roundTo } from '../../../utils/stats.js';

/**
 * SpeedTwin V11 — Phase 3.5: Strengthened Real-Time GPS Map Matching & Latency Compensation Engine
 *
 * Strengthened against:
 *  - Parallel service roads & opposite carriageways (explicit directional & oneway checks)
 *  - Flyovers, bridges & grade-separated crossings (continuity + heading preference)
 *  - Roundabouts, hairpin bends & U-turns (curvature-aware heading tolerance)
 *  - Repeated road traversal & loops (HMM forward-chainage transition scoring)
 *  - Variable GPS sampling intervals (0.5 s – 10 s), delayed timestamps, network latency,
 *    jitter, duplicates, out-of-order fixes, missing speed/heading, drift & impossible jumps
 *
 * Explicit 6 Map-Matching Statuses:
 *  MATCHED | LOW_CONFIDENCE | AMBIGUOUS | OFF_ROUTE | GPS_UNAVAILABLE | STALE_LOCATION
 *
 * Explicit 5 GPS Telemetry Quality States (Phase 3.5):
 *  GPS_RELIABLE | GPS_DEGRADED | GPS_STALE | GPS_UNAVAILABLE | POSITION_UNCERTAIN
 */

export const MATCH_STATUS = {
  MATCHED: 'MATCHED',
  LOW_CONFIDENCE: 'LOW_CONFIDENCE',
  AMBIGUOUS: 'AMBIGUOUS',
  OFF_ROUTE: 'OFF_ROUTE',
  GPS_UNAVAILABLE: 'GPS_UNAVAILABLE',
  STALE_LOCATION: 'STALE_LOCATION'
};

export const GPS_QUALITY_STATE = {
  GPS_RELIABLE: 'GPS_RELIABLE',
  GPS_DEGRADED: 'GPS_DEGRADED',
  GPS_STALE: 'GPS_STALE',
  GPS_UNAVAILABLE: 'GPS_UNAVAILABLE',
  POSITION_UNCERTAIN: 'POSITION_UNCERTAIN'
};

export const DEFAULT_MATCHING_CONFIG = {
  configVersion: 'speedtwin-v11-phase35-mapmatch-1.0.0',
  reliableAccuracyMaxM: 25,
  maxValidAccuracyM: 55,
  offRouteLateralThresholdM: 75,
  onRouteRecoveryThresholdM: 60,
  parallelAmbiguityDistGapM: 22,
  parallelAmbiguityScoreMargin: 0.12,
  staleLocationAgeSec: 20,
  maxLatencyCompensationSec: 3.0,
  stationarySpeedThresholdKmh: 2.2,
  impossibleJumpSpeedKmh: 180,
  impossibleJumpMinDistM: 80,
  wrongDirectionHeadingDiffDeg: 135
};

function angleDiffDeg(a, b) {
  let d = Math.abs(Number(a) - Number(b)) % 360;
  return d > 180 ? 360 - d : d;
}

function segmentBearingAt(coords, fallback = 0) {
  if (!Array.isArray(coords) || coords.length < 2) return fallback;
  return (turf.bearing(turf.point(coords[0]), turf.point(coords[coords.length - 1])) + 360) % 360;
}

/**
 * Evaluates a single GPS update against the active navigation route & segments
 * using HMM emission + transition scoring, curvature-aware heading tolerance,
 * and bounded latency compensation (strictly disabled on degraded/uncertain GPS).
 */
export function matchGpsUpdateToRoute({
  latitude,
  longitude,
  accuracyMetres = null,
  timestampMs = Date.now(),
  receivedAtMs = null,
  nowMs = null,
  speedKmh = null,
  speedMs = null,
  headingDeg = null,
  permissionDenied = false,
  signalLost = false,
  isReplayMode = false,
  previousMatch = null,
  routeCoordinates = [],
  totalRouteDistanceM = null,
  safetySegments = [],
  parallelRoadCandidates = [],
  config = DEFAULT_MATCHING_CONFIG
}) {
  const cfg = { ...DEFAULT_MATCHING_CONFIG, ...(config || {}) };

  // 1. Permission denial or GPS signal loss
  if (permissionDenied || signalLost || latitude == null || longitude == null) {
    return {
      accepted: true,
      matchStatus: MATCH_STATUS.GPS_UNAVAILABLE,
      gpsQualityState: GPS_QUALITY_STATE.GPS_UNAVAILABLE,
      gpsQualityStatus: permissionDenied ? 'GPS_PERMISSION_DENIED' : 'GPS_SIGNAL_UNAVAILABLE',
      abstained: true,
      reason: permissionDenied
        ? 'Location permission was denied by the user/device.'
        : 'No valid GPS coordinate fix available.',
      confidence: 0,
      confidenceType: 'UNCALIBRATED_HEURISTIC',
      numericGuidanceAllowed: false,
      snappedCoordinate: null,
      distanceAlongRouteM: previousMatch?.distanceAlongRouteM ?? null,
      lateralDeviationM: null,
      matchedSegmentIndex: previousMatch?.matchedSegmentIndex ?? null,
      matchedSegmentCode: previousMatch?.matchedSegmentCode ?? null,
      matchedRoad: previousMatch?.matchedRoad ?? null,
      computedSpeedKmh: null,
      speedSource: 'UNAVAILABLE',
      gpsSamplingIntervalSec: previousMatch?.gpsSamplingIntervalSec ?? null,
      latencyCompensatedM: 0,
      isStationary: false,
      wrongDirectionDetected: false,
      diagnostics: { permissionDenied: Boolean(permissionDenied), signalLost: Boolean(signalLost) }
    };
  }

  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return {
      accepted: false,
      matchStatus: MATCH_STATUS.GPS_UNAVAILABLE,
      gpsQualityState: GPS_QUALITY_STATE.GPS_UNAVAILABLE,
      gpsQualityStatus: 'INVALID_COORDINATES',
      abstained: true,
      reason: 'Latitude/longitude out of valid WGS84 range.',
      confidence: 0,
      numericGuidanceAllowed: false
    };
  }

  const tsMs = Number.isFinite(Number(timestampMs)) ? Number(timestampMs) : Date.now();
  const rawAcc = accuracyMetres != null ? Number(accuracyMetres) : null;
  const accValid = rawAcc != null && Number.isFinite(rawAcc) && rawAcc >= 0;
  const accM = accValid ? rawAcc : 65;

  // 2. Temporal ordering, duplicate detection, speed derivation & impossible-jump filter
  let computedSpeedKmh =
    speedMs != null && Number.isFinite(Number(speedMs)) && Number(speedMs) >= 0
      ? roundTo(Number(speedMs) * 3.6, 1)
      : speedKmh != null && Number.isFinite(Number(speedKmh)) && Number(speedKmh) >= 0
        ? roundTo(Number(speedKmh), 1)
        : null;
  let speedSource = computedSpeedKmh != null ? (isReplayMode ? 'SIMULATED_OR_REPLAY' : 'DEVICE_GPS') : 'UNAVAILABLE';
  let dtSec = null;
  let stepDistM = null;
  let derivedHeadingDeg =
    headingDeg != null && Number.isFinite(Number(headingDeg))
      ? ((Number(headingDeg) % 360) + 360) % 360
      : null;

  if (previousMatch?.latitude != null && previousMatch?.timestampMs != null) {
    dtSec = (tsMs - Number(previousMatch.timestampMs)) / 1000;
    stepDistM =
      turf.distance(
        turf.point([Number(previousMatch.longitude), Number(previousMatch.latitude)]),
        turf.point([lng, lat]),
        { units: 'kilometers' }
      ) * 1000;

    if (dtSec < -0.5) {
      return {
        accepted: false,
        matchStatus: previousMatch.matchStatus || MATCH_STATUS.LOW_CONFIDENCE,
        gpsQualityState: GPS_QUALITY_STATE.POSITION_UNCERTAIN,
        gpsQualityStatus: 'REJECTED_OUT_OF_ORDER_TIMESTAMP',
        abstained: true,
        reason: `Out-of-order GPS timestamp (${roundTo(dtSec, 2)}s behind previous fix).`,
        deltaSeconds: roundTo(dtSec, 2),
        numericGuidanceAllowed: false
      };
    }
    if (Math.abs(dtSec) <= 0.1 && stepDistM < 2) {
      return {
        accepted: false,
        matchStatus: previousMatch.matchStatus || MATCH_STATUS.MATCHED,
        gpsQualityState: previousMatch.gpsQualityState || GPS_QUALITY_STATE.GPS_RELIABLE,
        gpsQualityStatus: 'DUPLICATE_GPS_FIX_IGNORED',
        abstained: false,
        reason: 'Duplicate GPS coordinate and timestamp ignored.',
        numericGuidanceAllowed: previousMatch.matchStatus === MATCH_STATUS.MATCHED
      };
    }
    if (dtSec > 0.2) {
      const impliedKmh = (stepDistM / dtSec) * 3.6;
      if (impliedKmh > cfg.impossibleJumpSpeedKmh && stepDistM > cfg.impossibleJumpMinDistM) {
        return {
          accepted: false,
          matchStatus: previousMatch.matchStatus || MATCH_STATUS.LOW_CONFIDENCE,
          gpsQualityState: GPS_QUALITY_STATE.POSITION_UNCERTAIN,
          gpsQualityStatus: 'REJECTED_IMPOSSIBLE_GPS_JUMP',
          abstained: true,
          reason: `Unrealistic coordinate jump (${roundTo(stepDistM, 0)}m in ${roundTo(dtSec, 1)}s -> ${roundTo(impliedKmh, 1)} km/h).`,
          impliedSpeedKmh: roundTo(impliedKmh, 1),
          numericGuidanceAllowed: false
        };
      }
      if (computedSpeedKmh == null && dtSec >= 0.5 && dtSec <= 30) {
        computedSpeedKmh = impliedKmh < cfg.stationarySpeedThresholdKmh ? 0 : roundTo(impliedKmh, 1);
        speedSource = isReplayMode ? 'SIMULATED_OR_REPLAY' : 'GPS_DISTANCE_ESTIMATE';
      }
      if (derivedHeadingDeg == null && stepDistM >= 8) {
        derivedHeadingDeg = roundTo(
          (turf.bearing(
            turf.point([Number(previousMatch.longitude), Number(previousMatch.latitude)]),
            turf.point([lng, lat])
          ) + 360) % 360,
          1
        );
      }
    }
  }

  // Smooth observed GPS sampling interval (0.5 s .. 10 s) for adaptive lookahead compensation
  const observedIntervalSec =
    dtSec != null && dtSec >= 0.4 && dtSec <= 15
      ? roundTo(clamp(dtSec, 0.5, 10.0), 2)
      : previousMatch?.gpsSamplingIntervalSec ?? 1.5;

  // 3. Stale location check (live clock or explicit receivedAtMs > 20 s delay)
  const evalClockMs = receivedAtMs != null ? Number(receivedAtMs) : nowMs != null ? Number(nowMs) : null;
  let fixAgeSec = 0;
  if (evalClockMs != null && Number.isFinite(evalClockMs)) {
    const rawAgeSec = (evalClockMs - tsMs) / 1000;
    const withinLiveWindow = receivedAtMs != null || (!isReplayMode && rawAgeSec <= 86400);
    if (withinLiveWindow && rawAgeSec > cfg.staleLocationAgeSec) {
      return {
        accepted: true,
        matchStatus: MATCH_STATUS.STALE_LOCATION,
        gpsQualityState: GPS_QUALITY_STATE.GPS_STALE,
        gpsQualityStatus: 'STALE_GPS_FIX',
        abstained: true,
        reason: `GPS fix is ${roundTo(rawAgeSec, 1)}s old (exceeds ${cfg.staleLocationAgeSec}s freshness threshold).`,
        confidence: 0.15,
        confidenceType: 'UNCALIBRATED_HEURISTIC',
        numericGuidanceAllowed: false,
        snappedCoordinate: previousMatch?.snappedCoordinate ?? null,
        distanceAlongRouteM: previousMatch?.distanceAlongRouteM ?? null,
        lateralDeviationM: previousMatch?.lateralDeviationM ?? null,
        matchedSegmentIndex: previousMatch?.matchedSegmentIndex ?? null,
        matchedSegmentCode: previousMatch?.matchedSegmentCode ?? null,
        matchedRoad: previousMatch?.matchedRoad ?? null,
        computedSpeedKmh: null,
        speedSource: 'STALE_UNAVAILABLE',
        gpsSamplingIntervalSec: observedIntervalSec,
        latencyCompensatedM: 0,
        isStationary: false,
        wrongDirectionDetected: false,
        diagnostics: { fixAgeSeconds: roundTo(rawAgeSec, 1) }
      };
    }
    if (withinLiveWindow && rawAgeSec > 0) {
      fixAgeSec = rawAgeSec;
    }
  }

  const isStationary = computedSpeedKmh != null && computedSpeedKmh < cfg.stationarySpeedThresholdKmh;
  const lowAccuracy = !accValid || accM > cfg.maxValidAccuracyM;
  const baseGpsQualityState = !accValid || accM > cfg.maxValidAccuracyM
    ? GPS_QUALITY_STATE.POSITION_UNCERTAIN
    : accM > cfg.reliableAccuracyMaxM
      ? GPS_QUALITY_STATE.GPS_DEGRADED
      : GPS_QUALITY_STATE.GPS_RELIABLE;

  if (!Array.isArray(routeCoordinates) || routeCoordinates.length < 2) {
    return {
      accepted: true,
      matchStatus: MATCH_STATUS.LOW_CONFIDENCE,
      gpsQualityState: GPS_QUALITY_STATE.POSITION_UNCERTAIN,
      gpsQualityStatus: 'NO_ROUTE_GEOMETRY',
      abstained: true,
      reason: 'Active route geometry unavailable for map matching.',
      confidence: 0,
      numericGuidanceAllowed: false
    };
  }

  const pt = turf.point([lng, lat]);
  const routeLine = turf.lineString(routeCoordinates);
  const routeLenM = totalRouteDistanceM ?? Math.round(turf.length(routeLine, { units: 'kilometers' }) * 1000);

  // 4. Stationary vehicle lock
  if (
    isStationary &&
    previousMatch?.matchedSegmentIndex != null &&
    stepDistM != null &&
    stepDistM < Math.max(12, accM * 0.6) &&
    !lowAccuracy
  ) {
    const lockedSeg = safetySegments[previousMatch.matchedSegmentIndex] || null;
    return {
      accepted: true,
      matchStatus: MATCH_STATUS.MATCHED,
      gpsQualityState: baseGpsQualityState,
      gpsQualityStatus: 'VALID_STATIONARY_LOCKED',
      abstained: false,
      reason: 'Vehicle stationary; locked to previous matched segment to suppress GPS jitter.',
      confidence: roundTo(previousMatch.confidence ?? 0.85, 2),
      confidenceType: 'UNCALIBRATED_HEURISTIC',
      numericGuidanceAllowed: true,
      snappedCoordinate: previousMatch.snappedCoordinate,
      distanceAlongRouteM: previousMatch.distanceAlongRouteM,
      lateralDeviationM: previousMatch.lateralDeviationM ?? 0,
      matchedSegmentIndex: previousMatch.matchedSegmentIndex,
      matchedSegmentCode: lockedSeg?.segmentCode || previousMatch.matchedSegmentCode,
      matchedRoad: lockedSeg?.roadName || lockedSeg?.roadClassification || previousMatch.matchedRoad,
      computedSpeedKmh: 0,
      speedSource,
      gpsSamplingIntervalSec: observedIntervalSec,
      latencyCompensatedM: 0,
      headingDeg: derivedHeadingDeg ?? previousMatch.headingDeg ?? null,
      travelDirection: previousMatch.travelDirection || 'FORWARD',
      isStationary: true,
      wrongDirectionDetected: false,
      diagnostics: { stationaryLock: true, stepDistM: roundTo(stepDistM, 1) }
    };
  }

  // 5. Strengthened HMM/Continuity scoring across ordered safetySegments
  const prevDistM = previousMatch?.distanceAlongRouteM ?? null;
  const maxPlausibleStepM =
    dtSec != null && dtSec > 0
      ? Math.max(120, ((computedSpeedKmh ?? 70) / 3.6) * dtSec * 1.65 + 75)
      : routeLenM;

  const candidateScores = [];
  const sigmaDist = Math.max(16, accM * 0.9);

  if (Array.isArray(safetySegments) && safetySegments.length > 0) {
    for (let idx = 0; idx < safetySegments.length; idx++) {
      const seg = safetySegments[idx];
      const segCoords = seg.geometry?.coordinates;
      if (!Array.isArray(segCoords) || segCoords.length < 2) continue;

      const segLine = turf.lineString(segCoords);
      const snap = turf.nearestPointOnLine(segLine, pt, { units: 'kilometers' });
      const distM = (snap.properties?.dist ?? 999) * 1000;
      if (distM > Math.max(180, accM * 2.4)) continue;

      const segOffsetM = (snap.properties?.location ?? 0) * 1000;
      const segStartM = seg.distanceFromStartM ?? seg.cumulativeStartM ?? 0;
      const alongM = Math.round(clamp(segStartM + segOffsetM, 0, routeLenM));
      const segBearing = seg.bearingDeg != null ? Number(seg.bearingDeg) : segmentBearingAt(segCoords);

      // Curvature / roundabout tolerance: do not falsely penalise heading inside hairpins or roundabouts
      const curvDeg = seg.modules?.roadAudit?.curvatureDegPer100m ?? 0;
      const isCurvedOrRoundabout =
        curvDeg >= 25 ||
        seg.primaryContext === 'sharp_curve' ||
        (seg.contexts || []).includes('sharp_curve') ||
        seg.attributes?.junction === 'roundabout';
      const headingToleranceDeg = isCurvedOrRoundabout ? 150 : 120;

      const distScore = Math.exp(-Math.pow(distM / sigmaDist, 1.7));

      let headingScore = 0.72;
      let headingDiffDeg = null;
      let wrongDir = false;
      if (derivedHeadingDeg != null && (computedSpeedKmh == null || computedSpeedKmh >= 6)) {
        headingDiffDeg = angleDiffDeg(derivedHeadingDeg, segBearing);
        headingScore = Math.max(0.05, 1 - headingDiffDeg / headingToleranceDeg);
        if (!isCurvedOrRoundabout && headingDiffDeg >= cfg.wrongDirectionHeadingDiffDeg && computedSpeedKmh != null && computedSpeedKmh >= 10) {
          wrongDir = true;
        }
      }

      let transitionScore = 0.65;
      if (prevDistM != null) {
        const deltaAlong = alongM - prevDistM;
        if (deltaAlong >= -25 && deltaAlong <= maxPlausibleStepM) {
          const expectedDelta = dtSec != null && dtSec > 0 && computedSpeedKmh != null ? (computedSpeedKmh / 3.6) * dtSec : 40;
          const progressErr = Math.abs(deltaAlong - expectedDelta);
          transitionScore = clamp(0.98 * Math.exp(-progressErr / Math.max(90, maxPlausibleStepM * 0.6)), 0.25, 1.0);
        } else if (deltaAlong < -25) {
          transitionScore = 0.12;
        } else {
          transitionScore = 0.18;
        }
      } else {
        transitionScore = clamp(0.85 - (alongM / Math.max(1000, routeLenM)) * 0.15, 0.55, 0.85);
      }

      const combinedScore = roundTo(0.48 * distScore + 0.22 * headingScore + 0.30 * transitionScore, 4);
      candidateScores.push({
        segmentIndex: idx,
        segment: seg,
        distM: roundTo(distM, 1),
        alongM,
        snappedCoordinate: snap.geometry.coordinates,
        headingDiffDeg: headingDiffDeg != null ? roundTo(headingDiffDeg, 1) : null,
        isCurvedOrRoundabout,
        wrongDir,
        distScore: roundTo(distScore, 3),
        headingScore: roundTo(headingScore, 3),
        transitionScore: roundTo(transitionScore, 3),
        combinedScore
      });
    }
  }

  let best = null;
  if (candidateScores.length > 0) {
    candidateScores.sort((a, b) => b.combinedScore - a.combinedScore || a.distM - b.distM);
    best = candidateScores[0];
  } else {
    const wholeSnap = turf.nearestPointOnLine(routeLine, pt, { units: 'kilometers' });
    const distM = roundTo((wholeSnap.properties?.dist ?? 999) * 1000, 1);
    const alongM = Math.round(clamp((wholeSnap.properties?.location ?? 0) * 1000, 0, routeLenM));
    let segIdx = safetySegments.findIndex(
      (s) => alongM >= (s.distanceFromStartM ?? 0) && alongM <= (s.distanceFromStartM ?? 0) + (s.lengthMetres ?? 100)
    );
    if (segIdx === -1) segIdx = alongM >= routeLenM ? Math.max(0, safetySegments.length - 1) : 0;
    best = {
      segmentIndex: segIdx,
      segment: safetySegments[segIdx] || null,
      distM,
      alongM,
      snappedCoordinate: wholeSnap.geometry.coordinates,
      headingDiffDeg: null,
      isCurvedOrRoundabout: false,
      wrongDir: false,
      distScore: roundTo(Math.exp(-Math.pow(distM / sigmaDist, 1.7)), 3),
      headingScore: 0.6,
      transitionScore: 0.4,
      combinedScore: roundTo(Math.exp(-Math.pow(distM / sigmaDist, 1.7)) * 0.7, 4)
    };
  }

  // 6. Parallel-road / opposite-carriageway / flyover-crossing ambiguity guard
  let competingParallel = null;
  for (const road of parallelRoadCandidates || []) {
    const rCoords = road.coordinates || road.geometry?.coordinates;
    if (!Array.isArray(rCoords) || rCoords.length < 2) continue;
    const rLine = turf.lineString(rCoords);
    const rSnap = turf.nearestPointOnLine(rLine, pt, { units: 'kilometers' });
    const rDistM = roundTo((rSnap.properties?.dist ?? 999) * 1000, 1);
    if (rDistM > 60) continue;

    const rBearing = segmentBearingAt(rCoords);
    // Reject perpendicular underpass / cross-road under a flyover or bridge when heading clearly aligns with route!
    const routeAlignGood = best.headingDiffDeg != null && best.headingDiffDeg <= 22;
    const axialDiffToRoad = derivedHeadingDeg != null
      ? Math.min(angleDiffDeg(derivedHeadingDeg, rBearing), angleDiffDeg(derivedHeadingDeg, (rBearing + 180) % 360))
      : 45;
    if (routeAlignGood && axialDiffToRoad >= 55 && road.isCrossRoadOrUnderpass !== false) {
      continue;
    }

    // Check oneway opposite carriageway
    const isOnewayOpposite =
      road.oneway === 'yes' &&
      derivedHeadingDeg != null &&
      angleDiffDeg(derivedHeadingDeg, rBearing) > 125;
    if (isOnewayOpposite) continue;

    const rHeadScore = derivedHeadingDeg != null ? Math.max(0.1, 1 - axialDiffToRoad / 110) : 0.72;
    const rDistScore = Math.exp(-Math.pow(rDistM / sigmaDist, 1.7));
    const rScore = roundTo(0.62 * rDistScore + 0.38 * rHeadScore, 4);
    const isDifferentRoad =
      road.roadKey !== best.segment?.roadRef &&
      road.name !== best.segment?.roadName &&
      Math.abs(rDistM - best.distM) <= cfg.parallelAmbiguityDistGapM;
    if (isDifferentRoad && (!competingParallel || rScore > competingParallel.score)) {
      competingParallel = {
        roadName: road.name || road.ref || road.highway || 'Adjacent parallel road',
        highway: road.highway || 'unknown',
        distM: rDistM,
        score: rScore
      };
    }
  }

  const competingLoopLeg = candidateScores.find(
    (c) => Math.abs(c.alongM - best.alongM) > 300 && Math.abs(c.distM - best.distM) <= cfg.parallelAmbiguityDistGapM
  );

  // 7. Resolve explicit 6-state matching classification & 5-state GPS quality
  let matchStatus = MATCH_STATUS.MATCHED;
  let gpsQualityState = baseGpsQualityState;
  let gpsQualityStatus = 'VALID';
  let abstained = false;
  let reason = `Matched to ${best.segment?.roadName || best.segment?.segmentCode || 'active route'} (${best.distM}m lateral offset).`;
  let confidence = roundTo(clamp(best.combinedScore, 0.08, 0.98), 2);

  if (lowAccuracy) {
    matchStatus = MATCH_STATUS.LOW_CONFIDENCE;
    gpsQualityState = GPS_QUALITY_STATE.POSITION_UNCERTAIN;
    gpsQualityStatus = 'LOW_ACCURACY_GPS';
    abstained = true;
    confidence = roundTo(clamp(confidence * 0.45, 0.05, 0.42), 2);
    reason = `GPS horizontal accuracy (±${Math.round(accM)}m) exceeds ${cfg.maxValidAccuracyM}m threshold; numeric road guidance suppressed.`;
  } else if (best.distM > cfg.offRouteLateralThresholdM) {
    matchStatus = MATCH_STATUS.OFF_ROUTE;
    gpsQualityStatus = 'OFF_ROUTE_DEVIATION';
    abstained = false;
    confidence = roundTo(clamp(0.25 * Math.exp(-(best.distM - 75) / 100), 0.05, 0.35), 2);
    reason = `Vehicle position is ${best.distM}m off the active route (exceeds ${cfg.offRouteLateralThresholdM}m threshold).`;
  } else if (
    competingParallel &&
    (competingParallel.distM <= best.distM + 8 || Math.abs(best.combinedScore - competingParallel.score) < cfg.parallelAmbiguityScoreMargin)
  ) {
    matchStatus = MATCH_STATUS.AMBIGUOUS;
    gpsQualityState = GPS_QUALITY_STATE.POSITION_UNCERTAIN;
    gpsQualityStatus = 'PARALLEL_ROAD_AMBIGUOUS';
    abstained = true;
    confidence = roundTo(clamp(confidence * 0.55, 0.15, 0.49), 2);
    reason = `Parallel road ambiguity between route (${best.distM}m) and adjacent "${competingParallel.roadName}" (${competingParallel.distM}m).`;
  } else if (
    competingLoopLeg &&
    best.combinedScore - competingLoopLeg.combinedScore < cfg.parallelAmbiguityScoreMargin
  ) {
    matchStatus = MATCH_STATUS.AMBIGUOUS;
    gpsQualityState = GPS_QUALITY_STATE.POSITION_UNCERTAIN;
    gpsQualityStatus = 'ROUTE_OVERLAP_AMBIGUOUS';
    abstained = true;
    confidence = roundTo(clamp(confidence * 0.58, 0.15, 0.49), 2);
    reason = `Ambiguous overlap between route chainage ${best.alongM}m and ${competingLoopLeg.alongM}m.`;
  } else if (best.distM > 40 || (!best.isCurvedOrRoundabout && best.headingDiffDeg != null && best.headingDiffDeg > 85 && !best.wrongDir)) {
    matchStatus = MATCH_STATUS.LOW_CONFIDENCE;
    gpsQualityState = GPS_QUALITY_STATE.POSITION_UNCERTAIN;
    gpsQualityStatus = 'LOW_MATCH_CONFIDENCE';
    abstained = true;
    confidence = roundTo(clamp(confidence * 0.65, 0.2, 0.54), 2);
    reason = `Low matching confidence (${best.distM}m lateral offset${best.headingDiffDeg != null ? `, ${best.headingDiffDeg}° heading offset` : ''}).`;
  }

  // 8. Bounded Latency Compensation (strictly bounded <= 3.0s AND ONLY when MATCHED + GPS_RELIABLE + steady forward motion!)
  let latencyCompensatedM = 0;
  let compensatedAlongM = best.alongM;
  if (
    matchStatus === MATCH_STATUS.MATCHED &&
    gpsQualityState === GPS_QUALITY_STATE.GPS_RELIABLE &&
    !best.wrongDir &&
    !isStationary &&
    computedSpeedKmh != null &&
    computedSpeedKmh >= 10 &&
    fixAgeSec > 0.25 &&
    fixAgeSec <= cfg.maxLatencyCompensationSec &&
    (best.headingDiffDeg == null || best.headingDiffDeg <= 25)
  ) {
    latencyCompensatedM = Math.round((computedSpeedKmh / 3.6) * fixAgeSec);
    compensatedAlongM = Math.min(routeLenM, best.alongM + latencyCompensatedM);
  }

  return {
    accepted: true,
    matchStatus,
    gpsQualityState,
    gpsQualityStatus,
    abstained,
    reason,
    confidence,
    confidenceType: 'UNCALIBRATED_HEURISTIC',
    numericGuidanceAllowed: matchStatus === MATCH_STATUS.MATCHED,
    snappedCoordinate: best.snappedCoordinate,
    distanceAlongRouteM: compensatedAlongM,
    rawDistanceAlongRouteM: best.alongM,
    latencyCompensatedM,
    lateralDeviationM: best.distM,
    matchedSegmentIndex: best.segmentIndex,
    matchedSegmentCode: best.segment?.segmentCode || null,
    matchedRoad: best.segment?.roadName || best.segment?.roadRef || best.segment?.roadClassification || 'Mapped Highway',
    computedSpeedKmh,
    speedSource,
    gpsSamplingIntervalSec: observedIntervalSec,
    fixAgeSeconds: roundTo(fixAgeSec, 2),
    headingDeg: derivedHeadingDeg,
    headingDiffDeg: best.headingDiffDeg,
    travelDirection: best.wrongDir ? 'OPPOSITE' : 'FORWARD',
    isStationary,
    wrongDirectionDetected: best.wrongDir,
    competingParallelRoad: competingParallel,
    diagnostics: {
      matcherVersion: cfg.configVersion,
      candidatesEvaluated: candidateScores.length,
      distScore: best.distScore,
      headingScore: best.headingScore,
      transitionScore: best.transitionScore,
      combinedScore: best.combinedScore,
      accuracyMetres: accM,
      snappedCoordinate: best.snappedCoordinate
    }
  };
}

/**
 * Naive nearest-road-only baseline matcher (for Phase 3 / 3.5 scientific benchmark comparison ONLY).
 */
export function nearestRoadBaselineMatcher({ latitude, longitude, routeCoordinates = [], safetySegments = [], parallelRoadCandidates = [] }) {
  if (latitude == null || longitude == null || routeCoordinates.length < 2) {
    return { matchStatus: MATCH_STATUS.GPS_UNAVAILABLE, matchedSegmentIndex: null, distanceAlongRouteM: null, lateralDeviationM: null, abstained: true };
  }
  const pt = turf.point([Number(longitude), Number(latitude)]);
  let best = null;

  for (let i = 0; i < safetySegments.length; i++) {
    const seg = safetySegments[i];
    if (!seg.geometry?.coordinates || seg.geometry.coordinates.length < 2) continue;
    const snap = turf.nearestPointOnLine(turf.lineString(seg.geometry.coordinates), pt, { units: 'kilometers' });
    const distM = (snap.properties?.dist ?? 999) * 1000;
    const alongM = Math.round((seg.distanceFromStartM ?? 0) + (snap.properties?.location ?? 0) * 1000);
    if (!best || distM < best.distM) {
      best = { isParallel: false, segmentIndex: i, distM: roundTo(distM, 1), alongM };
    }
  }

  for (const road of parallelRoadCandidates || []) {
    const rCoords = road.coordinates || road.geometry?.coordinates;
    if (!Array.isArray(rCoords) || rCoords.length < 2) continue;
    const snap = turf.nearestPointOnLine(turf.lineString(rCoords), pt, { units: 'kilometers' });
    const distM = (snap.properties?.dist ?? 999) * 1000;
    if (best && distM < best.distM) {
      best = { isParallel: true, roadName: road.name || road.highway, segmentIndex: null, distM: roundTo(distM, 1), alongM: null };
    }
  }

  if (!best) return { matchStatus: MATCH_STATUS.OFF_ROUTE, matchedSegmentIndex: null, distanceAlongRouteM: null, lateralDeviationM: null, abstained: false };
  return {
    matchStatus: best.isParallel ? 'SNAPPED_TO_PARALLEL_ROAD' : best.distM > 75 ? MATCH_STATUS.OFF_ROUTE : MATCH_STATUS.MATCHED,
    matchedSegmentIndex: best.segmentIndex,
    distanceAlongRouteM: best.alongM,
    lateralDeviationM: best.distM,
    abstained: false,
    snappedToParallelRoad: Boolean(best.isParallel)
  };
}
