/**
 * SpeedTwin Live Drive — Intelligent Map-Based Navigation Route & GPS Engine
 *
 * Corridor-agnostic navigation engine consuming authentic OSM GeoJSON routes
 * (NH-332, SH-58, and any future corridor such as NH-38 without hardcoding):
 * - Separates Authority Review Decisions (MONITOR / VERIFY_FIRST / PRIORITY_REVIEW / CANNOT_ASSESS)
 *   from Driver-Facing Risk Classifications (Normal / Caution / Elevated / High / Unavailable).
 * - Never labels MONITOR as guaranteed safe; always uses ADVISORY for preliminary speed guidance.
 * - Provides configurable routing service adapter for arbitrary source/destination routing
 *   without fabricating turn instructions or ETAs.
 * - Real browser navigator.geolocation.watchPosition with accuracy checks, heading smoothing,
 *   map matching, permission-denied handling, and honest off-corridor display (never snaps
 *   distant users onto NH-332).
 */

import * as turf from '@turf/turf';
import { VEHICLE_CATEGORIES } from '../services/apiContracts.ts';
import { isBackendConfigured, speedtwinApi } from '../services/speedtwinApiClient.js';
import { TAMIL_NADU_PLACES } from '../services/previewFixtures.js';
import { getCachedGeoPosition, setCachedGeoPosition } from '../utils/geolocationPermission.js';
import { CORRIDORS_CATALOG, previewDataAdapter } from '../adapters/previewDataAdapter.js';

export const DRIVER_RISK_META = {
  normal: {
    id: 'normal',
    label: 'Normal risk',
    shortLabel: 'Normal',
    color: '#20D99A',
    softBg: 'rgba(32, 217, 154, 0.14)',
    border: 'rgba(16, 185, 129, 0.42)',
    textColor: '#047857',
    note: 'Baseline corridor risk classification (not a guarantee of zero hazard).',
  },
  caution: {
    id: 'caution',
    label: 'Caution',
    shortLabel: 'Caution',
    color: '#FFD166',
    softBg: 'rgba(255, 209, 102, 0.24)',
    border: 'rgba(217, 119, 6, 0.38)',
    textColor: '#9A6700',
    note: 'Exercise heightened alertness for roadside access or unverified signage.',
  },
  elevated: {
    id: 'elevated',
    label: 'Elevated risk',
    shortLabel: 'Elevated',
    color: '#FF8A34',
    softBg: 'rgba(255, 138, 52, 0.16)',
    border: 'rgba(234, 88, 12, 0.42)',
    textColor: '#C2410C',
    note: 'Approaching settlement, school transition, or mixed-traffic conflict zone.',
  },
  high: {
    id: 'high',
    label: 'High risk',
    shortLabel: 'High risk',
    color: '#FF4757',
    softBg: 'rgba(255, 71, 87, 0.13)',
    border: 'rgba(225, 29, 72, 0.42)',
    textColor: '#BE123C',
    note: 'High multi-factor screening risk — reduce speed and scan actively.',
  },
  unavailable: {
    id: 'unavailable',
    label: 'Unavailable data',
    shortLabel: 'Unavailable',
    color: '#94A3B8',
    softBg: 'rgba(148, 163, 184, 0.16)',
    border: 'rgba(100, 116, 139, 0.38)',
    textColor: '#475569',
    note: 'Insufficient verified corridor data for risk classification.',
  },
};

export const NAV_BASEMAP_STYLES = {
  daytime: {
    id: 'daytime',
    label: 'Daytime Map',
    styleUrl: 'osm-raster',
    isSatellite: false,
  },
  satellite: {
    id: 'satellite',
    label: 'Satellite',
    styleUrl: 'osm-raster',
    isSatellite: true,
  },
};

/**
 * Derive driver-facing risk classification cleanly separated from authority review decisions.
 * Never treats MONITOR as guaranteed safe, and preserves CANNOT_ASSESS as Unavailable data (#94A3B8).
 */
export function deriveDriverRiskClassification(seg, peakCurvatureDegPer100m = 0) {
  const authorityDecision = seg.decision || 'CANNOT_ASSESS';
  const ctx = (seg.roadContext || '').toLowerCase();
  const priority = seg.priorityScore;

  let riskId = 'normal';

  if (authorityDecision === 'CANNOT_ASSESS' || priority === null || priority === undefined) {
    riskId = 'unavailable';
  } else if (
    authorityDecision === 'PRIORITY_REVIEW' ||
    priority >= 78 ||
    ctx.includes('school crossing') ||
    ctx.includes('commercial frontage') ||
    ctx.includes('town approach')
  ) {
    riskId = 'high';
  } else if (
    ctx.includes('village junction') ||
    ctx.includes('school zone') ||
    ctx.includes('market approach') ||
    ctx.includes('school frontage') ||
    (authorityDecision === 'VERIFY_FIRST' && priority >= 62)
  ) {
    riskId = 'elevated';
  } else if (
    authorityDecision === 'VERIFY_FIRST' ||
    priority >= 44 ||
    peakCurvatureDegPer100m >= 24 ||
    ctx.includes('intersection') ||
    ctx.includes('hamlet') ||
    ctx.includes('crossing')
  ) {
    riskId = 'caution';
  } else {
    riskId = 'normal';
  }

  // Preliminary engineering speed advisory (explicitly advisory, NEVER guaranteed safe!)
  let preliminaryAdvisoryKmh = seg.preliminaryBenchmarkKmh ?? null;
  if (riskId === 'unavailable') {
    preliminaryAdvisoryKmh = null;
  } else if (preliminaryAdvisoryKmh === null) {
    // Only provide a preliminary screening advisory for elevated/high risk when benchmark is pending
    if (riskId === 'high') preliminaryAdvisoryKmh = 30;
    else if (riskId === 'elevated') preliminaryAdvisoryKmh = 40;
    else if (riskId === 'caution') preliminaryAdvisoryKmh = 50;
  } else {
    if (riskId === 'high') preliminaryAdvisoryKmh = Math.min(preliminaryAdvisoryKmh, 35);
    else if (riskId === 'elevated') preliminaryAdvisoryKmh = Math.min(preliminaryAdvisoryKmh, 45);
  }

  return {
    authorityDecision,
    driverRiskId: riskId,
    driverRisk: DRIVER_RISK_META[riskId],
    recordedPostedLimitKmh: seg.recordedPostedLimitKmh ?? null,
    preliminaryAdvisoryKmh,
  };
}

function normalizeAngleDelta(deg) {
  let d = deg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

/**
 * Configurable Routing Service Adapter for future arbitrary source/destination routing.
 * Prioritizes verified corridor routes without fabricating turns or ETAs.
 */
export async function resolveRouteThroughAdapter({
  bundle,
  direction = 'forward', // 'forward' | 'reverse'
  startSegmentNumber = null,
  endSegmentNumber = null,
  customCoords = null, // Optional { origin: [lon, lat], destination: [lon, lat] }
}) {
  const customRoutingUrl = import.meta.env?.VITE_ROUTING_API_URL;

  // Optional external routing engine hook when explicitly configured for arbitrary points
  if (customRoutingUrl && customCoords?.origin && customCoords?.destination) {
    try {
      const [oLon, oLat] = customCoords.origin;
      const [dLon, dLat] = customCoords.destination;
      const url = `${customRoutingUrl.replace(/\/$/, '')}/route/v1/driving/${oLon},${oLat};${dLon},${dLat}?overview=full&geometries=geojson`;
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        const coords = json?.routes?.[0]?.geometry?.coordinates;
        if (coords?.length >= 2) {
          return buildNavRouteFromLine({
            id: `custom-${Date.now()}`,
            corridorCode: 'Custom Route',
            corridorName: 'External routing adapter geometry',
            sourceLabel: 'Origin',
            destinationLabel: 'Destination',
            lineFeature: turf.lineString(coords),
            sourceSegments: [],
            sourceLandmarks: [],
            isCorridorBacked: false,
          });
        }
      }
    } catch {
      // Fall through cleanly to corridor route with honest notice
    }
  }

  return buildCorridorNavRoute(bundle, {
    direction,
    startSegmentNumber,
    endSegmentNumber,
  });
}

function buildNavRouteFromLine({
  id,
  corridorCode,
  corridorName,
  sourceLabel,
  destinationLabel,
  lineFeature,
  sourceSegments,
  sourceLandmarks,
  isCorridorBacked,
}) {
  const totalLengthKm = turf.length(lineFeature, { units: 'kilometers' });
  const totalLengthM = totalLengthKm * 1000;
  const bbox = turf.bbox(lineFeature);

  // Sample densely every 6 meters along authentic GeoJSON curves for smooth arrow interpolation & bearing look-ahead
  const sampleStepM = 6;
  const count = Math.max(24, Math.ceil(totalLengthM / sampleStepM) + 1);
  const samples = [];

  for (let i = 0; i < count; i++) {
    const distM = Math.min(totalLengthM, i * sampleStepM);
    const pt = turf.along(lineFeature, distM / 1000, { units: 'kilometers' });
    samples.push({
      distM,
      coord: pt.geometry.coordinates,
    });
  }

  // Compute smooth road bearing & local curve bend angle at every sample
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(samples.length - 1, i + 4)];
    const b = turf.bearing(turf.point(prev.coord), turf.point(next.coord));
    samples[i].bearingDeg = (b + 360) % 360;
  }

  for (let i = 0; i < samples.length; i++) {
    const p0 = samples[Math.max(0, i - 4)];
    const p1 = samples[Math.min(samples.length - 1, i + 4)];
    const ds = Math.max(1, p1.distM - p0.distM);
    const deltaDeg = normalizeAngleDelta(p1.bearingDeg - p0.bearingDeg);
    samples[i].turnRateDegPer100m = (deltaDeg / ds) * 100;
  }

  function sampleAt(distM) {
    const clamped = Math.max(0, Math.min(totalLengthM, distM));
    let lo = 0;
    let hi = samples.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].distM <= clamped) lo = mid;
      else hi = mid;
    }
    const a = samples[lo];
    const b = samples[hi];
    const span = Math.max(1e-4, b.distM - a.distM);
    const t = Math.max(0, Math.min(1, (clamped - a.distM) / span));

    const lon = a.coord[0] + (b.coord[0] - a.coord[0]) * t;
    const lat = a.coord[1] + (b.coord[1] - a.coord[1]) * t;

    // Circular interpolation of smooth upcoming bearing
    const dBearing = normalizeAngleDelta(b.bearingDeg - a.bearingDeg);
    const bearingDeg = (a.bearingDeg + dBearing * t + 360) % 360;
    const turnRateDegPer100m =
      a.turnRateDegPer100m + (b.turnRateDegPer100m - a.turnRateDegPer100m) * t;

    return {
      distM: clamped,
      coord: [lon, lat],
      bearingDeg,
      turnRateDegPer100m,
    };
  }

  return {
    id,
    corridorCode,
    corridorName,
    sourceLabel,
    destinationLabel,
    lineFeature,
    bbox,
    totalLengthM,
    totalLengthKm: Number(totalLengthKm.toFixed(3)),
    samples,
    segments: sourceSegments,
    hazards: sourceLandmarks,
    isCorridorBacked,
    sampleAt,
  };
}

