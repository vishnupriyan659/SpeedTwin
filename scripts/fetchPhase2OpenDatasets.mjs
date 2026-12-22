import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import axios from 'axios';
import { fileURLToPath } from 'url';
import { env } from '../server/src/config/env.js';

/**
 * SpeedTwin V11 Phase 2 — Reproducible Open-Licence Dataset Acquisition Script
 *
 * Fetches compact, lawfully permitted open datasets for NH-332 & SH-58:
 *  1. Open-Meteo Historical Weather Archive (ERA5 reanalysis, CC-BY 4.0) — 30-day hourly + daily sunrise/sunset
 *  2. OpenStreetMap API v0.6 / Overpass supplementary road & POI attributes (ODbL 1.0) — width, surface, lit,
 *     traffic_calming, traffic_sign, access, roundabout, street_lamp, landuse=residential, place=village|hamlet,
 *     schools, hospitals, crossings, bus_stops, buildings.
 *
 * Strictly read-only external GETs within free non-commercial quotas. Generates SHA-256 manifests.
 */

const CORRIDORS = [
  {
    code: 'NH-332',
    slug: 'nh332-koliyanur-valavanur-tn',
    name: 'NH-332 Koliyanur to Valavanur',
    centroid: { lat: 11.926, lng: 79.546 },
    bbox: [79.500, 11.900, 79.575, 11.945] // [west, south, east, north]
  },
  {
    code: 'SH-58',
    slug: 'sh58-chengalpattu-thirukazhukundram-tn',
    name: 'SH-58 Chengalpattu to Thirukazhukundram',
    centroid: { lat: 12.648, lng: 80.032 },
    bbox: [79.995, 12.615, 80.068, 12.680]
  }
];

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex')
  };
}

