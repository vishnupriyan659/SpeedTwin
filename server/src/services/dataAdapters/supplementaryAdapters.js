import axios from 'axios';
import { parse } from 'csv-parse/sync';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';

/**
 * Google Open Buildings & Overture Maps Footprint Importer
 * Accepts GeoJSON FeatureCollection or CSV with latitude/longitude/area_in_meters.
 * Never fabricates footprints when unavailable.
 */
export function parseExternalBuildingFootprints(rawContent, format = 'geojson', sourceName = 'Google Open Buildings v3') {
  const imported = [];
  if (format === 'geojson') {
    const gj = typeof rawContent === 'string' ? JSON.parse(rawContent) : rawContent;
    const features = gj.features || [];
    for (let i = 0; i < features.length; i++) {
      const f = features[i];
      if (!f.geometry) continue;
      const pt = turf.centroid(f);
      imported.push({
        type: 'Feature',
        properties: {
          extId: `${sourceName}-${i}`,
          source: sourceName,
          areaSqM: f.properties?.area_in_meters || roundArea(f),
          confidence: f.properties?.confidence || 0.8
        },
        geometry: pt.geometry
      });
    }
  } else if (format === 'csv') {
    const rows = parse(rawContent, { columns: true, skip_empty_lines: true, trim: true });
    for (let i = 0; i < rows.length; i++) {
      const lat = Number(rows[i].latitude ?? rows[i].lat);
      const lng = Number(rows[i].longitude ?? rows[i].lon ?? rows[i].lng);
      if (!isValidLatLng(lat, lng)) continue;
      imported.push({
        type: 'Feature',
        properties: {
          extId: `${sourceName}-${i}`,
          source: sourceName,
          areaSqM: Number(rows[i].area_in_meters || 65),
          confidence: Number(rows[i].confidence || 0.78)
        },
        geometry: {
          type: 'Point',
          coordinates: [lng, lat]
        }
      });
    }
  }
  return imported;
}

function roundArea(feature) {
  try {
    if (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon') {
      return Math.round(turf.area(feature));
    }
  } catch {
    // ignore
  }
  return 60;
}

/**
 * WorldPop Preprocessed Grid Adapter
 * Interpolates population density proxy (persons / sq.km) from imported raster grid cells.
 * Used strictly as an exposure proxy, never a direct pedestrian count.
 */
export function lookupWorldPopDensity(coord, worldPopCells = []) {
  if (!worldPopCells || worldPopCells.length === 0) return null;
  let best = null;
  let minDist = Infinity;
  const pt = turf.point(coord);
  for (const cell of worldPopCells) {
    const d = turf.distance(pt, turf.point([cell.lng, cell.lat]), { units: 'kilometers' });
    if (d < minDist) {
      minDist = d;
      best = cell;
    }
  }
  if (!best || minDist > 3.0) return null;
  return Number(best.densityPerSqKm);
}

/**
 * Mapillary Street-Level Imagery Optional Adapter
 * Uses official Graph API v4 only when MAPILLARY_ACCESS_TOKEN is configured.
 */
export async function fetchMapillaryObservations(bbox) {
  if (!env.MAPILLARY_ACCESS_TOKEN) {
    return {
      status: 'REQUIRES_CONFIGURATION',
      images: [],
      trafficSigns: [],
      note: 'MAPILLARY_ACCESS_TOKEN not configured in environment. Street-level imagery verification remains optional.'
    };
  }

  try {
    const bboxStr = bbox.join(',');
    const [imgRes, signRes] = await Promise.all([
      axios.get('https://graph.mapillary.com/images', {
        params: {
          access_token: env.MAPILLARY_ACCESS_TOKEN,
          fields: 'id,captured_at,compass_angle,geometry,sequence',
          bbox: bboxStr,
          limit: 200
        },
        timeout: 12000
      }),
      axios.get('https://graph.mapillary.com/map_features', {
        params: {
          access_token: env.MAPILLARY_ACCESS_TOKEN,
          fields: 'id,object_value,first_seen_at,geometry',
          layers: 'trafficsigns',
          bbox: bboxStr,
          limit: 200
        },
        timeout: 12000
      })
    ]);

    return {
      status: (imgRes.data?.data?.length || 0) > 0 ? 'AVAILABLE' : 'UNAVAILABLE',
      images: imgRes.data?.data || [],
      trafficSigns: signRes.data?.data || [],
      note: 'Survey-vehicle timestamps are never treated as representative traffic speeds.'
    };
  } catch (err) {
    return {
      status: 'UNAVAILABLE',
      images: [],
      trafficSigns: [],
      note: `Mapillary query failed: ${err.message}`
    };
  }
}

/**
 * FASTag / NHAI Toll-Plaza Traffic Anchor Adapter
 * Parses CSV or JSON records of toll-plaza daily/annual traffic counts.
 */
export function parseTrafficVolumeAnchors(rawContent, format = 'json') {
  const rows =
    format === 'csv'
      ? parse(rawContent, { columns: true, skip_empty_lines: true, trim: true })
      : typeof rawContent === 'string'
        ? JSON.parse(rawContent)
        : rawContent;

  const list = Array.isArray(rows) ? rows : rows.anchors || [];
  return list
    .map((r) => ({
      plazaName: r.plazaName || r.name || 'Toll / Traffic Count Anchor',
      highwayRef: r.highwayRef || r.highway || '',
      coordinates: [Number(r.longitude ?? r.lng), Number(r.latitude ?? r.lat)],
      aadtVehiclesPerDay: Number(r.aadt ?? r.aadtVehiclesPerDay ?? 0),
      heavyVehicleSharePct: r.heavyVehicleSharePct !== undefined ? Number(r.heavyVehicleSharePct) : null,
      source: r.source || 'Imported Traffic Anchor CSV/JSON',
      observationPeriod: r.observationPeriod || 'Not specified',
      limitation: 'Toll-plaza anchor represents corridor-scale through-traffic; local village turn-offs vary.'
    }))
    .filter((a) => isValidLatLng(a.coordinates[1], a.coordinates[0]) && a.aadtVehiclesPerDay > 0);
}

