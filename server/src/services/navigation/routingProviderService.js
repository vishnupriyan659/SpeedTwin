import axios from 'axios';
import crypto from 'crypto';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';
import { GeocodeCache, NavigationRoute } from '../../models/index.js';
import { roundTo } from '../../utils/stats.js';

/**
 * PHASE 1 — DESTINATION-BASED GEOCODING & ROUTING PROVIDER ADAPTER SERVICE
 *
 * Provider Adapter Architecture:
 *  - Geocoding / Autocomplete / Reverse: TomTom Search API v2 (primary when TOMTOM_API_KEY configured)
 *    with OpenStreetMap Nominatim fallback + MongoDB 24h GeocodeCache.
 *  - Routing: TomTom Routing API v1 (primary, traffic-aware, vehicle-mode aware, turn-by-turn text)
 *    with OSRM Public Router fallback + MongoDB 15m NavigationRoute cache.
 *
 * NEVER fabricates route geometry, distances, or turn-by-turn instructions.
 */

const NOMINATIM_UA = 'SpeedTwin-V10-RuralSafetyDigitalTwin/10.0 (IIT-Madras-Hackathon-2027)';

function normalizeVehicleMode(vehicleCategory = 'car') {
  const v = String(vehicleCategory || 'car').toLowerCase();
  if (['motorcycle', 'two_wheeler', 'bike'].includes(v)) return 'motorcycle';
  if (['bus'].includes(v)) return 'bus';
  if (['truck', 'lcv', 'heavy'].includes(v)) return 'truck';
  return 'car';
}

