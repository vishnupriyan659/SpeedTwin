import * as turf from '@turf/turf';
import { roundTo } from '../../utils/stats.js';

/**
 * Geospatial Road Map-Matching Engine (Section 7)
 *
 * Evaluates candidate roads/segments using:
 *  - Perpendicular snap distance
 *  - Travel heading compatibility (directional for divided carriageways, bidirectional otherwise)
 *  - Continuity with previously matched road/segment
 *  - Horizontal GPS accuracy
 *  - Parallel-road / service-road / junction ambiguity -> ROAD_MATCH_UNCERTAIN
 */

export function matchGpsPointToRoads(
  { latitude, longitude, accuracyMetres = 15, headingDeg = null, prevMatch = null },
  candidateFeatures = []
) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !candidateFeatures.length) {
    return {
      status: 'UNMAPPED',
      confidence: 0,
      selected: null,
      ambiguityReason: !candidateFeatures.length
        ? 'No mapped OSM road geometries cached or retrieved near this position.'
        : 'Invalid coordinates.',
      candidatesEvaluated: 0
    };
  }

  const pt = turf.point([lng, lat]);
  const acc = Math.max(5, Number(accuracyMetres) || 15);
  const maxSnapDistM = Math.min(130, Math.max(50, acc * 1.4));

  const scored = [];

  for (const cand of candidateFeatures) {
    const coords = cand.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;

    const line = turf.lineString(coords);
    const snapped = turf.nearestPointOnLine(line, pt, { units: 'kilometers' });
    const distM = (snapped.properties.dist ?? 999) * 1000;
    if (distM > maxSnapDistM) continue;

    // Local tangent bearing at snapped location
    const locKm = snapped.properties.location ?? 0;
    const totalKm = turf.length(line, { units: 'kilometers' });
    const p1 = turf.along(line, Math.max(0, locKm - 0.015), { units: 'kilometers' });
    const p2 = turf.along(line, Math.min(totalKm, locKm + 0.015), { units: 'kilometers' });
    const wayBearing = turf.bearing(p1, p2);

    let headingScore = 0.72;
    let travelDirection = 'BOTH';
    let headingDiffDeg = null;

    if (headingDeg != null && Number.isFinite(Number(headingDeg))) {
      const fwdDiff = angleDiffDeg(Number(headingDeg), wayBearing);
      const revDiff = angleDiffDeg(Number(headingDeg), (wayBearing + 180) % 360);
      const isOneway = cand.oneway === 'yes' || cand.divided === true;

      if (isOneway) {
        headingDiffDeg = fwdDiff;
        headingScore = Math.max(0, 1 - fwdDiff / 95);
        travelDirection = 'FORWARD';
      } else {
        headingDiffDeg = Math.min(fwdDiff, revDiff);
        headingScore = Math.max(0, 1 - headingDiffDeg / 95);
        travelDirection = fwdDiff <= revDiff ? 'FORWARD' : 'BACKWARD';
      }
    }

    // Distance decay score (0..1)
    const distScore = Math.exp(-Math.pow(distM / Math.max(18, acc * 0.9), 1.6));

    // Continuity bonus with previous matched road or segment
    let continuityBonus = 0;
    if (prevMatch?.roadKey && cand.roadKey === prevMatch.roadKey) {
      continuityBonus += 0.16;
    } else if (prevMatch?.highwayName && cand.highwayName && cand.highwayName === prevMatch.highwayName) {
      continuityBonus += 0.1;
    }

    // Hierarchy preference (slight preference for main highway vs minor service spur only when distances nearly tied)
    const classBonus =
      ['trunk', 'primary'].includes(cand.roadClassification)
        ? 0.05
        : cand.roadClassification === 'secondary'
          ? 0.03
          : 0;

    const totalScore = 0.58 * distScore + 0.28 * headingScore + continuityBonus + classBonus;

    scored.push({
      candidate: cand,
      distM: roundTo(distM, 1),
      snappedCoordinate: snapped.geometry.coordinates,
      chainageAlongCandidateKm: roundTo(locKm, 3),
      wayBearing: roundTo(wayBearing, 1),
      travelDirection,
      headingDiffDeg: headingDiffDeg != null ? roundTo(headingDiffDeg, 1) : null,
      score: roundTo(totalScore, 4)
    });
  }

  if (scored.length === 0) {
    return {
      status: 'UNMAPPED',
      confidence: 0,
      selected: null,
      ambiguityReason: `No mapped road geometry found within ${Math.round(maxSnapDistM)}m of GPS position.`,
      candidatesEvaluated: candidateFeatures.length
    };
  }

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  // Check ambiguity against distinct second-best road (different roadKey / highwayName / parallel carriageway)
  const secondDistinct = scored.find(
    (s) =>
      s.candidate.roadKey !== best.candidate.roadKey &&
      Math.abs(s.distM - best.distM) <= 22 &&
      (!s.candidate.segmentCode || s.candidate.segmentCode !== best.candidate.segmentCode)
  );

  const scoreMargin = secondDistinct ? best.score - secondDistinct.score : 1.0;
  const poorAccPenalty = acc > 65;

  const isAmbiguous =
    poorAccPenalty ||
    best.distM > 45 ||
    (secondDistinct && scoreMargin < 0.11 && secondDistinct.candidate.highwayName !== best.candidate.highwayName);

  const confidence = roundTo(
    Math.max(
      0.15,
      Math.min(0.96, best.score * (poorAccPenalty ? 0.55 : 0.92) * (secondDistinct && scoreMargin < 0.15 ? 0.72 : 1))
    ),
    2
  );

  if (isAmbiguous) {
    const reason = poorAccPenalty
      ? `Poor horizontal GPS accuracy (±${Math.round(acc)}m) prevents reliable road identification.`
      : best.distM > 45
        ? `Nearest mapped road (${best.candidate.highwayName || best.candidate.roadKey}) is ${best.distM}m away.`
        : `Parallel road / junction ambiguity between "${best.candidate.highwayName || best.candidate.roadClassification}" (${best.distM}m) and "${secondDistinct.candidate.highwayName || secondDistinct.candidate.roadClassification}" (${secondDistinct.distM}m).`;

    return {
      status: 'ROAD_MATCH_UNCERTAIN',
      confidence,
      selected: best,
      alternativeCandidate: secondDistinct || null,
      ambiguityReason: reason,
      candidatesEvaluated: scored.length
    };
  }

  return {
    status: 'MATCHED',
    confidence,
    selected: best,
    alternativeCandidate: secondDistinct || null,
    ambiguityReason: null,
    candidatesEvaluated: scored.length
  };
}

function angleDiffDeg(a, b) {
  let d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}
