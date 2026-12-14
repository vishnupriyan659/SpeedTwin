import * as turf from '@turf/turf';
import { clamp, roundTo } from '../../utils/stats.js';
import { lookupWorldPopDensity } from '../dataAdapters/supplementaryAdapters.js';

/**
 * Geospatial Feature, Building Frontage & Infrastructure Attribute Extractor (Sections 12, 13, 14)
 * Distinguishes centreline distance from estimated carriageway-edge building setback.
 */
export function extractCorridorSegmentFeatures(
  rawSegments = [],
  osmFeatures = {},
  {
    countryPack,
    frontageBufferM = 60,
    outerBufferM = 120,
    worldPopCells = []
  } = {}
) {
  const buildings = osmFeatures.buildings || [];
  const schools = osmFeatures.schools || [];
  const hospitals = osmFeatures.hospitals || [];
  const busStops = osmFeatures.busStops || [];
  const marketsAndShops = osmFeatures.marketsAndShops || [];
  const crossings = osmFeatures.crossings || [];
  const junctions = osmFeatures.junctions || [];
  const roadsideHazards = osmFeatures.roadsideHazards || [];

  const enriched = rawSegments.map((seg) => {
    const segLine = turf.lineString(seg.geometry.coordinates);
    const midPt = turf.point(seg.centroid.coordinates);
    const tags = seg.matchedOsmTags || {};
    const roadClass = normalizeHighwayClass(tags.highway);
    const classMeta = countryPack?.roadClassifications?.[roadClass] || countryPack?.roadClassifications?.primary;

    // Estimate half carriageway width to distinguish centreline distance from road-edge setback
    const estLanes = tags.lanes || (tags.divided ? 4 : 2);
    const halfCarriagewayWidthM = (estLanes * 3.5 + (tags.divided ? 2.5 : 1.0)) / 2;

    // 1. Building Frontage Intelligence (Section 13)
    let buildingCount60m = 0;
    let buildingCount120m = 0;
    let minCentrelineBuildingDistM = null;
    const longitudinalBins = [0, 0, 0, 0, 0];
    const segLenKm = Math.max(0.02, seg.lengthMetres / 1000);

    for (const b of buildings) {
      const bCoord = b.geometry?.coordinates || b.coordinates;
      if (!bCoord) continue;
      // Fast degree bounding filter (~0.002 deg ≈ 220m)
      if (
        Math.abs(bCoord[0] - seg.centroid.coordinates[0]) > 0.0025 ||
        Math.abs(bCoord[1] - seg.centroid.coordinates[1]) > 0.0025
      ) {
        continue;
      }

      const snapped = turf.nearestPointOnLine(segLine, turf.point(bCoord), { units: 'kilometers' });
      const distM = (snapped.properties.dist ?? 99) * 1000;
      if (distM <= outerBufferM) {
        buildingCount120m += 1;
        if (distM <= frontageBufferM) {
          buildingCount60m += 1;
          const relPos = clamp((snapped.properties.location || 0) / segLenKm, 0, 0.999);
          longitudinalBins[Math.floor(relPos * 5)] += 1;
        }
        if (minCentrelineBuildingDistM === null || distM < minCentrelineBuildingDistM) {
          minCentrelineBuildingDistM = roundTo(distM, 1);
        }
      }
    }

    const estimatedSetbackFromEdgeM =
      minCentrelineBuildingDistM !== null
        ? roundTo(Math.max(0, minCentrelineBuildingDistM - halfCarriagewayWidthM), 1)
        : null;

    // Buffer area in hectares: approx (length * 2 * frontageBufferM) / 10,000
    const areaHa = Math.max(0.4, (seg.lengthMetres * 2 * frontageBufferM) / 10000);
    const buildingDensityPerHa = roundTo(buildingCount60m / areaHa, 2);
    const frontageContinuityRatio = roundTo(
      longitudinalBins.filter((c) => c > 0).length / longitudinalBins.length,
      2
    );

    // 2. Institutions & Activity Generators
    const nearestSchool = findNearestPoi(midPt, schools, 600);
    const nearestHospital = findNearestPoi(midPt, hospitals, 600);
    const busStopCount100m = countPoisNearLine(segLine, busStops, 100);
    const marketPoiCount120m = countPoisNearLine(segLine, marketsAndShops, 120);
    const crossingNear = findNearestPoiOnLine(segLine, crossings, 55);

    // 3. Junctions
    let junctionCount75m = 0;
    let majorJunctionNearby = false;
    for (const j of junctions) {
      const snapped = turf.nearestPointOnLine(segLine, turf.point(j.coordinates), { units: 'kilometers' });
      if ((snapped.properties.dist ?? 99) * 1000 <= 75) {
        junctionCount75m += 1;
        if (j.isMajor) majorJunctionNearby = true;
      }
    }

    // 4. Horizontal Curvature & Approximate Curve Radius
    const { curvatureDegPer100m, estimatedCurveRadiusM } = computeSegmentCurvature(
      seg.geometry.coordinates,
      seg.lengthMetres
    );

    // 5. Roadside Hazards
    const hazardCount = countPoisNearLine(segLine, roadsideHazards, 40);

    // 6. Population Proxy (WorldPop if available)
    const populationProxyPerSqKm = lookupWorldPopDensity(seg.centroid.coordinates, worldPopCells);

    // 7. Infrastructure Attribute Engine (Section 14) — strict non-assumption of missing tags
    let medianAvailable = 'UNKNOWN';
    if (tags.divided === true) {
      medianAvailable = 'YES';
    } else if (tags.oneway === 'no' && tags.lanes && tags.lanes <= 2) {
      medianAvailable = 'NO';
    } else if (['tertiary', 'unclassified', 'residential'].includes(roadClass) && !tags.divided) {
      medianAvailable = 'NO';
    }

    let footpathAvailable = 'UNKNOWN';
    if (tags.sidewalk && ['both', 'left', 'right', 'yes', 'separate'].includes(String(tags.sidewalk))) {
      footpathAvailable = 'YES';
    } else if (tags.sidewalk === 'no' || tags.sidewalk === 'none') {
      footpathAvailable = 'NO';
    }

    let pedestrianSeparation = 'UNKNOWN';
    if (footpathAvailable === 'YES' && tags.divided) {
      pedestrianSeparation = 'CONFIRMED_PRESENT';
    } else if (footpathAvailable === 'NO') {
      pedestrianSeparation = 'CONFIRMED_ABSENT';
    }

    let crossingFacility = 'UNKNOWN';
    if (crossingNear) {
      crossingFacility = crossingNear.poi.kind === 'CONTROLLED' ? 'CONTROLLED' : 'MARKED';
    }

    let pavedShoulder = 'UNKNOWN';
    if (tags.shoulder && ['yes', 'both', 'left', 'right', 'paved'].includes(String(tags.shoulder))) {
      pavedShoulder = 'YES';
    } else if (tags.shoulder === 'no' || tags.shoulder === 'none') {
      pavedShoulder = 'NO';
    }

    const roadsideHazardsLevel =
      hazardCount >= 2 || (curvatureDegPer100m >= 22 && buildingCount60m === 0)
        ? 'HIGH'
        : hazardCount === 1
          ? 'MODERATE'
          : 'UNKNOWN';

    // Detect conflicting OSM infrastructure tags (e.g., divided=true with lanes=1 and oneway=no)
    const hasTagConflict =
      (tags.divided && tags.oneway === 'no' && tags.lanes === 1) ||
      (tags.maxspeed && tags.maxspeed > 90 && roadClass === 'residential');

    return {
      ...seg,
      roadClassification: roadClass,
      indiaClass: classMeta?.indiaClass || 'Highway',
      highwayName: tags.name || tags.ref || 'Rural Highway Corridor',
      osmWayIds: tags.osmId ? [tags.osmId] : [],
      hasTagConflict: Boolean(hasTagConflict),
      contextualFeatures: {
        buildingCount60m,
        buildingCount120m,
        buildingDensityPerHa,
        frontageContinuityRatio,
        minCentrelineBuildingDistM,
        estimatedSetbackFromEdgeM,
        nearestSchoolDistM: nearestSchool ? nearestSchool.distM : null,
        nearestSchoolName: nearestSchool ? nearestSchool.poi.name : null,
        nearestHospitalDistM: nearestHospital ? nearestHospital.distM : null,
        nearestHospitalName: nearestHospital ? nearestHospital.poi.name : null,
        busStopCount100m,
        marketPoiCount120m,
        junctionCount75m,
        majorJunctionNearby,
        curvatureDegPer100m,
        estimatedCurveRadiusM,
        settlementTransition: 'NONE', // populated in second pass across longitudinal sequence
        populationProxyPerSqKm
      },
      infrastructure: {
        laneCount: tags.lanes || null,
        medianAvailable,
        pedestrianSeparation,
        footpathAvailable,
        crossingFacility,
        pavedShoulder,
        roadsideHazards: roadsideHazardsLevel,
        postedSpeedKmh: tags.maxspeed || null,
        speedSignObserved: tags.maxspeed != null
      }
    };
  });

  // Second pass: detect Village Entry / Core / Exit longitudinal transitions
  for (let i = 0; i < enriched.length; i++) {
    const curBuilt = isBuiltUpSegment(enriched[i].contextualFeatures);
    const prevBuilt = i > 0 ? isBuiltUpSegment(enriched[i - 1].contextualFeatures) : false;
    const nextBuilt =
      i < enriched.length - 1 ? isBuiltUpSegment(enriched[i + 1].contextualFeatures) : false;

    if (curBuilt && prevBuilt && nextBuilt) {
      enriched[i].contextualFeatures.settlementTransition = 'CORE';
    } else if (curBuilt && !prevBuilt) {
      enriched[i].contextualFeatures.settlementTransition = 'ENTRY';
    } else if (curBuilt && !nextBuilt) {
      enriched[i].contextualFeatures.settlementTransition = 'EXIT';
    } else if (
      !curBuilt &&
      (prevBuilt || nextBuilt) &&
      enriched[i].contextualFeatures.buildingCount120m >= 2
    ) {
      enriched[i].contextualFeatures.settlementTransition = !prevBuilt ? 'ENTRY' : 'EXIT';
    }
  }

  return enriched;
}

