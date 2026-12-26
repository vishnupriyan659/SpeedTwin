import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import * as turf from '@turf/turf';
import { env } from '../../../config/env.js';
import { createSeededRng, roundTo, quantileSorted } from '../../../utils/stats.js';
import { computeStatisticalSummary, computeBootstrapCI } from '../statisticalEvaluationService.js';
import {
  matchGpsUpdateToRoute,
  nearestRoadBaselineMatcher,
  MATCH_STATUS
} from './predictiveMapMatchingService.js';
import {
  computePredictiveSpeedTransition,
  anticipateUpcomingRouteHazards,
  evaluatePrioritisedAlertsAndVoice,
  computeAlertFatigueMetrics,
  HAZARD_PROVENANCE
} from './predictiveHazardAndGuidanceService.js';
import {
  computeDynamicSegmentBoundaries,
  buildStableRouteSegmentId
} from './dynamicSegmentationAndAlternativesService.js';

/**
 * SpeedTwin V11 — Phase 3.5: Expanded Scientific Navigation Stress-Test Dataset &
 * Multi-Baseline Benchmark Engine
 *
 * Generates 120 distinct simulated journeys (>= 10,000 GPS fixes, >= 200 independent
 * hazard encounters) on genuine cached NH-332 & SH-58 OpenStreetMap geometry:
 *   - Development Split: 60 journeys (seed 2027035)
 *   - Regression Split:  20 targeted edge-case journeys (seed 2027099)
 *   - Frozen Holdout:    40 unseen journeys (seed 99202735 — NEVER tuned against!)
 *
 * Independent Ground-Truth Reference Labels:
 *   Derived purely from textbook stopping/deceleration kinematics (2.5 s perception-reaction
 *   + 2.0 m/s² dry / 1.56 m/s² wet deceleration) — strictly decoupled from SpeedTwin's
 *   production warning formulas!
 *
 * STRICT SCIENTIFIC DISCLAIMER:
 *   All outputs represent SIMULATED ENGINEERING STRESS TESTS (`isEmpiricalFieldValidation: false`).
 *   They do NOT represent physical smartphone highway validation.
 */

export const STRESS_BENCHMARK_VERSION = 'speedtwin-v11-phase35-stress-benchmark-1.0.0';

let cachedRealGeometry = null;

function loadRealCorridorLines() {
  if (cachedRealGeometry) return cachedRealGeometry;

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

  const extractBest = (filename, ref, fb) => {
    try {
      const fpath = path.join(env.ROOT_DIR, 'datasets', 'cached', filename);
      if (!fs.existsSync(fpath)) return fb;
      const raw = JSON.parse(fs.readFileSync(fpath, 'utf8'));
      const ways = (raw?.features?.primaryHighways || [])
        .filter((w) => (w.geometry?.coordinates?.length || 0) >= 6)
        .sort((a, b) => (b.geometry?.coordinates?.length || 0) - (a.geometry?.coordinates?.length || 0));
      const matched = ways.find((w) => String(w.properties?.ref || '').toUpperCase().replace(/[^A-Z0-9]/g, '').includes(ref)) || ways[0];
      if (matched && turf.length(turf.lineString(matched.geometry.coordinates), { units: 'kilometers' }) >= 2.0) {
        return matched.geometry.coordinates;
      }
    } catch {
      // use fallback
    }
    return fb;
  };

  const nhCoords = extractBest('tn_nh36_koliyanur_valavanur.osm.json', 'NH332', fallbackNh332);
  const shCoords = extractBest('tn_sh58_chengalpattu_thirukazhukundram.osm.json', 'SH58', fallbackSh58);

  const buildCorridorPack = (code, coords, roadClass, roadName) => {
    const line = turf.lineString(coords);
    const totalKm = turf.length(line, { units: 'kilometers' });
    const totalM = Math.round(totalKm * 1000);
    const intervals = computeDynamicSegmentBoundaries({ totalDistanceM: totalM, projectedHazards: [], maxSegmentLengthM: 280 });
    const segments = intervals.map((iv, idx) => {
      const sl = turf.lineSliceAlong(line, iv.cumulativeStartM / 1000, Math.min(totalKm, iv.cumulativeEndM / 1000), { units: 'kilometers' });
      const sc = sl.geometry.coordinates;
      const bearingDeg = roundTo((turf.bearing(turf.point(sc[0]), turf.point(sc[sc.length - 1])) + 360) % 360, 1);
      return {
        segmentIndex: idx,
        stableSegmentId: buildStableRouteSegmentId({
          routeId: code,
          startCoord: sc[0],
          endCoord: sc[sc.length - 1],
          cumulativeStartM: iv.cumulativeStartM,
          cumulativeEndM: iv.cumulativeEndM
        }),
        segmentCode: `${code}-S${String(idx + 1).padStart(2, '0')}`,
        roadName,
        roadRef: code,
        roadClassification: roadClass,
        primaryContext: 'open_undivided_highway',
        cumulativeStartM: iv.cumulativeStartM,
        cumulativeEndM: iv.cumulativeEndM,
        distanceFromStartM: iv.cumulativeStartM,
        lengthMetres: iv.lengthMetres,
        bearingDeg,
        geometry: { type: 'LineString', coordinates: sc },
        evidenceCompleteness: 0.60,
        modules: {
          speedIntelligence: {
            categories: {
              verifiedLegalPostedSpeedLimit: { valueKmh: null },
              candidateSafetyBenchmark: { valueKmh: 65 }
            }
          },
          roadAudit: { curvatureDegPer100m: idx % 7 === 3 ? 32 : 5 }
        }
      };
    });
    const parallelCoords = coords.map((c) => turf.destination(turf.point(c), 0.013, 30, { units: 'kilometers' }).geometry.coordinates);
    // Construct a perpendicular cross-road underpass at 45% chainage for flyover/bridge matching tests
    const midPt = turf.along(line, totalKm * 0.45, { units: 'kilometers' }).geometry.coordinates;
    const midAhead = turf.along(line, Math.min(totalKm, totalKm * 0.45 + 0.05), { units: 'kilometers' }).geometry.coordinates;
    const midBearing = (turf.bearing(turf.point(midPt), turf.point(midAhead)) + 360) % 360;
    const crossStart = turf.destination(turf.point(midPt), 0.12, (midBearing + 90) % 360, { units: 'kilometers' }).geometry.coordinates;
    const crossEnd = turf.destination(turf.point(midPt), 0.12, (midBearing + 270) % 360, { units: 'kilometers' }).geometry.coordinates;

    return {
      code,
      roadClass,
      roadName,
      coords,
      line,
      totalKm,
      totalM,
      segments,
      parallelServiceRoad: { roadKey: `${code}-PARALLEL`, name: `${code} Parallel Service Road`, highway: 'service', coordinates: parallelCoords },
      flyoverCrossRoad: { roadKey: `${code}-UNDERPASS`, name: `${code} Cross Underpass`, highway: 'tertiary', isCrossRoadOrUnderpass: true, coordinates: [crossStart, midPt, crossEnd] }
    };
  };

  cachedRealGeometry = {
    NH332: buildCorridorPack('NH332', nhCoords, 'trunk', 'NH-332 Koliyanur–Valavanur'),
    SH58: buildCorridorPack('SH58', shCoords, 'primary', 'SH-58 Chengalpattu–Thirukazhukundram')
  };
  return cachedRealGeometry;
}

