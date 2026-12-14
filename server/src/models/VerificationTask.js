import mongoose from 'mongoose';

const verificationTaskSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true },
    location: {
      type: { type: String, enum: ['Point'], required: true },
      coordinates: { type: [Number], required: true }
    },
    missingAttribute: { type: String, required: true },
    currentEvidenceStatus: {
      type: String,
      enum: ['MISSING', 'CONFLICTING', 'INFERRED', 'SYNTHETIC'],
      required: true
    },
    currentValue: { type: mongoose.Schema.Types.Mixed, default: null },
    reasonForVerification: { type: String, required: true },
    probDecisionChange: { type: Number, min: 0, max: 1, required: true },
    estimatedHarmAtStake: { type: Number, required: true },
    verificationCostUnits: { type: Number, required: true },
    verificationPriorityScore: { type: Number, required: true, index: true },
    regretReductionScore: { type: Number, default: 0 },
    canChangeInterventionPlan: { type: Boolean, default: false },
    suggestedMethod: { type: String, required: true },
    candidateOptions: [{ type: mongoose.Schema.Types.Mixed }],
    status: {
      type: String,
      enum: ['PENDING', 'CONFIRMED', 'DISMISSED'],
      default: 'PENDING',
      index: true
    },
    resolution: {
      confirmedValue: { type: mongoose.Schema.Types.Mixed, default: null },
      confirmedBy: { type: String, default: null },
      confirmedAt: { type: Date, default: null },
      evidenceSourceNote: { type: String, default: '' },
      beforeSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
      afterSnapshot: { type: mongoose.Schema.Types.Mixed, default: null }
    }
  },
  { timestamps: true }
);

verificationTaskSchema.index({ location: '2dsphere' });

export const VerificationTask =
  mongoose.models.VerificationTask || mongoose.model('VerificationTask', verificationTaskSchema);
