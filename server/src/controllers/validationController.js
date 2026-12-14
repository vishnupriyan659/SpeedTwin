import { ValidationResult, AuditLog } from '../models/index.js';
import { executeScientificValidationRun } from '../services/validationService.js';

export async function listValidationRuns(_req, res, next) {
  try {
    const runs = await ValidationResult.find().sort({ executedAt: -1 }).limit(10).lean();
    res.json({
      success: true,
      latest: runs[0] || null,
      history: runs
    });
  } catch (err) {
    next(err);
  }
}

export async function runScientificValidation(req, res, next) {
  try {
    const corridorId = req.body?.corridorId || null;
    const result = await executeScientificValidationRun({ corridorId });

    await AuditLog.create({
      eventType: 'SCIENTIFIC_VALIDATION_EXECUTED',
      actor: req.actorName || 'researcher',
      corridorId: corridorId || null,
      summary: `Executed scientific validation ${result.runCode} on ${result.referenceDatasetSummary?.corridorEvaluated}`
    });

    res.status(201).json({
      success: true,
      validationResult: result
    });
  } catch (err) {
    next(err);
  }
}
