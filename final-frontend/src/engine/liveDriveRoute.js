/**
 * SpeedTwin Live Drive Corridor Route & Live GPS Intelligence Engine
 *
 * Converts the authentic curved OpenStreetMap highway GeoJSON from SpeedTwin's
 * corridor bundle into a metric 3D road spline (East X, Up Y, -North Z),
 * classifies every geographically connected segment into the 4 Live Drive
 * risk tiers (GREEN / YELLOW / ORANGE / RED), derives segment-specific safe
 * speed recommendations from backend screening data, detects real road curves,
 * anchors 3D physical landmarks at exact chainage positions, and tracks live
 * browser GPS fixes against the corridor via Turf.js.
 */

import * as turf from '@turf/turf';

export const RISK_TIERS = {
  green: {
    id: 'green',
    label: 'Normal Zone',
    shortLabel: 'NORMAL',
    colorHex: '#22C55E',
    roadHex: 0x1fd66b,
    edgeHex: 0x52ff9b,
    overlayOpacity: 0.28,
    edgeOpacity: 0.92,
    textColor: '#52FF9B',
    badgeBg: 'rgba(34, 197, 94, 0.18)',
    badgeBorder: 'rgba(82, 255, 155, 0.45)',
  },
  yellow: {
    id: 'yellow',
    label: 'Caution Zone',
    shortLabel: 'CAUTION',
    colorHex: '#FACC15',
    roadHex: 0xfacc15,
    edgeHex: 0xffe95c,
    overlayOpacity: 0.34,
    edgeOpacity: 0.95,
    textColor: '#FFE95C',
    badgeBg: 'rgba(250, 204, 21, 0.2)',
    badgeBorder: 'rgba(255, 233, 92, 0.5)',
  },
  orange: {
    id: 'orange',
    label: 'Elevated Risk',
    shortLabel: 'ELEVATED',
    colorHex: '#F97316',
    roadHex: 0xf97316,
    edgeHex: 0xff9f45,
    overlayOpacity: 0.38,
    edgeOpacity: 0.96,
    textColor: '#FFA452',
    badgeBg: 'rgba(249, 115, 22, 0.22)',
    badgeBorder: 'rgba(255, 159, 69, 0.55)',
  },
  red: {
    id: 'red',
    label: 'High-Risk Zone',
    shortLabel: 'HIGH RISK',
    colorHex: '#EF4444',
    roadHex: 0xef3644,
    edgeHex: 0xff6270,
    overlayOpacity: 0.42,
    edgeOpacity: 0.98,
    textColor: '#FF6B78',
    badgeBg: 'rgba(239, 68, 68, 0.24)',
    badgeBorder: 'rgba(255, 98, 112, 0.6)',
  },
};

/**
 * Derive 4-tier Live Drive risk zone & recommended safe speed directly from
 * SpeedTwin's backend/corridor segment screening attributes.
 */
