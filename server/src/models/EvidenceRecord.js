import mongoose from 'mongoose';

const evidenceRecordSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    attribute: { type: String, required: true, index: true },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
    unit: { type: String, default: null },
    status: {
      type: String,
      enum: ['OBSERVED', 'INFERRED', 'CONFLICTING', 'MISSING', 'SYNTHETIC'],
      required: true
    },
    source: { type: String, default: null },
    observationDate: { type: Date, default: null },
    confidence: { type: Number, min: 0, max: 1, default: null },
    processingMethod: { type: String, default: '' },
    knownLimitations: { type: String, default: '' },
    requiresVerification: { type: Boolean, default: false },
    verifiedBy: { type: String, default: null },
    version: { type: Number, default: 1 }
  },
  { timestamps: true }
);

evidenceRecordSchema.index({ segmentId: 1, attribute: 1 });

export const EvidenceRecord =
  mongoose.models.EvidenceRecord || mongoose.model('EvidenceRecord', evidenceRecordSchema);
