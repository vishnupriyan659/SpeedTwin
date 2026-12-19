import {
  InterventionTracker,
  AdaptiveModelCandidate,
  RoadDesignAssessment
} from '../models/index.js';
import {
  generateAndPersistRoadDesignAssessment,
  reviewRoadDesignAssessment,
  buildCorridorComplianceHeatmap,
  detectSegmentSignageConflicts,
  getSignAuditValidationSummary,
  compareSegmentDayTwilightNight
} from '../services/v10/moduleEnhancementsService.js';
import {
  createInterventionTracker,
  updateInterventionTrackerStatus,
  recordPostImplementationOutcome,
  listEffectivenessKnowledgeBase,
  findSimilarRoadsWithEvidence,
  detectModelDriftStatus,
  proposeAdaptiveModelCandidate,
  reviewAdaptiveModelCandidate,
  rollbackAdaptiveModelCandidate
} from '../services/v10/selfLearningDigitalTwinService.js';
import {
  buildComprehensiveValidationReport,
  generateFieldCsvTemplate
} from '../services/v10/comprehensiveValidationService.js';

// ---- Phase 4: RoadAudit persistence & review ----
export async function listRoadDesignAssessmentsController(req, res, next) {
  try {
    const filter = {};
    if (req.query.corridorId && /^[a-fA-F0-9]{24}$/.test(String(req.query.corridorId))) {
      filter.corridorId = req.query.corridorId;
    }
    const assessments = await RoadDesignAssessment.find(filter)
      .sort({ evaluatedAt: -1, updatedAt: -1 })
      .limit(100)
      .lean();
    res.json({ success: true, count: assessments.length, assessments });
  } catch (err) {
    next(err);
  }
}