/**
 * Independent textbook physics oracle for minimum adequate warning distance (strictly decoupled
 * from SpeedTwin production formulas — avoids circular self-validation!).
 */
function independentReferenceMinLeadM({ speedKmh, hazardCategory, isWet = false }) {
  const v = Math.max(5, Number(speedKmh) || 50) / 3.6;
  const decel = isWet ? 1.56 : 2.0; // Textbook moderate braking deceleration (m/s^2)
  const reactionM = v * 2.5;
  const isStopCapable = ['RAILWAY_CROSSING', 'ROAD_CLOSURE', 'PEDESTRIAN_CROSSING', 'SCHOOL_CROSSING'].includes(hazardCategory);
  const brakingM = isStopCapable ? (v * v) / (2 * decel) : (v * v - Math.pow(v * 0.6, 2)) / (2 * decel);
  return Math.round(reactionM + brakingM);
}

const HAZARD_POOL = [
  'SCHOOL_PROXIMITY',
  'VILLAGE_ENTRANCE',
  'SHARP_CURVE_CANDIDATE',
  'MAJOR_JUNCTION',
  'PEDESTRIAN_CROSSING',
  'RAILWAY_CROSSING',
  'ROADWORKS',
  'HOSPITAL_ENTRANCE',
  'SPEED_BREAKER',
  'ROUNDABOUT'
];

const SAMPLING_INTERVALS = [0.5, 1, 2, 3, 5, 10];
const VEHICLE_CATS = ['car', 'motorcycle', 'bus', 'truck'];

function pick(rng, arr) {
  return arr[Math.min(arr.length - 1, Math.floor(rng.uniform(0, arr.length)))];
}

/**
 * Generates deterministic, physically realistic simulated journeys for a given split.
 */
