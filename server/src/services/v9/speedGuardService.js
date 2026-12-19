import * as turf from '@turf/turf';
import {
  VirtualSpeedCheckpoint,
  SpeedComplianceObservation,
  SpeedComplianceStatistics,
  EnforcementPlan,
  GPSObservation,
  GPSJourney,
  RoadSegment,
  TransitionZone,
  HistoricalCrashRecord
} from '../../models/index.js';
import { clamp, roundTo } from '../../utils/stats.js';

/**
 * MODULE 3 — SPEEDGUARD (PS1 Focus Area 3: Low-Cost Enforcement & Voluntary ISA)
 *
 * Implements:
 *  8.2 Cooldown-gated Speed Compliance Alerts (POSTED_LIMIT_EXCEEDED vs ADVISORY_BENCHMARK_EXCEEDED vs POSTED_LIMIT_UNKNOWN)
 *  8.3 Virtual Average-Speed Checkpoints (distance / elapsed time + route/gap/accuracy quality gate)
 *  8.4 Speed-sensitive advance rural hazard warning timing
 *  8.5 Independent-journey Speed Compliance Analytics (preventing single-vehicle ping inflation)
 *  8.7 Enforcement Resource Optimiser vs 3 Baselines (Highest Speeding, Highest Infra Risk, Uniform)
 *  8.8 Offline Rural Corridor Safety Package builder (OSM + benchmarks + verified limits only)
 *  8.9 Before-and-after compliance comparison
 */

export function evaluateSpeedComplianceAlert({
  currentSpeedKmh,
  gpsAccuracyMetres = 15,
  matchStatus = 'MATCHED',
  verifiedPostedLimitKmh = null,
  advisoryBenchmarkKmh = null,
  lastAlertTimestampMs = 0,
  nowMs = Date.now(),
  cooldownSeconds = 25
}) {
  if (
    currentSpeedKmh == null ||
    !Number.isFinite(Number(currentSpeedKmh)) ||
    Number(gpsAccuracyMetres) > 45 ||
    matchStatus === 'UNMATCHED' ||
    matchStatus === 'ROAD_MATCH_UNCERTAIN'
  ) {
    return {
      alertClass: 'SUPPRESSED_LOW_CONFIDENCE',
      audioCue: 'NONE',
      shouldNotifyDriver: false,
      reason: 'GPS speed unavailable, accuracy > 45m, or road matching uncertain — alert suppressed.'
    };
  }

  const speed = Number(currentSpeedKmh);
  const inCooldown = nowMs - Number(lastAlertTimestampMs || 0) < cooldownSeconds * 1000;

  if (verifiedPostedLimitKmh != null && speed > Number(verifiedPostedLimitKmh) + 2) {
    return {
      alertClass: 'POSTED_LIMIT_EXCEEDED',
      excessKmh: roundTo(speed - Number(verifiedPostedLimitKmh), 1),
      audioCue: inCooldown ? 'COOLDOWN_SUPPRESSED' : 'DOUBLE_CHIME_LIMIT',
      shouldNotifyDriver: !inCooldown,
      reason: `Valid GPS speed (${speed} km/h) exceeds verified posted limit (${verifiedPostedLimitKmh} km/h).`
    };
  }

  if (advisoryBenchmarkKmh != null && speed > Number(advisoryBenchmarkKmh) + 3) {
    return {
      alertClass: 'ADVISORY_BENCHMARK_EXCEEDED',
      excessKmh: roundTo(speed - Number(advisoryBenchmarkKmh), 1),
      audioCue: inCooldown ? 'COOLDOWN_SUPPRESSED' : 'GENTLE_SINGLE_TONE_ADVISORY',
      shouldNotifyDriver: !inCooldown,
      reason: `Speed (${speed} km/h) exceeds candidate Safe System advisory benchmark (${advisoryBenchmarkKmh} km/h).`
    };
  }

  if (verifiedPostedLimitKmh == null) {
    return {
      alertClass: 'POSTED_LIMIT_UNKNOWN',
      excessKmh: 0,
      audioCue: 'NONE',
      shouldNotifyDriver: false,
      reason: 'Posted legal speed limit is unverified/unknown; operating within candidate advisory benchmark.'
    };
  }

  return {
    alertClass: 'COMPLIANT',
    excessKmh: 0,
    audioCue: 'NONE',
    shouldNotifyDriver: false,
    reason: 'Operating within verified posted speed limit and advisory safety benchmark.'
  };
}

