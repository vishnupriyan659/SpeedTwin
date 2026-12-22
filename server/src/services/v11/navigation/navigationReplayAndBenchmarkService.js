import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import * as turf from '@turf/turf';
import { env } from '../../../config/env.js';
import { roundTo } from '../../../utils/stats.js';
import { computeStatisticalSummary, computeClassificationMetrics } from '../statisticalEvaluationService.js';
import {
  matchGpsUpdateToRoute,
  nearestRoadBaselineMatcher,
  MATCH_STATUS
} from './predictiveMapMatchingService.js';
import {
  computeDynamicSegmentBoundaries,
  buildStableRouteSegmentId,
  buildRouteSafetyComparisonMetrics,
  compareRouteAlternatives
} from './dynamicSegmentationAndAlternativesService.js';
import {
  computePredictiveSpeedTransition,
  anticipateUpcomingRouteHazards,
  evaluatePrioritisedAlertsAndVoice,
  buildUnifiedDriverGuidance,
  HAZARD_PROVENANCE
} from './predictiveHazardAndGuidanceService.js';

/**
 * SpeedTwin V11 — Phase 3:
 *  - Deterministic Journey Replay & Demonstration Engine (10 Scenarios A–J on NH-332 & SH-58)
 *  - Navigation Scientific Benchmark & Phase 1 Validation Integration Engine
 *
 * STRICT SCIENTIFIC INTEGRITY RULES:
 *  - Every replay scenario is explicitly labelled `SIMULATED_JOURNEY` with `isEmpiricalEligible: false`.
 *  - Simulated GPS traces NEVER enter empirical field validation or real-world safety claims.
 *  - Benchmarks compare Phase 3 vs 3 baselines on IDENTICAL deterministic traces.
 */

let cachedCorridorLines = null;

