import mongoose from 'mongoose';
import { ScientificEvidenceObservation } from '../models/index.js';
import {
  V11_FIELD_COLLECTION_SAFETY_NOTICE,
  V11_DOMAIN_CSV_TEMPLATES,
  getV11DomainCsvTemplate,
  createScientificObservation,
  reviewScientificObservation,
  importScientificObservationsBatch,
  exportScientificObservationsCsv
} from '../services/v11/scientificEvidenceService.js';
import {
  getV11ValidationOverview,
  evaluateSpeedIntelligenceDomain,
  evaluateRoadAuditDomain,
  evaluateSpeedGuardDomain,
  evaluateSignAuditDomain,
  evaluateNightSightDomain,
  evaluateBudgetOptimiserDomain,
  evaluateInterventionsDomain,
  runAllBaselinesBundle,
  getEvidenceQualityReport,
  getReproducibilityManifest,
  triggerV11ValidationEvaluationRun
} from '../services/v11/v11ScientificValidationService.js';
import { runExtendedUncertaintySensitivityAnalysis } from '../services/v11/baselineAndUncertaintyService.js';
import {
  buildV11ScientificReportPayload,
  formatV11ReportCsv,
  generateV11ScientificReportPdfBuffer
} from '../services/v11/v11ValidationReportService.js';

function parseCorridorId(req, res) {
  const raw = req.query?.corridorId || req.body?.corridorId || null;
  if (!raw) return { ok: true, corridorId: null };
  if (!mongoose.Types.ObjectId.isValid(String(raw))) {
    res.status(400).json({ success: false, error: 'Invalid corridorId ObjectId format.' });
    return { ok: false, corridorId: null };
  }
  return { ok: true, corridorId: String(raw) };
}

function parseSeed(req) {
  const raw = req.query?.seed ?? req.body?.seed;
  return raw != null && Number.isFinite(Number(raw)) ? Number(raw) : 2027;
}