export function classifySegmentForLiveDrive(seg, curveSharpnessRadPerM = 0) {
  const ctx = (seg.roadContext || '').toLowerCase();
  const decision = seg.decision || 'MONITOR';
  const priority = seg.priorityScore ?? 30;
  const isSharpCurve = curveSharpnessRadPerM > 0.0042;

  let tierId = 'green';
  if (
    decision === 'PRIORITY_REVIEW' ||
    ctx.includes('school crossing') ||
    ctx.includes('commercial frontage') ||
    ctx.includes('town approach') ||
    priority >= 78
  ) {
    tierId = 'red';
  } else if (
    ctx.includes('village junction') ||
    ctx.includes('school zone') ||
    ctx.includes('market approach') ||
    ctx.includes('school frontage') ||
    (decision === 'VERIFY_FIRST' && priority >= 65)
  ) {
    tierId = 'orange';
  } else if (
    decision === 'VERIFY_FIRST' ||
    decision === 'CANNOT_ASSESS' ||
    isSharpCurve ||
    ctx.includes('intersection') ||
    ctx.includes('culvert') ||
    ctx.includes('hamlet') ||
    ctx.includes('crossing') ||
    priority >= 45
  ) {
    tierId = 'yellow';
  }

  // Derive recommended speed from backend preliminary benchmark & zone severity
  let recommendedSpeedKmh = seg.preliminaryBenchmarkKmh ?? null;
  let speedSource = recommendedSpeedKmh !== null ? 'Corridor benchmark' : 'Screening advisory';

  if (tierId === 'red') {
    recommendedSpeedKmh = ctx.includes('junction') || ctx.includes('frontage') ? 30 : 35;
    if (ctx.includes('school')) recommendedSpeedKmh = 30;
  } else if (tierId === 'orange') {
    recommendedSpeedKmh = ctx.includes('junction') ? 35 : 40;
  } else if (tierId === 'yellow') {
    recommendedSpeedKmh = Math.min(recommendedSpeedKmh || 50, 50);
  } else {
    recommendedSpeedKmh = recommendedSpeedKmh || 60;
    // Normalize to crisp navigation increments (30, 35, 40, 50, 60)
    if (recommendedSpeedKmh >= 60) recommendedSpeedKmh = 60;
    else if (recommendedSpeedKmh >= 50) recommendedSpeedKmh = 50;
  }

  const tier = RISK_TIERS[tierId];
  return {
    tierId,
    tier,
    recommendedSpeedKmh,
    speedSource,
    isSharpCurve,
  };
}

/**
 * Convert WGS84 [lon, lat] to local metric XZ coordinates relative to corridor origin
 * (X = East meters, Z = -North meters so Three.js +X is East and -Z is North).
 */
function createLocalProjector(originLon, originLat) {
  const cosLat = Math.cos((originLat * Math.PI) / 180);
  const metersPerDegLat = 111132.954;
  const metersPerDegLon = 111319.488 * cosLat;
  return (lon, lat) => ({
    x: (lon - originLon) * metersPerDegLon,
    z: -(lat - originLat) * metersPerDegLat,
  });
}

/**
 * Build a complete continuous metric 3D road dataset for Live Drive Mode
 * directly from the active SpeedTwin corridor bundle.
 */
