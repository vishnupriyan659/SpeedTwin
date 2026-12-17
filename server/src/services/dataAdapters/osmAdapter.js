import axios from 'axios';
import fs from 'fs';
import path from 'path';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors (ODbL 1.0)';

const OVERPASS_ENDPOINTS = Array.from(
  new Set([
    env.OVERPASS_API_URL,
    'https://overpass-api.de/api/interpreter'
  ])
);

function buildOverpassQuery([south, west, north, east], highwayRegex = 'trunk|primary|secondary') {
  return `
[out:json][timeout:35];
(
  way["highway"~"${highwayRegex}"](${south},${west},${north},${east});
  way["highway"~"tertiary|unclassified|residential|service"](${south},${west},${north},${east});
  way["building"](${south},${west},${north},${east});
  node["amenity"~"school|college|hospital|clinic|marketplace|bus_station"](${south},${west},${north},${east});
  way["amenity"~"school|college|hospital|clinic|marketplace|bus_station"](${south},${west},${north},${east});
  node["highway"~"bus_stop|crossing|traffic_signals|speed_camera"](${south},${west},${north},${east});
  node["traffic_calming"](${south},${west},${north},${east});
  node["shop"](${south},${west},${north},${east});
  way["barrier"](${south},${west},${north},${east});
  way["waterway"~"canal|river|stream"](${south},${west},${north},${east});
);
out body;
>;
out skel qt;
`.trim();
}