/**
 * Build an authentic corridor-backed Navigation Route from SpeedTwin's corridor bundle.
 * Supports forward or reverse travel and optional source/destination segment sub-ranges.
 */
export function buildCorridorNavRoute(bundle, options = {}) {
  if (!bundle?.corridorLine || !bundle?.segments?.length) return null;

  const {
    direction = 'forward',
    startSegmentNumber = null,
    endSegmentNumber = null,
  } = options;

  const isReverse = direction === 'reverse';
  const totalSegments = bundle.segments.length;

  let orderedSegments = isReverse ? [...bundle.segments].reverse() : [...bundle.segments];

  if (startSegmentNumber !== null && endSegmentNumber !== null) {
    const startIdx = orderedSegments.findIndex((s) => s.segmentNumber === startSegmentNumber);
    const endIdx = orderedSegments.findIndex((s) => s.segmentNumber === endSegmentNumber);
    if (startIdx !== -1 && endIdx !== -1 && startIdx <= endIdx) {
      orderedSegments = orderedSegments.slice(startIdx, endIdx + 1);
    }
  }

  // Assemble exact ordered GeoJSON coordinates along authentic OSM road curves
  const routeCoords = [];
  const rawSegSpans = [];
  let accumM = 0;

  orderedSegments.forEach((seg, idx) => {
    const segCoords = isReverse ? [...seg.coordinates].reverse() : [...seg.coordinates];
    const segLine = turf.lineString(segCoords);
    const segLenM = turf.length(segLine, { units: 'kilometers' }) * 1000;

    // Calculate authentic bend angle within this segment
    let peakCurve = 0;
    if (segCoords.length >= 3) {
      const bStart = turf.bearing(turf.point(segCoords[0]), turf.point(segCoords[1]));
      const bEnd = turf.bearing(
        turf.point(segCoords[segCoords.length - 2]),
        turf.point(segCoords[segCoords.length - 1])
      );
      peakCurve = Math.abs(normalizeAngleDelta(bEnd - bStart)) * (100 / Math.max(25, segLenM));
    }

    const startM = accumM;
    const endM = accumM + segLenM;
    accumM = endM;

    segCoords.forEach((c, cIdx) => {
      if (idx > 0 && cIdx === 0) return; // avoid duplicate seam vertex
      routeCoords.push(c);
    });

    const risk = deriveDriverRiskClassification(seg, peakCurve);
    rawSegSpans.push({
      ...seg,
      routeIndex: idx,
      routeCoords: segCoords,
      startM,
      endM,
      midM: (startM + endM) * 0.5,
      lengthM: segLenM,
      peakCurveDegPer100m: peakCurve,
      ...risk,
    });
  });

  if (routeCoords.length < 2) return null;

  const lineFeature = turf.lineString(routeCoords);
  const firstSeg = rawSegSpans[0];
  const lastSeg = rawSegSpans[rawSegSpans.length - 1];

  const sourceLabel =
    firstSeg.segmentNumber === 1
      ? bundle.corridor.startLabel
      : firstSeg.segmentNumber === totalSegments
        ? bundle.corridor.endLabel
        : `Segment ${firstSeg.segmentNumber}`;

  const destinationLabel =
    lastSeg.segmentNumber === totalSegments
      ? bundle.corridor.endLabel
      : lastSeg.segmentNumber === 1
        ? bundle.corridor.startLabel
        : `Segment ${lastSeg.segmentNumber}`;

  const baseRoute = buildNavRouteFromLine({
    id: `${bundle.corridor.id}-${direction}-${firstSeg.segmentNumber}-${lastSeg.segmentNumber}`,
    corridorCode: bundle.corridor.code,
    corridorName: bundle.corridor.name,
    sourceLabel,
    destinationLabel,
    lineFeature,
    sourceSegments: rawSegSpans,
    sourceLandmarks: [],
    isCorridorBacked: true,
  });

  // Rescale segment metric bounds precisely to baseRoute.totalLengthM
  const scale = baseRoute.totalLengthM / Math.max(1, accumM);
  const segments = rawSegSpans.map((s) => ({
    ...s,
    startM: s.startM * scale,
    endM: s.endM * scale,
    midM: s.midM * scale,
    lengthM: s.lengthM * scale,
  }));

  // Build georeferenced upcoming hazards from corridor POIs + authentic sharp curves + mapped crossing features
  const hazards = [];

  for (const lm of bundle.landmarks || []) {
    const seg = segments.find((s) => s.segmentNumber === lm.segmentNumber);
    if (!seg) continue;

    let kind = lm.type; // 'school' | 'hospital' | 'junction' | 'bus_stop' | 'pedestrian'
    const hazardMeta = {
      school: { title: 'School crossing ahead', advisory: 30, riskId: 'high' },
      hospital: { title: 'Hospital zone ahead', advisory: 40, riskId: 'elevated' },
      junction: { title: 'Village junction ahead', advisory: 35, riskId: 'elevated' },
      bus_stop: { title: 'Bus stop layby ahead', advisory: 45, riskId: 'caution' },
      pedestrian: { title: 'Pedestrian crossing ahead', advisory: 40, riskId: 'elevated' },
    }[kind] || { title: lm.label, advisory: 40, riskId: 'caution' };

    hazards.push({
      id: `haz-${lm.id}`,
      kind,
      title: hazardMeta.title,
      label: lm.label,
      detail: lm.detail,
      coord: baseRoute.sampleAt(seg.midM).coord,
      distM: seg.midM,
      segmentNumber: seg.segmentNumber,
      upcomingAdvisoryKmh: seg.preliminaryAdvisoryKmh ?? hazardMeta.advisory,
      riskId: seg.driverRiskId === 'normal' ? hazardMeta.riskId : seg.driverRiskId,
      dataOrigin: 'demo_preview', // Honest label: corridor preview annotation pending live backend hazard feed
    });

    // Pair school & junction approaches with speed breaker preview markers ahead of the crossing
    if (kind === 'school' || kind === 'junction') {
      const sbDist = Math.max(25, seg.midM - 55);
      hazards.push({
        id: `haz-sb-${lm.id}`,
        kind: 'speed_breaker',
        title: 'Speed breaker ahead',
        label: `Calming hump · ${lm.label}`,
        detail: 'Illustrative speed calming preview marker',
        coord: baseRoute.sampleAt(sbDist).coord,
        distM: sbDist,
        segmentNumber: seg.segmentNumber,
        upcomingAdvisoryKmh: 30,
        riskId: 'elevated',
        dataOrigin: 'demo_preview',
      });
    }
  }

  // Detect authentic sharp curves directly from OSM road centerline geometry
  let lastCurveM = -450;
  for (let i = 6; i < baseRoute.samples.length - 6; i += 4) {
    const s = baseRoute.samples[i];
    if (Math.abs(s.turnRateDegPer100m) >= 25 && s.distM - lastCurveM > 420) {
      lastCurveM = s.distM;
      const seg = getNavSegmentAt(segments, s.distM);
      hazards.push({
        id: `haz-curve-${Math.round(s.distM)}`,
        kind: 'sharp_curve',
        title: s.turnRateDegPer100m > 0 ? 'Sharp right bend ahead' : 'Sharp left bend ahead',
        label: 'Mapped road curvature',
        detail: 'Detected from authentic OSM highway geometry',
        coord: s.coord,
        distM: s.distM,
        segmentNumber: seg?.segmentNumber || 1,
        upcomingAdvisoryKmh: 40,
        riskId: 'caution',
        dataOrigin: 'mapped_geometry', // Genuinely derived from real OSM road curve geometry!
      });
    }
  }

  hazards.sort((a, b) => a.distM - b.distM);

  return {
    ...baseRoute,
    corridorId: bundle.corridor.id,
    direction,
    segments,
    hazards,
  };
}

export function getNavSegmentAt(segments, distM) {
  if (!segments?.length) return null;
  for (let i = 0; i < segments.length; i++) {
    if (distM >= segments[i].startM && distM <= segments[i].endM) {
      return segments[i];
    }
  }
  return distM < segments[0].startM ? segments[0] : segments[segments.length - 1];
}

/**
 * Derive honest upcoming directional cue from authentic OSM road geometry (never fabricated turns).
 */
export function computeRouteDirectionCue(route, currentDistM) {
  if (!route) return 'Follow corridor';
  const remainingM = Math.max(0, route.totalLengthM - currentDistM);
  if (remainingM < 90) {
    return `Arriving at ${route.destinationLabel}`;
  }

  const here = route.sampleAt(currentDistM);
  const ahead = route.sampleAt(Math.min(route.totalLengthM, currentDistM + 140));
  const bend = normalizeAngleDelta(ahead.bearingDeg - here.bearingDeg);

  if (bend > 26) return `Bend right ahead · ${route.corridorCode}`;
  if (bend < -26) return `Bend left ahead · ${route.corridorCode}`;
  return `Continue on ${route.corridorCode} toward ${route.destinationLabel}`;
}

/**
 * Compute active segment, upcoming hazard alert, and remaining distance along route.
 */
export function computeNavigationState(route, currentDistM, alertDistanceMeters = 220) {
  if (!route) return null;
  const clampedDist = Math.max(0, Math.min(route.totalLengthM, currentDistM));
  const pose = route.sampleAt(clampedDist);
  const currentSegment = getNavSegmentAt(route.segments, clampedDist);
  const remainingM = Math.max(0, route.totalLengthM - clampedDist);

  // Only upcoming hazards ahead of vehicle (0 m to alertDistanceMeters)
  const upcomingHazards = route.hazards
    .filter((h) => h.distM >= clampedDist - 12 && h.distM - clampedDist <= Math.max(alertDistanceMeters, 600))
    .map((h) => ({
      ...h,
      distanceAheadM: Math.max(0, Math.round(h.distM - clampedDist)),
    }));

  const activeHazardAlert =
    upcomingHazards.find((h) => h.distanceAheadM <= alertDistanceMeters) || null;

  const currIdx = route.segments.findIndex((s) => s.id === currentSegment?.id);
  const nextSegment = currIdx >= 0 && currIdx + 1 < route.segments.length ? route.segments[currIdx + 1] : null;
  const distanceToNextSegmentM = nextSegment ? Math.max(0, Math.round(nextSegment.startM - clampedDist)) : null;

  return {
    distM: clampedDist,
    remainingM,
    progressPct: Math.min(100, (clampedDist / Math.max(1, route.totalLengthM)) * 100),
    coord: pose.coord,
    bearingDeg: pose.bearingDeg,
    directionCue: computeRouteDirectionCue(route, clampedDist),
    currentSegment,
    nextSegment,
    distanceToNextSegmentM,
    upcomingHazards,
    activeHazardAlert,
  };
}

/**
 * Map-match live WGS84 GPS coordinates to the active route using Turf.js.
 * Does NOT snap distant users (> 250 m off-corridor) onto the corridor!
 */
