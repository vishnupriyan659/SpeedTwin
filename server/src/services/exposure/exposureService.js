import * as turf from '@turf/turf';
import { clamp, roundTo } from '../../utils/stats.js';

/**
 * Traffic and Relative Exposure Estimation Engine (Section 18)
 * Computes a configurable 0-100 Relative Exposure Index from spatial proxies & optional toll anchors.
 * Clearly marks proxy-based exposure as estimated and avoids inflating Personal Risk.
 */
export function calculateSegmentExposure(segment, countryPack = {}, trafficAnchors = []) {
  const cf = segment.contextualFeatures || {};
  const weights = countryPack?.exposureWeights || {
    buildingDensity: 0.24,
    populationProxy: 0.16,
    schoolProximity: 0.20,
    hospitalProximity: 0.10,
    marketBusActivity: 0.12,
    junctionDensity: 0.10,
    trafficVolumeAnchor: 0.08
  };

  // Match nearest corridor traffic anchor within 25 km if available
  let anchorAadt = null;
  if (trafficAnchors && trafficAnchors.length > 0) {
    let minD = Infinity;
    const pt = turf.point(segment.centroid.coordinates);
    for (const a of trafficAnchors) {
      const d = turf.distance(pt, turf.point(a.coordinates), { units: 'kilometers' });
      if (d <= 25 && d < minD) {
        minD = d;
        anchorAadt = a.aadtVehiclesPerDay;
      }
    }
  }

  const roadClassBaseline = {
    trunk: 0.82,
    primary: 0.68,
    secondary: 0.50,
    tertiary: 0.35,
    unclassified: 0.22,
    residential: 0.25
  }[segment.roadClassification] ?? 0.5;

  const components = {
    buildingDensityNorm: roundTo(clamp((cf.buildingDensityPerHa || 0) / 16, 0, 1), 2),
    populationProxyNorm:
      cf.populationProxyPerSqKm != null
        ? roundTo(clamp(Math.log10(1 + cf.populationProxyPerSqKm) / 4.0, 0, 1), 2)
        : roundTo(clamp((cf.buildingCount120m || 0) / 22, 0, 0.85), 2),
    schoolProximityNorm:
      cf.nearestSchoolDistM != null
        ? roundTo(clamp(1 - cf.nearestSchoolDistM / 250, 0, 1), 2)
        : 0,
    hospitalProximityNorm:
      cf.nearestHospitalDistM != null
        ? roundTo(clamp(1 - cf.nearestHospitalDistM / 220, 0, 1), 2)
        : 0,
    marketBusActivityNorm: roundTo(
      clamp((cf.marketPoiCount120m || 0) * 0.28 + (cf.busStopCount100m || 0) * 0.4, 0, 1),
      2
    ),
    junctionDensityNorm: roundTo(clamp((cf.junctionCount75m || 0) * 0.45, 0, 1), 2),
    trafficVolumeNorm:
      anchorAadt != null
        ? roundTo(clamp(anchorAadt / 35000, 0.1, 1), 2)
        : roadClassBaseline
  };

  const weighted =
    weights.buildingDensity * components.buildingDensityNorm +
    weights.populationProxy * components.populationProxyNorm +
    weights.schoolProximity * components.schoolProximityNorm +
    weights.hospitalProximity * components.hospitalProximityNorm +
    weights.marketBusActivity * components.marketBusActivityNorm +
    weights.junctionDensity * components.junctionDensityNorm +
    weights.trafficVolumeAnchor * components.trafficVolumeNorm;

  const relativeExposureIndex = roundTo(clamp(weighted * 100, 5, 100), 1);

  return {
    relativeExposureIndex,
    isProxyEstimated: anchorAadt == null || cf.populationProxyPerSqKm == null,
    trafficVolumeAnchorAadt: anchorAadt,
    components,
    explanation:
      anchorAadt != null
        ? `Estimated relative exposure (${relativeExposureIndex}/100) combining roadside frontage/POI proxies with corridor traffic anchor (${anchorAadt.toLocaleString()} AADT).`
        : `Proxy-estimated relative exposure (${relativeExposureIndex}/100) derived from roadside building density, school/hospital proximity, bus stops, and road class hierarchy (no direct segment traffic count).`
  };
}
