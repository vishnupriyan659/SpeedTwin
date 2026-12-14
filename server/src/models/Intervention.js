import mongoose from 'mongoose';

const interventionSchema = new mongoose.Schema(
  {
    treatmentId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    countryPack: { type: String, default: 'india' },
    applicableContexts: [{ type: String }],
    eligibilityConditions: { type: mongoose.Schema.Types.Mixed, default: {} },
    requiredEvidence: [{ type: String }],
    mutuallyExclusiveWith: [{ type: String }],
    incompatibleWith: [{ type: String }],
    overlapGroup: { type: String, default: 'GENERAL' },
    guidelineReferences: [{ type: String }],
    assumptionStatus: { type: String, default: 'ILLUSTRATIVE_PLANNING_ASSUMPTION' },
    costRangeINR: {
      min: { type: Number, required: true },
      typical: { type: Number, required: true },
      max: { type: Number, required: true },
      unit: { type: String, default: 'per 100m' }
    },
    effectivenessRange: {
      speedReductionKmh: { type: [Number], default: [0, 0] },
      vruRiskReductionPct: { type: [Number], default: [0, 0] },
      openHighwayRiskReductionPct: { type: [Number], default: [0, 0] }
    },
    limitations: { type: String, default: '' },
    engineeringApprovalRequired: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export const Intervention =
  mongoose.models.Intervention || mongoose.model('Intervention', interventionSchema);