export async function geocodeLocation(query, { limit = 5, countrySet = 'IN' } = {}) {
  const cleanQ = String(query || '').trim();
  if (cleanQ.length < 2) {
    const err = new Error('Search query must be at least 2 characters.');
    err.statusCode = 400;
    throw err;
  }

  const cacheKey = `geo2_${countrySet}_${limit}_${cleanQ.toLowerCase()}`;
  const cached = await GeocodeCache.findOne({ cacheKey, expiresAt: { $gt: new Date() } }).lean().catch(() => null);
  if (cached) {
    return { ...cached.payload, cacheHit: true, dataClassification: 'CACHED_REAL_DATA' };
  }

  let results = [];
  let provider = null;
  const errors = [];
  const primaryToken = cleanQ.split(',')[0].trim().toLowerCase();
  const asksForStreet = /\b(road|rd|street|st|salai|highway|nh|sh|avenue|lane|flyover|bypass)\b/i.test(primaryToken);

  const tokenMatchesText = (text = '') => {
    const norm = String(text || '').toLowerCase();
    if (!primaryToken || primaryToken.length < 3) return true;
    if (norm.includes(primaryToken)) return true;
    // Handle common Tamil transliteration variants (e.g. Thirukazhukundram <-> Tirukalukunram, Villupuram <-> Viluppuram)
    const skeleton = primaryToken.replace(/h/g, '').replace(/z/g, '').replace(/l+/g, 'l').slice(0, 6);
    const normSkel = norm.replace(/h/g, '').replace(/z/g, '').replace(/l+/g, 'l');
    return skeleton.length >= 4 && normSkel.includes(skeleton);
  };

  // Primary Adapter: TomTom Search API v2
  let tomtomNeedsPlaceFallback = false;
  if (env.TOMTOM_API_KEY) {
    try {
      const res = await axios.get(
        `https://api.tomtom.com/search/2/geocode/${encodeURIComponent(cleanQ)}.json`,
        {
          params: { key: env.TOMTOM_API_KEY, limit: Math.min(10, Number(limit) || 5), countrySet },
          timeout: 8000
        }
      );
      const rawResults = (res.data?.results || [])
        .filter((r) => r.position?.lat != null && r.position?.lon != null)
        .map((r) => ({
          id: r.id || `tt-${r.position.lat}-${r.position.lon}`,
          entityType: r.type || 'Unknown',
          label: r.address?.freeformAddress || cleanQ,
          municipality: r.address?.municipality || r.address?.countrySecondarySubdivision || '',
          state: r.address?.countrySubdivisionName || r.address?.countrySubdivision || '',
          country: r.address?.country || 'India',
          latitude: Number(r.position.lat),
          longitude: Number(r.position.lon),
          confidence: r.score != null ? roundTo(Math.min(1, r.score / 10), 2) : null
        }));

      // Prefer Geography (town/village/municipality) matches over Street matches when query is a place name
      rawResults.sort((a, b) => {
        const aGeo = !asksForStreet && a.entityType === 'Geography' ? 1 : 0;
        const bGeo = !asksForStreet && b.entityType === 'Geography' ? 1 : 0;
        if (aGeo !== bGeo) return bGeo - aGeo;
        const aTok = tokenMatchesText(a.label) ? 1 : 0;
        const bTok = tokenMatchesText(b.label) ? 1 : 0;
        if (aTok !== bTok) return bTok - aTok;
        return (b.confidence || 0) - (a.confidence || 0);
      });

      results = rawResults;
      provider = 'TOMTOM_SEARCH_V2';

      // BUG-QA-02 FIX: If TomTom fell back to a Street (e.g., "Thirukazukundram Road, Chengalpattu")
      // or a parent district dropping the requested rural town (e.g., "Villupuram" for "Valavanur"),
      // cross-check OSM Nominatim for the exact rural town/village match.
      const top = results[0];
      if (
        !top ||
        (!asksForStreet && top.entityType === 'Street') ||
        !tokenMatchesText(top.label)
      ) {
        tomtomNeedsPlaceFallback = true;
      }
    } catch (e) {
      errors.push(`TomTom Search: ${e.message}`);
    }
  }

  // Fallback / Rural-Town Disambiguation Adapter: Nominatim OpenStreetMap
  if (results.length === 0 || tomtomNeedsPlaceFallback) {
    try {
      const res = await axios.get('https://nominatim.openstreetmap.org/search', {
        params: { q: cleanQ, format: 'json', limit: Math.min(8, Number(limit) || 5), countrycodes: countrySet.toLowerCase(), addressdetails: 1 },
        headers: { 'User-Agent': NOMINATIM_UA },
        timeout: 9000
      });
      const osmResults = (res.data || []).map((r) => ({
        id: `osm-${r.place_id}`,
        entityType: r.addresstype || r.type || 'place',
        label: r.display_name,
        municipality: r.address?.city || r.address?.town || r.address?.village || r.address?.county || '',
        state: r.address?.state || '',
        country: r.address?.country || 'India',
        latitude: Number(r.lat),
        longitude: Number(r.lon),
        confidence: r.importance != null ? roundTo(Math.min(1, Number(r.importance)), 2) : null
      }));
      if (osmResults.length > 0 && (results.length === 0 || tokenMatchesText(osmResults[0].label))) {
        results = osmResults;
        provider = 'OSM_NOMINATIM';
      }
    } catch (e) {
      errors.push(`Nominatim: ${e.message}`);
    }
  }

  if (!provider) {
    const err = new Error(`Geocoding providers unavailable: ${errors.join(' | ')}`);
    err.statusCode = 503;
    throw err;
  }

  const ambiguous =
    results.length > 1 &&
    results[0].latitude != null &&
    results[1].latitude != null &&
    turf.distance(
      turf.point([results[0].longitude, results[0].latitude]),
      turf.point([results[1].longitude, results[1].latitude]),
      { units: 'kilometers' }
    ) > 10;

  const payload = {
    query: cleanQ,
    provider,
    dataClassification: 'LIVE_EXTERNAL_DATA',
    timestamp: new Date().toISOString(),
    resultCount: results.length,
    ambiguous,
    results
  };

  if (results.length > 0) {
    await GeocodeCache.findOneAndUpdate(
      { cacheKey },
      {
        $set: {
          cacheKey,
          queryType: 'GEOCODE',
          provider,
          payload,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        }
      },
      { upsert: true }
    ).catch(() => {});
  }

  return { ...payload, cacheHit: false };
}

