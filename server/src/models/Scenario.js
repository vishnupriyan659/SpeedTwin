import mongoose from 'mongoose';

const scenarioSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    name: { type: String, default: 'Hypothetical Engineering Scenario' },
    modifications: { type: mongoose.Schema.Types.Mixed, required: true },
    selectedTreatmentIds: [{ type: String }],
    baselineResult: { type: mongoose.Schema.Types.Mixed, required: true },
    scenarioResult: { type: mongoose.Schema.Types.Mixed, required: true },
    deltas: { type: mongoose.Schema.Types.Mixed, required: true },
    disclaimer: {
      type: String,
      default: 'HYPOTHETICAL SCENARIO SIMULATION — Outputs reflect comparative screening model sensitivity under assumed interventions, not guaranteed real-world crash reductions.'
    }
  },
  { timestamps: true }
);

export const Scenario = mongoose.models.Scenario || mongoose.model('Scenario', scenarioSchema);