export function generateStressSplitJourneys({
  splitName = 'development',
  journeyCount = 60,
  seed = 2027035
}) {
  const rng = createSeededRng(seed);
  const corridors = loadRealCorridorLines();
  const journeys = [];
  const baseEpoch = Date.UTC(2026, 11, 22, 5, 0, 0);

  for (let j = 0; j < journeyCount; j++) {
    const corridor = j % 2 === 0 ? corridors.NH332 : corridors.SH58;
    const journeyId = `ST-${splitName.toUpperCase().slice(0, 4)}-${String(j + 1).padStart(3, '0')}`;

    const isNegativeZeroHazard = j % 10 === 9; // 10% pure negative journeys (0 forward hazards!)
    const isEdgeRegression = splitName === 'regression';
    const baseSpeedKmh = isEdgeRegression
      ? 45 + (j % 5) * 12
      : Math.round(rng.uniform(38, 94));
    const samplingSec = isEdgeRegression
      ? SAMPLING_INTERVALS[j % SAMPLING_INTERVALS.length]
      : pick(rng, [1, 1, 2, 2, 3, 5, 0.5, 10]);
    const vehicleCategory = pick(rng, VEHICLE_CATS);
    const solarCondition = j % 5 === 0 ? 'NIGHTTIME' : j % 7 === 0 ? 'TWILIGHT' : 'DAYTIME';
    const isRain = j % 4 === 0;
    const weather = isRain
      ? { available: true, conditionLabel: 'Moderate rain', rainMm: roundTo(rng.uniform(1.5, 5.5), 1), fogIndicator: false }
      : { available: true, conditionLabel: 'Clear sky', rainMm: 0, fogIndicator: false };
    const missingEvidence = j % 6 === 0;
    const networkDelayMs = Math.round(rng.uniform(100, 2400));

    // Compute actual physically consistent driven span so the simulated vehicle genuinely traverses ALL placed hazards
    const speedMs = baseSpeedKmh / 3.6;
    const stepM = Math.max(8, speedMs * samplingSec);
    const maxRouteM = corridor.totalM;
    const desiredDriveM = Math.min(maxRouteM - 120, Math.max(2000, Math.min(4800, stepM * 95)));
    const drivenSpanM = Math.max(1600, desiredDriveM);

    // Place 2–3 well-separated independent forward hazards strictly inside the driven trajectory
    const hazards = [];
    const usableStartM = 480;
    const usableEndM = Math.max(usableStartM + 500, Math.round(drivenSpanM - 180));

    if (!isNegativeZeroHazard) {
      const hzCount = j % 3 === 0 ? 3 : 2;
      const spacing = Math.floor((usableEndM - usableStartM) / hzCount);
      for (let h = 0; h < hzCount; h++) {
        const posM = Math.min(usableEndM, usableStartM + h * spacing + Math.round(rng.uniform(80, Math.max(95, spacing * 0.45))));
        const hType = isEdgeRegression && h === 0 ? HAZARD_POOL[j % HAZARD_POOL.length] : pick(rng, HAZARD_POOL);
        const radM = ['VILLAGE_ENTRANCE', 'SCHOOL_PROXIMITY'].includes(hType) ? 70 : 40;
        const pt = turf.along(corridor.line, posM / 1000, { units: 'kilometers' }).geometry.coordinates;
        hazards.push({
          hazardId: `${journeyId}-HZ-${h + 1}`,
          hazardType: hType,
          hazardCategory: hType,
          severity: ['RAILWAY_CROSSING', 'SCHOOL_PROXIMITY', 'PEDESTRIAN_CROSSING'].includes(hType) ? 'HIGH' : 'MEDIUM',
          name: `${hType.replace(/_/g, ' ')} @ ${posM}m`,
          titleEn: `${hType.replace(/_/g, ' ')} ahead`,
          titleTa: 'முன்னால் சாலை அபாயம் உள்ளது.',
          coordinates: pt,
          distanceAlongRouteM: posM,
          entryDistanceM: Math.max(120, posM - radM),
          exitDistanceM: Math.min(maxRouteM, posM + radM),
          lateralOffsetM: Math.round(rng.uniform(2, 18)),
          relevantDirection: 'FORWARD',
          verificationStatus: HAZARD_PROVENANCE.SIMULATED_HAZARD,
          referenceMinLeadM: independentReferenceMinLeadM({ speedKmh: baseSpeedKmh, hazardCategory: hType, isWet: isRain })
        });
      }
      // Inject an opposite-carriageway distractor hazard on 30% of journeys (MUST NOT trigger alert!)
      if (j % 3 === 1) {
        const oppPosM = Math.round(usableStartM + (usableEndM - usableStartM) * 0.5);
        const pt = turf.along(corridor.line, oppPosM / 1000, { units: 'kilometers' }).geometry.coordinates;
        hazards.push({
          hazardId: `${journeyId}-OPP-1`,
          hazardType: 'SCHOOL_PROXIMITY',
          hazardCategory: 'SCHOOL_PROXIMITY',
          name: 'Opposite Carriageway School Distractor',
          coordinates: pt,
          distanceAlongRouteM: oppPosM,
          entryDistanceM: oppPosM - 60,
          exitDistanceM: oppPosM + 60,
          lateralOffsetM: 12,
          relevantDirection: 'OPPOSITE',
          verificationStatus: HAZARD_PROVENANCE.SIMULATED_HAZARD
        });
      }
    }

    // Generate physically consistent GPS trajectory covering the full drivenSpanM
    const maxFixes = Math.min(320, Math.ceil(drivenSpanM / stepM) + 2);
    const trace = [];
    let curM = 40;
    let curTs = baseEpoch + j * 600000;

    for (let k = 0; k < maxFixes && curM <= drivenSpanM; k++) {
      const alongKm = curM / 1000;
      const basePt = turf.along(corridor.line, alongKm, { units: 'kilometers' }).geometry.coordinates;
      const aheadPt = turf.along(corridor.line, Math.min(corridor.totalKm, alongKm + 0.03), { units: 'kilometers' }).geometry.coordinates;
      const bearingDeg = (turf.bearing(turf.point(basePt), turf.point(aheadPt)) + 360) % 360;

      // Controlled stress injections (low accuracy, parallel ambiguity, flyover crossing, GPS signal loss, off-route)
      let accM = roundTo(rng.uniform(5, 18), 1);
      let latOffM = roundTo(rng.uniform(-4, 4), 1);
      let useParallel = false;
      let useFlyoverCross = false;
      let signalLost = false;
      let expectedMatchStatus = MATCH_STATUS.MATCHED;

      if (k === 18 && j % 4 === 1) {
        // Degraded GPS accuracy injection
        accM = roundTo(rng.uniform(65, 95), 1);
        expectedMatchStatus = MATCH_STATUS.LOW_CONFIDENCE;
      } else if (k === 32 && j % 4 === 2) {
        // Parallel service road ambiguity injection
        latOffM = 8;
        useParallel = true;
        expectedMatchStatus = MATCH_STATUS.AMBIGUOUS;
      } else if (k === 42 && j % 5 === 3) {
        // Flyover cross-road underpass — heading aligns with highway so MUST stay MATCHED!
        latOffM = 1;
        useFlyoverCross = true;
        expectedMatchStatus = MATCH_STATUS.MATCHED;
      } else if (k === 52 && j % 6 === 4) {
        // Temporary GPS signal loss
        signalLost = true;
        expectedMatchStatus = MATCH_STATUS.GPS_UNAVAILABLE;
      } else if ((k === 60 || k === 61) && j % 8 === 5) {
        // Sustained off-route deviation (>100m)
        latOffM = 115;
        expectedMatchStatus = MATCH_STATUS.OFF_ROUTE;
      }

      const finalCoord =
        !signalLost && Math.abs(latOffM) > 0.2
          ? turf.destination(turf.point(basePt), Math.abs(latOffM) / 1000, latOffM >= 0 ? (bearingDeg + 90) % 360 : (bearingDeg + 270) % 360, { units: 'kilometers' }).geometry.coordinates
          : basePt;

      // Realistic slight speed variation (+/- 4 km/h)
      const instSpeedKmh = roundTo(Math.max(20, baseSpeedKmh + rng.uniform(-3.5, 3.5)), 1);

      trace.push({
        stepIndex: k,
        latitude: signalLost ? null : roundTo(finalCoord[1], 6),
        longitude: signalLost ? null : roundTo(finalCoord[0], 6),
        timestampMs: curTs,
        receivedAtMs: curTs + networkDelayMs,
        accuracyMetres: accM,
        speedKmh: signalLost ? null : instSpeedKmh,
        headingDeg: signalLost ? null : roundTo(bearingDeg, 1),
        signalLost,
        trueDistAlongRouteM: Math.round(curM),
        expectedMatchStatus,
        useParallel,
        useFlyoverCross
      });

      curM += stepM;
      // Physically consistent timestamp increment for actual step distance & speed
      const actualDtMs = Math.max(500, Math.round((stepM / Math.max(5, instSpeedKmh / 3.6)) * 1000));
      curTs += actualDtMs;
    }

    journeys.push({
      journeyId,
      splitName,
      corridorCode: corridor.code,
      roadClass: corridor.roadClass,
      vehicleCategory,
      baseSpeedKmh,
      samplingSec,
      solarCondition,
      weather,
      missingEvidence,
      isNegativeZeroHazard,
      networkDelayMs,
      corridor,
      hazards,
      trace
    });
  }

  return journeys;
}

