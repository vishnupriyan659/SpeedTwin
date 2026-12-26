import crypto from 'crypto';
import {
  RoadSegment,
  Corridor,
  Intervention,
  ModelConfiguration,
  SpeedPredictionLog,
  FieldSpeedObservation,
  HistoricalCrashRecord,
  InterventionTracker,
  EffectivenessKnowledgeBase,
  AdaptiveModelCandidate,
  AuditLog
} from '../../models/index.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V10 — Phase 8: Self-Learning Rural Safety Digital Twin Service
 *
 * Implements the controlled, human-approved self-learning feedback loop:
 *   1. Budget-linked Intervention Lifecycle Tracker with frozen pre-intervention baseline.
 *   2. Before/After Post-Implementation Outcome Evaluation with strict VERIFIED_FIELD_DATA vs
 *      SIMULATED_DEMO isolation (simulated demos NEVER enter verified knowledge or prod weights).
 *   3. Intervention Effectiveness Knowledge Base aggregated by road context & treatment.
 *   4. Explainable Similar-Road Matcher (cosine similarity on physical road & risk features).
 *   5. Model Drift Detection on independent SpeedPredictionLog / FieldSpeedObservation residuals.
 *   6. Adaptive Parameter Candidate Proposal, Human Approval Gate, and Safe Rollback.
 */

const VALID_LIFECYCLE_STATUSES = [
  'RECOMMENDED',
  'BUDGETED',
  'APPROVED',
  'UNDER_CONSTRUCTION',
  'IMPLEMENTED',
  'POST_IMPLEMENTATION_MONITORING',
  'EVALUATED',
  'REJECTED'
];

