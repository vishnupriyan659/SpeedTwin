import { RoadSegment, Corridor, Scenario, AuditLog } from '../models/index.js';
import { loadCountryPack } from '../config/countryPack.js';
import { getOrCreateActiveModelConfig } from '../services/corridorPipelineService.js';
import { simulateHypotheticalScenario } from '../services/interventions/interventionService.js';

export async function listInterventions(_req, res, next) {
  try {
    const cfg = await getOrCreateActiveModelConfig();
    const pack = loadCountryPack(cfg.countryPack || 'india');
    res.json({
      success: true,
      countryPack: pack.countryName,
      currency: pack.currency,
      treatments: pack.treatments || []
    });
  } catch (err) {
    next(err);
  }
}

export async function evaluateScenario(req, res, next) {
  try {
    const {
      segmentId,
      name,
      modifications,
      selectedTreatmentIds,
      effectivenessPosition,
      persistScenario
    } = req.validatedBody;

    const segment = await RoadSegment.findById(segmentId).lean();
    if (!segment) {
      return res.status(404).json({ success: false, error: 'Road segment not found' });
    }

    const corridor = await Corridor.findById(segment.corridorId).lean();
    const cfg = await getOrCreateActiveModelConfig();
    const pack = loadCountryPack(corridor?.countryPack || cfg.countryPack || 'india');

    const simulation = simulateHypotheticalScenario({
      segment,
      modifications,
      selectedTreatmentIds,
      effectivenessPosition,
      countryPack: pack
    });

    let savedScenario = null;
    if (persistScenario) {
      savedScenario = await Scenario.create({
        corridorId: segment.corridorId,
        segmentId: segment._id,
        name,
        modifications,
        selectedTreatmentIds,
        baselineResult: simulation.baselineResult,
        scenarioResult: simulation.scenarioResult,
        deltas: simulation.deltas,
        disclaimer: simulation.disclaimer
      });

      await AuditLog.create({
        eventType: 'HYPOTHETICAL_SCENARIO_SAVED',
        actor: req.actorName || 'engineer',
        corridorId: segment.corridorId,
        segmentId: segment._id,
        summary: `Evaluated hypothetical scenario "${name}" on ${segment.segmentCode}`
      });
    }

    res.json({
      success: true,
      segmentCode: segment.segmentCode,
      ...simulation,
      savedScenario
    });
  } catch (err) {
    next(err);
  }
}

export async function listScenarios(req, res, next) {
  try {
    const filter = {};
    if (req.query.corridorId) filter.corridorId = req.query.corridorId;
    if (req.query.segmentId) filter.segmentId = req.query.segmentId;
    const scenarios = await Scenario.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ success: true, scenarios });
  } catch (err) {
    next(err);
  }
}
