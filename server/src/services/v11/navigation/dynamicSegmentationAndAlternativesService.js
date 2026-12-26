import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as turf from '@turf/turf';
import { env } from '../../../config/env.js';
import { clamp, roundTo } from '../../../utils/stats.js';

/**
 * SpeedTwin V11 — Phase 3:
 *  1. Phase 2 Cached OSM Enrichment Loader (ODbL 1.0, parallel-road-safe)
 *  2. Advanced Dynamic Road Segmentation (Distance + Context Boundaries)
 *  3. Route Alternative & Normalized Safety Comparison Engine
 *
 * SCIENTIFIC INTEGRITY RULES:
 *  - Never fabricates missing posted speed limits, shoulders, lighting, or alternative routes.
 *  - Distinguishes MAPPED_PROXIMITY from VERIFIED_HAZARD_ZONE.
 *  - Normalises hazard exposure by route length and suppresses safety ranking when
 *    evidence is insufficient or uneven across alternatives (never rewards missing data).
 */

let cachedPhase2EnrichmentSets = null;

export function loadPhase2EnrichmentDatasets() {
  if (cachedPhase2EnrichmentSets) return cachedPhase2EnrichmentSets;
  const cacheDir = path.join(env.ROOT_DIR, 'datasets', 'cached');
  const sets = [];
  if (fs.existsSync(cacheDir)) {
    for (const file of fs.readdirSync(cacheDir)) {
      if (!file.startsWith('osm_v06_enrichment_') || !file.endsWith('.json')) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(cacheDir, file), 'utf8'));
        if (Array.isArray(raw.bbox) && raw.bbox.length === 4) {
          // Pre-index drivable roads with bounding boxes & Turf LineStrings once on load (massive CPU speedup!)
          const indexedRoads = [];
          for (const r of raw.roads || []) {
            if (!Array.isArray(r.coordinates) || r.coordinates.length < 2) continue;
            if (['footway', 'path', 'cycleway', 'steps', 'track'].includes(r.highway)) continue;
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const c of r.coordinates) {
              if (c[0] < minX) minX = c[0];
              if (c[0] > maxX) maxX = c[0];
              if (c[1] < minY) minY = c[1];
              if (c[1] > maxY) maxY = c[1];
            }
            indexedRoads.push({
              ...r,
              _bbox: [minX, minY, maxX, maxY],
              _line: turf.lineString(r.coordinates),
              _bearing: turf.bearing(turf.point(r.coordinates[0]), turf.point(r.coordinates[r.coordinates.length - 1]))
            });
          }

          sets.push({
            file,
            datasetId: raw.datasetId || file,
            datasetVersion: raw.datasetVersion || null,
            retrievedAt: raw.retrievedAt || null,
            licence: raw.licence || 'ODbL 1.0',
            attribution: raw.attribution || '© OpenStreetMap contributors (ODbL 1.0)',
            bbox: raw.bbox, // [west, south, east, north]
            roads: indexedRoads,
            villagesAndHamlets: raw.villagesAndHamlets || [],
            residentialAreas: raw.residentialAreas || [],
            schools: raw.schools || [],
            hospitals: raw.hospitals || [],
            busStops: raw.busStops || [],
            crossings: raw.crossings || [],
            trafficCalming: raw.trafficCalming || [],
            roundabouts: raw.roundabouts || [],
            streetLamps: raw.streetLamps || [],
            warningSigns: raw.warningSigns || []
          });
        }
      } catch {
        // skip corrupt cache file
      }
    }
  }
  cachedPhase2EnrichmentSets = sets;
  return sets;
}

function axialBearingDiff(b1, b2) {
  let d = Math.abs(b1 - b2) % 360;
  if (d > 180) d = 360 - d;
  return Math.min(d, Math.abs(180 - d));
}

