import axios from 'axios';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';
import {
  RoadDataCache,
  TrafficObservation,
  ChennaiIncident
} from '../../models/index.js';
import { roundTo } from '../../utils/stats.js';

const CONGESTION_RULES = [
  { maxRatio: 0.35, level: 'RED', label: 'Severe Congestion', color: '#EF4444' },
  { maxRatio: 0.55, level: 'ORANGE', label: 'Heavy Traffic', color: '#F97316' },
  { maxRatio: 0.80, level: 'YELLOW', label: 'Moderate Traffic', color: '#F59E0B' },
  { maxRatio: Infinity, level: 'GREEN', label: 'Free-Flow Traffic', color: '#10B981' }
];

const memoryTrafficCache = new Map();
const memoryTileCache = new Map();
const inFlightFlowRequests = new Map();
const MAX_CACHED_TILES = 250;
let lastExternalCallMs = 0;
const MIN_REQUEST_GAP_MS = 180; // Respect provider rate limits cleanly

function throttleGap() {
  const now = Date.now();
  const wait = Math.max(0, lastExternalCallMs + MIN_REQUEST_GAP_MS - now);
  lastExternalCallMs = now + wait;
  if (wait <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, wait));
}

export function classifyCongestionLevel(currentSpeedKmh, freeFlowSpeedKmh, roadClosure = false) {
  if (roadClosure) {
    return { level: 'RED', label: 'Road Closure / Severe', color: '#EF4444', speedRatio: 0 };
  }
  if (
    currentSpeedKmh == null ||
    freeFlowSpeedKmh == null ||
    currentSpeedKmh === '' ||
    freeFlowSpeedKmh === '' ||
    !Number.isFinite(Number(currentSpeedKmh)) ||
    !Number.isFinite(Number(freeFlowSpeedKmh)) ||
    Number(freeFlowSpeedKmh) <= 0
  ) {
    return { level: 'GREY', label: 'Data Unavailable', color: '#64748B', speedRatio: null };
  }
  const ratio = Number(currentSpeedKmh) / Number(freeFlowSpeedKmh);
  for (const rule of CONGESTION_RULES) {
    if (ratio < rule.maxRatio) {
      return {
        level: rule.level,
        label: rule.label,
        color: rule.color,
        speedRatio: roundTo(ratio, 2)
      };
    }
  }
  return { level: 'GREEN', label: 'Free-Flow Traffic', color: '#10B981', speedRatio: roundTo(ratio, 2) };
}

export function getTrafficProviderStatus() {
  const hasTomTom = Boolean(env.TOMTOM_API_KEY && env.TOMTOM_API_KEY.trim().length > 8);
  const hasHere = Boolean(env.HERE_API_KEY && env.HERE_API_KEY.trim().length > 8);

  return {
    selectedProvider: hasTomTom ? 'TOMTOM_TRAFFIC_API' : hasHere ? 'HERE_TRAFFIC_API_V7' : 'NONE_CONFIGURED',
    configured: hasTomTom || hasHere,
    tomtomConfigured: hasTomTom,
    hereConfigured: hasHere,
    trafficTilesEnabled: hasTomTom,
    cacheTtlSeconds: env.TRAFFIC_CACHE_TTL_SECONDS,
    freeTierNote:
      'TomTom Traffic Flow Tiles v4 (50,000 free tile req/day) + Flow Segment Data v4 & Incident Details v5 (2,500 free req/day, no credit card). Proxied and cached server-side.',
    setupInstructions: !hasTomTom && !hasHere
      ? {
          portalUrl: 'https://developer.tomtom.com/',
          envVarName: 'TOMTOM_API_KEY',
          steps: [
            'Sign up for a free account at https://developer.tomtom.com/ (2,500 daily transactions, no credit card required).',
            'Create an App/Key with Traffic API (Flow & Incidents) enabled.',
            'Add TOMTOM_API_KEY=<your_key> to your local .env file and restart npm.cmd run dev.'
          ]
        }
      : null
  };
}

