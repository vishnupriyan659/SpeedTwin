import fs from 'fs';
import path from 'path';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';
import { Corridor, RoadSegment } from '../../models/index.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V11 Phase 2 — Rural Road Evidence Enrichment & Geospatial Matching Engine
 *
 * Audits all 182 road segments across 21 road safety attributes and performs
 * strictly non-destructive, parallel-road-safe geospatial enrichment from lawful
 * OpenStreetMap API v0.6 full-tag snapshots (ODbL 1.0).
 *
 * STRICT SCIENTIFIC RULES:
 *  - Absence of an OSM tag NEVER implies physical absence.
 *  - Unknown shoulder, posted limit, road width, or lighting MUST remain UNKNOWN/null.
 *  - Map-derived enrichment is strictly tagged MAP_DERIVED_DATA (never VERIFIED_FIELD_OBSERVATION).
 *  - Never modifies production Atlas records automatically.
 */

export const DEFAULT_GEOSPATIAL_MATCH_POLICY = {
  maxDistanceToCentrelineM: 22,
  maxBearingDeltaDeg: 28,
  parallelRoadSeparationRejectM: 18,
  requireNameOrRefCompatibilityWhenParallel: true,
  poiSearchBuffersM: {
    school: 250,
    hospital: 300,
    busStop: 100,
    crossing: 55,
    villageOrHamlet: 600,
    residentialArea: 250,
    roundabout: 80,
    trafficCalming: 80,
    streetLamp: 45,
    warningSign: 55
  }
};

function bearingOfLine(coords = []) {
  if (!coords || coords.length < 2) return null;
  return turf.bearing(turf.point(coords[0]), turf.point(coords[coords.length - 1]));
}

function axialAngleDiffDeg(b1, b2) {
  if (b1 == null || b2 == null) return 90;
  let d = Math.abs(b1 - b2) % 360;
  if (d > 180) d = 360 - d;
  // Road segments can be digitized in either direction; axial alignment folds 180 deg
  return Math.min(d, Math.abs(180 - d));
}