export async function autocompleteLocations(query, { limit = 6, countrySet = 'IN', lat = null, lng = null } = {}) {
  const cleanQ = String(query || '').trim();
  if (cleanQ.length < 2) {
    const err = new Error('Autocomplete query must be at least 2 characters.');
    err.statusCode = 400;
    throw err;
  }

  const cacheKey = `auto_${countrySet}_${limit}_${cleanQ.toLowerCase()}`;
  const cached = await GeocodeCache.findOne({ cacheKey, expiresAt: { $gt: new Date() } }).lean().catch(() => null);
  if (cached) {
    return { ...cached.payload, cacheHit: true, dataClassification: 'CACHED_REAL_DATA' };
  }

  if (env.TOMTOM_API_KEY) {
    try {
      const params = {
        key: env.TOMTOM_API_KEY,
        typeahead: true,
        limit: Math.min(10, Number(limit) || 6),
        countrySet
      };
      if (lat != null && lng != null) {
        params.lat = Number(lat);
        params.lon = Number(lng);
      }
      const res = await axios.get(
        `https://api.tomtom.com/search/2/search/${encodeURIComponent(cleanQ)}.json`,
        { params, timeout: 8000 }
      );
      const suggestions = (res.data?.results || [])
        .filter((r) => r.position?.lat != null)
        .map((r) => ({
          id: r.id,
          label: r.poi?.name ? `${r.poi.name}, ${r.address?.freeformAddress || ''}` : r.address?.freeformAddress || cleanQ,
          category: r.type || 'Place',
          latitude: Number(r.position.lat),
          longitude: Number(r.position.lon)
        }));

      const payload = {
        query: cleanQ,
        provider: 'TOMTOM_SEARCH_TYPEAHEAD_V2',
        dataClassification: 'LIVE_EXTERNAL_DATA',
        timestamp: new Date().toISOString(),
        suggestions
      };
      await GeocodeCache.findOneAndUpdate(
        { cacheKey },
        { $set: { cacheKey, queryType: 'AUTOCOMPLETE', provider: payload.provider, payload, expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000) } },
        { upsert: true }
      ).catch(() => {});
      return { ...payload, cacheHit: false };
    } catch {
      // Fallback to geocodeLocation (Nominatim)
    }
  }

  const geo = await geocodeLocation(cleanQ, { limit, countrySet });
  return {
    query: cleanQ,
    provider: geo.provider,
    dataClassification: geo.dataClassification,
    timestamp: geo.timestamp,
    cacheHit: geo.cacheHit,
    suggestions: geo.results.map((r) => ({
      id: r.id,
      label: r.label,
      category: 'Place',
      latitude: r.latitude,
      longitude: r.longitude
    }))
  };
}

export async function reverseGeocodePoint(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    const err = new Error('Valid numeric latitude and longitude are required.');
    err.statusCode = 400;
    throw err;
  }

  const cacheKey = `rev_${lat.toFixed(4)}_${lng.toFixed(4)}`;
  const cached = await GeocodeCache.findOne({ cacheKey, expiresAt: { $gt: new Date() } }).lean().catch(() => null);
  if (cached) return { ...cached.payload, cacheHit: true, dataClassification: 'CACHED_REAL_DATA' };

  let result = null;
  let provider = null;

  if (env.TOMTOM_API_KEY) {
    try {
      const res = await axios.get(
        `https://api.tomtom.com/search/2/reverseGeocode/${lat.toFixed(6)},${lng.toFixed(6)}.json`,
        { params: { key: env.TOMTOM_API_KEY }, timeout: 8000 }
      );
      const addr = res.data?.addresses?.[0]?.address;
      if (addr) {
        result = {
          label: addr.freeformAddress || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          roadName: addr.streetName || addr.street || '',
          municipality: addr.municipality || '',
          state: addr.countrySubdivisionName || addr.countrySubdivision || '',
          latitude: lat,
          longitude: lng
        };
        provider = 'TOMTOM_REVERSE_GEOCODE_V2';
      }
    } catch {
      // fall through
    }
  }

  if (!result) {
    try {
      const res = await axios.get('https://nominatim.openstreetmap.org/reverse', {
        params: { lat, lon: lng, format: 'json', addressdetails: 1 },
        headers: { 'User-Agent': NOMINATIM_UA },
        timeout: 9000
      });
      result = {
        label: res.data?.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        roadName: res.data?.address?.road || '',
        municipality: res.data?.address?.city || res.data?.address?.town || res.data?.address?.village || '',
        state: res.data?.address?.state || '',
        latitude: lat,
        longitude: lng
      };
      provider = 'OSM_NOMINATIM_REVERSE';
    } catch (e) {
      const err = new Error(`Reverse geocoding unavailable: ${e.message}`);
      err.statusCode = 503;
      throw err;
    }
  }

  const payload = {
    provider,
    dataClassification: 'LIVE_EXTERNAL_DATA',
    timestamp: new Date().toISOString(),
    location: result
  };
  await GeocodeCache.findOneAndUpdate(
    { cacheKey },
    { $set: { cacheKey, queryType: 'REVERSE', provider, payload, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } },
    { upsert: true }
  ).catch(() => {});
  return { ...payload, cacheHit: false };
}