/**
 * Evaluates all 4 warning engines + 3 map matchers on a split of journeys and computes
 * journey-clustered 95% bootstrap confidence intervals, latency P50/P95/P99, fatigue metrics,
 * and stratified breakdowns (by hazard category, speed band, GPS accuracy, sampling interval, road type).
 */
function evaluateSplit(journeys, splitName) {
  const engines = {
    baselineA_fixed150m: createEngineAccumulator('BASELINE_A_FIXED_150M'),
    baselineB_phase3: createEngineAccumulator('BASELINE_B_PHASE3'),
    baselineC_timeToHazard12s: createEngineAccumulator('BASELINE_C_TTH_12S'),
    proposed_phase35: createEngineAccumulator('PROPOSED_PHASE35_ADAPTIVE')
  };

  const matchers = {
    nearestRoadOnly: createMatcherAccumulator('NEAREST_ROAD_ONLY'),
    phase3Matcher: createMatcherAccumulator('PHASE3_MATCHER'),
    phase35Matcher: createMatcherAccumulator('PHASE35_MATCHER')
  };

  let totalGpsFixes = 0;
  let totalForwardHazards = 0;
  const byHazardCategory = {};
  const bySpeedBand = {};
  const bySamplingInterval = {};
  const byRoadType = {};

  for (const jrn of journeys) {
    totalGpsFixes += jrn.trace.length;
    const forwardHazards = jrn.hazards.filter((h) => h.relevantDirection !== 'OPPOSITE');
    totalForwardHazards += forwardHazards.length;

    const speedBand = jrn.baseSpeedKmh < 55 ? '35-54_KMH' : jrn.baseSpeedKmh < 75 ? '55-74_KMH' : '75-95_KMH';
    const sampBand = `${jrn.samplingSec}s`;

    // Track per-journey per-hazard first warning distance for every engine
    const initHzTracker = () =>
      Object.fromEntries(
        forwardHazards.map((h) => [
          h.hazardId,
          { hazard: h, firstWarnDistToEntryM: null, firstWarnTimeSec: null, alertCount: 0 }
        ])
      );

    const trA = initHzTracker();
    const trB = initHzTracker();
    const trC = initHzTracker();
    const trP = initHzTracker();

    let prevP3 = null;
    let prevP35 = null;
    let lifecycleP3 = {};
    let lifecycleP35 = {};
    let lastA = {};
    let lastC = {};
    let jAlertsA = 0, jAlertsB = 0, jAlertsC = 0, jAlertsP = 0;
    let jFalseA = 0, jFalseB = 0, jFalseC = 0, jFalseP = 0;

    let jP35RecoveryFixes = [];
    let awaitingRecovery = false;

    for (const pt of jrn.trace) {
      const parallelCands = pt.useParallel
        ? [jrn.corridor.parallelServiceRoad]
        : pt.useFlyoverCross
          ? [jrn.corridor.flyoverCrossRoad]
          : [];

      // --- Map Matcher 1: Nearest Road Only ---
      const tn0 = performance.now();
      const mNearest = pt.signalLost
        ? { matchStatus: MATCH_STATUS.GPS_UNAVAILABLE, abstained: true }
        : nearestRoadBaselineMatcher({
            latitude: pt.latitude,
            longitude: pt.longitude,
            routeCoordinates: jrn.corridor.coords,
            safetySegments: jrn.corridor.segments,
            parallelRoadCandidates: parallelCands
          });
      recordMatcherStep(matchers.nearestRoadOnly, pt, mNearest, performance.now() - tn0, jrn.journeyId);

      // --- Map Matcher 2: Phase 3 Matcher (no flyover cross-road rejection, no bounded latency compensation) ---
      const tp30 = performance.now();
      const p3Cands = pt.useFlyoverCross
        ? [{ ...jrn.corridor.flyoverCrossRoad, isCrossRoadOrUnderpass: false }]
        : parallelCands;
      const mP3 = matchGpsUpdateToRoute({
        latitude: pt.latitude,
        longitude: pt.longitude,
        accuracyMetres: pt.accuracyMetres,
        timestampMs: pt.timestampMs,
        speedKmh: pt.speedKmh,
        headingDeg: pt.headingDeg,
        signalLost: pt.signalLost,
        isReplayMode: true,
        previousMatch: prevP3,
        routeCoordinates: jrn.corridor.coords,
        totalRouteDistanceM: jrn.corridor.totalM,
        safetySegments: jrn.corridor.segments,
        parallelRoadCandidates: p3Cands
      });
      recordMatcherStep(matchers.phase3Matcher, pt, mP3, performance.now() - tp30, jrn.journeyId);
      if (mP3.accepted && !pt.signalLost) {
        prevP3 = {
          latitude: pt.latitude,
          longitude: pt.longitude,
          timestampMs: pt.timestampMs,
          matchStatus: mP3.matchStatus,
          confidence: mP3.confidence,
          snappedCoordinate: mP3.snappedCoordinate,
          distanceAlongRouteM: mP3.rawDistanceAlongRouteM ?? mP3.distanceAlongRouteM,
          lateralDeviationM: mP3.lateralDeviationM,
          matchedSegmentIndex: mP3.matchedSegmentIndex,
          matchedSegmentCode: mP3.matchedSegmentCode,
          matchedRoad: mP3.matchedRoad,
          headingDeg: pt.headingDeg
        };
      }

      // --- Map Matcher 3: Phase 3.5 Matcher (with flyover guard, curvature tolerance & bounded latency compensation) ---
      const tp350 = performance.now();
      const mP35 = matchGpsUpdateToRoute({
        latitude: pt.latitude,
        longitude: pt.longitude,
        accuracyMetres: pt.accuracyMetres,
        timestampMs: pt.timestampMs,
        receivedAtMs: pt.receivedAtMs,
        speedKmh: pt.speedKmh,
        headingDeg: pt.headingDeg,
        signalLost: pt.signalLost,
        isReplayMode: true,
        previousMatch: prevP35,
        routeCoordinates: jrn.corridor.coords,
        totalRouteDistanceM: jrn.corridor.totalM,
        safetySegments: jrn.corridor.segments,
        parallelRoadCandidates: parallelCands
      });
      const p35MatchElapsed = performance.now() - tp350;
      recordMatcherStep(matchers.phase35Matcher, pt, mP35, p35MatchElapsed, jrn.journeyId);

      if (pt.signalLost || pt.expectedMatchStatus === MATCH_STATUS.LOW_CONFIDENCE) {
        awaitingRecovery = true;
      } else if (awaitingRecovery && mP35.matchStatus === MATCH_STATUS.MATCHED) {
        jP35RecoveryFixes.push(1);
        awaitingRecovery = false;
      }

      if (mP35.accepted && !pt.signalLost) {
        prevP35 = {
          latitude: pt.latitude,
          longitude: pt.longitude,
          timestampMs: pt.timestampMs,
          matchStatus: mP35.matchStatus,
          confidence: mP35.confidence,
          snappedCoordinate: mP35.snappedCoordinate,
          distanceAlongRouteM: mP35.distanceAlongRouteM,
          lateralDeviationM: mP35.lateralDeviationM,
          matchedSegmentIndex: mP35.matchedSegmentIndex,
          matchedSegmentCode: mP35.matchedSegmentCode,
          matchedRoad: mP35.matchedRoad,
          gpsSamplingIntervalSec: mP35.gpsSamplingIntervalSec,
          headingDeg: pt.headingDeg
        };
      }

      if (pt.signalLost) continue;
      const curSpeedKmh = pt.speedKmh ?? jrn.baseSpeedKmh;
      const vMs = Math.max(3, curSpeedKmh / 3.6);

      // --- Warning Engine A: Fixed 150m ---
      const tA0 = performance.now();
      const hitsA = jrn.hazards.filter((h) => {
        const d = h.entryDistanceM - pt.trueDistAlongRouteM;
        return d >= 0 && d <= 150;
      });
      for (const h of hitsA) {
        if (h.relevantDirection === 'OPPOSITE') {
          jFalseA += 1;
          jAlertsA += 1;
        } else if (pt.timestampMs - Number(lastA[h.hazardId] || 0) >= 35000) {
          lastA[h.hazardId] = pt.timestampMs;
          jAlertsA += 1;
          const rec = trA[h.hazardId];
          if (rec) {
            rec.alertCount += 1;
            if (rec.firstWarnDistToEntryM == null) {
              rec.firstWarnDistToEntryM = Math.max(0, h.entryDistanceM - pt.trueDistAlongRouteM);
              rec.firstWarnTimeSec = roundTo(rec.firstWarnDistToEntryM / vMs, 1);
            }
          }
        }
      }
      engines.baselineA_fixed150m.latenciesMs.push(performance.now() - tA0);

      // --- Warning Engine C: Simple Time-to-Hazard (12 s) ---
      const tC0 = performance.now();
      const tthDistM = vMs * 12;
      const hitsC = jrn.hazards.filter((h) => {
        const d = h.entryDistanceM - pt.trueDistAlongRouteM;
        return d >= 0 && d <= tthDistM;
      });
      for (const h of hitsC) {
        if (h.relevantDirection === 'OPPOSITE') {
          jFalseC += 1;
          jAlertsC += 1;
        } else if (pt.timestampMs - Number(lastC[h.hazardId] || 0) >= 35000) {
          lastC[h.hazardId] = pt.timestampMs;
          jAlertsC += 1;
          const rec = trC[h.hazardId];
          if (rec) {
            rec.alertCount += 1;
            if (rec.firstWarnDistToEntryM == null) {
              rec.firstWarnDistToEntryM = Math.max(0, h.entryDistanceM - pt.trueDistAlongRouteM);
              rec.firstWarnTimeSec = roundTo(rec.firstWarnDistToEntryM / vMs, 1);
            }
          }
        }
      }
      engines.baselineC_timeToHazard12s.latenciesMs.push(performance.now() - tC0);

      // --- Warning Engine B: Previous Phase 3 (current open-road benchmark 65 km/h, no per-hazard adaptive lookahead, no GPS-interval comp) ---
      const tB0 = performance.now();
      const p3DistM = mP3.rawDistanceAlongRouteM ?? mP3.distanceAlongRouteM ?? pt.trueDistAlongRouteM;
      const p3V0 = curSpeedKmh / 3.6;
      const p3SsdBrake = (p3V0 * p3V0) / (2 * 9.81 * (jrn.weather.rainMm > 0.3 ? 0.25 : 0.35));
      const p3LegacyLookAhead = Math.max(300, Math.min(750, Math.round(p3V0 * 2.5 + p3SsdBrake + 45)));
      const p3Hz = anticipateUpcomingRouteHazards({
        hazards: jrn.hazards,
        distanceAlongRouteM: p3DistM,
        currentSpeedKmh: curSpeedKmh,
        lookAheadMetres: p3LegacyLookAhead,
        useAdaptivePerHazardLookahead: false,
        isSimulatedRoute: true
      });
      const p3Alert = evaluatePrioritisedAlertsAndVoice({
        upcomingHazards: p3Hz,
        matchResult: mP3,
        daylightCondition: 'DAYTIME', // isolate hazard warning evaluation
        weather: null,
        routeVersion: 1,
        nowMs: pt.timestampMs,
        alertLifecycleMap: lifecycleP3
      });
      lifecycleP3 = p3Alert.updatedLifecycleMap;
      for (const al of p3Alert.activeAlerts) {
        if (String(al.alertId).startsWith('SYS_')) continue;
        jAlertsB += 1;
        for (const hid of al.groupedHazardIds || []) {
          const rec = trB[hid];
          if (rec) {
            rec.alertCount += 1;
            if (rec.firstWarnDistToEntryM == null) {
              rec.firstWarnDistToEntryM = Math.max(0, rec.hazard.entryDistanceM - pt.trueDistAlongRouteM);
              rec.firstWarnTimeSec = roundTo(rec.firstWarnDistToEntryM / vMs, 1);
            }
          } else {
            jFalseB += 1;
          }
        }
      }
      engines.baselineB_phase3.latenciesMs.push(performance.now() - tB0);

      // --- Warning Engine D: Proposed Phase 3.5 Adaptive Engine ---
      const tP0 = performance.now();
      const p35DistM = mP35.distanceAlongRouteM ?? pt.trueDistAlongRouteM;
      const p35Hz = anticipateUpcomingRouteHazards({
        hazards: jrn.hazards,
        distanceAlongRouteM: p35DistM,
        currentSpeedKmh: curSpeedKmh,
        lookAheadMetres: null,
        useAdaptivePerHazardLookahead: true,
        vehicleCategory: jrn.vehicleCategory,
        surfaceCondition: jrn.weather.rainMm > 0.3 ? 'WET_ASPHALT' : 'DRY_ASPHALT',
        gpsAccuracyMetres: pt.accuracyMetres,
        gpsSamplingIntervalSec: mP35.gpsSamplingIntervalSec ?? jrn.samplingSec,
        daylightCondition: jrn.solarCondition,
        weather: jrn.weather,
        isSimulatedRoute: true
      });
      const p35Alert = evaluatePrioritisedAlertsAndVoice({
        upcomingHazards: p35Hz,
        matchResult: mP35,
        daylightCondition: 'DAYTIME',
        weather: null,
        routeVersion: 1,
        nowMs: pt.timestampMs,
        alertLifecycleMap: lifecycleP35
      });
      lifecycleP35 = p35Alert.updatedLifecycleMap;
      for (const al of p35Alert.activeAlerts) {
        if (String(al.alertId).startsWith('SYS_')) continue;
        jAlertsP += 1;
        for (const hid of al.groupedHazardIds || []) {
          const rec = trP[hid];
          if (rec) {
            rec.alertCount += 1;
            if (rec.firstWarnDistToEntryM == null) {
              rec.firstWarnDistToEntryM = Math.max(0, rec.hazard.entryDistanceM - pt.trueDistAlongRouteM);
              rec.firstWarnTimeSec = roundTo(rec.firstWarnDistToEntryM / vMs, 1);
            }
          } else {
            jFalseP += 1;
          }
        }
      }
      engines.proposed_phase35.latenciesMs.push(performance.now() - tP0 + p35MatchElapsed);
    }

    // Score every independent hazard encounter for this journey
    const jDistKm = Math.max(0.5, (jrn.trace[jrn.trace.length - 1]?.trueDistAlongRouteM || 1000) / 1000);
    const finalizeJourney = (acc, tracker, jAlerts, jFalse, collectStrat = false) => {
      acc.journeyCount += 1;
      acc.totalDistanceKm += jDistKm;
      acc.totalAlerts += jAlerts;
      acc.falseWarnings += jFalse;

      for (const rec of Object.values(tracker)) {
        acc.eligibleHazards += 1;
        const reqM = rec.hazard.referenceMinLeadM;
        let outcome = 'MISSED';
        if (rec.firstWarnDistToEntryM == null) {
          acc.missed += 1;
          acc.adequacyPerEncounter.push(0);
        } else if (rec.firstWarnTimeSec > 35 || rec.firstWarnDistToEntryM > 900) {
          acc.excessivelyEarly += 1;
          acc.detected += 1;
          acc.adequacyPerEncounter.push(0);
          outcome = 'EXCESSIVELY_EARLY';
        } else if (rec.firstWarnDistToEntryM >= reqM) {
          acc.adequate += 1;
          acc.detected += 1;
          acc.adequacyPerEncounter.push(1);
          outcome = 'ADEQUATE';
        } else {
          acc.late += 1;
          acc.detected += 1;
          acc.adequacyPerEncounter.push(0);
          outcome = 'LATE';
        }
        acc.encounterJourneyIds.push(jrn.journeyId);
        if (rec.alertCount > 1) acc.duplicateWarnings += rec.alertCount - 1;
        if (rec.firstWarnDistToEntryM != null) acc.leadDistancesM.push(rec.firstWarnDistToEntryM);
        if (rec.firstWarnTimeSec != null) acc.leadTimesSec.push(rec.firstWarnTimeSec);

        if (collectStrat) {
          const bump = (bucket, key) => {
            if (!bucket[key]) bucket[key] = { eligible: 0, adequate: 0, late: 0, missed: 0, early: 0 };
            bucket[key].eligible += 1;
            if (outcome === 'ADEQUATE') bucket[key].adequate += 1;
            else if (outcome === 'LATE') bucket[key].late += 1;
            else if (outcome === 'MISSED') bucket[key].missed += 1;
            else bucket[key].early += 1;
          };
          bump(byHazardCategory, rec.hazard.hazardCategory);
          bump(bySpeedBand, speedBand);
          bump(bySamplingInterval, sampBand);
          bump(byRoadType, jrn.roadClass);
        }
      }
    };

    finalizeJourney(engines.baselineA_fixed150m, trA, jAlertsA, jFalseA, false);
    finalizeJourney(engines.baselineB_phase3, trB, jAlertsB, jFalseB, false);
    finalizeJourney(engines.baselineC_timeToHazard12s, trC, jAlertsC, jFalseC, false);
    finalizeJourney(engines.proposed_phase35, trP, jAlertsP, jFalseP, true);
    matchers.phase35Matcher.recoveryFixes.push(...jP35RecoveryFixes);
  }

  const formatStrat = (obj) =>
    Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [
        k,
        {
          ...v,
          leadTimeAdequacyRate: v.eligible > 0 ? roundTo(v.adequate / v.eligible, 4) : null
        }
      ])
    );

  return {
    splitName,
    independentJourneys: journeys.length,
    totalGpsFixes,
    independentHazardEncounters: totalForwardHazards,
    warningEngines: {
      baselineA_fixed150m: summarizeEngine(engines.baselineA_fixed150m),
      baselineB_phase3: summarizeEngine(engines.baselineB_phase3),
      baselineC_timeToHazard12s: summarizeEngine(engines.baselineC_timeToHazard12s),
      proposed_phase35: summarizeEngine(engines.proposed_phase35)
    },
    mapMatchers: {
      nearestRoadOnly: summarizeMatcher(matchers.nearestRoadOnly),
      phase3Matcher: summarizeMatcher(matchers.phase3Matcher),
      phase35Matcher: summarizeMatcher(matchers.phase35Matcher)
    },
    proposedStratifiedBreakdown: {
      byHazardCategory: formatStrat(byHazardCategory),
      bySpeedBand: formatStrat(bySpeedBand),
      bySamplingInterval: formatStrat(bySamplingInterval),
      byRoadType: formatStrat(byRoadType)
    }
  };
}

