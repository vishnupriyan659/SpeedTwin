import { AuditLog } from '../models/index.js';
import { loadCountryPack } from '../config/countryPack.js';
import { env } from '../config/env.js';
import { getOrCreateActiveModelConfig } from '../services/corridorPipelineService.js';

export async function getSettings(_req, res, next) {
  try {
    const modelConfig = await getOrCreateActiveModelConfig();
    const countryPack = loadCountryPack(modelConfig.countryPack || 'india');

    res.json({
      success: true,
      modelConfig,
      countryPack,
      runtimeFlags: {
        demoMode: env.DEMO_MODE,
        allowSyntheticDemo: env.ALLOW_SYNTHETIC_DEMO,
        mapillaryConfigured: Boolean(env.MAPILLARY_ACCESS_TOKEN)
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(req, res, next) {
  try {
    const cfg = await getOrCreateActiveModelConfig();
    const {
      monteCarloIterations,
      randomSeed,
      segmentLengthMetres,
      scoreWeights,
      exposureWeights,
      decisionThresholds
    } = req.body || {};

    if (monteCarloIterations !== undefined) {
      cfg.monteCarloIterations = Math.max(100, Math.min(5000, Number(monteCarloIterations)));
    }
    if (randomSeed !== undefined) {
      cfg.randomSeed = Number(randomSeed);
    }
    if (segmentLengthMetres !== undefined) {
      cfg.segmentLengthMetres = Math.max(50, Math.min(500, Number(segmentLengthMetres)));
    }
    if (scoreWeights && typeof scoreWeights === 'object') {
      cfg.scoreWeights = { ...cfg.scoreWeights, ...scoreWeights };
      cfg.markModified('scoreWeights');
    }
    if (exposureWeights && typeof exposureWeights === 'object') {
      cfg.exposureWeights = { ...cfg.exposureWeights, ...exposureWeights };
      cfg.markModified('exposureWeights');
    }
    if (decisionThresholds && typeof decisionThresholds === 'object') {
      cfg.decisionThresholds = { ...cfg.decisionThresholds, ...decisionThresholds };
      cfg.markModified('decisionThresholds');
    }

    await cfg.save();

    await AuditLog.create({
      eventType: 'MODEL_CONFIGURATION_UPDATED',
      actor: req.actorName || 'engineer',
      summary: `Updated model configuration (${cfg.versionTag}): MC iterations=${cfg.monteCarloIterations}, seed=${cfg.randomSeed}`,
      details: {
        monteCarloIterations: cfg.monteCarloIterations,
        randomSeed: cfg.randomSeed,
        scoreWeights: cfg.scoreWeights,
        decisionThresholds: cfg.decisionThresholds
      }
    });

    res.json({
      success: true,
      modelConfig: cfg
    });
  } catch (err) {
    next(err);
  }
}
