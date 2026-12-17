import * as turf from '@turf/turf';
import { roundTo } from '../../utils/stats.js';

/**
 * Context-Aware Upcoming Mapped Hazard Alert Engine (Section 11)
 *
 * Identifies hazards ahead along the matched road & travel heading
 * without spamming alerts for unrelated parallel roads.
 */
export function evaluateUpcomingRoadHazards({
  position, // [lng, lat]
  headingDeg = null,
  matchedRoad = null,
  osmFeatures = {},
  segments = [],
  incidents = [],
  lookAheadMetres = 450,
  recentAlertKeys = new Set()
}) {
  if (!position || !Array.isArray(position) || position.length < 2) {
    return { alerts: [], allNearbyHazards: [] };
  }

  const pt = turf.point(position);
  const maxAheadKm = Math.max(0.15, Number(lookAheadMetres || 450) / 1000);
  const roadLine = matchedRoad?.geometry?.coordinates?.length >= 2
    ? turf.lineString(matchedRoad.geometry.coordinates)
    : null;

  const candidates = [];

  const checkPoiList = (items = [], alertType, severity, baseLabel, maxLateralM = 110) => {
    for (const item of items) {
      const c = item.coordinates || item.geometry?.coordinates;
      if (!c) continue;
      const dKm = turf.distance(pt, turf.point(c), { units: 'kilometers' });
      if (dKm > maxAheadKm + 0.1) continue;

      // Lateral road filter: avoid alerting for features far off the matched road
      if (roadLine) {
        const latDistM = turf.pointToLineDistance(turf.point(c), roadLine, { units: 'kilometers' }) * 1000;
        if (latDistM > maxLateralM) continue;
      }

      const bearingToPoi = turf.bearing(pt, turf.point(c));
      if (headingDeg != null && Number.isFinite(Number(headingDeg))) {
        const diff = angleDiffDeg(Number(headingDeg), bearingToPoi);
        // Must be in the forward 140-deg cone unless very close (<45m)
        if (diff > 72 && dKm * 1000 > 45) continue;
      }

      const distM = Math.round(dKm * 1000);
      if (distM <= lookAheadMetres) {
        candidates.push({
          alertKey: `${alertType}:${item.osmId || item.blackspotId || `${c[0].toFixed(4)},${c[1].toFixed(4)}`}`,
          alertType,
          severity,
          title: item.name ? `${baseLabel}: ${item.name}` : baseLabel,
          distanceAheadM: distM,
          coordinates: c
        });
      }
    }
  };

  checkPoiList(osmFeatures.schools, 'SCHOOL_ZONE', 'HIGH', 'Mapped School Zone Ahead', 150);
  checkPoiList(osmFeatures.hospitals, 'HOSPITAL_ZONE', 'HIGH', 'Mapped Hospital Frontage Ahead', 140);
  checkPoiList(osmFeatures.trafficSignals, 'TRAFFIC_SIGNAL', 'INFO', 'Mapped Traffic Signal Ahead (Live phase unavailable)', 65);
  checkPoiList(osmFeatures.speedBreakers, 'SPEED_BREAKER', 'MEDIUM', 'Mapped Speed Breaker Ahead', 55);
  checkPoiList(osmFeatures.roundabouts, 'ROUNDABOUT', 'MEDIUM', 'Mapped Roundabout Ahead', 90);
  checkPoiList(osmFeatures.marketsAndShops, 'PEDESTRIAN_MARKET', 'MEDIUM', 'Market / Commercial Frontage', 85);
  checkPoiList(osmFeatures.busStops, 'BUS_STOP', 'INFO', 'Mapped Bus Stop Ahead', 65);
  checkPoiList(osmFeatures.blackspots, 'VERIFIED_BLACKSPOT', 'HIGH', 'Verified Historical Blackspot Ahead', 95);

  for (const inc of incidents || []) {
    const c = inc.location?.coordinates || inc.coordinates;
    if (!c) continue;
    const dM = turf.distance(pt, turf.point(c), { units: 'kilometers' }) * 1000;
    if (dM > lookAheadMetres) continue;
    if (headingDeg != null && Number.isFinite(Number(headingDeg))) {
      const b = turf.bearing(pt, turf.point(c));
      if (angleDiffDeg(Number(headingDeg), b) > 75 && dM > 50) continue;
    }
    const sev = inc.severity === 'CRITICAL' || inc.severity === 'MAJOR' ? 'HIGH' : 'MEDIUM';
    candidates.push({
      alertKey: `INCIDENT:${inc.incidentKey || inc._id || c.join(',')}`,
      alertType: 'REPORTED_INCIDENT',
      severity: sev,
      title: `${inc.incidentType || 'Incident'} (${inc.verificationStatus || inc.sourceType || 'Reported'}): ${inc.title}`,
      distanceAheadM: Math.round(dM),
      coordinates: c
    });
  }

  // Check mapped junctions on matched road
  for (const j of osmFeatures.junctions || []) {
    if (!j.isMajor || !j.coordinates) continue;
    const dM = turf.distance(pt, turf.point(j.coordinates), { units: 'kilometers' }) * 1000;
    if (dM > lookAheadMetres) continue;
    if (roadLine) {
      const latM = turf.pointToLineDistance(turf.point(j.coordinates), roadLine, { units: 'kilometers' }) * 1000;
      if (latM > 35) continue;
    }
    if (headingDeg != null && Number.isFinite(Number(headingDeg))) {
      const b = turf.bearing(pt, turf.point(j.coordinates));
      if (angleDiffDeg(Number(headingDeg), b) > 70 && dM > 40) continue;
    }
    candidates.push({
      alertKey: `MAJOR_JUNCTION:${j.osmNodeId || j.coordinates.join(',')}`,
      alertType: 'MAJOR_JUNCTION',
      severity: 'MEDIUM',
      title: `Major At-Grade Junction (${j.connectingClass || 'connecting road'})`,
      distanceAheadM: Math.round(dM),
      coordinates: j.coordinates
    });
  }

  // Check downstream analyzed segments for sharp curves, village settlements, or recorded speed-limit drops
  const curLimit = matchedRoad?.postedSpeedLimit?.maxspeedKmh ?? null;
  for (const seg of segments) {
    const c = seg.centroid?.coordinates;
    if (!c) continue;
    const dM = turf.distance(pt, turf.point(c), { units: 'kilometers' }) * 1000;
    if (dM < 20 || dM > lookAheadMetres) continue;

    if (headingDeg != null && Number.isFinite(Number(headingDeg))) {
      const b = turf.bearing(pt, turf.point(c));
      if (angleDiffDeg(Number(headingDeg), b) > 70) continue;
    }

    const ctxs = seg.contexts || [];
    if (ctxs.includes('sharp_curve')) {
      candidates.push({
        alertKey: `SHARP_CURVE:${seg.segmentCode}`,
        alertType: 'SHARP_CURVE',
        severity: 'HIGH',
        title: `Sharp Horizontal Curve (${seg.contextualFeatures?.curvatureDegPer100m || ''}°/100m)`,
        distanceAheadM: Math.round(dM),
        coordinates: c
      });
    }
    if (ctxs.includes('village_core') || ctxs.includes('village_entrance')) {
      candidates.push({
        alertKey: `VILLAGE:${seg.segmentCode}`,
        alertType: 'VILLAGE_SETTLEMENT',
        severity: 'MEDIUM',
        title: 'Rural Settlement / Village Frontage Ahead',
        distanceAheadM: Math.round(dM),
        coordinates: c
      });
    }
    const segLimit = seg.infrastructure?.postedSpeedKmh;
    if (curLimit != null && segLimit != null && segLimit <= curLimit - 10) {
      candidates.push({
        alertKey: `SPEED_DROP:${seg.segmentCode}`,
        alertType: 'SPEED_LIMIT_DROP',
        severity: 'MEDIUM',
        title: `Recorded Speed Limit Drops to ${segLimit} km/h`,
        distanceAheadM: Math.round(dM),
        coordinates: c
      });
    }
  }

  // Deduplicate by alertKey and sort nearest-first
  const uniqueMap = new Map();
  for (const c of candidates) {
    const existing = uniqueMap.get(c.alertKey);
    if (!existing || c.distanceAheadM < existing.distanceAheadM) {
      uniqueMap.set(c.alertKey, c);
    }
  }

  const allNearbyHazards = Array.from(uniqueMap.values()).sort(
    (a, b) => a.distanceAheadM - b.distanceAheadM
  );
  const alerts = allNearbyHazards
    .filter((a) => !recentAlertKeys.has(a.alertKey))
    .map((a) => ({
      ...a,
      distanceAheadM: roundTo(a.distanceAheadM, 0),
      disclaimer: 'Mapped OSM hazard proxy only — does not detect live pedestrians, traffic, or unmapped obstacles.'
    }));

  return {
    alerts: alerts.slice(0, 6),
    allNearbyHazards: allNearbyHazards.slice(0, 10)
  };
}

function angleDiffDeg(a, b) {
  let d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}