function createEngineAccumulator(name) {
  return {
    name,
    journeyCount: 0,
    totalDistanceKm: 0,
    eligibleHazards: 0,
    adequate: 0,
    late: 0,
    missed: 0,
    excessivelyEarly: 0,
    detected: 0,
    falseWarnings: 0,
    duplicateWarnings: 0,
    totalAlerts: 0,
    adequacyPerEncounter: [],
    encounterJourneyIds: [],
    leadDistancesM: [],
    leadTimesSec: [],
    latenciesMs: []
  };
}

function summarizeEngine(acc) {
  const n = acc.eligibleHazards;
  const tp = acc.adequate;
  const fp = acc.falseWarnings + acc.excessivelyEarly;
  const fn = acc.late + acc.missed;
  const precision = tp + fp > 0 ? roundTo(tp / (tp + fp), 4) : null;
  const recall = tp + fn > 0 ? roundTo(tp / (tp + fn), 4) : null;
  const f1 = precision != null && recall != null && precision + recall > 0 ? roundTo((2 * precision * recall) / (precision + recall), 4) : null;

  // Journey-clustered bootstrap 95% CI on hazard lead-time adequacy (treats same-journey events as correlated!)
  const boot = computeBootstrapCI(acc.adequacyPerEncounter, {
    groupIds: acc.encounterJourneyIds,
    resamples: 400,
    seed: 2027,
    decimals: 4
  });

  const sortedLat = [...acc.latenciesMs].sort((a, b) => a - b);
  const latSummary = {
    medianMs: sortedLat.length ? roundTo(quantileSorted(sortedLat, 0.5), 3) : null,
    p95Ms: sortedLat.length ? roundTo(quantileSorted(sortedLat, 0.95), 3) : null,
    p99Ms: sortedLat.length ? roundTo(quantileSorted(sortedLat, 0.99), 3) : null
  };

  const leadDistStats = computeStatisticalSummary(acc.leadDistancesM, { decimals: 1 });
  const leadTimeStats = computeStatisticalSummary(acc.leadTimesSec, { decimals: 2 });

  return {
    name: acc.name,
    eligibleHazards: n,
    warningLeadTimeAdequacyRate: n > 0 ? roundTo(acc.adequate / n, 4) : null,
    adequacyClusterBootstrap95CI: boot.ci,
    adequateCount: acc.adequate,
    lateWarningRate: n > 0 ? roundTo(acc.late / n, 4) : null,
    missedWarningRate: n > 0 ? roundTo(acc.missed / n, 4) : null,
    excessivelyEarlyRate: n > 0 ? roundTo(acc.excessivelyEarly / n, 4) : null,
    hazardDetectionCoverage: n > 0 ? roundTo(acc.detected / n, 4) : null,
    falseWarnings: acc.falseWarnings,
    duplicateWarnings: acc.duplicateWarnings,
    precision,
    recall,
    f1Score: f1,
    alertsPerKm: acc.totalDistanceKm > 0 ? roundTo(acc.totalAlerts / acc.totalDistanceKm, 2) : null,
    medianLeadDistanceM: leadDistStats.median,
    medianLeadTimeSec: leadTimeStats.median,
    latency: latSummary
  };
}