export function matchGpsToNavRoute(route, lon, lat) {
  if (!route?.lineFeature) return null;
  const pt = turf.point([lon, lat]);
  const snapped = turf.nearestPointOnLine(route.lineFeature, pt, { units: 'kilometers' });
  const distAlongM = (snapped.properties?.location ?? 0) * 1000;
  const offCorridorMeters = Math.round((snapped.properties?.dist ?? 0) * 1000);

  return {
    distAlongM: Math.max(0, Math.min(route.totalLengthM, distAlongM)),
    offCorridorMeters,
    isOnCorridor: offCorridorMeters <= 250,
    matchedCoord: snapped.geometry.coordinates,
    rawCoord: [lon, lat],
  };
}

/**
 * Inspect browser Geolocation prerequisites synchronously and non-blockingly.
 * Never delays navigator.geolocation.watchPosition() inside a user click gesture.
 */
export function inspectGeolocationEnvironment() {
  const hasWindow = typeof window !== 'undefined';
  const hasNavigator = typeof navigator !== 'undefined';
  const hasDocument = typeof document !== 'undefined';

  const isSecureContext = hasWindow ? Boolean(window.isSecureContext) : false;
  const hasGeolocationApi = hasNavigator && 'geolocation' in navigator && Boolean(navigator.geolocation);

  let inIframe = false;
  if (hasWindow) {
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }
  }

  let permissionsPolicyAllows = null;
  if (hasDocument) {
    const policy = document.permissionsPolicy || document.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      try {
        permissionsPolicyAllows = Boolean(policy.allowsFeature('geolocation'));
      } catch {
        permissionsPolicyAllows = null;
      }
    }
  }

  return {
    isSecureContext,
    hasGeolocationApi,
    inIframe,
    permissionsPolicyAllows,
  };
}

export const GPS_ERROR_CATALOG = {
  INSECURE_CONTEXT: {
    errorType: 'INSECURE_CONTEXT',
    title: 'Insecure connection',
    shortBadge: 'Insecure connection',
    detail:
      'Browser GPS requires HTTPS or localhost. Open SpeedTwin over HTTPS or test locally at http://localhost:3000.',
  },
  EMBEDDED_RESTRICTION: {
    errorType: 'EMBEDDED_RESTRICTION',
    title: 'Embedded preview restriction',
    shortBadge: 'Embedded preview restriction',
    detail:
      'Geolocation is blocked by the host iframe Permissions Policy. Open the app outside the embedded frame or run locally on http://localhost:3000.',
  },
  PERMISSION_DENIED: {
    errorType: 'PERMISSION_DENIED',
    title: 'Browser permission denied',
    shortBadge: 'Browser permission denied',
    detail:
      'Location permission was denied by the browser. Allow location access in site settings and click Retry GPS.',
  },
  POSITION_UNAVAILABLE: {
    errorType: 'POSITION_UNAVAILABLE',
    title: 'Location unavailable',
    shortBadge: 'Location unavailable',
    detail:
      'Device location services could not determine a position. Verify OS location access and signal, then click Retry GPS.',
  },
  TIMEOUT: {
    errorType: 'TIMEOUT',
    title: 'GPS timeout',
    shortBadge: 'GPS timeout',
    detail:
      'No GPS fix was received within 12 seconds. Move near a window or outdoors and click Retry GPS.',
  },
};

function isPermissionsPolicyErrorMessage(message) {
  if (!message) return false;
  return /permissions?\s*policy|feature\s*policy|disabled in this document|origin does not have permission|not allowed in this document/i.test(
    String(message)
  );
}

/**
 * Real Browser Geolocation API Watcher for Live GPS Mode.
 * - Designed to be called DIRECTLY inside a user click handler ("Live GPS" / "Retry GPS")
 *   so navigator.geolocation.watchPosition() executes synchronously within the user gesture.
 * - Checks window.isSecureContext, navigator.geolocation, iframe Permissions Policy,
 *   and navigator.permissions.query({ name: 'geolocation' }).
 * - Emits 5 separate, distinct error categories (never collapses everything into one message).
 * - Keeps speed null ("Unavailable") whenever the device does not report genuine speed.
 */
export function startLiveNavGps({ onFix, onError, onDiagnostics }) {
  const env = inspectGeolocationEnvironment();
  const startedAt = Date.now();
  let permissionApiState = null;

  const emitDiagnostics = (extra = {}) => {
    onDiagnostics?.({
      ...env,
      permissionApiState,
      ...extra,
    });
  };

  emitDiagnostics();

  // 1. Insecure connection check
  if (!env.isSecureContext) {
    const info = GPS_ERROR_CATALOG.INSECURE_CONTEXT;
    onError?.({
      code: 'INSECURE_CONTEXT',
      ...info,
      permissionDenied: false,
      message: info.title,
      rawMessage: 'window.isSecureContext is false',
      diagnostics: { ...env, permissionApiState },
    });
    return () => {};
  }

  // 2. navigator.geolocation availability check
  if (!env.hasGeolocationApi) {
    const info = GPS_ERROR_CATALOG.POSITION_UNAVAILABLE;
    onError?.({
      code: 'UNSUPPORTED',
      ...info,
      permissionDenied: false,
      message: info.title,
      detail: 'navigator.geolocation is unavailable in this browser.',
      rawMessage: 'navigator.geolocation unavailable',
      diagnostics: { ...env, permissionApiState },
    });
    return () => {};
  }

  // 3. Explicit iframe Permissions Policy block check
  if (env.permissionsPolicyAllows === false) {
    const info = GPS_ERROR_CATALOG.EMBEDDED_RESTRICTION;
    onError?.({
      code: 'EMBEDDED_RESTRICTION',
      ...info,
      permissionDenied: true,
      message: info.title,
      rawMessage: 'Document Permissions Policy disallows geolocation',
      diagnostics: { ...env, permissionApiState },
    });
    return () => {};
  }

  // 4. Non-blocking Permissions API inspection (runs alongside watchPosition without losing user gesture)
  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    try {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((permStatus) => {
          permissionApiState = permStatus?.state || null;
          emitDiagnostics();
          // Automatically reuse a fresh genuine fix if permission is already granted
          if (permissionApiState === 'granted' && !stopped && !prevFix) {
            const cached = getCachedGeoPosition(15000);
            if (cached) {
              prevFix = { lon: cached.lon, lat: cached.lat, timestamp: cached.timestamp };
              onFix?.({
                lon: cached.lon,
                lat: cached.lat,
                speedKmh: cached.speedKmh ?? null,
                headingDeg: cached.headingDeg ?? null,
                accuracyMeters: cached.accuracyMeters ?? 0,
                lowAccuracy: (cached.accuracyMeters ?? 0) > 50,
                timestamp: cached.timestamp,
              });
            }
          }
        })
        .catch(() => {
          // Some browsers/iframes reject permissions.query for geolocation
        });
    } catch {
      // Ignore synchronously thrown unsupported query errors
    }
  }

  let prevFix = null;
  let smoothedHeading = null;
  let stopped = false;

  // 5. Invoke navigator.geolocation.watchPosition() directly and synchronously
  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      if (stopped) return;
      const { latitude, longitude, speed, heading, accuracy } = position.coords;
      const timestamp = position.timestamp || Date.now();

      // Use genuine hardware/OS speed (m/s -> km/h) if reported; otherwise derive ONLY from
      // real sustained GPS movement (> 15 m over >= 1.5 s at <= 35 m accuracy). Never fabricate!
      let actualSpeedKmh =
        typeof speed === 'number' && !Number.isNaN(speed) && speed >= 0
          ? Math.round(speed * 3.6)
          : null;

      let rawHeading =
        typeof heading === 'number' && !Number.isNaN(heading) && heading >= 0 ? heading : null;

      if (prevFix && timestamp > prevFix.timestamp) {
        const dtSec = (timestamp - prevFix.timestamp) / 1000;
        const distKm = turf.distance(
          turf.point([prevFix.lon, prevFix.lat]),
          turf.point([longitude, latitude]),
          { units: 'kilometers' }
        );

        if (rawHeading === null && distKm > 0.006) {
          rawHeading =
            (turf.bearing(
              turf.point([prevFix.lon, prevFix.lat]),
              turf.point([longitude, latitude])
            ) +
              360) %
            360;
        }
        if (actualSpeedKmh === null && dtSec >= 1.5 && distKm >= 0.015 && (accuracy || 999) <= 35) {
          const derived = (distKm / dtSec) * 3600;
          if (derived >= 2) {
            actualSpeedKmh = Math.min(180, Math.round(derived));
          }
        }
      }

      if (rawHeading !== null) {
        if (smoothedHeading === null) {
          smoothedHeading = rawHeading;
        } else {
          const delta = normalizeAngleDelta(rawHeading - smoothedHeading);
          smoothedHeading = (smoothedHeading + delta * 0.35 + 360) % 360;
        }
      }

      prevFix = { lon: longitude, lat: latitude, timestamp };

      const normalizedFix = {
        lon: longitude,
        lat: latitude,
        speedKmh: actualSpeedKmh, // null if unavailable — NEVER fabricated!
        headingDeg: smoothedHeading,
        accuracyMeters: Math.round(accuracy || 0),
        lowAccuracy: (accuracy || 0) > 50,
        timestamp,
      };
      setCachedGeoPosition(normalizedFix);
      onFix?.(normalizedFix);
    },
    (err) => {
      if (stopped) return;
      const elapsedMs = Date.now() - startedAt;
      const rawMessage = err?.message || '';
      const errCode = err?.code;

      const finishClassify = (resolvedPermState) => {
        if (stopped) return;
        let info = GPS_ERROR_CATALOG.POSITION_UNAVAILABLE;

        if (!env.isSecureContext) {
          info = GPS_ERROR_CATALOG.INSECURE_CONTEXT;
        } else if (errCode === 1) {
          const policyBlocked =
            env.permissionsPolicyAllows === false ||
            isPermissionsPolicyErrorMessage(rawMessage) ||
            (env.inIframe && resolvedPermState !== 'denied' && elapsedMs < 350);

          info = policyBlocked
            ? GPS_ERROR_CATALOG.EMBEDDED_RESTRICTION
            : GPS_ERROR_CATALOG.PERMISSION_DENIED;
        } else if (errCode === 2) {
          info = GPS_ERROR_CATALOG.POSITION_UNAVAILABLE;
        } else if (errCode === 3) {
          info = GPS_ERROR_CATALOG.TIMEOUT;
        }

        onError?.({
          code: errCode ?? 'UNKNOWN',
          ...info,
          permissionDenied:
            info.errorType === 'PERMISSION_DENIED' || info.errorType === 'EMBEDDED_RESTRICTION',
          message: info.title,
          rawMessage,
          diagnostics: { ...env, permissionApiState: resolvedPermState, elapsedMs },
        });
      };

      // If errCode === 1 inside an iframe and permissions API hasn't settled yet, query once quickly
      // to distinguish an instant iframe Permissions Policy block from an actual browser 'denied' setting
      if (
        errCode === 1 &&
        env.inIframe &&
        !isPermissionsPolicyErrorMessage(rawMessage) &&
        permissionApiState === null &&
        typeof navigator !== 'undefined' &&
        navigator.permissions?.query
      ) {
        navigator.permissions
          .query({ name: 'geolocation' })
          .then((s) => {
            permissionApiState = s?.state || null;
            finishClassify(permissionApiState);
          })
          .catch(() => finishClassify(permissionApiState));
      } else {
        finishClassify(permissionApiState);
      }
    },
    {
      enableHighAccuracy: true,
      maximumAge: 1000,
      timeout: 12000,
    }
  );

  return () => {
    stopped = true;
    try {
      navigator.geolocation.clearWatch(watchId);
    } catch {}
  };
}

