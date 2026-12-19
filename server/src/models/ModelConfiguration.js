import mongoose from 'mongoose';

const modelConfigurationSchema = new mongoose.Schema(
  {
    versionTag: { type: String, required: true, unique: true },
    active: { type: Boolean, default: true, index: true },
    countryPack: { type: String, default: 'india' },
    monteCarloIterations: { type: Number, default: 1000 },
    randomSeed: { type: Number, default: 42 },
    segmentLengthMetres: { type: Number, default: 100 },
    scoreWeights: { type: mongoose.Schema.Types.Mixed, required: true },
    exposureWeights: { type: mongoose.Schema.Types.Mixed, required: true },
    decisionThresholds: { type: mongoose.Schema.Types.Mixed, required: true },
    benchmarkOverrides: { type: mongoose.Schema.Types.Mixed, default: {} },
    calibrationVersion: { type: String, default: 'baseline' },
    adaptivePriors: { type: mongoose.Schema.Types.Mixed, default: {} },
    assumptionsRegistry: [{ type: mongoose.Schema.Types.Mixed }]
  },
  { timestamps: true }
);

export const ModelConfiguration =
  mongoose.models.ModelConfiguration || mongoose.model('ModelConfiguration', modelConfigurationSchema);