function parseOsmSupplementaryElements(elements = []) {
  const nodesById = new Map();
  const ways = [];
  const taggedNodes = [];

  for (const el of elements) {
    if (el.type === 'node') {
      nodesById.set(el.id, [el.lon, el.lat]);
      if (el.tags && Object.keys(el.tags).length > 0) taggedNodes.push(el);
    } else if (el.type === 'way') {
      ways.push(el);
    }
  }

  const roads = [];
  const residentialAreas = [];
  const villagesAndHamlets = [];
  const schools = [];
  const hospitals = [];
  const busStops = [];
  const crossings = [];
  const trafficCalming = [];
  const streetLamps = [];
  const warningSigns = [];
  const roundabouts = [];
  const buildingsCount = { ways: 0, centroids: [] };

  const centroidOf = (coords) => {
    let sx = 0;
    let sy = 0;
    for (const c of coords) {
      sx += c[0];
      sy += c[1];
    }
    return [sx / coords.length, sy / coords.length];
  };

  for (const w of ways) {
    const coords = (w.nodes || []).map((id) => nodesById.get(id)).filter(Boolean);
    if (coords.length < 2) continue;
    const t = w.tags || {};

    if (t.highway) {
      roads.push({
        osmId: `way/${w.id}`,
        highway: t.highway,
        name: t.name || t['name:en'] || null,
        ref: t.ref || null,
        oneway: t.oneway || null,
        lanes: t.lanes ? Number(String(t.lanes).split(';')[0]) : null,
        width: t.width || null,
        maxspeed: t.maxspeed || null,
        surface: t.surface || null,
        smoothness: t.smoothness || null,
        shoulder: t.shoulder || t['shoulder:both'] || t['shoulder:left'] || t['shoulder:right'] || null,
        sidewalk: t.sidewalk || t['sidewalk:both'] || t['sidewalk:left'] || t['sidewalk:right'] || null,
        lit: t.lit || null,
        access: t.access || t.motor_vehicle || null,
        divider: t.divider || t.dual_carriageway || t.median || null,
        junction: t.junction || null,
        traffic_calming: t.traffic_calming || null,
        coordinates: coords
      });
      if (t.junction === 'roundabout') {
        roundabouts.push({ osmId: `way/${w.id}`, name: t.name || 'Roundabout', coordinates: centroidOf(coords) });
      }
    }

    if (t.landuse === 'residential' || t.landuse === 'commercial' || t.landuse === 'retail') {
      residentialAreas.push({
        osmId: `way/${w.id}`,
        landuse: t.landuse,
        name: t.name || null,
        coordinates: centroidOf(coords)
      });
    }

    if (t.building) {
      buildingsCount.ways += 1;
      buildingsCount.centroids.push(centroidOf(coords));
    }
    if (t.amenity === 'school' || t.amenity === 'college' || t.building === 'school') {
      schools.push({ osmId: `way/${w.id}`, name: t.name || 'School', coordinates: centroidOf(coords) });
    }
    if (t.amenity === 'hospital' || t.amenity === 'clinic' || t.building === 'hospital') {
      hospitals.push({ osmId: `way/${w.id}`, name: t.name || 'Hospital', coordinates: centroidOf(coords) });
    }
  }

  for (const n of taggedNodes) {
    const t = n.tags || {};
    const c = [n.lon, n.lat];
    if (t.place && ['village', 'hamlet', 'town', 'suburb', 'neighbourhood'].includes(t.place)) {
      villagesAndHamlets.push({ osmId: `node/${n.id}`, place: t.place, name: t.name || t['name:en'] || null, coordinates: c });
    }
    if (t.amenity === 'school' || t.amenity === 'college') {
      schools.push({ osmId: `node/${n.id}`, name: t.name || 'School', coordinates: c });
    }
    if (t.amenity === 'hospital' || t.amenity === 'clinic') {
      hospitals.push({ osmId: `node/${n.id}`, name: t.name || 'Hospital / Clinic', coordinates: c });
    }
    if (t.highway === 'bus_stop' || t.amenity === 'bus_station') {
      busStops.push({ osmId: `node/${n.id}`, name: t.name || 'Bus Stop', coordinates: c });
    }
    if (t.highway === 'crossing' || t.highway === 'traffic_signals') {
      crossings.push({
        osmId: `node/${n.id}`,
        kind: t.highway === 'traffic_signals' ? 'CONTROLLED' : t.crossing || 'MARKED',
        coordinates: c
      });
    }
    if (t.traffic_calming) {
      trafficCalming.push({ osmId: `node/${n.id}`, kind: t.traffic_calming, coordinates: c });
    }
    if (t.highway === 'street_lamp') {
      streetLamps.push({ osmId: `node/${n.id}`, coordinates: c });
    }
    if (t.traffic_sign || t.hazard) {
      warningSigns.push({
        osmId: `node/${n.id}`,
        traffic_sign: t.traffic_sign || null,
        hazard: t.hazard || null,
        coordinates: c
      });
    }
  }

  return {
    rawElementCount: elements.length,
    counts: {
      roads: roads.length,
      buildings: buildingsCount.ways,
      residentialAreas: residentialAreas.length,
      villagesAndHamlets: villagesAndHamlets.length,
      schools: schools.length,
      hospitals: hospitals.length,
      busStops: busStops.length,
      crossings: crossings.length,
      trafficCalming: trafficCalming.length,
      streetLamps: streetLamps.length,
      warningSigns: warningSigns.length,
      roundabouts: roundabouts.length
    },
    roads,
    residentialAreas,
    villagesAndHamlets,
    schools,
    hospitals,
    busStops,
    crossings,
    trafficCalming,
    streetLamps,
    warningSigns,
    roundabouts,
    buildingCentroids: buildingsCount.centroids
  };
}