/**
 * 8.4 Speed-Sensitive Warning Lead Distance
 * Uses perception-reaction (2.5s) + comfortable deceleration (1.8 m/s²) to target speed + 75m buffer.
 */
export function computeSpeedSensitiveWarningDistance({
  currentSpeedKmh = 65,
  targetAdvisorySpeedKmh = 35,
  reactionTimeSec = 2.5,
  comfortableDecelMs2 = 1.8
} = {}) {
  const v0 = Math.max(0, Number(currentSpeedKmh) || 0) / 3.6;
  const vt = Math.max(0, Number(targetAdvisorySpeedKmh) || 0) / 3.6;
  const reactM = v0 * reactionTimeSec;
  const decelM = v0 > vt ? (v0 * v0 - vt * vt) / (2 * comfortableDecelMs2) : 0;
  const recommendedWarningDistanceM = Math.round(clamp(reactM + decelM + 75, 140, 650));
  const leadTimeSeconds = v0 > 1 ? roundTo(recommendedWarningDistanceM / v0, 1) : null;

  return {
    recommendedWarningDistanceM,
    leadTimeSeconds,
    assumptions: {
      reactionTimeSec,
      comfortableDecelMs2,
      safetyBufferM: 75
    }
  };
}

/**
 * 8.3 Creates a connected Virtual Average-Speed Checkpoint Section along corridor segments.
 */
export async function createVirtualCheckpointSection({
  corridorId,
  name,
  entrySegmentCode,
  exitSegmentCode,
  direction = 'FORWARD',
  verifiedLimitOverrideKmh = null
}) {
  const segments = await RoadSegment.find({ corridorId }).sort({ sequenceIndex: 1 }).lean();
  if (!segments.length) throw new Error('No road segments found for corridor.');

  const iStart = segments.findIndex((s) => s.segmentCode === entrySegmentCode);
  const iEnd = segments.findIndex((s) => s.segmentCode === exitSegmentCode);
  if (iStart === -1 || iEnd === -1) {
    throw new Error('Entry or exit segment code not found in selected corridor.');
  }

  const slice =
    iStart <= iEnd
      ? segments.slice(iStart, iEnd + 1)
      : segments.slice(iEnd, iStart + 1).reverse();

  if (slice.length < 2) {
    throw new Error('Virtual checkpoint section must span at least 2 connected segments (>= 150m).');
  }

  const coords = [];
  let totalDistM = 0;
  const segmentLimits = [];

  for (const seg of slice) {
    totalDistM += seg.lengthMetres || 100;
    for (const c of seg.geometry?.coordinates || []) {
      const prev = coords[coords.length - 1];
      if (!prev || prev[0] !== c[0] || prev[1] !== c[1]) coords.push(c);
    }
    segmentLimits.push({
      segmentCode: seg.segmentCode,
      postedLimitKmh: verifiedLimitOverrideKmh ?? seg.infrastructure?.postedSpeedKmh ?? null,
      benchmarkKmh: seg.benchmark?.candidateBenchmarkKmh ?? 50
    });
  }

  const knownPosted = segmentLimits.map((s) => s.postedLimitKmh).filter((v) => v != null);
  const distinctPosted = Array.from(new Set(knownPosted));
  const isVariable = distinctPosted.length > 1 || (knownPosted.length > 0 && knownPosted.length < segmentLimits.length);
  const uniformVerifiedLimit =
    verifiedLimitOverrideKmh != null
      ? Number(verifiedLimitOverrideKmh)
      : !isVariable && distinctPosted.length === 1
        ? distinctPosted[0]
        : null;

  const minBenchmark = Math.min(...segmentLimits.map((s) => s.benchmarkKmh || 50));

  const doc = await VirtualSpeedCheckpoint.create({
    checkpointCode: `VCP-${Date.now().toString(36).toUpperCase()}`,
    name: name || `Rural Checkpoint (${entrySegmentCode} → ${exitSegmentCode})`,
    corridorId,
    entrySegmentCode,
    exitSegmentCode,
    coveredSegmentCodes: slice.map((s) => s.segmentCode),
    entryLocation: { type: 'Point', coordinates: coords[0] },
    exitLocation: { type: 'Point', coordinates: coords[coords.length - 1] },
    routeGeometry: { type: 'LineString', coordinates: coords },
    direction,
    sectionDistanceMetres: roundTo(totalDistM, 1),
    applicableVerifiedSpeedLimitKmh: uniformVerifiedLimit,
    candidateAdvisoryBenchmarkKmh: minBenchmark,
    isVariableLimitSection: isVariable,
    segmentLimits
  });

  return doc.toObject();
}