function parseNum(raw) {
  if (raw == null) return null;
  const m = String(raw).match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

/**
 * Extracts genuine Phase 2 OSM v0.6 cached attributes overlapping a route's bbox
 * without making external network calls.
 */
export function extractPhase2EnrichmentForRouteBbox(routeBbox) {
  if (!Array.isArray(routeBbox) || routeBbox.length < 4) {
    return { matchedDatasets: [], roads: [], pois: {}, retrievedAt: null };
  }
  const [w, s, e, n] = routeBbox;
  const datasets = loadPhase2EnrichmentDatasets();
  const matchedDatasets = [];
  const roads = [];
  const pois = {
    schools: [],
    hospitals: [],
    busStops: [],
    crossings: [],
    trafficCalming: [],
    roundabouts: [],
    villagesAndHamlets: [],
    residentialAreas: [],
    streetLamps: [],
    warningSigns: []
  };

  for (const ds of datasets) {
    const [dsW, dsS, dsE, dsN] = ds.bbox;
    const overlaps = !(e < dsW || w > dsE || n < dsS || s > dsN);
    if (!overlaps) continue;
    matchedDatasets.push({
      datasetId: ds.datasetId,
      datasetVersion: ds.datasetVersion,
      retrievedAt: ds.retrievedAt,
      licence: ds.licence,
      attribution: ds.attribution
    });
    roads.push(...ds.roads);
    for (const key of Object.keys(pois)) {
      pois[key].push(...(ds[key] || []));
    }
  }

  return {
    matchedDatasets,
    roads,
    pois,
    retrievedAt: matchedDatasets[0]?.retrievedAt || null
  };
}

/**
 * Matches a route slice midpoint & bearing to the closest parallel-road-safe OSM way
 * from Phase 2 cached enrichment. Rejects parallel service/footway ways when main road exists.
 */
export function matchSliceToEnrichedRoad(sliceCoords, enrichedRoads = []) {
  if (!sliceCoords?.length || !enrichedRoads.length) return null;
  const mid = sliceCoords[Math.floor(sliceCoords.length / 2)];
  const midPt = turf.point(mid);
  const segBearing = turf.bearing(turf.point(sliceCoords[0]), turf.point(sliceCoords[sliceCoords.length - 1]));

  let best = null;
  const highwayPriority = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, unclassified: 1, residential: 1 };

  for (const r of enrichedRoads) {
    if (!Array.isArray(r.coordinates) || r.coordinates.length < 2) continue;
    if (['footway', 'path', 'cycleway', 'steps', 'track'].includes(r.highway)) continue;
    const b = r._bbox;
    if (b) {
      if (mid[0] < b[0] - 0.0005 || mid[0] > b[2] + 0.0005 || mid[1] < b[1] - 0.0005 || mid[1] > b[3] + 0.0005) continue;
    } else {
      const rMid = r.coordinates[Math.floor(r.coordinates.length / 2)];
      if (Math.abs(rMid[0] - mid[0]) > 0.012 || Math.abs(rMid[1] - mid[1]) > 0.012) continue;
    }

    const rBearing = r._bearing ?? turf.bearing(turf.point(r.coordinates[0]), turf.point(r.coordinates[r.coordinates.length - 1]));
    if (axialBearingDiff(segBearing, rBearing) > 32) continue;

    const dM = turf.pointToLineDistance(midPt, r._line || turf.lineString(r.coordinates), { units: 'kilometers' }) * 1000;
    if (dM > 24) continue;

    const prio = highwayPriority[r.highway] || 0;
    const score = prio * 10 - dM;
    if (!best || score > best.score) {
      best = {
        way: r,
        distM: roundTo(dM, 1),
        score
      };
    }
  }

  if (!best) return null;
  const w = best.way;
  return {
    osmId: w.osmId || null,
    highway: w.highway || null,
    name: w.name || null,
    ref: w.ref || null,
    lanes: parseNum(w.lanes),
    widthMetres: parseNum(w.width),
    maxspeedKmh: parseNum(w.maxspeed),
    surface: w.surface || null,
    lit: w.lit || null,
    oneway: w.oneway || null,
    divider: w.divider || null,
    junction: w.junction || null,
    bridge: w.bridge || null,
    serviceRoad: w.highway === 'service' || w.highway === 'trunk_link' || w.highway === 'primary_link',
    matchDistanceM: best.distM
  };
}

/**
 * Generates dynamic context-based + distance-capped segment cutpoints along a route (in metres).
 * Preserves short critical hazard zones (crossings, bridges, railway crossings, speed breakers)
 * while merging noisy micro-segments (< 40m).
 */