export async function generateRoadDesignAssessmentController(req, res, next) {
  try {
    const includeElevation = req.query.includeElevation !== 'false';
    const data = await generateAndPersistRoadDesignAssessment(req.params.segmentId, { includeElevation });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function reviewRoadDesignAssessmentController(req, res, next) {
  try {
    const data = await reviewRoadDesignAssessment(req.params.id, {
      status: req.body?.status,
      notes: req.body?.notes,
      actor: req.user?.name || req.headers['x-speedtwin-actor'] || 'Highway Safety Engineer'
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

// ---- Phase 5: SpeedGuard privacy-preserving heatmap ----
export async function getCorridorComplianceHeatmapController(req, res, next) {
  try {
    const data = await buildCorridorComplianceHeatmap(req.params.corridorId);
    res.json({ success: true, heatmap: data });
  } catch (err) {
    next(err);
  }
}

// ---- Phase 6: SignAudit conflicts & validation summary ----
export async function getSignageConflictsController(req, res, next) {
  try {
    const data = await detectSegmentSignageConflicts(req.params.segmentId);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function getSignAuditValidationController(req, res, next) {
  try {
    const data = await getSignAuditValidationSummary(req.query.corridorId || null);
    res.json({ success: true, validation: data });
  } catch (err) {
    next(err);
  }
}

// ---- Phase 7: NightSight paired Day/Twilight/Night comparison ----
export async function compareDayTwilightNightController(req, res, next) {
  try {
    const data = await compareSegmentDayTwilightNight(req.params.segmentId);
    res.json({ success: true, comparison: data });
  } catch (err) {
    next(err);
  }
}

// ---- Phase 8: Self-Learning Rural Safety Digital Twin ----
export async function listInterventionTrackersController(req, res, next) {
  try {
    const filter = {};
    if (req.query.corridorId) filter.corridorId = req.query.corridorId;
    if (req.query.status) filter.status = req.query.status;
    const trackers = await InterventionTracker.find(filter).sort({ updatedAt: -1 }).limit(100).lean();
    res.json({ success: true, count: trackers.length, trackers });
  } catch (err) {
    next(err);
  }
}

export async function createInterventionTrackerController(req, res, next) {
  try {
    const tracker = await createInterventionTracker({
      ...(req.body || {}),
      actor: req.user?.name || req.headers['x-speedtwin-actor'] || 'Highway Safety Engineer'
    });
    res.status(201).json({ success: true, tracker });
  } catch (err) {
    next(err);
  }
}

export async function getInterventionTrackerController(req, res, next) {
  try {
    const tracker = await InterventionTracker.findById(req.params.id).lean();
    if (!tracker) return res.status(404).json({ success: false, error: 'InterventionTracker not found.' });
    res.json({ success: true, tracker });
  } catch (err) {
    next(err);
  }
}

export async function updateInterventionStatusController(req, res, next) {
  try {
    const tracker = await updateInterventionTrackerStatus(req.params.id, {
      status: req.body?.status,
      actualCostINR: req.body?.actualCostINR,
      notes: req.body?.notes,
      actor: req.user?.name || req.headers['x-speedtwin-actor'] || 'Highway Safety Engineer'
    });
    res.json({ success: true, tracker });
  } catch (err) {
    next(err);
  }
}

export async function recordInterventionOutcomeController(req, res, next) {
  try {
    const tracker = await recordPostImplementationOutcome(req.params.id, {
      ...(req.body || {}),
      actor: req.user?.name || req.headers['x-speedtwin-actor'] || 'Highway Safety Engineer'
    });
    res.json({ success: true, tracker });
  } catch (err) {
    next(err);
  }
}

export async function getKnowledgeBaseController(req, res, next) {
  try {
    const data = await listEffectivenessKnowledgeBase({
      includeSimulated: req.query.includeSimulated === 'true'
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function getSimilarRoadsController(req, res, next) {
  try {
    const data = await findSimilarRoadsWithEvidence(req.params.segmentId, {
      limit: req.query.limit
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function getModelDriftController(_req, res, next) {
  try {
    const drift = await detectModelDriftStatus();
    res.json({ success: true, drift });
  } catch (err) {
    next(err);
  }
}

export async function listAdaptiveCandidatesController(_req, res, next) {
  try {
    const candidates = await AdaptiveModelCandidate.find().sort({ createdAt: -1 }).limit(50).lean();
    res.json({ success: true, count: candidates.length, candidates });
  } catch (err) {
    next(err);
  }
}

export async function proposeAdaptiveCandidateController(req, res, next) {
  try {
    const result = await proposeAdaptiveModelCandidate({
      targetModule: req.body?.targetModule,
      allowSimulatedDryRun: req.body?.allowSimulatedDryRun === true,
      actor: req.user?.name || req.headers['x-speedtwin-actor'] || 'Self-Learning Digital Twin Engine'
    });
    res.status(result.created ? 201 : 200).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function reviewAdaptiveCandidateController(req, res, next) {
  try {
    const candidate = await reviewAdaptiveModelCandidate(req.params.id, {
      decision: req.body?.decision,
      notes: req.body?.notes,
      actor: req.user?.name || req.headers['x-speedtwin-actor'] || 'Chief Road Safety Engineer'
    });
    res.json({ success: true, candidate });
  } catch (err) {
    next(err);
  }
}

export async function rollbackAdaptiveCandidateController(req, res, next) {
  try {
    const candidate = await rollbackAdaptiveModelCandidate(req.params.id, {
      reason: req.body?.reason,
      actor: req.user?.name || req.headers['x-speedtwin-actor'] || 'Chief Road Safety Engineer'
    });
    res.json({ success: true, candidate });
  } catch (err) {
    next(err);
  }
}

// ---- Phase 9: Comprehensive Scientific Validation & 7 CSV Templates ----
export async function getComprehensiveValidationController(req, res, next) {
  try {
    const report = await buildComprehensiveValidationReport({
      corridorId: req.query.corridorId || null
    });
    res.json({ success: true, report });
  } catch (err) {
    next(err);
  }
}

export async function downloadFieldTemplateByTypeController(req, res, next) {
  try {
    const { filename, csv } = generateFieldCsvTemplate(req.params.type);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
}
