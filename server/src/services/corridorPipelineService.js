import mongoose from 'mongoose';
import {
  Corridor,
  RoadSegment,
  EvidenceRecord,
  SpeedObservation,
  RiskAssessment,
  UncertaintyResult,
  VerificationTask,
  SafetyZone,
  AuditLog,
  ModelConfiguration
} from '../models/index.js';
import { loadCountryPack } from '../config/countryPack.js';
import { env } from '../config/env.js';
import { evaluateDataCoverageGate } from './dataAdapters/coverageGate.js';
import { segmentCorridorGeometry } from './geospatial/segmentationService.js';
import { extractCorridorSegmentFeatures } from './geospatial/featureExtractor.js';
import {
  classifySegmentContextRules,
  predictSegmentContextWithTf
} from './context/contextClassifier.js';
import { evaluateSafeSpeedBenchmark } from './context/benchmarkService.js';
import {
  runCorridorSpeedFusion,
  calculateSpeedMismatch
} from './speedFusion/speedFusionService.js';
import { calculateSegmentExposure } from './exposure/exposureService.js';
import {
  buildSegmentEvidenceRecords,
  computeEvidenceCompleteness
} from './context/evidenceLedgerService.js';
import {
  evaluateSegmentRisk,
  classifySelectiveDecision
} from './risk/dualRiskService.js';
import { runCorridorMonteCarlo } from './uncertainty/monteCarloService.js';
import {
  generateCorridorVerificationTasks,
  applyConfirmedAttributeToSegment
} from './verification/verificationService.js';
import { generateCandidateSafetyZones } from './interventions/safetyZoneService.js';

/**
 * Full 18-Stage Corridor Analysis Pipeline Orchestrator (Section 6)
 */