export function buildLiveDriveRoute(bundle) {
  if (!bundle?.corridorLine || !bundle?.segments?.length) return null;

  const corridorLine = bundle.corridorLine;
  const totalLengthKm = turf.length(corridorLine, { units: 'kilometers' });
  const totalLengthM = totalLengthKm * 1000;
  const startCoord = corridorLine.geometry.coordinates[0];
  const project = createLocalProjector(startCoord[0], startCoord[1]);

  // 1. Sample authentic OSM corridor centerline densely every 4 meters
  const sampleStepM = 4;
  const sampleCount = Math.max(40, Math.floor(totalLengthM / sampleStepM) + 1);
  const rawPts = [];

  for (let i = 0; i < sampleCount; i++) {
    const distM = Math.min(totalLengthM, i * sampleStepM);
    const pt = turf.along(corridorLine, distM / 1000, { units: 'kilometers' });
    const [lon, lat] = pt.geometry.coordinates;
    const { x, z } = project(lon, lat);
    rawPts.push({ distM, x, z, lon, lat });
  }

  // Gentle 2-pass spatial smoothing (preserving authentic OSM bends while eliminating
  // coarse vertex kinks so first-person driving motion is buttery smooth)
  let pts = rawPts.map((p) => ({ ...p }));
  for (let pass = 0; pass < 3; pass++) {
    const next = pts.map((p) => ({ ...p }));
    for (let i = 1; i < pts.length - 1; i++) {
      next[i].x = pts[i - 1].x * 0.25 + pts[i].x * 0.5 + pts[i + 1].x * 0.25;
      next[i].z = pts[i - 1].z * 0.25 + pts[i].z * 0.5 + pts[i + 1].z * 0.25;
    }
    pts = next;
  }

  // Recompute exact arc-length, unit forward tangents, right normals, and curvature
  let accum = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) {
      accum += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }
    pts[i].s = accum;
  }
  const actualTotalM = accum;

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 2)];
    const next = pts[Math.min(pts.length - 1, i + 2)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    // Unit forward vector (tx, tz) and right-hand perpendicular vector (rx, rz)
    const tx = dx / len;
    const tz = dz / len;
    // In XZ plane where +Y is up, right = forward x up = (-tz, tx)
    const rx = -tz;
    const rz = tx;
    const headingRad = Math.atan2(tx, -tz); // 0 = North (-Z), +PI/2 = East (+X)
    pts[i].tx = tx;
    pts[i].tz = tz;
    pts[i].rx = rx;
    pts[i].rz = rz;
    pts[i].headingRad = headingRad;
  }

  // Compute signed curvature (rad/m) along the corridor to detect genuine sharp curves
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 3)];
    const p1 = pts[Math.min(pts.length - 1, i + 3)];
    let dH = p1.headingRad - p0.headingRad;
    while (dH > Math.PI) dH -= Math.PI * 2;
    while (dH < -Math.PI) dH += Math.PI * 2;
    const ds = Math.max(1, p1.s - p0.s);
    pts[i].curvature = dH / ds;
  }

  // Interpolation helper at any metric distance s along the highway
  function sampleAt(sMeters) {
    const clamped = Math.max(0, Math.min(actualTotalM, sMeters));
    // Binary search for fast O(log N) lookup
    let lo = 0;
    let hi = pts.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].s <= clamped) lo = mid;
      else hi = mid;
    }
    const a = pts[lo];
    const b = pts[hi];
    const span = Math.max(1e-5, b.s - a.s);
    const t = Math.max(0, Math.min(1, (clamped - a.s) / span));

    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    const lon = a.lon + (b.lon - a.lon) * t;
    const lat = a.lat + (b.lat - a.lat) * t;

    let tx = a.tx + (b.tx - a.tx) * t;
    let tz = a.tz + (b.tz - a.tz) * t;
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;

    const rx = -tz;
    const rz = tx;
    const curvature = a.curvature + (b.curvature - a.curvature) * t;
    const headingDeg = ((Math.atan2(tx, -tz) * 180) / Math.PI + 360) % 360;

    return { s: clamped, x, z, lon, lat, tx, tz, rx, rz, curvature, headingDeg };
  }

  // 2. Map every backend SpeedTwin corridor segment onto exact metric spans
  const scaleRatio = actualTotalM / Math.max(1, bundle.corridor.lengthKm * 1000);
  const driveSegments = bundle.segments.map((seg, idx) => {
    const startM = seg.startKm * 1000 * scaleRatio;
    const endM =
      idx === bundle.segments.length - 1 ? actualTotalM : seg.endKm * 1000 * scaleRatio;
    const midM = (startM + endM) * 0.5;

    // Inspect peak authentic curvature inside this segment
    let maxAbsCurv = 0;
    for (let s = startM; s <= endM; s += 12) {
      const c = Math.abs(sampleAt(s).curvature);
      if (c > maxAbsCurv) maxAbsCurv = c;
    }

    const classification = classifySegmentForLiveDrive(seg, maxAbsCurv);

    return {
      ...seg,
      startM,
      endM,
      midM,
      lengthM: Math.max(10, endM - startM),
      maxAbsCurv,
      ...classification,
    };
  });

  // 3. Build geographically positioned 3D landmarks along exact corridor chainage
  // Uses bundle's corridor POIs plus physical road infrastructure features (speed breakers,
  // railway crossing, and real detected sharp curves) so every required 3D landmark type
  // appears naturally along the highway drive.
  const landmarks3D = [];

  // Map existing bundle POIs to 3D corridor positions
  for (const lm of bundle.landmarks || []) {
    const seg = driveSegments.find((s) => s.segmentNumber === lm.segmentNumber);
    if (!seg) continue;
    const side = lm.offsetMeters >= 0 ? 1 : -1;
    let kind = lm.type;
    if (kind === 'bus_stop') {
      landmarks3D.push({
        id: lm.id,
        kind: 'bus_stop',
        s: seg.midM,
        side,
        lateralOffsetM: side * 8.4,
        label: lm.label || 'Village Bus Stop',
        sublabel: seg.roadContext,
        segmentNumber: seg.segmentNumber,
        riskTier: seg.tierId,
      });
      continue;
    }
    if (kind === 'pedestrian') {
      // Enhance pedestrian crossings near schools/markets with physical speed breakers
      landmarks3D.push({
        id: `${lm.id}-hump`,
        kind: 'speed_breaker',
        s: seg.midM - 18,
        side: 0,
        lateralOffsetM: 0,
        label: 'Speed Breaker',
        sublabel: lm.label,
        segmentNumber: seg.segmentNumber,
        riskTier: seg.tierId,
      });
      continue;
    }
    landmarks3D.push({
      id: lm.id,
      kind, // 'school' | 'hospital' | 'junction'
      s: seg.midM,
      side,
      lateralOffsetM: kind === 'junction' ? 0 : side * 14.5,
      label: lm.label,
      sublabel: seg.roadContext,
      segmentNumber: seg.segmentNumber,
      riskTier: seg.tierId,
    });
  }

  // Add geographically anchored physical infrastructure along the corridor:
  // - Speed breakers before school zones & village junctions
  // - Railway level crossing on a dedicated corridor crossing segment
  const isNh332 = bundle.corridor.id === 'nh-332';

  const extraInfra = isNh332
    ? [
        {
          id: 'nh332-sb-1',
          kind: 'speed_breaker',
          segNum: 15,
          label: 'Speed Breaker',
          sublabel: 'School zone calming hump',
        },
        {
          id: 'nh332-rail-1',
          kind: 'railway_crossing',
          segNum: 33,
          label: 'Railway Crossing',
          sublabel: 'Villupuram–Puducherry line',
        },
        {
          id: 'nh332-sb-2',
          kind: 'speed_breaker',
          segNum: 41,
          label: 'Speed Breaker',
          sublabel: 'Village junction approach',
        },
      ]
    : [
        {
          id: 'sh58-sb-1',
          kind: 'speed_breaker',
          segNum: 22,
          label: 'Speed Breaker',
          sublabel: 'School frontage calming hump',
        },
        {
          id: 'sh58-rail-1',
          kind: 'railway_crossing',
          segNum: 38,
          label: 'Railway Crossing',
          sublabel: 'Chengalpattu branch line',
        },
        {
          id: 'sh58-sb-2',
          kind: 'speed_breaker',
          segNum: 56,
          label: 'Speed Breaker',
          sublabel: 'Junction approach hump',
        },
      ];

  for (const item of extraInfra) {
    const seg = driveSegments.find((s) => s.segmentNumber === item.segNum);
    if (!seg) continue;
    landmarks3D.push({
      id: item.id,
      kind: item.kind,
      s: seg.midM,
      side: 0,
      lateralOffsetM: 0,
      label: item.label,
      sublabel: item.sublabel,
      segmentNumber: seg.segmentNumber,
      riskTier: item.kind === 'railway_crossing' ? 'red' : seg.tierId,
    });
    // Elevate railway crossing segment to red / 30 km/h safety zone automatically
    if (item.kind === 'railway_crossing') {
      seg.tierId = 'red';
      seg.tier = RISK_TIERS.red;
      seg.recommendedSpeedKmh = 30;
      seg.roadContext = 'Railway level crossing';
    }
  }

  // Automatically detect genuine sharp curves from authentic OSM road geometry
  let lastCurveS = -400;
  for (let i = 10; i < pts.length - 10; i += 6) {
    const absCurv = Math.abs(pts[i].curvature);
    if (absCurv > 0.0046 && pts[i].s - lastCurveS > 420) {
      lastCurveS = pts[i].s;
      const seg = getSegmentAtDistance(driveSegments, pts[i].s);
      landmarks3D.push({
        id: `${bundle.corridor.id}-curve-${Math.round(pts[i].s)}`,
        kind: 'sharp_curve',
        s: pts[i].s,
        side: pts[i].curvature > 0 ? -1 : 1, // Chevrons on outside of curve
        lateralOffsetM: (pts[i].curvature > 0 ? -1 : 1) * 6.8,
        curvatureSign: Math.sign(pts[i].curvature),
        label: pts[i].curvature > 0 ? 'Sharp Right Curve' : 'Sharp Left Curve',
        sublabel: 'Reduce speed for curve geometry',
        segmentNumber: seg?.segmentNumber || 1,
        riskTier: seg?.tierId || 'yellow',
      });
    }
  }

  landmarks3D.sort((a, b) => a.s - b.s);

  // Pick a compelling demo starting position (~220m before the first multi-tier sequence:
  // open highway 60 km/h -> caution 50 -> speed breaker -> school 30/40 -> curve -> railway -> junction)
  const demoStartSegNum = isNh332 ? 12 : 19;
  const demoStartSeg = driveSegments.find((s) => s.segmentNumber === demoStartSegNum);
  const demoStartM = demoStartSeg ? demoStartSeg.startM : 0;

  return {
    corridorId: bundle.corridor.id,
    corridorCode: bundle.corridor.code,
    corridorName: bundle.corridor.name,
    corridorLine,
    totalLengthM: actualTotalM,
    points: pts,
    segments: driveSegments,
    landmarks: landmarks3D,
    demoStartM,
    sampleAt,
    project,
  };
}

