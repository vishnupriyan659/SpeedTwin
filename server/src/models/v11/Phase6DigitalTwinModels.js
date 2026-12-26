import mongoose from 'mongoose';

/**
 * SpeedTwin V11 — Phase 6: Self-Learning Rural Road Safety Digital Twin Data Models
 *
 * Strictly separates:
 *  - Genuine field intervention cases (`isSimulatedDemo: false`)
 *  - Isolated hackathon demonstration cases (`isSimulatedDemo: true`, NEVER eligible for production learning!)
 * Enforces immutable SHA-256 versioned baselines, 15-state closed-loop lifecycle,
 * and human-supervised model version governance with shadow evaluation and rollback.
 */

export const PHASE6_LIFECYCLE_STATES = [
  'RISK_IDENTIFIED',
  'EVIDENCE_REQUIRED',
  'INTERVENTION_RECOMMENDED',
  'UNDER_ENGINEERING_REVIEW',
  'APPROVED',
  'BASELINE_FROZEN',
  'IMPLEMENTATION_IN_PROGRESS',
  'IMPLEMENTED',
  'IMPLEMENTATION_VERIFIED',
  'POST_INTERVENTION_MONITORING',
  'EFFECTIVENESS_EVALUATED',
  'LEARNING_CANDIDATE_CREATED',
  'INDEPENDENT_REVIEW',
  'LEARNING_APPROVED',
  'ARCHIVED',
  'REJECTED',
  'CANCELLED',
  'INSUFFICIENT_EVIDENCE',
  'MONITORING_EXTENDED',
  'ROLLBACK_REQUIRED'
];

export const PHASE6_LEARNING_ELIGIBILITY_STATES = [
  'NOT_ELIGIBLE',
  'INSUFFICIENT_EVIDENCE',
  'REQUIRES_REVIEW',
  'ELIGIBLE_FOR_SHADOW_LEARNING',
  'APPROVED_FOR_LEARNING',
  'REJECTED',
  'REVOKED'
];

export const PHASE6_MODEL_STATUSES = [
  'CURRENT_APPROVED',
  'CANDIDATE',
  'SHADOW',
  'REJECTED',
  'ARCHIVED',
  'ROLLED_BACK'
];

const frozenBaselineVersionSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    frozenAt: { type: Date, default: Date.now },
    frozenBy: { type: String, required: true },
    correctionReason: { type: String, default: null },
    observationWindowStart: { type: Date, default: null },
    observationWindowEnd: { type: Date, default: null },
    datasetVersion: { type: String, default: 'v11-phase6-baseline-1.0' },
    modelVersion: { type: String, default: 'speedtwin-v11.6.0-baseline' },
    evidenceIds: { type: [String], default: [] },
    independentSampleCount: { type: Number, default: 0 },
    qcSummary: { type: mongoose.Schema.Types.Mixed, default: {} },
    metrics: {
      roadCategory: { type: String, default: null },
      curvatureDegPer100m: { type: Number, default: null },
      trafficVolumeAadt: { type: Number, default: null },
      meanOperatingSpeedKmh: { type: Number, default: null },
      medianOperatingSpeedKmh: { type: Number, default: null },
      p85OperatingSpeedKmh: { type: Number, default: null },
      speedVariance: { type: Number, default: null },
      verifiedSpeedCompliancePct: { type: Number, default: null },
      postedSpeedLimitKmh: { type: Number, default: null },
      hazardCount: { type: Number, default: 0 },
      existingSignsCount: { type: Number, default: 0 },
      lightingStatus: { type: String, default: 'LIGHTING_UNKNOWN' },
      surfaceCondition: { type: String, default: 'UNKNOWN' },
      weatherDistribution: { type: mongoose.Schema.Types.Mixed, default: {} },
      vehicleComposition: { type: mongoose.Schema.Types.Mixed, default: {} },
      timeOfDayDistribution: { type: mongoose.Schema.Types.Mixed, default: {} },
      historicalCrashCount: { type: Number, default: null },
      existingModelPredictedSpeedKmh: { type: Number, default: null },
      existingRecommendationConfidence: { type: Number, default: null },
      personalRiskScore: { type: Number, default: null },
      rawSpeedSamplesKmh: { type: [Number], default: [] },
      preTimeSeries: { type: [mongoose.Schema.Types.Mixed], default: [] }
    },
    integrityChecksum: { type: String, required: true }
  },
  { _id: false, minimize: false }
);