// ============================================================================
// V10 DESTINATION-BASED NAVIGATION, DRIVER GUIDANCE & BILINGUAL VOICE ENGINE
// ============================================================================

export { VEHICLE_CATEGORIES };

const TAMIL_HAZARD_TEXT = {
  school: 'முன்னால் பள்ளி பகுதி உள்ளது. வேகத்தை குறைத்து கவனமாக செல்லவும்.',
  village: 'முன்னால் கிராம நுழைவு பகுதி உள்ளது. வேகத்தை குறைக்கவும்.',
  sharp_curve: 'முன்னால் கூர்மையான வளைவு உள்ளது. மெதுவாக திருப்பவும்.',
  junction: 'முன்னால் சாலை சந்திப்பு உள்ளது. கவனமாக செல்லவும்.',
  pedestrian: 'முன்னால் பாதசாரி கடவு உள்ளது. வேகத்தை குறைக்கவும்.',
  roundabout: 'முன்னால் ரவுண்டானா உள்ளது. மெதுவாக அணுகவும்.',
  speed_breaker: 'முன்னால் வேகத்தடை உள்ளது. வேகத்தை குறைக்கவும்.',
  hospital: 'முன்னால் மருத்துவமனை பகுதி உள்ளது. அமைதியாகவும் மெதுவாகவும் செல்லவும்.',
  night: 'இரவு நேர பார்வை வரம்பு உள்ளது. கவனமாகவும் மெதுவாகவும் ஓட்டவும்.',
};

/**
 * Speak hazard or navigation caution in English (en-IN) or Tamil (ta-IN) using Web Speech API.
 */
export function speakNavigationWarning(hazard, language = 'en') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !hazard) return;
  try {
    const isTamil = language === 'ta';
    const text = isTamil
      ? TAMIL_HAZARD_TEXT[hazard.kind] ||
        `முன்னால் ${hazard.distanceAheadM || 150} மீட்டரில் எச்சரிக்கை பகுதி உள்ளது. கவனமாக செல்லவும்.`
      : `${hazard.title || 'Caution ahead'} in ${hazard.distanceAheadM || 150} metres. Reduce speed and stay alert.`;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = isTamil ? 'ta-IN' : 'en-IN';
    utter.rate = isTamil ? 0.94 : 1.0;
    utter.volume = 0.9;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore browser speech synthesis restriction cleanly
  }
}

/**
 * Search Tamil Nadu & arbitrary places for Origin / Destination autocomplete.
 * Priority: Backend V10 geocode (if configured) -> Local TN Directory + live Nominatim query.
 */
export async function searchNavigationPlaces(rawQuery) {
  const q = String(rawQuery || '').trim();
  if (!q) return TAMIL_NADU_PLACES.slice(0, 8);

  const lower = q.toLowerCase();
  const localMatches = TAMIL_NADU_PLACES.filter(
    (p) =>
      p.name.toLowerCase().includes(lower) ||
      p.subtitle.toLowerCase().includes(lower) ||
      p.district.toLowerCase().includes(lower)
  );

  // 1. Live Backend Geocode when configured (our Express backend returns { results: [...] })
  if (isBackendConfigured()) {
    const res = await speedtwinApi.navigation.geocode(q, 6);
    const rows = Array.isArray(res.data?.results)
      ? res.data.results
      : Array.isArray(res.data?.places)
        ? res.data.places
        : [];
    if (res.ok && rows.length > 0) {
      return rows.map((p, idx) => ({
        id: p.id || `be-place-${idx}`,
        name: p.name || String(p.label || q).split(',')[0].trim(),
        subtitle: p.label || p.subtitle || p.address || 'SpeedTwin Backend Geocode',
        district: p.municipality || p.district || p.state || 'Tamil Nadu',
        coord: Array.isArray(p.coord) ? p.coord : [Number(p.longitude ?? p.lon), Number(p.latitude ?? p.lat)],
        source: 'backend',
        provider: res.data?.provider || 'BACKEND_GEOCODE',
      }));
    }
    return [];
  }

  // 2. Live OpenStreetMap Nominatim lookup (bounded around South India / Tamil Nadu) for arbitrary places
  if (q.length >= 3) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=in&q=${encodeURIComponent(
        `${q}, Tamil Nadu`
      )}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const nominatimPlaces = rows.map((r) => ({
            id: `nom-${r.place_id}`,
            name: r.name || r.display_name.split(',')[0],
            subtitle: r.display_name,
            district: r.address?.state_district || 'Tamil Nadu',
            coord: [Number(r.lon), Number(r.lat)],
            source: 'nominatim',
          }));
          // Merge without duplicating exact names
          const seen = new Set(localMatches.map((m) => m.name.toLowerCase()));
          const merged = [...localMatches];
          for (const np of nominatimPlaces) {
            if (!seen.has(np.name.toLowerCase())) {
              merged.push(np);
              seen.add(np.name.toLowerCase());
            }
          }
          return merged.slice(0, 8);
        }
      }
    } catch {
      // Fallback cleanly to local TN directory
    }
  }

  return localMatches;
}

/**
 * Compute structured V10 driverGuidance object for any active segment.
 * STRICT HONESTY RULE:
 * - Never presents an experimental benchmark as an official legal speed limit.
 * - Suppresses numerical driver guidance whenever posted limit is unverified AND segment
 *   evidence is insufficient or unassessed, outputting a plain-language caution message instead.
 */
export function computeDriverGuidanceForSegment(
  seg,
  vehicleCategory = 'passenger_car',
  { isNightTime = false } = {}
) {
  const vehMeta =
    VEHICLE_CATEGORIES.find((v) => v.id === vehicleCategory) || VEHICLE_CATEGORIES[1];

  // Respect exact Phase 0 server-computed driverGuidance when backed by live V10 backend route safety analysis
  if (seg?.backendDriverGuidance) {
    const bg = seg.backendDriverGuidance;
    const cats = seg.backendSpeedCategories || {};
    const verifiedPosted = cats.verifiedPostedSpeedLimit?.valueKmh ?? seg.verifiedPostedLimitKmh ?? null;
    const osmRecorded = cats.mapRecordedSpeedLimit?.valueKmh ?? seg.recordedPostedLimitKmh ?? null;
    const expBench = cats.candidateSafetyBenchmark?.valueKmh ?? seg.preliminaryBenchmarkKmh ?? null;
    const suppressed = Boolean(bg.numericGuidanceSuppressed);
    const advVal =
      !suppressed && bg.driverFacingAdvisoryKmh != null
        ? Math.min(bg.driverFacingAdvisoryKmh, vehMeta.maxDesignAdvisoryCapKmh)
        : null;

    return {
      mode: suppressed
        ? 'SUPPRESSED_CAUTION_ONLY'
        : bg.cappedByVerifiedLegalLimit || verifiedPosted != null
          ? 'VERIFIED_POSTED_LIMIT'
          : 'CONTEXTUAL_ADVISORY',
      numericalGuidanceSuppressed: suppressed,
      suppressionReason: suppressed ? bg.cautionMessage || bg.guidanceStatus : null,
      verifiedPostedLimitKmh: verifiedPosted,
      osmRecordedSpeedKmh: osmRecorded,
      experimentalBenchmarkKmh: expBench,
      advisorySpeedKmh: advVal,
      cautionMessage: bg.cautionMessage || 'Drive with caution and obey roadside signs.',
      cautionMessageTa: bg.cautionMessageTa || null,
      confidence: suppressed ? 'insufficient' : verifiedPosted != null ? 'high' : 'medium',
      evidenceSource: `SpeedTwin Backend (${bg.guidanceStatus || 'PHASE_0_GUARDRAIL'})`,
      updatedAt: new Date().toISOString(),
    };
  }

  if (!seg || seg.driverRiskId === 'unavailable' || seg.authorityDecision === 'CANNOT_ASSESS') {
    return {
      mode: 'SUPPRESSED_CAUTION_ONLY',
      numericalGuidanceSuppressed: true,
      suppressionReason:
        'Unassessed road stretch or insufficient verified corridor evidence — numerical speed guidance suppressed.',
      verifiedPostedLimitKmh: null,
      osmRecordedSpeedKmh: seg?.osmRecordedSpeedKmh ?? null,
      experimentalBenchmarkKmh: null,
      advisorySpeedKmh: null,
      cautionMessage: isNightTime
        ? 'Unassessed road ahead at night — follow posted road signs and drive cautiously.'
        : 'Unassessed road stretch — obey physical posted signs and scan for local hazards.',
      confidence: 'insufficient',
      evidenceSource: seg?.isUnassessedCustom ? 'Unassessed OSM route geometry' : 'Incomplete corridor screening',
      updatedAt: null,
    };
  }

  const verifiedPosted = seg.verifiedPostedLimitKmh ?? null;
  const osmRecorded = seg.recordedPostedLimitKmh ?? null;
  const expBenchmark = seg.preliminaryBenchmarkKmh ?? null;
  const evidencePct = seg.evidenceCompletenessPct ?? 0;

  // Suppress numerical guidance when evidence completeness is low (< 55%) and no verified legal limit exists
  if (verifiedPosted === null && evidencePct < 55) {
    return {
      mode: 'SUPPRESSED_CAUTION_ONLY',
      numericalGuidanceSuppressed: true,
      suppressionReason:
        'Posted legal limit is unverified and segment evidence is incomplete (< 55%) — numerical recommendation withheld.',
      verifiedPostedLimitKmh: null,
      osmRecordedSpeedKmh: osmRecorded,
      experimentalBenchmarkKmh: expBenchmark,
      advisorySpeedKmh: null,
      cautionMessage:
        seg.driverRiskId === 'high' || seg.driverRiskId === 'elevated'
          ? `Caution (${seg.roadContext}): Reduce speed actively and watch for roadside activity.`
          : 'Unverified signage stretch — follow physical roadside signs and maintain safe headway.',
      confidence: 'low',
      evidenceSource: 'Preliminary corridor screening (unverified signage)',
      updatedAt: null,
    };
  }

  // Otherwise provide verified posted limit or vehicle-capped contextual advisory (explicitly separated!)
  const rawAdvisory = seg.preliminaryAdvisoryKmh ?? expBenchmark;
  const vehicleCappedAdvisory =
    rawAdvisory !== null
      ? Math.min(rawAdvisory, vehMeta.maxDesignAdvisoryCapKmh, isNightTime ? Math.max(30, rawAdvisory - 10) : 999)
      : null;

  return {
    mode: verifiedPosted !== null ? 'VERIFIED_POSTED_LIMIT' : 'CONTEXTUAL_ADVISORY',
    numericalGuidanceSuppressed: false,
    suppressionReason: null,
    verifiedPostedLimitKmh: verifiedPosted,
    osmRecordedSpeedKmh: osmRecorded,
    experimentalBenchmarkKmh: expBenchmark,
    advisorySpeedKmh: vehicleCappedAdvisory,
    cautionMessage: isNightTime
      ? `Night caution (${vehMeta.shortLabel}): Reduced visibility — keep speed well within stopping sight distance.`
      : `${seg.driverRisk?.label || 'Caution'} · ${seg.roadContext} (${vehMeta.shortLabel})`,
    confidence: verifiedPosted !== null ? 'high' : evidencePct >= 75 ? 'medium' : 'low',
    evidenceSource: verifiedPosted !== null ? 'Verified signage + corridor screening' : 'OSM + preliminary engineering screening',
    updatedAt: new Date().toISOString(),
  };
}