export function getSegmentAtDistance(segments, sMeters) {
  if (!segments?.length) return null;
  for (let i = 0; i < segments.length; i++) {
    if (sMeters >= segments[i].startM && sMeters <= segments[i].endM) {
      return segments[i];
    }
  }
  return sMeters < segments[0].startM ? segments[0] : segments[segments.length - 1];
}

/**
 * Look ahead along the highway to detect upcoming lower-speed or high-risk zones
 * and upcoming 3D landmarks for subtle advance driver warnings.
 */
export function computeAdvanceIntelligence(route, currentS, currentSpeedKmh) {
  if (!route) return null;
  const currentSegment = getSegmentAtDistance(route.segments, currentS);
  if (!currentSegment) return null;

  const currIdx = route.segments.findIndex((s) => s.id === currentSegment.id);
  const upcomingSegments = route.segments.slice(currIdx + 1, currIdx + 7);

  // Find nearest upcoming segment within 320m that requires a lower speed or higher risk caution
  let speedWarning = null;
  for (const seg of upcomingSegments) {
    const distAheadM = Math.max(0, Math.round(seg.startM - currentS));
    if (distAheadM > 320) break;
    if (
      seg.recommendedSpeedKmh < currentSegment.recommendedSpeedKmh ||
      seg.tierId === 'red' ||
      seg.tierId === 'orange'
    ) {
      if (
        !speedWarning ||
        seg.recommendedSpeedKmh < speedWarning.targetSpeedKmh
      ) {
        speedWarning = {
          segmentNumber: seg.segmentNumber,
          roadContext: seg.roadContext,
          targetSpeedKmh: seg.recommendedSpeedKmh,
          tierId: seg.tierId,
          tier: seg.tier,
          distanceMeters: distAheadM,
        };
      }
      if (seg.recommendedSpeedKmh < currentSegment.recommendedSpeedKmh) break;
    }
  }

  // Nearest upcoming 3D landmark within 260m
  const upcomingLandmark =
    route.landmarks.find((lm) => lm.s > currentS + 5 && lm.s - currentS <= 260) || null;

  const speedDelta = currentSpeedKmh - currentSegment.recommendedSpeedKmh;
  const complianceStatus =
    speedDelta > 7 ? 'overspeed' : speedDelta > 2 ? 'borderline' : 'compliant';

  return {
    currentSegment,
    upcomingSegments,
    speedWarning,
    upcomingLandmark: upcomingLandmark
      ? {
          ...upcomingLandmark,
          distanceMeters: Math.max(0, Math.round(upcomingLandmark.s - currentS)),
        }
      : null,
    complianceStatus,
    speedDelta: Math.round(speedDelta),
  };
}

