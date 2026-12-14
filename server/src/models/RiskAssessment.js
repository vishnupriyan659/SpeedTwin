import mongoose from 'mongoose';

const riskAssessmentSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    modelVersion: { type: String, default: 'v7.0.0' },
    vruModule: {
      relativeRiskIndicator: { type: Number, min: 0, max: 100, required: true },
      contributingFactors: [{ type: String }],
      supportingEvidence: [{ type: String }],
      missingInformation: [{ type: String }],
      uncertaintyScore: { type: Number, min: 0, max: 1, default: 0.5 }
    },
    openHighwayModule: {
      relativeRiskIndicator: { type: Number, min: 0, max: 100, required: true },
      contributingFactors: [{ type: String }],
      supportingEvidence: [{ type: String }],
      missingInformation: [{ type: String }],
      uncertaintyScore: { type: Number, min: 0, max: 1, default: 0.5 }
    },
    personalRiskIndicator: { type: Number, min: 0, max: 100, required: true },
    collectiveHarmIndicator: { type: Number, min: 0, max: 100, required: true },
    safetyPriorityScore: { type: Number, min: 0, max: 100, default: null },
    scoreType: {
      type: String,
      enum: ['FULL_SPEED_EVIDENCE_SCORE', 'PARTIAL_CONTEXTUAL_SCORE', 'WITHHELD_INSUFFICIENT_EVIDENCE'],
      required: true
    },
    scoreBreakdown: { type: mongoose.Schema.Types.Mixed, default: {} },
    evidenceCompleteness: { type: Number, min: 0, max: 1, required: true },
    confidenceScore: { type: Number, min: 0, max: 1, required: true },
    decisionClass: {
      type: String,
      enum: ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'],
      required: true
    },
    actionCategories: [{ type: String }],
    explanation: { type: String, default: '' },
    sensitivityNotes: [{ type: String }],
    version: { type: Number, default: 1 }
  },
  { timestamps: true }
);

export const RiskAssessment =
  mongoose.models.RiskAssessment || mongoose.model('RiskAssessment', riskAssessmentSchema);