function isBuiltUpSegment(cf) {
  return (
    cf.buildingCount60m >= 4 ||
    cf.frontageContinuityRatio >= 0.6 ||
    cf.marketPoiCount120m >= 2 ||
    (cf.buildingCount120m >= 7 && cf.frontageContinuityRatio >= 0.4)
  );
}

function normalizeHighwayClass(hw = 'primary') {
  const s = String(hw).replace('_link', '');
  if (['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential'].includes(s)) {
    return s;
  }
  if (s === 'motorway') return 'trunk';
  return 'primary';
}

function findNearestPoi(ptFeature, pois = [], maxDistM = 600) {
  let best = null;
  let minD = Infinity;
  for (const p of pois) {
    if (!p.coordinates) continue;
    const dM = turf.distance(ptFeature, turf.point(p.coordinates), { units: 'kilometers' }) * 1000;
    if (dM <= maxDistM && dM < minD) {
      minD = dM;
      best = { poi: p, distM: roundTo(dM, 1) };
    }
  }
  return best;
}

function findNearestPoiOnLine(lineFeature, pois = [], maxDistM = 60) {
  let best = null;
  let minD = Infinity;
  for (const p of pois) {
    if (!p.coordinates) continue;
    const snapped = turf.nearestPointOnLine(lineFeature, turf.point(p.coordinates), { units: 'kilometers' });
    const dM = (snapped.properties.dist ?? 99) * 1000;
    if (dM <= maxDistM && dM < minD) {
      minD = dM;
      best = { poi: p, distM: roundTo(dM, 1) };
    }
  }
  return best;
}