/**
 * Snap a live WGS84 GPS coordinate [lon, lat] onto the active highway corridor
 * using Turf.js to compute exact road chainage and lateral off-route distance.
 */
export function snapGpsToCorridor(route, lon, lat) {
  if (!route?.corridorLine) return null;
  const pt = turf.point([lon, lat]);
  const snapped = turf.nearestPointOnLine(route.corridorLine, pt, { units: 'kilometers' });
  const distAlongKm = snapped.properties?.location ?? 0;
  const offRouteMeters = Math.round((snapped.properties?.dist ?? 0) * 1000);
  const sMeters = Math.max(0, Math.min(route.totalLengthM, distAlongKm * 1000));

  return {
    sMeters,
    offRouteMeters,
    isOnCorridor: offRouteMeters <= 350,
    snappedCoord: snapped.geometry.coordinates,
  };
}

/**
 * Real Browser Geolocation API tracker for Live GPS Mode.
 * Clearly reports permission denials, unavailability, accuracy, and off-corridor status
 * without fabricating GPS readings.
 */
export function startLiveGpsWatcher({ onFix, onError }) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError?.({
      code: 'UNSUPPORTED',
      message: 'Browser Geolocation API is unavailable on this device.',
    });
    return () => {};
  }

  let prevFix = null;

  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      const { latitude, longitude, speed, heading, accuracy } = position.coords;
      const timestamp = position.timestamp || Date.now();

      let speedKmh = typeof speed === 'number' && !Number.isNaN(speed) && speed >= 0 ? speed * 3.6 : null;
      let computedHeading = typeof heading === 'number' && !Number.isNaN(heading) ? heading : null;

      // Fallback speed/heading calculation from consecutive genuine GPS fixes when hardware omits speed
      if (prevFix && timestamp > prevFix.timestamp) {
        const dtSec = (timestamp - prevFix.timestamp) / 1000;
        const distKm = turf.distance(
          turf.point([prevFix.lon, prevFix.lat]),
          turf.point([longitude, latitude]),
          { units: 'kilometers' }
        );
        if (speedKmh === null && dtSec >= 0.4) {
          const calcKmh = (distKm / dtSec) * 3600;
          speedKmh = calcKmh < 1.8 ? 0 : Math.min(160, calcKmh);
        }
        if (computedHeading === null && distKm > 0.004) {
          computedHeading =
            (turf.bearing(
              turf.point([prevFix.lon, prevFix.lat]),
              turf.point([longitude, latitude])
            ) +
              360) %
            360;
        }
      }

      prevFix = { lon: longitude, lat: latitude, timestamp };

      onFix?.({
        lon: longitude,
        lat: latitude,
        speedKmh: speedKmh !== null ? Math.round(speedKmh) : 0,
        headingDeg: computedHeading,
        accuracyMeters: Math.round(accuracy || 0),
        timestamp,
      });
    },
    (err) => {
      const map = {
        1: 'Location permission denied. Allow GPS access or switch to Demo Drive.',
        2: 'GPS position unavailable. Move outdoors or use Demo Drive.',
        3: 'GPS signal timed out. Waiting for satellite lock...',
      };
      onError?.({
        code: err.code,
        message: map[err.code] || err.message || 'Unable to acquire live GPS signal.',
      });
    },
    {
      enableHighAccuracy: true,
      maximumAge: 1000,
      timeout: 12000,
    }
  );

  return () => {
    try {
      navigator.geolocation.clearWatch(watchId);
    } catch {}
  };
}