/**
 * Queries real-time Flow Segment Data near [lat, lng] using TomTom Traffic Flow v4
 * (or HERE Traffic v7 if configured), with MongoDB/memory caching & strict zero-fabrication fallback.
 */
export async function fetchTrafficFlowForPoint({
  lat,
  lng,
  roadKey = null,
  roadName = null,
  roadClass = null,
  predictedOperatingSpeedKmh = null,
  forceRefresh = false,
  recordObservation = false
}) {
  const status = getTrafficProviderStatus();
  if (!status.configured) {
    return {
      available: false,
      provider: null,
      status: 'API_KEY_NOT_CONFIGURED',
      congestionLevel: 'GREY',
      congestionLabel: 'Data Unavailable (No API key configured)',
      color: '#64748B',
      currentSpeedKmh: null,
      freeFlowSpeedKmh: null,
      delaySeconds: null,
      currentTravelTimeSec: null,
      freeFlowTravelTimeSec: null,
      roadClosure: null,
      confidence: null,
      lastUpdated: null,
      message: 'Configure TOMTOM_API_KEY in .env to enable live Chennai traffic speeds.'
    };
  }

  const cacheKey = `flow_${Number(lng).toFixed(3)}_${Number(lat).toFixed(3)}`;
  const ttlMs = Math.max(60, Number(env.TRAFFIC_CACHE_TTL_SECONDS || 180)) * 1000;

  if (!forceRefresh) {
    const memHit = memoryTrafficCache.get(cacheKey);
    if (memHit && memHit.expiresAtMs > Date.now()) {
      return { ...memHit.data, cacheHit: true, cacheTimestamp: memHit.data.lastUpdated || null };
    }
    const dbHit = await RoadDataCache.findOne({ cacheKey }).lean();
    if (dbHit && new Date(dbHit.expiresAt).getTime() > Date.now() && dbHit.payload?.available) {
      memoryTrafficCache.set(cacheKey, {
        data: dbHit.payload,
        expiresAtMs: new Date(dbHit.expiresAt).getTime()
      });
      return {
        ...dbHit.payload,
        cacheHit: true,
        cacheTimestamp: dbHit.retrievedAt ? new Date(dbHit.retrievedAt).toISOString() : dbHit.payload.lastUpdated || null
      };
    }
    if (inFlightFlowRequests.has(cacheKey)) {
      return inFlightFlowRequests.get(cacheKey);
    }
  }

  const fetchWork = (async () => {
  try {
    let flowPayload = null;

    if (status.tomtomConfigured) {
      await throttleGap();
      const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/14/json`;
      const res = await axios.get(url, {
        params: {
          key: env.TOMTOM_API_KEY.trim(),
          point: `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`,
          unit: 'KMPH'
        },
        timeout: 9000
      });

      const seg = res.data?.flowSegmentData;
      const polyCoords =
        seg?.coordinates?.coordinate?.map((c) => [Number(c.longitude), Number(c.latitude)]) || null;
      let snapDistMetres = 0;
      if (polyCoords && polyCoords.length >= 2) {
        try {
          snapDistMetres =
            turf.pointToLineDistance(
              turf.point([Number(lng), Number(lat)]),
              turf.lineString(polyCoords),
              { units: 'kilometers' }
            ) * 1000;
        } catch {
          snapDistMetres = 0;
        }
      }

      // Phase 0 Tightened Snap Gate: Reject distant/parallel road snaps (>55m) so unmonitored rural village lanes
      // and adjacent service roads do not inherit highway flow erroneously.
      if (seg && Number.isFinite(Number(seg.currentSpeed)) && snapDistMetres <= 55) {
        const cong = classifyCongestionLevel(seg.currentSpeed, seg.freeFlowSpeed, Boolean(seg.roadClosure));
        const delaySec =
          Number.isFinite(Number(seg.currentTravelTime)) &&
          Number.isFinite(Number(seg.freeFlowTravelTime))
            ? Math.max(0, Math.round(Number(seg.currentTravelTime) - Number(seg.freeFlowTravelTime)))
            : null;

        flowPayload = {
          available: true,
          provider: 'TOMTOM_TRAFFIC_FLOW_V4',
          providerLabel: 'TomTom Traffic Flow v4 (Live)',
          status: 'LIVE_DATA',
          congestionLevel: cong.level,
          congestionLabel: cong.label,
          color: cong.color,
          speedRatio: cong.speedRatio,
          currentSpeedKmh: roundTo(Number(seg.currentSpeed), 1),
          freeFlowSpeedKmh: Number.isFinite(Number(seg.freeFlowSpeed))
            ? roundTo(Number(seg.freeFlowSpeed), 1)
            : null,
          currentTravelTimeSec: seg.currentTravelTime ?? null,
          freeFlowTravelTimeSec: seg.freeFlowTravelTime ?? null,
          delaySeconds: delaySec,
          roadClosure: Boolean(seg.roadClosure),
          confidence: seg.confidence != null ? roundTo(Number(seg.confidence), 2) : null,
          frc: seg.frc || null,
          coordinates:
            seg.coordinates?.coordinate?.map((c) => [c.longitude, c.latitude]) || null,
          lastUpdated: new Date().toISOString(),
          cacheHit: false
        };
      }
    } else if (status.hereConfigured) {
      await throttleGap();
      const res = await axios.get('https://data.traffic.hereapi.com/v7/flow', {
        params: {
          apiKey: env.HERE_API_KEY.trim(),
          in: `circle:${Number(lat).toFixed(5)},${Number(lng).toFixed(5)};r=150`,
          locationReferencing: 'shape'
        },
        timeout: 9000
      });

      const first = res.data?.results?.[0];
      const cf = first?.currentFlow;
      if (cf && Number.isFinite(Number(cf.speed))) {
        const curKmh = roundTo(Number(cf.speed) * 3.6, 1);
        const freeKmh = Number.isFinite(Number(cf.freeFlow)) ? roundTo(Number(cf.freeFlow) * 3.6, 1) : null;
        const cong = classifyCongestionLevel(curKmh, freeKmh, cf.traversability === 'closed');
        flowPayload = {
          available: true,
          provider: 'HERE_TRAFFIC_V7',
          providerLabel: 'HERE Traffic v7 (Live)',
          status: 'LIVE_DATA',
          congestionLevel: cong.level,
          congestionLabel: cong.label,
          color: cong.color,
          speedRatio: cong.speedRatio,
          currentSpeedKmh: curKmh,
          freeFlowSpeedKmh: freeKmh,
          currentTravelTimeSec: null,
          freeFlowTravelTimeSec: null,
          delaySeconds: null,
          roadClosure: cf.traversability === 'closed',
          confidence: cf.confidence != null ? roundTo(Number(cf.confidence), 2) : null,
          lastUpdated: res.data?.sourceUpdated || new Date().toISOString(),
          cacheHit: false
        };
      }
    }

    if (!flowPayload) {
      return {
        available: false,
        provider: status.selectedProvider,
        status: 'NO_COVERAGE_AT_POINT',
        congestionLevel: 'GREY',
        congestionLabel: 'Data Unavailable',
        color: '#64748B',
        currentSpeedKmh: null,
        freeFlowSpeedKmh: null,
        lastUpdated: new Date().toISOString()
      };
    }

    memoryTrafficCache.set(cacheKey, { data: flowPayload, expiresAtMs: Date.now() + ttlMs });
    await RoadDataCache.findOneAndUpdate(
      { cacheKey },
      {
        $set: {
          cacheKey,
          center: { type: 'Point', coordinates: [Number(lng), Number(lat)] },
          bbox: [Number(lng) - 0.002, Number(lat) - 0.002, Number(lng) + 0.002, Number(lat) + 0.002],
          radiusMetres: 200,
          sourceEndpoint: flowPayload.provider,
          provenanceMode: 'REAL_DATA',
          retrievedAt: new Date(),
          expiresAt: new Date(Date.now() + ttlMs),
          roadCount: 1,
          payload: flowPayload
        }
      },
      { upsert: true }
    ).catch(() => {});

    if (recordObservation && roadKey) {
      await TrafficObservation.create({
        provider: flowPayload.provider,
        roadKey,
        roadName,
        roadClass,
        coordinates: { type: 'Point', coordinates: [Number(lng), Number(lat)] },
        currentSpeedKmh: flowPayload.currentSpeedKmh,
        freeFlowSpeedKmh: flowPayload.freeFlowSpeedKmh,
        currentTravelTimeSec: flowPayload.currentTravelTimeSec,
        freeFlowTravelTimeSec: flowPayload.freeFlowTravelTimeSec,
        congestionLevel: flowPayload.congestionLevel,
        roadClosure: Boolean(flowPayload.roadClosure),
        confidence: flowPayload.confidence,
        predictedOperatingSpeedKmh,
        holdoutSplit: 'HELD_OUT_VALIDATION',
        observedAt: new Date(),
        // Short retention (7 days) respecting free-tier caching & non-archival guidelines
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000)
      }).catch(() => {});
    }

    return flowPayload;
  } catch (err) {
    return {
      available: false,
      provider: status.selectedProvider,
      status: 'PROVIDER_REQUEST_FAILED',
      congestionLevel: 'GREY',
      congestionLabel: 'Traffic Feed Temporarily Unavailable',
      color: '#64748B',
      currentSpeedKmh: null,
      freeFlowSpeedKmh: null,
      error: err.response?.data?.detailedError?.message || err.message,
      lastUpdated: new Date().toISOString()
    };
  } finally {
    inFlightFlowRequests.delete(cacheKey);
  }
  })();

  inFlightFlowRequests.set(cacheKey, fetchWork);
  return fetchWork;
}

/**
 * Samples representative major Chennai roads in the current viewport cleanly within rate limits.
 */
export async function fetchTrafficFlowBatchForRoads(roads = [], { maxProbes = 8, forceRefresh = false, recordObservations = false } = {}) {
  const status = getTrafficProviderStatus();
  if (!status.configured) {
    return { providerStatus: status, flowsByRoadKey: {}, probedCount: 0 };
  }

  // Prioritize trunk / primary / secondary roads for efficient API budget usage
  const priorityOrder = { trunk: 0, primary: 1, secondary: 2, tertiary: 3, residential: 4, unclassified: 5, service: 6 };
  const candidates = [...roads]
    .filter((r) => r.geometry?.coordinates?.length >= 2)
    .sort((a, b) => (priorityOrder[a.roadClassification] ?? 9) - (priorityOrder[b.roadClassification] ?? 9))
    .slice(0, maxProbes);

  const flowsByRoadKey = {};
  const batchSize = 4;
  for (let i = 0; i < candidates.length; i += batchSize) {
    const chunk = candidates.slice(i, i + batchSize);
    const settled = await Promise.all(
      chunk.map(async (r) => {
        const coords = r.geometry.coordinates;
        const mid = coords[Math.floor(coords.length / 2)];
        if (!mid) return null;
        const flow = await fetchTrafficFlowForPoint({
          lat: mid[1],
          lng: mid[0],
          roadKey: r.roadKey,
          roadName: r.highwayName,
          roadClass: r.roadClassification,
          predictedOperatingSpeedKmh: r.predictedOperatingSpeedKmh ?? null,
          forceRefresh,
          recordObservation: recordObservations
        });
        return [r.roadKey, flow];
      })
    );
    for (const pair of settled) {
      if (pair) flowsByRoadKey[pair[0]] = pair[1];
    }
  }

  return {
    providerStatus: status,
    flowsByRoadKey,
    probedCount: Object.keys(flowsByRoadKey).length
  };
}

function mapTomTomIncidentCategory(iconCategory) {
  switch (Number(iconCategory)) {
    case 1:
      return 'ACCIDENT';
    case 8:
      return 'ROAD_CLOSURE';
    case 9:
      return 'ROADWORKS';
    case 6:
      return 'SEVERE_CONGESTION';
    case 3:
    case 4:
      return 'BROKEN_DOWN_VEHICLE';
    case 5:
    case 7:
      return 'ROAD_OBSTRUCTION';
    default:
      return 'OTHER_HAZARD';
  }
}

function mapTomTomSeverity(mag) {
  switch (Number(mag)) {
    case 4:
      return 'CRITICAL';
    case 3:
      return 'MAJOR';
    case 2:
      return 'MODERATE';
    case 1:
      return 'LOW';
    default:
      return 'UNKNOWN';
  }
}

/**
 * Fetches live Chennai traffic incidents from TomTom Incident Details v5 (when key exists)
 * AND merges with persisted crowdsourced / verified MongoDB ChennaiIncident documents.
 */
export async function fetchChennaiIncidents({ bbox, forceRefresh = false } = {}) {
  const status = getTrafficProviderStatus();
  const [west, south, east, north] = bbox || [80.12, 12.88, 80.33, 13.23];
  const providerIncidents = [];
  let providerRefreshStatus = status.configured ? 'LIVE_SYNCED' : 'API_KEY_NOT_CONFIGURED';
  let providerError = null;

  if (status.tomtomConfigured) {
    const cacheKey = `incidents_${west.toFixed(2)}_${south.toFixed(2)}_${east.toFixed(2)}_${north.toFixed(2)}`;
    const ttlMs = Math.max(90, Number(env.TRAFFIC_CACHE_TTL_SECONDS || 180)) * 1000;
    const memHit = !forceRefresh ? memoryTrafficCache.get(cacheKey) : null;

    if (memHit && memHit.expiresAtMs > Date.now()) {
      providerIncidents.push(...memHit.data);
    } else {
      try {
        await throttleGap();
        const res = await axios.get('https://api.tomtom.com/traffic/services/5/incidentDetails', {
          params: {
            key: env.TOMTOM_API_KEY.trim(),
            bbox: `${west},${south},${east},${north}`,
            language: 'en-GB',
            fields:
              '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description,code},startTime,endTime,from,to,length,delay,roadNumbers}}}'
          },
          timeout: 10000
        });

        const rawIncidents = res.data?.incidents || [];
        for (const inc of rawIncidents) {
          const props = inc.properties || {};
          const geom = inc.geometry || {};
          let coord = null;
          if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
            coord = geom.coordinates;
          } else if (geom.type === 'LineString' && Array.isArray(geom.coordinates) && geom.coordinates.length > 0) {
            coord = geom.coordinates[0];
          } else if (geom.type === 'MultiPoint' && Array.isArray(geom.coordinates) && geom.coordinates.length > 0) {
            coord = geom.coordinates[0];
          }
          if (!coord || coord.length < 2) continue;

          const incidentType = mapTomTomIncidentCategory(props.iconCategory);
          const descList = (props.events || []).map((e) => e.description).filter(Boolean);
          const doc = {
            incidentKey: `tomtom:${props.id || `${coord[0].toFixed(5)}_${coord[1].toFixed(5)}_${incidentType}`}`,
            incidentType,
            sourceType: 'PROVIDER_TOMTOM_V5',
            verificationStatus: 'PROVIDER_REPORTED',
            severity: mapTomTomSeverity(props.magnitudeOfDelay),
            title: descList[0] || incidentType.replace(/_/g, ' '),
            description: `${props.from ? `From ${props.from}` : ''}${props.to ? ` to ${props.to}` : ''}`.trim(),
            roadName: props.roadNumbers?.[0] || props.from || null,
            location: { type: 'Point', coordinates: coord },
            delaySeconds: Number.isFinite(Number(props.delay)) ? Number(props.delay) : null,
            roadClosed: incidentType === 'ROAD_CLOSURE',
            reportedAt: props.startTime ? new Date(props.startTime) : new Date(),
            lastUpdatedAt: new Date(),
            expiresAt: new Date(Date.now() + 6 * 3600 * 1000)
          };
          providerIncidents.push(doc);
        }
        if (providerIncidents.length > 0) {
          await ChennaiIncident.bulkWrite(
            providerIncidents.map((doc) => ({
              updateOne: {
                filter: { incidentKey: doc.incidentKey },
                update: { $set: doc },
                upsert: true
              }
            })),
            { ordered: false }
          ).catch(() => {});
        }
        memoryTrafficCache.set(cacheKey, {
          data: providerIncidents,
          expiresAtMs: Date.now() + ttlMs
        });
      } catch (err) {
        providerRefreshStatus = 'PROVIDER_ERROR';
        providerError = err.response?.data?.detailedError?.message || err.message;
      }
    }
  }

  // Load active MongoDB incidents inside viewport (both provider & voluntary crowdsourced/verified)
  const storedIncidents = await ChennaiIncident.find({
    verificationStatus: { $ne: 'DISMISSED' },
    location: {
      $geoWithin: {
        $box: [
          [west, south],
          [east, north]
        ]
      }
    }
  })
    .sort({ reportedAt: -1 })
    .limit(150)
    .lean()
    .catch(() => []);

  // Merge by incidentKey avoiding duplicates
  const byKey = new Map();
  for (const item of [...storedIncidents, ...providerIncidents]) {
    byKey.set(item.incidentKey, item);
  }

  return {
    providerStatus: status,
    providerRefreshStatus,
    providerError,
    lastUpdated: new Date().toISOString(),
    incidents: Array.from(byKey.values())
  };
}

export async function fetchTomTomTrafficTile({ style = 'relative0', z, x, y, forceRefresh = false }) {
  const status = getTrafficProviderStatus();
  if (!status.tomtomConfigured) {
    return null;
  }

  const allowedStyles = new Set(['relative0', 'relative', 'absolute', 'relative-delay', 'relative0-dark']);
  const safeStyle = allowedStyles.has(style) ? style : 'relative0';
  const zoom = Number(z);
  const tx = Number(x);
  const ty = Number(y);
  if (
    !Number.isInteger(zoom) ||
    !Number.isInteger(tx) ||
    !Number.isInteger(ty) ||
    zoom < 8 ||
    zoom > 20 ||
    tx < 0 ||
    ty < 0
  ) {
    throw new Error('Invalid traffic tile coordinates.');
  }

  const cacheKey = `tile_${safeStyle}_${zoom}_${tx}_${ty}`;
  const ttlMs = Math.max(60, Number(env.TRAFFIC_CACHE_TTL_SECONDS || 180)) * 1000;
  if (!forceRefresh) {
    const cached = memoryTileCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return { buffer: cached.buffer, cacheHit: true };
    }
  }

  const url = `https://api.tomtom.com/traffic/map/4/tile/flow/${safeStyle}/${zoom}/${tx}/${ty}.png`;
  const res = await axios.get(url, {
    params: { key: env.TOMTOM_API_KEY.trim() },
    responseType: 'arraybuffer',
    timeout: 8000
  });

  const buffer = Buffer.from(res.data);
  if (memoryTileCache.size >= MAX_CACHED_TILES) {
    const oldestKey = memoryTileCache.keys().next().value;
    if (oldestKey) memoryTileCache.delete(oldestKey);
  }
  memoryTileCache.set(cacheKey, { buffer, expiresAtMs: Date.now() + ttlMs });
  return { buffer, cacheHit: false };
}

export function clearTrafficCache() {
  memoryTrafficCache.clear();
  memoryTileCache.clear();
}