async function resolveEndpoint(input, roleName) {
  if (!input) {
    const err = new Error(`${roleName} is required (provide { latitude, longitude } or place name string).`);
    err.statusCode = 400;
    throw err;
  }
  if (typeof input === 'string') {
    const geo = await geocodeLocation(input, { limit: 1 });
    if (!geo.results.length) {
      const err = new Error(`Could not geocode ${roleName}: "${input}".`);
      err.statusCode = 404;
      throw err;
    }
    const top = geo.results[0];
    return { label: top.label, latitude: top.latitude, longitude: top.longitude };
  }
  const lat = Number(input.latitude ?? input.lat);
  const lng = Number(input.longitude ?? input.lng ?? input.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    if (input.query || input.label) return resolveEndpoint(input.query || input.label, roleName);
    const err = new Error(`Invalid coordinates for ${roleName}.`);
    err.statusCode = 400;
    throw err;
  }
  return {
    label: input.label || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    latitude: lat,
    longitude: lng
  };
}

/**
 * Calculates a real, connected road route between any supported origin and destination.
 */
export async function calculateNavigationRoute({
  origin,
  destination,
  vehicleCategory = 'car',
  includeAlternatives = true,
  forceRefresh = false
}) {
  const startedAtMs = Date.now();
  const [resolvedOrigin, resolvedDest] = await Promise.all([
    resolveEndpoint(origin, 'origin'),
    resolveEndpoint(destination, 'destination')
  ]);
  const vehMode = normalizeVehicleMode(vehicleCategory);

  const straightKm = turf.distance(
    turf.point([resolvedOrigin.longitude, resolvedOrigin.latitude]),
    turf.point([resolvedDest.longitude, resolvedDest.latitude]),
    { units: 'kilometers' }
  );
  if (straightKm < 0.05) {
    const err = new Error('Origin and destination are too close (< 50 m) to calculate a navigation route.');
    err.statusCode = 400;
    throw err;
  }
  if (straightKm > 600) {
    const err = new Error('Single navigation route exceeds 600 km straight-line prototype limit.');
    err.statusCode = 400;
    throw err;
  }

  const cacheKey = crypto
    .createHash('sha1')
    .update(
      `${resolvedOrigin.latitude.toFixed(4)},${resolvedOrigin.longitude.toFixed(4)}->${resolvedDest.latitude.toFixed(4)},${resolvedDest.longitude.toFixed(4)}|${vehMode}`
    )
    .digest('hex');

  if (!forceRefresh) {
    const cached = await NavigationRoute.findOne({
      cacheKey,
      $or: [{ cacheExpiresAt: { $gt: new Date() } }, { cacheExpiresAt: { $exists: false }, expiresAt: { $gt: new Date() } }]
    })
      .lean()
      .catch(() => null);
    if (cached) {
      return { ...cached, cacheHit: true, dataClassification: 'CACHED_REAL_DATA' };
    }
  }

  let parsedRoute = null;
  const providerErrors = [];

  // Primary Routing Adapter: TomTom Routing API v1
  if (env.TOMTOM_API_KEY) {
    try {
      const locs = `${resolvedOrigin.latitude.toFixed(6)},${resolvedOrigin.longitude.toFixed(6)}:${resolvedDest.latitude.toFixed(6)},${resolvedDest.longitude.toFixed(6)}`;
      const res = await axios.get(`https://api.tomtom.com/routing/1/calculateRoute/${locs}/json`, {
        params: {
          key: env.TOMTOM_API_KEY,
          instructionsType: 'text',
          routeType: 'fastest',
          traffic: 'true',
          travelMode: vehMode,
          maxAlternatives: includeAlternatives ? 1 : 0,
          computeBestOrder: false
        },
        timeout: 12000
      });
      const routes = res.data?.routes || [];
      if (routes.length > 0 && routes[0].legs?.[0]?.points?.length >= 2) {
        const primary = routes[0];
        const coords = primary.legs.flatMap((leg) =>
          (leg.points || []).map((pt) => [Number(pt.longitude), Number(pt.latitude)])
        );
        const rawInstr = primary.guidance?.instructions || [];
        const instructions = rawInstr.map((ins, i) => ({
          index: i,
          text: ins.message || `${ins.maneuver || 'Continue'} on ${ins.street || 'road'}`,
          maneuverType: ins.maneuver || 'STRAIGHT',
          routeOffsetMetres: Number(ins.routeOffsetInMeters || 0),
          distanceToNextMetres:
            i < rawInstr.length - 1
              ? Math.max(0, Number(rawInstr[i + 1].routeOffsetInMeters || 0) - Number(ins.routeOffsetInMeters || 0))
              : Math.max(0, Number(primary.summary.lengthInMeters || 0) - Number(ins.routeOffsetInMeters || 0)),
          roadName: ins.street || (ins.roadNumbers || []).join('/') || '',
          location: ins.point ? [Number(ins.point.longitude), Number(ins.point.latitude)] : coords[0]
        }));
        const alts = routes.slice(1).map((alt, idx) => ({
          alternativeIndex: idx + 1,
          totalDistanceKm: roundTo((alt.summary?.lengthInMeters || 0) / 1000, 2),
          estimatedDurationMinutes: roundTo((alt.summary?.travelTimeInSeconds || 0) / 60, 1),
          trafficDelayMinutes: roundTo((alt.summary?.trafficDelayInSeconds || 0) / 60, 1)
        }));
        const fullAlternatives = routes
          .slice(1)
          .map((alt, idx) => {
            const altCoords = (alt.legs || []).flatMap((leg) =>
              (leg.points || []).map((pt) => [Number(pt.longitude), Number(pt.latitude)])
            );
            if (altCoords.length < 2) return null;
            return {
              alternativeIndex: idx + 1,
              totalDistanceMetres: Number(alt.summary?.lengthInMeters || 0),
              totalDistanceKm: roundTo((alt.summary?.lengthInMeters || 0) / 1000, 2),
              estimatedDurationSeconds: Number(alt.summary?.travelTimeInSeconds || 0),
              estimatedDurationMinutes: roundTo((alt.summary?.travelTimeInSeconds || 0) / 60, 1),
              trafficDelaySeconds: Number(alt.summary?.trafficDelayInSeconds || 0),
              geometry: { type: 'LineString', coordinates: altCoords }
            };
          })
          .filter(Boolean);

        parsedRoute = {
          provider: 'TOMTOM_ROUTING_V1',
          totalDistanceMetres: Number(primary.summary.lengthInMeters),
          estimatedDurationSeconds: Number(primary.summary.travelTimeInSeconds),
          trafficDelaySeconds: Number(primary.summary.trafficDelayInSeconds || 0),
          coordinates: coords,
          instructions,
          alternativesSummary: alts,
          alternatives: fullAlternatives
        };
      }
    } catch (e) {
      providerErrors.push(`TomTom Routing: ${e.message}`);
    }
  }

  // Fallback Routing Adapter: OSRM Public Router
  if (!parsedRoute) {
    try {
      const coordsParam = `${resolvedOrigin.longitude.toFixed(6)},${resolvedOrigin.latitude.toFixed(6)};${resolvedDest.longitude.toFixed(6)},${resolvedDest.latitude.toFixed(6)}`;
      const res = await axios.get(`https://router.project-osrm.org/route/v1/driving/${coordsParam}`, {
        params: {
          overview: 'full',
          geometries: 'geojson',
          steps: 'true',
          alternatives: includeAlternatives ? 'true' : 'false'
        },
        timeout: 12000
      });
      const routes = res.data?.routes || [];
      if (routes.length > 0 && routes[0].geometry?.coordinates?.length >= 2) {
        const primary = routes[0];
        let offsetM = 0;
        const instructions = [];
        let idxCounter = 0;
        for (const leg of primary.legs || []) {
          for (const st of leg.steps || []) {
            const mod = st.maneuver?.modifier ? ` ${st.maneuver.modifier}` : '';
            const rName = st.name || st.ref || 'road';
            instructions.push({
              index: idxCounter++,
              text: `${st.maneuver?.type || 'continue'}${mod} onto ${rName}`.trim(),
              maneuverType: String(st.maneuver?.type || 'CONTINUE').toUpperCase(),
              routeOffsetMetres: Math.round(offsetM),
              distanceToNextMetres: Math.round(st.distance || 0),
              roadName: rName,
              location: st.maneuver?.location || primary.geometry.coordinates[0]
            });
            offsetM += Number(st.distance || 0);
          }
        }
        const alts = routes.slice(1).map((alt, idx) => ({
          alternativeIndex: idx + 1,
          totalDistanceKm: roundTo((alt.distance || 0) / 1000, 2),
          estimatedDurationMinutes: roundTo((alt.duration || 0) / 60, 1),
          trafficDelayMinutes: 0
        }));
        const fullAlternatives = routes
          .slice(1)
          .map((alt, idx) => {
            const altCoords = alt.geometry?.coordinates || [];
            if (altCoords.length < 2) return null;
            return {
              alternativeIndex: idx + 1,
              totalDistanceMetres: Math.round(alt.distance || 0),
              totalDistanceKm: roundTo((alt.distance || 0) / 1000, 2),
              estimatedDurationSeconds: Math.round(alt.duration || 0),
              estimatedDurationMinutes: roundTo((alt.duration || 0) / 60, 1),
              trafficDelaySeconds: 0,
              geometry: { type: 'LineString', coordinates: altCoords }
            };
          })
          .filter(Boolean);

        parsedRoute = {
          provider: 'OSRM_PUBLIC_DRIVING',
          totalDistanceMetres: Math.round(primary.distance),
          estimatedDurationSeconds: Math.round(primary.duration),
          trafficDelaySeconds: 0,
          coordinates: primary.geometry.coordinates,
          instructions,
          alternativesSummary: alts,
          alternatives: fullAlternatives
        };
      }
    } catch (e) {
      providerErrors.push(`OSRM Routing: ${e.message}`);
    }
  }

  if (!parsedRoute) {
    const err = new Error(`All routing providers failed — no synthetic straight-line route fabricated. Errors: ${providerErrors.join(' | ')}`);
    err.statusCode = 503;
    throw err;
  }

  const line = turf.lineString(parsedRoute.coordinates);
  const bbox = turf.bbox(line).map((v) => roundTo(v, 5));
  const routeId = `NAVRT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const doc = await NavigationRoute.create({
    routeId,
    cacheKey,
    provider: parsedRoute.provider,
    dataClassification: 'LIVE_EXTERNAL_DATA',
    vehicleCategory: vehMode,
    origin: resolvedOrigin,
    destination: resolvedDest,
    totalDistanceMetres: parsedRoute.totalDistanceMetres,
    totalDistanceKm: roundTo(parsedRoute.totalDistanceMetres / 1000, 2),
    estimatedDurationSeconds: parsedRoute.estimatedDurationSeconds,
    estimatedDurationMinutes: roundTo(parsedRoute.estimatedDurationSeconds / 60, 1),
    trafficDelaySeconds: parsedRoute.trafficDelaySeconds,
    geometry: { type: 'LineString', coordinates: parsedRoute.coordinates },
    bbox,
    instructions: parsedRoute.instructions,
    alternativesSummary: parsedRoute.alternativesSummary,
    alternatives: parsedRoute.alternatives || [],
    routeVersion: 1,
    calculationLatencyMs: Date.now() - startedAtMs,
    calculatedAt: new Date(),
    // Unused route cache expires in 20 minutes; active navigation route validity extends 6 hours
    cacheExpiresAt: new Date(Date.now() + 20 * 60 * 1000),
    expiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000)
  });

  return { ...doc.toObject(), cacheHit: false };
}