export async function createInterventionTracker({
  segmentId,
  interventionCode,
  interventionName,
  category = 'speed_management',
  estimatedCostINR = null,
  budgetPlanId = null,
  actor = 'Highway Safety Engineer',
  notes = ''
}) {
  const seg = await RoadSegment.findById(segmentId).lean();
  if (!seg) {
    const err = new Error('RoadSegment not found.');
    err.statusCode = 404;
    throw err;
  }

  let resolvedName = interventionName;
  let resolvedCost = estimatedCostINR;
  let resolvedCat = category;
  if (interventionCode && (!resolvedName || resolvedCost == null)) {
    const ref = await Intervention.findOne({ code: interventionCode }).lean();
    if (ref) {
      resolvedName = resolvedName || ref.name;
      resolvedCost = resolvedCost ?? ref.unitCostINR ?? ref.estimatedCostINR ?? 0;
      resolvedCat = ref.category || resolvedCat;
    }
  }
  if (!interventionCode || !resolvedName) {
    const err = new Error('interventionCode and interventionName are required.');
    err.statusCode = 400;
    throw err;
  }

  const [fieldObs, crashes] = await Promise.all([
    FieldSpeedObservation.find({
      segmentCode: seg.segmentCode,
      acceptedForValidation: true
    }).lean(),
    HistoricalCrashRecord.countDocuments({
      segmentCode: seg.segmentCode,
      provenanceStatus: { $in: ['AUTHORISED_IMPORT', 'PUBLIC_BLACKSPOT_RECORD'] }
    })
  ]);

  const obsSpeeds = fieldObs.map((o) => Number(o.observedSpeedKmh)).filter(Number.isFinite);
  const bench = seg.benchmark?.candidateBenchmarkKmh ?? null;
  const segSpeedMean = seg.speedEstimate?.meanSpeedKmh ?? seg.speedEstimate?.centralEstimateKmh ?? null;
  const segSpeedP85 = seg.speedEstimate?.v85SpeedKmh ?? (segSpeedMean != null ? roundTo(segSpeedMean * 1.12, 1) : null);
  const meanObs =
    obsSpeeds.length > 0
      ? roundTo(obsSpeeds.reduce((a, b) => a + b, 0) / obsSpeeds.length, 1)
      : segSpeedMean;
  const sortedSpeeds = [...obsSpeeds].sort((a, b) => a - b);
  const p85Obs =
    sortedSpeeds.length > 0
      ? roundTo(sortedSpeeds[Math.min(sortedSpeeds.length - 1, Math.floor(sortedSpeeds.length * 0.85))], 1)
      : segSpeedP85;
  const excRate =
    obsSpeeds.length > 0 && bench != null
      ? roundTo((obsSpeeds.filter((s) => s > bench).length / obsSpeeds.length) * 100, 1)
      : null;

  const trackerCode = `INT-${seg.segmentCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const doc = await InterventionTracker.create({
    trackerCode,
    corridorId: seg.corridorId,
    segmentId: seg._id,
    segmentCode: seg.segmentCode,
    roadContext: seg.primaryContext || 'rural_open_highway',
    roadClassification: seg.roadClassification || 'highway',
    budgetPlanId: budgetPlanId || null,
    interventionCode,
    interventionName: resolvedName,
    category: resolvedCat,
    estimatedCostINR: Number(resolvedCost || 0),
    status: budgetPlanId ? 'BUDGETED' : 'RECOMMENDED',
    baselineFrozen: {
      capturedAt: new Date(),
      meanOperatingSpeedKmh: meanObs,
      p85OperatingSpeedKmh: p85Obs,
      advisoryBenchmarkKmh: bench,
      postedSpeedLimitKmh: seg.infrastructure?.postedSpeedKmh ?? null,
      exceedanceRatePct: excRate,
      personalRiskScore: seg.quickSummary?.personalRisk ?? seg.quickSummary?.safetyPriorityScore ?? null,
      collectiveHarmScore: seg.quickSummary?.collectiveHarm ?? null,
      annualCrashCount: crashes,
      evidenceCompletenessPct:
        seg.quickSummary?.evidenceCompleteness != null
          ? roundTo(seg.quickSummary.evidenceCompleteness * 100, 1)
          : null,
      sampleObservationCount: obsSpeeds.length,
      baselineDataSource: obsSpeeds.length > 0 ? 'VERIFIED_FIELD_OBSERVATIONS' : 'SEGMENT_ESTIMATE_SNAPSHOT'
    },
    statusHistory: [
      {
        status: budgetPlanId ? 'BUDGETED' : 'RECOMMENDED',
        actor,
        notes: notes || 'Created intervention tracker with frozen pre-intervention baseline.'
      }
    ]
  });

  await AuditLog.create({
    eventType: 'INTERVENTION_TRACKER_CREATED',
    actor,
    corridorId: seg.corridorId,
    segmentId: seg._id,
    summary: `Created intervention tracker ${trackerCode} (${interventionCode}) on ${seg.segmentCode} with frozen baseline.`,
    details: { trackerCode, segmentCode: seg.segmentCode, interventionCode, estimatedCostINR: doc.estimatedCostINR }
  });

  return doc.toObject();
}

export async function updateInterventionTrackerStatus(
  trackerId,
  { status, actualCostINR = null, actor = 'Highway Safety Engineer', notes = '' }
) {
  if (!VALID_LIFECYCLE_STATUSES.includes(status)) {
    const err = new Error(`Invalid status. Must be one of: ${VALID_LIFECYCLE_STATUSES.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }
  const doc = await InterventionTracker.findById(trackerId);
  if (!doc) {
    const err = new Error('InterventionTracker not found.');
    err.statusCode = 404;
    throw err;
  }
  doc.status = status;
  if (actualCostINR != null && Number.isFinite(Number(actualCostINR))) {
    doc.actualCostINR = Number(actualCostINR);
  }
  if (status === 'IMPLEMENTED' && !doc.implementedAt) {
    doc.implementedAt = new Date();
  }
  doc.statusHistory.push({ status, actor, notes, changedAt: new Date() });
  await doc.save();

  await AuditLog.create({
    eventType: `INTERVENTION_STATUS_${status}`,
    actor,
    corridorId: doc.corridorId,
    segmentId: doc.segmentId,
    summary: `Updated intervention ${doc.trackerCode} status to ${status}.`,
    details: { trackerCode: doc.trackerCode, status, actualCostINR: doc.actualCostINR, notes }
  });

  return doc.toObject();
}

/**
 * Records post-implementation observations and evaluates Before vs After change.
 * Enforces strict isolation between VERIFIED_FIELD_DATA and SIMULATED_DEMO.
 */