export async function executeCorridorAnalysis(corridorId, options = {}) {
  const corridor = await Corridor.findById(corridorId);
  if (!corridor) {
    throw new Error('Corridor not found');
  }

  const activeConfig = await getOrCreateActiveModelConfig();
  const countryPack = loadCountryPack(corridor.countryPack || activeConfig.countryPack || 'india');
  // Merge any runtime configuration overrides from Settings page
  if (activeConfig.scoreWeights) {
    countryPack.riskModelConfig.scoreWeights = {
      ...countryPack.riskModelConfig.scoreWeights,
      ...activeConfig.scoreWeights
    };
  }
  if (activeConfig.decisionThresholds) {
    countryPack.riskModelConfig.decisionThresholds = {
      ...countryPack.riskModelConfig.decisionThresholds,
      ...activeConfig.decisionThresholds
    };
  }

  const iterations = Number(options.monteCarloIterations || activeConfig.monteCarloIterations || env.MONTE_CARLO_ITERATIONS);
  const randomSeed = Number(options.randomSeed || activeConfig.randomSeed || env.RANDOM_SEED);
  const nominalLengthMetres = Number(options.segmentLengthMetres || activeConfig.segmentLengthMetres || env.SEGMENT_LENGTH_METRES);

  try {
    corridor.analysisStatus = {
      state: 'ANALYSING',
      progressPct: 10,
      stage: '100m geospatial highway segmentation & junction split detection',
      lastRunAt: new Date(),
      error: null,
      modelVersion: activeConfig.versionTag
    };
    await corridor.save();

    const spatialCache = corridor.spatialContextCache || {};
    const osmFeatures = spatialCache.osmFeatures || {};
    const waySegments = spatialCache.waySegments || [];
    const trafficAnchors = spatialCache.trafficAnchors || [];
    const worldPopCells = spatialCache.worldPopCells || [];

    // 1. Segment geometry into ~100m segments
    const segResult = segmentCorridorGeometry(corridor.geometry, {
      nominalLengthMetres,
      waySegments,
      junctions: osmFeatures.junctions || [],
      buildings: osmFeatures.buildings || [],
      corridorSlug: corridor.slug
    });

    corridor.analysisStatus.progressPct = 28;
    corridor.analysisStatus.stage = 'Extracting roadside building frontage, curvature & POI features';
    await corridor.save();

    // 2. Extract geospatial & infrastructure attributes
    const featureSegments = extractCorridorSegmentFeatures(segResult.segments, osmFeatures, {
      countryPack,
      worldPopCells
    });

    // Load existing segments & resolved verification tasks so re-analysis preserves stable _id references
    const [existingSegments, resolvedTasks] = await Promise.all([
      RoadSegment.find({ corridorId: corridor._id }).lean(),
      VerificationTask.find({
        corridorId: corridor._id,
        status: { $in: ['CONFIRMED', 'DISMISSED'] }
      }).lean()
    ]);
    const existingSegByCode = new Map(existingSegments.map((s) => [s.segmentCode, s]));
    const resolvedTaskKeys = new Set(
      resolvedTasks.map((t) => `${t.segmentCode}::${t.missingAttribute}`)
    );

    // Reuse existing RoadSegment _id by stable segmentCode (preserving InterventionTracker, RoadDesignAssessment,
    // FieldSpeedObservation, TrafficSignObservation, and VerificationTask relationships!)
    const preparedSegments = featureSegments.map((seg) => {
      const prior = existingSegByCode.get(seg.segmentCode);
      const _id = prior?._id || new mongoose.Types.ObjectId();

      // Preserve field-verified infrastructure attributes confirmed prior to re-analysis
      const mergedInfrastructure = { ...(seg.infrastructure || {}) };
      if (prior?.infrastructure) {
        if (prior.infrastructure.speedSignObserved && prior.infrastructure.postedSpeedKmh != null) {
          mergedInfrastructure.postedSpeedKmh = prior.infrastructure.postedSpeedKmh;
          mergedInfrastructure.speedSignObserved = true;
        }
        for (const attr of ['medianAvailable', 'pavedShoulder', 'pedestrianSeparation', 'footpathAvailable', 'crossingFacility']) {
          const priorVal = prior.infrastructure[attr];
          if (
            priorVal &&
            priorVal !== 'UNKNOWN' &&
            (!mergedInfrastructure[attr] || mergedInfrastructure[attr] === 'UNKNOWN')
          ) {
            mergedInfrastructure[attr] = priorVal;
          }
        }
      }

      const segWithMergedInf = { ...seg, infrastructure: mergedInfrastructure };
      const { contexts, primaryContext } = classifySegmentContextRules(segWithMergedInf);
      const segWithCtx = { ...segWithMergedInf, _id, corridorId: corridor._id, contexts, primaryContext };
      const mlContextComparison = predictSegmentContextWithTf(segWithCtx);
      const benchmark = evaluateSafeSpeedBenchmark(segWithCtx, countryPack);
      const exposure = calculateSegmentExposure(segWithCtx, countryPack, trafficAnchors);
      return {
        ...segWithCtx,
        mlContextComparison,
        benchmark,
        exposure
      };
    });

    corridor.analysisStatus.progressPct = 48;
    corridor.analysisStatus.stage = 'Fusing speed observations & evaluating coverage gate';
    await corridor.save();

    // 3. Map existing SpeedObservations for this corridor to new segments by spatial proximity
    const existingSpeedObs = await SpeedObservation.find({ corridorId: corridor._id }).lean();
    if (existingSpeedObs.length > 0) {
      await remapObservationsToSegments(existingSpeedObs, preparedSegments);
    }
    const refreshedObs = await SpeedObservation.find({ corridorId: corridor._id }).lean();

    // 4. Run Operating-Speed Evidence Fusion & Speed Mismatch
    const fusedSpeeds = runCorridorSpeedFusion(preparedSegments, refreshedObs, countryPack);

    const allEvidenceDocs = [];
    const baseRisks = [];
    const evidenceBySegment = new Map();

    for (let i = 0; i < preparedSegments.length; i++) {
      const seg = preparedSegments[i];
      seg.speedEstimate = fusedSpeeds[i];
      seg.mismatch = calculateSpeedMismatch(
        seg.speedEstimate,
        seg.benchmark,
        seg.infrastructure.postedSpeedKmh
      );

      const evRecords = buildSegmentEvidenceRecords({
        corridorId: corridor._id,
        segment: seg,
        osmRetrievedAt: spatialCache.retrievedAt || new Date(),
        speedEstimate: seg.speedEstimate
      });
      allEvidenceDocs.push(...evRecords);
      evidenceBySegment.set(String(seg._id), evRecords);

      const { completeness, confidence } = computeEvidenceCompleteness(evRecords);
      const risk = evaluateSegmentRisk({
        segment: seg,
        benchmark: seg.benchmark,
        speedEstimate: seg.speedEstimate,
        mismatch: seg.mismatch,
        exposure: seg.exposure,
        evidenceCompleteness: completeness,
        confidenceScore: confidence,
        countryPack
      });
      baseRisks.push(risk);
    }

    corridor.analysisStatus.progressPct = 72;
    corridor.analysisStatus.stage = `Running seeded Monte Carlo uncertainty engine (${iterations} draws/segment)`;
    await corridor.save();

    // 5. Run Monte Carlo Simulation across corridor
    const mcResults = runCorridorMonteCarlo({
      segments: preparedSegments,
      baseRisks,
      countryPack,
      iterations,
      randomSeed
    });

    // 6. Selective Decision Classification & Document Assembly
    const summaryCounts = {
      PRIORITY_REVIEW: 0,
      VERIFY_FIRST: 0,
      MONITOR: 0,
      CANNOT_ASSESS: 0
    };

    const riskDocs = [];
    const uncDocs = [];

    for (let i = 0; i < preparedSegments.length; i++) {
      const seg = preparedSegments[i];
      const risk = baseRisks[i];
      const mc = mcResults[i];
      const decision = classifySelectiveDecision({
        riskResult: risk,
        uncertaintyResult: mc,
        segment: seg,
        countryPack
      });

      summaryCounts[decision.decisionClass] = (summaryCounts[decision.decisionClass] || 0) + 1;

      const riskId = new mongoose.Types.ObjectId();
      const uncId = new mongoose.Types.ObjectId();

      riskDocs.push({
        _id: riskId,
        corridorId: corridor._id,
        segmentId: seg._id,
        modelVersion: activeConfig.versionTag,
        ...risk,
        decisionClass: decision.decisionClass,
        actionCategories: decision.actionCategories,
        explanation: decision.explanation
      });

      uncDocs.push({
        _id: uncId,
        corridorId: corridor._id,
        segmentId: seg._id,
        ...mc
      });

      seg.latestRiskId = riskId;
      seg.latestUncertaintyId = uncId;
      seg.quickSummary = {
        safetyPriorityScore: risk.safetyPriorityScore,
        scoreType: risk.scoreType,
        vruRisk: risk.vruModule.relativeRiskIndicator,
        openHighwayRisk: risk.openHighwayModule.relativeRiskIndicator,
        personalRisk: risk.personalRiskIndicator,
        collectiveHarm: risk.collectiveHarmIndicator,
        evidenceCompleteness: risk.evidenceCompleteness,
        confidenceScore: risk.confidenceScore,
        uncertaintyLower: mc.p10Score,
        uncertaintyUpper: mc.p90Score,
        robustnessLabel: mc.robustnessLabel,
        decisionClass: decision.decisionClass,
        actionCategories: decision.actionCategories,
        explanation: decision.explanation
      };
    }

    // 7. Coverage Gate, Verification Queue & Candidate Safety Zones
    const coverage = evaluateDataCoverageGate({
      osmFeatures,
      segments: preparedSegments,
      speedObservations: refreshedObs,
      trafficAnchors,
      hasExternalBuildings: Boolean(spatialCache.hasExternalBuildings),
      hasReferenceValidation: true
    });

    const rawVerificationTasks = generateCorridorVerificationTasks({
      corridorId: corridor._id,
      segments: preparedSegments,
      evidenceBySegment,
      countryPack
    });
    // Skip re-queuing attributes already confirmed or dismissed by an engineer
    const verificationTasks = rawVerificationTasks.filter(
      (t) => !resolvedTaskKeys.has(`${t.segmentCode}::${t.missingAttribute}`)
    );

    const candidateZones = generateCandidateSafetyZones(corridor._id, preparedSegments, countryPack);

    corridor.analysisStatus.progressPct = 90;
    corridor.analysisStatus.stage = 'Persisting geospatial segments, evidence ledger & verification queue';
    await corridor.save();

    // 8. Stable-ID upsert for RoadSegments (preserves _id links) & clean refresh of derived snapshots
    const activeSegmentIds = preparedSegments.map((s) => s._id);
    if (preparedSegments.length > 0) {
      await RoadSegment.bulkWrite(
        preparedSegments.map((seg) => ({
          replaceOne: {
            filter: { _id: seg._id },
            replacement: seg,
            upsert: true
          }
        })),
        { ordered: false }
      );
    }
    await Promise.all([
      RoadSegment.deleteMany({ corridorId: corridor._id, _id: { $nin: activeSegmentIds } }),
      EvidenceRecord.deleteMany({ corridorId: corridor._id }),
      RiskAssessment.deleteMany({ corridorId: corridor._id }),
      UncertaintyResult.deleteMany({ corridorId: corridor._id }),
      VerificationTask.deleteMany({ corridorId: corridor._id, status: 'PENDING' }),
      SafetyZone.deleteMany({ corridorId: corridor._id })
    ]);

    await Promise.all([
      EvidenceRecord.insertMany(allEvidenceDocs),
      RiskAssessment.insertMany(riskDocs),
      UncertaintyResult.insertMany(uncDocs),
      verificationTasks.length > 0 ? VerificationTask.insertMany(verificationTasks) : Promise.resolve(),
      candidateZones.length > 0 ? SafetyZone.insertMany(candidateZones) : Promise.resolve()
    ]);

    // Determine effective provenance mode
    let activeProvenanceMode = corridor.provenanceMode;
    const hasSynth = refreshedObs.some((o) => o.provenanceStatus === 'SYNTHETIC' && o.acceptedForAnalysis);
    const hasRealSpeed = refreshedObs.some((o) => o.provenanceStatus === 'OBSERVED' && o.acceptedForAnalysis);
    if (hasSynth && !hasRealSpeed) {
      activeProvenanceMode = 'SYNTHETIC_DEMO';
    } else if (corridor.provenanceMode === 'SYNTHETIC_DEMO' && !hasSynth) {
      activeProvenanceMode = spatialCache.provenanceMode || 'CACHED_REAL_DATA';
    }

    corridor.totalLengthKm = segResult.totalLengthKm;
    corridor.segmentCount = segResult.segmentCount;
    corridor.evidenceTier = coverage.evidenceTier;
    corridor.provenanceMode = activeProvenanceMode;
    corridor.coverageSummary = coverage;
    corridor.summaryCounts = summaryCounts;
    corridor.analysisStatus = {
      state: 'COMPLETED',
      progressPct: 100,
      stage: 'Analysis complete',
      lastRunAt: new Date(),
      error: null,
      modelVersion: activeConfig.versionTag
    };
    await corridor.save();

    await AuditLog.create({
      eventType: 'CORRIDOR_ANALYSIS_COMPLETED',
      actor: options.actor || 'system',
      corridorId: corridor._id,
      summary: `Analysed ${corridor.name}: ${segResult.segmentCount} segments (${segResult.totalLengthKm} km), Tier ${coverage.evidenceTier}`,
      details: {
        summaryCounts,
        verificationTaskCount: verificationTasks.length,
        safetyZoneCount: candidateZones.length,
        iterations,
        randomSeed
      }
    });

    return {
      corridor,
      segmentCount: preparedSegments.length,
      summaryCounts,
      verificationTaskCount: verificationTasks.length,
      safetyZoneCount: candidateZones.length
    };
  } catch (err) {
    corridor.analysisStatus = {
      state: 'FAILED',
      progressPct: 0,
      stage: 'Analysis failed',
      lastRunAt: new Date(),
      error: err.message,
      modelVersion: 'v7.0.0'
    };
    await corridor.save();
    throw err;
  }
}