export async function fetchOpenMeteoHistoricalWeather() {
  const startDate = '2026-11-15';
  const endDate = '2026-12-14';
  const records = {};

  for (const corr of CORRIDORS) {
    const res = await axios.get('https://archive-api.open-meteo.com/v1/archive', {
      params: {
        latitude: corr.centroid.lat,
        longitude: corr.centroid.lng,
        start_date: startDate,
        end_date: endDate,
        hourly: 'temperature_2m,precipitation,rain,cloud_cover,weather_code,wind_speed_10m',
        daily: 'sunrise,sunset,precipitation_sum,temperature_2m_max,temperature_2m_min,weather_code',
        timezone: 'Asia/Kolkata'
      },
      timeout: 15000
    });
    records[corr.slug] = {
      corridorCode: corr.code,
      corridorName: corr.name,
      latitude: res.data.latitude,
      longitude: res.data.longitude,
      elevationM: res.data.elevation,
      timezone: res.data.timezone,
      hourlyUnits: res.data.hourly_units,
      dailyUnits: res.data.daily_units,
      daily: res.data.daily,
      hourly: res.data.hourly
    };
  }

  const outPath = path.join(env.ROOT_DIR, 'datasets', 'cached', 'openmeteo_historical_weather_nh332_sh58.json');
  const payload = {
    datasetId: 'DS-OPENMETEO-ERA5-TN-2026',
    datasetVersion: '1.0.0',
    provider: 'Open-Meteo Historical Weather Archive (ECMWF ERA5 / ERA5-Land Reanalysis)',
    sourceUrl: 'https://archive-api.open-meteo.com/v1/archive',
    retrievedAt: new Date().toISOString(),
    temporalCoverage: { startDate, endDate, timezone: 'Asia/Kolkata' },
    spatialResolution: '~9-25 km ERA5-Land / ERA5 reanalysis grid (NOT micro-scale roadside weather sensor)',
    measurementOrModelStatus: 'METEOROLOGICAL_REANALYSIS_MODEL',
    licence: 'Creative Commons Attribution 4.0 International (CC BY 4.0)',
    attribution: 'Weather data by Open-Meteo.com (ECMWF ERA5 / Copernicus Climate Change Service, CC BY 4.0)',
    reliabilityLimitations: [
      'Reanalysis grid averages over ~9-25 km; localized rural road fog or flash rain cells may differ.',
      'Atmospheric weather data is NOT geometric roadway Stopping Sight Distance (SSD) and cannot alone classify a road as safe or unsafe.'
    ],
    corridors: records
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
  return { outPath, ...sha256File(outPath) };
}

export async function fetchOsmEnrichmentSnapshots() {
  const results = {};
  for (const corr of CORRIDORS) {
    const [west, south, east, north] = corr.bbox;
    const osmUrl = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${west},${south},${east},${north}`;
    try {
      const res = await axios.get(osmUrl, {
        headers: { 'User-Agent': 'SpeedTwin-V11-RoadSafetyResearch/11.2', Accept: 'application/json' },
        timeout: 45000
      });
      const parsed = parseOsmSupplementaryElements(res.data?.elements || []);
      const outFile = path.join(
        env.ROOT_DIR,
        'datasets',
        'cached',
        `osm_v06_enrichment_${corr.code.toLowerCase().replace(/[^a-z0-9]/g, '')}.json`
      );
      const payload = {
        datasetId: `DS-OSM-V06-ENRICH-${corr.code}`,
        datasetVersion: '2026-12-21',
        provider: 'OpenStreetMap API v0.6',
        sourceUrl: osmUrl,
        retrievedAt: new Date().toISOString(),
        bbox: corr.bbox,
        licence: 'Open Database License (ODbL) 1.0',
        attribution: '© OpenStreetMap contributors (ODbL 1.0)',
        ...parsed
      };
      fs.writeFileSync(outFile, JSON.stringify(payload, null, 2), 'utf8');
      results[corr.code] = { ok: true, outFile, counts: parsed.counts, ...sha256File(outFile) };
    } catch (err) {
      results[corr.code] = { ok: false, error: err.message };
    }
  }
  return results;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  (async () => {
    const weather = await fetchOpenMeteoHistoricalWeather();
    const osm = await fetchOsmEnrichmentSnapshots();
    console.log(JSON.stringify({ weather, osm }, null, 2));
  })().catch((err) => {
    console.error('[FetchOpenDatasets] Error:', err.message);
    process.exit(1);
  });
}