export async function getV11ValidationOverviewController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await getV11ValidationOverview({ corridorId: parsed.corridorId, seed: parseSeed(req) });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11ValidationDomainsController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const overview = await getV11ValidationOverview({ corridorId: parsed.corridorId, seed: parseSeed(req) });
    res.json({
      success: true,
      data: {
        generatedAt: overview.generatedAt,
        algorithmVersion: overview.algorithmVersion,
        datasetVersion: overview.datasetVersion,
        summary: overview.summary,
        templates: Object.keys(V11_DOMAIN_CSV_TEMPLATES).map((k) => ({
          key: k,
          domain: V11_DOMAIN_CSV_TEMPLATES[k].domain,
          filename: V11_DOMAIN_CSV_TEMPLATES[k].filename,
          downloadUrl: `/api/v11/validation/export?template=${k}`
        })),
        domains: overview.domains
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function getV11SpeedValidationController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await evaluateSpeedIntelligenceDomain({ corridorId: parsed.corridorId, seed: parseSeed(req) });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11RoadAuditValidationController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await evaluateRoadAuditDomain({ corridorId: parsed.corridorId });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11SpeedGuardValidationController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await evaluateSpeedGuardDomain({ corridorId: parsed.corridorId, seed: parseSeed(req) });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11SignAuditValidationController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await evaluateSignAuditDomain({ corridorId: parsed.corridorId });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11NightSightValidationController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await evaluateNightSightDomain({ corridorId: parsed.corridorId, seed: parseSeed(req) });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11BudgetValidationController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const budgetINR = req.query?.budgetINR != null && Number.isFinite(Number(req.query.budgetINR))
      ? Number(req.query.budgetINR)
      : 5000000;
    const data = await evaluateBudgetOptimiserDomain({ corridorId: parsed.corridorId, budgetINR });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11InterventionsValidationController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await evaluateInterventionsDomain({ corridorId: parsed.corridorId, seed: parseSeed(req) });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11BaselinesController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const budgetINR = req.query?.budgetINR != null && Number.isFinite(Number(req.query.budgetINR))
      ? Number(req.query.budgetINR)
      : 5000000;
    const data = await runAllBaselinesBundle({ corridorId: parsed.corridorId, seed: parseSeed(req), budgetINR });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11UncertaintyController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const iterations = req.query?.iterations != null ? Math.min(1000, Math.max(100, Number(req.query.iterations) || 300)) : 300;
    const data = await runExtendedUncertaintySensitivityAnalysis({
      corridorId: parsed.corridorId,
      seed: parseSeed(req),
      monteCarloIterations: iterations
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11EvidenceQualityController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await getEvidenceQualityReport({ corridorId: parsed.corridorId });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getV11ReproducibilityController(_req, res, next) {
  try {
    const data = await getReproducibilityManifest();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function listV11ObservationsController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const page = Math.max(1, Number(req.query?.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query?.limit) || 50));
    const filter = {};
    if (parsed.corridorId) filter.corridorId = parsed.corridorId;
    if (req.query?.domain) filter.domain = String(req.query.domain).toUpperCase();
    if (req.query?.evidenceCategory) filter.evidenceCategory = String(req.query.evidenceCategory).toUpperCase();
    if (req.query?.verificationStatus) filter.verificationStatus = String(req.query.verificationStatus).toUpperCase();

    const [total, items] = await Promise.all([
      ScientificEvidenceObservation.countDocuments(filter),
      ScientificEvidenceObservation.find(filter)
        .sort({ observedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
    ]);

    res.json({
      success: true,
      safetyNotice: V11_FIELD_COLLECTION_SAFETY_NOTICE,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      data: items
    });
  } catch (err) {
    next(err);
  }
}

export async function createV11ObservationController(req, res, next) {
  try {
    const actor = req.user?.name || req.user?.email || req.actorName || req.body?.actor || 'Field Collector';
    const result = await createScientificObservation(
      { ...(req.body || {}), ownerUserId: req.user?.id || req.user?.email || req.body?.ownerUserId || null },
      { actor }
    );
    if (!result.accepted) {
      const status = result.errors?.includes('DUPLICATE_OBSERVATION') ? 409 : 400;
      return res.status(status).json({
        success: false,
        errors: result.errors,
        duplicateOf: result.duplicateOf || null
      });
    }
    res.status(201).json({
      success: true,
      safetyNotice: V11_FIELD_COLLECTION_SAFETY_NOTICE,
      data: result.observation
    });
  } catch (err) {
    next(err);
  }
}

export async function reviewV11ObservationController(req, res, next) {
  try {
    const reviewerIdentity = req.user?.name || req.user?.email || req.actorName || req.body?.reviewerIdentity || 'Authorised Safety Reviewer';
    const updated = await reviewScientificObservation(req.params.id, {
      decision: req.body?.decision,
      reviewerIdentity,
      notes: req.body?.notes || '',
      correctedMeasurementValue: req.body?.correctedMeasurementValue,
      correctedMeasurementUnit: req.body?.correctedMeasurementUnit,
      correctedStructuredPayload: req.body?.correctedStructuredPayload
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function importV11ObservationsController(req, res, next) {
  try {
    const actor = req.user?.name || req.user?.email || req.actorName || req.body?.actor || 'Field Data Importer';
    let csvText = req.body?.csvText || '';
    if (req.file?.buffer) {
      csvText = req.file.buffer.toString('utf8');
    }
    const format = req.body?.format || (csvText ? 'csv' : 'json');
    const result = await importScientificObservationsBatch({
      format,
      records: Array.isArray(req.body?.records) ? req.body.records : [],
      csvText,
      defaultDomain: req.body?.domain || null,
      actor
    });
    res.status(201).json({
      success: true,
      safetyNotice: V11_FIELD_COLLECTION_SAFETY_NOTICE,
      data: result
    });
  } catch (err) {
    next(err);
  }
}

export async function evaluateV11ValidationController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const actor = req.user?.name || req.user?.email || req.actorName || req.body?.actor || 'Safety Research Engineer';
    const result = await triggerV11ValidationEvaluationRun({
      corridorId: parsed.corridorId,
      seed: parseSeed(req),
      actor
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function exportV11ValidationController(req, res, next) {
  try {
    if (req.query?.template) {
      const tpl = getV11DomainCsvTemplate(req.query.template);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${tpl.filename}"`);
      return res.send(tpl.csv);
    }

    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;

    if (String(req.query?.scope || '').toLowerCase() === 'observations') {
      const filter = {};
      if (parsed.corridorId) filter.corridorId = parsed.corridorId;
      if (req.query?.domain) filter.domain = String(req.query.domain).toUpperCase();
      const exported = await exportScientificObservationsCsv(filter);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="speedtwin_v11_observations_export.csv"');
      return res.send(exported.csv);
    }

    const format = String(req.query?.format || 'json').toLowerCase();
    const payload = await buildV11ScientificReportPayload({
      corridorId: parsed.corridorId,
      seed: parseSeed(req)
    });

    if (format === 'csv') {
      const csv = formatV11ReportCsv(payload);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="speedtwin_v11_validation_report.csv"');
      return res.send(csv);
    }
    if (format === 'pdf') {
      const pdfBuf = await generateV11ScientificReportPdfBuffer(payload);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="speedtwin_v11_validation_report.pdf"');
      return res.send(pdfBuf);
    }
    if (format !== 'json') {
      return res.status(400).json({ success: false, error: 'Unsupported export format. Use json, csv, or pdf.' });
    }

    res.setHeader('Content-Disposition', 'attachment; filename="speedtwin_v11_validation_report.json"');
    res.json({ success: true, data: payload });
  } catch (err) {
    next(err);
  }
}