/**
 * 8.3 Evaluates a vehicle GPS trace across a Virtual Average-Speed Checkpoint.
 * Average speed = section distance / elapsed time, with strict route & GPS quality validation.
 */
export async function evaluateCheckpointTraversal({
  checkpointId,
  journeyId = `JRN-${Date.now().toString(36)}`,
  gpsPoints = [], // [{ latitude, longitude, timestamp, accuracyMetres, matchStatus }]
  provenanceMode = 'REAL_GPS',
  interventionEpoch = 'BEFORE'
}) {
  const cp = await VirtualSpeedCheckpoint.findById(checkpointId).lean();
  if (!cp) throw new Error('VirtualSpeedCheckpoint not found.');
  if (!Array.isArray(gpsPoints) || gpsPoints.length < 2) {
    throw new Error('At least 2 timestamped GPS observations are required.');
  }

  const routeLine = turf.lineString(cp.routeGeometry.coordinates);
  const entryPt = turf.point(cp.entryLocation.coordinates);
  const exitPt = turf.point(cp.exitLocation.coordinates);

  const rejectionFlags = [];
  let maxGapSec = 0;
  let maxLatDevM = 0;
  let worstAccM = 0;

  const sorted = [...gpsPoints].map((p) => ({
    ...p,
    tsMs: typeof p.timestamp === 'number' ? p.timestamp : new Date(p.timestamp).getTime()
  }));

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    if (!Number.isFinite(p.tsMs)) rejectionFlags.push('UNRELIABLE_TIMESTAMPS');
    if (i > 0) {
      const dtSec = (p.tsMs - sorted[i - 1].tsMs) / 1000;
      if (dtSec <= 0) rejectionFlags.push('NON_MONOTONIC_TIMESTAMPS');
      if (dtSec > maxGapSec) maxGapSec = dtSec;
    }
    const acc = Number(p.accuracyMetres ?? 15);
    if (acc > worstAccM) worstAccM = acc;
    if (p.matchStatus === 'ROAD_MATCH_UNCERTAIN') rejectionFlags.push('AMBIGUOUS_ROAD_MATCHING');

    const pt = turf.point([Number(p.longitude), Number(p.latitude)]);
    const devM = turf.pointToLineDistance(pt, routeLine, { units: 'kilometers' }) * 1000;
    if (devM > maxLatDevM) maxLatDevM = devM;
  }

  const firstPt = turf.point([Number(sorted[0].longitude), Number(sorted[0].latitude)]);
  const lastPt = turf.point([
    Number(sorted[sorted.length - 1].longitude),
    Number(sorted[sorted.length - 1].latitude)
  ]);
  const entryDistM = turf.distance(firstPt, entryPt, { units: 'kilometers' }) * 1000;
  const exitDistM = turf.distance(lastPt, exitPt, { units: 'kilometers' }) * 1000;
  const reversedStartAtExit = turf.distance(firstPt, exitPt, { units: 'kilometers' }) * 1000;
  const reversedEndAtEntry = turf.distance(lastPt, entryPt, { units: 'kilometers' }) * 1000;

  if (reversedStartAtExit <= 85 && reversedEndAtEntry <= 85 && entryDistM > 85) {
    rejectionFlags.push('WRONG_CROSSING_ORDER');
  } else if (entryDistM > 85 || exitDistM > 85) {
    rejectionFlags.push('INCOMPLETE_CHECKPOINT_CROSSING');
  }

  // Phase 5: Prevent duplicate crossing records for the same journey on the same checkpoint
  const dupCrossing = await SpeedComplianceObservation.findOne({
    checkpointId: cp._id,
    journeyId: String(journeyId),
    'qualityValidation.validForAnalytics': true
  }).lean();
  if (dupCrossing) rejectionFlags.push('DUPLICATE_CROSSING');
  if (maxGapSec > 35) rejectionFlags.push('EXCESSIVE_GPS_GAP');
  if (maxLatDevM > 70) rejectionFlags.push('ROUTE_DEVIATION');
  if (worstAccM > 55) rejectionFlags.push('INADEQUATE_LOCATION_ACCURACY');

  const elapsedSec = Math.max(0.1, (sorted[sorted.length - 1].tsMs - sorted[0].tsMs) / 1000);
  if (elapsedSec < 4) rejectionFlags.push('UNRELIABLE_TIMESTAMPS');

  const uniqueFlags = Array.from(new Set(rejectionFlags));
  const isValid = uniqueFlags.length === 0;
  const avgSpeedKmh = roundTo((cp.sectionDistanceMetres / elapsedSec) * 3.6, 1);

  let complianceStatus = 'REJECTED_QUALITY_GATE';
  if (isValid) {
    if (cp.isVariableLimitSection) {
      const harmonicBenchmark =
        cp.segmentLimits.reduce((a, s) => a + (s.postedLimitKmh || s.benchmarkKmh || 50), 0) /
        Math.max(1, cp.segmentLimits.length);
      complianceStatus =
        avgSpeedKmh > harmonicBenchmark ? 'VARIABLE_SECTION_ANALYSED' : 'COMPLIANT';
    } else if (cp.applicableVerifiedSpeedLimitKmh != null) {
      complianceStatus =
        avgSpeedKmh > cp.applicableVerifiedSpeedLimitKmh ? 'POSTED_LIMIT_EXCEEDED' : 'COMPLIANT';
    } else if (cp.candidateAdvisoryBenchmarkKmh != null && avgSpeedKmh > cp.candidateAdvisoryBenchmarkKmh) {
      complianceStatus = 'ADVISORY_BENCHMARK_EXCEEDED';
    } else {
      complianceStatus = 'POSTED_LIMIT_UNKNOWN';
    }
  }

  const obs = await SpeedComplianceObservation.create({
    checkpointId: cp._id,
    corridorId: cp.corridorId,
    journeyId,
    segmentCode: cp.entrySegmentCode,
    distanceTravelledMetres: cp.sectionDistanceMetres,
    elapsedTimeSeconds: roundTo(elapsedSec, 1),
    averageSpeedKmh: avgSpeedKmh,
    applicableVerifiedLimitKmh: cp.applicableVerifiedSpeedLimitKmh,
    advisoryBenchmarkKmh: cp.candidateAdvisoryBenchmarkKmh,
    complianceStatus,
    qualityValidation: {
      validForAnalytics: isValid,
      maxGpsGapSeconds: roundTo(maxGapSec, 1),
      maxLateralDeviationMetres: roundTo(maxLatDevM, 1),
      worstAccuracyMetres: roundTo(worstAccM, 1),
      rejectionFlags: uniqueFlags
    },
    interventionEpoch,
    provenanceMode
  });

  return obs.toObject();
}

