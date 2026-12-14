import * as turf from '@turf/turf';
import { env } from '../../config/env.js';
import { roundTo } from '../../utils/stats.js';

/**
 * 100-Metre Highway Segmentation Engine (Section 10)
 * Splits a GeoJSON LineString into ~100m segments while introducing smart split points at:
 * - Major junctions
 * - Known speed-limit or classification transitions across OSM ways
 * - Sharp horizontal alignment bends (>22° vertex deflection)
 * - Settlement density transitions (when building footprints are supplied)
 */
export function segmentCorridorGeometry(
  corridorLineGeometry,
  {
    nominalLengthMetres = env.SEGMENT_LENGTH_METRES || 100,
    waySegments = [],
    junctions = [],
    buildings = [],
    corridorSlug = 'COR'
  } = {}
) {
  if (!corridorLineGeometry || !Array.isArray(corridorLineGeometry.coordinates) || corridorLineGeometry.coordinates.length < 2) {
    throw new Error('Valid LineString geometry with >= 2 coordinates is required for segmentation.');
  }

  // Clean consecutive identical vertices
  const coords = [];
  for (const pt of corridorLineGeometry.coordinates) {
    const prev = coords[coords.length - 1];
    if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
      coords.push([Number(pt[0]), Number(pt[1])]);
    }
  }
  if (coords.length < 2) {
    throw new Error('Degenerate LineString geometry after deduplicating vertices.');
  }

  const line = turf.lineString(coords);
  const totalKm = turf.length(line, { units: 'kilometers' });
  const totalMetres = totalKm * 1000;
  const nominalKm = nominalLengthMetres / 1000;
  const minSliverKm = 0.038; // 38m minimum to prevent degenerate micro-slivers

  // Collect candidate split chainages (in km) with reasons
  const splitCandidates = new Map();
  splitCandidates.set(0, 'corridor_start');
  splitCandidates.set(totalKm, 'corridor_end');

  // 1. Nominal 100m grid points
  for (let d = nominalKm; d < totalKm - minSliverKm; d += nominalKm) {
    splitCandidates.set(roundTo(d, 5), '100m_nominal_grid');
  }

  // 2. Major junctions within 35m of corridor centreline
  for (const j of junctions) {
    if (!j.isMajor || !j.coordinates) continue;
    const snapped = turf.nearestPointOnLine(line, turf.point(j.coordinates), { units: 'kilometers' });
    if ((snapped.properties.dist ?? 1) <= 0.035 && snapped.properties.location > minSliverKm && snapped.properties.location < totalKm - minSliverKm) {
      splitCandidates.set(roundTo(snapped.properties.location, 5), 'major_junction_boundary');
    }
  }

  // 3. Known speed-limit or lane/highway tag changes along stitched OSM ways
  let prevWayProps = null;
  for (const w of waySegments) {
    if (prevWayProps) {
      const speedChanged = prevWayProps.maxspeed !== w.properties?.maxspeed;
      const classChanged = prevWayProps.highway !== w.properties?.highway;
      const divChanged = prevWayProps.divided !== w.properties?.divided;
      if (speedChanged || classChanged || divChanged) {
        const startPt = w.geometry.coordinates[0];
        const snapped = turf.nearestPointOnLine(line, turf.point(startPt), { units: 'kilometers' });
        const loc = snapped.properties.location;
        if (loc > minSliverKm && loc < totalKm - minSliverKm) {
          const reason = speedChanged
            ? 'speed_limit_transition'
            : divChanged
              ? 'cross_section_transition'
              : 'road_class_transition';
          splitCandidates.set(roundTo(loc, 5), reason);
        }
      }
    }
    prevWayProps = w.properties || null;
  }

  // 4. Significant horizontal geometry deflections (>22 deg vertex turn)
  let runningKm = 0;
  for (let i = 1; i < coords.length - 1; i++) {
    runningKm += turf.distance(turf.point(coords[i - 1]), turf.point(coords[i]), { units: 'kilometers' });
    const b1 = turf.bearing(turf.point(coords[i - 1]), turf.point(coords[i]));
    const b2 = turf.bearing(turf.point(coords[i]), turf.point(coords[i + 1]));
    let turn = Math.abs(b2 - b1) % 360;
    if (turn > 180) turn = 360 - turn;
    if (turn >= 22 && runningKm > minSliverKm && runningKm < totalKm - minSliverKm) {
      splitCandidates.set(roundTo(runningKm, 5), 'geometry_curvature_transition');
    }
  }

  // 5. Settlement entry/exit transitions (coarse 100m bin scan of building counts)
  if (buildings.length > 0 && totalKm > 0.3) {
    const binCount = Math.max(2, Math.ceil(totalKm / nominalKm));
    const binCounts = new Array(binCount).fill(0);
    for (const b of buildings) {
      const c = b.geometry?.coordinates || b.coordinates;
      if (!c) continue;
      const snapped = turf.nearestPointOnLine(line, turf.point(c), { units: 'kilometers' });
      if ((snapped.properties.dist ?? 1) <= 0.075) {
        const bIdx = Math.min(binCount - 1, Math.floor(snapped.properties.location / nominalKm));
        binCounts[bIdx] += 1;
      }
    }
    for (let i = 1; i < binCount; i++) {
      const wasBuilt = binCounts[i - 1] >= 4;
      const isBuilt = binCounts[i] >= 4;
      if (wasBuilt !== isBuilt) {
        const loc = roundTo(i * nominalKm, 5);
        if (loc > minSliverKm && loc < totalKm - minSliverKm) {
          splitCandidates.set(loc, 'settlement_transition_boundary');
        }
      }
    }
  }

  // Sort and filter split points so no segment is < minSliverKm or > 1.35 * nominalKm
  // Priority goes to semantic transitions over nominal grid ticks when within minSliverKm
  const entries = Array.from(splitCandidates.entries()).sort((a, b) => a[0] - b[0]);
  const filteredBreaks = [entries[0]];

  for (let i = 1; i < entries.length; i++) {
    const [loc, reason] = entries[i];
    const [prevLoc, prevReason] = filteredBreaks[filteredBreaks.length - 1];
    const gap = loc - prevLoc;

    if (loc === totalKm) {
      if (gap < minSliverKm && filteredBreaks.length > 1) {
        filteredBreaks[filteredBreaks.length - 1] = [loc, reason];
      } else {
        filteredBreaks.push([loc, reason]);
      }
      continue;
    }

    if (gap < minSliverKm) {
      // Replace nominal grid tick with semantic boundary if semantic boundary arrives right after
      if (prevReason === '100m_nominal_grid' && reason !== '100m_nominal_grid') {
        filteredBreaks[filteredBreaks.length - 1] = [loc, reason];
      }
      continue;
    }

    filteredBreaks.push([loc, reason]);
  }

  // Subdivide any oversized interval (> 145m) cleanly
  const finalBreaks = [filteredBreaks[0]];
  for (let i = 1; i < filteredBreaks.length; i++) {
    const [prevLoc] = finalBreaks[finalBreaks.length - 1];
    const [curLoc, curReason] = filteredBreaks[i];
    const span = curLoc - prevLoc;
    if (span > nominalKm * 1.45) {
      const parts = Math.round(span / nominalKm);
      for (let p = 1; p < parts; p++) {
        finalBreaks.push([roundTo(prevLoc + (span * p) / parts, 5), '100m_nominal_grid']);
      }
    }
    finalBreaks.push([curLoc, curReason]);
  }

  const segments = [];
  const prefix = corridorSlug
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 6)
    .toUpperCase();

  for (let i = 0; i < finalBreaks.length - 1; i++) {
    const startKm = finalBreaks[i][0];
    const endKm = finalBreaks[i + 1][0];
    const boundaryReason =
      finalBreaks[i][1] !== 'corridor_start' && finalBreaks[i][1] !== '100m_nominal_grid'
        ? finalBreaks[i][1]
        : finalBreaks[i + 1][1] !== 'corridor_end'
          ? finalBreaks[i + 1][1]
          : '100m_nominal_grid';

    const sliced = turf.lineSliceAlong(line, startKm, endKm, { units: 'kilometers' });
    const segCoords = sliced.geometry.coordinates;
    const segLenM = roundTo(turf.length(sliced, { units: 'kilometers' }) * 1000, 1);
    const midPt = turf.along(sliced, (segLenM / 1000) / 2, { units: 'kilometers' });

    // Match underlying OSM way tags closest to segment midpoint
    const matchedWay = matchSegmentToOsmWay(midPt, waySegments);

    segments.push({
      segmentCode: `${prefix}-S${String(i + 1).padStart(3, '0')}`,
      sequenceIndex: i,
      chainageStartKm: roundTo(startKm, 3),
      chainageEndKm: roundTo(endKm, 3),
      lengthMetres: segLenM || roundTo((endKm - startKm) * 1000, 1),
      geometry: {
        type: 'LineString',
        coordinates: segCoords
      },
      centroid: {
        type: 'Point',
        coordinates: midPt.geometry.coordinates
      },
      startCoordinate: segCoords[0],
      endCoordinate: segCoords[segCoords.length - 1],
      boundaryReason,
      matchedOsmTags: matchedWay ? matchedWay.properties : {}
    });
  }

  return {
    totalLengthKm: roundTo(totalKm, 3),
    totalLengthMetres: roundTo(totalMetres, 1),
    segmentCount: segments.length,
    segments
  };
}

function matchSegmentToOsmWay(midPointFeature, waySegments = []) {
  if (!waySegments || waySegments.length === 0) return null;
  let best = null;
  let bestDist = Infinity;
  for (const w of waySegments) {
    const snapped = turf.nearestPointOnLine(turf.lineString(w.geometry.coordinates), midPointFeature, {
      units: 'kilometers'
    });
    const d = snapped.properties.dist ?? 999;
    if (d < bestDist) {
      bestDist = d;
      best = w;
    }
  }
  return bestDist <= 0.08 ? best : waySegments[0];
}
