import mongoose from 'mongoose';

const uncertaintyResultSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    iterations: { type: Number, required: true },
    randomSeed: { type: Number, required: true },
    medianScore: { type: Number, default: null },
    p05Score: { type: Number, default: null },
    p10Score: { type: Number, default: null },
    p25Score: { type: Number, default: null },
    p75Score: { type: Number, default: null },
    p90Score: { type: Number, default: null },
    p95Score: { type: Number, default: null },
    interdecileSpread: { type: Number, default: null },
    rankInterval: { type: [Number], default: [] },
    probExceedReviewThreshold: { type: Number, min: 0, max: 1, default: 0 },
    probTopQuartilePriority: { type: Number, min: 0, max: 1, default: 0 },
    threeLayerUncertainty: {
      dataUncertainty: { type: Number, min: 0, max: 1, default: 0.5 },
      modelUncertainty: { type: Number, min: 0, max: 1, default: 0.5 },
      structuralUncertainty: { type: Number, min: 0, max: 1, default: 0.3 },
      dominantSource: { type: String, default: 'dataUncertainty' },
      influencingAssumptions: [{ type: String }]
    },
    robustnessLabel: {
      type: String,
      enum: ['ROBUST', 'LIKELY', 'CONTESTED'],
      required: true
    },
    attributeSensitivity: [{ type: mongoose.Schema.Types.Mixed }],
    histogramBins: [{ type: mongoose.Schema.Types.Mixed }],
    disclaimer: {
      type: String,
      default: 'Simulation quantiles reflect propagation of modelled parameter and data uncertainty; they are not empirically calibrated crash confidence intervals.'
    },
    version: { type: Number, default: 1 }
  },
  { timestamps: true }
);

export const UncertaintyResult =
  mongoose.models.UncertaintyResult || mongoose.model('UncertaintyResult', uncertaintyResultSchema);