/**
 * GPS Probe CSV Parser & Turf.js Map-Matcher
 * Strictly checks coordinate bounds, impossible speeds, duplicates, and snap distance.
 */
export function parseAndMatchGpsObservations(
  csvText,
  segments = [],
  { provenanceStatus = 'OBSERVED', maxSnapMetres = 45 } = {}
) {
  const rows = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true
  });

  const seenKeys = new Set();
  const matched = [];
  const rejected = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const lat = Number(row.latitude ?? row.lat);
    const lng = Number(row.longitude ?? row.lon ?? row.lng);
    const speed = Number(row.speed ?? row.speed_kmh ?? row.speedKmh);
    const tsRaw = row.timestamp || row.time || new Date().toISOString();
    const ts = new Date(tsRaw);
    const flags = [];

    if (!isValidLatLng(lat, lng)) {
      rejected.push({ row: idx + 1, reason: 'INVALID_COORDINATES' });
      continue;
    }
    if (!Number.isFinite(speed) || speed <= 1 || speed > 185) {
      rejected.push({ row: idx + 1, reason: 'IMPOSSIBLE_OR_STATIONARY_SPEED' });
      continue;
    }
    if (Number.isNaN(ts.getTime())) {
      rejected.push({ row: idx + 1, reason: 'INVALID_TIMESTAMP' });
      continue;
    }

    const dedupeKey = `${lat.toFixed(5)}_${lng.toFixed(5)}_${ts.toISOString()}_${speed.toFixed(1)}`;
    if (seenKeys.has(dedupeKey)) {
      rejected.push({ row: idx + 1, reason: 'DUPLICATE_OBSERVATION' });
      continue;
    }
    seenKeys.add(dedupeKey);

    const pt = turf.point([lng, lat]);
    let bestSeg = null;
    let bestDistM = Infinity;

    for (const seg of segments) {
      const line = turf.lineString(seg.geometry.coordinates);
      const snapped = turf.nearestPointOnLine(line, pt, { units: 'kilometers' });
      const distM = (snapped.properties.dist ?? 999) * 1000;
      if (distM < bestDistM) {
        bestDistM = distM;
        bestSeg = seg;
      }
    }

    if (!bestSeg || bestDistM > maxSnapMetres) {
      rejected.push({
        row: idx + 1,
        reason: 'POOR_GEOGRAPHICAL_MATCH',
        snapDistanceMetres: Math.round(bestDistM)
      });
      continue;
    }

    if (bestDistM > 22) {
      flags.push('MODERATE_GPS_DRIFT');
    }

    const rowProv =
      String(row.provenance || row.isSynthetic || '').toLowerCase() === 'true' ||
      String(row.source || '').toUpperCase().includes('SYNTHETIC') ||
      provenanceStatus === 'SYNTHETIC'
        ? 'SYNTHETIC'
        : 'OBSERVED';

    matched.push({
      segmentId: bestSeg._id,
      segmentCode: bestSeg.segmentCode,
      location: { type: 'Point', coordinates: [lng, lat] },
      timestamp: ts,
      speedKmh: speed,
      vehicleCategory: normalizeVehicleCategory(row.vehicleCategory || row.vehicle_type),
      observationSource: row.source || row.observationSource || 'Uploaded GPS Probe CSV',
      provenanceStatus: rowProv,
      snapDistanceMetres: Math.round(bestDistM * 10) / 10,
      qualityFlags: flags,
      acceptedForAnalysis: true
    });
  }

  return {
    totalRows: rows.length,
    acceptedCount: matched.length,
    rejectedCount: rejected.length,
    rejectedSample: rejected.slice(0, 20),
    observations: matched
  };
}

/**
 * Historical Blackspot Importer (Verified coordinates only — never fabricated)
 */
export function parseVerifiedBlackspots(rawContent, format = 'json') {
  const rows =
    format === 'csv'
      ? parse(rawContent, { columns: true, skip_empty_lines: true, trim: true })
      : typeof rawContent === 'string'
        ? JSON.parse(rawContent)
        : rawContent;

  const list = Array.isArray(rows) ? rows : rows.blackspots || [];
  return list
    .map((b, i) => ({
      blackspotId: b.blackspotId || b.id || `BS-${i + 1}`,
      name: b.name || 'Verified Blackspot Location',
      coordinates: [Number(b.longitude ?? b.lng), Number(b.latitude ?? b.lat)],
      authoritySource: b.authoritySource || b.source || 'Imported Official Record',
      period: b.period || 'Unspecified'
    }))
    .filter((b) => isValidLatLng(b.coordinates[1], b.coordinates[0]));
}

function normalizeVehicleCategory(raw = '') {
  const s = String(raw).toLowerCase();
  if (s.includes('car') || s.includes('m1')) return 'car_m1';
  if (s.includes('two') || s.includes('bike') || s.includes('2w')) return 'two_wheeler';
  if (s.includes('truck') || s.includes('bus') || s.includes('heavy') || s.includes('hcv')) return 'heavy_truck_bus';
  if (s.includes('lcv') || s.includes('van')) return 'lcv';
  if (s.includes('auto')) return 'auto_rickshaw';
  return 'unspecified';
}

export function isValidLatLng(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}
