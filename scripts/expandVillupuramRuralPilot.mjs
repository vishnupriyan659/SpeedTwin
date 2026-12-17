import axios from 'axios';
import fs from 'fs';
import path from 'path';
import * as turf from '@turf/turf';
import { env } from '../server/src/config/env.js';
import { OSM_ATTRIBUTION, parseOverpassElements } from '../server/src/services/dataAdapters/osmAdapter.js';
import { fetchTrafficFlowForPoint } from '../server/src/services/chennai/trafficProviderService.js';
import { connectDatabase, disconnectDatabase } from '../server/src/config/database.js';
import { roundTo } from '../server/src/utils/stats.js';

// Expanded Villupuram Rural Pilot BBox: Koliyanur – Valavanur – Arpisampalayam & connected rural roads
const VILLUPURAM_PILOT_BBOX = [79.495, 11.895, 79.592, 11.950]; // [west, south, east, north]

function classifyVillupuramAlignmentRole(tags = {}) {
  const hw = String(tags.highway || '');
  const ref = String(tags.ref || '').toUpperCase();
  const name = String(tags.name || tags['name:en'] || '').toLowerCase();
  const divided =
    tags.oneway === 'yes' ||
    tags.divider === 'yes' ||
    tags.dual_carriageway === 'yes' ||
    tags.median === 'yes';

  if (
    (hw === 'trunk' || hw === 'trunk_link') &&
    (name.includes('puravazhi') || name.includes('bypass') || (ref.includes('332') && divided))
  ) {
    return 'CURRENT_NH332_4LANE_BYPASS';
  }
  if (
    (hw === 'primary' || hw === 'trunk') &&
    (name.includes('villupuram - puducherry') || name.includes('koliyan') || name.includes('valavanur'))
  ) {
    return divided ? 'CURRENT_NH332_4LANE_BYPASS' : 'BYPASSED_OLD_HIGHWAY_SETTLEMENT';
  }
  if (hw === 'trunk' && ref.includes('36')) {
    return 'CONNECTING_NATIONAL_HIGHWAY';
  }
  if (['secondary', 'tertiary'].includes(hw)) {
    return 'RURAL_VILLAGE_CONNECTOR';
  }
  if (['unclassified', 'residential', 'living_street', 'service'].includes(hw)) {
    return 'VILLAGE_INTERNAL_HABITATION';
  }
  return 'GENERAL_RURAL_HIGHWAY';
}