export function computeDynamicSegmentBoundaries({
  totalDistanceM,
  projectedHazards = [],
  instructions = [],
  maxSegmentLengthM = null
}) {
  const totalM = Math.max(50, Math.round(totalDistanceM));
  const maxSpanM = maxSegmentLengthM || (totalM <= 15000 ? 220 : totalM <= 50000 ? 380 : 750);
  const MIN_REGULAR_SEG_M = 45;

  const anchorReasons = new Map();
  const addAnchor = (distM, reason, isShortCritical = false) => {
    const clamped = Math.round(clamp(distM, 0, totalM));
    const existing = anchorReasons.get(clamped);
    if (!existing) {
      anchorReasons.set(clamped, { reasons: [reason], isShortCritical });
    } else {
      existing.reasons.push(reason);
      existing.isShortCritical = existing.isShortCritical || isShortCritical;
    }
  };

  addAnchor(0, 'ROUTE_START', true);
  addAnchor(totalM, 'ROUTE_END', true);

  // Add context boundaries around hazards (entry/exit zones)
  const zoneRadiusByType = {
    SCHOOL_PROXIMITY: 90,
    SCHOOL_ZONE: 90,
    SCHOOL_CROSSING: 50,
    VILLAGE_ENTRANCE: 120,
    VILLAGE_SETTLEMENT: 120,
    RESIDENTIAL_AREA: 100,
    SHARP_CURVE_CANDIDATE: 75,
    SHARP_CURVE: 75,
    MAJOR_JUNCTION: 50,
    ROUTE_JUNCTION_TURN: 50,
    PEDESTRIAN_CROSSING: 35,
    BRIDGE: 45,
    RAILWAY_CROSSING: 45,
    ROADWORKS: 80,
    ROAD_CLOSURE: 60,
    VERIFIED_SPEED_LIMIT_TRANSITION: 0
  };
  const criticalShortTypes = new Set(['PEDESTRIAN_CROSSING', 'BRIDGE', 'RAILWAY_CROSSING', 'SPEED_BREAKER', 'ROUNDABOUT', 'SCHOOL_CROSSING']);

  for (const h of projectedHazards || []) {
    const posM = Number(h.distanceAlongRouteM);
    if (!Number.isFinite(posM)) continue;
    const rad = zoneRadiusByType[h.hazardType] ?? 40;
    const isShort = criticalShortTypes.has(h.hazardType);
    if (rad > 0) {
      addAnchor(posM - rad, `ENTER_${h.hazardType}`, isShort);
      addAnchor(posM + rad, `EXIT_${h.hazardType}`, isShort);
    } else {
      addAnchor(posM, `BOUNDARY_${h.hazardType}`, true);
    }
  }

  for (const ins of instructions || []) {
    const offM = Number(ins.routeOffsetMetres);
    if (Number.isFinite(offM) && offM > 20 && offM < totalM - 20) {
      if (['TURN_LEFT', 'TURN_RIGHT', 'ROUNDABOUT_ENTER', 'SHARP_LEFT', 'SHARP_RIGHT', 'MERGE', 'EXIT'].some((k) => String(ins.maneuverType || '').toUpperCase().includes(k))) {
        addAnchor(offM, `MANEUVER_${ins.maneuverType}`, false);
      }
    }
  }

  // Sort raw boundaries and merge overly tiny noisy splits unless short critical hazard
  const sortedRaw = Array.from(anchorReasons.keys()).sort((a, b) => a - b);
  const merged = [0];
  for (let i = 1; i < sortedRaw.length; i++) {
    const cur = sortedRaw[i];
    const prev = merged[merged.length - 1];
    const meta = anchorReasons.get(cur);
    const minGap = meta?.isShortCritical ? 25 : MIN_REGULAR_SEG_M;
    if (cur === totalM) {
      if (totalM - prev < 20 && merged.length > 1) {
        merged[merged.length - 1] = totalM;
      } else if (prev !== totalM) {
        merged.push(totalM);
      }
    } else if (cur - prev >= minGap) {
      merged.push(cur);
    }
  }
  if (merged[merged.length - 1] !== totalM) merged.push(totalM);

  // Subdivide spans exceeding maxSpanM uniformly (distance-based segmentation)
  const finalBoundaries = [0];
  for (let i = 1; i < merged.length; i++) {
    const start = merged[i - 1];
    const end = merged[i];
    const span = end - start;
    if (span > maxSpanM) {
      const pieces = Math.ceil(span / maxSpanM);
      const step = span / pieces;
      for (let p = 1; p < pieces; p++) {
        finalBoundaries.push(Math.round(start + p * step));
      }
    }
    finalBoundaries.push(end);
  }

  // Build ordered interval records
  const intervals = [];
  for (let i = 0; i < finalBoundaries.length - 1; i++) {
    const startM = finalBoundaries[i];
    const endM = finalBoundaries[i + 1];
    if (endM - startM < 15) continue;
    const startMeta = anchorReasons.get(startM);
    intervals.push({
      index: intervals.length,
      cumulativeStartM: startM,
      cumulativeEndM: endM,
      lengthMetres: endM - startM,
      boundaryMode: startMeta ? 'CONTEXT_BOUNDARY' : 'DISTANCE_SUBDIVISION',
      boundaryReasons: startMeta ? Array.from(new Set(startMeta.reasons)) : ['MAX_SEGMENT_LENGTH_CAP']
    });
  }
  return intervals;
}

