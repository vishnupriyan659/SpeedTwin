import mongoose from 'mongoose';

const validationResultSchema = new mongoose.Schema(
  {
    runCode: { type: String, required: true, index: true },
    executedAt: { type: Date, default: Date.now },
    referenceDatasetSummary: { type: mongoose.Schema.Types.Mixed, required: true },
    contextClassificationMetrics: { type: mongoose.Schema.Types.Mixed, required: true },
    speedEstimationMetrics: { type: mongoose.Schema.Types.Mixed, required: true },
    selectivePredictionAnalysis: { type: mongoose.Schema.Types.Mixed, required: true },
    missingDataStressTest: { type: mongoose.Schema.Types.Mixed, required: true },
    verificationStrategyComparison: { type: mongoose.Schema.Types.Mixed, required: true },
    budgetStrategyComparison: { type: mongoose.Schema.Types.Mixed, required: true },
    ablationStudies: [{ type: mongoose.Schema.Types.Mixed }],
    liveIntelligenceMetrics: { type: mongoose.Schema.Types.Mixed, default: {} },
    ps1FiveModuleValidation: { type: mongoose.Schema.Types.Mixed, default: {} },
    limitations: [{ type: String }]
  },
  { timestamps: true }
);

export const ValidationResult =
  mongoose.models.ValidationResult || mongoose.model('ValidationResult', validationResultSchema);
