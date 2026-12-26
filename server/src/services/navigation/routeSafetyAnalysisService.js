import axios from 'axios';
import fs from 'fs';
import path from 'path';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';
import { NavigationRoute, RoadDataCache, PostedSpeedLimit } from '../../models/index.js';
import { loadCountryPack } from '../../config/countryPack.js';
import { evaluateSafeSpeedBenchmark } from '../context/benchmarkService.js';
import { buildSegmentSpeedIntelligence } from '../v9/speedIntelligenceService.js';
import { computeSolarDaylightState, fetchRuralWeatherIntelligence, calculateStoppingSightDistance } from '../v9/nightSightService.js';
import { fetchChennaiIncidents, fetchTrafficFlowForPoint, getTrafficProviderStatus } from '../chennai/trafficProviderService.js';
import { buildTaggedTrafficProbe } from '../v11/navigation/trafficFreshnessService.js';
import {
  extractPhase2EnrichmentForRouteBbox,
  matchSliceToEnrichedRoad,
  computeDynamicSegmentBoundaries,
  buildStableRouteSegmentId,
  buildRouteSafetyComparisonMetrics,
  compareRouteAlternatives
} from '../v11/navigation/dynamicSegmentationAndAlternativesService.js';
import { HAZARD_PROVENANCE, canonicaliseHazardCategory } from '../v11/navigation/predictiveHazardAndGuidanceService.js';
import { roundTo, clamp } from '../../utils/stats.js';

// In-flight deduplication for concurrent Overpass tile fetches
const inFlightOverpassTiles = new Map();
let cachedLocalOsmIndex = null;

function loadLocalOsmDatasetIndex() {
  if (cachedLocalOsmIndex) return cachedLocalOsmIndex;
  const cacheDir = path.join(env.ROOT_DIR, 'datasets', 'cached');
  const entries = [];
  if (fs.existsSync(cacheDir)) {
    for (const file of fs.readdirSync(cacheDir)) {
      if (!file.endsWith('.osm.json')) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(cacheDir, file), 'utf8'));
        if (Array.isArray(raw.bbox) && raw.bbox.length === 4 && raw.features) {
          entries.push({
            file,
            bbox: raw.bbox, // [west, south, east, north]
            retrievedAt: raw.retrievedAt || null,
            features: raw.features
          });
        }
      } catch {
        // skip unreadable cache
      }
    }
  }
  cachedLocalOsmIndex = entries;
  return entries;
}

function queryLocalCachedOsmPoisForBbox([south, west, north, east]) {
  const datasets = loadLocalOsmDatasetIndex();
  const matchedElements = [];
  let matchedTimestamp = null;

  for (const ds of datasets) {
    const [dsW, dsS, dsE, dsN] = ds.bbox;
    const overlaps = !(east < dsW || west > dsE || north < dsS || south > dsN);
    if (!overlaps) continue;
    matchedTimestamp = matchedTimestamp || ds.retrievedAt;
    const f = ds.features || {};
    const addPts = (arr, tagObj) => {
      for (const item of arr || []) {
        const c = item.coordinates || item.location?.coordinates || item.center;
        if (!Array.isArray(c) || c.length < 2) continue;
        const [lon, lat] = c;
        if (lat >= south && lat <= north && lon >= west && lon <= east) {
          matchedElements.push({
            type: 'node',
            id: `local-${ds.file}-${item.id || `${lon.toFixed(5)}_${lat.toFixed(5)}`}`,
            lat,
            lon,
            tags: { ...tagObj, name: item.name || tagObj.name }
          });
        }
      }
    };
    addPts(f.schools, { amenity: 'school' });
    addPts(f.hospitals, { amenity: 'hospital' });
    addPts(f.busStops, { highway: 'bus_stop' });
    addPts(f.crossings, { highway: 'crossing' });
    addPts(f.speedBreakers, { traffic_calming: 'bump' });
    addPts(f.trafficSignals, { highway: 'traffic_signals' });
  }

  return matchedElements.length > 0 ? { elements: matchedElements, retrievedAt: matchedTimestamp } : null;
}

/**
 * PHASE 2 — DYNAMIC ROUTE SEGMENTATION, TILED CORRIDOR HAZARD DISCOVERY
 * AND 5-MODULE PS1 SAFETY ASSOCIATION ENGINE
 *
 * Works on ANY arbitrary connected road route from Phase 1 (e.g., Ambattur -> Tiruvallur,
 * Koliyanur -> Valavanur, SH-58) without hardcoding locations or fabricating POIs.
 */