/**
 * Generates a stable, deterministic route-segment identifier resistant to re-analysis churn
 * while distinguishing repeated traversals/loops via directional chainage.
 */
export function buildStableRouteSegmentId({ routeId, startCoord, endCoord, cumulativeStartM, cumulativeEndM, travelDirection = 'FORWARD' }) {
  const geoSig = `${Number(startCoord?.[0] || 0).toFixed(4)},${Number(startCoord?.[1] || 0).toFixed(4)}->${Number(endCoord?.[0] || 0).toFixed(4)},${Number(endCoord?.[1] || 0).toFixed(4)}|${Math.round(cumulativeStartM)}-${Math.round(cumulativeEndM)}|${travelDirection}`;
  const hash = crypto.createHash('sha1').update(geoSig).digest('hex').slice(0, 8).toUpperCase();
  return `RSEG-${String(routeId || 'RT').slice(-6)}-${hash}`;
}

/**
 * Evaluates a candidate route (primary or genuine provider alternative) and produces
 * normalized safety comparison metrics without rewarding missing evidence.
 */
export function buildRouteSafetyComparisonMetrics({
  routeId,
  routeLabel = 'Primary Route',
  isPrimary = true,
  provider = 'OSRM_PUBLIC_DRIVING',
  totalDistanceMetres,
  estimatedDurationSeconds,
  trafficDelaySeconds = 0,
  safetySegments = [],
  hazards = [],
  trafficCoverageAvailable = false,
  knownRoadClosures = 0,
  sourceAttribution = ['OpenStreetMap contributors (ODbL 1.0)']
}) {
  const distKm = Math.max(0.1, roundTo((Number(totalDistanceMetres) || 100) / 1000, 2));
  const durationMin = roundTo((Number(estimatedDurationSeconds) || 0) / 60, 1);

  const countHazard = (types) => hazards.filter((h) => types.includes(h.hazardType)).length;
  const mappedSchoolZones = countHazard(['SCHOOL_ZONE', 'SCHOOL_PROXIMITY', 'SCHOOL_CROSSING']);
  const villageTransitions = countHazard(['VILLAGE_SETTLEMENT', 'VILLAGE_ENTRANCE', 'RESIDENTIAL_AREA']);
  const sharpCurveCandidates = countHazard(['SHARP_CURVE', 'SHARP_CURVE_CANDIDATE']);
  const majorJunctions = countHazard(['ROUTE_JUNCTION_TURN', 'MAJOR_JUNCTION', 'ROUNDABOUT', 'TRAFFIC_SIGNAL']);
  const pedestrianCrossingCandidates = countHazard(['PEDESTRIAN_CROSSING', 'SCHOOL_CROSSING']);
  const closures = Math.max(knownRoadClosures, countHazard(['ROAD_CLOSURE']));

  const segCount = safetySegments.length;
  const roadClasses = Array.from(new Set(safetySegments.map((s) => s.roadClassification).filter(Boolean)));
  const verifiedLimitSegs = safetySegments.filter(
    (s) => s.modules?.speedIntelligence?.categories?.verifiedLegalPostedSpeedLimit?.valueKmh != null
  ).length;
  const verifiedSpeedLimitCoveragePct = segCount > 0 ? roundTo((verifiedLimitSegs / segCount) * 100, 1) : 0;

  const avgCompleteness =
    segCount > 0
      ? roundTo(
          safetySegments.reduce((a, s) => a + (s.evidenceCompleteness ?? s.modules?.speedIntelligence?.uncertaintyAssessment?.evidenceCompleteness ?? 0.35), 0) /
            segCount,
          3
        )
      : 0;

  // Transparent, configurable weighted hazard exposure (normalised per 10 km!)
  const weightedHazardSum =
    mappedSchoolZones * 2.5 +
    villageTransitions * 1.6 +
    sharpCurveCandidates * 1.8 +
    majorJunctions * 1.1 +
    pedestrianCrossingCandidates * 1.4 +
    closures * 5.0;

  const hazardExposurePer10Km = roundTo((weightedHazardSum / distKm) * 10, 2);
  // Uncertainty penalty prevents missing-evidence routes from appearing artificially low-risk
  const missingEvidencePenaltyPer10Km = roundTo((1 - avgCompleteness) * 4.0, 2);
  const evidenceAdjustedExposureIndex = roundTo(hazardExposurePer10Km + missingEvidencePenaltyPer10Km, 2);

  const missingEvidence = [];
  if (verifiedSpeedLimitCoveragePct === 0) missingEvidence.push('VERIFIED_POSTED_SPEED_LIMITS');
  if (!trafficCoverageAvailable) missingEvidence.push('LIVE_TRAFFIC_FLOW_COVERAGE');
  if (avgCompleteness < 0.5) missingEvidence.push('INCOMPLETE_OSM_ROAD_ATTRIBUTES');

  return {
    routeId,
    routeLabel,
    isPrimary,
    provider,
    distanceKm: distKm,
    estimatedDurationMinutes: durationMin,
    trafficDelayMinutes: roundTo((Number(trafficDelaySeconds) || 0) / 60, 1),
    roadClasses,
    segmentCount: segCount,
    mappedSchoolZones,
    villageTransitions,
    sharpCurveCandidates,
    majorJunctions,
    pedestrianCrossingCandidates,
    knownRoadClosures: closures,
    verifiedSpeedLimitCoveragePct,
    roadEvidenceCompleteness: avgCompleteness,
    trafficDataAvailability: trafficCoverageAvailable ? 'LIVE_AVAILABLE' : 'DATA_UNAVAILABLE',
    estimatedHazardExposurePer10Km: hazardExposurePer10Km,
    evidenceAdjustedExposureIndex,
    modelUncertainty: avgCompleteness >= 0.65 ? 'MODERATE' : 'HIGH_LIMITED_EVIDENCE',
    missingEvidence,
    sourceAttribution
  };
}