const postMonitoringRecordSchema = new mongoose.Schema(
  {
    recordId: { type: String, required: true },
    recordedAt: { type: Date, default: Date.now },
    recordedBy: { type: String, required: true },
    provenanceCategory: { type: String, default: 'FIELD_OBSERVED' },
    isSimulated: { type: Boolean, default: false },
    observationWindowStart: { type: Date, default: null },
    observationWindowEnd: { type: Date, default: null },
    observationPeriodDays: { type: Number, default: 30 },
    independentSampleCount: { type: Number, default: 0 },
    meanOperatingSpeedKmh: { type: Number, default: null },
    medianOperatingSpeedKmh: { type: Number, default: null },
    p85OperatingSpeedKmh: { type: Number, default: null },
    speedVariance: { type: Number, default: null },
    verifiedSpeedCompliancePct: { type: Number, default: null },
    lightingAvailabilityPct: { type: Number, default: null },
    signCorrectionRatePct: { type: Number, default: null },
    measuredSightDistanceM: { type: Number, default: null },
    rawSpeedSamplesKmh: { type: [Number], default: [] },
    postTimeSeries: { type: [mongoose.Schema.Types.Mixed], default: [] },
    comparabilityContext: {
      dayOfWeekMix: { type: String, default: 'MATCHED' },
      timeOfDayMix: { type: String, default: 'MATCHED' },
      weatherMatch: { type: String, default: 'MATCHED' },
      vehicleMixMatch: { type: String, default: 'MATCHED' },
      seasonMatch: { type: String, default: 'MATCHED' },
      nearbyRoadworks: { type: Boolean, default: false },
      enforcementChanged: { type: Boolean, default: false },
      schoolHolidays: { type: Boolean, default: false },
      methodologyChanged: { type: Boolean, default: false },
      meanGpsAccuracyM: { type: Number, default: 10 }
    },
    evidenceIds: { type: [String], default: [] },
    notes: { type: String, default: '' }
  },
  { _id: false }
);

const phase6InterventionCaseSchema = new mongoose.Schema(
  {
    interventionId: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null, index: true },
    corridorCode: { type: String, default: null, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', default: null, index: true },
    segmentCode: { type: String, required: true, index: true },
    location: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null }
    },
    roadCategory: { type: String, default: 'rural_highway' },
    roadContext: { type: String, default: 'open_undivided_highway', index: true },
    hazardCategory: { type: String, default: 'GENERAL_RURAL_HAZARD' },
    domain: {
      type: String,
      enum: ['SPEED_MANAGEMENT', 'ROAD_DESIGN', 'LOW_COST_ENFORCEMENT', 'SIGNAGE', 'NIGHT_VISIBILITY'],
      required: true,
      index: true
    },
    interventionTypeId: { type: String, required: true, index: true },
    interventionName: { type: String, required: true },
    identifiedProblem: { type: String, required: true },
    recommendationReason: { type: String, default: '' },
    evidenceSources: { type: [String], default: [] },

    // Cost transparency (never confuses hypothetical estimates with actual authority spend)
    estimatedCostINR: { type: Number, default: null },
    estimatedCostSource: {
      type: String,
      enum: ['SOURCED_SCHEDULE_OF_RATES', 'USER_SUPPLIED', 'HYPOTHETICAL_DEMO', 'UNAVAILABLE'],
      default: 'HYPOTHETICAL_DEMO'
    },
    actualCostINR: { type: Number, default: null },
    responsibleAuthority: { type: String, default: 'State Highways / NHAI (Pending Assignment)' },
    proposedImplementationDate: { type: Date, default: null },
    actualImplementationDate: { type: Date, default: null },

    // Strict simulation isolation
    isSimulatedDemo: { type: Boolean, default: false, index: true },
    demoScenarioCode: { type: String, default: null },

    // Closed-loop 15-state lifecycle
    status: {
      type: String,
      enum: PHASE6_LIFECYCLE_STATES,
      default: 'RISK_IDENTIFIED',
      index: true
    },
    createdBy: { type: String, required: true },
    ownerUserId: { type: String, required: true, index: true },
    reviewerIdentity: { type: String, default: null },
    approvalHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },
    implementationEvidence: {
      verified: { type: Boolean, default: false },
      verifiedBy: { type: String, default: null },
      verifiedAt: { type: Date, default: null },
      completionNotes: { type: String, default: '' },
      attachmentRefs: { type: [String], default: [] }
    },

    // Immutable versioned pre-intervention baselines
    activeBaselineVersion: { type: Number, default: 0 },
    baselineVersions: { type: [frozenBaselineVersionSchema], default: [] },

    // Post-intervention monitoring & matched control
    monitoringStatus: {
      type: String,
      enum: [
        'MONITORING_NOT_STARTED',
        'MONITORING_IN_PROGRESS',
        'INSUFFICIENT_POST_DATA',
        'NON_COMPARABLE_PERIODS',
        'CONFOUNDING_DETECTED',
        'READY_FOR_EVALUATION',
        'EVALUATED_WITH_LIMITATIONS'
      ],
      default: 'MONITORING_NOT_STARTED'
    },
    postMonitoringRecords: { type: [postMonitoringRecordSchema], default: [] },
    matchedControl: { type: mongoose.Schema.Types.Mixed, default: null },

    // Counterfactual evaluation & learning eligibility
    evaluationResult: { type: mongoose.Schema.Types.Mixed, default: null },
    learningEligibility: {
      status: {
        type: String,
        enum: PHASE6_LEARNING_ELIGIBILITY_STATES,
        default: 'NOT_ELIGIBLE',
        index: true
      },
      evaluatedAt: { type: Date, default: null },
      checks: { type: [mongoose.Schema.Types.Mixed], default: [] },
      reasons: { type: [String], default: [] },
      reviewedBy: { type: String, default: null },
      reviewedAt: { type: Date, default: null },
      usedInModelVersions: { type: [String], default: [] }
    },
    modelVersion: { type: String, default: 'speedtwin-v11.6.0-baseline' },
    auditTrail: { type: [mongoose.Schema.Types.Mixed], default: [] }
  },
  { timestamps: true }
);

