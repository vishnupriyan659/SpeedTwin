import * as turf from '@turf/turf';
import { clamp, roundTo } from '../../../utils/stats.js';

/**
 * SpeedTwin V11 — Phase 3: Real-Time GPS Map Matching Engine
 *
 * Implements a lightweight, deterministic HMM/Viterbi-inspired continuity matcher
 * over ordered route segments (plus optional nearby parallel road candidates) to handle:
 *  - GPS drift & low-accuracy fixes
 *  - Stationary vehicles (prevents segment flicker)
 *  - Out-of-order timestamps & duplicate updates
 *  - Impossible coordinate jumps
 *  - Missing heading / missing speed / GPS signal loss / permission denial
 *  - Parallel roads, service roads, loops, U-turns, and repeated traversals
 *
 * Explicit Matching Statuses:
 *  - MATCHED
 *  - LOW_CONFIDENCE
 *  - AMBIGUOUS
 *  - OFF_ROUTE
 *  - GPS_UNAVAILABLE
 *  - STALE_LOCATION
 */

export const MATCH_STATUS = {
  MATCHED: 'MATCHED',
  LOW_CONFIDENCE: 'LOW_CONFIDENCE',
  AMBIGUOUS: 'AMBIGUOUS',
  OFF_ROUTE: 'OFF_ROUTE',
  GPS_UNAVAILABLE: 'GPS_UNAVAILABLE',
  STALE_LOCATION: 'STALE_LOCATION'
};

