import { Corridor, RoadSegment, BudgetPlan, AuditLog } from '../models/index.js';
import { loadCountryPack } from '../config/countryPack.js';
import { getOrCreateActiveModelConfig } from '../services/corridorPipelineService.js';
import { optimiseCorridorBudget } from '../services/optimisation/budgetOptimiserService.js';

export async function runBudgetOptimisation(req, res, next) {
  try {
    const { corridorId, budgetINR, persistPlan } = req.validatedBody;
    const corridor = await Corridor.findById(corridorId).lean();
    if (!corridor) {
      return res.status(404).json({ success: false, error: 'Corridor not found' });
    }

    const segments = await RoadSegment.find({ corridorId: corridor._id })
      .sort({ sequenceIndex: 1 })
      .lean();
    if (segments.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Corridor has no analysed road segments yet. Run corridor analysis first.'
      });
    }

    const cfg = await getOrCreateActiveModelConfig();
    const pack = loadCountryPack(corridor.countryPack || cfg.countryPack || 'india');

    const result = optimiseCorridorBudget({
      segments,
      budgetINR,
      countryPack: pack
    });

    let savedPlan = null;
    if (persistPlan) {
      savedPlan = await BudgetPlan.create({
        corridorId: corridor._id,
        ...result
      });
      await AuditLog.create({
        eventType: 'BUDGET_PLAN_OPTIMISED',
        actor: req.actorName || 'engineer',
        corridorId: corridor._id,
        summary: `Optimised INR ${Number(budgetINR).toLocaleString('en-IN')} budget for ${corridor.name}: ${result.selectedAllocations.length} interventions, relative benefit ${result.estimatedRelativeBenefit}`
      });
    }

    res.json({
      success: true,
      corridorName: corridor.name,
      ...result,
      savedPlanId: savedPlan?._id || null
    });
  } catch (err) {
    next(err);
  }
}

export async function listBudgetPlans(req, res, next) {
  try {
    const filter = {};
    if (req.query.corridorId) filter.corridorId = req.query.corridorId;
    const plans = await BudgetPlan.find(filter).sort({ createdAt: -1 }).limit(25).lean();
    res.json({ success: true, plans });
  } catch (err) {
    next(err);
  }
}
