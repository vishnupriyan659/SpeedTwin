import mongoose from 'mongoose';

const dynamicCorridorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    startCoordinate: { type: [Number], required: true },
    endCoordinate: { type: [Number], required: true },
    startLabel: { type: String, default: 'Selected Start Point' },
    endLabel: { type: String, default: 'Selected End Point' },
    osmWayIds: [{ type: String }],
    connectivityVerified: { type: Boolean, default: false },
    totalLengthKm: { type: Number, default: 0 },
    coverageSummary: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

export const DynamicCorridor =
  mongoose.models.DynamicCorridor || mongoose.model('DynamicCorridor', dynamicCorridorSchema);