function normalizeRoadToken(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Matches a RoadSegment to candidate OSM ways using:
 *  - Distance to road centreline
 *  - Axial bearing / direction alignment
 *  - Road name / highway reference compatibility
 *  - Explicit rejection of parallel service/adjacent roads!
 */
export function matchSegmentToOsmWays(segment, candidateWays = [], policy = DEFAULT_GEOSPATIAL_MATCH_POLICY) {
  if (!segment?.geometry?.coordinates?.length || !candidateWays.length) {
    return {
      matched: false,
      bestWay: null,
      matchingConfidence: 0,
      rejectedParallelCandidates: 0,
      rejectedBearingCandidates: 0,
      diagnostics: []
    };
  }

  const segCoords = segment.geometry.coordinates;
  const segMid = segment.centroid?.coordinates || segCoords[Math.floor(segCoords.length / 2)];
  const segPt = turf.point(segMid);
  const segBearing = bearingOfLine(segCoords);
  const targetRef = normalizeRoadToken(segment.highwayName || '');
  const targetWayIds = new Set((segment.osmWayIds || []).map(String));

  let rejectedParallel = 0;
  let rejectedBearing = 0;
  const scored = [];

  for (const w of candidateWays) {
    if (!w?.coordinates || w.coordinates.length < 2) continue;
    // Fast bbox pre-filter
    const wMid = w.coordinates[Math.floor(w.coordinates.length / 2)];
    if (Math.abs(wMid[0] - segMid[0]) > 0.015 || Math.abs(wMid[1] - segMid[1]) > 0.015) continue;

    const wLine = turf.lineString(w.coordinates);
    const distM = turf.pointToLineDistance(segPt, wLine, { units: 'kilometers' }) * 1000;
    if (distM > policy.maxDistanceToCentrelineM * 2.5) continue;

    const wBearing = bearingOfLine(w.coordinates);
    const bearingDiff = axialAngleDiffDeg(segBearing, wBearing);

    if (bearingDiff > policy.maxBearingDeltaDeg) {
      rejectedBearing += 1;
      continue;
    }

    const sameWayId = targetWayIds.has(String(w.osmId));
    const isMinorOrService = ['service', 'residential', 'unclassified', 'track', 'footway', 'path'].includes(w.highway);
    const segIsPrimary = ['trunk', 'primary', 'secondary'].includes(segment.roadClassification);

    const wNameNorm = normalizeRoadToken(w.name || w.ref || '');
    const nameOrRefCompatible =
      sameWayId ||
      !targetRef ||
      !wNameNorm ||
      wNameNorm.includes(targetRef) ||
      targetRef.includes(wNameNorm);

    // Parallel road rejection guardrail: reject adjacent parallel service/minor roads or different-named roads offset > threshold
    if (!sameWayId) {
      if (segIsPrimary && isMinorOrService && distM > 6) {
        rejectedParallel += 1;
        continue;
      }
      if (distM > policy.parallelRoadSeparationRejectM && policy.requireNameOrRefCompatibilityWhenParallel && !nameOrRefCompatible) {
        rejectedParallel += 1;
        continue;
      }
      if (distM > policy.maxDistanceToCentrelineM) {
        rejectedParallel += 1;
        continue;
      }
    }

    const distScore = Math.max(0, 1 - distM / Math.max(1, policy.maxDistanceToCentrelineM));
    const bearingScore = Math.max(0, 1 - bearingDiff / Math.max(1, policy.maxBearingDeltaDeg));
    const idBonus = sameWayId ? 0.35 : nameOrRefCompatible ? 0.15 : 0;
    const confidence = roundTo(Math.min(1, distScore * 0.45 + bearingScore * 0.25 + idBonus + 0.15), 3);

    scored.push({
      way: w,
      distM: roundTo(distM, 2),
      bearingDiffDeg: roundTo(bearingDiff, 1),
      sameWayId,
      nameOrRefCompatible,
      confidence
    });
  }

  scored.sort((a, b) => Number(b.sameWayId) - Number(a.sameWayId) || b.confidence - a.confidence || a.distM - b.distM);

  const best = scored[0] || null;
  return {
    matched: Boolean(best),
    bestWay: best ? best.way : null,
    distanceM: best ? best.distM : null,
    bearingDiffDeg: best ? best.bearingDiffDeg : null,
    matchingConfidence: best ? best.confidence : 0,
    rejectedParallelCandidates: rejectedParallel,
    rejectedBearingCandidates: rejectedBearing,
    candidateCount: scored.length
  };
}

function loadEnrichmentCacheForCorridor(highwayRef) {
  const code = String(highwayRef || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const fpath = path.join(env.ROOT_DIR, 'datasets', 'cached', `osm_v06_enrichment_${code}.json`);
  if (!fs.existsSync(fpath)) return null;
  return JSON.parse(fs.readFileSync(fpath, 'utf8'));
}

function parseWidthMetres(raw) {
  if (raw == null) return null;
  const m = String(raw).match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const val = Number(m[1]);
  return Number.isFinite(val) && val >= 2 && val <= 40 ? roundTo(val, 2) : null;
}

function parseMaxspeedKmh(raw) {
  if (raw == null) return null;
  const m = String(raw).match(/(\d+)/);
  if (!m) return null;
  const val = Number(m[1]);
  return Number.isFinite(val) && val >= 10 && val <= 160 ? val : null;
}

function countPointsNearSegment(segLine, points = [], bufferM = 100) {
  let c = 0;
  for (const p of points || []) {
    const coord = p.coordinates || p;
    if (!Array.isArray(coord) || coord.length < 2) continue;
    const dM = turf.pointToLineDistance(turf.point(coord), segLine, { units: 'kilometers' }) * 1000;
    if (dM <= bufferM) c += 1;
  }
  return c;
}

/**
 * Evaluates all 21 required road safety attributes BEFORE and AFTER non-destructive
 * open-data enrichment across all 182 segments.
 */
export async function runRuralRoadEnrichmentAudit({
  corridorId = null,
  policy = DEFAULT_GEOSPATIAL_MATCH_POLICY
} = {}) {
  const corridors = corridorId
    ? await Corridor.find({ _id: corridorId }).lean()
    : await Corridor.find().sort({ slug: 1 }).lean();

  const ATTRIBUTES_21 = [
    'postedSpeedKmh',
    'operatingSpeedKmh',
    'laneCount',
    'roadWidthM',
    'pavedShoulder',
    'medianAvailable',
    'pedestrianSeparation',
    'crossingFacility',
    'nearbySchools',
    'nearbyHospitals',
    'nearbyBusStops',
    'villageOrHamletContext',
    'residentialArea',
    'junctions',
    'curvature',
    'roundabout',
    'trafficCalming',
    'roadLighting',
    'warningSigns',
    'surfaceType',
    'accessRestrictions'
  ];

  const initCounts = () => Object.fromEntries(ATTRIBUTES_21.map((a) => [a, 0]));
  const totalBefore = initCounts();
  const totalAfter = initCounts();
  let totalSegments = 0;
  let totalEnrichedSegments = 0;
  let totalRequiringInspection = 0;
  let totalParallelRejected = 0;
  const corridorReports = [];
  const enrichedSegmentSnapshots = [];

  for (const corr of corridors) {
    const segments = await RoadSegment.find({ corridorId: corr._id }).sort({ sequenceIndex: 1 }).lean();
    const enrichData = loadEnrichmentCacheForCorridor(corr.highwayRef);
    const beforeCounts = initCounts();
    const afterCounts = initCounts();
    let enrichedSegCount = 0;
    let inspectionReqCount = 0;
    let corrParallelRejected = 0;
    const confidences = [];

    for (const seg of segments) {
      totalSegments += 1;
      const inf = seg.infrastructure || {};
      const cf = seg.contextualFeatures || {};
      const segLine = turf.lineString(seg.geometry.coordinates);

      // BEFORE state (existing stored RoadSegment attributes)
      const beforePresent = {
        postedSpeedKmh: inf.postedSpeedKmh != null,
        operatingSpeedKmh: seg.speedEstimate?.centralEstimateKmh != null,
        laneCount: inf.laneCount != null,
        roadWidthM: false,
        pavedShoulder: inf.pavedShoulder === 'YES' || inf.pavedShoulder === 'NO',
        medianAvailable: inf.medianAvailable === 'YES' || inf.medianAvailable === 'NO',
        pedestrianSeparation: inf.pedestrianSeparation === 'CONFIRMED_PRESENT' || inf.pedestrianSeparation === 'CONFIRMED_ABSENT',
        crossingFacility: inf.crossingFacility === 'CONTROLLED' || inf.crossingFacility === 'MARKED',
        nearbySchools: cf.nearestSchoolDistM != null,
        nearbyHospitals: cf.nearestHospitalDistM != null,
        nearbyBusStops: (cf.busStopCount100m || 0) > 0,
        villageOrHamletContext: ['ENTRY', 'CORE', 'EXIT'].includes(cf.settlementTransition),
        residentialArea: false,
        junctions: (cf.junctionCount75m || 0) > 0,
        curvature: cf.curvatureDegPer100m != null,
        roundabout: false,
        trafficCalming: false,
        roadLighting: false,
        warningSigns: false,
        surfaceType: false,
        accessRestrictions: false
      };

      // AFTER state via strict parallel-road-safe geospatial matching against fresh OSM v0.6 extract
      const match = enrichData
        ? matchSegmentToOsmWays(seg, enrichData.roads || [], policy)
        : { matched: false, bestWay: null, matchingConfidence: 0, rejectedParallelCandidates: 0 };

      corrParallelRejected += match.rejectedParallelCandidates || 0;
      totalParallelRejected += match.rejectedParallelCandidates || 0;
      if (match.matched) confidences.push(match.matchingConfidence);

      const w = match.bestWay || {};
      const buf = policy.poiSearchBuffersM;

      const discoveredSurface = w.surface || null;
      const discoveredWidthM = parseWidthMetres(w.width);
      const discoveredMaxspeed = parseMaxspeedKmh(w.maxspeed);
      const discoveredShoulder = w.shoulder ? String(w.shoulder) : null;
      const discoveredLit = w.lit ? String(w.lit) : null;
      const discoveredAccess = w.access ? String(w.access) : null;
      const discoveredLanes = w.lanes != null && Number.isFinite(Number(w.lanes)) ? Number(w.lanes) : null;

      const villageHits = enrichData ? countPointsNearSegment(segLine, enrichData.villagesAndHamlets, buf.villageOrHamlet) : 0;
      const resHits = enrichData ? countPointsNearSegment(segLine, enrichData.residentialAreas, buf.residentialArea) : 0;
      const roundaboutHits = enrichData ? countPointsNearSegment(segLine, enrichData.roundabouts, buf.roundabout) : 0;
      const calmingHits = enrichData ? countPointsNearSegment(segLine, enrichData.trafficCalming, buf.trafficCalming) : 0;
      const lampHits = enrichData ? countPointsNearSegment(segLine, enrichData.streetLamps, buf.streetLamp) : 0;
      const signHits = enrichData ? countPointsNearSegment(segLine, enrichData.warningSigns, buf.warningSign) : 0;
      const crossingHits = enrichData ? countPointsNearSegment(segLine, enrichData.crossings, buf.crossing) : 0;

      const afterPresent = {
        postedSpeedKmh: beforePresent.postedSpeedKmh || discoveredMaxspeed != null,
        operatingSpeedKmh: beforePresent.operatingSpeedKmh, // OSM never supplies operating speeds
        laneCount: beforePresent.laneCount || discoveredLanes != null,
        roadWidthM: discoveredWidthM != null,
        pavedShoulder: beforePresent.pavedShoulder || discoveredShoulder != null,
        medianAvailable: beforePresent.medianAvailable || Boolean(w.divider),
        pedestrianSeparation: beforePresent.pedestrianSeparation || Boolean(w.sidewalk),
        crossingFacility: beforePresent.crossingFacility || crossingHits > 0,
        nearbySchools: beforePresent.nearbySchools,
        nearbyHospitals: beforePresent.nearbyHospitals,
        nearbyBusStops: beforePresent.nearbyBusStops,
        villageOrHamletContext: beforePresent.villageOrHamletContext || villageHits > 0,
        residentialArea: resHits > 0,
        junctions: beforePresent.junctions,
        curvature: beforePresent.curvature,
        roundabout: roundaboutHits > 0 || w.junction === 'roundabout',
        trafficCalming: calmingHits > 0 || Boolean(w.traffic_calming),
        roadLighting: discoveredLit != null || lampHits > 0,
        warningSigns: signHits > 0,
        surfaceType: discoveredSurface != null,
        accessRestrictions: discoveredAccess != null
      };

      const newlyDiscoveredAttrs = [];
      const remainingUnknownAttrs = [];
      for (const attr of ATTRIBUTES_21) {
        if (beforePresent[attr]) {
          beforeCounts[attr] += 1;
          totalBefore[attr] += 1;
        }
        if (afterPresent[attr]) {
          afterCounts[attr] += 1;
          totalAfter[attr] += 1;
        } else {
          remainingUnknownAttrs.push(attr);
        }
        if (!beforePresent[attr] && afterPresent[attr]) {
          newlyDiscoveredAttrs.push(attr);
        }
      }

      if (newlyDiscoveredAttrs.length > 0) {
        enrichedSegCount += 1;
        totalEnrichedSegments += 1;
      }

      // Segment requires field inspection if critical safety attributes remain unknown
      const criticalMissing = ['postedSpeedKmh', 'operatingSpeedKmh', 'pedestrianSeparation', 'roadLighting', 'pavedShoulder'].filter(
        (k) => !afterPresent[k]
      );
      if (criticalMissing.length > 0) {
        inspectionReqCount += 1;
        totalRequiringInspection += 1;
      }

      enrichedSegmentSnapshots.push({
        corridorCode: corr.highwayRef,
        segmentCode: seg.segmentCode,
        provenanceCategory: 'MAP_DERIVED_DATA',
        matchedOsmWayId: match.bestWay?.osmId || null,
        matchingConfidence: match.matchingConfidence,
        newlyDiscoveredAttributes: newlyDiscoveredAttrs,
        discoveredValues: {
          surfaceType: discoveredSurface,
          roadWidthM: discoveredWidthM,
          shoulderTag: discoveredShoulder,
          litTag: discoveredLit,
          accessTag: discoveredAccess,
          villageNodesNearby: villageHits,
          residentialAreasNearby: resHits,
          roundaboutsNearby: roundaboutHits,
          trafficCalmingNearby: calmingHits
        },
        remainingUnknownCriticalAttributes: criticalMissing
      });
    }

    const attributeCoverage = ATTRIBUTES_21.map((attr) => ({
      attribute: attr,
      beforeCount: beforeCounts[attr],
      afterCount: afterCounts[attr],
      netGainSegments: afterCounts[attr] - beforeCounts[attr],
      beforeCoveragePct: segments.length > 0 ? roundTo((beforeCounts[attr] / segments.length) * 100, 1) : 0,
      afterCoveragePct: segments.length > 0 ? roundTo((afterCounts[attr] / segments.length) * 100, 1) : 0,
      remainingUnknownCount: segments.length - afterCounts[attr]
    }));

    corridorReports.push({
      corridorId: String(corr._id),
      corridorCode: corr.highwayRef,
      corridorName: corr.name,
      segmentCount: segments.length,
      enrichmentSourceDatasetId: enrichData?.datasetId || null,
      enrichedSegmentsCount: enrichedSegCount,
      segmentsRequiringFieldInspection: inspectionReqCount,
      meanMatchingConfidence:
        confidences.length > 0 ? roundTo(confidences.reduce((s, v) => s + v, 0) / confidences.length, 3) : null,
      parallelCandidatesRejectedCount: corrParallelRejected,
      attributeCoverage
    });
  }

  const combinedAttributeCoverage = ATTRIBUTES_21.map((attr) => ({
    attribute: attr,
    beforeCount: totalBefore[attr],
    afterCount: totalAfter[attr],
    netGainSegments: totalAfter[attr] - totalBefore[attr],
    beforeCoveragePct: totalSegments > 0 ? roundTo((totalBefore[attr] / totalSegments) * 100, 1) : 0,
    afterCoveragePct: totalSegments > 0 ? roundTo((totalAfter[attr] / totalSegments) * 100, 1) : 0,
    remainingUnknownCount: totalSegments - totalAfter[attr]
  }));

  return {
    calculatedAt: new Date().toISOString(),
    resultCategory: 'REAL_WORLD_MAP_COVERAGE',
    provenanceSeparationNotice:
      'All newly matched attributes are strictly classified as MAP_DERIVED_DATA (OpenStreetMap ODbL 1.0) and remain separate from VERIFIED_FIELD_OBSERVATION. Missing OSM tags are NEVER assumed absent or replaced with arbitrary defaults. Production Atlas records were NOT modified.',
    matchingPolicy: policy,
    totals: {
      corridorsEvaluated: corridors.length,
      totalSegments,
      enrichedSegmentsCount: totalEnrichedSegments,
      segmentsRequiringFieldInspection: totalRequiringInspection,
      totalParallelCandidatesRejected: totalParallelRejected
    },
    combinedAttributeCoverage,
    corridors: corridorReports,
    sampleEnrichedSegments: enrichedSegmentSnapshots.filter((s) => s.newlyDiscoveredAttributes.length > 0).slice(0, 30)
  };
}