function createMatcherAccumulator(name) {
  return {
    name,
    totalFixes: 0,
    correctMatches: 0,
    incorrectMatches: 0,
    abstentions: 0,
    confidentFixes: 0,
    confidentCorrect: 0,
    parallelChecks: 0,
    parallelFalseSnaps: 0,
    flyoverChecks: 0,
    flyoverCorrect: 0,
    latenciesMs: [],
    recoveryFixes: []
  };
}

function recordMatcherStep(acc, pt, res, elapsedMs, _jId) {
  acc.totalFixes += 1;
  acc.latenciesMs.push(elapsedMs);
  const abstained = Boolean(res.abstained || [MATCH_STATUS.LOW_CONFIDENCE, MATCH_STATUS.AMBIGUOUS, MATCH_STATUS.GPS_UNAVAILABLE, MATCH_STATUS.STALE_LOCATION].includes(res.matchStatus));
  if (abstained) acc.abstentions += 1;
  else {
    acc.confidentFixes += 1;
    if (res.matchStatus === pt.expectedMatchStatus) acc.confidentCorrect += 1;
  }

  if (res.matchStatus === pt.expectedMatchStatus) acc.correctMatches += 1;
  else acc.incorrectMatches += 1;

  if (pt.useParallel) {
    acc.parallelChecks += 1;
    if (res.matchStatus !== MATCH_STATUS.AMBIGUOUS) acc.parallelFalseSnaps += 1;
  }
  if (pt.useFlyoverCross) {
    acc.flyoverChecks += 1;
    if (res.matchStatus === MATCH_STATUS.MATCHED) acc.flyoverCorrect += 1;
  }
}