async function main() {
  await connectDatabase({ forceMemory: true });
  const [west, south, east, north] = VILLUPURAM_PILOT_BBOX;

  const query = `
[out:json][timeout:45];
(
  way["highway"~"motorway|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|unclassified|residential|service"](${south},${west},${north},${east});
  way["building"](${south},${west},${north},${east});
  way["landuse"~"farmland|residential|commercial|industrial|orchard"](${south},${west},${north},${east});
  node["place"~"town|village|hamlet|suburb|neighbourhood"](${south},${west},${north},${east});
  node["amenity"~"school|college|hospital|clinic|marketplace|bus_station"](${south},${west},${north},${east});
  way["amenity"~"school|college|hospital|clinic|marketplace|bus_station"](${south},${west},${north},${east});
  node["highway"~"bus_stop|crossing|traffic_signals|speed_camera|street_lamp"](${south},${west},${north},${east});
  node["traffic_calming"](${south},${west},${north},${east});
  way["barrier"](${south},${west},${north},${east});
  way["waterway"~"canal|river|stream"](${south},${west},${north},${east});
);
out body;
>;
out skel qt;
`.trim();

  let elements = null;
  let sourceEndpoint = null;

  const overpassMirrors = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
  ];

  for (const ep of overpassMirrors) {
    try {
      const res = await axios.post(ep, `data=${encodeURIComponent(query)}`, {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'SpeedTwin-v9-RuralRoadSafetyPilot/9.0'
        },
        timeout: 25000
      });
      if (Array.isArray(res.data?.elements) && res.data.elements.length > 0) {
        elements = res.data.elements;
        sourceEndpoint = ep;
        break;
      }
    } catch (e) {
      console.warn(`[Villupuram Fetch] ${ep} fallback:`, e.message);
    }
  }

  if (!elements) {
    try {
      // Split into two small official OSM API v0.6 /map.json tiles (<=50,000 nodes each) covering Koliyanur-Valavanur-Arpisampalayam
      const midLng = roundTo((west + east) / 2, 4);
      const tiles = [
        [west, south, midLng, north],
        [midLng, south, east, north]
      ];
      const byKey = new Map();
      for (const [tw, ts, te, tn] of tiles) {
        const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${tw},${ts},${te},${tn}`;
        const res = await axios.get(url, {
          headers: { 'User-Agent': 'SpeedTwin-v9-RuralRoadSafetyPilot/9.0', Accept: 'application/json' },
          timeout: 35000
        });
        for (const el of res.data?.elements || []) {
          byKey.set(`${el.type}/${el.id}`, el);
        }
      }
      if (byKey.size > 0) {
        elements = Array.from(byKey.values());
        sourceEndpoint = 'https://api.openstreetmap.org/api/0.6/map.json';
      }
    } catch (osmErr) {
      console.warn('[Villupuram Fetch] Official OSM v0.6 fallback error:', osmErr.message);
    }
  }

  const cacheDir = path.join(env.ROOT_DIR, 'datasets', 'cached');
  if (!elements) {
    const fallback = JSON.parse(
      fs.readFileSync(path.join(cacheDir, 'tn_nh36_koliyanur_valavanur.osm.json'), 'utf8')
    );
    console.log('[Villupuram Fetch] Loaded existing cached NH-332 dataset fallback.');
    await disconnectDatabase();
    return fallback;
  }

  const baseFeatures = parseOverpassElements(elements, VILLUPURAM_PILOT_BBOX);
  const nodesById = new Map();
  const settlements = [];
  const streetLamps = [];
  let farmlandPolygons = 0;
  let residentialPolygons = 0;

  for (const el of elements) {
    if (el.type === 'node') {
      nodesById.set(el.id, [el.lon, el.lat]);
      if (el.tags?.place) {
        settlements.push({
          osmId: `node/${el.id}`,
          name: el.tags.name || el.tags['name:en'] || el.tags.place,
          placeType: el.tags.place,
          coordinates: [el.lon, el.lat]
        });
      }
      if (el.tags?.highway === 'street_lamp') {
        streetLamps.push({ osmId: `node/${el.id}`, coordinates: [el.lon, el.lat] });
      }
    } else if (el.type === 'way' && el.tags?.landuse) {
      if (['farmland', 'orchard'].includes(el.tags.landuse)) farmlandPolygons += 1;
      if (el.tags.landuse === 'residential') residentialPolygons += 1;
    }
  }

  const allRoads = [];
  const roleBreakdown = {};
  let totalNetworkKm = 0;

  for (const el of elements) {
    if (el.type !== 'way' || !el.tags?.highway) continue;
    const coords = (el.nodes || []).map((id) => nodesById.get(id)).filter(Boolean);
    if (coords.length < 2) continue;
    const hw = el.tags.highway;
    if (['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'track'].includes(hw)) continue;

    const lenKm = turf.length(turf.lineString(coords), { units: 'kilometers' });
    totalNetworkKm += lenKm;
    const role = classifyVillupuramAlignmentRole(el.tags);
    roleBreakdown[role] = roundTo((roleBreakdown[role] || 0) + lenKm, 3);

    allRoads.push({
      roadKey: `way/${el.id}`,
      osmId: `way/${el.id}`,
      highwayName: el.tags.name || el.tags['name:en'] || el.tags.ref || `${hw} rural road`,
      highwayRef: el.tags.ref || '',
      roadClassification: hw.replace('_link', ''),
      rawHighwayTag: hw,
      alignmentRole: role,
      lanes: el.tags.lanes ? Number(String(el.tags.lanes).split(';')[0]) : null,
      widthMetres: el.tags.width ? Number(String(el.tags.width).replace(/[^\d.]/g, '')) : null,
      surface: el.tags.surface || null,
      lit: el.tags.lit || null,
      maxspeed: el.tags.maxspeed || null,
      shoulder: el.tags.shoulder || null,
      sidewalk: el.tags.sidewalk || null,
      oneway: el.tags.oneway || null,
      divided:
        el.tags.oneway === 'yes' ||
        el.tags.divider === 'yes' ||
        el.tags.dual_carriageway === 'yes' ||
        el.tags.median === 'yes',
      lengthMetres: roundTo(lenKm * 1000, 1),
      geometry: { type: 'LineString', coordinates: coords },
      rawTags: el.tags
    });
  }

  const pilotPayload = {
    pilotName: 'SpeedTwin — Villupuram Rural Safety Pilot',
    retrievedAt: new Date().toISOString(),
    sourceEndpoint,
    attribution: OSM_ATTRIBUTION,
    provenanceMode: 'REAL_DATA',
    bbox: VILLUPURAM_PILOT_BBOX,
    rawElementCount: elements.length,
    totalNetworkLengthKm: roundTo(totalNetworkKm, 2),
    alignmentRoleLengthsKm: roleBreakdown,
    landuseSummary: { farmlandPolygons, residentialPolygons },
    settlements,
    streetLampsCount: streetLamps.length,
    roads: allRoads,
    osmFeatures: {
      ...baseFeatures,
      settlements,
      streetLamps
    }
  };

  fs.writeFileSync(
    path.join(cacheDir, 'tn_villupuram_rural_pilot.osm.json'),
    JSON.stringify(pilotPayload, null, 2),
    'utf8'
  );

  // Test genuine TomTom Traffic Flow API across Rural Road classes (NH-332 4-lane, Bypassed Settlement, Rural Connector, Village Internal, SH-58)
  const testTargets = [];
  const pickByRole = (role, count) =>
    allRoads
      .filter((r) => r.alignmentRole === role && r.lengthMetres >= 150)
      .slice(0, count);

  testTargets.push(...pickByRole('CURRENT_NH332_4LANE_BYPASS', 4));
  testTargets.push(...pickByRole('BYPASSED_OLD_HIGHWAY_SETTLEMENT', 4));
  testTargets.push(...pickByRole('RURAL_VILLAGE_CONNECTOR', 4));
  testTargets.push(...pickByRole('VILLAGE_INTERNAL_HABITATION', 3));

  // Also test 3 points on SH-58 Chengalpattu - Thirukazhukundram
  const sh58File = path.join(cacheDir, 'tn_sh58_chengalpattu_thirukazhukundram.osm.json');
  if (fs.existsSync(sh58File)) {
    const sh58 = JSON.parse(fs.readFileSync(sh58File, 'utf8'));
    for (const w of (sh58.features?.primaryHighways || []).slice(0, 3)) {
      testTargets.push({
        roadKey: w.properties.osmId,
        highwayName: w.properties.name || 'SH-58 Rural State Highway',
        roadClassification: w.properties.highway,
        alignmentRole: 'SH58_RURAL_STATE_HIGHWAY',
        geometry: w.geometry
      });
    }
  }

  const probeResults = [];
  for (const r of testTargets) {
    const coords = r.geometry.coordinates;
    const mid = coords[Math.floor(coords.length / 2)];
    const flow = await fetchTrafficFlowForPoint({
      lat: mid[1],
      lng: mid[0],
      roadKey: r.roadKey,
      roadName: r.highwayName,
      roadClass: r.roadClassification,
      forceRefresh: true
    });
    probeResults.push({
      roadKey: r.roadKey,
      roadName: r.highwayName,
      roadClass: r.roadClassification,
      alignmentRole: r.alignmentRole,
      coordinate: mid,
      trafficAvailable: Boolean(flow.available),
      status: flow.available ? 'LIVE_DATA' : 'LIVE_TRAFFIC_UNAVAILABLE',
      currentSpeedKmh: flow.currentSpeedKmh ?? null,
      freeFlowSpeedKmh: flow.freeFlowSpeedKmh ?? null,
      confidence: flow.confidence ?? null,
      congestionLevel: flow.congestionLevel || 'GREY',
      lastUpdated: flow.lastUpdated || new Date().toISOString()
    });
  }

  const covered = probeResults.filter((p) => p.trafficAvailable).length;
  const auditReport = {
    verifiedAt: new Date().toISOString(),
    provider: 'TOMTOM_TRAFFIC_FLOW_V4',
    segmentsTested: probeResults.length,
    segmentsWithLiveCoverage: covered,
    missingCoverageCount: probeResults.length - covered,
    missingCoveragePct: probeResults.length > 0 ? roundTo(((probeResults.length - covered) / probeResults.length) * 100, 1) : 100,
    probes: probeResults
  };

  fs.writeFileSync(
    path.join(cacheDir, 'rural_traffic_coverage_audit.json'),
    JSON.stringify(auditReport, null, 2),
    'utf8'
  );

  console.log(
    JSON.stringify(
      {
        rawElements: elements.length,
        roadsCount: allRoads.length,
        totalNetworkKm: roundTo(totalNetworkKm, 2),
        roleBreakdown,
        settlements: settlements.map((s) => `${s.name} (${s.placeType})`),
        landuse: { farmlandPolygons, residentialPolygons },
        schools: baseFeatures.schools.length,
        busStops: baseFeatures.busStops.length,
        streetLamps: streetLamps.length,
        trafficAudit: {
          tested: auditReport.segmentsTested,
          covered: auditReport.segmentsWithLiveCoverage,
          missingPct: auditReport.missingCoveragePct
        }
      },
      null,
      2
    )
  );

  await disconnectDatabase();
}

main();