/**
 * 8.5 Independent-Journey Speed Compliance Analytics (strictly separates REAL_GPS from SYNTHETIC_DEMO)
 */
export async function computeCorridorComplianceAnalytics(corridorId) {
  const segments = await RoadSegment.find({ corridorId }).sort({ sequenceIndex: 1 }).lean();
  const segCodes = segments.map((s) => s.segmentCode);

  const [realGpsObs, realCpObs, synthCount] = await Promise.all([
    GPSObservation.find({
      matchedSegmentCode: { $in: segCodes },
      provenanceMode: 'REAL_GPS',
      qualityStatus: 'VALID',
      speedKmh: { $ne: null }
    }).lean(),
    SpeedComplianceObservation.find({
      corridorId,
      provenanceMode: 'REAL_GPS',
      'qualityValidation.validForAnalytics': true
    }).lean(),
    GPSObservation.countDocuments({
      matchedSegmentCode: { $in: segCodes },
      provenanceMode: 'SYNTHETIC_DEMO'
    })
  ]);

  // Deduplicate by journeyId per segment so 1 vehicle's multiple pings = 1 journey mean speed on that segment
  const bySegJourney = new Map();
  for (const o of realGpsObs) {
    const key = `${o.matchedSegmentCode}::${o.journeyId}`;
    if (!bySegJourney.has(key)) {
      bySegJourney.set(key, { segCode: o.matchedSegmentCode, journeyId: String(o.journeyId), speeds: [] });
    }
    bySegJourney.get(key).speeds.push(Number(o.speedKmh));
  }

  const journeyMeansBySeg = new Map();
  const distinctCorridorJourneys = new Set();

  for (const item of bySegJourney.values()) {
    distinctCorridorJourneys.add(item.journeyId);
    const jMean = item.speeds.reduce((a, b) => a + b, 0) / item.speeds.length;
    if (!journeyMeansBySeg.has(item.segCode)) journeyMeansBySeg.set(item.segCode, []);
    journeyMeansBySeg.get(item.segCode).push(jMean);
  }
  for (const c of realCpObs) {
    distinctCorridorJourneys.add(String(c.journeyId));
  }

  const allJourneySpeeds = [];
  const segmentHeatmap = [];
  const recurringSpeedingLocations = [];

  for (const seg of segments) {
    const jSpeeds = (journeyMeansBySeg.get(seg.segmentCode) || []).sort((a, b) => a - b);
    allJourneySpeeds.push(...jSpeeds);
    const n = jSpeeds.length;
    const verifiedLim = seg.infrastructure?.postedSpeedKmh ?? null;
    const bench = seg.benchmark?.candidateBenchmarkKmh ?? 50;

    if (n < 3) {
      segmentHeatmap.push({
        segmentCode: seg.segmentCode,
        independentJourneyCount: n,
        sufficientCoverage: false,
        displayState: 'INSUFFICIENT_DATA_NEUTRAL',
        meanObservedSpeedKmh: n > 0 ? roundTo(jSpeeds.reduce((a, b) => a + b, 0) / n, 1) : null,
        v85ObservedSpeedKmh: null,
        pctExceedingBenchmark: null,
        note: n === 0 ? 'No consented REAL_GPS journeys recorded' : `Only ${n} independent journey(s); minimum 3 required`
      });
      continue;
    }

    const mean = roundTo(jSpeeds.reduce((a, b) => a + b, 0) / n, 1);
    const median = roundTo(jSpeeds[Math.floor(n / 2)], 1);
    const v85 = roundTo(jSpeeds[Math.min(n - 1, Math.floor(n * 0.85))], 1);
    const pctAboveBench = roundTo((jSpeeds.filter((v) => v > bench).length / n) * 100, 1);
    const pctAboveLim =
      verifiedLim != null
        ? roundTo((jSpeeds.filter((v) => v > verifiedLim).length / n) * 100, 1)
        : null;
    const recurring = pctAboveBench >= 50;
    if (recurring) recurringSpeedingLocations.push(seg.segmentCode);

    segmentHeatmap.push({
      segmentCode: seg.segmentCode,
      independentJourneyCount: n,
      sufficientCoverage: true,
      displayState: recurring ? 'RECURRING_SPEEDING_OBSERVED' : 'OBSERVED_WITHIN_BENCHMARK',
      meanObservedSpeedKmh: mean,
      medianObservedSpeedKmh: median,
      v85ObservedSpeedKmh: v85,
      pctExceedingVerifiedLimit: pctAboveLim,
      pctExceedingBenchmark: pctAboveBench,
      recurringSpeedingObserved: recurring
    });

    await SpeedComplianceStatistics.findOneAndUpdate(
      { segmentId: seg._id },
      {
        $set: {
          corridorId,
          segmentId: seg._id,
          segmentCode: seg.segmentCode,
          independentJourneyCount: n,
          meanObservedSpeedKmh: mean,
          medianObservedSpeedKmh: median,
          v85ObservedSpeedKmh: v85,
          pctJourneysExceedingVerifiedLimit: pctAboveLim,
          pctJourneysExceedingBenchmark: pctAboveBench,
          recurringSpeedingObserved: recurring,
          sufficientCoverage: true,
          coverageNote: `Computed from ${n} independent REAL_GPS journeys (participating volunteer sample only).`,
          lastObservedAt: new Date()
        }
      },
      { upsert: true }
    ).catch(() => {});
  }

  const sortedAll = [...allJourneySpeeds].sort((a, b) => a - b);
  const totalIndep = distinctCorridorJourneys.size;

  return {
    corridorId,
    independentJourneyCount: totalIndep,
    sufficientCorridorSample: totalIndep >= 3,
    syntheticObservationsExcluded: synthCount,
    meanObservedSpeedKmh:
      sortedAll.length >= 3
        ? roundTo(sortedAll.reduce((a, b) => a + b, 0) / sortedAll.length, 1)
        : null,
    medianObservedSpeedKmh:
      sortedAll.length >= 3 ? roundTo(sortedAll[Math.floor(sortedAll.length / 2)], 1) : null,
    v85ObservedSpeedKmh:
      sortedAll.length >= 3
        ? roundTo(sortedAll[Math.min(sortedAll.length - 1, Math.floor(sortedAll.length * 0.85))], 1)
        : null,
    checkpointTraversalsCount: realCpObs.length,
    pctCheckpointJourneysExceedingLimit:
      realCpObs.length >= 3
        ? roundTo(
            (realCpObs.filter((c) => c.complianceStatus === 'POSTED_LIMIT_EXCEEDED').length /
              realCpObs.length) *
              100,
            1
          )
        : null,
    recurringSpeedingLocations,
    samplingCoveragePct:
      segments.length > 0
        ? roundTo((segmentHeatmap.filter((s) => s.sufficientCoverage).length / segments.length) * 100, 1)
        : 0,
    populationCaveat:
      'Statistics reflect consenting smartphone participants only — NOT a random census of all rural highway traffic.',
    segmentHeatmap
  };
}