function countPoisNearLine(lineFeature, pois = [], bufferM = 100) {
  let count = 0;
  for (const p of pois) {
    const c = p.coordinates || p.geometry?.coordinates;
    if (!c) continue;
    const snapped = turf.nearestPointOnLine(lineFeature, turf.point(c), { units: 'kilometers' });
    if ((snapped.properties.dist ?? 99) * 1000 <= bufferM) {
      count += 1;
    }
  }
  return count;
}

export function computeSegmentCurvature(coords = [], lengthMetres = 100) {
  if (!coords || coords.length < 3) {
    return { curvatureDegPer100m: 0, estimatedCurveRadiusM: null };
  }
  let totalDeflectionDeg = 0;
  for (let i = 1; i < coords.length - 1; i++) {
    const b1 = turf.bearing(turf.point(coords[i - 1]), turf.point(coords[i]));
    const b2 = turf.bearing(turf.point(coords[i]), turf.point(coords[i + 1]));
    let diff = Math.abs(b2 - b1) % 360;
    if (diff > 180) diff = 360 - diff;
    totalDeflectionDeg += diff;
  }
  const scale = Math.max(0.35, lengthMetres / 100);
  const curvatureDegPer100m = roundTo(totalDeflectionDeg / scale, 2);

  let estimatedCurveRadiusM = null;
  if (totalDeflectionDeg >= 4) {
    const rad = (totalDeflectionDeg * Math.PI) / 180;
    estimatedCurveRadiusM = roundTo(lengthMetres / rad, 1);
  }
  return { curvatureDegPer100m, estimatedCurveRadiusM };
}
