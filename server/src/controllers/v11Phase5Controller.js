import mongoose from 'mongoose';
import { verifyAuthToken } from './authController.js';
import { FieldValidationExperiment } from '../models/index.js';
import {
  PHASE5_QC_THRESHOLDS,
  createFieldExperiment,
  transitionFieldExperimentStatus,
  appendFieldExperimentGpsBatch,
  recordFieldHazardEncounter,
  deleteUserOwnedObservation,
  runPhase5SpeedPredictionValidation,
  matchHazardsOneToOne,
  computeCohensKappa
} from '../services/v11/phase5FieldValidationService.js';
import {
  PHASE5_PUBLIC_DATASETS_AUDIT,
  runPhase5AblationStudy,
  buildPhase5ImpactFramework,
  buildPhase5ValidationDashboard,
  formatAnonymisedPhase5Csv
} from '../services/v11/phase5AblationAndImpactService.js';

function resolveRequesterId(req) {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (bearer) {
    const decoded = verifyAuthToken(bearer);
    if (decoded) {
      return decoded.id || decoded.email || decoded.name;
    }
  }
  return req.user?.id || req.user?.email || req.body?.ownerUserId || req.headers['x-speedtwin-session'] || 'anon-researcher';
}

function parseCorridorId(req, res) {
  const raw = req.query?.corridorId || req.body?.corridorId || null;
  if (!raw) return { ok: true, corridorId: null };
  if (!mongoose.Types.ObjectId.isValid(String(raw))) {
    res.status(400).json({ success: false, error: 'Invalid corridorId ObjectId format.' });
    return { ok: false, corridorId: null };
  }
  return { ok: true, corridorId: String(raw) };
}

export async function listFieldExperimentsController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const page = Math.max(1, Number(req.query?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 25));
    const filter = {};
    if (parsed.corridorId) filter.corridorId = parsed.corridorId;
    if (req.query?.onlyReal === 'true') filter.isSimulated = false;
    if (req.query?.ownerOnly === 'true') filter.ownerUserId = resolveRequesterId(req);

    const [total, docs] = await Promise.all([
      FieldValidationExperiment.countDocuments(filter),
      FieldValidationExperiment.find(filter)
        .select('-gpsSamples') // Minimise payload & protect raw trajectory coordinates in list view
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
    ]);

    res.json({
      success: true,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      experiments: docs
    });
  } catch (err) {
    next(err);
  }
}

export async function createFieldExperimentController(req, res, next) {
  try {
    const ownerUserId = resolveRequesterId(req);
    const exp = await createFieldExperiment({ ...(req.body || {}), ownerUserId });
    res.status(201).json({ success: true, experiment: exp });
  } catch (err) {
    next(err);
  }
}

export async function transitionFieldExperimentController(req, res, next) {
  try {
    const ownerUserId = resolveRequesterId(req);
    const exp = await transitionFieldExperimentStatus(req.params.experimentId, req.params.action, ownerUserId);
    res.json({ success: true, experiment: exp });
  } catch (err) {
    next(err);
  }
}

export async function uploadFieldExperimentGpsBatchController(req, res, next) {
  try {
    const ownerUserId = resolveRequesterId(req);
    const summary = await appendFieldExperimentGpsBatch(req.params.experimentId, {
      samples: req.body?.samples,
      ownerUserId
    });
    res.status(201).json({ success: true, batch: summary });
  } catch (err) {
    next(err);
  }
}

export async function recordFieldHazardEncounterController(req, res, next) {
  try {
    const ownerUserId = resolveRequesterId(req);
    const encounter = await recordFieldHazardEncounter(req.params.experimentId, req.body || {}, ownerUserId);
    res.status(201).json({ success: true, encounter });
  } catch (err) {
    next(err);
  }
}

export async function deleteUserOwnedObservationController(req, res, next) {
  try {
    const requesterId = resolveRequesterId(req);
    const result = await deleteUserOwnedObservation(req.params.id, requesterId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getPhase5DashboardController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const seed = req.query?.seed != null ? Number(req.query.seed) : 2027;
    const dashboard = await buildPhase5ValidationDashboard({ corridorId: parsed.corridorId, seed });
    res.json({ success: true, dashboard });
  } catch (err) {
    next(err);
  }
}

export async function getPhase5AblationStudyController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const seed = req.query?.seed != null ? Number(req.query.seed) : 2027;
    const devCount = Math.min(30, Math.max(5, Number(req.query?.devCount) || 10));
    const regCount = Math.min(15, Math.max(4, Number(req.query?.regCount) || 5));
    const holdoutCount = Math.min(20, Math.max(5, Number(req.query?.holdoutCount) || 8));
    const study = await runPhase5AblationStudy({
      corridorId: parsed.corridorId,
      seed,
      stressDevCount: devCount,
      stressRegCount: regCount,
      stressHoldoutCount: holdoutCount
    });
    res.json({ success: true, ablation: study });
  } catch (err) {
    next(err);
  }
}

export async function getPhase5ImpactFrameworkController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const impact = await buildPhase5ImpactFramework({ corridorId: parsed.corridorId });
    res.json({ success: true, impact, datasetsAudit: PHASE5_PUBLIC_DATASETS_AUDIT, qcThresholds: PHASE5_QC_THRESHOLDS });
  } catch (err) {
    next(err);
  }
}

export async function evaluateHazardMatchingController(req, res, next) {
  try {
    const { detectedHazards = [], groundTruthHazards = [], toleranceM = 75, routeLengthKm = null } = req.body || {};
    const evaluation = matchHazardsOneToOne(detectedHazards, groundTruthHazards, {
      toleranceM: Number(toleranceM) || 75,
      routeLengthKm: routeLengthKm != null ? Number(routeLengthKm) : null
    });
    res.json({ success: true, evaluation });
  } catch (err) {
    next(err);
  }
}

export async function computeInterReviewerAgreementController(req, res, next) {
  try {
    const { raterA = [], raterB = [] } = req.body || {};
    const agreement = computeCohensKappa(raterA, raterB);
    res.json({ success: true, agreement });
  } catch (err) {
    next(err);
  }
}

export async function exportAnonymisedPhase5ReportController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const dashboard = await buildPhase5ValidationDashboard({ corridorId: parsed.corridorId });
    const format = String(req.query?.format || 'json').toLowerCase();
    if (format === 'csv') {
      const csv = formatAnonymisedPhase5Csv(dashboard);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="speedtwin_v11_phase5_anonymised_report.csv"');
      return res.send(csv);
    }
    res.setHeader('Content-Disposition', 'attachment; filename="speedtwin_v11_phase5_anonymised_report.json"');
    res.json({ success: true, anonymised: true, report: dashboard });
  } catch (err) {
    next(err);
  }
}

export async function getPhase5SpeedValidationController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const speedValidation = await runPhase5SpeedPredictionValidation({ corridorId: parsed.corridorId });
    res.json({ success: true, speedValidation });
  } catch (err) {
    next(err);
  }
}