export const DEFAULT_MATCHING_CONFIG = {
  maxValidAccuracyM: 55,
  offRouteLateralThresholdM: 75,
  onRouteRecoveryThresholdM: 60,
  parallelAmbiguityDistGapM: 22,
  parallelAmbiguityScoreMargin: 0.12,
  staleLocationAgeSec: 20,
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
 * using emission likelihood (distance + heading) and transition likelihood (route continuity).
 */
export function matchGpsUpdateToRoute({
  latitude,
  longitude,
  accuracyMetres = null,
  timestampMs = Date.now(),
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
      gpsQualityStatus: permissionDenied ? 'GPS_PERMISSION_DENIED' : 'GPS_SIGNAL_UNAVAILABLE',
      reason: permissionDenied
        ? 'Location permission was denied by the user/device.'
        : 'No valid GPS coordinate fix available.',
      confidence: 0,
      numericGuidanceAllowed: false,
      snappedCoordinate: null,
      distanceAlongRouteM: previousMatch?.distanceAlongRouteM ?? null,
      lateralDeviationM: null,
      matchedSegmentIndex: previousMatch?.matchedSegmentIndex ?? null,
      matchedSegmentCode: previousMatch?.matchedSegmentCode ?? null,
      matchedRoad: previousMatch?.matchedRoad ?? null,
      computedSpeedKmh: null,
      speedSource: 'UNAVAILABLE',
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
      gpsQualityStatus: 'INVALID_COORDINATES',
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
  // (Must execute before staleness checks so out-of-order/duplicate fixes are always rejected cleanly)
  let computedSpeedKmh =
    speedMs != null && Number.isFinite(Number(speedMs)) && Number(speedMs) >= 0
      ? roundTo(Number(speedMs) * 3.6, 1)
      : speedKmh != null && Number.isFinite(Number(speedKmh)) && Number(speedKmh) >= 0
        ? roundTo(Number(speedKmh), 1)
        : null;
  let speedSource = computedSpeedKmh != null ? (isReplayMode ? 'SIMULATED_OR_REPLAY' : 'DEVICE_GPS') : 'UNAVAILABLE';
  let dtSec = null;
  let stepDistM = null;
  let derivedHeadingDeg = headingDeg != null && Number.isFinite(Number(headingDeg)) ? ((Number(headingDeg) % 360) + 360) % 360 : null;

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
        gpsQualityStatus: 'REJECTED_OUT_OF_ORDER_TIMESTAMP',
        reason: `Out-of-order GPS timestamp (${roundTo(dtSec, 2)}s behind previous fix).`,
        deltaSeconds: roundTo(dtSec, 2),
        numericGuidanceAllowed: false
      };
    }
    if (Math.abs(dtSec) <= 0.1 && stepDistM < 2) {
      return {
        accepted: false,
        matchStatus: previousMatch.matchStatus || MATCH_STATUS.MATCHED,
        gpsQualityStatus: 'DUPLICATE_GPS_FIX_IGNORED',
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
          gpsQualityStatus: 'REJECTED_IMPOSSIBLE_GPS_JUMP',
          reason: `Unrealistic coordinate jump (${roundTo(stepDistM, 0)}m in ${roundTo(dtSec, 1)}s -> ${roundTo(impliedKmh, 1)} km/h).`,
          impliedSpeedKmh: roundTo(impliedKmh, 1),
          numericGuidanceAllowed: false
        };
      }
      if (computedSpeedKmh == null && dtSec >= 1 && dtSec <= 30) {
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

  // 3. Stale location check (live GPS mode within 24h wall-clock window; ignores deterministic past-epoch fixtures)
  if (!isReplayMode && nowMs != null && Number.isFinite(Number(nowMs))) {
    const ageSec = (Number(nowMs) - tsMs) / 1000;
    if (ageSec > cfg.staleLocationAgeSec && ageSec <= 86400) {
      return {
        accepted: true,
        matchStatus: MATCH_STATUS.STALE_LOCATION,
        gpsQualityStatus: 'STALE_GPS_FIX',
        reason: `GPS fix is ${roundTo(ageSec, 1)}s old (exceeds ${cfg.staleLocationAgeSec}s freshness threshold).`,
        confidence: 0.15,
        numericGuidanceAllowed: false,
        snappedCoordinate: previousMatch?.snappedCoordinate ?? null,
        distanceAlongRouteM: previousMatch?.distanceAlongRouteM ?? null,
        lateralDeviationM: previousMatch?.lateralDeviationM ?? null,
        matchedSegmentIndex: previousMatch?.matchedSegmentIndex ?? null,
        matchedSegmentCode: previousMatch?.matchedSegmentCode ?? null,
        matchedRoad: previousMatch?.matchedRoad ?? null,
        computedSpeedKmh: null,
        speedSource: 'STALE_UNAVAILABLE',
        isStationary: false,
        wrongDirectionDetected: false,
        diagnostics: { fixAgeSeconds: roundTo(ageSec, 1) }
      };
    }
  }

  const isStationary = computedSpeedKmh != null && computedSpeedKmh < cfg.stationarySpeedThresholdKmh;
  const lowAccuracy = !accValid || accM > cfg.maxValidAccuracyM;

  if (!Array.isArray(routeCoordinates) || routeCoordinates.length < 2) {
    return {
      accepted: true,
      matchStatus: MATCH_STATUS.LOW_CONFIDENCE,
      gpsQualityStatus: 'NO_ROUTE_GEOMETRY',
      reason: 'Active route geometry unavailable for map matching.',
      confidence: 0,
      numericGuidanceAllowed: false
    };
  }

  const pt = turf.point([lng, lat]);
  const routeLine = turf.lineString(routeCoordinates);
  const routeLenM = totalRouteDistanceM ?? Math.round(turf.length(routeLine, { units: 'kilometers' }) * 1000);

  // 4. Stationary vehicle lock: prevents GPS jitter from oscillating between segments while parked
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
      gpsQualityStatus: 'VALID_STATIONARY_LOCKED',
      reason: 'Vehicle stationary; locked to previous matched segment to suppress GPS jitter.',
      confidence: roundTo(previousMatch.confidence ?? 0.85, 2),
      numericGuidanceAllowed: true,
      snappedCoordinate: previousMatch.snappedCoordinate,
      distanceAlongRouteM: previousMatch.distanceAlongRouteM,
      lateralDeviationM: previousMatch.lateralDeviationM ?? 0,
      matchedSegmentIndex: previousMatch.matchedSegmentIndex,
      matchedSegmentCode: lockedSeg?.segmentCode || previousMatch.matchedSegmentCode,
      matchedRoad: lockedSeg?.roadName || lockedSeg?.roadClassification || previousMatch.matchedRoad,
      computedSpeedKmh: 0,
      speedSource,
      headingDeg: derivedHeadingDeg ?? previousMatch.headingDeg ?? null,
      travelDirection: previousMatch.travelDirection || 'FORWARD',
      isStationary: true,
      wrongDirectionDetected: false,
      diagnostics: { stationaryLock: true, stepDistM: roundTo(stepDistM, 1) }
    };
  }

  // 5. HMM/Viterbi-inspired scoring across ordered safetySegments (handles loops, U-turns & repeated traversal!)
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

      // Emission 1: Gaussian lateral distance score
      const distScore = Math.exp(-Math.pow(distM / sigmaDist, 1.7));

      // Emission 2: Heading compatibility (directional along route)
      let headingScore = 0.72;
      let headingDiffDeg = null;
      let wrongDir = false;
      if (derivedHeadingDeg != null && (computedSpeedKmh == null || computedSpeedKmh >= 6)) {
        headingDiffDeg = angleDiffDeg(derivedHeadingDeg, segBearing);
        headingScore = Math.max(0.05, 1 - headingDiffDeg / 120);
        if (headingDiffDeg >= cfg.wrongDirectionHeadingDiffDeg && computedSpeedKmh != null && computedSpeedKmh >= 10) {
          wrongDir = true;
        }
      }

      // Transition probability: continuity with previous matched route chainage (breaks loop/U-turn/repeated-road ties!)
      let transitionScore = 0.65;
      if (prevDistM != null) {
        const deltaAlong = alongM - prevDistM;
        if (deltaAlong >= -25 && deltaAlong <= maxPlausibleStepM) {
          const expectedDelta = dtSec != null && dtSec > 0 && computedSpeedKmh != null ? (computedSpeedKmh / 3.6) * dtSec : 40;
          const progressErr = Math.abs(deltaAlong - expectedDelta);
          transitionScore = clamp(0.98 * Math.exp(-progressErr / Math.max(90, maxPlausibleStepM * 0.6)), 0.25, 1.0);
        } else if (deltaAlong < -25) {
          // Penalise sudden backward jump onto an earlier traversal of the same road
          transitionScore = 0.12;
        } else {
          // Penalise jumping far ahead onto a later loop leg
          transitionScore = 0.18;
        }
      } else {
        // First fix: slight preference for earlier portion of route if overlapping loop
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
        wrongDir,
        distScore: roundTo(distScore, 3),
        headingScore: roundTo(headingScore, 3),
        transitionScore: roundTo(transitionScore, 3),
        combinedScore
      });
    }
  }

  // Fallback to whole-route snap if no individual segment was within search window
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
      wrongDir: false,
      distScore: roundTo(Math.exp(-Math.pow(distM / sigmaDist, 1.7)), 3),
      headingScore: 0.6,
      transitionScore: 0.4,
      combinedScore: roundTo(Math.exp(-Math.pow(distM / sigmaDist, 1.7)) * 0.7, 4)
    };
  }

  // 6. Parallel-road / adjacent-road ambiguity check (against explicit parallel candidates OR distant loop leg)
  let competingParallel = null;
  for (const road of parallelRoadCandidates || []) {
    const rCoords = road.coordinates || road.geometry?.coordinates;
    if (!Array.isArray(rCoords) || rCoords.length < 2) continue;
    const rLine = turf.lineString(rCoords);
    const rSnap = turf.nearestPointOnLine(rLine, pt, { units: 'kilometers' });
    const rDistM = roundTo((rSnap.properties?.dist ?? 999) * 1000, 1);
    if (rDistM > 60) continue;
    const rBearing = segmentBearingAt(rCoords);
    const rHeadScore = derivedHeadingDeg != null ? Math.max(0.1, 1 - Math.min(angleDiffDeg(derivedHeadingDeg, rBearing), angleDiffDeg(derivedHeadingDeg, (rBearing + 180) % 360)) / 110) : 0.72;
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

  // Also check if two non-adjacent route legs (e.g., overlapping U-turn/loop separated >300m) are nearly tied
  const competingLoopLeg = candidateScores.find(
    (c) => Math.abs(c.alongM - best.alongM) > 300 && Math.abs(c.distM - best.distM) <= cfg.parallelAmbiguityDistGapM
  );

  // 7. Resolve explicit 6-state matching classification
  let matchStatus = MATCH_STATUS.MATCHED;
  let gpsQualityStatus = 'VALID';
  let reason = `Matched to ${best.segment?.roadName || best.segment?.segmentCode || 'active route'} (${best.distM}m lateral offset).`;
  let confidence = roundTo(clamp(best.combinedScore, 0.08, 0.98), 2);

  if (lowAccuracy) {
    matchStatus = MATCH_STATUS.LOW_CONFIDENCE;
    gpsQualityStatus = 'LOW_ACCURACY_GPS';
    confidence = roundTo(clamp(confidence * 0.45, 0.05, 0.42), 2);
    reason = `GPS horizontal accuracy (±${Math.round(accM)}m) exceeds ${cfg.maxValidAccuracyM}m threshold; numeric road guidance suppressed.`;
  } else if (best.distM > cfg.offRouteLateralThresholdM) {
    matchStatus = MATCH_STATUS.OFF_ROUTE;
    gpsQualityStatus = 'OFF_ROUTE_DEVIATION';
    confidence = roundTo(clamp(0.25 * Math.exp(-(best.distM - 75) / 100), 0.05, 0.35), 2);
    reason = `Vehicle position is ${best.distM}m off the active route (exceeds ${cfg.offRouteLateralThresholdM}m threshold).`;
  } else if (
    competingParallel &&
    (competingParallel.distM <= best.distM + 8 || Math.abs(best.combinedScore - competingParallel.score) < cfg.parallelAmbiguityScoreMargin)
  ) {
    matchStatus = MATCH_STATUS.AMBIGUOUS;
    gpsQualityStatus = 'PARALLEL_ROAD_AMBIGUOUS';
    confidence = roundTo(clamp(confidence * 0.55, 0.15, 0.49), 2);
    reason = `Parallel road ambiguity between route (${best.distM}m) and adjacent "${competingParallel.roadName}" (${competingParallel.distM}m).`;
  } else if (
    competingLoopLeg &&
    best.combinedScore - competingLoopLeg.combinedScore < cfg.parallelAmbiguityScoreMargin
  ) {
    matchStatus = MATCH_STATUS.AMBIGUOUS;
    gpsQualityStatus = 'ROUTE_OVERLAP_AMBIGUOUS';
    confidence = roundTo(clamp(confidence * 0.58, 0.15, 0.49), 2);
    reason = `Ambiguous overlap between route chainage ${best.alongM}m and ${competingLoopLeg.alongM}m.`;
  } else if (best.distM > 40 || (best.headingDiffDeg != null && best.headingDiffDeg > 85 && !best.wrongDir)) {
    matchStatus = MATCH_STATUS.LOW_CONFIDENCE;
    gpsQualityStatus = 'LOW_MATCH_CONFIDENCE';
    confidence = roundTo(clamp(confidence * 0.65, 0.2, 0.54), 2);
    reason = `Low matching confidence (${best.distM}m lateral offset${best.headingDiffDeg != null ? `, ${best.headingDiffDeg}° heading offset` : ''}).`;
  }

  return {
    accepted: true,
    matchStatus,
    gpsQualityStatus,
    reason,
    confidence,
    numericGuidanceAllowed: matchStatus === MATCH_STATUS.MATCHED,
    snappedCoordinate: best.snappedCoordinate,
    distanceAlongRouteM: best.alongM,
    lateralDeviationM: best.distM,
    matchedSegmentIndex: best.segmentIndex,
    matchedSegmentCode: best.segment?.segmentCode || null,
    matchedRoad: best.segment?.roadName || best.segment?.roadRef || best.segment?.roadClassification || 'Mapped Highway',
    computedSpeedKmh,
    speedSource,
    headingDeg: derivedHeadingDeg,
    headingDiffDeg: best.headingDiffDeg,
    travelDirection: best.wrongDir ? 'OPPOSITE' : 'FORWARD',
    isStationary,
    wrongDirectionDetected: best.wrongDir,
    competingParallelRoad: competingParallel,
    diagnostics: {
      candidatesEvaluated: candidateScores.length,
      distScore: best.distScore,
      headingScore: best.headingScore,
      transitionScore: best.transitionScore,
      combinedScore: best.combinedScore,
      accuracyMetres: accM
    }
  };
}

/**
 * Naive nearest-road-only baseline matcher (for Phase 3 scientific benchmark comparison ONLY).
 * Ignores heading, continuity, GPS accuracy gate, and parallel-road ambiguity.
 */
export function nearestRoadBaselineMatcher({ latitude, longitude, routeCoordinates = [], safetySegments = [], parallelRoadCandidates = [] }) {
  if (latitude == null || longitude == null || routeCoordinates.length < 2) {
    return { matchStatus: MATCH_STATUS.GPS_UNAVAILABLE, matchedSegmentIndex: null, distanceAlongRouteM: null, lateralDeviationM: null };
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

  if (!best) return { matchStatus: MATCH_STATUS.OFF_ROUTE, matchedSegmentIndex: null, distanceAlongRouteM: null, lateralDeviationM: null };
  return {
    matchStatus: best.isParallel ? 'SNAPPED_TO_PARALLEL_ROAD' : best.distM > 75 ? MATCH_STATUS.OFF_ROUTE : MATCH_STATUS.MATCHED,
    matchedSegmentIndex: best.segmentIndex,
    distanceAlongRouteM: best.alongM,
    lateralDeviationM: best.distM,
    snappedToParallelRoad: Boolean(best.isParallel)
  };
}