const OVERPASS_MIRRORS = Array.from(
  new Set([env.OVERPASS_API_URL, 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'])
);

function buildBoundedCorridorPoiQuery([south, west, north, east]) {
  return `
[out:json][timeout:14];
(
  node["amenity"~"school|college|hospital|clinic"](${south},${west},${north},${east});
  way["amenity"~"school|college|hospital|clinic"](${south},${west},${north},${east});
  node["highway"~"bus_stop|crossing|traffic_signals"](${south},${west},${north},${east});
  node["traffic_calming"](${south},${west},${north},${east});
  node["place"~"village|hamlet|town"](${south},${west},${north},${east});
  way["highway"~"motorway|trunk|primary|secondary|tertiary"]["maxspeed"](${south},${west},${north},${east});
  way["highway"~"motorway|trunk|primary|secondary|tertiary"]["lit"](${south},${west},${north},${east});
);
out center 250;
`.trim();
}

async function fetchTiledRouteCorridorPois(routeLine, totalDistKm) {
  // Phase 0 Perf Optimisation: Parallel tile cache lookup + bounded concurrent Overpass fetch
  // with a strict 6.5s overall budget so throttled mirrors never stall route creation for 15s+.
  const tileCount = Math.min(3, Math.max(1, Math.ceil(totalDistKm / 12)));
  const OVERPASS_TOTAL_BUDGET_MS = 6500;
  const startedAt = Date.now();
  const pois = {
    schools: [],
    hospitals: [],
    busStops: [],
    crossings: [],
    speedBreakers: [],
    trafficSignals: [],
    settlements: [],
    taggedWays: []
  };
  let tilesQueried = tileCount;
  let tilesSucceeded = 0;
  let cacheHits = 0;
  let localDatasetHits = 0;
  let oldestCacheTimestamp = null;
  const seenIds = new Set();

  const tileSpecs = Array.from({ length: tileCount }, (_, t) => {
    const frac = tileCount === 1 ? 0.5 : (t + 0.5) / tileCount;
    const centerPt = turf.along(routeLine, totalDistKm * frac, { units: 'kilometers' });
    const [lng, lat] = centerPt.geometry.coordinates;
    const dLat = 0.018;
    const dLng = 0.02;
    const bbox = [roundTo(lat - dLat, 3), roundTo(lng - dLng, 3), roundTo(lat + dLat, 3), roundTo(lng + dLng, 3)];
    return { lng, lat, bbox, cacheKey: `navpoi_${bbox.join('_')}` };
  });

  // 1. Batch cache lookup in a single MongoDB $in query
  const cachedDocs = await RoadDataCache.find({
    cacheKey: { $in: tileSpecs.map((s) => s.cacheKey) },
    expiresAt: { $gt: new Date() }
  })
    .lean()
    .catch(() => []);
  const cachedByKey = new Map(cachedDocs.map((d) => [d.cacheKey, d]));

  const tileElementLists = await Promise.all(
    tileSpecs.map(async (spec) => {
      const cached = cachedByKey.get(spec.cacheKey);
      if (cached?.payload?.elements) {
        cacheHits += 1;
        tilesSucceeded += 1;
        if (cached.retrievedAt && !oldestCacheTimestamp) {
          oldestCacheTimestamp = new Date(cached.retrievedAt).toISOString();
        }
        return cached.payload.elements;
      }

      if (inFlightOverpassTiles.has(spec.cacheKey)) {
        const shared = await inFlightOverpassTiles.get(spec.cacheKey);
        if (Array.isArray(shared)) {
          tilesSucceeded += 1;
          return shared;
        }
      }

      const fetchPromise = (async () => {
        const remainingBudget = OVERPASS_TOTAL_BUDGET_MS - (Date.now() - startedAt);
        if (remainingBudget < 800) return null;

        const q = buildBoundedCorridorPoiQuery(spec.bbox);
        for (const mirror of OVERPASS_MIRRORS.slice(0, 2)) {
          const left = OVERPASS_TOTAL_BUDGET_MS - (Date.now() - startedAt);
          if (left < 600) break;
          try {
            const res = await axios.post(mirror, `data=${encodeURIComponent(q)}`, {
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'User-Agent': 'SpeedTwin-V10-RouteSafety/10.0'
              },
              timeout: Math.min(3800, left)
            });
            if (Array.isArray(res.data?.elements)) {
              RoadDataCache.findOneAndUpdate(
                { cacheKey: spec.cacheKey },
                {
                  $set: {
                    cacheKey: spec.cacheKey,
                    center: { type: 'Point', coordinates: [spec.lng, spec.lat] },
                    radiusMetres: 2000,
                    bbox: [spec.bbox[1], spec.bbox[0], spec.bbox[3], spec.bbox[2]],
                    sourceEndpoint: mirror,
                    payload: { elements: res.data.elements },
                    retrievedAt: new Date(),
                    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
                  }
                },
                { upsert: true }
              ).catch(() => {});
              return res.data.elements;
            }
          } catch {
            // try next mirror within remaining budget
          }
        }
        return null;
      })();

      inFlightOverpassTiles.set(spec.cacheKey, fetchPromise);
      let liveElements = null;
      try {
        liveElements = await fetchPromise;
      } finally {
        inFlightOverpassTiles.delete(spec.cacheKey);
      }

      if (Array.isArray(liveElements)) {
        tilesSucceeded += 1;
        return liveElements;
      }

      // Permitted local cached real OSM dataset fallback (zero fabrication; strict bbox match)
      const localMatch = queryLocalCachedOsmPoisForBbox(spec.bbox);
      if (localMatch?.elements?.length) {
        localDatasetHits += 1;
        tilesSucceeded += 1;
        if (localMatch.retrievedAt && !oldestCacheTimestamp) {
          oldestCacheTimestamp = localMatch.retrievedAt;
        }
        return localMatch.elements;
      }
      return null;
    })
  );

  for (const elements of tileElementLists) {
    if (!Array.isArray(elements)) continue;
    for (const el of elements) {
      const uid = `${el.type}/${el.id}`;
      if (seenIds.has(uid)) continue;
      seenIds.add(uid);
      const tags = el.tags || {};
      const latVal = el.lat ?? el.center?.lat;
      const lonVal = el.lon ?? el.center?.lon;
      if (latVal == null || lonVal == null) continue;
      const coord = [Number(lonVal), Number(latVal)];

      if (['school', 'college'].includes(tags.amenity)) {
        pois.schools.push({ id: uid, name: tags.name || 'Mapped School/College', coordinates: coord });
      } else if (['hospital', 'clinic'].includes(tags.amenity)) {
        pois.hospitals.push({ id: uid, name: tags.name || 'Mapped Hospital/Clinic', coordinates: coord });
      } else if (tags.highway === 'bus_stop') {
        pois.busStops.push({ id: uid, name: tags.name || 'Mapped Bus Stop', coordinates: coord });
      } else if (tags.highway === 'crossing') {
        pois.crossings.push({ id: uid, name: 'Pedestrian Crossing', coordinates: coord });
      } else if (tags.traffic_calming) {
        pois.speedBreakers.push({ id: uid, name: `Speed Calming (${tags.traffic_calming})`, coordinates: coord });
      } else if (tags.highway === 'traffic_signals') {
        pois.trafficSignals.push({ id: uid, name: tags.name || 'Traffic Signal', coordinates: coord });
      } else if (['village', 'hamlet', 'town'].includes(tags.place)) {
        pois.settlements.push({ id: uid, name: tags.name || tags.place, placeType: tags.place, coordinates: coord });
      }
      if (el.type === 'way' && (tags.maxspeed || tags.lit)) {
        const m = tags.maxspeed ? String(tags.maxspeed).match(/(\d+)/) : null;
        pois.taggedWays.push({
          id: uid,
          name: tags.name || '',
          highway: tags.highway || 'primary',
          maxspeedKmh: m ? Number(m[1]) : null,
          lit: tags.lit || null,
          lanes: tags.lanes ? Number(tags.lanes) : null,
          surface: tags.surface || null,
          coordinates: coord
        });
      }
    }
  }

  return {
    pois,
    telemetry: {
      tilesQueried,
      tilesSucceeded,
      cacheHits,
      localDatasetHits,
      cacheTimestamp: oldestCacheTimestamp,
      poiCoverageStatus:
        tilesSucceeded === 0
          ? 'OSM_OVERPASS_UNAVAILABLE_GEOMETRY_ONLY'
          : localDatasetHits > 0 && localDatasetHits === tilesSucceeded
            ? 'LOCAL_CACHED_OSM_CORRIDOR_FALLBACK'
            : 'OSM_CORRIDOR_RETRIEVED'
    }
  };
}

function computePolylineCurvature(coords = []) {
  if (!Array.isArray(coords) || coords.length < 3) return { deflectionDegPer100m: 0, estimatedRadiusM: null };
  let totalDeflection = 0;
  let totalLenM = 0;

  for (let i = 1; i < coords.length - 1; i++) {
    const p0 = turf.point(coords[i - 1]);
    const p1 = turf.point(coords[i]);
    const p2 = turf.point(coords[i + 1]);
    const d1 = turf.distance(p0, p1, { units: 'kilometers' }) * 1000;
    const d2 = turf.distance(p1, p2, { units: 'kilometers' }) * 1000;
    totalLenM += d1;
    if (i === coords.length - 2) totalLenM += d2;
    if (d1 < 4 || d2 < 4) continue;
    const b1 = turf.bearing(p0, p1);
    const b2 = turf.bearing(p1, p2);
    let diff = Math.abs(b2 - b1) % 360;
    if (diff > 180) diff = 360 - diff;
    totalDeflection += diff;
  }

  const lenSafe = Math.max(50, totalLenM);
  const degPer100m = roundTo((totalDeflection / lenSafe) * 100, 1);
  const thetaRad = (totalDeflection * Math.PI) / 180;
  const estR = thetaRad > 0.12 ? roundTo(lenSafe / thetaRad, 0) : null;
  return { deflectionDegPer100m: degPer100m, estimatedRadiusM: estR };
}

/**
 * Analyses a persisted NavigationRoute into dynamically segmented directional safety segments
 * (distance + context boundaries + Phase 2 cached OSM enrichment), route-relative hazards with
 * provenance, continuous safety zones, optional live incidents, and normalized alternative comparison.
 */
export async function analyseNavigationRouteSafety(routeId, { skipOverpass = false, skipWeather = false, skipIncidents = false, skipTraffic = false } = {}) {
  const analysisStartMs = Date.now();
  const routeDoc = await NavigationRoute.findOne({ routeId });
  if (!routeDoc) {
    const err = new Error(`NavigationRoute "${routeId}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const coords = routeDoc.geometry?.coordinates || [];
  if (coords.length < 2) {
    const err = new Error('NavigationRoute lacks valid connected LineString coordinates.');
    err.statusCode = 400;
    throw err;
  }

  const routeLine = turf.lineString(coords);
  const totalKm = Math.max(0.1, turf.length(routeLine, { units: 'kilometers' }));
  const totalM = Math.round(totalKm * 1000);
  const midPt = turf.along(routeLine, totalKm / 2, { units: 'kilometers' }).geometry.coordinates;
  const routeBbox = Array.isArray(routeDoc.bbox) && routeDoc.bbox.length === 4 ? routeDoc.bbox : turf.bbox(routeLine);

  // 1. Load permitted Phase 2 cached OSM enrichment (zero external network latency!)
  const phase2Enrichment = extractPhase2EnrichmentForRouteBbox(routeBbox);
  const hasFullLocalPhase2Enrichment = phase2Enrichment.matchedDatasets.length > 0;

  // 2. Fetch environmental context, bounded corridor POIs, and optional route-bbox incidents in parallel
  const solar = computeSolarDaylightState({ latitude: midPt[1], longitude: midPt[0] });
  const trafficStatus = getTrafficProviderStatus();

  const withBudget = (promise, ms, fallback) =>
    Promise.race([
      promise.catch(() => fallback),
      new Promise((resolve) => setTimeout(() => resolve(fallback), ms))
    ]);

  // Phase 3.5: Sample 1 probe for short routes (<= 12 km), up to 3 spatially spaced probes for long inter-city routes
  const probeFractions = totalKm > 12 ? [0.2, 0.5, 0.8] : [0.5];
  const probePoints = probeFractions.map((frac) => {
    const p = turf.along(routeLine, totalKm * frac, { units: 'kilometers' }).geometry.coordinates;
    const pAhead = turf.along(routeLine, Math.min(totalKm, totalKm * frac + 0.05), { units: 'kilometers' }).geometry.coordinates;
    const dirDeg = roundTo((turf.bearing(turf.point(p), turf.point(pAhead)) + 360) % 360, 1);
    return { frac, coord: p, dirDeg };
  });

  const [weather, poiBundle, incidentsBundle, trafficFlowSnapshots, verifiedLimits] = await Promise.all([
    skipWeather
      ? Promise.resolve({ available: false, status: 'SKIPPED' })
      : withBudget(fetchRuralWeatherIntelligence({ latitude: midPt[1], longitude: midPt[0] }), 3500, { available: false, status: 'TIMEOUT_SKIPPED' }),
    skipOverpass || hasFullLocalPhase2Enrichment
      ? Promise.resolve({
          pois: { schools: [], hospitals: [], busStops: [], crossings: [], speedBreakers: [], trafficSignals: [], settlements: [], taggedWays: [] },
          telemetry: {
            tilesQueried: 0,
            tilesSucceeded: hasFullLocalPhase2Enrichment ? 1 : 0,
            cacheHits: hasFullLocalPhase2Enrichment ? 1 : 0,
            localDatasetHits: hasFullLocalPhase2Enrichment ? 1 : 0,
            cacheTimestamp: phase2Enrichment.retrievedAt || null,
            poiCoverageStatus: hasFullLocalPhase2Enrichment ? 'LOCAL_PHASE2_OSM_V06_ENRICHMENT' : 'SKIPPED_GEOMETRY_ONLY'
          }
        })
      : fetchTiledRouteCorridorPois(routeLine, totalKm),
    !skipIncidents && !skipOverpass && trafficStatus.tomtomConfigured
      ? withBudget(fetchChennaiIncidents({ bbox: routeBbox }), 3500, { incidents: [], providerRefreshStatus: 'TIMEOUT_FALLBACK' })
      : Promise.resolve({ incidents: [], providerRefreshStatus: skipIncidents || skipOverpass ? 'SKIPPED' : 'API_KEY_NOT_CONFIGURED' }),
    !skipTraffic && !skipOverpass && trafficStatus.configured
      ? Promise.all(
          probePoints.map(async (pp) => {
            const rawFlow = await withBudget(
              fetchTrafficFlowForPoint({ lat: pp.coord[1], lng: pp.coord[0], roadName: routeDoc.origin?.label || 'Route Probe' }),
              3000,
              { available: false, status: 'TIMEOUT_UNAVAILABLE', currentSpeedKmh: null }
            );
            return buildTaggedTrafficProbe({
              flow: rawFlow,
              probeCoordinate: pp.coord,
              roadName: routeDoc.origin?.label || null,
              directionDeg: pp.dirDeg
            });
          })
        )
      : Promise.resolve([
          buildTaggedTrafficProbe({
            flow: { available: false, status: skipTraffic || skipOverpass ? 'SKIPPED' : 'API_KEY_NOT_CONFIGURED', currentSpeedKmh: null },
            probeCoordinate: midPt
          })
        ]),
    PostedSpeedLimit.find({
      provenanceClass: { $in: ['AUTHORITY_VERIFIED_LIMIT', 'FIELD_VERIFIED_LIMIT'] }
    })
      .lean()
      .catch(() => [])
  ]);

  const trafficFlowSnapshot =
    trafficFlowSnapshots.find((s) => s.available) || trafficFlowSnapshots[0] || null;

  const { pois, telemetry: poiTelemetry } = poiBundle;
  const countryPack = loadCountryPack('india');

  // Merge Phase 2 cached OSM POIs cleanly without duplicating IDs
  const mergeUniquePois = (target, extras, fallbackName) => {
    const seen = new Set(target.map((x) => `${Number(x.coordinates?.[0] || 0).toFixed(4)}_${Number(x.coordinates?.[1] || 0).toFixed(4)}`));
    for (const ex of extras || []) {
      const c = ex.coordinates || ex.location?.coordinates;
      if (!Array.isArray(c) || c.length < 2) continue;
      const key = `${Number(c[0]).toFixed(4)}_${Number(c[1]).toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      target.push({
        id: ex.osmId || ex.id || `p2-${key}`,
        name: ex.name || fallbackName,
        coordinates: c,
        fromPhase2Enrichment: true
      });
    }
  };

  mergeUniquePois(pois.schools, phase2Enrichment.pois.schools, 'Mapped School');
  mergeUniquePois(pois.hospitals, phase2Enrichment.pois.hospitals, 'Mapped Hospital');
  mergeUniquePois(pois.busStops, phase2Enrichment.pois.busStops, 'Mapped Bus Stop');
  mergeUniquePois(pois.crossings, phase2Enrichment.pois.crossings, 'Pedestrian Crossing');
  mergeUniquePois(pois.speedBreakers, phase2Enrichment.pois.trafficCalming, 'Traffic Calming / Speed Breaker');
  mergeUniquePois(pois.settlements, phase2Enrichment.pois.villagesAndHamlets, 'Rural Village / Hamlet');
  const residentialAreas = [];
  mergeUniquePois(residentialAreas, phase2Enrichment.pois.residentialAreas, 'Residential Area');
  const roundabouts = [];
  mergeUniquePois(roundabouts, phase2Enrichment.pois.roundabouts, 'Roundabout');

  // Project all discovered POIs onto the routed LineString to get exact distanceAlongRouteM & lateralOffsetM
  const projectedHazards = [];
  const projectList = (items, hazardType, severity, baseTitleEn, baseTitleTa, maxLatM, entryRadiusM = 40) => {
    for (const item of items) {
      try {
        const pt = turf.point(item.coordinates);
        const snap = turf.nearestPointOnLine(routeLine, pt, { units: 'kilometers' });
        const latM = Math.round((snap.properties?.dist || 0) * 1000);
        if (latM > maxLatM) continue;
        const alongM = Math.round((snap.properties?.location || 0) * 1000);

        // Parallel-Road / Entrance Access Uncertainty Rule:
        // Never assert direct school entrance if POI sits > 35m off route centerline!
        const accessConnectivityStatus =
          latM <= 35 ? 'DIRECT_FRONTAGE_CANDIDATE' : 'SEPARATE_ROAD_ACCESS_UNCERTAIN';
        const canonicalCat = canonicaliseHazardCategory(hazardType);
        const qualifiedEn =
          (hazardType === 'SCHOOL_ZONE' || canonicalCat === 'SCHOOL_PROXIMITY') && accessConnectivityStatus === 'SEPARATE_ROAD_ACCESS_UNCERTAIN'
            ? `School nearby (${item.name}, ${latM}m off route — entrance road unverified)`
            : `${baseTitleEn}: ${item.name}`;

        projectedHazards.push({
          hazardId: `HZ-${hazardType}-${alongM}-${projectedHazards.length + 1}`,
          hazardType,
          hazardCategory: canonicalCat,
          severity,
          name: item.name,
          titleEn: qualifiedEn,
          titleTa: baseTitleTa,
          coordinates: item.coordinates,
          snappedRouteCoordinate: snap.geometry.coordinates,
          distanceAlongRouteM: alongM,
          entryDistanceM: Math.max(0, alongM - entryRadiusM),
          exitDistanceM: Math.min(totalM, alongM + entryRadiusM),
          lateralOffsetM: latM,
          accessConnectivityStatus,
          verificationStatus: HAZARD_PROVENANCE.MAPPED_HAZARD,
          dataSource: item.fromPhase2Enrichment ? 'OpenStreetMap API v0.6 Cached Enrichment (ODbL 1.0)' : 'OpenStreetMap (ODbL 1.0)',
          evidenceQuality: accessConnectivityStatus === 'DIRECT_FRONTAGE_CANDIDATE' ? 'OSM_MAPPED_PROXIMAL' : 'OSM_OFFSET_UNCERTAIN'
        });
      } catch {
        // ignore geometry edge case
      }
    }
  };

  projectList(pois.schools, 'SCHOOL_ZONE', 'HIGH', 'Mapped School Proximity', 'முன்னால் பள்ளிப் பகுதி உள்ளது. பாதசாரிகளைக் கவனிக்கவும்.', 130, 80);
  projectList(pois.hospitals, 'HOSPITAL_ZONE', 'HIGH', 'Mapped Hospital Area', 'முன்னால் மருத்துவமனை பகுதி உள்ளது. கவனமாகச் செல்லவும்.', 130, 70);
  projectList(pois.settlements, 'VILLAGE_SETTLEMENT', 'MEDIUM', 'Village Entrance / Settlement', 'முன்னால் கிராம நுழைவுப் பகுதி உள்ளது.', 350, 120);
  projectList(residentialAreas, 'RESIDENTIAL_AREA', 'MEDIUM', 'Residential Area', 'முன்னால் குடியிருப்புப் பகுதி உள்ளது.', 180, 90);
  projectList(pois.crossings, 'PEDESTRIAN_CROSSING', 'MEDIUM', 'Mapped Pedestrian Crossing', 'முன்னால் பாதசாரி கடப்பு உள்ளது.', 45, 30);
  projectList(pois.speedBreakers, 'SPEED_BREAKER', 'MEDIUM', 'Mapped Speed Breaker', 'முன்னால் வேகத்தடை உள்ளது.', 40, 25);
  projectList(roundabouts, 'ROUNDABOUT', 'MEDIUM', 'Mapped Roundabout', 'முன்னால் ரவுண்டானா உள்ளது.', 65, 45);
  projectList(pois.busStops, 'BUS_STOP', 'INFO', 'Mapped Bus Stop', 'முன்னால் பேருந்து நிறுத்தம் உள்ளது.', 50, 35);
  projectList(pois.trafficSignals, 'TRAFFIC_SIGNAL', 'INFO', 'Mapped Traffic Signal (Live phase unavailable)', 'முன்னால் போக்குவரத்து சிக்னல் உள்ளது.', 45, 35);

  // Project live TomTom / reported traffic incidents strictly near route centreline (<= 55m)
  const routeIncidents = [];
  for (const inc of incidentsBundle?.incidents || []) {
    const c = inc.location?.coordinates;
    if (!Array.isArray(c) || c.length < 2) continue;
    try {
      const snap = turf.nearestPointOnLine(routeLine, turf.point(c), { units: 'kilometers' });
      const latM = Math.round((snap.properties?.dist || 0) * 1000);
      if (latM > 55) continue;
      const alongM = Math.round((snap.properties?.location || 0) * 1000);
      const hType =
        inc.incidentType === 'ROAD_CLOSURE'
          ? 'ROAD_CLOSURE'
          : inc.incidentType === 'ROADWORKS'
            ? 'ROADWORKS'
            : 'REPORTED_TRAFFIC_INCIDENT';
      const prov =
        inc.sourceType === 'PROVIDER_TOMTOM_V5'
          ? HAZARD_PROVENANCE.LIVE_PROVIDER_INCIDENT
          : HAZARD_PROVENANCE.USER_REPORTED_HAZARD;
      const incHazard = {
        hazardId: `HZ-INC-${alongM}-${routeIncidents.length + 1}`,
        hazardType: hType,
        hazardCategory: hType,
        severity: inc.severity === 'CRITICAL' || inc.severity === 'MAJOR' || hType === 'ROAD_CLOSURE' ? 'HIGH' : 'MEDIUM',
        name: inc.title || hType.replace(/_/g, ' '),
        titleEn: `${inc.title || hType.replace(/_/g, ' ')} (${prov})`,
        titleTa: hType === 'ROAD_CLOSURE' ? 'முன்னால் சாலை மூடப்பட்டுள்ளது.' : 'முன்னால் போக்குவரத்து இடையூறு அறிவிக்கப்பட்டுள்ளது.',
        coordinates: c,
        snappedRouteCoordinate: snap.geometry.coordinates,
        distanceAlongRouteM: alongM,
        entryDistanceM: Math.max(0, alongM - 60),
        exitDistanceM: Math.min(totalM, alongM + 60),
        lateralOffsetM: latM,
        accessConnectivityStatus: 'DIRECT_ON_ROUTE',
        sourceType: inc.sourceType,
        verificationStatus: prov,
        dataSource: inc.sourceType || 'Traffic Incident Feed',
        evidenceQuality: 'LIVE_INCIDENT_REPORTED'
      };
      routeIncidents.push(incHazard);
      projectedHazards.push(incHazard);
    } catch {
      // ignore invalid incident geometry
    }
  }

  // Project turn instructions representing major junctions along the route
  for (const ins of routeDoc.instructions || []) {
    if (['TURN_LEFT', 'TURN_RIGHT', 'ROUNDABOUT_ENTER', 'SHARP_LEFT', 'SHARP_RIGHT'].includes(String(ins.maneuverType || '').toUpperCase())) {
      const offM = Number(ins.routeOffsetMetres || 0);
      const hType = ins.maneuverType === 'ROUNDABOUT_ENTER' ? 'ROUNDABOUT' : 'ROUTE_JUNCTION_TURN';
      projectedHazards.push({
        hazardId: `HZ-JUNCTION-${offM}-${ins.index}`,
        hazardType: hType,
        hazardCategory: canonicaliseHazardCategory(hType),
        severity: 'MEDIUM',
        name: ins.roadName || ins.maneuverType,
        titleEn: `Junction / Turn Ahead: ${ins.text}`,
        titleTa: 'முன்னால் முக்கிய சாலை சந்திப்பு உள்ளது. கவனமாகச் செல்லவும்.',
        coordinates: ins.location,
        snappedRouteCoordinate: ins.location,
        distanceAlongRouteM: offM,
        entryDistanceM: Math.max(0, offM - 45),
        exitDistanceM: Math.min(totalM, offM + 45),
        lateralOffsetM: 0,
        accessConnectivityStatus: 'DIRECT_ON_ROUTE',
        verificationStatus: HAZARD_PROVENANCE.MAPPED_HAZARD,
        dataSource: routeDoc.provider,
        evidenceQuality: 'ROUTING_MANEUVER_CONFIRMED'
      });
    }
  }

  // 3. Dynamic Road Segmentation (Context Boundaries + Distance Caps, preserving short hazards)
  const dynamicIntervals = computeDynamicSegmentBoundaries({
    totalDistanceM: totalM,
    projectedHazards,
    instructions: routeDoc.instructions || []
  });

  // Build connected directional safety segments
  const safetySegments = [];
  for (let i = 0; i < dynamicIntervals.length; i++) {
    const iv = dynamicIntervals[i];
    const startKm = roundTo(iv.cumulativeStartM / 1000, 3);
    const endKm = roundTo(iv.cumulativeEndM / 1000, 3);
    if (endKm - startKm < 0.015) continue;

    let sliceCoords = [];
    try {
      const sliced = turf.lineSliceAlong(routeLine, startKm, endKm, { units: 'kilometers' });
      sliceCoords = sliced.geometry.coordinates;
    } catch {
      continue;
    }
    if (sliceCoords.length < 2) continue;

    const startM = iv.cumulativeStartM;
    const endM = iv.cumulativeEndM;
    const lenM = Math.max(15, endM - startM);
    const midCoord = sliceCoords[Math.floor(sliceCoords.length / 2)];
    const bearingDeg = roundTo((turf.bearing(turf.point(sliceCoords[0]), turf.point(sliceCoords[sliceCoords.length - 1])) + 360) % 360, 1);
    const { deflectionDegPer100m, estimatedRadiusM } = computePolylineCurvature(sliceCoords);

    // Match hazards, Overpass tagged ways, and Phase 2 cached enrichment road attributes
    const segHazards = projectedHazards.filter((h) => h.distanceAlongRouteM >= startM && h.distanceAlongRouteM <= endM);
    const nearTag = pois.taggedWays.find((w) => {
      const dM = turf.distance(turf.point(midCoord), turf.point(w.coordinates), { units: 'kilometers' }) * 1000;
      return dM <= 220;
    });
    const enrichedRoad = matchSliceToEnrichedRoad(sliceCoords, phase2Enrichment.roads);

    const contexts = [];
    if (segHazards.some((h) => ['SCHOOL_ZONE', 'SCHOOL_PROXIMITY', 'SCHOOL_CROSSING'].includes(h.hazardType))) contexts.push('school_zone');
    if (segHazards.some((h) => ['HOSPITAL_ZONE', 'HOSPITAL_ENTRANCE'].includes(h.hazardType))) contexts.push('hospital_zone');
    if (segHazards.some((h) => ['VILLAGE_SETTLEMENT', 'VILLAGE_ENTRANCE', 'RESIDENTIAL_AREA'].includes(h.hazardType))) contexts.push('village_entrance');
    if (deflectionDegPer100m >= 18) contexts.push('sharp_curve');
    if (segHazards.some((h) => ['ROUTE_JUNCTION_TURN', 'MAJOR_JUNCTION', 'ROUNDABOUT', 'TRAFFIC_SIGNAL'].includes(h.hazardType))) contexts.push('junction');
    if (contexts.length === 0) contexts.push('open_undivided_highway');

    // Add sharp curve / narrow road / bridge as explicit route hazards
    if (deflectionDegPer100m >= 18) {
      const curveHz = {
        hazardId: `HZ-CURVE-${startM}-${i}`,
        hazardType: 'SHARP_CURVE',
        hazardCategory: 'SHARP_CURVE_CANDIDATE',
        severity: deflectionDegPer100m >= 40 ? 'HIGH' : 'MEDIUM',
        name: `Horizontal Curve (${deflectionDegPer100m}°/100m)`,
        titleEn: `Sharp Curve Ahead (${deflectionDegPer100m}°/100m${estimatedRadiusM ? `, est. R≈${estimatedRadiusM}m` : ''})`,
        titleTa: 'முன்னால் கூர்மையான வளைவு உள்ளது. கவனமாகச் செல்லவும்.',
        coordinates: midCoord,
        snappedRouteCoordinate: midCoord,
        distanceAlongRouteM: Math.round((startM + endM) / 2),
        entryDistanceM: startM,
        exitDistanceM: endM,
        lateralOffsetM: 0,
        accessConnectivityStatus: 'DIRECT_ON_ROUTE',
        verificationStatus: HAZARD_PROVENANCE.MODEL_DERIVED_HAZARD,
        dataSource: 'Route Polyline Curvature Analysis',
        evidenceQuality: 'ROUTE_GEOMETRY_DERIVED'
      };
      projectedHazards.push(curveHz);
      segHazards.push(curveHz);
    }
    if (enrichedRoad?.widthMetres != null && enrichedRoad.widthMetres < 5.5) {
      const narrowHz = {
        hazardId: `HZ-NARROW-${startM}-${i}`,
        hazardType: 'NARROW_ROAD',
        hazardCategory: 'NARROW_ROAD',
        severity: 'MEDIUM',
        name: `Narrow Road (${enrichedRoad.widthMetres}m)`,
        titleEn: `Narrow Road Candidate (${enrichedRoad.widthMetres}m mapped width)`,
        titleTa: 'முன்னால் குறுகிய சாலை உள்ளது. எதிர் வாகனங்களைக் கவனிக்கவும்.',
        coordinates: midCoord,
        snappedRouteCoordinate: midCoord,
        distanceAlongRouteM: startM,
        entryDistanceM: startM,
        exitDistanceM: endM,
        lateralOffsetM: 0,
        accessConnectivityStatus: 'DIRECT_ON_ROUTE',
        verificationStatus: HAZARD_PROVENANCE.MAPPED_HAZARD,
        dataSource: 'OpenStreetMap API v0.6 Cached Enrichment (ODbL 1.0)',
        evidenceQuality: 'OSM_MAPPED_PROXIMAL'
      };
      projectedHazards.push(narrowHz);
      segHazards.push(narrowHz);
    }

    const roadClass = enrichedRoad?.highway || nearTag?.highway || 'primary';
    const roadName = enrichedRoad?.name || nearTag?.name || enrichedRoad?.ref || `${roadClass.toUpperCase()} Highway`;
    const roadRef = enrichedRoad?.ref || null;
    const mappedMaxspeed = enrichedRoad?.maxspeedKmh ?? nearTag?.maxspeedKmh ?? null;
    const laneCount = enrichedRoad?.lanes ?? nearTag?.lanes ?? null;
    const surfaceType = enrichedRoad?.surface || nearTag?.surface || 'UNKNOWN';
    const litTag = enrichedRoad?.lit || nearTag?.lit || null;
    const medianStatus =
      enrichedRoad?.divider === 'yes' || enrichedRoad?.oneway === 'yes'
        ? 'YES'
        : 'UNKNOWN';

    const segCode = `${routeDoc.routeId.slice(-6)}-R${String(i + 1).padStart(3, '0')}`;
    const stableSegmentId = buildStableRouteSegmentId({
      routeId: routeDoc.routeId,
      startCoord: sliceCoords[0],
      endCoord: sliceCoords[sliceCoords.length - 1],
      cumulativeStartM: startM,
      cumulativeEndM: endM,
      travelDirection: 'FORWARD'
    });

    const knownAttrCount = [
      Boolean(roadClass),
      laneCount != null,
      surfaceType !== 'UNKNOWN',
      mappedMaxspeed != null,
      medianStatus !== 'UNKNOWN',
      litTag != null,
      enrichedRoad?.widthMetres != null
    ].filter(Boolean).length;
    const segCompleteness = roundTo(clamp(0.28 + (knownAttrCount / 7) * 0.55, 0.28, 0.88), 2);

    const syntheticSegObj = {
      segmentCode: segCode,
      roadClassification: roadClass,
      primaryContext: contexts[0],
      contexts,
      infrastructure: {
        postedSpeedKmh: mappedMaxspeed,
        laneCount,
        widthMetres: enrichedRoad?.widthMetres ?? null,
        surfaceType,
        medianAvailable: medianStatus,
        pavedShoulder: 'UNKNOWN',
        pedestrianSeparation: 'UNKNOWN'
      },
      contextualFeatures: {
        curvatureDegPer100m: deflectionDegPer100m,
        estimatedCurveRadiusM: estimatedRadiusM,
        junctionCount75m: segHazards.filter((h) => ['ROUTE_JUNCTION_TURN', 'MAJOR_JUNCTION', 'ROUNDABOUT'].includes(h.hazardType)).length,
        busStopCount120m: segHazards.filter((h) => h.hazardType === 'BUS_STOP').length,
        crossingCount120m: segHazards.filter((h) => h.hazardType === 'PEDESTRIAN_CROSSING').length,
        nearestSchoolName: segHazards.find((h) => h.hazardType === 'SCHOOL_ZONE')?.name || null,
        nearestSchoolDistM: segHazards.find((h) => h.hazardType === 'SCHOOL_ZONE')?.lateralOffsetM ?? null,
        serviceRoadConnection: Boolean(enrichedRoad?.serviceRoad)
      },
      quickSummary: {
        evidenceCompleteness: segCompleteness,
        confidenceScore: segCompleteness
      }
    };

    syntheticSegObj.benchmark = evaluateSafeSpeedBenchmark(syntheticSegObj, countryPack);
    const lightingStatus =
      litTag === 'yes' ? 'LIGHTING_CONFIRMED' : litTag === 'no' ? 'UNLIT_CONFIRMED' : 'LIGHTING_UNKNOWN';
    const nightScore =
      (contexts.includes('sharp_curve') ? 26 : 0) +
      (contexts.includes('school_zone') || contexts.includes('village_entrance') ? 24 : 0) +
      (contexts.includes('junction') ? 18 : 0) +
      (lightingStatus === 'UNLIT_CONFIRMED' ? 16 : 0);

    // Match verified posted speed limit by OSM way key or road name/ref (zero DB query inside loop!)
    const matchedVerifiedLimit = (verifiedLimits || []).find((vl) => {
      if (enrichedRoad?.osmId && vl.roadKey === enrichedRoad.osmId) return true;
      if (nearTag?.id && vl.roadKey === nearTag.id) return true;
      if (vl.roadKey && segCode && vl.roadKey === segCode) return true;
      if (vl.roadName && roadName && String(vl.roadName).toLowerCase() === String(roadName).toLowerCase()) return true;
      if (vl.location?.coordinates?.length === 2) {
        const dM = turf.distance(turf.point(midCoord), turf.point(vl.location.coordinates), { units: 'kilometers' }) * 1000;
        if (dM <= 120) return true;
      }
      return false;
    }) || null;

    const speedIntel = await buildSegmentSpeedIntelligence({
      segment: syntheticSegObj,
      liveTraffic: trafficFlowSnapshot?.available ? trafficFlowSnapshot : null,
      daylightCondition: solar.actualCondition,
      weather,
      nightAssessment: { lightingStatus, nightAttentionScore: nightScore },
      vehicleCategory: routeDoc.vehicleCategory,
      verifiedOverrideInput: matchedVerifiedLimit,
      skipDbLookup: true
    });

    // BUG-P3-AUDIT-05 FIX: Never silently fall back to an arbitrary hardcoded 60 km/h when no reference speed exists
    const refSpeed = speedIntel.driverGuidance.driverFacingAdvisoryKmh ?? syntheticSegObj.benchmark.candidateBenchmarkKmh ?? null;
    const ssd = refSpeed != null
      ? calculateStoppingSightDistance({
          speedKmh: refSpeed,
          surfaceCondition: weather?.rainMm > 0.2 ? 'WET_ASPHALT' : 'DRY_ASPHALT'
        })
      : { totalStoppingDistanceM: null, exceedsLowBeamHeadlightReach65m: null };

    const expectedSigns = [];
    if (contexts.includes('sharp_curve')) expectedSigns.push('CURVE_WARNING', 'CHEVRON_ALIGNMENT');
    if (contexts.includes('school_zone')) expectedSigns.push('SCHOOL_ZONE', 'SPEED_LIMIT');
    if (contexts.includes('village_entrance')) expectedSigns.push('VILLAGE_GATEWAY');
    if (contexts.includes('junction')) expectedSigns.push('JUNCTION_WARNING');

    safetySegments.push({
      segmentIndex: i,
      stableSegmentId,
      segmentCode: segCode,
      routeId: routeDoc.routeId,
      travelDirection: 'FORWARD',
      chainageStartKm: startKm,
      chainageEndKm: endKm,
      cumulativeStartM: startM,
      cumulativeEndM: endM,
      distanceFromStartM: startM,
      distanceToEndM: Math.max(0, totalM - endM),
      lengthMetres: lenM,
      bearingDeg,
      boundaryMode: iv.boundaryMode,
      boundaryReasons: iv.boundaryReasons,
      roadName,
      roadRef,
      primaryContext: contexts[0],
      contexts,
      roadClassification: roadClass,
      attributes: {
        surface: surfaceType,
        lanes: laneCount,
        widthMetres: enrichedRoad?.widthMetres ?? null,
        mappedMaxspeedKmh: mappedMaxspeed,
        lightingStatus,
        serviceRoad: Boolean(enrichedRoad?.serviceRoad)
      },
      sourceIdentifiers: [enrichedRoad?.osmId || nearTag?.id || routeDoc.provider].filter(Boolean),
      evidenceTimestamp: phase2Enrichment.retrievedAt || poiTelemetry.cacheTimestamp || new Date().toISOString(),
      evidenceCompleteness: segCompleteness,
      uncertaintyLevel: speedIntel.uncertaintyAssessment.confidenceClass,
      startCoordinate: sliceCoords[0],
      endCoordinate: sliceCoords[sliceCoords.length - 1],
      geometry: { type: 'LineString', coordinates: sliceCoords },
      midpoint: midCoord,
      hazardsCount: segHazards.length,
      hazardIds: segHazards.map((h) => h.hazardId),
      driverGuidance: speedIntel.driverGuidance,
      // Connected 5 PS1 Modules Snapshot
      modules: {
        speedIntelligence: {
          categories: speedIntel.categories,
          driverGuidance: speedIntel.driverGuidance,
          explainability: speedIntel.explainability,
          uncertaintyAssessment: speedIntel.uncertaintyAssessment
        },
        roadAudit: {
          curveClassification:
            deflectionDegPer100m >= 55
              ? 'HAIRPIN_CANDIDATE'
              : deflectionDegPer100m >= 18
                ? 'SHARP_CURVE'
                : deflectionDegPer100m >= 10
                  ? 'MODERATE_CURVE'
                  : 'TANGENT_OR_GENTLE',
          curvatureDegPer100m: deflectionDegPer100m,
          estimatedCurveRadiusM: estimatedRadiusM,
          missingAttributes: speedIntel.uncertaintyAssessment.missingRoadAttributes
        },
        speedGuard: {
          checkpointEligible: lenM >= 150,
          postedLimitAvailable: mappedMaxspeed != null
        },
        signAudit: {
          expectedSignCategories: expectedSigns,
          surveyStatus: expectedSigns.length > 0 ? 'SIGN_NOT_OBSERVED' : 'INSUFFICIENT_SURVEY_COVERAGE'
        },
        nightSight: {
          daylightCondition: solar.actualCondition,
          lightingStatus,
          nightAttentionScore: clamp(nightScore, 0, 100),
          requiredStoppingDistanceM: ssd.totalStoppingDistanceM,
          exceedsLowBeamHeadlightReach65m: ssd.exceedsLowBeamHeadlightReach65m
        }
      }
    });
  }

  // BUG-P3-AUDIT-03 FIX: Detect genuine VERIFIED_SPEED_LIMIT_TRANSITION hazards between consecutive segments
  for (let i = 1; i < safetySegments.length; i++) {
    const prevLim = safetySegments[i - 1]?.modules?.speedIntelligence?.categories?.verifiedLegalPostedSpeedLimit?.valueKmh ?? null;
    const currLim = safetySegments[i]?.modules?.speedIntelligence?.categories?.verifiedLegalPostedSpeedLimit?.valueKmh ?? null;
    if (prevLim != null && currLim != null && prevLim !== currLim) {
      const seg = safetySegments[i];
      const transHz = {
        hazardId: `HZ-VSL-TRANS-${seg.distanceFromStartM}-${i}`,
        hazardType: 'VERIFIED_SPEED_LIMIT_TRANSITION',
        hazardCategory: 'VERIFIED_SPEED_LIMIT_TRANSITION',
        severity: currLim < prevLim ? 'HIGH' : 'MEDIUM',
        name: `Verified Speed Limit Transition (${prevLim} → ${currLim} km/h)`,
        titleEn: `Verified posted speed limit changes from ${prevLim} km/h to ${currLim} km/h`,
        titleTa: `முன்னால் வேக வரம்பு ${currLim} கி.மீ/மணியாக மாறுகிறது. சாலைப் பலகைகளைப் பின்பற்றவும்.`,
        coordinates: seg.startCoordinate || seg.midpoint,
        snappedRouteCoordinate: seg.startCoordinate || seg.midpoint,
        distanceAlongRouteM: seg.distanceFromStartM,
        entryDistanceM: Math.max(0, seg.distanceFromStartM - 30),
        exitDistanceM: Math.min(totalM, seg.distanceFromStartM + 60),
        lateralOffsetM: 0,
        accessConnectivityStatus: 'DIRECT_ON_ROUTE',
        verificationStatus: HAZARD_PROVENANCE.FIELD_VERIFIED_HAZARD,
        fieldVerified: true,
        dataSource: 'SpeedTwin Verified PostedSpeedLimit Registry',
        evidenceQuality: 'AUTHORITY_OR_FIELD_VERIFIED'
      };
      projectedHazards.push(transHz);
      seg.hazardIds = [...(seg.hazardIds || []), transHz.hazardId];
      seg.hazardsCount = (seg.hazardsCount || 0) + 1;
    }
  }

  // 4. Evaluate genuine provider-returned alternative routes (zero fabrication!)
  const primaryComparisonMetrics = buildRouteSafetyComparisonMetrics({
    routeId: routeDoc.routeId,
    routeLabel: 'Primary Route',
    isPrimary: true,
    provider: routeDoc.provider,
    totalDistanceMetres: routeDoc.totalDistanceMetres,
    estimatedDurationSeconds: routeDoc.estimatedDurationSeconds,
    trafficDelaySeconds: routeDoc.trafficDelaySeconds || 0,
    safetySegments,
    hazards: projectedHazards,
    trafficCoverageAvailable: Boolean(trafficFlowSnapshot?.available) || (trafficStatus.configured && routeDoc.provider === 'TOMTOM_ROUTING_V1'),
    knownRoadClosures: routeIncidents.filter((i) => i.hazardType === 'ROAD_CLOSURE').length,
    sourceAttribution: [
      `${routeDoc.provider}`,
      'OpenStreetMap contributors (ODbL 1.0)',
      ...(phase2Enrichment.matchedDatasets.map((d) => `${d.datasetId} (${d.licence})`))
    ]
  });

  const comparisonInputs = [primaryComparisonMetrics];
  for (const alt of routeDoc.alternatives || []) {
    const altCoords = alt?.geometry?.coordinates;
    if (!Array.isArray(altCoords) || altCoords.length < 2) continue;
    const altLine = turf.lineString(altCoords);
    const altKm = Math.max(0.1, turf.length(altLine, { units: 'kilometers' }));
    const altBbox = turf.bbox(altLine);
    const altEnrich = extractPhase2EnrichmentForRouteBbox(altBbox);

    // Lightweight hazard & curvature screening on genuine alternative geometry (no extra network calls)
    const altHazards = [];
    const scanPois = (arr, hType, maxLat) => {
      for (const item of arr || []) {
        const c = item.coordinates || item.location?.coordinates;
        if (!Array.isArray(c) || c.length < 2) continue;
        try {
          const snap = turf.nearestPointOnLine(altLine, turf.point(c), { units: 'kilometers' });
          if ((snap.properties?.dist || 999) * 1000 <= maxLat) {
            altHazards.push({ hazardType: hType });
          }
        } catch {
          // skip
        }
      }
    };
    scanPois([...pois.schools, ...altEnrich.pois.schools], 'SCHOOL_PROXIMITY', 130);
    scanPois([...pois.settlements, ...altEnrich.pois.villagesAndHamlets], 'VILLAGE_ENTRANCE', 350);
    scanPois([...pois.crossings, ...altEnrich.pois.crossings], 'PEDESTRIAN_CROSSING', 45);
    scanPois([...roundabouts, ...altEnrich.pois.roundabouts], 'ROUNDABOUT', 65);

    const altSlices = Math.max(1, Math.ceil(altKm / 0.35));
    const altFakeSegs = [];
    for (let s = 0; s < altSlices; s++) {
      try {
        const sl = turf.lineSliceAlong(altLine, s * 0.35, Math.min(altKm, (s + 1) * 0.35), { units: 'kilometers' });
        const curv = computePolylineCurvature(sl.geometry.coordinates);
        if (curv.deflectionDegPer100m >= 18) altHazards.push({ hazardType: 'SHARP_CURVE_CANDIDATE' });
        const matchedW = matchSliceToEnrichedRoad(sl.geometry.coordinates, altEnrich.roads);
        altFakeSegs.push({
          roadClassification: matchedW?.highway || 'primary',
          evidenceCompleteness: matchedW ? 0.56 : 0.36
        });
      } catch {
        // skip
      }
    }

    comparisonInputs.push(
      buildRouteSafetyComparisonMetrics({
        routeId: `${routeDoc.routeId}-ALT${alt.alternativeIndex}`,
        routeLabel: `Alternative Route ${alt.alternativeIndex}`,
        isPrimary: false,
        provider: routeDoc.provider,
        totalDistanceMetres: alt.totalDistanceMetres || Math.round(altKm * 1000),
        estimatedDurationSeconds: alt.estimatedDurationSeconds || routeDoc.estimatedDurationSeconds,
        trafficDelaySeconds: alt.trafficDelaySeconds || 0,
        safetySegments: altFakeSegs,
        hazards: altHazards,
        trafficCoverageAvailable: trafficStatus.configured && routeDoc.provider === 'TOMTOM_ROUTING_V1',
        sourceAttribution: [`${routeDoc.provider}`, 'OpenStreetMap contributors (ODbL 1.0)']
      })
    );
  }

  const alternativeComparison = compareRouteAlternatives(comparisonInputs);

  // Consolidate adjacent route segments into sensible continuous zones (no erratic changes every few metres)
  const continuousZones = [];
  for (const seg of safetySegments) {
    const zoneType = seg.primaryContext;
    const prev = continuousZones[continuousZones.length - 1];
    if (prev && prev.zoneType === zoneType) {
      prev.endKm = seg.chainageEndKm;
      prev.lengthMetres += seg.lengthMetres;
      prev.segmentCodes.push(seg.segmentCode);
      const cand = seg.modules.speedIntelligence.categories.candidateSafetyBenchmark.valueKmh;
      if (cand != null) {
        prev.zoneBenchmarkKmh = prev.zoneBenchmarkKmh != null ? Math.min(prev.zoneBenchmarkKmh, cand) : cand;
      }
    } else {
      continuousZones.push({
        zoneCode: `RZ-${String(continuousZones.length + 1).padStart(2, '0')}`,
        zoneType,
        startKm: seg.chainageStartKm,
        endKm: seg.chainageEndKm,
        lengthMetres: seg.lengthMetres,
        segmentCodes: [seg.segmentCode],
        zoneBenchmarkKmh: seg.modules.speedIntelligence.categories.candidateSafetyBenchmark.valueKmh ?? null
      });
    }
  }

  projectedHazards.sort((a, b) => a.distanceAlongRouteM - b.distanceAlongRouteM);

  const analysisLatencyMs = Date.now() - analysisStartMs;
  const safetySummary = {
    totalSegments: safetySegments.length,
    dynamicContextBoundariesCount: safetySegments.filter((s) => s.boundaryMode === 'CONTEXT_BOUNDARY').length,
    continuousZonesCount: continuousZones.length,
    totalHazardsDiscovered: projectedHazards.length,
    hazardsByType: projectedHazards.reduce((acc, h) => {
      const k = h.hazardCategory || h.hazardType;
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {}),
    routeIncidentsCount: routeIncidents.length,
    incidentFeedStatus: incidentsBundle?.providerRefreshStatus || 'DATA_UNAVAILABLE',
    phase2EnrichmentDatasetsUsed: phase2Enrichment.matchedDatasets.map((d) => d.datasetId),
    poiTelemetry,
    analysisLatencyMs,
    dataProvenanceNotice:
      'All route geometry originates from live routing providers and hazards originate from OpenStreetMap (ODbL 1.0) and permitted cached corridor snapshots. Missing attributes remain UNKNOWN; no fabricated schools, limits, or alternative routes are added.'
  };

  routeDoc.safetyAnalysisCompleted = true;
  routeDoc.safetyAnalysedAt = new Date();
  routeDoc.safetySegments = safetySegments;
  routeDoc.continuousZones = continuousZones;
  routeDoc.hazards = projectedHazards;
  routeDoc.weatherSnapshot = weather;
  routeDoc.solarSnapshot = solar;
  routeDoc.safetySummary = safetySummary;
  routeDoc.trafficFlowSnapshot = trafficFlowSnapshot;
  routeDoc.trafficFlowSnapshots = trafficFlowSnapshots;
  routeDoc.trafficIncidents = routeIncidents;
  routeDoc.enrichmentSources = phase2Enrichment.matchedDatasets;
  routeDoc.alternativeComparison = alternativeComparison;
  routeDoc.analysisLatencyMs = analysisLatencyMs;
  await routeDoc.save();

  return routeDoc.toObject();
}
