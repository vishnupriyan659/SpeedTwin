import axios from 'axios';
import fs from 'fs';
import path from 'path';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';
import { loadCountryPack } from '../../config/countryPack.js';
import {
  Corridor,
  RoadSegment,
  RoadDataCache,
  PostedSpeedLimit,
  DynamicCorridor,
  OperatingSpeedStatistics,
  DatasetSource,
  AuditLog
} from '../../models/index.js';
import { parseOverpassElements, OSM_ATTRIBUTION } from '../dataAdapters/osmAdapter.js';
import { extractCorridorSegmentFeatures } from '../geospatial/featureExtractor.js';
import { classifySegmentContextRules } from '../context/contextClassifier.js';
import { evaluateSafeSpeedBenchmark } from '../context/benchmarkService.js';
import { buildSegmentEvidenceRecords, computeEvidenceCompleteness } from '../context/evidenceLedgerService.js';
import { evaluateSegmentRisk, classifySelectiveDecision } from '../risk/dualRiskService.js';
import { runCorridorMonteCarlo } from '../uncertainty/monteCarloService.js';
import { calculateSegmentExposure } from '../exposure/exposureService.js';
import { recommendSegmentInterventions } from '../interventions/interventionService.js';
import { extractPostedSpeedLimitInfo } from './postedSpeedLimitService.js';
import { executeCorridorAnalysis } from '../corridorPipelineService.js';
import { roundTo } from '../../utils/stats.js';

const DYNAMIC_OVERPASS_ENDPOINTS = Array.from(
  new Set([env.OVERPASS_API_URL, 'https://overpass-api.de/api/interpreter'])
);

function buildFullRoadOverpassQuery([south, west, north, east]) {
  return `
[out:json][timeout:20];
(
  way["highway"~"motorway|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|unclassified|residential|service"](${south},${west},${north},${east});
  way["building"](${south},${west},${north},${east});
  node["amenity"~"school|college|hospital|clinic|marketplace|bus_station"](${south},${west},${north},${east});
  way["amenity"~"school|college|hospital|clinic|marketplace|bus_station"](${south},${west},${north},${east});
  node["highway"~"bus_stop|crossing|traffic_signals|speed_camera"](${south},${west},${north},${east});
  node["traffic_calming"](${south},${west},${north},${east});
  node["shop"](${south},${west},${north},${east});
  way["barrier"](${south},${west},${north},${east});
);
out body;
>;
out skel qt;
`.trim();
}

/**
 * Retrieves real OSM roads & contextual POIs around [lng, lat] or bbox,
 * checking MongoDB RoadDataCache, seeded corridors, and local datasets/cached/*.osm.json
 * before making live Overpass / OSM v0.6 requests, with graceful offline fallback.
 */