export async function recordPostImplementationOutcome(
  trackerId,
  {
    dataSourceMode = 'VERIFIED_FIELD_DATA',
    observationWindowDays = 30,
    sampleObservationCount = 0,
    meanOperatingSpeedKmh = null,
    p85OperatingSpeedKmh = null,
    exceedanceRatePct = null,
    postCrashCount = null,
    postMonitoringMonths = null,
    seasonalityNotes = '',
    notes = '',
    actor = 'Highway Safety Engineer'
  }
) {
  if (!['VERIFIED_FIELD_DATA', 'SIMULATED_DEMO'].includes(dataSourceMode)) {
    const err = new Error('dataSourceMode must be VERIFIED_FIELD_DATA or SIMULATED_DEMO.');
    err.statusCode = 400;
    throw err;
  }

  const doc = await InterventionTracker.findById(trackerId);
  if (!doc) {
    const err = new Error('InterventionTracker not found.');
    err.statusCode = 404;
    throw err;
  }

  const measurement = {
    recordedAt: new Date(),
    recordedBy: actor,
    dataSourceMode,
    observationWindowDays: Number(observationWindowDays || 30),
    sampleObservationCount: Number(sampleObservationCount || 0),
    meanOperatingSpeedKmh: meanOperatingSpeedKmh != null ? Number(meanOperatingSpeedKmh) : null,
    p85OperatingSpeedKmh: p85OperatingSpeedKmh != null ? Number(p85OperatingSpeedKmh) : null,
    exceedanceRatePct: exceedanceRatePct != null ? Number(exceedanceRatePct) : null,
    postCrashCount: postCrashCount != null ? Number(postCrashCount) : null,
    postMonitoringMonths: postMonitoringMonths != null ? Number(postMonitoringMonths) : null,
    seasonalityNotes,
    notes
  };

  doc.postMeasurements.push(measurement);

  // Re-evaluate using verified measurements if present; fall back to simulated ONLY labelled SIMULATED_DEMO_ONLY
  const verifiedList = doc.postMeasurements.filter((m) => m.dataSourceMode === 'VERIFIED_FIELD_DATA');
  const activeList = verifiedList.length > 0 ? verifiedList : doc.postMeasurements;
  const activeMode = verifiedList.length > 0 ? 'VERIFIED_FIELD_DATA' : 'SIMULATED_DEMO';
  const latest = activeList[activeList.length - 1];

  const base = doc.baselineFrozen || {};
  const meanDelta =
    latest.meanOperatingSpeedKmh != null && base.meanOperatingSpeedKmh != null
      ? roundTo(latest.meanOperatingSpeedKmh - base.meanOperatingSpeedKmh, 2)
      : null;
  const p85Delta =
    latest.p85OperatingSpeedKmh != null && base.p85OperatingSpeedKmh != null
      ? roundTo(latest.p85OperatingSpeedKmh - base.p85OperatingSpeedKmh, 2)
      : null;
  const excDelta =
    latest.exceedanceRatePct != null && base.exceedanceRatePct != null
      ? roundTo(latest.exceedanceRatePct - base.exceedanceRatePct, 2)
      : null;
  const crashDelta =
    latest.postCrashCount != null && base.annualCrashCount != null
      ? roundTo(latest.postCrashCount - base.annualCrashCount, 2)
      : null;

  const totalSamples = activeList.reduce((acc, m) => acc + Number(m.sampleObservationCount || 0), 0);

  let outcomeStatus = 'PRELIMINARY_OBSERVED';
  if (activeMode === 'SIMULATED_DEMO') {
    outcomeStatus = 'SIMULATED_DEMO_ONLY';
  } else if (totalSamples < 15) {
    outcomeStatus = 'INSUFFICIENT_SAMPLE';
  } else if (totalSamples >= 50 && (latest.observationWindowDays || 0) >= 30) {
    outcomeStatus = 'EVALUATED_VERIFIED';
  }

  doc.evaluationSummary = {
    evaluatedAt: new Date(),
    outcomeStatus,
    dataSourceMode: activeMode,
    meanSpeedDeltaKmh: meanDelta,
    p85SpeedDeltaKmh: p85Delta,
    exceedanceRateDeltaPct: excDelta,
    crashCountDelta: crashDelta,
    confoundingCaveat:
      activeMode === 'SIMULATED_DEMO'
        ? 'SIMULATED_DEMO_ONLY: Synthetic outcome for workflow demonstration; excluded from verified knowledge base and production calibration.'
        : 'Simple before-after comparison may be affected by regression-to-the-mean, seasonal traffic shifts, or parallel enforcement; treat single-site outcomes as preliminary until replicated.'
  };

  if (activeMode === 'VERIFIED_FIELD_DATA' && outcomeStatus === 'EVALUATED_VERIFIED') {
    doc.status = 'EVALUATED';
  } else if (doc.status === 'IMPLEMENTED') {
    doc.status = 'POST_IMPLEMENTATION_MONITORING';
  }
  doc.statusHistory.push({
    status: doc.status,
    actor,
    notes: `Recorded ${dataSourceMode} outcome (n=${latest.sampleObservationCount}, meanDelta=${meanDelta ?? 'N/A'} km/h).`,
    changedAt: new Date()
  });

  await doc.save();

  // Refresh Effectiveness Knowledge Base (strictly segregated by dataOrigin)
  await refreshKnowledgeBaseEntry({
    interventionCode: doc.interventionCode,
    interventionName: doc.interventionName,
    roadContext: doc.roadContext,
    dataOrigin: activeMode === 'VERIFIED_FIELD_DATA' ? 'VERIFIED_FIELD_OUTCOME' : 'SIMULATED_DEMO'
  });

  await AuditLog.create({
    eventType: 'INTERVENTION_OUTCOME_RECORDED',
    actor,
    corridorId: doc.corridorId,
    segmentId: doc.segmentId,
    summary: `Recorded ${dataSourceMode} outcome (${outcomeStatus}) on ${doc.trackerCode}.`,
    details: { trackerCode: doc.trackerCode, dataSourceMode, outcomeStatus, meanDelta }
  });

  return doc.toObject();
}