function loadCorridorDemoLines() {
  if (cachedCorridorLines) return cachedCorridorLines;

  // Fallback genuine NH-332 (Koliyanur -> Valavanur) and SH-58 (Chengalpattu -> Thirukazhukundram) centrelines
  const fallbackNh332 = [
    [79.5078, 11.9372], [79.5145, 11.9348], [79.5220, 11.9324], [79.5295, 11.9301],
    [79.5372, 11.9277], [79.5450, 11.9254], [79.5528, 11.9231], [79.5605, 11.9208],
    [79.5682, 11.9185], [79.5742, 11.9166]
  ];
  const fallbackSh58 = [
    [79.9982, 12.6775], [80.0055, 12.6710], [80.0128, 12.6642], [80.0195, 12.6580],
    [80.0245, 12.6512], [80.0298, 12.6468], [80.0368, 12.6410], [80.0442, 12.6345],
    [80.0525, 12.6275], [80.0612, 12.6202]
  ];

  const extractBestHighwayCoords = (filename, preferredRef, fallback) => {
    try {
      const fpath = path.join(env.ROOT_DIR, 'datasets', 'cached', filename);
      if (!fs.existsSync(fpath)) return fallback;
      const raw = JSON.parse(fs.readFileSync(fpath, 'utf8'));
      const ways = raw?.features?.primaryHighways || [];
      const matching = ways
        .filter((w) => {
          const ref = String(w.properties?.ref || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
          const coords = w.geometry?.coordinates || [];
          return coords.length >= 6 && (!preferredRef || ref.includes(preferredRef) || w.properties?.highway === 'primary' || w.properties?.highway === 'trunk');
        })
        .sort((a, b) => (b.geometry?.coordinates?.length || 0) - (a.geometry?.coordinates?.length || 0));
      if (matching.length > 0) {
        const c = matching[0].geometry.coordinates;
        if (turf.length(turf.lineString(c), { units: 'kilometers' }) >= 1.5) return c;
      }
    } catch {
      // use fallback
    }
    return fallback;
  };

  cachedCorridorLines = {
    NH332: extractBestHighwayCoords('tn_nh36_koliyanur_valavanur.osm.json', 'NH332', fallbackNh332),
    SH58: extractBestHighwayCoords('tn_sh58_chengalpattu_thirukazhukundram.osm.json', 'SH58', fallbackSh58)
  };
  return cachedCorridorLines;
}

function offsetCoordinate(coord, distMetres, bearingDeg) {
  const dest = turf.destination(turf.point(coord), distMetres / 1000, bearingDeg, { units: 'kilometers' });
  return dest.geometry.coordinates;
}

function buildScenarioRouteBundle(corridorCode, scenarioId, customHazards = [], { includeMissingEvidence = false } = {}) {
  const lines = loadCorridorDemoLines();
  const baseCoords = lines[corridorCode] || lines.NH332;
  const routeLine = turf.lineString(baseCoords);
  const totalKm = Math.max(1.8, turf.length(routeLine, { units: 'kilometers' }));
  const totalM = Math.round(totalKm * 1000);
  const roadLabel = corridorCode === 'SH58' ? 'SH-58 Chengalpattu–Thirukazhukundram' : 'NH-332 Koliyanur–Valavanur';

  const hazards = customHazards.map((h, i) => {
    const posM = Math.min(totalM - 80, Math.max(120, Math.round(h.distanceAlongRouteM)));
    const pt = turf.along(routeLine, posM / 1000, { units: 'kilometers' }).geometry.coordinates;
    return {
      hazardId: `${scenarioId}-HZ-${i + 1}`,
      hazardType: h.hazardType,
      hazardCategory: h.hazardType,
      severity: h.severity || 'HIGH',
      name: h.name,
      titleEn: h.titleEn || h.name,
      titleTa: h.titleTa || h.name,
      coordinates: pt,
      distanceAlongRouteM: posM,
      entryDistanceM: Math.max(0, posM - (h.radiusM || 50)),
      exitDistanceM: Math.min(totalM, posM + (h.radiusM || 50)),
      lateralOffsetM: h.lateralOffsetM ?? 8,
      accessConnectivityStatus: (h.lateralOffsetM ?? 8) <= 35 ? 'DIRECT_FRONTAGE_CANDIDATE' : 'SEPARATE_ROAD_ACCESS_UNCERTAIN',
      verificationStatus: h.verificationStatus || HAZARD_PROVENANCE.SIMULATED_HAZARD,
      dataSource: h.dataSource || 'Deterministic Phase 3 Demo Scenario on Cached OSM Corridor Geometry'
    };
  });

  const intervals = computeDynamicSegmentBoundaries({
    totalDistanceM: totalM,
    projectedHazards: hazards,
    maxSegmentLengthM: 250
  });

  const safetySegments = intervals.map((iv, idx) => {
    const slice = turf.lineSliceAlong(routeLine, iv.cumulativeStartM / 1000, Math.min(totalKm, iv.cumulativeEndM / 1000), { units: 'kilometers' });
    const sliceCoords = slice.geometry.coordinates;
    const bearingDeg = roundTo((turf.bearing(turf.point(sliceCoords[0]), turf.point(sliceCoords[sliceCoords.length - 1])) + 360) % 360, 1);
    const segHaz = hazards.filter((h) => h.distanceAlongRouteM >= iv.cumulativeStartM && h.distanceAlongRouteM <= iv.cumulativeEndM);
    const primaryCtx = segHaz.length > 0 ? segHaz[0].hazardCategory.toLowerCase() : 'open_undivided_highway';
    const benchKmh = includeMissingEvidence ? null : segHaz.some((h) => ['SCHOOL_PROXIMITY', 'VILLAGE_ENTRANCE', 'SHARP_CURVE_CANDIDATE'].includes(h.hazardCategory)) ? 45 : 65;

    return {
      segmentIndex: idx,
      stableSegmentId: buildStableRouteSegmentId({
        routeId: scenarioId,
        startCoord: sliceCoords[0],
        endCoord: sliceCoords[sliceCoords.length - 1],
        cumulativeStartM: iv.cumulativeStartM,
        cumulativeEndM: iv.cumulativeEndM
      }),
      segmentCode: `${scenarioId}-S${String(idx + 1).padStart(2, '0')}`,
      roadName: roadLabel,
      roadRef: corridorCode,
      roadClassification: corridorCode === 'NH332' ? 'trunk' : 'primary',
      primaryContext: primaryCtx,
      cumulativeStartM: iv.cumulativeStartM,
      cumulativeEndM: iv.cumulativeEndM,
      distanceFromStartM: iv.cumulativeStartM,
      lengthMetres: iv.lengthMetres,
      bearingDeg,
      geometry: { type: 'LineString', coordinates: sliceCoords },
      evidenceCompleteness: includeMissingEvidence ? 0.25 : 0.62,
      modules: {
        speedIntelligence: {
          categories: {
            verifiedLegalPostedSpeedLimit: { valueKmh: null },
            mapRecordedSpeedLimit: { valueKmh: null },
            providerReportedTrafficSpeed: { valueKmh: null },
            estimatedOperatingSpeedDistribution: { valueKmh: includeMissingEvidence ? null : 58 },
            candidateSafetyBenchmark: {
              valueKmh: benchKmh,
              missingEvidence: includeMissingEvidence
                ? ['VERIFIED_POSTED_SPEED_LIMIT', 'ROAD_LIGHTING_VERIFICATION', 'PAVED_SHOULDER_WIDTH', 'LIVE_TRAFFIC_FLOW']
                : ['VERIFIED_POSTED_SPEED_LIMIT', 'ROAD_LIGHTING_VERIFICATION']
            }
          },
          driverGuidance: {
            driverFacingAdvisoryKmh: benchKmh,
            numericGuidanceSuppressed: includeMissingEvidence,
            guidanceStatus: includeMissingEvidence ? 'SUPPRESSED_INSUFFICIENT_EVIDENCE' : 'EXPERIMENTAL_ADVISORY_AVAILABLE'
          },
          uncertaintyAssessment: {
            evidenceCompleteness: includeMissingEvidence ? 0.25 : 0.62,
            confidenceClass: includeMissingEvidence ? 'INSUFFICIENT_EVIDENCE' : 'MODERATE'
          }
        },
        nightSight: {
          lightingStatus: 'LIGHTING_UNKNOWN'
        }
      }
    };
  });

  // Construct an adjacent parallel service road offset 14m perpendicular to the corridor for Scenario G
  const parallelCoords = baseCoords.map((c) => offsetCoordinate(c, 14, 25));

  return {
    routeId: scenarioId,
    corridorCode,
    roadLabel,
    routeLine,
    routeCoordinates: baseCoords,
    totalDistanceM: totalM,
    hazards,
    safetySegments,
    parallelRoadCandidates: [
      {
        roadKey: `${corridorCode}-PARALLEL-SERVICE`,
        name: `${corridorCode} Parallel Service Road`,
        highway: 'service',
        coordinates: parallelCoords
      }
    ]
  };
}

/**
 * Generates deterministic simulated GPS traces for all 10 required Phase 3 Scenarios (A–J).
 */
export function buildAllPhase3DemoScenarios() {
  const baseTs = Date.UTC(2026, 11, 22, 4, 30, 0); // 10:00 IST deterministic timestamp

  const makePoints = (bundle, specs) =>
    specs.map((sp, i) => {
      const alongKm = Math.min((bundle.totalDistanceM - 30) / 1000, Math.max(0.02, sp.distM / 1000));
      const basePt = turf.along(bundle.routeLine, alongKm, { units: 'kilometers' }).geometry.coordinates;
      const aheadPt = turf.along(bundle.routeLine, Math.min(bundle.totalDistanceM / 1000, alongKm + 0.03), { units: 'kilometers' }).geometry.coordinates;
      const routeBearing = (turf.bearing(turf.point(basePt), turf.point(aheadPt)) + 360) % 360;
      const finalPt = sp.lateralOffsetM ? offsetCoordinate(basePt, sp.lateralOffsetM, (routeBearing + 90) % 360) : basePt;
      return {
        stepIndex: i,
        latitude: roundTo(finalPt[1], 6),
        longitude: roundTo(finalPt[0], 6),
        timestampMs: baseTs + i * (sp.dtMs || 4000),
        accuracyMetres: sp.accuracyMetres ?? 9,
        speedKmh: sp.speedKmh ?? 58,
        headingDeg: sp.headingDeg ?? roundTo(routeBearing, 1),
        expectedMatchStatus: sp.expectedMatchStatus || MATCH_STATUS.MATCHED,
        expectedHazardAlert: Boolean(sp.expectedHazardAlert),
        expectedMinLeadDistM: sp.expectedMinLeadDistM ?? null,
        trueDistAlongRouteM: sp.distM,
        useParallelCandidates: Boolean(sp.useParallelCandidates),
        overrideSolarCondition: sp.overrideSolarCondition || null,
        overrideWeather: sp.overrideWeather || null
      };
    });

  // Scenario A: NH-332 rural highway transition into Koliyanur/Valavanur village
  const bA = buildScenarioRouteBundle('NH332', 'SCEN-A-NH332-VILLAGE', [
    { hazardType: 'VILLAGE_ENTRANCE', name: 'Koliyanur Village Entrance', distanceAlongRouteM: 720, severity: 'MEDIUM', radiusM: 100 }
  ]);
  const sA = {
    scenarioId: 'SCEN-A-NH332-VILLAGE',
    code: 'A',
    title: 'NH-332 Rural Highway Transition into Village Entrance',
    corridor: 'NH-332 (Koliyanur–Valavanur)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'Approaching Koliyanur village gateway from open undivided rural highway at 68 km/h.',
    bundle: bA,
    trace: makePoints(bA, [
      { distM: 150, speedKmh: 68, expectedHazardAlert: false },
      { distM: 280, speedKmh: 68, expectedHazardAlert: false },
      { distM: 420, speedKmh: 66, expectedHazardAlert: true, expectedMinLeadDistM: 200 },
      { distM: 560, speedKmh: 52, expectedHazardAlert: false },
      { distM: 690, speedKmh: 42, expectedHazardAlert: false },
      { distM: 860, speedKmh: 40, expectedHazardAlert: false }
    ])
  };

  // Scenario B: NH-332 approaching mapped school proximity area
  const bB = buildScenarioRouteBundle('NH332', 'SCEN-B-NH332-SCHOOL', [
    { hazardType: 'SCHOOL_PROXIMITY', name: 'Government Higher Secondary School, Valavanur', distanceAlongRouteM: 850, severity: 'HIGH', radiusM: 85, lateralOffsetM: 22 }
  ]);
  const sB = {
    scenarioId: 'SCEN-B-NH332-SCHOOL',
    code: 'B',
    title: 'NH-332 Approaching Mapped School Proximity Area',
    corridor: 'NH-332 (Koliyanur–Valavanur)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'Approaching mapped school zone with bilingual English/Tamil caution (never claiming active crossing).',
    bundle: bB,
    trace: makePoints(bB, [
      { distM: 200, speedKmh: 64, expectedHazardAlert: false },
      { distM: 430, speedKmh: 62, expectedHazardAlert: true, expectedMinLeadDistM: 220 },
      { distM: 620, speedKmh: 48, expectedHazardAlert: false },
      { distM: 780, speedKmh: 38, expectedHazardAlert: false },
      { distM: 990, speedKmh: 46, expectedHazardAlert: false }
    ])
  };

  // Scenario C: SH-58 rural curve candidate approach
  const bC = buildScenarioRouteBundle('SH58', 'SCEN-C-SH58-CURVE', [
    { hazardType: 'SHARP_CURVE_CANDIDATE', name: 'SH-58 Horizontal Curve Candidate (29°/100m)', distanceAlongRouteM: 780, severity: 'HIGH', radiusM: 70, verificationStatus: HAZARD_PROVENANCE.MODEL_DERIVED_HAZARD }
  ]);
  const sC = {
    scenarioId: 'SCEN-C-SH58-CURVE',
    code: 'C',
    title: 'SH-58 Rural Sharp Curve Candidate Approach',
    corridor: 'SH-58 (Chengalpattu–Thirukazhukundram)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'Approaching geometry-derived sharp curve candidate on SH-58 at 66 km/h.',
    bundle: bC,
    trace: makePoints(bC, [
      { distM: 180, speedKmh: 66, expectedHazardAlert: false },
      { distM: 420, speedKmh: 66, expectedHazardAlert: true, expectedMinLeadDistM: 200 },
      { distM: 610, speedKmh: 50, expectedHazardAlert: false },
      { distM: 770, speedKmh: 42, expectedHazardAlert: false },
      { distM: 940, speedKmh: 52, expectedHazardAlert: false }
    ])
  };

  // Scenario D: SH-58 nighttime & adverse weather drive
  const bD = buildScenarioRouteBundle('SH58', 'SCEN-D-SH58-NIGHT-RAIN', [
    { hazardType: 'PEDESTRIAN_CROSSING', name: 'Rural Junction Pedestrian Crossing', distanceAlongRouteM: 760, severity: 'HIGH', radiusM: 40 }
  ]);
  const rainWeather = { available: true, provider: 'OPEN_METEO_ERA5_HISTORICAL', conditionLabel: 'Moderate rain', rainMm: 4.2, fogIndicator: false, atmosphericVisibilityMetres: 400 };
  const sD = {
    scenarioId: 'SCEN-D-SH58-NIGHT-RAIN',
    code: 'D',
    title: 'SH-58 Nighttime and Rain / Reduced Atmospheric Visibility Drive',
    corridor: 'SH-58 (Chengalpattu–Thirukazhukundram)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'Nighttime + active rainfall (4.2mm) increases reaction/wet-braking advance distance while keeping atmospheric visibility distinct from SSD and unmapped lighting as LIGHTING_UNKNOWN.',
    bundle: bD,
    trace: makePoints(bD, [
      { distM: 180, speedKmh: 62, overrideSolarCondition: 'NIGHTTIME', overrideWeather: rainWeather, expectedHazardAlert: true },
      { distM: 360, speedKmh: 60, overrideSolarCondition: 'NIGHTTIME', overrideWeather: rainWeather, expectedHazardAlert: true, expectedMinLeadDistM: 250 },
      { distM: 580, speedKmh: 46, overrideSolarCondition: 'NIGHTTIME', overrideWeather: rainWeather, expectedHazardAlert: false },
      { distM: 760, speedKmh: 38, overrideSolarCondition: 'NIGHTTIME', overrideWeather: rainWeather, expectedHazardAlert: false }
    ])
  };

  // Scenario E: High-speed approach requiring early predictive kinematic warning
  const bE = buildScenarioRouteBundle('NH332', 'SCEN-E-HIGHSPEED-KINEMATIC', [
    { hazardType: 'MAJOR_JUNCTION', name: 'NH-332 Uncontrolled Rural Crossroad', distanceAlongRouteM: 960, severity: 'HIGH', radiusM: 50 }
  ]);
  const sE = {
    scenarioId: 'SCEN-E-HIGHSPEED-KINEMATIC',
    code: 'E',
    title: 'High-Speed Approach Requiring Early Predictive Kinematic Warning',
    corridor: 'NH-332 (Koliyanur–Valavanur)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'Travelling at 88 km/h triggers advance kinematic caution >300m ahead (well before a fixed 150m alert would be too late for comfortable deceleration).',
    bundle: bE,
    trace: makePoints(bE, [
      { distM: 220, speedKmh: 88, expectedHazardAlert: false },
      { distM: 520, speedKmh: 88, expectedHazardAlert: true, expectedMinLeadDistM: 300 },
      { distM: 720, speedKmh: 68, expectedHazardAlert: false },
      { distM: 900, speedKmh: 46, expectedHazardAlert: false }
    ])
  };

  // Scenario F: Low GPS accuracy / degraded signal
  const bF = buildScenarioRouteBundle('NH332', 'SCEN-F-LOW-GPS-ACCURACY', [
    { hazardType: 'SCHOOL_PROXIMITY', name: 'Mapped School Near NH-332', distanceAlongRouteM: 600, severity: 'HIGH', radiusM: 80 }
  ]);
  const sF = {
    scenarioId: 'SCEN-F-LOW-GPS-ACCURACY',
    code: 'F',
    title: 'Low GPS Accuracy / Degraded Signal Handling',
    corridor: 'NH-332 (Koliyanur–Valavanur)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'Horizontal GPS error (±82m) triggers LOW_CONFIDENCE status, suppresses numeric speed advisory, and emits honest data-quality caution.',
    bundle: bF,
    trace: makePoints(bF, [
      { distM: 250, speedKmh: 56, accuracyMetres: 9, expectedMatchStatus: MATCH_STATUS.MATCHED },
      { distM: 400, speedKmh: 56, accuracyMetres: 82, expectedMatchStatus: MATCH_STATUS.LOW_CONFIDENCE },
      { distM: 520, speedKmh: 54, accuracyMetres: 95, expectedMatchStatus: MATCH_STATUS.LOW_CONFIDENCE },
      { distM: 650, speedKmh: 50, accuracyMetres: 11, expectedMatchStatus: MATCH_STATUS.MATCHED }
    ])
  };

  // Scenario G: Parallel road / adjacent service road ambiguity
  const bG = buildScenarioRouteBundle('NH332', 'SCEN-G-PARALLEL-SERVICE-ROAD', [
    { hazardType: 'BUS_STOP', name: 'NH-332 Main Bus Stop', distanceAlongRouteM: 680, severity: 'INFO', radiusM: 35 }
  ]);
  const sG = {
    scenarioId: 'SCEN-G-PARALLEL-SERVICE-ROAD',
    code: 'G',
    title: 'Parallel Service Road Ambiguity Protection',
    corridor: 'NH-332 (Koliyanur–Valavanur)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'GPS fix positioned midway between NH-332 main carriageway and an adjacent parallel service road triggers AMBIGUOUS status rather than false certainty.',
    bundle: bG,
    trace: makePoints(bG, [
      { distM: 220, speedKmh: 52, lateralOffsetM: 0, useParallelCandidates: false, expectedMatchStatus: MATCH_STATUS.MATCHED },
      { distM: 360, speedKmh: 48, lateralOffsetM: 9, useParallelCandidates: true, expectedMatchStatus: MATCH_STATUS.AMBIGUOUS },
      { distM: 490, speedKmh: 46, lateralOffsetM: 11, useParallelCandidates: true, expectedMatchStatus: MATCH_STATUS.AMBIGUOUS },
      { distM: 620, speedKmh: 54, lateralOffsetM: 0, useParallelCandidates: false, expectedMatchStatus: MATCH_STATUS.MATCHED }
    ])
  };

  // Scenario H: Route deviation and automatic rerouting recovery
  const bH = buildScenarioRouteBundle('SH58', 'SCEN-H-DEVIATION-REROUTE', [
    { hazardType: 'VILLAGE_ENTRANCE', name: 'SH-58 Village Approach', distanceAlongRouteM: 800, severity: 'MEDIUM', radiusM: 100 }
  ]);
  const sH = {
    scenarioId: 'SCEN-H-DEVIATION-REROUTE',
    code: 'H',
    title: 'Sustained Route Deviation and Rerouting Recovery',
    corridor: 'SH-58 (Chengalpattu–Thirukazhukundram)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'Vehicle deviates >110m off route for 2 consecutive valid fixes -> OFF_ROUTE + deviationDetected -> route version increments and outdated alerts cancel.',
    bundle: bH,
    trace: makePoints(bH, [
      { distM: 200, speedKmh: 54, lateralOffsetM: 0, expectedMatchStatus: MATCH_STATUS.MATCHED },
      { distM: 340, speedKmh: 44, lateralOffsetM: 112, expectedMatchStatus: MATCH_STATUS.OFF_ROUTE },
      { distM: 460, speedKmh: 42, lateralOffsetM: 128, expectedMatchStatus: MATCH_STATUS.OFF_ROUTE },
      { distM: 580, speedKmh: 48, lateralOffsetM: 4, expectedMatchStatus: MATCH_STATUS.MATCHED }
    ])
  };

  // Scenario I: Missing speed-limit and lighting evidence
  const bI = buildScenarioRouteBundle('SH58', 'SCEN-I-MISSING-EVIDENCE', [
    { hazardType: 'BRIDGE', name: 'Unlit Rural Culvert Bridge', distanceAlongRouteM: 640, severity: 'MEDIUM', radiusM: 45 }
  ], { includeMissingEvidence: true });
  const sI = {
    scenarioId: 'SCEN-I-MISSING-EVIDENCE',
    code: 'I',
    title: 'Missing Speed-Limit and Road Lighting Evidence Honesty',
    corridor: 'SH-58 (Chengalpattu–Thirukazhukundram)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'Demonstrates honest CAUTION_ONLY mode when posted speed limits, road lighting, and live traffic flow are unavailable.',
    bundle: bI,
    trace: makePoints(bI, [
      { distM: 220, speedKmh: 54, expectedHazardAlert: false },
      { distM: 420, speedKmh: 52, expectedHazardAlert: true },
      { distM: 600, speedKmh: 44, expectedHazardAlert: false }
    ])
  };

  // Scenario J: Combined hazard cluster (fatigue prevention & grouping)
  const bJ = buildScenarioRouteBundle('NH332', 'SCEN-J-COMBINED-CLUSTER', [
    { hazardType: 'SCHOOL_PROXIMITY', name: 'Valavanur School', distanceAlongRouteM: 650, severity: 'HIGH', radiusM: 70 },
    { hazardType: 'BUS_STOP', name: 'Valavanur Bus Stand', distanceAlongRouteM: 685, severity: 'INFO', radiusM: 30 },
    { hazardType: 'MAJOR_JUNCTION', name: 'Valavanur Bazaar Junction', distanceAlongRouteM: 715, severity: 'MEDIUM', radiusM: 40 }
  ]);
  const sJ = {
    scenarioId: 'SCEN-J-COMBINED-CLUSTER',
    code: 'J',
    title: 'Combined Hazard Cluster with Fatigue Prevention & Alert Grouping',
    corridor: 'NH-332 (Koliyanur–Valavanur)',
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    description: 'School + bus stop + major junction within 65m are grouped into a single clear cluster alert with cooldown suppression to prevent repetitive voice spam.',
    bundle: bJ,
    trace: makePoints(bJ, [
      { distM: 200, speedKmh: 62, expectedHazardAlert: false },
      { distM: 420, speedKmh: 60, expectedHazardAlert: true },
      { distM: 470, speedKmh: 54, expectedHazardAlert: false },
      { distM: 540, speedKmh: 46, expectedHazardAlert: false },
      { distM: 780, speedKmh: 48, expectedHazardAlert: false }
    ])
  };

  return [sA, sB, sC, sD, sE, sF, sG, sH, sI, sJ];
}

/**
 * Deterministically executes a full or stepped replay of any Scenario (A–J)
 * with play/pause/resume/restart/seek/speedMultiplier controls.
 */
export function runDeterministicScenarioReplay(scenario, {
  action = 'play', // play | pause | resume | restart | seek
  seekStepIndex = null,
  seekDistanceM = null,
  speedMultiplier = 1,
  language = 'en-IN'
} = {}) {
  const { bundle, trace } = scenario;
  let prevMatch = null;
  let lifecycle = {};
  let consecutiveDev = 0;
  let routeVersion = 1;

  const timeline = [];
  let totalEmitted = 0;
  let totalSuppressed = 0;

  let startStep = 0;
  let endStep = trace.length - 1;
  if (action === 'seek') {
    if (seekStepIndex != null && Number.isFinite(Number(seekStepIndex))) {
      endStep = Math.max(0, Math.min(trace.length - 1, Number(seekStepIndex)));
    } else if (seekDistanceM != null && Number.isFinite(Number(seekDistanceM))) {
      const idx = trace.findIndex((t) => t.trueDistAlongRouteM >= Number(seekDistanceM));
      endStep = idx >= 0 ? idx : trace.length - 1;
    }
  } else if (action === 'pause') {
    endStep = Math.min(trace.length - 1, Math.max(0, Number(seekStepIndex ?? 1)));
  }

  for (let i = startStep; i <= endStep; i++) {
    const pt = trace[i];
    const t0 = performance.now();
    const matchResult = matchGpsUpdateToRoute({
      latitude: pt.latitude,
      longitude: pt.longitude,
      accuracyMetres: pt.accuracyMetres,
      timestampMs: pt.timestampMs,
      speedKmh: pt.speedKmh,
      headingDeg: pt.headingDeg,
      isReplayMode: true,
      previousMatch: prevMatch,
      routeCoordinates: bundle.routeCoordinates,
      totalRouteDistanceM: bundle.totalDistanceM,
      safetySegments: bundle.safetySegments,
      parallelRoadCandidates: pt.useParallelCandidates ? bundle.parallelRoadCandidates : []
    });

    if (matchResult.matchStatus === MATCH_STATUS.OFF_ROUTE) consecutiveDev += 1;
    else if (matchResult.matchStatus === MATCH_STATUS.MATCHED) consecutiveDev = 0;

    let reroutedOnStep = false;
    if (consecutiveDev >= 2) {
      routeVersion += 1;
      reroutedOnStep = true;
      consecutiveDev = 0;
    }

    const activeSeg = bundle.safetySegments[matchResult.matchedSegmentIndex ?? 0] || null;
    const solarCond = pt.overrideSolarCondition || 'DAYTIME';
    const weather = pt.overrideWeather || { available: false, conditionLabel: 'UNAVAILABLE' };

    const targetRef = activeSeg?.modules?.speedIntelligence?.categories?.candidateSafetyBenchmark?.valueKmh ?? 45;
    const speedTransition = computePredictiveSpeedTransition({
      currentSpeedKmh: matchResult.computedSpeedKmh,
      targetReferenceSpeedKmh: targetRef,
      targetReferenceSource: 'EXPERIMENTAL_SAFE_SYSTEM_BENCHMARK',
      surfaceCondition: weather?.rainMm > 0.3 ? 'WET_ASPHALT' : 'DRY_ASPHALT',
      gpsAccuracyMetres: pt.accuracyMetres,
      daylightCondition: solarCond,
      weather
    });

    const upcomingHazards = anticipateUpcomingRouteHazards({
      hazards: bundle.hazards,
      distanceAlongRouteM: matchResult.distanceAlongRouteM ?? pt.trueDistAlongRouteM,
      currentSpeedKmh: matchResult.computedSpeedKmh,
      lookAheadMetres: Math.max(300, speedTransition.recommendedAdvanceWarningM || 450),
      travelDirection: matchResult.travelDirection || 'FORWARD',
      isSimulatedRoute: true
    });

    const alertOutcome = evaluatePrioritisedAlertsAndVoice({
      upcomingHazards,
      matchResult,
      daylightCondition: solarCond,
      weather,
      routeVersion,
      nowMs: pt.timestampMs,
      alertLifecycleMap: lifecycle,
      preferredLanguage: language
    });
    lifecycle = alertOutcome.updatedLifecycleMap;

    const driverGuidance = buildUnifiedDriverGuidance({
      matchResult,
      activeSegment: activeSeg,
      upcomingHazards,
      speedTransition,
      daylightCondition: solarCond,
      weather
    });

    const elapsedMs = roundTo(performance.now() - t0, 3);
    const stepEmitted = alertOutcome.alertDecisions.filter((d) => d.action === 'EMITTED').length;
    const stepSuppressed = alertOutcome.alertDecisions.filter((d) => d.action === 'SUPPRESSED').length;
    totalEmitted += stepEmitted;
    totalSuppressed += stepSuppressed;

    prevMatch = {
      latitude: pt.latitude,
      longitude: pt.longitude,
      timestampMs: pt.timestampMs,
      matchStatus: matchResult.matchStatus,
      confidence: matchResult.confidence,
      snappedCoordinate: matchResult.snappedCoordinate,
      distanceAlongRouteM: matchResult.distanceAlongRouteM,
      lateralDeviationM: matchResult.lateralDeviationM,
      matchedSegmentIndex: matchResult.matchedSegmentIndex,
      matchedSegmentCode: matchResult.matchedSegmentCode,
      matchedRoad: matchResult.matchedRoad,
      headingDeg: pt.headingDeg
    };

    timeline.push({
      stepIndex: i,
      timestampIso: new Date(pt.timestampMs).toISOString(),
      simulatedSpeedKmh: pt.speedKmh,
      accuracyMetres: pt.accuracyMetres,
      routeVersion,
      reroutedOnStep,
      matchStatus: matchResult.matchStatus,
      matchConfidence: matchResult.confidence,
      distanceAlongRouteM: matchResult.distanceAlongRouteM,
      lateralDeviationM: matchResult.lateralDeviationM,
      predictiveLeadMetres: speedTransition.recommendedAdvanceWarningM,
      upcomingHazardsCount: upcomingHazards.length,
      emittedAlerts: alertOutcome.activeAlerts,
      voiceGuidanceEvents: alertOutcome.voiceGuidanceEvents,
      alertDecisions: alertOutcome.alertDecisions,
      driverGuidance,
      processingLatencyMs: elapsedMs
    });
  }

  return {
    scenarioId: scenario.scenarioId,
    code: scenario.code,
    title: scenario.title,
    corridor: scenario.corridor,
    description: scenario.description,
    journeySourceType: 'SIMULATED_JOURNEY',
    isEmpiricalEligible: false,
    replayControl: {
      action,
      playbackState: action === 'pause' ? 'PAUSED' : 'COMPLETED_RANGE',
      currentStepIndex: endStep,
      totalSteps: trace.length,
      speedMultiplier: Number(speedMultiplier) || 1,
      language
    },
    summary: {
      stepsExecuted: timeline.length,
      totalAlertsEmitted: totalEmitted,
      totalAlertsSuppressed: totalSuppressed,
      finalRouteVersion: routeVersion,
      finalMatchStatus: timeline[timeline.length - 1]?.matchStatus || null
    },
    disclaimer:
      'SIMULATED_JOURNEY deterministic replay on real cached NH-332 / SH-58 geometry — NOT physical smartphone GPS testing and excluded from empirical field validation.',
    timeline
  };
}

/**
 * Navigation Scientific Benchmark & Phase 1 Validation Integration Engine.
 * Evaluates Phase 3 Predictive Engine against 3 explicit baselines on identical deterministic traces.
 */
export function runNavigationScientificBenchmark({ language = 'en-IN' } = {}) {
  const scenarios = buildAllPhase3DemoScenarios();
  const memStart = process.memoryUsage().heapUsed;

  const phase3MatchPairs = [];
  const nearestMatchPairs = [];

  const phase3AlertPairs = [];
  const fixed150AlertPairs = [];
  const v10SimpleAlertPairs = [];

  const phase3Latencies = [];
  const nearestLatencies = [];

  let phase3Duplicates = 0;
  let fixed150Duplicates = 0;
  let v10SimpleDuplicates = 0;

  let phase3KinematicAdequate = 0;
  let fixed150KinematicAdequate = 0;
  let highSpeedApproachTotal = 0;

  let phase3ParallelFalseSnaps = 0;
  let nearestParallelFalseSnaps = 0;
  let parallelFixTotal = 0;

  let phase3LowAccFalseNumeric = 0;
  let nearestLowAccFalseNumeric = 0;
  let lowAccFixTotal = 0;

  const perScenarioSummaries = [];

  for (const scen of scenarios) {
    const { bundle, trace } = scen;
    let p3Prev = null;
    let p3Lifecycle = {};
    let v10Recent = {};
    let fixed150AlertedCount = 0;
    let p3AlertedCount = 0;
    let p3FirstWarnDistM = null;
    let fixed150FirstWarnDistM = null;
    const reqLeadSpec = trace.find((t) => t.expectedMinLeadDistM != null);
    const primaryHazardDistM = bundle.hazards[0]?.distanceAlongRouteM ?? null;

    for (const pt of trace) {
      // --- 1. Phase 3 Predictive Engine ---
      const t0 = performance.now();
      const p3Match = matchGpsUpdateToRoute({
        latitude: pt.latitude,
        longitude: pt.longitude,
        accuracyMetres: pt.accuracyMetres,
        timestampMs: pt.timestampMs,
        speedKmh: pt.speedKmh,
        headingDeg: pt.headingDeg,
        isReplayMode: true,
        previousMatch: p3Prev,
        routeCoordinates: bundle.routeCoordinates,
        totalRouteDistanceM: bundle.totalDistanceM,
        safetySegments: bundle.safetySegments,
        parallelRoadCandidates: pt.useParallelCandidates ? bundle.parallelRoadCandidates : []
      });

      const activeSeg = bundle.safetySegments[p3Match.matchedSegmentIndex ?? 0] || null;
      const segTargetRef =
        activeSeg?.modules?.speedIntelligence?.categories?.verifiedLegalPostedSpeedLimit?.valueKmh ??
        activeSeg?.modules?.speedIntelligence?.categories?.candidateSafetyBenchmark?.valueKmh ??
        null;
      const p3Transition = computePredictiveSpeedTransition({
        currentSpeedKmh: p3Match.computedSpeedKmh,
        targetReferenceSpeedKmh: segTargetRef,
        targetReferenceSource: segTargetRef != null ? 'EXPERIMENTAL_SAFE_SYSTEM_BENCHMARK' : null,
        surfaceCondition: pt.overrideWeather?.rainMm > 0.3 ? 'WET_ASPHALT' : 'DRY_ASPHALT',
        gpsAccuracyMetres: pt.accuracyMetres,
        daylightCondition: pt.overrideSolarCondition || 'DAYTIME',
        weather: pt.overrideWeather || null
      });
      const p3Hazards = anticipateUpcomingRouteHazards({
        hazards: bundle.hazards,
        distanceAlongRouteM: p3Match.distanceAlongRouteM ?? pt.trueDistAlongRouteM,
        currentSpeedKmh: p3Match.computedSpeedKmh,
        lookAheadMetres: Math.max(300, p3Transition.recommendedAdvanceWarningM || 450),
        isSimulatedRoute: true
      });
      const p3AlertOut = evaluatePrioritisedAlertsAndVoice({
        upcomingHazards: p3Hazards,
        matchResult: p3Match,
        daylightCondition: pt.overrideSolarCondition || 'DAYTIME',
        weather: pt.overrideWeather || null,
        routeVersion: 1,
        nowMs: pt.timestampMs,
        alertLifecycleMap: p3Lifecycle,
        preferredLanguage: language
      });
      p3Lifecycle = p3AlertOut.updatedLifecycleMap;
      const p3Guidance = buildUnifiedDriverGuidance({
        matchResult: p3Match,
        activeSegment: activeSeg,
        upcomingHazards: p3Hazards,
        speedTransition: p3Transition,
        daylightCondition: pt.overrideSolarCondition || 'DAYTIME',
        weather: pt.overrideWeather || null
      });
      phase3Latencies.push(performance.now() - t0);

      p3Prev = {
        latitude: pt.latitude,
        longitude: pt.longitude,
        timestampMs: pt.timestampMs,
        matchStatus: p3Match.matchStatus,
        confidence: p3Match.confidence,
        snappedCoordinate: p3Match.snappedCoordinate,
        distanceAlongRouteM: p3Match.distanceAlongRouteM,
        lateralDeviationM: p3Match.lateralDeviationM,
        matchedSegmentIndex: p3Match.matchedSegmentIndex,
        matchedSegmentCode: p3Match.matchedSegmentCode,
        matchedRoad: p3Match.matchedRoad,
        headingDeg: pt.headingDeg
      };

      // --- 2. Baseline 1: Nearest-Road-Only Matcher ---
      const tn0 = performance.now();
      const baseNearest = nearestRoadBaselineMatcher({
        latitude: pt.latitude,
        longitude: pt.longitude,
        routeCoordinates: bundle.routeCoordinates,
        safetySegments: bundle.safetySegments,
        parallelRoadCandidates: pt.useParallelCandidates ? bundle.parallelRoadCandidates : []
      });
      nearestLatencies.push(performance.now() - tn0);

      // Record map-matching accuracy pairs
      phase3MatchPairs.push({ actual: pt.expectedMatchStatus, predicted: p3Match.matchStatus });
      nearestMatchPairs.push({ actual: pt.expectedMatchStatus, predicted: baseNearest.matchStatus });

      if (pt.useParallelCandidates) {
        parallelFixTotal += 1;
        if (p3Match.matchStatus === MATCH_STATUS.MATCHED) phase3ParallelFalseSnaps += 1;
        if (baseNearest.matchStatus !== MATCH_STATUS.AMBIGUOUS) nearestParallelFalseSnaps += 1;
      }
      if (pt.accuracyMetres > 55) {
        lowAccFixTotal += 1;
        if (!p3Guidance.numericGuidanceSuppressed) phase3LowAccFalseNumeric += 1;
        if (baseNearest.matchStatus === MATCH_STATUS.MATCHED) nearestLowAccFalseNumeric += 1;
      }

      // --- 3. Baseline 2: Fixed 150m Distance Warning (no kinematic lead, no grouping, no cooldown) ---
      const fixed150Hits = bundle.hazards.filter(
        (h) => h.distanceAlongRouteM >= pt.trueDistAlongRouteM && h.distanceAlongRouteM - pt.trueDistAlongRouteM <= 150
      );
      const fixedFired = fixed150Hits.length > 0;
      if (fixed150Hits.length > 1) fixed150Duplicates += fixed150Hits.length - 1;
      if (fixedFired) {
        fixed150AlertedCount += fixed150Hits.length;
        if (fixed150FirstWarnDistM == null && primaryHazardDistM != null) {
          fixed150FirstWarnDistM = Math.max(0, primaryHazardDistM - pt.trueDistAlongRouteM);
        }
      }

      // --- 4. Baseline 3: Previous V10 Simple (ungrouped 450m look-ahead, cooldown 35s, no parallel guard) ---
      const v10Hits = bundle.hazards.filter(
        (h) => h.distanceAlongRouteM >= pt.trueDistAlongRouteM && h.distanceAlongRouteM - pt.trueDistAlongRouteM <= 450
      );
      const v10Emitted = [];
      for (const h of v10Hits) {
        if (pt.timestampMs - Number(v10Recent[h.hazardId] || 0) >= 35000) {
          v10Recent[h.hazardId] = pt.timestampMs;
          v10Emitted.push(h);
        }
      }
      if (v10Emitted.length > 1) v10SimpleDuplicates += v10Emitted.length - 1;

      const p3HazardAlerts = p3AlertOut.activeAlerts.filter((a) => !String(a.alertId).startsWith('SYS_') && !String(a.alertId).startsWith('ENV_'));
      const p3Fired = p3HazardAlerts.length > 0;
      if (p3Fired) {
        p3AlertedCount += p3HazardAlerts.length;
        if (p3FirstWarnDistM == null && primaryHazardDistM != null) {
          p3FirstWarnDistM = Math.max(0, primaryHazardDistM - pt.trueDistAlongRouteM);
        }
      }

      // Evaluate hazard warning classification on scenarios where hazard alert ground-truth applies
      if (['A', 'B', 'C', 'D', 'E', 'I', 'J'].includes(scen.code)) {
        const expectedLabel = pt.expectedHazardAlert ? 'ALERT' : 'NO_ALERT';
        phase3AlertPairs.push({ actual: expectedLabel, predicted: p3AlertOut.activeAlerts.length > 0 ? 'ALERT' : 'NO_ALERT' });
        fixed150AlertPairs.push({ actual: expectedLabel, predicted: fixedFired ? 'ALERT' : 'NO_ALERT' });
        v10SimpleAlertPairs.push({ actual: expectedLabel, predicted: v10Emitted.length > 0 ? 'ALERT' : 'NO_ALERT' });
      }
    }

    // Track cluster duplicate alerts across whole Scenario J traversal (should be 1 grouped alert -> 0 duplicates)
    if (scen.code === 'J' && p3AlertedCount > 1) {
      phase3Duplicates += p3AlertedCount - 1;
    }

    // Evaluate kinematic lead-time adequacy per scenario: did first warning occur at >= required kinematic distance?
    if (reqLeadSpec?.expectedMinLeadDistM != null) {
      highSpeedApproachTotal += 1;
      if (p3FirstWarnDistM != null && p3FirstWarnDistM >= reqLeadSpec.expectedMinLeadDistM) {
        phase3KinematicAdequate += 1;
      }
      if (fixed150FirstWarnDistM != null && fixed150FirstWarnDistM >= reqLeadSpec.expectedMinLeadDistM) {
        fixed150KinematicAdequate += 1;
      }
    }

    perScenarioSummaries.push({
      scenarioId: scen.scenarioId,
      code: scen.code,
      title: scen.title,
      steps: trace.length,
      phase3AlertsEmitted: p3AlertedCount,
      phase3FirstWarningDistM: p3FirstWarnDistM,
      fixed150AlertsEmitted: fixed150AlertedCount,
      fixed150FirstWarningDistM: fixed150FirstWarnDistM
    });
  }

  // Also test route alternative comparison anti-gaming guardrail
  const altCompTest = compareRouteAlternatives([
    buildRouteSafetyComparisonMetrics({
      routeId: 'SYN-BENCH-RT-1',
      totalDistanceMetres: 8200,
      estimatedDurationSeconds: 610,
      safetySegments: [{ roadClassification: 'primary', evidenceCompleteness: 0.72 }],
      hazards: [{ hazardType: 'SCHOOL_PROXIMITY' }]
    }),
    buildRouteSafetyComparisonMetrics({
      routeId: 'SYN-BENCH-RT-2',
      totalDistanceMetres: 8600,
      estimatedDurationSeconds: 660,
      safetySegments: [{ roadClassification: 'secondary', evidenceCompleteness: 0.25 }],
      hazards: []
    })
  ]);

  const memEnd = process.memoryUsage().heapUsed;

  return {
    benchmarkVersion: 'speedtwin-v11-phase3-nav-benchmark-1.0',
    executedAt: new Date().toISOString(),
    evaluationClassification: 'SIMULATED_DETERMINISTIC_TRACE_BENCHMARK',
    isEmpiricalFieldValidation: false,
    realWorldEmpiricalValidationStatus: 'NOT_EVALUATED_REQUIRES_PHYSICAL_FIELD_TRIALS',
    scientificNotice:
      'All metrics below evaluate algorithmic map-matching, kinematic advance warning, and fatigue-prevention behaviour on deterministic simulated GPS traces over real cached NH-332 & SH-58 geometry. They do NOT represent physical smartphone road-trial validation.',
    scenariosEvaluated: scenarios.length,
    totalGpsFixesEvaluated: phase3MatchPairs.length,
    mapMatchingComparison: {
      phase3PredictiveMatcher: {
        classification: computeClassificationMetrics(phase3MatchPairs),
        parallelRoadFalseSnapRate: parallelFixTotal > 0 ? roundTo(phase3ParallelFalseSnaps / parallelFixTotal, 4) : null,
        lowAccuracyFalseNumericRate: lowAccFixTotal > 0 ? roundTo(phase3LowAccFalseNumeric / lowAccFixTotal, 4) : null,
        latencyMs: computeStatisticalSummary(phase3Latencies, { decimals: 3 })
      },
      baselineNearestRoadOnly: {
        classification: computeClassificationMetrics(nearestMatchPairs),
        parallelRoadFalseSnapRate: parallelFixTotal > 0 ? roundTo(nearestParallelFalseSnaps / parallelFixTotal, 4) : null,
        lowAccuracyFalseNumericRate: lowAccFixTotal > 0 ? roundTo(nearestLowAccFalseNumeric / lowAccFixTotal, 4) : null,
        latencyMs: computeStatisticalSummary(nearestLatencies, { decimals: 3 })
      }
    },
    hazardWarningComparison: {
      phase3PredictiveEngine: {
        classification: computeClassificationMetrics(phase3AlertPairs, { positiveLabel: 'ALERT' }),
        duplicateClusterAlerts: phase3Duplicates,
        kinematicLeadTimeAdequacyRate: highSpeedApproachTotal > 0 ? roundTo(phase3KinematicAdequate / highSpeedApproachTotal, 4) : null
      },
      baselineFixedDistance150m: {
        classification: computeClassificationMetrics(fixed150AlertPairs, { positiveLabel: 'ALERT' }),
        duplicateClusterAlerts: fixed150Duplicates,
        kinematicLeadTimeAdequacyRate: highSpeedApproachTotal > 0 ? roundTo(fixed150KinematicAdequate / highSpeedApproachTotal, 4) : null
      },
      baselinePreviousV10Simple: {
        classification: computeClassificationMetrics(v10SimpleAlertPairs, { positiveLabel: 'ALERT' }),
        duplicateClusterAlerts: v10SimpleDuplicates
      }
    },
    routeComparisonGuardrailCheck: {
      unequalCoverageSafetyRankingSuppressed: altCompTest.safetyRankingSuppressed,
      suppressionReason: altCompTest.suppressionReason
    },
    memoryDeltaMb: roundTo((memEnd - memStart) / 1048576, 3),
    perScenarioSummaries
  };
}