/**
 * 8.7 Enforcement & Safety Patrol Resource Optimiser vs 3 Baselines
 */
export async function optimiseEnforcementAllocation({
  corridorId,
  availableTeams = 3,
  availableHoursPerShift = 8
}) {
  const teams = clamp(Math.floor(Number(availableTeams) || 3), 1, 20);
  const hours = clamp(Number(availableHoursPerShift) || 8, 1, 24);

  const [segments, stats, crashes] = await Promise.all([
    RoadSegment.find({ corridorId }).sort({ sequenceIndex: 1 }).lean(),
    SpeedComplianceStatistics.find({ corridorId }).lean(),
    HistoricalCrashRecord.find({ corridorId, provenanceStatus: { $ne: 'SYNTHETIC_DEMO' } }).lean()
  ]);

  const statMap = new Map(stats.map((s) => [s.segmentCode, s]));
  const crashCountBySeg = new Map();
  for (const c of crashes) {
    if (c.segmentCode) crashCountBySeg.set(c.segmentCode, (crashCountBySeg.get(c.segmentCode) || 0) + 1);
  }

  const scored = segments.map((seg) => {
    const st = statMap.get(seg.segmentCode);
    const crashN = crashCountBySeg.get(seg.segmentCode) || 0;
    const comp = seg.quickSummary?.evidenceCompleteness ?? 0.4;
    const conf = seg.quickSummary?.confidenceScore ?? 0.4;
    const infraRisk = seg.quickSummary?.safetyPriorityScore ?? 35;
    const vru = seg.quickSummary?.vruRisk ?? 25;
    const exposure = seg.exposure?.relativeExposureIndex ?? 35;

    const speedingPct = st?.sufficientCoverage ? st.pctJourneysExceedingBenchmark || 0 : 0;
    const speedExcess =
      st?.sufficientCoverage && st.v85ObservedSpeedKmh != null
        ? Math.max(0, st.v85ObservedSpeedKmh - (seg.benchmark?.candidateBenchmarkKmh || 50))
        : Math.max(0, seg.mismatch?.operatingSpeedGapKmh || 0);

    // Transparent weighted priority formula
    const rawUtility =
      0.26 * speedingPct +
      0.20 * Math.min(100, speedExcess * 3.2) +
      0.24 * infraRisk +
      0.18 * vru +
      0.07 * exposure +
      0.05 * Math.min(100, crashN * 35);

    const confidenceWeightedUtility = roundTo(rawUtility * (0.55 + 0.45 * conf), 2);
    const actionMode =
      comp < 0.38 || (!st?.sufficientCoverage && seg.speedEstimate?.provenanceStatus === 'MISSING')
        ? 'TARGETED_SPEED_SURVEY_AND_VERIFICATION_FIRST'
        : 'MOBILE_ADVISORY_PATROL_AND_RADAR_CHECK';

    return {
      segmentCode: seg.segmentCode,
      chainageKm: `${seg.chainageStartKm}–${seg.chainageEndKm}`,
      primaryContext: seg.primaryContext,
      infraRisk,
      observedSpeedingScore: roundTo(speedingPct + speedExcess * 2, 1),
      vruExposure: vru,
      verifiedCrashes: crashN,
      evidenceConfidence: conf,
      compositeUtility: confidenceWeightedUtility,
      recommendedDeploymentMode: actionMode
    };
  });

  // Select non-adjacent beats (>= 3 segments apart so 1 patrol team covers a ~400m beat)
  const pickBeats = (orderedList) => {
    const chosen = [];
    const usedIndices = new Set();
    for (const item of orderedList) {
      if (chosen.length >= teams) break;
      const idx = segments.findIndex((s) => s.segmentCode === item.segmentCode);
      if ([idx - 1, idx, idx + 1, idx - 2, idx + 2].some((k) => usedIndices.has(k))) continue;
      usedIndices.add(idx);
      chosen.push({
        ...item,
        assignedTeam: `Team-${chosen.length + 1}`,
        allocatedHours: roundTo(hours, 1)
      });
    }
    const totalUtility = roundTo(chosen.reduce((a, c) => a + c.compositeUtility, 0), 2);
    return { allocations: chosen, totalExpectedSafetyUtility: totalUtility };
  };

  const proposed = pickBeats([...scored].sort((a, b) => b.compositeUtility - a.compositeUtility));
  const baseSpeeding = pickBeats([...scored].sort((a, b) => b.observedSpeedingScore - a.observedSpeedingScore));
  const baseInfra = pickBeats([...scored].sort((a, b) => b.infraRisk - a.infraRisk));

  const step = Math.max(1, Math.floor(scored.length / teams));
  const uniformPicks = Array.from({ length: Math.min(teams, scored.length) }, (_, i) => ({
    ...scored[Math.min(scored.length - 1, i * step)],
    assignedTeam: `Team-${i + 1}`,
    allocatedHours: roundTo(hours, 1)
  }));
  const baseUniform = {
    allocations: uniformPicks,
    totalExpectedSafetyUtility: roundTo(uniformPicks.reduce((a, c) => a + c.compositeUtility, 0), 2)
  };

  const planDoc = await EnforcementPlan.create({
    planCode: `ENF-${Date.now().toString(36).toUpperCase()}`,
    corridorId,
    availableTeams: teams,
    availableHoursPerShift: hours,
    allocations: proposed.allocations,
    baselineComparisons: {
      speedGuardOptimal: proposed.totalExpectedSafetyUtility,
      highestObservedSpeedingBaseline: baseSpeeding.totalExpectedSafetyUtility,
      highestInfrastructureRiskBaseline: baseInfra.totalExpectedSafetyUtility,
      uniformAllocationBaseline: baseUniform.totalExpectedSafetyUtility
    },
    assumptions: {
      beatSpacingMetres: 300,
      weights: { speedingPct: 0.26, speedMagnitude: 0.2, infraRisk: 0.24, vru: 0.18, exposure: 0.07, crashes: 0.05 }
    }
  });

  return {
    plan: planDoc.toObject(),
    proposed,
    baselines: {
      highestObservedSpeeding: baseSpeeding,
      highestInfrastructureRisk: baseInfra,
      uniformAllocation: baseUniform
    }
  };
}