export async function fetchDynamicRoadsNearPoint({
  latitude,
  longitude,
  radiusMetres = 900,
  forceRefresh = false
}) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const radM = Math.min(2500, Math.max(250, Number(radiusMetres) || 900));

  const dLat = radM / 111320;
  const dLng = radM / (111320 * Math.max(0.25, Math.cos((lat * Math.PI) / 180)));
  const bbox = [
    roundTo(lng - dLng, 4),
    roundTo(lat - dLat, 4),
    roundTo(lng + dLng, 4),
    roundTo(lat + dLat, 4)
  ];

  // Snap cacheKey to ~0.01 deg grid (~1.1 km) so nearby GPS movement shares cache smoothly
  const cacheKey = `dyn_${lng.toFixed(2)}_${lat.toFixed(2)}_${Math.round(radM / 300) * 300}`;

  if (!forceRefresh) {
    const cachedDoc = await RoadDataCache.findOne({ cacheKey }).lean();
    if (cachedDoc && new Date(cachedDoc.expiresAt).getTime() > Date.now()) {
      return {
        ...cachedDoc.payload,
        cacheHit: true,
        provenanceMode: 'CACHED_REAL_DATA',
        retrievedAt: cachedDoc.retrievedAt
      };
    }
  }

  // Check if point falls inside any local datasets/cached/*.osm.json snapshot first for instant offline/Tamil Nadu access
  const localSnapshot = tryLoadLocalOsmSnapshotForPoint([lng, lat], bbox);
  if (localSnapshot && !forceRefresh) {
    await upsertRoadCache(cacheKey, [lng, lat], bbox, radM, localSnapshot);
    return { ...localSnapshot, cacheHit: true };
  }

  // Live fetch from Overpass API -> fallback to OSM v0.6 API -> fallback to expired RoadDataCache or local snapshot
  const [west, south, east, north] = bbox;
  const query = buildFullRoadOverpassQuery([south, west, north, east]);
  let rawElements = null;
  let sourceEndpoint = null;
  let lastError = null;

  for (const endpoint of DYNAMIC_OVERPASS_ENDPOINTS) {
    try {
      const res = await axios.post(endpoint, `data=${encodeURIComponent(query)}`, {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'SpeedTwin-v8-LiveIntelligence/8.0'
        },
        timeout: 14000
      });
      if (res.data && Array.isArray(res.data.elements)) {
        rawElements = res.data.elements;
        sourceEndpoint = endpoint;
        break;
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (!rawElements) {
    const areaDeg2 = Math.abs(east - west) * Math.abs(north - south);
    if (areaDeg2 <= 0.2) {
      try {
        const osmUrl = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${west},${south},${east},${north}`;
        const res = await axios.get(osmUrl, {
          headers: { 'User-Agent': 'SpeedTwin-v8-LiveIntelligence/8.0', Accept: 'application/json' },
          timeout: 20000
        });
        if (res.data && Array.isArray(res.data.elements)) {
          rawElements = res.data.elements;
          sourceEndpoint = 'https://api.openstreetmap.org/api/0.6/map.json';
        }
      } catch (err) {
        lastError = err;
      }
    }
  }

  if (rawElements) {
    const parsed = parseDynamicOsmElements(rawElements, bbox);
    const payload = {
      retrievedAt: new Date().toISOString(),
      sourceEndpoint,
      attribution: OSM_ATTRIBUTION,
      provenanceMode: 'REAL_DATA',
      cacheHit: false,
      bbox,
      rawElementCount: rawElements.length,
      ...parsed
    };
    await upsertRoadCache(cacheKey, [lng, lat], bbox, radM, payload);
    return payload;
  }

  // Graceful offline fallback: check any RoadDataCache near [lng, lat] or local cached snapshots
  const nearbyCache = await RoadDataCache.findOne({
    center: {
      $near: {
        $geometry: { type: 'Point', coordinates: [lng, lat] },
        $maxDistance: 2500
      }
    }
  }).lean();

  if (nearbyCache) {
    return {
      ...nearbyCache.payload,
      cacheHit: true,
      provenanceMode: 'CACHED_REAL_DATA',
      retrievedAt: nearbyCache.retrievedAt,
      fallbackWarning: `Live OSM services unreachable (${lastError?.message}); serving cached OSM data from ${new Date(
        nearbyCache.retrievedAt
      ).toISOString()}.`
    };
  }

  if (localSnapshot) {
    return {
      ...localSnapshot,
      cacheHit: true,
      fallbackWarning: `Live OSM services unreachable (${lastError?.message}); serving cached Tamil Nadu OSM snapshot.`
    };
  }

  // Final DB fallback: check seeded RoadSegments near [lng, lat]
  const dbSegments = await RoadSegment.find({
    centroid: {
      $near: {
        $geometry: { type: 'Point', coordinates: [lng, lat] },
        $maxDistance: radM
      }
    }
  })
    .limit(60)
    .lean();

  if (dbSegments.length > 0) {
    return {
      retrievedAt: new Date().toISOString(),
      sourceEndpoint: 'MongoDB Precomputed Corridor Segments',
      attribution: OSM_ATTRIBUTION,
      provenanceMode: 'CACHED_REAL_DATA',
      cacheHit: true,
      bbox,
      roads: dbSegments.map((s) => ({
        roadKey: s.osmWayIds?.[0] || s.segmentCode,
        osmId: s.osmWayIds?.[0] || null,
        segmentCode: s.segmentCode,
        highwayName: s.highwayName || s.segmentCode,
        roadClassification: s.roadClassification,
        divided: s.infrastructure?.medianAvailable === 'YES',
        oneway: s.infrastructure?.medianAvailable === 'YES' ? 'yes' : 'no',
        geometry: s.geometry,
        rawTags: {
          maxspeed: s.infrastructure?.postedSpeedKmh ? String(s.infrastructure.postedSpeedKmh) : undefined,
          lanes: s.infrastructure?.laneCount,
          highway: s.roadClassification,
          name: s.highwayName
        },
        precomputedSegment: s
      })),
      osmFeatures: {},
      fallbackWarning: `Live OSM unavailable (${lastError?.message}); using precomputed MongoDB road segments.`
    };
  }

  return {
    retrievedAt: null,
    sourceEndpoint: null,
    attribution: OSM_ATTRIBUTION,
    provenanceMode: 'UNAVAILABLE',
    cacheHit: false,
    bbox,
    roads: [],
    osmFeatures: {},
    error: `External OSM services unavailable (${lastError?.message || 'network failure'}) and no cached road geometry exists for this location.`
  };
}

/**
 * Parses raw OSM elements preserving ALL highway ways and full maxspeed* tags.
 */
export function parseDynamicOsmElements(elements = [], bbox = []) {
  const baseParsed = parseOverpassElements(elements, bbox);
  const nodesById = new Map();
  const roads = [];

  for (const el of elements) {
    if (el.type === 'node') {
      nodesById.set(el.id, [el.lon, el.lat]);
    }
  }

  for (const el of elements) {
    if (el.type !== 'way' || !el.tags?.highway) continue;
    const coords = (el.nodes || []).map((id) => nodesById.get(id)).filter(Boolean);
    if (coords.length < 2) continue;

    const t = el.tags;
    const hw = String(t.highway);
    if (['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'track'].includes(hw)) continue;

    roads.push({
      roadKey: `way/${el.id}`,
      osmId: `way/${el.id}`,
      nodeIds: el.nodes || [],
      highwayName: t.name || t['name:en'] || t.ref || `${hw} road`,
      highwayRef: t.ref || '',
      roadClassification: normalizeClass(hw),
      rawHighwayTag: hw,
      oneway: t.oneway || null,
      divided:
        t.oneway === 'yes' ||
        t.divider === 'yes' ||
        t.dual_carriageway === 'yes' ||
        t.median === 'yes',
      lanes: t.lanes ? Number(String(t.lanes).split(';')[0]) : null,
      bridge: t.bridge === 'yes',
      layer: t.layer ? Number(t.layer) : 0,
      isRoundabout: t.junction === 'roundabout',
      curvatureDegPer100m: computeWayCurvatureDegPer100m(coords),
      lengthMetres: roundTo(turf.length(turf.lineString(coords), { units: 'kilometers' }) * 1000, 1),
      geometry: {
        type: 'LineString',
        coordinates: coords
      },
      rawTags: {
        osmId: `way/${el.id}`,
        highway: hw,
        name: t.name || t['name:en'] || null,
        ref: t.ref || null,
        lanes: t.lanes ? Number(String(t.lanes).split(';')[0]) : null,
        oneway: t.oneway || null,
        divided:
          t.oneway === 'yes' ||
          t.divider === 'yes' ||
          t.dual_carriageway === 'yes' ||
          t.median === 'yes',
        sidewalk: t.sidewalk || null,
        shoulder: t.shoulder || null,
        surface: t.surface || null,
        maxspeed: t.maxspeed || null,
        'maxspeed:forward': t['maxspeed:forward'] || null,
        'maxspeed:backward': t['maxspeed:backward'] || null,
        'maxspeed:conditional': t['maxspeed:conditional'] || null,
        'source:maxspeed': t['source:maxspeed'] || null,
        'maxspeed:hgv': t['maxspeed:hgv'] || null,
        'maxspeed:bus': t['maxspeed:bus'] || null,
        'maxspeed:motorcycle': t['maxspeed:motorcycle'] || null
      }
    });
  }

  return {
    roads,
    osmFeatures: baseParsed
  };
}

/**
 * Assesses a clicked/matched road candidate into a full SpeedTwin v8 Road Intelligence report.
 */
export async function assessDynamicRoadCandidate(
  roadCandidate,
  osmFeatures = {},
  { travelDirection = 'BOTH', osmRetrievedAt = null } = {}
) {
  const countryPack = loadCountryPack('india');
  const roadKey = roadCandidate.roadKey || roadCandidate.osmId;

  // Check if a verified PostedSpeedLimit override exists in MongoDB
  const verifiedLimitOverride = await PostedSpeedLimit.findOne({
    roadKey,
    provenanceClass: { $in: ['AUTHORITY_VERIFIED_LIMIT', 'FIELD_VERIFIED_LIMIT'] }
  })
    .sort({ updatedAt: -1 })
    .lean();

  // Check if real multi-journey OperatingSpeedStatistics exist
  const opSpeedStats = await OperatingSpeedStatistics.findOne({ roadKey }).lean();

  // If this came directly from a precomputed MongoDB RoadSegment, reuse it cleanly
  if (roadCandidate.precomputedSegment) {
    const seg = roadCandidate.precomputedSegment;
    const postedSpeedLimit = extractPostedSpeedLimitInfo(
      {
        osmId: roadKey,
        maxspeed: seg.infrastructure?.postedSpeedKmh != null ? String(seg.infrastructure.postedSpeedKmh) : null
      },
      {
        roadClassification: seg.roadClassification,
        travelDirection,
        verifiedOverride: verifiedLimitOverride,
        countryPack,
        osmRetrievedAt
      }
    );
    const interventions = recommendSegmentInterventions(seg, countryPack);
    return {
      roadKey,
      segmentCode: seg.segmentCode,
      highwayName: seg.highwayName,
      highwayRef: roadCandidate.highwayRef || '',
      roadClassification: seg.roadClassification,
      indiaClass: seg.indiaClass,
      lengthMetres: seg.lengthMetres,
      geometry: seg.geometry,
      contexts: seg.contexts,
      primaryContext: seg.primaryContext,
      contextualFeatures: seg.contextualFeatures,
      infrastructure: seg.infrastructure,
      postedSpeedLimit,
      benchmark: seg.benchmark,
      speedEstimate: seg.speedEstimate,
      operatingSpeedStatistics: opSpeedStats || null,
      exposure: seg.exposure,
      quickSummary: seg.quickSummary,
      recommendedInterventions: interventions.slice(0, 4),
      provenanceNote: 'Precomputed 100m corridor segment from MongoDB.'
    };
  }

  // On-the-fly SpeedTwin analysis for dynamically clicked/matched OSM road
  const line = turf.lineString(roadCandidate.geometry.coordinates);
  const lenKm = turf.length(line, { units: 'kilometers' });
  const lenM = roundTo(lenKm * 1000, 1);
  const midPt = turf.along(line, lenKm / 2, { units: 'kilometers' });

  const rawSeg = {
    _id: roadKey,
    segmentCode: roadKey.toUpperCase(),
    sequenceIndex: 0,
    chainageStartKm: 0,
    chainageEndKm: roundTo(lenKm, 3),
    lengthMetres: lenM,
    geometry: roadCandidate.geometry,
    centroid: midPt.geometry,
    startCoordinate: roadCandidate.geometry.coordinates[0],
    endCoordinate: roadCandidate.geometry.coordinates[roadCandidate.geometry.coordinates.length - 1],
    matchedOsmTags: {
      ...(roadCandidate.rawTags || {}),
      maxspeed: parseNumericMaxspeed(roadCandidate.rawTags?.maxspeed)
    }
  };

  const [extracted] = extractCorridorSegmentFeatures([rawSeg], osmFeatures, { countryPack });
  const ctx = classifySegmentContextRules(extracted);
  const segWithCtx = { ...extracted, ...ctx };
  const benchmark = evaluateSafeSpeedBenchmark(segWithCtx, countryPack);
  const exposure = calculateSegmentExposure(segWithCtx, countryPack, []);

  const postedSpeedLimit = extractPostedSpeedLimitInfo(roadCandidate.rawTags || {}, {
    roadClassification: segWithCtx.roadClassification,
    travelDirection,
    verifiedOverride: verifiedLimitOverride,
    countryPack,
    osmRetrievedAt
  });

  // Only populate speedEstimate if representative real multi-journey stats exist
  const speedEstimate =
    opSpeedStats && opSpeedStats.sampleCount >= 5
      ? {
          mode: opSpeedStats.isRepresentativeTraffic ? 'OBSERVED' : 'SUPPLEMENTARY_GPS',
          provenanceStatus: opSpeedStats.isRepresentativeTraffic ? 'OBSERVED' : 'INFERRED',
          centralEstimateKmh: opSpeedStats.v85Kmh ?? opSpeedStats.meanKmh,
          meanSpeedKmh: opSpeedStats.meanKmh,
          medianSpeedKmh: opSpeedStats.medianKmh,
          v85SpeedKmh: opSpeedStats.v85Kmh,
          stdSpeedKmh: opSpeedStats.stdKmh,
          uncertaintyIntervalKmh: opSpeedStats.confidenceInterval95 || [],
          sampleSize: opSpeedStats.sampleCount,
          distinctJourneyCount: opSpeedStats.distinctJourneyCount,
          isRepresentativeTraffic: opSpeedStats.isRepresentativeTraffic,
          limitations: [opSpeedStats.representationNote]
        }
      : {
          mode: 'UNKNOWN',
          provenanceStatus: 'MISSING',
          centralEstimateKmh: null,
          sampleSize: 0,
          limitations: ['No observed corridor speed dataset loaded for this dynamic road.']
        };

  const evidenceRecords = buildSegmentEvidenceRecords({
    corridorId: 'dynamic',
    segment: segWithCtx,
    osmRetrievedAt: osmRetrievedAt || new Date(),
    speedEstimate
  });
  const { completeness, confidence } = computeEvidenceCompleteness(evidenceRecords);

  const risk = evaluateSegmentRisk({
    segment: segWithCtx,
    benchmark,
    speedEstimate,
    mismatch: { operatingSpeedGapKmh: null, postedLimitGapKmh: null },
    exposure,
    evidenceCompleteness: completeness,
    confidenceScore: confidence,
    countryPack
  });

  const [mc] = runCorridorMonteCarlo({
    segments: [{ ...segWithCtx, benchmark, speedEstimate, exposure }],
    baseRisks: [risk],
    countryPack,
    iterations: 250,
    randomSeed: 42
  });

  const decision = classifySelectiveDecision({
    riskResult: risk,
    uncertaintyResult: mc,
    segment: { ...segWithCtx, speedEstimate },
    countryPack
  });

  const quickSummary = {
    safetyPriorityScore: risk.safetyPriorityScore,
    scoreType: risk.scoreType,
    vruRisk: risk.vruModule.relativeRiskIndicator,
    openHighwayRisk: risk.openHighwayModule.relativeRiskIndicator,
    personalRisk: risk.personalRiskIndicator,
    collectiveHarm: risk.collectiveHarmIndicator,
    evidenceCompleteness: completeness,
    confidenceScore: confidence,
    uncertaintyLower: mc.p10Score,
    uncertaintyUpper: mc.p90Score,
    robustnessLabel: mc.robustnessLabel,
    decisionClass: decision.decisionClass,
    actionCategories: decision.actionCategories,
    explanation: decision.explanation
  };

  const interventions = recommendSegmentInterventions(
    { ...segWithCtx, benchmark, exposure, quickSummary },
    countryPack
  );

  return {
    roadKey,
    segmentCode: rawSeg.segmentCode,
    highwayName: roadCandidate.highwayName,
    highwayRef: roadCandidate.highwayRef || '',
    roadClassification: segWithCtx.roadClassification,
    indiaClass: segWithCtx.indiaClass,
    lengthMetres: lenM,
    geometry: roadCandidate.geometry,
    contexts: segWithCtx.contexts,
    primaryContext: segWithCtx.primaryContext,
    contextualFeatures: segWithCtx.contextualFeatures,
    infrastructure: segWithCtx.infrastructure,
    postedSpeedLimit,
    benchmark,
    speedEstimate,
    operatingSpeedStatistics: opSpeedStats || null,
    exposure,
    quickSummary,
    evidenceRecords,
    uncertaintyResult: mc,
    recommendedInterventions: interventions.slice(0, 4),
    provenanceNote: `Dynamic on-the-fly assessment (${osmRetrievedAt ? 'OSM cached/live' : 'OSM'}).`
  };
}

/**
 * Connectivity-Validated Custom Corridor Generator (Section 13)
 * Builds a topological graph over OSM road ways between [startCoord] and [endCoord]
 * and runs Dijkstra shortest path. Never draws a straight-line fake road.
 */
export async function buildConnectedCustomCorridor({
  name,
  startCoord,
  endCoord,
  startLabel = 'Start Point',
  endLabel = 'End Point',
  actor = 'engineer'
}) {
  const minLng = Math.min(startCoord[0], endCoord[0]) - 0.012;
  const minLat = Math.min(startCoord[1], endCoord[1]) - 0.012;
  const maxLng = Math.max(startCoord[0], endCoord[0]) + 0.012;
  const maxLat = Math.max(startCoord[1], endCoord[1]) + 0.012;
  const midLng = (startCoord[0] + endCoord[0]) / 2;
  const midLat = (startCoord[1] + endCoord[1]) / 2;
  const spanM = Math.max(
    1200,
    Math.min(4500, Math.round((turf.distance(turf.point(startCoord), turf.point(endCoord), { units: 'kilometers' }) * 1000) / 1.4))
  );

  const roadBundle = await fetchDynamicRoadsNearPoint({
    latitude: midLat,
    longitude: midLng,
    radiusMetres: spanM
  });

  if (!roadBundle.roads || roadBundle.roads.length === 0) {
    throw new Error('No mapped OSM roads found between the selected start and end coordinates.');
  }

  // Build topological node graph using quantized coordinate keys (~1m precision)
  const keyOf = (c) => `${c[0].toFixed(5)},${c[1].toFixed(5)}`;
  const adj = new Map();
  const coordByKey = new Map();

  for (const road of roadBundle.roads) {
    const coords = road.geometry?.coordinates || [];
    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i];
      const b = coords[i + 1];
      const ka = keyOf(a);
      const kb = keyOf(b);
      coordByKey.set(ka, a);
      coordByKey.set(kb, b);
      const wDist = turf.distance(turf.point(a), turf.point(b), { units: 'kilometers' });

      if (!adj.has(ka)) adj.set(ka, []);
      if (!adj.has(kb)) adj.set(kb, []);
      adj.get(ka).push({ to: kb, weight: wDist, road });
      adj.get(kb).push({ to: ka, weight: wDist, road });
    }
  }

  const findNearestNodeKey = (targetCoord) => {
    let bestKey = null;
    let bestD = Infinity;
    const tPt = turf.point(targetCoord);
    for (const [k, c] of coordByKey.entries()) {
      const dM = turf.distance(tPt, turf.point(c), { units: 'kilometers' }) * 1000;
      if (dM < bestD) {
        bestD = dM;
        bestKey = k;
      }
    }
    return { key: bestKey, distM: bestD };
  };

  const startSnap = findNearestNodeKey(startCoord);
  const endSnap = findNearestNodeKey(endCoord);

  if (!startSnap.key || !endSnap.key || startSnap.distM > 500 || endSnap.distM > 500) {
    throw new Error('Selected start or end coordinate is >500m from any mapped OSM road.');
  }

  // Dijkstra shortest connected road path
  const dist = new Map([[startSnap.key, 0]]);
  const prev = new Map();
  const prevEdge = new Map();
  const visited = new Set();
  const queue = [{ key: startSnap.key, d: 0 }];

  while (queue.length > 0) {
    queue.sort((a, b) => a.d - b.d);
    const { key: u } = queue.shift();
    if (visited.has(u)) continue;
    visited.add(u);
    if (u === endSnap.key) break;

    for (const edge of adj.get(u) || []) {
      const alt = dist.get(u) + edge.weight;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, u);
        prevEdge.set(edge.to, edge.road);
        queue.push({ key: edge.to, d: alt });
      }
    }
  }

  if (!prev.has(endSnap.key) && startSnap.key !== endSnap.key) {
    throw new Error(
      'Selected start and end points are not connected along mapped OSM road geometry in this bounding area.'
    );
  }

  const pathCoords = [];
  const usedWayIds = new Set();
  const usedWayMap = new Map();
  let cur = endSnap.key;
  while (cur) {
    pathCoords.push(coordByKey.get(cur));
    const r = prevEdge.get(cur);
    if (r) {
      usedWayIds.add(r.osmId || r.roadKey);
      usedWayMap.set(r.osmId || r.roadKey, {
        properties: {
          osmId: r.osmId || r.roadKey,
          highway: r.roadClassification,
          ref: r.highwayRef,
          name: r.highwayName,
          lanes: r.lanes,
          maxspeed: parseNumericMaxspeed(r.rawTags?.maxspeed),
          divided: r.divided,
          oneway: r.oneway
        },
        geometry: r.geometry
      });
    }
    cur = prev.get(cur);
  }
  pathCoords.reverse();

  if (pathCoords.length < 2) {
    throw new Error('Connected road path is too short (<2 vertices) for corridor segmentation.');
  }

  const geometry = { type: 'LineString', coordinates: pathCoords };
  const slug = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Date.now().toString(36)}`;

  const corridor = await Corridor.create({
    name,
    slug,
    highwayRef: Array.from(usedWayMap.values()).find((w) => w.properties.ref)?.properties.ref || 'CUSTOM',
    stateRegion: 'Dynamic Explorer Corridor (India)',
    description: `Connectivity-validated custom corridor from ${startLabel} to ${endLabel}.`,
    provenanceMode: roadBundle.provenanceMode === 'REAL_DATA' ? 'REAL_DATA' : 'CACHED_REAL_DATA',
    bbox: [minLng, minLat, maxLng, maxLat],
    geometry,
    spatialContextCache: {
      retrievedAt: roadBundle.retrievedAt,
      provenanceMode: roadBundle.provenanceMode,
      osmFeatures: roadBundle.osmFeatures || {},
      waySegments: Array.from(usedWayMap.values())
    }
  });

  const analysis = await executeCorridorAnalysis(corridor._id, { actor });

  const dynamicDoc = await DynamicCorridor.create({
    name,
    corridorId: corridor._id,
    startCoordinate: startCoord,
    endCoordinate: endCoord,
    startLabel,
    endLabel,
    osmWayIds: Array.from(usedWayIds),
    connectivityVerified: true,
    totalLengthKm: analysis.corridor.totalLengthKm,
    coverageSummary: analysis.corridor.coverageSummary
  });

  await DatasetSource.create({
    sourceKey: `dyn_${slug}`,
    name: `Dynamic OSM Custom Corridor — ${name}`,
    category: 'road_network',
    corridorId: corridor._id,
    status: 'AVAILABLE',
    provenanceMode: corridor.provenanceMode,
    sourceUrlOrFile: roadBundle.sourceEndpoint || 'OpenStreetMap',
    accessDate: new Date(),
    licence: 'Open Database License (ODbL) 1.0',
    attribution: OSM_ATTRIBUTION,
    geographicalCoverage: `${startLabel} -> ${endLabel}`,
    completenessRatio: analysis.corridor.coverageSummary?.overallCompleteness || 0.45,
    recordCount: usedWayIds.size,
    processingMethod: 'Dijkstra road-network connectivity validation + 100m segmentation'
  });

  await AuditLog.create({
    eventType: 'DYNAMIC_CUSTOM_CORRIDOR_CREATED',
    actor,
    corridorId: corridor._id,
    summary: `Generated connectivity-validated custom corridor "${name}" (${analysis.corridor.totalLengthKm} km, ${analysis.segmentCount} segments)`
  });

  return {
    corridor: analysis.corridor,
    dynamicCorridor: dynamicDoc,
    segmentCount: analysis.segmentCount,
    summaryCounts: analysis.summaryCounts
  };
}

function tryLoadLocalOsmSnapshotForPoint([lng, lat], queryBbox) {
  const cachedDir = path.join(env.ROOT_DIR, 'datasets', 'cached');
  if (!fs.existsSync(cachedDir)) return null;

  const files = fs.readdirSync(cachedDir).filter((f) => f.endsWith('.osm.json'));
  for (const file of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(cachedDir, file), 'utf-8'));
      const b = data.bbox;
      if (!b || b.length !== 4) continue;
      if (lng >= b[0] - 0.005 && lng <= b[2] + 0.005 && lat >= b[1] - 0.005 && lat <= b[3] + 0.005) {
        if (Array.isArray(data.roads) && data.roads.length > 0) {
          return {
            retrievedAt: data.retrievedAt,
            sourceEndpoint: data.sourceEndpoint || `Local cached OSM (${file})`,
            attribution: data.attribution || OSM_ATTRIBUTION,
            provenanceMode: 'CACHED_REAL_DATA',
            bbox: queryBbox,
            rawElementCount: data.rawElementCount || data.roads.length,
            roads: data.roads,
            osmFeatures: data.osmFeatures || data.features || {}
          };
        }
        const f = data.features || {};
        const roads = (f.primaryHighways || []).map((w) => ({
          roadKey: w.properties?.osmId,
          osmId: w.properties?.osmId,
          highwayName: w.properties?.name || w.properties?.ref || 'Tamil Nadu Highway',
          highwayRef: w.properties?.ref || '',
          roadClassification: normalizeClass(w.properties?.highway || 'primary'),
          rawHighwayTag: w.properties?.highway || 'primary',
          oneway: w.properties?.oneway || null,
          divided: Boolean(w.properties?.divided),
          lanes: w.properties?.lanes || null,
          isRoundabout: Boolean(w.properties?.roundabout),
          curvatureDegPer100m: computeWayCurvatureDegPer100m(w.geometry?.coordinates || []),
          lengthMetres: roundTo(turf.length(w.geometry, { units: 'kilometers' }) * 1000, 1),
          geometry: w.geometry,
          rawTags: {
            ...w.properties,
            maxspeed: w.properties?.maxspeed != null ? String(w.properties.maxspeed) : null
          }
        }));
        return {
          retrievedAt: data.retrievedAt,
          sourceEndpoint: data.endpoint || `Local cached OSM (${file})`,
          attribution: data.attribution || OSM_ATTRIBUTION,
          provenanceMode: 'CACHED_REAL_DATA',
          bbox: queryBbox,
          rawElementCount: data.rawElementCount || roads.length,
          roads,
          osmFeatures: f
        };
      }
    } catch {
      // skip invalid file
    }
  }
  return null;
}

async function upsertRoadCache(cacheKey, centerCoord, bbox, radiusMetres, payload) {
  try {
    await RoadDataCache.findOneAndUpdate(
      { cacheKey },
      {
        $set: {
          cacheKey,
          center: { type: 'Point', coordinates: centerCoord },
          bbox,
          radiusMetres,
          sourceEndpoint: payload.sourceEndpoint || 'OpenStreetMap',
          provenanceMode: payload.provenanceMode === 'REAL_DATA' ? 'REAL_DATA' : 'CACHED_REAL_DATA',
          retrievedAt: new Date(payload.retrievedAt || Date.now()),
          expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
          roadCount: payload.roads?.length || 0,
          payload
        }
      },
      { upsert: true }
    );
  } catch {
    // Non-fatal cache write
  }
}

function normalizeClass(hw = 'primary') {
  const s = String(hw).replace('_link', '');
  if (['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service'].includes(s)) {
    return s;
  }
  if (s === 'motorway') return 'trunk';
  return 'primary';
}

function parseNumericMaxspeed(raw) {
  if (!raw) return null;
  const m = String(raw).match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

function computeWayCurvatureDegPer100m(coords = []) {
  if (!Array.isArray(coords) || coords.length < 3) return 0;
  let totalHeadingDelta = 0;
  let totalLenKm = 0;
  for (let i = 1; i < coords.length - 1; i++) {
    const b1 = turf.bearing(turf.point(coords[i - 1]), turf.point(coords[i]));
    const b2 = turf.bearing(turf.point(coords[i]), turf.point(coords[i + 1]));
    let diff = Math.abs(b2 - b1) % 360;
    if (diff > 180) diff = 360 - diff;
    totalHeadingDelta += diff;
  }
  totalLenKm = turf.length(turf.lineString(coords), { units: 'kilometers' });
  const len100m = Math.max(0.1, totalLenKm * 10);
  return roundTo(totalHeadingDelta / len100m, 1);
}