async function remapObservationsToSegments(observations, preparedSegments) {
  const turf = await import('@turf/turf');
  const bulkOps = [];
  for (const obs of observations) {
    const pt = turf.point(obs.location.coordinates);
    let bestSeg = null;
    let bestD = Infinity;
    for (const seg of preparedSegments) {
      const snapped = turf.nearestPointOnLine(turf.lineString(seg.geometry.coordinates), pt, {
        units: 'kilometers'
      });
      const dM = (snapped.properties.dist ?? 99) * 1000;
      if (dM < bestD) {
        bestD = dM;
        bestSeg = seg;
      }
    }
    if (bestSeg && bestD <= 55) {
      bulkOps.push({
        updateOne: {
          filter: { _id: obs._id },
          update: { $set: { segmentId: bestSeg._id, snapDistanceMetres: Math.round(bestD * 10) / 10 } }
        }
      });
    }
  }
  if (bulkOps.length > 0) {
    await SpeedObservation.bulkWrite(bulkOps);
  }
}

/**
 * 7-Step Genuine Backend Verification Confirmation Workflow (Section 25)
 */
export async function confirmVerificationTaskWorkflow({
  taskId,
  confirmedValue,
  confirmedBy = 'Authorised Highway Safety Engineer',
  evidenceSourceNote = 'Field inspection / verified imagery review'
}) {
  const task = await VerificationTask.findById(taskId);
  if (!task) {
    throw new Error('Verification task not found');
  }
  if (task.status === 'CONFIRMED') {
    throw new Error('Verification task has already been confirmed');
  }

  const segment = await RoadSegment.findById(task.segmentId);
  if (!segment) {
    throw new Error('Associated road segment not found');
  }
  const corridor = await Corridor.findById(task.corridorId);
  const activeConfig = await getOrCreateActiveModelConfig();
  const countryPack = loadCountryPack(corridor?.countryPack || 'india');

  const beforeSnapshot = {
    decisionClass: segment.quickSummary?.decisionClass,
    safetyPriorityScore: segment.quickSummary?.safetyPriorityScore,
    candidateBenchmarkKmh: segment.benchmark?.candidateBenchmarkKmh,
    vruRisk: segment.quickSummary?.vruRisk,
    openHighwayRisk: segment.quickSummary?.openHighwayRisk,
    uncertaintyInterval: [segment.quickSummary?.uncertaintyLower, segment.quickSummary?.uncertaintyUpper],
    evidenceCompleteness: segment.quickSummary?.evidenceCompleteness
  };

  // Step 1: Update Evidence Ledger & Segment Attribute
  const segObj = segment.toObject();
  applyConfirmedAttributeToSegment(segObj, task.missingAttribute, confirmedValue);

  await EvidenceRecord.findOneAndUpdate(
    { segmentId: segment._id, attribute: task.missingAttribute },
    {
      $set: {
        value: confirmedValue,
        status: 'OBSERVED',
        source: `Verified by ${confirmedBy}: ${evidenceSourceNote}`,
        observationDate: new Date(),
        confidence: 0.95,
        requiresVerification: false,
        verifiedBy: confirmedBy
      },
      $inc: { version: 1 }
    },
    { upsert: true, new: true }
  );

  // Step 2: Recalculate Safe-Speed Benchmark
  const updatedBenchmark = evaluateSafeSpeedBenchmark(segObj, countryPack);
  segObj.benchmark = updatedBenchmark;

  // Step 3: Recalculate Speed Mismatch & Dual Risk Indicators
  const updatedMismatch = calculateSpeedMismatch(
    segObj.speedEstimate,
    updatedBenchmark,
    segObj.infrastructure.postedSpeedKmh
  );
  segObj.mismatch = updatedMismatch;

  const updatedRecords = await EvidenceRecord.find({ segmentId: segment._id }).lean();
  const { completeness, confidence } = computeEvidenceCompleteness(updatedRecords);

  const updatedRisk = evaluateSegmentRisk({
    segment: segObj,
    benchmark: updatedBenchmark,
    speedEstimate: segObj.speedEstimate,
    mismatch: updatedMismatch,
    exposure: segObj.exposure,
    evidenceCompleteness: completeness,
    confidenceScore: confidence,
    countryPack
  });

  // Step 4: Recalculate Seeded Monte Carlo Uncertainty
  const [updatedMc] = runCorridorMonteCarlo({
    segments: [segObj],
    baseRisks: [updatedRisk],
    countryPack,
    iterations: activeConfig.monteCarloIterations || env.MONTE_CARLO_ITERATIONS,
    randomSeed: activeConfig.randomSeed || env.RANDOM_SEED
  });

  // Preserve approximate corridor rank interval width scaled by tighter spread
  updatedMc.rankInterval = [
    Math.max(1, (beforeSnapshot.rankLow || 1)),
    Math.max(1, segment.sequenceIndex + 1)
  ];

  // Step 5: Update Priority Classification
  const updatedDecision = classifySelectiveDecision({
    riskResult: updatedRisk,
    uncertaintyResult: updatedMc,
    segment: segObj,
    countryPack
  });

  const newRiskDoc = await RiskAssessment.create({
    corridorId: segment.corridorId,
    segmentId: segment._id,
    modelVersion: activeConfig.versionTag,
    ...updatedRisk,
    decisionClass: updatedDecision.decisionClass,
    actionCategories: updatedDecision.actionCategories,
    explanation: updatedDecision.explanation,
    version: (segment.analysisVersion || 1) + 1
  });

  const newUncDoc = await UncertaintyResult.create({
    corridorId: segment.corridorId,
    segmentId: segment._id,
    ...updatedMc,
    version: (segment.analysisVersion || 1) + 1
  });

  const afterSnapshot = {
    decisionClass: updatedDecision.decisionClass,
    safetyPriorityScore: updatedRisk.safetyPriorityScore,
    candidateBenchmarkKmh: updatedBenchmark.candidateBenchmarkKmh,
    vruRisk: updatedRisk.vruModule.relativeRiskIndicator,
    openHighwayRisk: updatedRisk.openHighwayModule.relativeRiskIndicator,
    uncertaintyInterval: [updatedMc.p10Score, updatedMc.p90Score],
    evidenceCompleteness: completeness
  };

  segment.infrastructure = segObj.infrastructure;
  segment.speedEstimate = segObj.speedEstimate;
  segment.benchmark = updatedBenchmark;
  segment.mismatch = updatedMismatch;
  segment.latestRiskId = newRiskDoc._id;
  segment.latestUncertaintyId = newUncDoc._id;
  segment.analysisVersion = (segment.analysisVersion || 1) + 1;
  segment.quickSummary = {
    safetyPriorityScore: updatedRisk.safetyPriorityScore,
    scoreType: updatedRisk.scoreType,
    vruRisk: updatedRisk.vruModule.relativeRiskIndicator,
    openHighwayRisk: updatedRisk.openHighwayModule.relativeRiskIndicator,
    personalRisk: updatedRisk.personalRiskIndicator,
    collectiveHarm: updatedRisk.collectiveHarmIndicator,
    evidenceCompleteness: completeness,
    confidenceScore: confidence,
    uncertaintyLower: updatedMc.p10Score,
    uncertaintyUpper: updatedMc.p90Score,
    robustnessLabel: updatedMc.robustnessLabel,
    decisionClass: updatedDecision.decisionClass,
    actionCategories: updatedDecision.actionCategories,
    explanation: updatedDecision.explanation
  };
  await segment.save();

  // Step 6: Update Verification Queue & Corridor Summary Counts
  task.status = 'CONFIRMED';
  task.resolution = {
    confirmedValue,
    confirmedBy,
    confirmedAt: new Date(),
    evidenceSourceNote,
    beforeSnapshot,
    afterSnapshot
  };
  await task.save();

  if (corridor) {
    const allSegs = await RoadSegment.find({ corridorId: corridor._id }, { 'quickSummary.decisionClass': 1 }).lean();
    const counts = { PRIORITY_REVIEW: 0, VERIFY_FIRST: 0, MONITOR: 0, CANNOT_ASSESS: 0 };
    for (const s of allSegs) {
      const c = s.quickSummary?.decisionClass || 'CANNOT_ASSESS';
      counts[c] = (counts[c] || 0) + 1;
    }
    corridor.summaryCounts = counts;
    await corridor.save();
  }

  // Step 7: Record Immutable Audit Event
  await AuditLog.create({
    eventType: 'EVIDENCE_VERIFIED_AND_RECALCULATED',
    actor: confirmedBy,
    corridorId: segment.corridorId,
    segmentId: segment._id,
    summary: `Confirmed ${task.missingAttribute}=${confirmedValue} on ${segment.segmentCode}; classification ${beforeSnapshot.decisionClass} -> ${afterSnapshot.decisionClass}`,
    details: {
      taskId: task._id,
      attribute: task.missingAttribute,
      confirmedValue,
      evidenceSourceNote,
      beforeSnapshot,
      afterSnapshot
    }
  });

  return {
    task,
    segment,
    beforeSnapshot,
    afterSnapshot
  };
}