async function refreshKnowledgeBaseEntry({ interventionCode, interventionName, roadContext, dataOrigin }) {
  const modeFilter = dataOrigin === 'VERIFIED_FIELD_OUTCOME' ? 'VERIFIED_FIELD_DATA' : 'SIMULATED_DEMO';
  // BUG-QA-05 FIX: Verified KB strictly excludes INSUFFICIENT_SAMPLE trackers (< 15 field observations)
  const query = {
    interventionCode,
    roadContext,
    'evaluationSummary.dataSourceMode': modeFilter
  };
  if (dataOrigin === 'VERIFIED_FIELD_OUTCOME') {
    query['evaluationSummary.outcomeStatus'] = { $in: ['PRELIMINARY_OBSERVED', 'EVALUATED_VERIFIED'] };
  }
  const trackers = await InterventionTracker.find(query).lean();

  if (trackers.length === 0) return null;

  const meanDeltas = trackers
    .map((t) => t.evaluationSummary?.meanSpeedDeltaKmh)
    .filter((v) => v != null && Number.isFinite(v));
  const p85Deltas = trackers
    .map((t) => t.evaluationSummary?.p85SpeedDeltaKmh)
    .filter((v) => v != null && Number.isFinite(v));
  const excDeltas = trackers
    .map((t) => t.evaluationSummary?.exceedanceRateDeltaPct)
    .filter((v) => v != null && Number.isFinite(v));
  const totalObs = trackers.reduce(
    (sum, t) =>
      sum +
      (t.postMeasurements || [])
        .filter((m) => m.dataSourceMode === modeFilter)
        .reduce((s, m) => s + Number(m.sampleObservationCount || 0), 0),
    0
  );

  const avg = (arr) => (arr.length > 0 ? roundTo(arr.reduce((a, b) => a + b, 0) / arr.length, 2) : null);
  const knowledgeKey = `${interventionCode}::${roadContext}::${dataOrigin}`;

  const confidenceTier =
    dataOrigin === 'SIMULATED_DEMO'
      ? 'SIMULATED_DEMO_ONLY'
      : trackers.length >= 3 && totalObs >= 150
        ? 'VERIFIED_MULTI_SITE'
        : 'PRELIMINARY_SINGLE_SITE';

  return EffectivenessKnowledgeBase.findOneAndUpdate(
    { knowledgeKey },
    {
      $set: {
        knowledgeKey,
        interventionCode,
        interventionName,
        roadContext,
        dataOrigin,
        sampleInterventionsCount: trackers.length,
        totalFieldObservations: totalObs,
        avgMeanSpeedDeltaKmh: avg(meanDeltas),
        avgP85SpeedDeltaKmh: avg(p85Deltas),
        avgExceedanceDeltaPct: avg(excDeltas),
        confidenceTier,
        sourceTrackerCodes: trackers.map((t) => t.trackerCode),
        lastUpdatedAt: new Date(),
        caveat:
          dataOrigin === 'SIMULATED_DEMO'
            ? 'SIMULATED_DEMO record — strictly isolated from verified field effectiveness and production model calibration.'
            : confidenceTier === 'VERIFIED_MULTI_SITE'
              ? 'Aggregated from >= 3 verified post-implementation rural sites.'
              : 'Preliminary single/few-site field evidence; confirm across additional corridors before generalizing.'
      }
    },
    { upsert: true, new: true }
  ).lean();
}