let assessedCorridorIndexPromise = null;

function expandBbox(bbox, padDeg) {
  return [bbox[0] - padDeg, bbox[1] - padDeg, bbox[2] + padDeg, bbox[3] + padDeg];
}

function bboxesOverlap(a, b) {
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

function pointInBbox(pt, bbox) {
  return pt[0] >= bbox[0] && pt[0] <= bbox[2] && pt[1] >= bbox[1] && pt[1] <= bbox[3];
}

/**
 * Lazily load and index SpeedTwin's existing assessed corridors (NH-332, SH-58, and any
 * future corridors in CORRIDORS_CATALOG) so Destination (A -> B) routes reuse genuine
 * assessed segment risk colours and mapped hazards wherever geometry overlaps.
 */
async function getAssessedCorridorIndex() {
  if (!assessedCorridorIndexPromise) {
    assessedCorridorIndexPromise = (async () => {
      const entries = [];
      let catalogList = CORRIDORS_CATALOG;
      if (isBackendConfigured()) {
        try {
          const liveList = await previewDataAdapter.fetchCorridors();
          if (Array.isArray(liveList) && liveList.length > 0) {
            catalogList = liveList;
          }
        } catch {
          catalogList = CORRIDORS_CATALOG;
        }
      }
      for (const meta of catalogList) {
        try {
          const bundle = await previewDataAdapter.fetchCorridorBundle(meta.id);
          if (!bundle?.segments?.length) continue;

          const indexedSegments = [];
          let minLon = Infinity;
          let minLat = Infinity;
          let maxLon = -Infinity;
          let maxLat = -Infinity;

          for (const seg of bundle.segments) {
            const segCoords = seg.coordinates || [];
            if (segCoords.length < 2) continue;
            const segLine = turf.lineString(segCoords);
            const segBbox = turf.bbox(segLine);
            if (segBbox[0] < minLon) minLon = segBbox[0];
            if (segBbox[1] < minLat) minLat = segBbox[1];
            if (segBbox[2] > maxLon) maxLon = segBbox[2];
            if (segBbox[3] > maxLat) maxLat = segBbox[3];

            let peakCurve = 0;
            if (segCoords.length >= 3) {
              const segLenM = Math.max(25, turf.length(segLine, { units: 'kilometers' }) * 1000);
              const bStart = turf.bearing(turf.point(segCoords[0]), turf.point(segCoords[1]));
              const bEnd = turf.bearing(
                turf.point(segCoords[segCoords.length - 2]),
                turf.point(segCoords[segCoords.length - 1])
              );
              peakCurve = Math.abs(normalizeAngleDelta(bEnd - bStart)) * (100 / segLenM);
            }

            indexedSegments.push({
              seg,
              lineFeature: segLine,
              bbox: expandBbox(segBbox, 0.0014),
              risk: deriveDriverRiskClassification(seg, peakCurve),
              corridor: bundle.corridor || meta,
            });
          }

          if (!indexedSegments.length) continue;

          const segByNum = new Map(indexedSegments.map((item) => [item.seg.segmentNumber, item]));
          const indexedLandmarks = (bundle.landmarks || [])
            .map((lm) => {
              const owner = segByNum.get(lm.segmentNumber);
              const coord =
                Array.isArray(lm.coordinates) && lm.coordinates.length >= 2
                  ? lm.coordinates
                  : owner?.seg?.coordinates?.[Math.floor((owner.seg.coordinates.length || 1) / 2)] || null;
              if (!coord) return null;
              return {
                ...lm,
                coord,
                ownerRisk: owner?.risk || null,
                corridorCode: (bundle.corridor || meta).code,
              };
            })
            .filter(Boolean);

          entries.push({
            corridor: bundle.corridor || meta,
            bbox: expandBbox([minLon, minLat, maxLon, maxLat], 0.0025),
            segments: indexedSegments,
            landmarks: indexedLandmarks,
          });
        } catch {
          // Skip unavailable corridor bundle gracefully
        }
      }
      return entries;
    })();
  }
  return assessedCorridorIndexPromise;
}

/**
 * Find the closest genuinely matching assessed corridor segment for a custom route sub-segment.
 * Returns null if the sub-segment lies more than `maxDistMeters` from all assessed corridors.
 */
function matchSegmentToAssessedCorridors(segCoords, overlappingCorridors, maxDistMeters = 110) {
  if (!segCoords?.length || !overlappingCorridors?.length) return null;

  const sampleIndices =
    segCoords.length >= 3
      ? [
          Math.floor((segCoords.length - 1) * 0.25),
          Math.floor((segCoords.length - 1) * 0.5),
          Math.floor((segCoords.length - 1) * 0.75),
        ]
      : [0, segCoords.length - 1];

  const midIdx = Math.floor((segCoords.length - 1) * 0.5);
  const midPtCoord = segCoords[midIdx];
  const midTurfPt = turf.point(midPtCoord);

  let bestItem = null;
  let bestDistM = Infinity;

  for (const corridorEntry of overlappingCorridors) {
    if (!pointInBbox(midPtCoord, corridorEntry.bbox)) continue;
    for (const item of corridorEntry.segments) {
      if (!pointInBbox(midPtCoord, item.bbox)) continue;
      const distM = turf.pointToLineDistance(midTurfPt, item.lineFeature, { units: 'meters' });
      if (distM < bestDistM) {
        bestDistM = distM;
        bestItem = item;
      }
    }
  }

  if (!bestItem || bestDistM > maxDistMeters) return null;

  // Confirm at least one secondary sample is also reasonably near the same corridor to avoid perpendicular-crossing false positives
  if (sampleIndices.length >= 2) {
    const parentCorridor = overlappingCorridors.find((c) => c.corridor.id === bestItem.corridor.id);
    if (parentCorridor) {
      let nearbyCount = 0;
      for (const sIdx of sampleIndices) {
        const ptCoord = segCoords[sIdx];
        const pt = turf.point(ptCoord);
        let minD = Infinity;
        for (const item of parentCorridor.segments) {
          if (!pointInBbox(ptCoord, item.bbox)) continue;
          const d = turf.pointToLineDistance(pt, item.lineFeature, { units: 'meters' });
          if (d < minD) minD = d;
        }
        if (minD <= maxDistMeters * 1.25) nearbyCount++;
      }
      if (nearbyCount < 2) return null;
    }
  }

  return bestItem;
}

/**
 * Extract genuine mapped corridor landmarks (schools, hospitals, bus stops, junctions,
 * pedestrian crossings, speed breakers) that lie along matched portions of a custom route.
 */
function extractMatchedCorridorHazards(lineFeature, totalLengthM, segments, matchedCorridorEntries) {
  const mappedHazards = [];
  const HAZARD_META = {
    school: { title: 'School crossing ahead', advisory: 30, riskId: 'high' },
    hospital: { title: 'Hospital zone ahead', advisory: 40, riskId: 'elevated' },
    junction: { title: 'Village junction ahead', advisory: 35, riskId: 'elevated' },
    bus_stop: { title: 'Bus stop layby ahead', advisory: 45, riskId: 'caution' },
    pedestrian: { title: 'Pedestrian crossing ahead', advisory: 40, riskId: 'elevated' },
  };

  for (const entry of matchedCorridorEntries) {
    for (const lm of entry.landmarks || []) {
      const snapped = turf.nearestPointOnLine(lineFeature, turf.point(lm.coord), { units: 'kilometers' });
      const offsetM = (snapped.properties?.dist ?? Infinity) * 1000;
      if (offsetM > 125) continue;

      const distM = Math.max(0, Math.min(totalLengthM, (snapped.properties?.location ?? 0) * 1000));
      const ownerSeg = getNavSegmentAt(segments, distM);
      if (!ownerSeg || ownerSeg.isUnassessedCustom) continue;

      const meta = HAZARD_META[lm.type] || { title: lm.label || 'Mapped hazard ahead', advisory: 40, riskId: 'caution' };
      const riskId =
        ownerSeg.driverRiskId && ownerSeg.driverRiskId !== 'normal' && ownerSeg.driverRiskId !== 'unavailable'
          ? ownerSeg.driverRiskId
          : meta.riskId;

      mappedHazards.push({
        id: `corridor-haz-${entry.corridor.id}-${lm.id}`,
        kind: lm.type || 'junction',
        title: meta.title,
        label: lm.label || meta.title,
        detail: lm.detail || `${entry.corridor.code} assessed corridor landmark`,
        coord: snapped.geometry.coordinates,
        distM,
        segmentNumber: ownerSeg.segmentNumber,
        upcomingAdvisoryKmh: ownerSeg.preliminaryAdvisoryKmh ?? meta.advisory,
        riskId,
        dataOrigin: 'mapped_geometry',
      });
    }
  }
  return mappedHazards;
}

/**
 * Group contiguous assessed-corridor and unassessed stretches into clean, truthful
 * Continuous Safety Zone summaries for the Journey Planner Safety Zones sheet.
 */
function buildContinuousZonesFromSegments(id, segments, totalLengthKm, originPlace, destinationPlace) {
  if (!segments.length) return [];

  const groups = [];
  for (const seg of segments) {
    const key = seg.matchedCorridorCode || (seg.isUnassessedCustom ? 'UNASSESSED' : 'ASSESSED');
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.endKm = seg.endKm;
      last.segments.push(seg);
    } else {
      groups.push({
        key,
        corridorCode: seg.matchedCorridorCode || null,
        isUnassessed: Boolean(seg.isUnassessedCustom),
        startKm: seg.startKm,
        endKm: seg.endKm,
        segments: [seg],
      });
    }
  }

  return groups.map((g, idx) => {
    const rangeKm = `${g.startKm.toFixed(1)}–${g.endKm.toFixed(1)} km`;
    if (!g.isUnassessed) {
      const highCount = g.segments.filter((s) => s.driverRiskId === 'high').length;
      const elevCount = g.segments.filter((s) => s.driverRiskId === 'elevated').length;
      const cautCount = g.segments.filter((s) => s.driverRiskId === 'caution').length;
      const normCount = g.segments.filter((s) => s.driverRiskId === 'normal').length;
      const parts = [];
      if (highCount) parts.push(`${highCount} high`);
      if (elevCount) parts.push(`${elevCount} elevated`);
      if (cautCount) parts.push(`${cautCount} caution`);
      if (normCount) parts.push(`${normCount} normal`);
      return {
        id: `${id}-zone-${idx + 1}`,
        label: g.corridorCode
          ? `${g.corridorCode} Assessed Safety Corridor`
          : 'Assessed Corridor Stretch',
        rangeKm,
        status: parts.length
          ? `${g.segments.length} assessed segments (${parts.join(' · ')})`
          : `${g.segments.length} assessed corridor segments`,
      };
    }

    const isOrigin = idx === 0 && g.startKm < 0.2;
    const isDest = idx === groups.length - 1 && Math.abs(g.endKm - totalLengthKm) < 0.25;
    return {
      id: `${id}-zone-${idx + 1}`,
      label: isOrigin
        ? `Origin Approach · ${originPlace.name}`
        : isDest
          ? `Destination Approach · ${destinationPlace.name}`
          : 'Unassessed Regional Highway Stretch',
      rangeKm,
      status: 'Outside assessed corridors — neutral grey · obey posted signage',
    };
  });
}