export async function getOrCreateActiveModelConfig() {
  let cfg = await ModelConfiguration.findOne({ active: true });
  if (!cfg) {
    const pack = loadCountryPack('india');
    cfg = await ModelConfiguration.create({
      versionTag: 'v7.0.0',
      active: true,
      countryPack: 'india',
      monteCarloIterations: env.MONTE_CARLO_ITERATIONS,
      randomSeed: env.RANDOM_SEED,
      segmentLengthMetres: env.SEGMENT_LENGTH_METRES,
      scoreWeights: pack.riskModelConfig.scoreWeights,
      exposureWeights: pack.exposureWeights,
      decisionThresholds: pack.riskModelConfig.decisionThresholds,
      assumptionsRegistry: [
        {
          id: 'ASM-01',
          domain: 'Safe System Benchmarks',
          assumption: '30 km/h VRU, 50 km/h lateral junction, 70 km/h undivided head-on candidate screening benchmarks.',
          status: 'VERIFIED_INTERNATIONAL_PRINCIPLE_PROVISIONAL_LOCAL_APPLICATION'
        },
        {
          id: 'ASM-02',
          domain: 'Missing OSM Infrastructure',
          assumption: 'Absent sidewalk/median/maxspeed tags in OSM are recorded as MISSING, never assumed absent or assigned arbitrary legal limits.',
          status: 'CORE_EPISTEMIC_RULE'
        },
        {
          id: 'ASM-03',
          domain: 'Treatment Cost & Effectiveness',
          assumption: 'INR cost bands and percentage risk reduction ranges in country-pack are illustrative planning ranges.',
          status: 'ILLUSTRATIVE_REQUIRES_PWD_SOR_BOQ'
        },
        {
          id: 'ASM-04',
          domain: 'Kinematic Severity Scaling',
          assumption: 'Nilsson/Elvik speed-exponent power scaling represents relative kinetic severity, not individual crash probability.',
          status: 'LITERATURE_SUPPORTED_SCREENING_PROXY'
        }
      ]
    });
  }
  return cfg;
}