function summarizeMatcher(acc) {
  const n = acc.totalFixes;
  const sortedLat = [...acc.latenciesMs].sort((a, b) => a - b);
  return {
    name: acc.name,
    totalFixes: n,
    overallExactStatusAccuracy: n > 0 ? roundTo(acc.correctMatches / n, 4) : null,
    correctMatches: acc.correctMatches,
    incorrectMatches: acc.incorrectMatches,
    abstentions: acc.abstentions,
    confidentMatchCoverage: n > 0 ? roundTo(acc.confidentFixes / n, 4) : null,
    accuracyWhenConfident: acc.confidentFixes > 0 ? roundTo(acc.confidentCorrect / acc.confidentFixes, 4) : null,
    parallelRoadFalseMatchRate: acc.parallelChecks > 0 ? roundTo(acc.parallelFalseSnaps / acc.parallelChecks, 4) : null,
    flyoverContinuityAccuracy: acc.flyoverChecks > 0 ? roundTo(acc.flyoverCorrect / acc.flyoverChecks, 4) : null,
    meanRecoveryFixesAfterOutage: acc.recoveryFixes.length > 0 ? roundTo(acc.recoveryFixes.reduce((a, b) => a + b, 0) / acc.recoveryFixes.length, 2) : null,
    latency: {
      medianMs: sortedLat.length ? roundTo(quantileSorted(sortedLat, 0.5), 3) : null,
      p95Ms: sortedLat.length ? roundTo(quantileSorted(sortedLat, 0.95), 3) : null,
      p99Ms: sortedLat.length ? roundTo(quantileSorted(sortedLat, 0.99), 3) : null
    }
  };
}