/**
 * Normalize explicit V11 backend segment risk classification consistently into DRIVER_RISK_META
 * without overriding valid risk assessments or fabricating missing ones.
 */
function resolveBackendSegmentRisk(bs, curv = 0) {
  const dg = bs.driverGuidance || bs.modules?.speedIntelligence?.driverGuidance || null;
  const rs = bs.modules?.riskScreening || bs.riskScreening || null;
  const rawRisk = String(
    bs.driverRiskId || bs.riskTier || bs.riskBand || bs.safetyTier || rs?.riskBand || rs?.riskTier || ''
  )
    .trim()
    .toLowerCase();

  let riskId = null;
  if (rawRisk.includes('high') || rawRisk.includes('priority') || rawRisk.includes('critical')) {
    riskId = 'high';
  } else if (rawRisk.includes('elevated') || rawRisk.includes('moderate_high')) {
    riskId = 'elevated';
  } else if (rawRisk.includes('caution') || rawRisk.includes('verify') || rawRisk.includes('moderate')) {
    riskId = 'caution';
  } else if (rawRisk.includes('normal') || rawRisk.includes('low') || rawRisk.includes('monitor')) {
    riskId = 'normal';
  } else if (rawRisk.includes('unavail') || rawRisk.includes('unassess') || rawRisk.includes('cannot')) {
    riskId = 'unavailable';
  }

  if (!riskId) {
    const decision = bs.authorityDecision || bs.decision || rs?.decision || null;
    const priorityScore =
      bs.priorityScore ?? rs?.priorityScore ?? rs?.compositeRiskScore ?? null;
    if (decision || priorityScore !== null) {
      const derived = deriveDriverRiskClassification(
        {
          decision: decision || 'VERIFY_FIRST',
          roadContext: String(bs.primaryContext || bs.roadContext || '').replace(/_/g, ' '),
          priorityScore,
          recordedPostedLimitKmh: bs.modules?.speedIntelligence?.categories?.mapRecordedSpeedLimit?.valueKmh ?? null,
          preliminaryBenchmarkKmh: bs.modules?.speedIntelligence?.categories?.candidateSafetyBenchmark?.valueKmh ?? null,
        },
        curv
      );
      riskId = derived.driverRiskId;
    }
  }

  if (!riskId) {
    const ctx = String(bs.primaryContext || '').toLowerCase();
    if (dg?.guidanceStatus === 'SUPPRESSED_INSUFFICIENT_EVIDENCE') {
      riskId = 'unavailable';
    } else if (ctx.includes('school') || ctx.includes('town_approach') || ctx.includes('commercial')) {
      riskId = 'high';
    } else if (ctx.includes('village') || ctx.includes('junction') || curv >= 22) {
      riskId = 'elevated';
    } else if (curv >= 12 || (bs.hazardsCount || 0) > 0) {
      riskId = 'caution';
    } else {
      riskId = 'normal';
    }
  }

  return riskId;
}

/**
 * Build a complete SpeedTwin Navigation Route from an OSRM/Preview route payload.
 * Matches route geometry against SpeedTwin's existing assessed corridor segments (NH-332, SH-58, etc.)
 * wherever supported, preserving exact colour-coded risk classifications & mapped hazards while
 * keeping genuinely unassessed stretches strictly neutral grey.
 */
function buildDestinationRouteFromGeometry({
  id,
  label,
  originPlace,
  destinationPlace,
  coords,
  durationSec,
  steps = [],
  vehicleCategory = 'passenger_car',
  provenance = 'UI_PREVIEW_DEMO',
  coverageLimitation = null,
  assessedCorridors = [],
}) {
  const lineFeature = turf.lineString(coords);
  const routeBbox = turf.bbox(lineFeature);
  const totalLengthKm = turf.length(lineFeature, { units: 'kilometers' });
  const totalLengthM = totalLengthKm * 1000;

  // Identify assessed corridors whose bounding boxes overlap this custom route
  const overlappingCorridors = (assessedCorridors || []).filter((c) => bboxesOverlap(routeBbox, c.bbox));

  // Use finer segment slices (~140 m) when overlapping an assessed corridor so segment-by-segment
  // green/yellow/orange/red transitions remain crisp; otherwise keep clean ~500 m slices.
  const segLenTargetKm =
    overlappingCorridors.length > 0
      ? Math.max(0.11, Math.min(0.24, totalLengthKm / Math.min(96, Math.max(24, Math.round(totalLengthKm * 7.5)))))
      : Math.max(0.45, Math.min(1.2, totalLengthKm / Math.min(36, Math.max(6, Math.round(totalLengthKm * 2)))));

  const segCount = Math.max(2, Math.ceil(totalLengthKm / segLenTargetKm));
  const segments = [];
  const matchedCorridorIds = new Set();
  let matchedLengthKm = 0;

  for (let i = 0; i < segCount; i++) {
    const startKm = i * segLenTargetKm;
    const endKm = Math.min(totalLengthKm, (i + 1) * segLenTargetKm);
    if (endKm <= startKm + 0.01) continue;
    const sliced = turf.lineSliceAlong(lineFeature, startKm, endKm, { units: 'kilometers' });
    const segCoords = sliced.geometry.coordinates;

    // Measure genuine horizontal curvature from actual road geometry
    let peakCurve = 0;
    if (segCoords.length >= 3) {
      const bStart = turf.bearing(turf.point(segCoords[0]), turf.point(segCoords[1]));
      const bEnd = turf.bearing(
        turf.point(segCoords[segCoords.length - 2]),
        turf.point(segCoords[segCoords.length - 1])
      );
      peakCurve = Math.abs(normalizeAngleDelta(bEnd - bStart)) * (100 / Math.max(40, (endKm - startKm) * 1000));
    }

    const matched = matchSegmentToAssessedCorridors(segCoords, overlappingCorridors);
    if (matched) {
      matchedCorridorIds.add(matched.corridor.id);
      matchedLengthKm += endKm - startKm;
      const mSeg = matched.seg;
      const mRisk = matched.risk;

      segments.push({
        id: `${id}-seg-${i + 1}`,
        segmentNumber: i + 1,
        routeIndex: i,
        routeCoords: segCoords,
        coordinates: segCoords,
        startKm,
        endKm,
        startM: startKm * 1000,
        endM: endKm * 1000,
        midM: (startKm + endKm) * 0.5 * 1000,
        lengthM: (endKm - startKm) * 1000,
        roadContext: mSeg.roadContext || `${matched.corridor.code} Assessed Segment`,
        decision: mSeg.decision || mRisk.authorityDecision,
        authorityDecision: mRisk.authorityDecision,
        priorityScore: mSeg.priorityScore ?? null,
        driverRiskId: mRisk.driverRiskId,
        driverRisk: mRisk.driverRisk,
        recordedPostedLimitKmh: mSeg.recordedPostedLimitKmh ?? null,
        verifiedPostedLimitKmh: mSeg.verifiedPostedLimitKmh ?? null,
        preliminaryBenchmarkKmh: mSeg.preliminaryBenchmarkKmh ?? null,
        preliminaryAdvisoryKmh: mRisk.preliminaryAdvisoryKmh ?? null,
        evidenceCompletenessPct: mSeg.evidenceCompletenessPct ?? 65,
        peakCurveDegPer100m: Math.max(peakCurve, mSeg.peakCurveDegPer100m || 0),
        matchedCorridorId: matched.corridor.id,
        matchedCorridorCode: matched.corridor.code,
        matchedSegmentNumber: mSeg.segmentNumber,
        isUnassessedCustom: false,
      });
    } else {
      // Strictly neutral grey for genuinely unassessed stretches — never fabricate risk tiers or speed limits!
      const isSharpBend = peakCurve >= 24;
      segments.push({
        id: `${id}-seg-${i + 1}`,
        segmentNumber: i + 1,
        routeIndex: i,
        routeCoords: segCoords,
        coordinates: segCoords,
        startKm,
        endKm,
        startM: startKm * 1000,
        endM: endKm * 1000,
        midM: (startKm + endKm) * 0.5 * 1000,
        lengthM: (endKm - startKm) * 1000,
        roadContext: isSharpBend
          ? 'Mapped Road Curvature (Unassessed Stretch)'
          : 'Unassessed Regional Highway Stretch',
        decision: 'CANNOT_ASSESS',
        authorityDecision: 'CANNOT_ASSESS',
        driverRiskId: 'unavailable',
        driverRisk: DRIVER_RISK_META.unavailable,
        recordedPostedLimitKmh: null,
        verifiedPostedLimitKmh: null,
        preliminaryBenchmarkKmh: null,
        preliminaryAdvisoryKmh: null,
        evidenceCompletenessPct: isSharpBend ? 25 : 15,
        peakCurveDegPer100m: peakCurve,
        matchedCorridorId: null,
        matchedCorridorCode: null,
        matchedSegmentNumber: null,
        isUnassessedCustom: true,
      });
    }
  }

  const matchedCorridorEntries = overlappingCorridors.filter((c) => matchedCorridorIds.has(c.corridor.id));
  const matchedCodes = matchedCorridorEntries.map((c) => c.corridor.code);
  const matchedPct = totalLengthKm > 0 ? Math.min(100, Math.round((matchedLengthKm / totalLengthKm) * 100)) : 0;

  const shortOrigin = String(originPlace.name || '').split(',')[0].trim() || originPlace.name;
  const shortDest = String(destinationPlace.name || '').split(',')[0].trim() || destinationPlace.name;

  const baseRoute = buildNavRouteFromLine({
    id,
    corridorCode:
      matchedCodes.length === 1 && matchedPct >= 45
        ? matchedCodes[0]
        : matchedCodes.length > 1
          ? matchedCodes.join(' + ')
          : label || 'Custom Route',
    corridorName: `${shortOrigin} to ${shortDest}`,
    sourceLabel: shortOrigin,
    destinationLabel: shortDest,
    lineFeature,
    sourceSegments: segments,
    sourceLandmarks: [],
    isCorridorBacked: matchedCorridorEntries.length > 0,
  });

  // 1. Mapped corridor landmarks (schools, hospitals, bus stops, junctions, pedestrian crossings)
  const corridorHazards = extractMatchedCorridorHazards(
    lineFeature,
    totalLengthM,
    segments,
    matchedCorridorEntries
  );

  // 2. Genuine turn-by-turn steps & junctions/roundabouts from OSRM steps
  const turnInstructions = [];
  const hazards = [...corridorHazards];
  let accumStepM = 0;

  const hasNearbyHazard = (distM, radiusM = 65) =>
    hazards.some((h) => Math.abs(h.distM - distM) < radiusM);

  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    const maneuver = st.maneuver || {};
    const stepDistM = Number(st.distance || 0);
    const roadName = st.name || 'local highway';
    const mType = maneuver.type || 'continue';
    const mod = maneuver.modifier ? ` ${maneuver.modifier}` : '';

    let text = `Continue on ${roadName}`;
    if (mType === 'depart') text = `Head${mod} on ${roadName}`;
    else if (mType === 'arrive') text = `Arrive at ${destinationPlace.name}`;
    else if (mType === 'roundabout' || mType === 'rotary') text = `Enter roundabout onto ${roadName}`;
    else if (mType === 'turn' || mType === 'fork' || mType === 'merge' || mType === 'end of road') {
      text = `Turn${mod} onto ${roadName}`;
    }

    const loc = Array.isArray(maneuver.location)
      ? maneuver.location
      : baseRoute.sampleAt(Math.min(totalLengthM, accumStepM)).coord;

    turnInstructions.push({
      id: `step-${i}`,
      distM: accumStepM,
      stepLengthM: stepDistM,
      type: mType,
      modifier: maneuver.modifier || '',
      roadName,
      instruction: text,
      coord: loc,
    });

    if (mType === 'roundabout' || mType === 'rotary') {
      const ownerSeg = getNavSegmentAt(segments, accumStepM);
      hazards.push({
        id: `haz-rb-${i}`,
        kind: 'roundabout',
        title: 'Roundabout ahead',
        label: roadName,
        detail: 'Extracted from road routing geometry',
        coord: loc,
        distM: accumStepM,
        segmentNumber: ownerSeg?.segmentNumber || 1,
        upcomingAdvisoryKmh: ownerSeg?.preliminaryAdvisoryKmh ?? null,
        riskId: 'elevated',
        dataOrigin: 'mapped_geometry',
      });
    } else if (
      (mType === 'turn' || mType === 'fork') &&
      accumStepM > 150 &&
      accumStepM < totalLengthM - 120 &&
      !hasNearbyHazard(accumStepM, 70)
    ) {
      const ownerSeg = getNavSegmentAt(segments, accumStepM);
      hazards.push({
        id: `haz-jct-${i}`,
        kind: 'junction',
        title: `Junction ahead (${roadName})`,
        label: text,
        detail: 'Mapped highway intersection',
        coord: loc,
        distM: accumStepM,
        segmentNumber: ownerSeg?.segmentNumber || 1,
        upcomingAdvisoryKmh: ownerSeg?.preliminaryAdvisoryKmh ?? null,
        riskId: 'caution',
        dataOrigin: 'mapped_geometry',
      });
    }

    accumStepM += stepDistM;
  }

  // 3. Detect authentic sharp curves directly from route polyline geometry
  let lastCurveM = -500;
  for (let i = 6; i < baseRoute.samples.length - 6; i += 4) {
    const s = baseRoute.samples[i];
    if (Math.abs(s.turnRateDegPer100m) >= 24 && s.distM - lastCurveM > 480) {
      lastCurveM = s.distM;
      const seg = getNavSegmentAt(segments, s.distM);
      hazards.push({
        id: `haz-curve-${Math.round(s.distM)}`,
        kind: 'sharp_curve',
        title: s.turnRateDegPer100m > 0 ? 'Sharp right bend ahead' : 'Sharp left bend ahead',
        label: 'Mapped road curvature',
        detail: 'Detected from route centerline geometry',
        coord: s.coord,
        distM: s.distM,
        segmentNumber: seg?.segmentNumber || 1,
        upcomingAdvisoryKmh: seg?.preliminaryAdvisoryKmh ?? null,
        riskId: 'caution',
        dataOrigin: 'mapped_geometry',
      });
    }
  }

  hazards.sort((a, b) => a.distM - b.distM);

  const estimatedDurationMin = Math.max(
    1,
    Math.round((durationSec || (totalLengthKm / 42) * 3600) / 60)
  );

  const continuousZones = buildContinuousZonesFromSegments(
    id,
    segments,
    totalLengthKm,
    originPlace,
    destinationPlace
  );

  const computedCoverageNotice =
    coverageLimitation ||
    (matchedCodes.length > 0
      ? matchedPct >= 85
        ? `Matched to SpeedTwin assessed corridor ${matchedCodes.join(', ')} (${matchedPct}% of route). Assessed segments display existing screening risk colours and mapped hazards; remaining local approach stretches appear neutral.`
        : `Partially matched to SpeedTwin assessed corridor ${matchedCodes.join(', ')} (${matchedPct}% of route). Assessed corridor stretches display existing risk colours and mapped hazards; unassessed connector stretches remain neutral with numeric speed guidance suppressed.`
      : 'This origin-destination route lies outside SpeedTwin’s currently assessed corridors (NH-332 and SH-58). Unassessed segments remain neutral grey and numerical speed advisories are suppressed in favour of geometry-derived caution alerts.');

  return {
    ...baseRoute,
    corridorId: id,
    vehicleCategory,
    matchedCorridorCodes: matchedCodes,
    matchedCoveragePct: matchedPct,
    estimatedDurationMin,
    turnInstructions,
    continuousZones,
    segments,
    hazards,
    provenance,
    coverageLimitation: computedCoverageNotice,
  };
}