/**
 * 8.8 Builds licence-clean Offline Rural Safety Package for IndexedDB caching.
 */
export async function buildOfflineRuralCorridorPackage(corridorId, corridorDoc) {
  const [segments, transitions, checkpoints] = await Promise.all([
    RoadSegment.find({ corridorId })
      .select(
        'segmentCode sequenceIndex chainageStartKm chainageEndKm geometry centroid primaryContext contexts infrastructure benchmark quickSummary'
      )
      .sort({ sequenceIndex: 1 })
      .lean(),
    TransitionZone.find({ corridorId }).lean(),
    VirtualSpeedCheckpoint.find({ corridorId, active: true }).lean()
  ]);

  return {
    packageVersion: 'SpeedTwin-v9-Offline-1.0',
    downloadedAt: new Date().toISOString(),
    licenceNotice:
      'Contains OpenStreetMap ODbL 1.0 road geometry, verified speed limits & SpeedTwin candidate benchmarks ONLY. No restricted third-party TomTom tiles or proprietary traffic feeds are cached offline.',
    backgroundGpsCaveat:
      'Offline hazard alerts operate while the browser tab/PWA remains foregrounded; mobile OS suspension halts Web Geolocation when screen/browser closes.',
    corridor: {
      _id: corridorDoc._id,
      name: corridorDoc.name,
      slug: corridorDoc.slug,
      highwayRef: corridorDoc.highwayRef,
      totalLengthKm: corridorDoc.totalLengthKm,
      bbox: corridorDoc.bbox
    },
    segments,
    transitionZones: transitions,
    virtualCheckpoints: checkpoints
  };
}

