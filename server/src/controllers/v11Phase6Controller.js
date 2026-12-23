import crypto from 'crypto';
import mongoose from 'mongoose';
import { verifyAuthToken } from './authController.js';
import {
  Corridor,
  RoadSegment,
  Phase6InterventionCase,
  Phase6ModelVersion,
  AuditLog
} from '../models/index.js';
import {
  listInterventionLibrary,
  createInterventionProposal,
  transitionInterventionLifecycle,
  freezeInterventionBaseline,
  verifyBaselineIntegrity
} from '../services/v11/phase6/interventionLibraryAndLifecycleService.js';
import {
  assessMonitoringComparability,
  findMatchedControlSegments,
  evaluateInterventionEffectiveness
} from '../services/v11/phase6/counterfactualEvaluationService.js';
import {
  evaluateLearningEligibility,
  rankSegmentInterventionsWithLearning,
  optimisePhase6CorridorBudget,
  runPhase6WhatIfScenario,
  createCandidateModelVersion,
  runShadowModelEvaluation,
  promoteCandidateModelVersion,
  rollbackModelVersion,
  evaluatePhase6ModelDrift,
  buildActiveInspectionQueuePhase6,
  runPhase6HackathonDemo
} from '../services/v11/phase6/selfLearningAndGovernanceService.js';
import { runAllPhase6ScientificExperiments } from '../services/v11/phase6/phase6ExperimentsService.js';
import { roundTo } from '../utils/stats.js';

function resolveActor(req) {
  if (req.user) {
    const actor = req.user.email || req.user.name || req.user.id || 'Authenticated Engineer';
    const userId = req.user.id || req.user.email || actor;
    return { actor, userId };
  }
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (bearer) {
    const decoded = verifyAuthToken(bearer);
    if (decoded) {
      const actor = decoded.email || decoded.name || decoded.id || 'Authenticated Engineer';
      const userId = decoded.id || decoded.email || actor;
      return { actor, userId };
    }
  }
  const actor = req.headers['x-speedtwin-actor'] || req.actorName || 'Highway Safety Engineer';
  const userId = req.headers['x-speedtwin-user-id'] || actor;
  return { actor, userId };
}

function parseOptionalCorridorId(req, res) {
  const raw = req.query?.corridorId || req.body?.corridorId || null;
  if (!raw) return { ok: true, corridorId: null };
  if (!mongoose.Types.ObjectId.isValid(String(raw))) {
    res.status(400).json({ success: false, error: 'Invalid corridorId ObjectId format.' });
    return { ok: false, corridorId: null };
  }
  return { ok: true, corridorId: String(raw) };
}