phase6InterventionCaseSchema.index({ domain: 1, roadContext: 1, isSimulatedDemo: 1, 'learningEligibility.status': 1 });

const phase6ModelVersionSchema = new mongoose.Schema(
  {
    modelId: { type: String, required: true, unique: true, index: true },
    version: { type: String, required: true, unique: true },
    parentVersion: { type: String, default: 'speedtwin-v11.6.0-baseline' },
    status: {
      type: String,
      enum: PHASE6_MODEL_STATUSES,
      default: 'CANDIDATE',
      index: true
    },
    isSimulatedDemo: { type: Boolean, default: false, index: true },
    createdBy: { type: String, required: true },
    algorithmConfig: { type: mongoose.Schema.Types.Mixed, default: {} },
    learnedEffectPriors: { type: mongoose.Schema.Types.Mixed, default: {} },
    datasetSnapshot: { type: String, default: 'v11-phase6-snapshot-1.0' },
    eligibleEvidenceIds: { type: [String], default: [] },
    trainingMethodology: {
      type: String,
      default: 'EVIDENCE_WEIGHTED_EMPIRICAL_BAYES_SHRINKAGE_TO_ZERO_PRIOR'
    },
    evaluationMethodology: { type: String, default: 'SHADOW_RANKING_AND_HOLDOUT_COMPARISON' },
    validationResults: { type: mongoose.Schema.Types.Mixed, default: {} },
    shadowEvaluation: { type: mongoose.Schema.Types.Mixed, default: null },
    changeReasons: { type: [String], default: [] },
    knownLimitations: { type: [String], default: [] },
    approvalHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },
    reviewerIdentity: { type: String, default: null },
    promotedAt: { type: Date, default: null },
    rolledBackAt: { type: Date, default: null },
    rolledBackBy: { type: String, default: null },
    rollbackReason: { type: String, default: null }
  },
  { timestamps: true }
);

export const Phase6InterventionCase =
  mongoose.models.Phase6InterventionCase ||
  mongoose.model('Phase6InterventionCase', phase6InterventionCaseSchema);

export const Phase6ModelVersion =
  mongoose.models.Phase6ModelVersion ||
  mongoose.model('Phase6ModelVersion', phase6ModelVersionSchema);