export async function fetchOverpassBbox(bbox, { cacheKey = null, forceRefresh = false, highwayRegex = 'trunk|primary|secondary' } = {}) {
  // bbox in GeoJSON order: [minLng, minLat, maxLng, maxLat]
  const [west, south, east, north] = bbox;
  const cacheDir = path.join(env.ROOT_DIR, 'datasets', 'cached');
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  const cacheFile = cacheKey ? path.join(cacheDir, `${cacheKey}.osm.json`) : null;

  if (!forceRefresh && cacheFile && fs.existsSync(cacheFile)) {
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
    return {
      ...cached,
      provenanceMode: 'CACHED_REAL_DATA'
    };
  }

  const query = buildOverpassQuery([south, west, north, east], highwayRegex);
  let lastError = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await axios.post(endpoint, `data=${encodeURIComponent(query)}`, {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'SpeedTwin-v7-RoadSafetyResearch/7.0'
        },
        timeout: 15000
      });

      if (response.data && Array.isArray(response.data.elements)) {
        const parsed = parseOverpassElements(response.data.elements, bbox);
        const payload = {
          retrievedAt: new Date().toISOString(),
          endpoint,
          attribution: OSM_ATTRIBUTION,
          licence: 'Open Database License (ODbL) 1.0',
          bbox,
          provenanceMode: 'REAL_DATA',
          rawElementCount: response.data.elements.length,
          features: parsed
        };

        if (cacheFile) {
          fs.writeFileSync(cacheFile, JSON.stringify(payload, null, 2), 'utf-8');
        }
        return payload;
      }
    } catch (err) {
      lastError = err;
    }
  }

  // Fallback to official OpenStreetMap API v0.6 /map.json for small corridor bboxes
  const bboxAreaDeg2 = Math.abs(east - west) * Math.abs(north - south);
  if (bboxAreaDeg2 <= 0.20) {
    try {
      const osmMapUrl = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${west},${south},${east},${north}`;
      const response = await axios.get(osmMapUrl, {
        headers: {
          'User-Agent': 'SpeedTwin-v7-RoadSafetyResearch/7.0',
          Accept: 'application/json'
        },
        timeout: 45000
      });
      if (response.data && Array.isArray(response.data.elements)) {
        const parsed = parseOverpassElements(response.data.elements, bbox);
        const payload = {
          retrievedAt: new Date().toISOString(),
          endpoint: 'https://api.openstreetmap.org/api/0.6/map.json',
          attribution: OSM_ATTRIBUTION,
          licence: 'Open Database License (ODbL) 1.0',
          bbox,
          provenanceMode: 'REAL_DATA',
          rawElementCount: response.data.elements.length,
          features: parsed
        };
        if (cacheFile) {
          fs.writeFileSync(cacheFile, JSON.stringify(payload, null, 2), 'utf-8');
        }
        return payload;
      }
    } catch (osmErr) {
      lastError = osmErr;
    }
  }

  // Fallback to cache if live Overpass & OSM API failed
  if (cacheFile && fs.existsSync(cacheFile)) {
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
    return {
      ...cached,
      provenanceMode: 'CACHED_REAL_DATA',
      fallbackWarning: `Live Overpass unavailable (${lastError?.message}); loaded cached real OSM snapshot.`
    };
  }

  throw new Error(`Unable to fetch OSM Overpass data: ${lastError?.message || 'Unknown error'}`);
}

export function parseOverpassElements(elements = [], bbox = []) {
  const nodesById = new Map();
  const ways = [];
  const poiNodes = [];

  for (const el of elements) {
    if (el.type === 'node') {
      nodesById.set(el.id, [el.lon, el.lat]);
      if (el.tags && Object.keys(el.tags).length > 0) {
        poiNodes.push(el);
      }
    } else if (el.type === 'way') {
      ways.push(el);
    }
  }

  const primaryHighways = [];
  const connectingRoads = [];
  const buildings = [];
  const schools = [];
  const hospitals = [];
  const busStops = [];
  const marketsAndShops = [];
  const crossings = [];
  const trafficSignals = [];
  const speedBreakers = [];
  const roundabouts = [];
  const roadsideHazards = [];

  // Track node sharing across highways to detect real topological junctions
  const highwayNodeUsage = new Map();

  for (const way of ways) {
    const coords = (way.nodes || []).map((nid) => nodesById.get(nid)).filter(Boolean);
    if (coords.length < 2) continue;
    const tags = way.tags || {};

    if (tags.highway) {
      for (const nid of way.nodes || []) {
        highwayNodeUsage.set(nid, (highwayNodeUsage.get(nid) || 0) + 1);
      }

      const feature = {
        type: 'Feature',
        properties: {
          osmId: `way/${way.id}`,
          highway: tags.highway,
          ref: tags.ref || null,
          name: tags.name || tags['name:en'] || null,
          lanes: tags.lanes ? Number(String(tags.lanes).split(';')[0]) : null,
          maxspeed: parseMaxSpeedTag(tags.maxspeed),
          oneway: tags.oneway || null,
          divided:
            tags.oneway === 'yes' ||
            tags.divider === 'yes' ||
            tags.dual_carriageway === 'yes' ||
            tags['median'] === 'yes',
          sidewalk: tags.sidewalk || null,
          shoulder: tags.shoulder || null,
          surface: tags.surface || null,
          lit: tags.lit || null,
          roundabout: tags.junction === 'roundabout'
        },
        geometry: {
          type: 'LineString',
          coordinates: coords
        }
      };

      if (tags.junction === 'roundabout') {
        roundabouts.push({
          osmId: `way/${way.id}`,
          name: tags.name || tags['name:en'] || 'Roundabout Junction',
          highway: tags.highway,
          coordinates: computeCoordsCentroid(coords)
        });
      }

      if (['trunk', 'trunk_link', 'primary', 'primary_link', 'secondary'].includes(tags.highway)) {
        primaryHighways.push(feature);
      } else {
        connectingRoads.push(feature);
      }
    }

    if (tags.building) {
      const centroidCoord = computeCoordsCentroid(coords);
      buildings.push({
        type: 'Feature',
        properties: {
          osmId: `way/${way.id}`,
          building: tags.building,
          name: tags.name || null,
          amenity: tags.amenity || null
        },
        geometry: {
          type: 'Point',
          coordinates: centroidCoord
        },
        footprintCoords: coords
      });

      if (tags.building === 'school' || tags.amenity === 'school' || tags.amenity === 'college') {
        schools.push({
          osmId: `way/${way.id}`,
          name: tags.name || tags['name:en'] || 'School / Educational Institution',
          coordinates: centroidCoord
        });
      }
      if (tags.building === 'hospital' || tags.amenity === 'hospital' || tags.amenity === 'clinic') {
        hospitals.push({
          osmId: `way/${way.id}`,
          name: tags.name || tags['name:en'] || 'Hospital / Medical Facility',
          coordinates: centroidCoord
        });
      }
    } else if (tags.amenity) {
      const centroidCoord = computeCoordsCentroid(coords);
      if (tags.amenity === 'school' || tags.amenity === 'college') {
        schools.push({
          osmId: `way/${way.id}`,
          name: tags.name || tags['name:en'] || 'School / Educational Institution',
          coordinates: centroidCoord
        });
      } else if (tags.amenity === 'hospital' || tags.amenity === 'clinic') {
        hospitals.push({
          osmId: `way/${way.id}`,
          name: tags.name || tags['name:en'] || 'Hospital / Medical Facility',
          coordinates: centroidCoord
        });
      } else if (tags.amenity === 'marketplace') {
        marketsAndShops.push({
          osmId: `way/${way.id}`,
          name: tags.name || 'Marketplace',
          kind: 'marketplace',
          coordinates: centroidCoord
        });
      }
    }

    if (tags.barrier || tags.waterway) {
      roadsideHazards.push({
        osmId: `way/${way.id}`,
        kind: tags.barrier ? `barrier:${tags.barrier}` : `waterway:${tags.waterway}`,
        coordinates: computeCoordsCentroid(coords)
      });
    }
  }

  for (const node of poiNodes) {
    const tags = node.tags || {};
    const coord = [node.lon, node.lat];

    if (tags.amenity === 'school' || tags.amenity === 'college') {
      schools.push({
        osmId: `node/${node.id}`,
        name: tags.name || tags['name:en'] || 'School',
        coordinates: coord
      });
    }
    if (tags.amenity === 'hospital' || tags.amenity === 'clinic') {
      hospitals.push({
        osmId: `node/${node.id}`,
        name: tags.name || tags['name:en'] || 'Hospital / Clinic',
        coordinates: coord
      });
    }
    if (tags.highway === 'bus_stop' || tags.amenity === 'bus_station') {
      busStops.push({
        osmId: `node/${node.id}`,
        name: tags.name || tags['name:en'] || 'Bus Stop',
        coordinates: coord
      });
    }
    if (tags.amenity === 'marketplace' || tags.shop) {
      marketsAndShops.push({
        osmId: `node/${node.id}`,
        name: tags.name || tags.shop || 'Commercial Activity',
        kind: tags.amenity === 'marketplace' ? 'marketplace' : `shop:${tags.shop}`,
        coordinates: coord
      });
    }
    if (tags.highway === 'crossing' || tags.highway === 'traffic_signals') {
      crossings.push({
        osmId: `node/${node.id}`,
        kind: tags.highway === 'traffic_signals' ? 'CONTROLLED' : tags.crossing || 'MARKED',
        coordinates: coord
      });
    }
    if (tags.highway === 'traffic_signals') {
      trafficSignals.push({
        osmId: `node/${node.id}`,
        name: tags.name || tags['name:en'] || tags.junction || null,
        junctionName: tags['junction:name'] || tags.junction || null,
        crossing: tags.crossing || null,
        signalPhaseStatus: 'LIVE_SIGNAL_STATUS_UNAVAILABLE',
        signalPhaseReason: 'Authorised GCTP / CSCL live phase timing API is not publicly available.',
        coordinates: coord
      });
    }
    if (tags.traffic_calming) {
      speedBreakers.push({
        osmId: `node/${node.id}`,
        kind: tags.traffic_calming,
        name: tags.name || `Speed Calming (${tags.traffic_calming})`,
        coordinates: coord
      });
    }
  }

  // Extract topological junctions where minor/connecting roads meet primary highways
  const junctions = [];
  const primaryNodeIds = new Set();
  for (const el of elements) {
    if (
      el.type === 'way' &&
      el.tags &&
      ['trunk', 'primary', 'secondary'].includes(el.tags.highway)
    ) {
      for (const nid of el.nodes || []) primaryNodeIds.add(nid);
    }
  }

  for (const el of elements) {
    if (
      el.type === 'way' &&
      el.tags &&
      el.tags.highway &&
      !['trunk', 'primary'].includes(el.tags.highway)
    ) {
      for (const nid of el.nodes || []) {
        if (primaryNodeIds.has(nid)) {
          const coord = nodesById.get(nid);
          if (coord) {
            junctions.push({
              osmNodeId: `node/${nid}`,
              connectingClass: el.tags.highway,
              isMajor: ['secondary', 'tertiary'].includes(el.tags.highway),
              coordinates: coord
            });
          }
        }
      }
    }
  }

  // Deduplicate junctions by node id
  const uniqueJunctionsMap = new Map();
  for (const j of junctions) {
    const existing = uniqueJunctionsMap.get(j.osmNodeId);
    if (!existing || (j.isMajor && !existing.isMajor)) {
      uniqueJunctionsMap.set(j.osmNodeId, j);
    }
  }

  return {
    bbox,
    primaryHighways,
    connectingRoadsCount: connectingRoads.length,
    buildings,
    schools,
    hospitals,
    busStops,
    marketsAndShops,
    crossings,
    trafficSignals,
    speedBreakers,
    roundabouts,
    junctions: Array.from(uniqueJunctionsMap.values()),
    roadsideHazards
  };
}

export function stitchCorridorCenterline(primaryHighways = [], refFilter = null) {
  let candidates = primaryHighways.filter((f) => !String(f.properties.highway).endsWith('_link'));
  if (refFilter) {
    const normFilter = String(refFilter).toLowerCase().replace(/[-\s]/g, '');
    const filtered = candidates.filter((f) => {
      const normRef = String(f.properties.ref || '').toLowerCase().replace(/[-\s]/g, '');
      const normName = String(f.properties.name || '').toLowerCase();
      return normRef.includes(normFilter) || normName.includes(String(refFilter).toLowerCase());
    });
    if (filtered.length > 0) candidates = filtered;
  }
  if (candidates.length === 0) candidates = primaryHighways;
  if (candidates.length === 0) return null;

  // Try building continuous directional chains starting from each candidate (longest first) and pick longest chain
  const sortedSeeds = [...candidates].sort(
    (a, b) => turf.length(b.geometry, { units: 'kilometers' }) - turf.length(a.geometry, { units: 'kilometers' })
  );

  let bestOrderedWays = [sortedSeeds[0]];
  let bestLengthKm = 0;

  for (const seed of sortedSeeds.slice(0, Math.min(8, sortedSeeds.length))) {
    const remaining = candidates.filter((w) => w !== seed).map((w) => ({
      ...w,
      geometry: { ...w.geometry, coordinates: [...w.geometry.coordinates] }
    }));
    const chain = [
      {
        ...seed,
        geometry: { ...seed.geometry, coordinates: [...seed.geometry.coordinates] }
      }
    ];

    // Extend forward from chain end and backward from chain start
    let extended = true;
    while (extended && remaining.length > 0) {
      extended = false;
      const headStart = chain[0].geometry.coordinates[0];
      const headNext = chain[0].geometry.coordinates[1] || chain[0].geometry.coordinates[0];
      const headBearing = turf.bearing(turf.point(headStart), turf.point(headNext));

      const tailCoords = chain[chain.length - 1].geometry.coordinates;
      const tailPrev = tailCoords[tailCoords.length - 2] || tailCoords[tailCoords.length - 1];
      const tailEnd = tailCoords[tailCoords.length - 1];
      const tailBearing = turf.bearing(turf.point(tailPrev), turf.point(tailEnd));

      let bestMove = null;

      for (let i = 0; i < remaining.length; i++) {
        const w = remaining[i];
        const coords = w.geometry.coordinates;
        const wStart = coords[0];
        const wEnd = coords[coords.length - 1];
        const wMid = coords[Math.floor(coords.length / 2)];
        // Prevent U-turning onto the parallel opposite carriageway of a divided highway
        const overlapsChain = chain.some((cw) => {
          if (cw.geometry.coordinates.length < 2) return false;
          const d = turf.pointToLineDistance(turf.point(wMid), cw.geometry, { units: 'kilometers' });
          return d < 0.045;
        });
        if (overlapsChain) continue;

        const fwdBearing = turf.bearing(turf.point(wStart), turf.point(wEnd));
        const revBearing = turf.bearing(turf.point(wEnd), turf.point(wStart));

        // Append forward: tailEnd -> wStart
        const dTailFwd = turf.distance(turf.point(tailEnd), turf.point(wStart), { units: 'kilometers' });
        if (dTailFwd <= 0.45 && angleDiffDeg(tailBearing, fwdBearing) < 95) {
          if (!bestMove || dTailFwd < bestMove.dist) {
            bestMove = { idx: i, where: 'tail', reverse: false, dist: dTailFwd };
          }
        }
        // Append reversed (undivided only): tailEnd -> wEnd
        const dTailRev = turf.distance(turf.point(tailEnd), turf.point(wEnd), { units: 'kilometers' });
        if (dTailRev <= 0.45 && !w.properties.divided && angleDiffDeg(tailBearing, revBearing) < 95) {
          if (!bestMove || dTailRev < bestMove.dist) {
            bestMove = { idx: i, where: 'tail', reverse: true, dist: dTailRev };
          }
        }
        // Prepend forward: wEnd -> headStart
        const dHeadFwd = turf.distance(turf.point(wEnd), turf.point(headStart), { units: 'kilometers' });
        if (dHeadFwd <= 0.45 && angleDiffDeg(fwdBearing, headBearing) < 95) {
          if (!bestMove || dHeadFwd < bestMove.dist) {
            bestMove = { idx: i, where: 'head', reverse: false, dist: dHeadFwd };
          }
        }
        // Prepend reversed (undivided only): wStart -> headStart
        const dHeadRev = turf.distance(turf.point(wStart), turf.point(headStart), { units: 'kilometers' });
        if (dHeadRev <= 0.45 && !w.properties.divided && angleDiffDeg(revBearing, headBearing) < 95) {
          if (!bestMove || dHeadRev < bestMove.dist) {
            bestMove = { idx: i, where: 'head', reverse: true, dist: dHeadRev };
          }
        }
      }

      if (bestMove) {
        const chosen = remaining.splice(bestMove.idx, 1)[0];
        if (bestMove.reverse) {
          chosen.geometry.coordinates = [...chosen.geometry.coordinates].reverse();
        }
        if (bestMove.where === 'tail') {
          chain.push(chosen);
        } else {
          chain.unshift(chosen);
        }
        extended = true;
      }
    }

    const totalKm = chain.reduce((s, w) => s + turf.length(w.geometry, { units: 'kilometers' }), 0);
    if (totalKm > bestLengthKm) {
      bestLengthKm = totalKm;
      bestOrderedWays = chain;
    }
  }

  const orderedWays = bestOrderedWays;

  const mergedCoords = [];
  for (const w of orderedWays) {
    for (const c of w.geometry.coordinates) {
      const prev = mergedCoords[mergedCoords.length - 1];
      if (!prev || prev[0] !== c[0] || prev[1] !== c[1]) {
        mergedCoords.push(c);
      }
    }
  }

  return {
    geometry: {
      type: 'LineString',
      coordinates: mergedCoords
    },
    waySegments: orderedWays
  };
}

function angleDiffDeg(a, b) {
  let d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function parseMaxSpeedTag(raw) {
  if (!raw) return null;
  const match = String(raw).match(/(\d+)/);
  if (!match) return null;
  const val = Number(match[1]);
  if (String(raw).toLowerCase().includes('mph')) {
    return Math.round(val * 1.60934);
  }
  return val > 5 && val <= 160 ? val : null;
}

function computeCoordsCentroid(coords) {
  let sumX = 0;
  let sumY = 0;
  for (const c of coords) {
    sumX += c[0];
    sumY += c[1];
  }
  return [sumX / coords.length, sumY / coords.length];
}
