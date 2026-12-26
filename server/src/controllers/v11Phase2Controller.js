import mongoose from 'mongoose';
import {
  syncAndListDatasetRegistry,
  executeSafeDatasetImport,
  rollbackDatasetImport
} from '../services/v11/datasetRegistryService.js';
import { runRuralRoadEnrichmentAudit } from '../services/v11/ruralRoadEnrichmentService.js';
import {
  buildHistoricalCrashIntelligenceReport,
  buildHistoricalWeatherAndNightChecklistReport,
  generateCitKundrathurStudentCsvTemplate,
  syncOfflineFieldQueue
} from '../services/v11/phase2DomainDataService.js';
import {
  buildFieldInspectionPlan,
  formatInspectionPlanCsv
} from '../services/v11/fieldInspectionPlannerService.js';
import {
  runAllPhase2ScientificExperiments,
  buildAcademicDemoBundle
} from '../services/v11/phase2ExperimentsService.js';

function parseCorridorId(req, res) {
  const raw = req.query?.corridorId || req.body?.corridorId || null;
  if (!raw) return { ok: true, corridorId: null };
  if (!mongoose.Types.ObjectId.isValid(String(raw))) {
    res.status(400).json({ success: false, error: 'Invalid corridorId ObjectId format.' });
    return { ok: false, corridorId: null };
  }
  return { ok: true, corridorId: String(raw) };
}

export async function getPhase2DatasetRegistryController(_req, res, next) {
  try {
    const data = await syncAndListDatasetRegistry();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function importPhase2DatasetController(req, res, next) {
  try {
    const actor = req.authUser?.name || req.body?.actor || 'Research Data Engineer';
    const data = await executeSafeDatasetImport({
      datasetId: req.body?.datasetId,
      records: req.body?.records,
      dryRun: req.body?.dryRun !== false,
      actor
    });
    res.status(data.dryRun ? 200 : 201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function rollbackPhase2DatasetImportController(req, res, next) {
  try {
    const actor = req.authUser?.name || req.body?.actor || 'Research Data Engineer';
    const data = await rollbackDatasetImport(req.params.importToken, { actor });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getPhase2EnrichmentCoverageController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await runRuralRoadEnrichmentAudit({ corridorId: parsed.corridorId });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getPhase2CrashIntelligenceController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const data = await buildHistoricalCrashIntelligenceReport({
      corridorId: parsed.corridorId,
      startDate: req.query?.startDate || null,
      endDate: req.query?.endDate || null
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getPhase2HistoricalWeatherController(req, res, next) {
  try {
    const data = buildHistoricalWeatherAndNightChecklistReport({
      corridorSlug: req.query?.corridorSlug || null
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getPhase2InspectionPlannerController(req, res, next) {
  try {
    const parsed = parseCorridorId(req, res);
    if (!parsed.ok) return;
    const budgetMinutes = req.query?.budgetMinutes != null ? Number(req.query.budgetMinutes) : 240;
    const maxSites = req.query?.maxSites != null ? Number(req.query.maxSites) : 25;
    const plan = await buildFieldInspectionPlan({
      corridorId: parsed.corridorId,
      budgetMinutes,
      maxSites
    });

    if (String(req.query?.format || '').toLowerCase() === 'csv') {
      const csv = formatInspectionPlanCsv(plan);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="speedtwin_v11_field_inspection_itinerary.csv"');
      return res.send(csv);
    }

    res.json({ success: true, data: plan });
  } catch (err) {
    next(err);
  }
}

export async function downloadCitStudentCsvTemplateController(_req, res, next) {
  try {
    const tpl = generateCitKundrathurStudentCsvTemplate();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${tpl.filename}"`);
    res.send(tpl.csv);
  } catch (err) {
    next(err);
  }
}

export async function syncOfflineFieldQueueController(req, res, next) {
  try {
    const actor = req.authUser?.name || req.body?.actor || 'Mobile Field Collector';
    const data = await syncOfflineFieldQueue({
      deviceQueueId: req.body?.deviceQueueId || 'mobile-offline-queue',
      pilotScope: req.body?.pilotScope || 'RURAL_CORRIDOR',
      observations: req.body?.observations,
      actor
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getPhase2ExperimentsController(req, res, next) {
  try {
    const seed = req.query?.seed != null && Number.isFinite(Number(req.query.seed)) ? Number(req.query.seed) : 2027;
    const data = await runAllPhase2ScientificExperiments({ seed });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getPhase2AcademicDemoController(_req, res, next) {
  try {
    const data = await buildAcademicDemoBundle();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