export async function listEffectivenessKnowledgeBase({ includeSimulated = false } = {}) {
  const filter = includeSimulated ? {} : { dataOrigin: 'VERIFIED_FIELD_OUTCOME' };
  const [entries, activeCfg] = await Promise.all([
    EffectivenessKnowledgeBase.find(filter).sort({ sampleInterventionsCount: -1 }).lean(),
    ModelConfiguration.findOne().sort({ updatedAt: -1 }).lean()
  ]);
  return {
    includeSimulated,
    verifiedCount: entries.filter((e) => e.dataOrigin === 'VERIFIED_FIELD_OUTCOME').length,
    simulatedCount: entries.filter((e) => e.dataOrigin === 'SIMULATED_DEMO').length,
    activeCalibrationVersion: activeCfg?.calibrationVersion || 'baseline',
    activeAdaptivePriors: activeCfg?.adaptivePriors || {},
    entries
  };
}

/**
 * Explainable Similar Road Matcher: cosine similarity across normalized physical & risk vectors.
 * BUG-QA-08 FIX: Reads actual RoadSegment schema fields (`contextualFeatures` and `quickSummary`).
 */
function buildSegmentFeatureVector(seg) {
  const cf = seg.contextualFeatures || {};
  const schoolNearby = cf.nearestSchoolDistM != null && cf.nearestSchoolDistM <= 250 ? 1 : 0;
  return {
    curvature: Math.min(1, Number(cf.curvatureDegPer100m || 0) / 35),
    junctions: Math.min(1, Number(cf.junctionCount75m || 0) / 4),
    schools: schoolNearby,
    buildings: Math.min(1, Number(cf.buildingCount60m || 0) / 15),
    busStopsAndMarkets: Math.min(1, (Number(cf.busStopCount100m || 0) + Number(cf.marketPoiCount120m || 0)) / 4),
    risk: Math.min(1, Number(seg.quickSummary?.personalRisk ?? seg.quickSummary?.safetyPriorityScore ?? 0) / 100)
  };
}