function mapBackendAnalyzedRoute(
  r,
  originPlace,
  destinationPlace,
  vehicleCategory,
  assessedCorridors = []
) {
  const coords = r.geometry?.coordinates || [];
  const lineFeature = turf.lineString(coords);
  const routeBbox = turf.bbox(lineFeature);
  const totalLengthKm = Number(r.totalDistanceKm || turf.length(lineFeature, { units: 'kilometers' }));
  const totalLengthM = Number(r.totalDistanceMetres || totalLengthKm * 1000);

  const overlappingCorridors = (assessedCorridors || []).filter((c) => bboxesOverlap(routeBbox, c.bbox));
  const matchedCorridorIds = new Set();

  const backendSegs = Array.isArray(r.safetySegments) ? r.safetySegments : [];
  const segments = backendSegs.map((bs, idx) => {
    const startM = Number(bs.distanceFromStartM ?? idx * 350);
    const lenM = Number(bs.lengthMetres ?? 350);
    const endM = startM + lenM;
    const segCoords = bs.geometry?.coordinates?.length >= 2 ? bs.geometry.coordinates : coords.slice(0, 2);
    const dg = bs.driverGuidance || bs.modules?.speedIntelligence?.driverGuidance || null;
    const cats = bs.modules?.speedIntelligence?.categories || {};
    const curv = Number(bs.modules?.roadAudit?.curvatureDegPer100m || 0);
    const ctx = String(bs.primaryContext || bs.roadContext || 'rural_highway').replace(/_/g, ' ');

    let riskId = resolveBackendSegmentRisk(bs, curv);
    let matchedCorridor = null;
    let roadContext = ctx.replace(/\b\w/g, (c) => c.toUpperCase());
    let recordedPostedLimitKmh = cats.mapRecordedSpeedLimit?.valueKmh ?? null;
    let verifiedPostedLimitKmh = cats.verifiedPostedSpeedLimit?.valueKmh ?? null;
    let preliminaryBenchmarkKmh = cats.candidateSafetyBenchmark?.valueKmh ?? null;
    let preliminaryAdvisoryKmh = dg?.numericGuidanceSuppressed ? null : dg?.driverFacingAdvisoryKmh ?? null;
    let evidenceCompletenessPct = Math.round(
      (bs.modules?.speedIntelligence?.uncertaintyAssessment?.evidenceCompleteness ?? 0.35) * 100
    );
    let authorityDecision =
      bs.authorityDecision ||
      bs.decision ||
      (riskId === 'unavailable' ? 'CANNOT_ASSESS' : riskId === 'high' ? 'PRIORITY_REVIEW' : riskId === 'elevated' ? 'VERIFY_FIRST' : 'MONITOR');

    // If backend returned an unassessed/suppressed segment that geometrically overlaps an assessed SpeedTwin corridor,
    // inherit the assessed corridor segment's genuine risk classification without fabricating values.
    if (overlappingCorridors.length > 0) {
      const matched = matchSegmentToAssessedCorridors(segCoords, overlappingCorridors);
      if (matched) {
        matchedCorridor = matched.corridor;
        matchedCorridorIds.add(matched.corridor.id);
        if (riskId === 'unavailable') {
          riskId = matched.risk.driverRiskId;
          authorityDecision = matched.risk.authorityDecision;
          roadContext = matched.seg.roadContext || roadContext;
          recordedPostedLimitKmh = recordedPostedLimitKmh ?? matched.seg.recordedPostedLimitKmh ?? null;
          verifiedPostedLimitKmh = verifiedPostedLimitKmh ?? matched.seg.verifiedPostedLimitKmh ?? null;
          preliminaryBenchmarkKmh = preliminaryBenchmarkKmh ?? matched.seg.preliminaryBenchmarkKmh ?? null;
          preliminaryAdvisoryKmh = preliminaryAdvisoryKmh ?? matched.risk.preliminaryAdvisoryKmh ?? null;
          evidenceCompletenessPct = Math.max(evidenceCompletenessPct, matched.seg.evidenceCompletenessPct ?? 0);
        }
      }
    }

    return {
      id: `${r.routeId}-seg-${idx + 1}`,
      segmentCode: bs.segmentCode,
      segmentNumber: idx + 1,
      routeIndex: idx,
      routeCoords: segCoords,
      coordinates: segCoords,
      startKm: Number((startM / 1000).toFixed(3)),
      endKm: Number((endM / 1000).toFixed(3)),
      startM,
      endM,
      midM: startM + lenM * 0.5,
      lengthM: lenM,
      roadContext,
      decision: authorityDecision,
      authorityDecision,
      driverRiskId: riskId,
      driverRisk: DRIVER_RISK_META[riskId] || DRIVER_RISK_META.unavailable,
      recordedPostedLimitKmh,
      verifiedPostedLimitKmh,
      preliminaryBenchmarkKmh,
      preliminaryAdvisoryKmh,
      evidenceCompletenessPct,
      peakCurveDegPer100m: curv,
      backendDriverGuidance: dg,
      backendSpeedCategories: cats,
      backendNightSight: bs.modules?.nightSight || null,
      matchedCorridorId: matchedCorridor?.id || null,
      matchedCorridorCode: matchedCorridor?.code || null,
      isUnassessedCustom: riskId === 'unavailable',
    };
  });

  const shortOrigin = String(originPlace.name || '').split(',')[0].trim() || originPlace.name;
  const shortDest = String(destinationPlace.name || '').split(',')[0].trim() || destinationPlace.name;
  const matchedCodesBackend = overlappingCorridors
    .filter((c) => matchedCorridorIds.has(c.corridor.id))
    .map((c) => c.corridor.code);

  const baseRoute = buildNavRouteFromLine({
    id: r.routeId,
    corridorCode:
      matchedCodesBackend.length > 0 ? matchedCodesBackend.join(' + ') : r.label || 'Assessed Route',
    corridorName: `${shortOrigin} to ${shortDest}`,
    sourceLabel: shortOrigin,
    destinationLabel: shortDest,
    lineFeature,
    sourceSegments: segments,
    sourceLandmarks: [],
    isCorridorBacked: true,
  });

  const turnInstructions = (r.instructions || []).map((ins, idx) => ({
    id: `be-step-${idx}`,
    distM: Number(ins.routeOffsetMetres || 0),
    stepLengthM: Number(ins.distanceToNextMetres || 0),
    type: String(ins.maneuverType || 'CONTINUE').toLowerCase(),
    modifier: '',
    roadName: ins.roadName || 'Highway',
    instruction: ins.text || 'Continue on route',
    coord: Array.isArray(ins.location) && ins.location.length === 2 ? ins.location : coords[0],
  }));

  const mapHazardKind = (hType = '') => {
    const t = String(hType).toUpperCase();
    if (t.includes('SCHOOL')) return 'school';
    if (t.includes('HOSPITAL')) return 'hospital';
    if (t.includes('CURVE')) return 'sharp_curve';
    if (t.includes('BUS')) return 'bus_stop';
    if (t.includes('CROSSING') || t.includes('PEDESTRIAN')) return 'pedestrian';
    if (t.includes('RAIL')) return 'railway_crossing';
    if (t.includes('BREAKER') || t.includes('HUMP')) return 'speed_breaker';
    if (t.includes('ROUNDABOUT')) return 'roundabout';
    return 'junction';
  };

  const hazards = (r.hazards || []).map((h, idx) => ({
    id: h.hazardId || `be-haz-${idx}`,
    kind: mapHazardKind(h.type || h.hazardType),
    title: h.title || h.label || String(h.type || 'Mapped Hazard').replace(/_/g, ' '),
    label: h.cautionText || h.name || 'Mapped route hazard',
    detail: h.accessUncertainty || h.provenance || 'Derived from backend route safety engine',
    coord: Array.isArray(h.coordinates) && h.coordinates.length === 2
      ? h.coordinates
      : baseRoute.sampleAt(Math.min(totalLengthM, Number(h.distanceAlongRouteM || 0))).coord,
    distM: Number(h.distanceAlongRouteM || 0),
    segmentNumber: getNavSegmentAt(segments, Number(h.distanceAlongRouteM || 0))?.segmentNumber || 1,
    upcomingAdvisoryKmh: h.advisorySpeedKmh ?? null,
    riskId: String(h.severity || '').toUpperCase() === 'HIGH' ? 'high' : 'elevated',
    dataOrigin: h.dataOrigin || 'CONNECTED_BACKEND',
  }));

  // Append matched corridor landmarks that are not already covered by backend hazards
  const matchedCorridorEntries = overlappingCorridors.filter((c) => matchedCorridorIds.has(c.corridor.id));
  if (matchedCorridorEntries.length > 0) {
    const extraCorridorHazards = extractMatchedCorridorHazards(
      lineFeature,
      totalLengthM,
      segments,
      matchedCorridorEntries
    );
    for (const ch of extraCorridorHazards) {
      if (!hazards.some((existing) => Math.abs(existing.distM - ch.distM) < 70)) {
        hazards.push(ch);
      }
    }
  }
  hazards.sort((a, b) => a.distM - b.distM);

  const continuousZones =
    Array.isArray(r.continuousZones) && r.continuousZones.length > 0
      ? r.continuousZones.map((z, idx) => ({
          id: z.zoneCode || `be-zone-${idx}`,
          label: `${z.zoneCode || `Zone ${idx + 1}`} · ${String(z.zoneType || 'highway').replace(/_/g, ' ')}`,
          rangeKm: `${Number(z.startKm || 0).toFixed(1)}–${Number(z.endKm || totalLengthKm).toFixed(1)} km`,
          status: z.zoneBenchmarkKmh ? `Zone benchmark ${z.zoneBenchmarkKmh} km/h` : 'Contextual highway stretch',
        }))
      : buildContinuousZonesFromSegments(r.routeId, segments, totalLengthKm, originPlace, destinationPlace);

  const poiStatus = r.safetySummary?.poiTelemetry?.poiCoverageStatus || 'OSM_CORRIDOR_RETRIEVED';
  const coverageLimitation =
    poiStatus === 'OSM_OVERPASS_UNAVAILABLE_GEOMETRY_ONLY'
      ? `Routed via ${r.provider}. Overpass POI server was rate-limited; showing geometry-derived curves & turns honestly without fabricating roadside POIs.`
      : `${r.safetySummary?.dataProvenanceNotice || `Routed live via ${r.provider} with OpenStreetMap corridor hazard analysis.`}`;

  return {
    ...baseRoute,
    backendRouteId: r.routeId,
    backendProvider: r.provider,
    corridorId: r.routeId,
    vehicleCategory,
    estimatedDurationMin: Math.max(1, Math.round(Number(r.estimatedDurationMinutes || (r.estimatedDurationSeconds || 0) / 60 || 1))),
    alternativesSummary: r.alternativesSummary || [],
    alternativeComparison: r.alternativeComparison || null,
    safetySummary: r.safetySummary || null,
    turnInstructions,
    continuousZones,
    segments: segments.length > 0 ? segments : baseRoute.segments,
    hazards,
    provenance: 'CONNECTED_BACKEND',
    coverageLimitation,
  };
}