/**
 * Compares genuine provider-returned routes transparently.
 * NEVER fabricates alternatives, NEVER claims "definitively safest",
 * and suppresses safety-based ranking if evidence is insufficient or severely imbalanced.
 */
export function compareRouteAlternatives(routeMetricsList = [], { minCompletenessForSafetyRank = 0.35, maxCompletenessGap = 0.25 } = {}) {
  if (!Array.isArray(routeMetricsList) || routeMetricsList.length === 0) {
    return {
      alternativeCount: 0,
      alternativesAvailable: false,
      fastestRouteId: null,
      shortestRouteId: null,
      lowerEstimatedHazardExposureRouteId: null,
      safetyRankingSuppressed: true,
      suppressionReason: 'No valid routes provided for comparison.',
      routes: []
    };
  }

  const byFastest = [...routeMetricsList].sort((a, b) => a.estimatedDurationMinutes - b.estimatedDurationMinutes);
  const byShortest = [...routeMetricsList].sort((a, b) => a.distanceKm - b.distanceKm);

  const completenessVals = routeMetricsList.map((r) => r.roadEvidenceCompleteness ?? 0);
  const minComp = Math.min(...completenessVals);
  const maxComp = Math.max(...completenessVals);
  const compGap = roundTo(maxComp - minComp, 3);

  let safetyRankingSuppressed = false;
  let suppressionReason = null;
  let lowerExposureId = null;

  if (routeMetricsList.length < 2) {
    safetyRankingSuppressed = true;
    suppressionReason = 'Routing provider returned only 1 genuine route; no synthetic alternatives were fabricated.';
  } else if (minComp < minCompletenessForSafetyRank) {
    safetyRankingSuppressed = true;
    suppressionReason = `Safety-based route ranking suppressed: minimum route evidence completeness (${minComp}) is below ${minCompletenessForSafetyRank} threshold (routes with less data must not be rewarded).`;
  } else if (compGap > maxCompletenessGap) {
    safetyRankingSuppressed = true;
    suppressionReason = `Safety-based route ranking suppressed: evidence completeness gap (${compGap}) across alternatives exceeds ${maxCompletenessGap}; unequal map coverage prevents fair hazard comparison.`;
  } else {
    const byExposure = [...routeMetricsList].sort((a, b) => a.evidenceAdjustedExposureIndex - b.evidenceAdjustedExposureIndex);
    lowerExposureId = byExposure[0].routeId;
  }

  return {
    alternativeCount: routeMetricsList.length,
    alternativesAvailable: routeMetricsList.length > 1,
    fastestRouteId: byFastest[0].routeId,
    shortestRouteId: byShortest[0].routeId,
    lowerEstimatedHazardExposureRouteId: lowerExposureId,
    safetyRankingSuppressed,
    suppressionReason,
    methodologyNote:
      'Lower estimated hazard exposure reflects length-normalised mapped OSM conflict density plus an explicit missing-evidence penalty. No route is certified as definitively safest.',
    routes: routeMetricsList
  };
}