function cosineSimilarity(a, b) {
  const keys = Object.keys(a);
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const k of keys) {
    dot += a[k] * b[k];
    magA += a[k] * a[k];
    magB += b[k] * b[k];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export async function findSimilarRoadsWithEvidence(segmentId, { limit = 5 } = {}) {
  const target = await RoadSegment.findById(segmentId).lean();
  if (!target) {
    const err = new Error('RoadSegment not found.');
    err.statusCode = 404;
    throw err;
  }

  const [candidates, verifiedKb] = await Promise.all([
    RoadSegment.find({ _id: { $ne: target._id } }).limit(300).lean(),
    EffectivenessKnowledgeBase.find({ dataOrigin: 'VERIFIED_FIELD_OUTCOME' }).lean()
  ]);

  const targetVec = buildSegmentFeatureVector(target);
  const scored = candidates.map((c) => {
    const vec = buildSegmentFeatureVector(c);
    const contextBonus = c.primaryContext === target.primaryContext ? 0.12 : 0;
    const classBonus = c.roadClassification === target.roadClassification ? 0.08 : 0;
    const rawCos = cosineSimilarity(targetVec, vec);
    const similarityScore = roundTo(Math.min(1, rawCos * 0.8 + contextBonus + classBonus), 3);

    const sharedFactors = [];
    if (c.primaryContext === target.primaryContext) sharedFactors.push(`Same road context (${c.primaryContext})`);
    if (c.roadClassification === target.roadClassification) sharedFactors.push(`Same road class (${c.roadClassification})`);
    if (Math.abs(targetVec.curvature - vec.curvature) < 0.15 && targetVec.curvature > 0.15) {
      sharedFactors.push('Comparable horizontal curvature severity');
    }
    if (Math.abs(targetVec.buildings - vec.buildings) < 0.2 && targetVec.buildings > 0.2) {
      sharedFactors.push('Comparable roadside settlement/building density');
    }
    if (targetVec.schools > 0 && vec.schools > 0) sharedFactors.push('Both have mapped school proximity');
    if (targetVec.junctions > 0 && vec.junctions > 0) sharedFactors.push('Both have mapped junction conflicts');

    return {
      segmentId: c._id,
      segmentCode: c.segmentCode,
      corridorId: c.corridorId,
      primaryContext: c.primaryContext,
      roadClassification: c.roadClassification,
      personalRiskScore: c.quickSummary?.personalRisk ?? c.quickSummary?.safetyPriorityScore ?? null,
      advisoryBenchmarkKmh: c.benchmark?.candidateBenchmarkKmh ?? null,
      similarityScore,
      whySimilar: sharedFactors.length > 0 ? sharedFactors : ['Baseline feature-vector proximity']
    };
  });

  scored.sort((a, b) => b.similarityScore - a.similarityScore);
  const topSimilar = scored.slice(0, Math.min(15, Math.max(1, Number(limit) || 5)));

  const transferableVerifiedInterventions = verifiedKb.filter(
    (k) => k.roadContext === target.primaryContext
  );

  return {
    targetSegment: {
      segmentId: target._id,
      segmentCode: target.segmentCode,
      primaryContext: target.primaryContext,
      roadClassification: target.roadClassification
    },
    similarSegments: topSimilar,
    transferableVerifiedInterventions,
    transferabilityNote:
      transferableVerifiedInterventions.length > 0
        ? 'Transferable interventions below come strictly from VERIFIED_FIELD_OUTCOME entries in the same road context.'
        : 'No verified post-implementation field outcomes exist yet for this road context; rely on engineering guidelines until local field outcomes are recorded.'
  };
}

/**
 * Model Drift Detection on independent logged predictions & field observations.
 */
export async function detectModelDriftStatus() {
  const linkedLogs = await SpeedPredictionLog.find({
    actualObservedSpeedKmh: { $ne: null },
    absoluteErrorKmh: { $ne: null }
  })
    .sort({ createdAt: 1 })
    .lean();

  if (linkedLogs.length < 20) {
    return {
      status: 'INSUFFICIENT_DATA',
      linkedObservationsCount: linkedLogs.length,
      minimumRequiredForDriftCheck: 20,
      driftDetected: false,
      reason: 'Requires at least 20 timestamped prediction-observation pairs to compare early vs recent residual distributions.'
    };
  }

  const mid = Math.floor(linkedLogs.length / 2);
  const early = linkedLogs.slice(0, mid);
  const recent = linkedLogs.slice(mid);
  const mae = (arr) => roundTo(arr.reduce((s, r) => s + Math.abs(r.absoluteErrorKmh), 0) / arr.length, 2);
  const earlyMae = mae(early);
  const recentMae = mae(recent);
  const driftDeltaKmh = roundTo(recentMae - earlyMae, 2);
  const driftDetected = driftDeltaKmh >= 4.0;

  return {
    status: driftDetected ? 'DRIFT_WARNING_HUMAN_REVIEW_REQUIRED' : 'STABLE_WITHIN_TOLERANCE',
    linkedObservationsCount: linkedLogs.length,
    earlyWindowMaeKmh: earlyMae,
    recentWindowMaeKmh: recentMae,
    driftDeltaKmh,
    driftDetected,
    recommendedAction: driftDetected
      ? 'Prediction error increased by >= 4.0 km/h in the recent window; inspect seasonal/traffic changes and propose a human-reviewed recalibration candidate.'
      : 'No statistically meaningful drift above the 4.0 km/h operational threshold.'
  };
}

/**
 * Generates an Adaptive Model Candidate strictly gated by VERIFIED_FIELD_OUTCOME.
 * Never auto-activates — requires explicit human approval.
 */
export async function proposeAdaptiveModelCandidate({
  targetModule = 'INTERVENTION_EFFECT_PRIORS',
  allowSimulatedDryRun = false,
  actor = 'Self-Learning Digital Twin Engine'
} = {}) {
  const verifiedKb = await EffectivenessKnowledgeBase.find({ dataOrigin: 'VERIFIED_FIELD_OUTCOME' }).lean();
  const simKb = await EffectivenessKnowledgeBase.find({ dataOrigin: 'SIMULATED_DEMO' }).lean();

  const useVerified = verifiedKb.length > 0;
  if (!useVerified && !allowSimulatedDryRun) {
    return {
      created: false,
      status: 'NO_VERIFIED_OUTCOMES_AVAILABLE',
      reason:
        'Cannot propose a production calibration update without VERIFIED_FIELD_OUTCOME records. Simulated outcomes are strictly blocked from production weights.'
    };
  }

  const activeKb = useVerified ? verifiedKb : simKb;
  const activeConfig = (await ModelConfiguration.findOne().sort({ updatedAt: -1 }).lean()) || {};
  const candidateCode = `CAND-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const proposedUpdates = {};
  for (const k of activeKb) {
    if (k.avgMeanSpeedDeltaKmh != null || k.avgP85SpeedDeltaKmh != null || k.avgExceedanceDeltaPct != null) {
      proposedUpdates[`${k.interventionCode}::${k.roadContext}`] = {
        observedMeanSpeedDeltaKmh: k.avgMeanSpeedDeltaKmh,
        observedP85SpeedDeltaKmh: k.avgP85SpeedDeltaKmh,
        observedExceedanceDeltaPct: k.avgExceedanceDeltaPct,
        sampleSites: k.sampleInterventionsCount,
        confidenceTier: k.confidenceTier
      };
    }
  }

  // BUG-QA-15 FIX: Never propose a hollow adaptive candidate when no numeric before/after deltas exist
  if (Object.keys(proposedUpdates).length === 0) {
    return {
      created: false,
      status: 'NO_COMPUTABLE_DELTA_FROM_BASELINE',
      reason:
        'Knowledge base entries lack paired pre-intervention baseline speeds or exceedance rates; cannot propose a numeric model calibration update.'
    };
  }

  const doc = await AdaptiveModelCandidate.create({
    candidateCode,
    versionTag: `v10-cal-${new Date().toISOString().slice(0, 10)}`,
    targetModule,
    trainingDataOrigin: useVerified ? 'VERIFIED_FIELD_OUTCOMES_ONLY' : 'SIMULATED_DRY_RUN_BLOCKED_FROM_PROD',
    sourceKnowledgeKeys: activeKb.map((k) => k.knowledgeKey),
    sourceVerifiedOutcomesCount: useVerified
      ? verifiedKb.reduce((s, k) => s + k.sampleInterventionsCount, 0)
      : 0,
    previousConfigSnapshot: {
      configId: activeConfig._id || null,
      adaptivePriors: activeConfig.adaptivePriors || {},
      updatedAt: activeConfig.updatedAt || null
    },
    proposedConfigUpdates: proposedUpdates,
    explanation: useVerified
      ? `Proposed from ${verifiedKb.length} VERIFIED_FIELD_OUTCOME knowledge base entries. Requires explicit human engineer approval before activation.`
      : `SIMULATED_DRY_RUN candidate built from ${simKb.length} synthetic outcomes for workflow testing ONLY; blocked from production activation.`,
    status: 'PENDING_HUMAN_REVIEW'
  });

  await AuditLog.create({
    eventType: 'ADAPTIVE_CANDIDATE_PROPOSED',
    actor,
    summary: `Proposed adaptive candidate ${candidateCode} (${doc.trainingDataOrigin}, ${activeKb.length} KB entries).`,
    details: { candidateCode, trainingDataOrigin: doc.trainingDataOrigin, entries: activeKb.length }
  });

  return { created: true, candidate: doc.toObject() };
}

export async function reviewAdaptiveModelCandidate(
  candidateId,
  { decision = 'APPROVE', notes = '', actor = 'Chief Road Safety Engineer' }
) {
  const doc = await AdaptiveModelCandidate.findById(candidateId);
  if (!doc) {
    const err = new Error('AdaptiveModelCandidate not found.');
    err.statusCode = 404;
    throw err;
  }

  // BUG-QA-04 FIX: Only PENDING_HUMAN_REVIEW candidates can be approved or rejected
  if (doc.status !== 'PENDING_HUMAN_REVIEW') {
    const err = new Error(
      `Candidate ${doc.candidateCode} is already in terminal/reviewed state "${doc.status}" and cannot be re-reviewed.`
    );
    err.statusCode = 400;
    throw err;
  }

  // DEFECT-P6-AUDIT-03 FIX: Atomic status transition prevents concurrent approval races
  const targetStatus = decision === 'APPROVE' ? 'APPROVED_ACTIVE' : decision === 'REJECT' ? 'REJECTED' : null;
  if (!targetStatus) {
    const err = new Error('decision must be APPROVE or REJECT.');
    err.statusCode = 400;
    throw err;
  }

  if (decision === 'APPROVE' && doc.trainingDataOrigin !== 'VERIFIED_FIELD_OUTCOMES_ONLY') {
    const err = new Error(
      'SAFETY GUARDRAIL: Simulated dry-run candidates cannot be approved into production model calibration. Only VERIFIED_FIELD_OUTCOMES_ONLY candidates may be activated.'
    );
    err.statusCode = 400;
    throw err;
  }

  const atomic = await AdaptiveModelCandidate.findOneAndUpdate(
    { _id: candidateId, status: 'PENDING_HUMAN_REVIEW' },
    {
      $set: {
        status: targetStatus,
        reviewedBy: actor,
        reviewedAt: new Date(),
        reviewNotes: notes
      }
    },
    { new: true }
  );
  if (!atomic) {
    const err = new Error(`Concurrency conflict: candidate ${doc.candidateCode} was already reviewed by another request.`);
    err.statusCode = 409;
    throw err;
  }

  if (decision === 'APPROVE') {
    const cfg = await ModelConfiguration.findOne().sort({ updatedAt: -1 });
    if (cfg) {
      atomic.previousConfigSnapshot = {
        configId: cfg._id,
        calibrationVersion: cfg.calibrationVersion || 'baseline',
        adaptivePriors: cfg.adaptivePriors ? JSON.parse(JSON.stringify(cfg.adaptivePriors)) : {}
      };
      cfg.calibrationVersion = atomic.versionTag;
      cfg.adaptivePriors = atomic.proposedConfigUpdates;
      cfg.markModified('adaptivePriors');
      await cfg.save();
      await atomic.save();
    }
  }

  await AuditLog.create({
    eventType: `ADAPTIVE_CANDIDATE_${atomic.status}`,
    actor,
    summary: `Adaptive candidate ${atomic.candidateCode} marked ${atomic.status} by ${actor}.`,
    details: { candidateCode: atomic.candidateCode, decision, notes }
  });

  return atomic.toObject();
}

export async function rollbackAdaptiveModelCandidate(
  candidateId,
  { reason = 'Manual safety rollback', actor = 'Chief Road Safety Engineer' }
) {
  const doc = await AdaptiveModelCandidate.findById(candidateId);
  if (!doc) {
    const err = new Error('AdaptiveModelCandidate not found.');
    err.statusCode = 404;
    throw err;
  }
  if (doc.status !== 'APPROVED_ACTIVE') {
    const err = new Error(`Cannot roll back candidate in status ${doc.status}; only APPROVED_ACTIVE candidates can be rolled back.`);
    err.statusCode = 400;
    throw err;
  }

  const cfg = await ModelConfiguration.findOne().sort({ updatedAt: -1 });
  if (cfg) {
    const prev = doc.previousConfigSnapshot || {};
    cfg.calibrationVersion = prev.calibrationVersion || 'baseline';
    cfg.adaptivePriors = prev.adaptivePriors || {};
    cfg.markModified('adaptivePriors');
    await cfg.save();
  }

  doc.status = 'ROLLED_BACK';
  doc.rolledBackBy = actor;
  doc.rolledBackAt = new Date();
  doc.reviewNotes = `${doc.reviewNotes ? `${doc.reviewNotes} | ` : ''}ROLLED_BACK: ${reason}`;
  await doc.save();

  await AuditLog.create({
    eventType: 'ADAPTIVE_CANDIDATE_ROLLED_BACK',
    actor,
    summary: `Rolled back adaptive candidate ${doc.candidateCode} to ${doc.previousConfigSnapshot?.calibrationVersion || 'baseline'}.`,
    details: { candidateCode: doc.candidateCode, reason }
  });

  return doc.toObject();
}