/**
 * Calculate arbitrary Origin -> Destination routes (including alternative routes).
 * Prioritises connected SpeedTwin MERN Backend (/api/nav/routes with autoAnalyseSafety: true)
 * and spatially matches overlapping stretches against SpeedTwin's assessed corridors.
 */
export async function calculateDestinationRoutes({
  originPlace,
  destinationPlace,
  vehicleCategory = 'passenger_car',
}) {
  if (!originPlace && !destinationPlace) {
    return { ok: false, error: 'Please select both a valid starting location and destination.', routes: [] };
  }

  const assessedCorridors = await getAssessedCorridorIndex();

  // 1. Live SpeedTwin V10/V11 Backend (/api/nav/routes -> TomTom Routing v1 + OSRM fallback + dynamic safety analysis)
  if (isBackendConfigured()) {
    const originPayload = originPlace?.coord
      ? { label: originPlace.name, latitude: originPlace.coord[1], longitude: originPlace.coord[0] }
      : String(originPlace?.name || originPlace || '');
    const destPayload = destinationPlace?.coord
      ? { label: destinationPlace.name, latitude: destinationPlace.coord[1], longitude: destinationPlace.coord[0] }
      : String(destinationPlace?.name || destinationPlace || '');

    const res = await speedtwinApi.navigation.calculateRoute({
      origin: originPayload,
      destination: destPayload,
      vehicleCategory,
      includeAlternatives: true,
      autoAnalyseSafety: true,
    });

    if (res.ok && res.data?.route?.geometry?.coordinates?.length >= 2) {
      const resolvedOrigin = originPlace || { name: res.data.route.origin?.label || 'Origin' };
      const resolvedDest = destinationPlace || { name: res.data.route.destination?.label || 'Destination' };
      const altComp = res.data.alternativeComparison || res.data.route.alternativeComparison || null;
      const primary = {
        ...mapBackendAnalyzedRoute(
          res.data.route,
          resolvedOrigin,
          resolvedDest,
          vehicleCategory,
          assessedCorridors
        ),
        alternativeComparison: altComp,
      };
      const alts = Array.isArray(res.data.alternatives)
        ? res.data.alternatives
            .filter((alt) => alt?.geometry?.coordinates?.length >= 2)
            .map((alt) => ({
              ...mapBackendAnalyzedRoute(alt, resolvedOrigin, resolvedDest, vehicleCategory, assessedCorridors),
              alternativeComparison: altComp,
            }))
        : [];
      return { ok: true, provenance: 'CONNECTED_BACKEND', routes: [primary, ...alts], alternativeComparison: altComp, error: null };
    }
    return {
      ok: false,
      provenance: 'DATA_UNAVAILABLE',
      error: res.error || 'Configured SpeedTwin backend could not calculate route.',
      routes: [],
    };
  }

  // 2. Preview Mode: Query real road geometry via OSRM (configured VITE_ROUTING_API_URL or public OSRM demo server)
  const osrmBase = (
    import.meta.env?.VITE_ROUTING_API_URL || 'https://router.project-osrm.org'
  ).replace(/\/$/, '');
  const [oLon, oLat] = originPlace.coord;
  const [dLon, dLat] = destinationPlace.coord;

  try {
    const url = `${osrmBase}/route/v1/driving/${oLon},${oLat};${dLon},${dLat}?overview=full&geometries=geojson&alternatives=true&steps=true`;
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.routes) && json.routes.length > 0) {
        const built = json.routes.slice(0, 3).map((r, idx) =>
          buildDestinationRouteFromGeometry({
            id: `osrm-${Date.now()}-${idx}`,
            label: idx === 0 ? 'Fastest Road Route' : `Alternative Route ${idx}`,
            originPlace,
            destinationPlace,
            coords: r.geometry.coordinates,
            durationSec: r.duration,
            steps: r.legs?.[0]?.steps || [],
            vehicleCategory,
            provenance: 'UI_PREVIEW_DEMO',
            assessedCorridors,
          })
        );
        return { ok: true, provenance: 'UI_PREVIEW_DEMO', routes: built, error: null };
      }
    }
  } catch {
    // Fall through to honest offline approximation notice
  }

  // 3. Offline fallback if OSRM is blocked by network firewall (explicitly disclosed!)
  const midLon = (oLon + dLon) / 2;
  const midLat = (oLat + dLat) / 2 + 0.008;
  const fallbackRoute = buildDestinationRouteFromGeometry({
    id: `preview-fallback-${Date.now()}`,
    label: 'Preview Corridor Approximation',
    originPlace,
    destinationPlace,
    coords: [
      [oLon, oLat],
      [midLon, midLat],
      [dLon, dLat],
    ],
    durationSec: null,
    steps: [],
    vehicleCategory,
    provenance: 'UI_PREVIEW_DEMO',
    assessedCorridors,
    coverageLimitation:
      'External routing service could not be reached from this preview network. Showing an approximate path for UI preview only — connect the local V11 backend or OSRM routing service for exact turn-by-turn road geometry.',
  });
  return { ok: true, provenance: 'UI_PREVIEW_DEMO', routes: [fallbackRoute], error: null };
}