/**
 * 8.9 Before-and-After Compliance Comparison
 */
export async function compareBeforeAfterCompliance(corridorId) {
  const obs = await SpeedComplianceObservation.find({
    corridorId,
    provenanceMode: 'REAL_GPS',
    'qualityValidation.validForAnalytics': true
  }).lean();

  const summarize = (arr) => {
    if (!arr.length) return { sampleSize: 0, status: 'INSUFFICIENT_OBSERVATIONS', meanSpeedKmh: null, compliantPct: null };
    const mean = roundTo(arr.reduce((a, x) => a + x.averageSpeedKmh, 0) / arr.length, 1);
    const compPct = roundTo(
      (arr.filter((x) => x.complianceStatus === 'COMPLIANT').length / arr.length) * 100,
      1
    );
    return { sampleSize: arr.length, status: arr.length >= 5 ? 'EVALUATED' : 'PRELIMINARY_SMALL_SAMPLE', meanSpeedKmh: mean, compliantPct: compPct };
  };

  return {
    before: summarize(obs.filter((o) => o.interventionEpoch === 'BEFORE')),
    after: summarize(obs.filter((o) => o.interventionEpoch === 'AFTER')),
    attributionCaveat:
      'Observed before/after speed differences may reflect seasonal volume, weather, or patrol visibility changes and cannot be attributed solely to an intervention without control-site comparison.'
  };
}
