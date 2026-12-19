import mongoose from 'mongoose';

/**
 * SpeedTwin V10 — Phase 1 (Section 14): Self-Learning Rural Safety Digital Twin Foundation
 *
 * Immutable audit-trail log of every operating-speed prediction & contextual advisory benchmark,
 * linked to subsequent independent observations and observed prediction errors.
 * Unverified observations NEVER automatically alter safety-critical recommendations.
 */
const speedPredictionLogSchema = new mongoose.Schema(
  {
    predictionId: { type: String, required: true, unique: true, index: true },
    modelVersion: { type: String, required: true, index: true },
    modelType: {
      type: String,
      enum: [
        'ROAD_CATEGORY_BASELINE',
        'HISTORICAL_MEDIAN_BASELINE',
        'CONTEXTUAL_RULE_BASELINE',
        'RIDGE_REGRESSION_MODEL',
        'BAYESIAN_FUSION_MODEL'
      ],
      required: true
    },
    predictionTarget: {
      type: String,
      enum: ['MEAN_OPERATING_SPEED', 'V85_FREE_FLOW_SPEED'],
      default: 'MEAN_OPERATING_SPEED'
    },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', index: true },
    roadSegmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    predictionTimestamp: { type: Date, default: Date.now, index: true },
    inputEvidenceSnapshot: {
      roadClassification: { type: String, default: null },
      curvatureDegPer100m: { type: Number, default: null },
      junctionCount75m: { type: Number, default: null },
      laneCount: { type: Number, default: null },
      medianAvailable: { type: String, default: 'UNKNOWN' },
      pavedShoulder: { type: String, default: 'UNKNOWN' },
      surfaceType: { type: String, default: 'UNKNOWN' },
      buildingCount60m: { type: Number, default: null },
      primaryContext: { type: String, default: null },
      daylightCondition: { type: String, default: 'DAYTIME' },
      weatherCondition: { type: String, default: 'UNKNOWN' },
      evidenceCompleteness: { type: Number, default: null }
    },
    predictedOperatingSpeedKmh: { type: Number, default: null },
    contextualAdvisoryBenchmarkKmh: { type: Number, required: true },
    subsequentIndependentObservationKmh: { type: Number, default: null },
    independentObservationSource: { type: String, default: null },
    independentObservedAt: { type: Date, default: null },
    observedPredictionErrorKmh: { type: Number, default: null }, // predicted - observed
    interventionId: { type: String, default: null },
    verificationState: {
      type: String,
      enum: ['PENDING_INDEPENDENT_OBSERVATION', 'LINKED_UNVERIFIED', 'ENGINEER_VERIFIED'],
      default: 'PENDING_INDEPENDENT_OBSERVATION'
    },
    autoAlterRecommendationBlocked: { type: Boolean, default: true },
    auditHistory: [
      {
        timestamp: { type: Date, default: Date.now },
        actor: { type: String, default: 'system' },
        event: { type: String, required: true },
        note: { type: String, default: '' }
      }
    ]
  },
  { timestamps: true }
);

speedPredictionLogSchema.index({ corridorId: 1, predictionTimestamp: -1 });

export const SpeedPredictionLog =
  mongoose.models.SpeedPredictionLog || mongoose.model('SpeedPredictionLog', speedPredictionLogSchema);