/**
 * Executes the complete 120-journey / 10,000+ GPS fix / 200+ hazard encounter Phase 3.5 benchmark
 * across Development (60), Regression (20), and Frozen Unseen Holdout (40) splits.
 */
export function runPhase35StressBenchmark({
  devCount = 60,
  regCount = 20,
  holdoutCount = 40
} = {}) {
  const startedMs = performance.now();
  const memStart = process.memoryUsage().heapUsed;

  const devJourneys = generateStressSplitJourneys({ splitName: 'development', journeyCount: devCount, seed: 2027035 });
  const regJourneys = generateStressSplitJourneys({ splitName: 'regression', journeyCount: regCount, seed: 2027099 });
  const holdoutJourneys = generateStressSplitJourneys({ splitName: 'holdout', journeyCount: holdoutCount, seed: 99202735 });

  const devResult = evaluateSplit(devJourneys, 'development');
  const regResult = evaluateSplit(regJourneys, 'regression');
  const holdoutResult = evaluateSplit(holdoutJourneys, 'holdout');
  const allResult = evaluateSplit([...devJourneys, ...regJourneys, ...holdoutJourneys], 'all_combined');

  const memEnd = process.memoryUsage().heapUsed;

  return {
    benchmarkVersion: STRESS_BENCHMARK_VERSION,
    executedAt: new Date().toISOString(),
    evaluationClassification: 'SIMULATED_ENGINEERING_STRESS_TEST',
    isEmpiricalFieldValidation: false,
    realWorldEmpiricalValidationStatus: 'NOT_EVALUATED_REQUIRES_PHYSICAL_FIELD_TRIALS',
    seeds: { development: 2027035, regression: 2027099, frozenHoldout: 99202735 },
    totals: {
      distinctSimulatedJourneys: allResult.independentJourneys,
      evaluatedGpsFixes: allResult.totalGpsFixes,
      independentHazardEncounters: allResult.independentHazardEncounters
    },
    runtimeMs: roundTo(performance.now() - startedMs, 1),
    memoryDeltaMb: roundTo((memEnd - memStart) / 1048576, 2),
    splits: {
      development: devResult,
      regression: regResult,
      frozenHoldout: holdoutResult,
      combined: allResult
    },
    scientificNotice:
      'Repeated GPS fixes within each simulated journey are treated as correlated observations (journey-clustered 95% bootstrap CIs). Frozen holdout journeys (seed 99202735) were generated independently and never tuned against. Results measure software/algorithmic reliability under controlled simulation — NOT physical Tamil Nadu highway validation.'
  };
}