export async function listPhase6LibraryController(req, res, next) {
  try {
    const result = listInterventionLibrary({
      domain: req.query?.domain || null,
      hazardType: req.query?.hazardType || null
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function listPhase6InterventionsController(req, res, next) {
  try {
    const parsed = parseOptionalCorridorId(req, res);
    if (!parsed.ok) return;

    const page = Math.max(1, Number(req.query?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 25));
    const includeSimulated = req.query?.includeSimulated === 'true';

    const filter = {};
    if (parsed.corridorId) filter.corridorId = parsed.corridorId;
    if (!includeSimulated) filter.isSimulatedDemo = false;
    if (req.query?.status) filter.status = String(req.query.status);
    if (req.query?.domain) filter.domain = String(req.query.domain).toUpperCase();
    if (req.query?.segmentCode) filter.segmentCode = String(req.query.segmentCode);

    const [total, realImplementedCount, realEvaluatedCount, approvedLearningCount, docs] = await Promise.all([
      Phase6InterventionCase.countDocuments(filter),
      Phase6InterventionCase.countDocuments({
        isSimulatedDemo: false,
        status: {
          $in: [
            'IMPLEMENTED',
            'IMPLEMENTATION_VERIFIED',
            'POST_INTERVENTION_MONITORING',
            'EFFECTIVENESS_EVALUATED',
            'LEARNING_CANDIDATE_CREATED',
            'INDEPENDENT_REVIEW',
            'LEARNING_APPROVED'
          ]
        }
      }),
      Phase6InterventionCase.countDocuments({
        isSimulatedDemo: false,
        'evaluationResult.primaryEffectEstimate': { $ne: null }
      }),
      Phase6InterventionCase.countDocuments({
        isSimulatedDemo: false,
        'learningEligibility.status': 'APPROVED_FOR_LEARNING'
      }),
      Phase6InterventionCase.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
    ]);

    res.json({
      success: true,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      empiricalSummary: {
        realImplementedCount,
        realEvaluatedCount,
        approvedLearningCount,
        genuineEmpiricalLearningOccurred: approvedLearningCount > 0
      },
      interventions: docs
    });
  } catch (err) {
    next(err);
  }
}

export async function createPhase6InterventionController(req, res, next) {
  try {
    const { actor, userId } = resolveActor(req);
    const created = await createInterventionProposal({
      ...(req.body || {}),
      actor,
      ownerUserId: userId
    });
    res.status(201).json({ success: true, intervention: created });
  } catch (err) {
    next(err);
  }
}

export async function freezePhase6BaselineController(req, res, next) {
  try {
    const { actor } = resolveActor(req);
    const frozen = await freezeInterventionBaseline(req.params.interventionId, {
      ...(req.body || {}),
      actor
    });
    res.json({ success: true, ...frozen });
  } catch (err) {
    next(err);
  }
}

export async function appendPhase6MonitoringController(req, res, next) {
  try {
    const { actor } = resolveActor(req);
    const doc = await Phase6InterventionCase.findOne({ interventionId: req.params.interventionId });
    if (!doc) {
      return res.status(404).json({
        success: false,
        error: `Phase6InterventionCase "${req.params.interventionId}" not found.`
      });
    }

    const body = req.body || {};
    const rawSamples = Array.isArray(body.rawSpeedSamplesKmh)
      ? body.rawSpeedSamplesKmh.map(Number).filter(Number.isFinite)
      : [];
    const sorted = [...rawSamples].sort((a, b) => a - b);
    const meanSpeed =
      body.meanOperatingSpeedKmh != null
        ? Number(body.meanOperatingSpeedKmh)
        : rawSamples.length > 0
          ? roundTo(rawSamples.reduce((s, v) => s + v, 0) / rawSamples.length, 2)
          : null;
    const medianSpeed =
      body.medianOperatingSpeedKmh != null
        ? Number(body.medianOperatingSpeedKmh)
        : sorted.length > 0
          ? roundTo(sorted[Math.floor(sorted.length / 2)], 2)
          : meanSpeed;
    const p85Speed =
      body.p85OperatingSpeedKmh != null
        ? Number(body.p85OperatingSpeedKmh)
        : sorted.length > 0
          ? roundTo(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.85))], 2)
          : null;
    const variance =
      body.speedVariance != null
        ? Number(body.speedVariance)
        : rawSamples.length >= 2 && meanSpeed != null
          ? roundTo(rawSamples.reduce((s, v) => s + (v - meanSpeed) ** 2, 0) / (rawSamples.length - 1), 2)
          : null;

    const record = {
      recordId: `MON-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      recordedAt: new Date(),
      recordedBy: actor,
      provenanceCategory: doc.isSimulatedDemo ? 'SIMULATED' : body.provenanceCategory || 'FIELD_OBSERVED',
      isSimulated: Boolean(doc.isSimulatedDemo || body.isSimulated),
      observationWindowStart: body.observationWindowStart ? new Date(body.observationWindowStart) : null,
      observationWindowEnd: body.observationWindowEnd ? new Date(body.observationWindowEnd) : null,
      observationPeriodDays: Number(body.observationPeriodDays ?? 30),
      independentSampleCount: Number(body.independentSampleCount ?? rawSamples.length ?? 0),
      meanOperatingSpeedKmh: meanSpeed,
      medianOperatingSpeedKmh: medianSpeed,
      p85OperatingSpeedKmh: p85Speed,
      speedVariance: variance,
      verifiedSpeedCompliancePct: body.verifiedSpeedCompliancePct != null ? Number(body.verifiedSpeedCompliancePct) : null,
      lightingAvailabilityPct: body.lightingAvailabilityPct != null ? Number(body.lightingAvailabilityPct) : null,
      signCorrectionRatePct: body.signCorrectionRatePct != null ? Number(body.signCorrectionRatePct) : null,
      measuredSightDistanceM: body.measuredSightDistanceM != null ? Number(body.measuredSightDistanceM) : null,
      rawSpeedSamplesKmh: rawSamples,
      postTimeSeries: Array.isArray(body.postTimeSeries) ? body.postTimeSeries : [],
      comparabilityContext: body.comparabilityContext || {},
      evidenceIds: Array.isArray(body.evidenceIds) ? body.evidenceIds : [],
      notes: String(body.notes || '')
    };

    doc.postMonitoringRecords.push(record);
    const comparability = assessMonitoringComparability(doc.postMonitoringRecords);
    doc.monitoringStatus = comparability.monitoringStatus;

    if (doc.status === 'IMPLEMENTATION_VERIFIED') {
      const prev = doc.status;
      doc.status = 'POST_INTERVENTION_MONITORING';
      doc.auditTrail.push({
        at: new Date(),
        actor,
        fromStatus: prev,
        toStatus: 'POST_INTERVENTION_MONITORING',
        notes: `Recorded post-intervention monitoring batch ${record.recordId} (${record.independentSampleCount} samples).`
      });
    }

    await doc.save();

    await AuditLog.create({
      eventType: 'V11_PHASE6_POST_MONITORING_RECORDED',
      actor,
      corridorId: doc.corridorId,
      segmentId: doc.segmentId,
      summary: `Appended post-monitoring ${record.recordId} to ${doc.interventionId} (status=${doc.monitoringStatus}).`
    });

    res.status(201).json({
      success: true,
      interventionId: doc.interventionId,
      lifecycleStatus: doc.status,
      monitoringStatus: doc.monitoringStatus,
      comparability,
      record
    });
  } catch (err) {
    next(err);
  }
}

export async function getPhase6MatchedControlController(req, res, next) {
  try {
    const doc = await Phase6InterventionCase.findOne({ interventionId: req.params.interventionId }).lean();
    if (!doc) {
      return res.status(404).json({
        success: false,
        error: `Phase6InterventionCase "${req.params.interventionId}" not found.`
      });
    }

    const treatedSegment = doc.segmentId
      ? await RoadSegment.findById(doc.segmentId).lean()
      : await RoadSegment.findOne({ segmentCode: doc.segmentCode }).lean();

    if (!treatedSegment) {
      return res.status(404).json({
        success: false,
        error: `RoadSegment "${doc.segmentCode}" not found for control matching.`
      });
    }

    // Exclude segments that have active physical implementations so untreated controls are genuinely untreated
    const activeTreatedCodes = await Phase6InterventionCase.distinct('segmentCode', {
      isSimulatedDemo: false,
      status: {
        $in: [
          'IMPLEMENTATION_IN_PROGRESS',
          'IMPLEMENTED',
          'IMPLEMENTATION_VERIFIED',
          'POST_INTERVENTION_MONITORING',
          'EFFECTIVENESS_EVALUATED',
          'LEARNING_APPROVED'
        ]
      }
    });

    const segFilter = {
      segmentCode: { $nin: [treatedSegment.segmentCode, ...activeTreatedCodes] }
    };
    if (treatedSegment.corridorId) segFilter.corridorId = treatedSegment.corridorId;

    let candidates = await RoadSegment.find(segFilter).limit(200).lean();
    if (candidates.length === 0) {
      candidates = await RoadSegment.find({
        segmentCode: { $nin: [treatedSegment.segmentCode, ...activeTreatedCodes] }
      })
        .limit(200)
        .lean();
    }

    const match = await findMatchedControlSegments(treatedSegment, { candidateSegments: candidates });
    res.json({ success: true, interventionId: doc.interventionId, segmentCode: doc.segmentCode, controlMatch: match });
  } catch (err) {
    next(err);
  }
}

export async function evaluatePhase6InterventionController(req, res, next) {
  try {
    const { actor } = resolveActor(req);
    const doc = await Phase6InterventionCase.findOne({ interventionId: req.params.interventionId });
    if (!doc) {
      return res.status(404).json({
        success: false,
        error: `Phase6InterventionCase "${req.params.interventionId}" not found.`
      });
    }

    const activeBaseline =
      doc.baselineVersions.find((b) => b.version === doc.activeBaselineVersion) ||
      doc.baselineVersions[doc.baselineVersions.length - 1];

    if (!activeBaseline) {
      return res.status(400).json({
        success: false,
        error: 'FROZEN_BASELINE_REQUIRED: Freeze a SHA-256 pre-intervention baseline before running effectiveness evaluation.'
      });
    }

    const integrity = verifyBaselineIntegrity(activeBaseline);
    if (!integrity.valid) {
      doc.learningEligibility = {
        ...doc.learningEligibility,
        status: 'NOT_ELIGIBLE',
        evaluatedAt: new Date(),
        reasons: [`FROZEN_BASELINE_INTEGRITY: ${integrity.reason}`]
      };
      await doc.save();
      return res.status(409).json({
        success: false,
        error: `BASELINE_INTEGRITY_VIOLATION: ${integrity.reason}`
      });
    }

    const body = req.body || {};
    const metricKey = body.metricKey || 'meanOperatingSpeedKmh';
    const eligiblePostRecords = doc.isSimulatedDemo
      ? doc.postMonitoringRecords
      : doc.postMonitoringRecords.filter((r) => !r.isSimulated);

    if (eligiblePostRecords.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'NO_VALID_POST_OBSERVATIONS: Record at least one non-simulated post-intervention monitoring batch before evaluation.'
      });
    }

    const treatedPreSamples = Array.isArray(activeBaseline.metrics?.rawSpeedSamplesKmh)
      ? activeBaseline.metrics.rawSpeedSamplesKmh
      : [];
    const treatedPreValue = activeBaseline.metrics?.[metricKey] ?? null;
    const preTimeSeries = Array.isArray(activeBaseline.metrics?.preTimeSeries)
      ? activeBaseline.metrics.preTimeSeries
      : [];

    const treatedPostSamples = eligiblePostRecords.flatMap((r) => r.rawSpeedSamplesKmh || []);
    const postTimeSeries = eligiblePostRecords.flatMap((r) => r.postTimeSeries || []);

    let treatedPostValue = null;
    const recordsWithMetric = eligiblePostRecords.filter((r) => r[metricKey] != null && Number.isFinite(Number(r[metricKey])));
    if (recordsWithMetric.length > 0) {
      const totalN = recordsWithMetric.reduce((s, r) => s + Math.max(1, Number(r.independentSampleCount || 1)), 0);
      treatedPostValue = roundTo(
        recordsWithMetric.reduce((s, r) => s + Number(r[metricKey]) * Math.max(1, Number(r.independentSampleCount || 1)), 0) /
          totalN,
        3
      );
    }

    const treatedSegment = doc.segmentId
      ? await RoadSegment.findById(doc.segmentId).lean()
      : await RoadSegment.findOne({ segmentCode: doc.segmentCode }).lean();
    const matchedControl = treatedSegment ? await findMatchedControlSegments(treatedSegment) : null;

    const evaluationResult = evaluateInterventionEffectiveness({
      metricKey,
      treatedPreSamples,
      treatedPostSamples,
      treatedPreValue,
      treatedPostValue,
      controlPreSamples: Array.isArray(body.controlPreSamples) ? body.controlPreSamples : [],
      controlPostSamples: Array.isArray(body.controlPostSamples) ? body.controlPostSamples : [],
      preTimeSeries,
      postTimeSeries,
      postMonitoringRecords: eligiblePostRecords,
      matchedControlInfo: matchedControl?.selectedControl || null,
      independentSiteCount: 1,
      seed: Number(body.seed) || 2027
    });

    doc.matchedControl = matchedControl;
    doc.evaluationResult = evaluationResult;
    doc.monitoringStatus = evaluationResult.comparability.monitoringStatus;

    if (doc.status === 'POST_INTERVENTION_MONITORING' || doc.status === 'MONITORING_EXTENDED') {
      const prev = doc.status;
      doc.status = 'EFFECTIVENESS_EVALUATED';
      doc.auditTrail.push({
        at: new Date(),
        actor,
        fromStatus: prev,
        toStatus: 'EFFECTIVENESS_EVALUATED',
        notes: `Evaluated via ${evaluationResult.selectedMethod} (effect=${evaluationResult.primaryEffectEstimate}).`
      });
    }

    const eligibility = evaluateLearningEligibility(doc.toObject(), { allowSimulatedShadowDemo: false });
    doc.learningEligibility = {
      status: eligibility.status,
      evaluatedAt: new Date(),
      checks: eligibility.checks,
      reasons: eligibility.reasons,
      reviewedBy: doc.learningEligibility?.reviewedBy || null,
      reviewedAt: doc.learningEligibility?.reviewedAt || null,
      usedInModelVersions: doc.learningEligibility?.usedInModelVersions || []
    };

    await doc.save();

    await AuditLog.create({
      eventType: 'V11_PHASE6_INTERVENTION_EVALUATED',
      actor,
      corridorId: doc.corridorId,
      segmentId: doc.segmentId,
      summary: `Evaluated ${doc.interventionId} via ${evaluationResult.selectedMethod}; eligibility=${eligibility.status}.`
    });

    res.json({
      success: true,
      interventionId: doc.interventionId,
      status: doc.status,
      monitoringStatus: doc.monitoringStatus,
      evaluationResult,
      learningEligibility: eligibility
    });
  } catch (err) {
    next(err);
  }
}

export async function transitionPhase6LifecycleController(req, res, next) {
  try {
    const { actor, userId } = resolveActor(req);
    const updated = await transitionInterventionLifecycle(req.params.interventionId, {
      ...(req.body || {}),
      actor,
      actorUserId: userId
    });
    res.json({ success: true, intervention: updated });
  } catch (err) {
    next(err);
  }
}

export async function getPhase6RecommendationsController(req, res, next) {
  try {
    const codeOrId = String(req.params.segmentCode || '').trim();
    let segment = await RoadSegment.findOne({ segmentCode: codeOrId }).lean();
    if (!segment && mongoose.Types.ObjectId.isValid(codeOrId)) {
      segment = await RoadSegment.findById(codeOrId).lean();
    }
    if (!segment) {
      return res.status(404).json({
        success: false,
        error: `RoadSegment "${codeOrId}" not found.`
      });
    }

    const approvedModel = await Phase6ModelVersion.findOne({
      status: 'CURRENT_APPROVED',
      isSimulatedDemo: false
    }).lean();

    const learnedPriors = approvedModel?.learnedEffectPriors || {};
    const modelVersion = approvedModel?.version || 'speedtwin-v11.6.0-baseline';
    const ranking = rankSegmentInterventionsWithLearning({
      segment,
      learnedPriors,
      modelVersion,
      includeSimulatedPriors: false
    });

    res.json({
      success: true,
      empiricalLearningActive: Object.keys(learnedPriors).length > 0,
      approvedPriorsCount: Object.keys(learnedPriors).length,
      ...ranking
    });
  } catch (err) {
    next(err);
  }
}

export async function comparePhase6BudgetStrategiesController(req, res, next) {
  try {
    const parsed = parseOptionalCorridorId(req, res);
    if (!parsed.ok) return;

    const rawBudget = req.body?.budgetINR ?? 500000;
    const numBudget = Number(rawBudget);
    if (!Number.isFinite(numBudget) || numBudget < 0) {
      return res.status(400).json({
        success: false,
        error: 'budgetINR must be a finite non-negative number.'
      });
    }

    let filter = {};
    if (parsed.corridorId) {
      filter.corridorId = parsed.corridorId;
    } else if (req.body?.corridorSlug) {
      const cor = await Corridor.findOne({ slug: String(req.body.corridorSlug) }).lean();
      if (cor) filter.corridorId = cor._id;
    } else {
      const firstCor = await Corridor.findOne().sort({ createdAt: 1 }).lean();
      if (firstCor) filter.corridorId = firstCor._id;
    }

    const segments = await RoadSegment.find(filter).sort({ sequenceIndex: 1 }).limit(120).lean();
    const approvedModel = await Phase6ModelVersion.findOne({
      status: 'CURRENT_APPROVED',
      isSimulatedDemo: false
    }).lean();

    const result = optimisePhase6CorridorBudget({
      segments,
      budgetINR: numBudget,
      learnedPriors: approvedModel?.learnedEffectPriors || {},
      includeSimulatedPriors: false
    });

    res.json({
      success: true,
      activeModelVersion: approvedModel?.version || 'speedtwin-v11.6.0-baseline',
      segmentsAnalysed: segments.length,
      ...result
    });
  } catch (err) {
    next(err);
  }
}

export async function simulatePhase6WhatIfScenarioController(req, res, next) {
  try {
    const { segmentCode = null, segmentId = null, interventionTypeIds = [] } = req.body || {};
    if (!Array.isArray(interventionTypeIds) || interventionTypeIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'interventionTypeIds must be a non-empty array of valid Phase 6 library intervention IDs.'
      });
    }

    let segment = null;
    if (segmentId && mongoose.Types.ObjectId.isValid(String(segmentId))) {
      segment = await RoadSegment.findById(segmentId).lean();
    } else if (segmentCode) {
      segment = await RoadSegment.findOne({ segmentCode: String(segmentCode) }).lean();
    }
    if ((segmentCode || segmentId) && !segment) {
      return res.status(404).json({
        success: false,
        error: `RoadSegment "${segmentCode || segmentId}" not found.`
      });
    }

    const approvedModel = await Phase6ModelVersion.findOne({
      status: 'CURRENT_APPROVED',
      isSimulatedDemo: false
    }).lean();

    const simulation = runPhase6WhatIfScenario({
      segment,
      interventionTypeIds,
      learnedPriors: approvedModel?.learnedEffectPriors || {}
    });

    if (simulation.selectedInterventions.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'None of the supplied interventionTypeIds matched the Phase 6 Intervention Knowledge Library.'
      });
    }

    res.json({ success: true, simulation });
  } catch (err) {
    next(err);
  }
}

export async function listPhase6ModelsController(req, res, next) {
  try {
    const includeSimulated = req.query?.includeSimulated === 'true';
    const filter = includeSimulated ? {} : { isSimulatedDemo: false };

    const [models, recentAudits] = await Promise.all([
      Phase6ModelVersion.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
      AuditLog.find({ eventType: /^V11_PHASE6_/ }).sort({ createdAt: -1 }).limit(30).lean()
    ]);

    const currentApproved = models.find((m) => m.status === 'CURRENT_APPROVED' && !m.isSimulatedDemo) || null;

    res.json({
      success: true,
      activeProductionVersion: currentApproved?.version || 'speedtwin-v11.6.0-baseline',
      productionRecommendationsChangedFromBaseline: Boolean(currentApproved),
      models,
      recentAuditTrail: recentAudits
    });
  } catch (err) {
    next(err);
  }
}

export async function createPhase6CandidateModelController(req, res, next) {
  try {
    const { actor } = resolveActor(req);
    const body = req.body || {};
    const allowSimulatedShadowDemo = Boolean(body.allowSimulatedShadowDemo);

    const caseFilter = {};
    if (Array.isArray(body.interventionIds) && body.interventionIds.length > 0) {
      caseFilter.interventionId = { $in: body.interventionIds };
    }
    if (!allowSimulatedShadowDemo) {
      caseFilter.isSimulatedDemo = false;
    }

    const cases = await Phase6InterventionCase.find(caseFilter).lean();
    const currentApproved = await Phase6ModelVersion.findOne({
      status: 'CURRENT_APPROVED',
      isSimulatedDemo: false
    }).lean();

    const result = await createCandidateModelVersion({
      parentVersion: currentApproved?.version || 'speedtwin-v11.6.0-baseline',
      cases,
      allowSimulatedShadowDemo,
      changeReasons: Array.isArray(body.changeReasons) ? body.changeReasons : [],
      actor
    });

    res.status(result.created ? 201 : 200).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function shadowEvaluatePhase6ModelController(req, res, next) {
  try {
    const parsed = parseOptionalCorridorId(req, res);
    if (!parsed.ok) return;
    const segments = await RoadSegment.find(parsed.corridorId ? { corridorId: parsed.corridorId } : {})
      .sort({ sequenceIndex: 1 })
      .limit(25)
      .lean();
    const result = await runShadowModelEvaluation(req.params.modelId, segments);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function promotePhase6ModelController(req, res, next) {
  try {
    const { actor } = resolveActor(req);
    const promoted = await promoteCandidateModelVersion(req.params.modelId, {
      reviewerIdentity: actor,
      notes: req.body?.notes || ''
    });
    res.json({ success: true, model: promoted });
  } catch (err) {
    next(err);
  }
}

export async function rollbackPhase6ModelController(req, res, next) {
  try {
    const { actor } = resolveActor(req);
    const result = await rollbackModelVersion(req.params.modelId, {
      reviewerIdentity: actor,
      reason: req.body?.reason || 'Manual safety rollback'
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getPhase6DriftReportController(_req, res, next) {
  try {
    const drift = await evaluatePhase6ModelDrift();
    res.json({ success: true, drift });
  } catch (err) {
    next(err);
  }
}

export async function getPhase6InspectionPrioritiesController(req, res, next) {
  try {
    const parsed = parseOptionalCorridorId(req, res);
    if (!parsed.ok) return;
    const limit = Math.min(50, Math.max(1, Number(req.query?.limit) || 15));
    const seed = Number(req.query?.seed) || 2027;
    const priorities = await buildActiveInspectionQueuePhase6({
      corridorId: parsed.corridorId,
      limit,
      seed
    });
    res.json({ success: true, ...priorities });
  } catch (err) {
    next(err);
  }
}

export async function getPhase6HackathonDemoController(req, res, next) {
  try {
    const corridorSlug = req.query?.corridorSlug || 'nh332-koliyanur-valavanur-tn';
    const seed = Number(req.query?.seed) || 2027;
    const demo = await runPhase6HackathonDemo({ corridorSlug, seed });
    res.json({ success: true, demo });
  } catch (err) {
    next(err);
  }
}

export async function getPhase6ExperimentsController(req, res, next) {
  try {
    const seed = Number(req.query?.seed) || 2027;
    const suite = await runAllPhase6ScientificExperiments({ seed });
    res.json({ success: true, suite });
  } catch (err) {
    next(err);
  }
}

export async function exportPhase6ScientificReportController(req, res, next) {
  try {
    const format = String(req.query?.format || 'json').toLowerCase();
    const [realCases, models, drift] = await Promise.all([
      Phase6InterventionCase.find({ isSimulatedDemo: false }).sort({ createdAt: -1 }).limit(200).lean(),
      Phase6ModelVersion.find({ isSimulatedDemo: false }).sort({ createdAt: -1 }).limit(50).lean(),
      evaluatePhase6ModelDrift()
    ]);

    const anonymisedInterventions = realCases.map((c) => ({
      interventionId: c.interventionId,
      corridorCode: c.corridorCode,
      segmentCode: c.segmentCode,
      domain: c.domain,
      interventionTypeId: c.interventionTypeId,
      roadContext: c.roadContext,
      status: c.status,
      monitoringStatus: c.monitoringStatus,
      activeBaselineVersion: c.activeBaselineVersion,
      selectedMethod: c.evaluationResult?.selectedMethod || null,
      primaryEffectEstimate: c.evaluationResult?.primaryEffectEstimate ?? null,
      primaryCi95: c.evaluationResult?.primaryCi95 || null,
      learningEligibilityStatus: c.learningEligibility?.status || 'NOT_ELIGIBLE',
      estimatedCostINR: c.estimatedCostINR,
      estimatedCostSource: c.estimatedCostSource,
      actualCostINR: c.actualCostINR
    }));

    const report = {
      reportSchema: 'speedtwin-v11-phase6-scientific-export-1.0',
      generatedAt: new Date().toISOString(),
      anonymised: true,
      personalIdentifiersIncluded: false,
      empiricalHonestySummary: {
        realInterventionsCount: realCases.length,
        realEvaluatedCount: realCases.filter((c) => c.evaluationResult?.primaryEffectEstimate != null).length,
        approvedProductionModelsCount: models.filter((m) => m.status === 'CURRENT_APPROVED').length,
        genuineEmpiricalLearningOccurred: models.some((m) => m.status === 'CURRENT_APPROVED')
      },
      driftStatus: drift,
      interventions: anonymisedInterventions,
      modelGovernanceVersions: models.map((m) => ({
        modelId: m.modelId,
        version: m.version,
        parentVersion: m.parentVersion,
        status: m.status,
        eligibleEvidenceCount: m.eligibleEvidenceIds?.length || 0,
        trainingMethodology: m.trainingMethodology,
        promotedAt: m.promotedAt,
        rolledBackAt: m.rolledBackAt
      }))
    };

    if (format === 'csv') {
      const header = [
        'interventionId',
        'corridorCode',
        'segmentCode',
        'domain',
        'interventionTypeId',
        'roadContext',
        'status',
        'monitoringStatus',
        'selectedMethod',
        'primaryEffectEstimate',
        'learningEligibilityStatus',
        'estimatedCostINR',
        'estimatedCostSource'
      ].join(',');
      const rows = anonymisedInterventions.map((r) =>
        [
          r.interventionId,
          r.corridorCode,
          r.segmentCode,
          r.domain,
          r.interventionTypeId,
          r.roadContext,
          r.status,
          r.monitoringStatus,
          r.selectedMethod || '',
          r.primaryEffectEstimate ?? '',
          r.learningEligibilityStatus,
          r.estimatedCostINR ?? '',
          r.estimatedCostSource
        ]
          .map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`)
          .join(',')
      );
      const csv = [header, ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="speedtwin_v11_phase6_digital_twin_report.csv"');
      return res.send(csv);
    }

    res.setHeader('Content-Disposition', 'attachment; filename="speedtwin_v11_phase6_digital_twin_report.json"');
    res.json({ success: true, anonymised: true, report });
  } catch (err) {
    next(err);
  }
}
