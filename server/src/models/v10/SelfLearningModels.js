import mongoose from 'mongoose';

const baselineSnapshotSchema = new mongoose.Schema(
  {
    capturedAt: { type: Date, default: Date.now },
    meanOperatingSpeedKmh: { type: Number, default: null },
    p85OperatingSpeedKmh: { type: Number, default: null },
    advisoryBenchmarkKmh: { type: Number, default: null },
    postedSpeedLimitKmh: { type: Number, default: null },
    exceedanceRatePct: { type: Number, default: null },
    personalRiskScore: { type: Number, default: null },
    collectiveHarmScore: { type: Number, default: null },
    annualCrashCount: { type: Number, default: null },
    evidenceCompletenessPct: { type: Number, default: null },
    sampleObservationCount: { type: Number, default: 0 },
    baselineDataSource: { type: String, default: 'SEGMENT_SNAPSHOT' }
  },
  { _id: false }
);

const postOutcomeSchema = new mongoose.Schema(
  {
    recordedAt: { type: Date, default: Date.now },
    recordedBy: { type: String, default: 'Highway Safety Engineer' },
    dataSourceMode: {
      type: String,
      enum: ['VERIFIED_FIELD_DATA', 'SIMULATED_DEMO'],
      required: true
    },
    observationWindowDays: { type: Number, default: 30 },
    sampleObservationCount: { type: Number, default: 0 },
    meanOperatingSpeedKmh: { type: Number, default: null },
    p85OperatingSpeedKmh: { type: Number, default: null },
    exceedanceRatePct: { type: Number, default: null },
    postCrashCount: { type: Number, default: null },
    postMonitoringMonths: { type: Number, default: null },
    seasonalityNotes: { type: String, default: '' },
    notes: { type: String, default: '' }
  },
  { _id: false }
);

const interventionTrackerSchema = new mongoose.Schema(
  {
    trackerCode: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    roadContext: { type: String, default: 'rural_open_highway' },
    roadClassification: { type: String, default: 'highway' },
    budgetPlanId: { type: mongoose.Schema.Types.ObjectId, ref: 'BudgetPlan', default: null },
    interventionCode: { type: String, required: true, index: true },
    interventionName: { type: String, required: true },
    category: { type: String, default: 'speed_management' },
    estimatedCostINR: { type: Number, default: 0 },
    actualCostINR: { type: Number, default: null },
    status: {
      type: String,
      enum: [
        'RECOMMENDED',
        'BUDGETED',
        'APPROVED',
        'UNDER_CONSTRUCTION',
        'IMPLEMENTED',
        'POST_IMPLEMENTATION_MONITORING',
        'EVALUATED',
        'REJECTED'
      ],
      default: 'RECOMMENDED',
      index: true
    },
    implementedAt: { type: Date, default: null },
    baselineFrozen: { type: baselineSnapshotSchema, required: true },
    postMeasurements: { type: [postOutcomeSchema], default: [] },
    evaluationSummary: {
      evaluatedAt: { type: Date, default: null },
      outcomeStatus: {
        type: String,
        enum: [
          'PENDING_POST_DATA',
          'PRELIMINARY_OBSERVED',
          'EVALUATED_VERIFIED',
          'SIMULATED_DEMO_ONLY',
          'INSUFFICIENT_SAMPLE'
        ],
        default: 'PENDING_POST_DATA'
      },
      dataSourceMode: {
        type: String,
        enum: ['VERIFIED_FIELD_DATA', 'SIMULATED_DEMO', 'NONE'],
        default: 'NONE'
      },
      meanSpeedDeltaKmh: { type: Number, default: null },
      p85SpeedDeltaKmh: { type: Number, default: null },
      exceedanceRateDeltaPct: { type: Number, default: null },
      crashCountDelta: { type: Number, default: null },
      confoundingCaveat: { type: String, default: '' }
    },
    statusHistory: [
      {
        status: String,
        actor: String,
        notes: String,
        changedAt: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

const effectivenessKnowledgeBaseSchema = new mongoose.Schema(
  {
    knowledgeKey: { type: String, required: true, unique: true, index: true },
    interventionCode: { type: String, required: true, index: true },
    interventionName: { type: String, required: true },
    roadContext: { type: String, required: true, index: true },
    roadClassification: { type: String, default: 'all' },
    dataOrigin: {
      type: String,
      enum: ['VERIFIED_FIELD_OUTCOME', 'SIMULATED_DEMO'],
      required: true,
      index: true
    },
    sampleInterventionsCount: { type: Number, default: 0 },
    totalFieldObservations: { type: Number, default: 0 },
    avgMeanSpeedDeltaKmh: { type: Number, default: null },
    avgP85SpeedDeltaKmh: { type: Number, default: null },
    avgExceedanceDeltaPct: { type: Number, default: null },
    confidenceTier: {
      type: String,
      enum: ['VERIFIED_MULTI_SITE', 'PRELIMINARY_SINGLE_SITE', 'SIMULATED_DEMO_ONLY'],
      default: 'PRELIMINARY_SINGLE_SITE'
    },
    sourceTrackerCodes: { type: [String], default: [] },
    lastUpdatedAt: { type: Date, default: Date.now },
    caveat: { type: String, default: '' }
  },
  { timestamps: true }
);

const adaptiveModelCandidateSchema = new mongoose.Schema(
  {
    candidateCode: { type: String, required: true, unique: true, index: true },
    versionTag: { type: String, required: true },
    targetModule: {
      type: String,
      enum: ['SPEED_BENCHMARK_WEIGHTS', 'INTERVENTION_EFFECT_PRIORS', 'RISK_CALIBRATION'],
      default: 'INTERVENTION_EFFECT_PRIORS'
    },
    trainingDataOrigin: {
      type: String,
      enum: ['VERIFIED_FIELD_OUTCOMES_ONLY', 'SIMULATED_DRY_RUN_BLOCKED_FROM_PROD'],
      required: true
    },
    sourceKnowledgeKeys: { type: [String], default: [] },
    sourceVerifiedOutcomesCount: { type: Number, default: 0 },
    previousConfigSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
    proposedConfigUpdates: { type: mongoose.Schema.Types.Mixed, default: {} },
    explanation: { type: String, required: true },
    status: {
      type: String,
      enum: ['PENDING_HUMAN_REVIEW', 'APPROVED_ACTIVE', 'REJECTED', 'ROLLED_BACK'],
      default: 'PENDING_HUMAN_REVIEW',
      index: true
    },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    reviewNotes: { type: String, default: '' },
    rolledBackBy: { type: String, default: null },
    rolledBackAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const InterventionTracker = mongoose.model('InterventionTracker', interventionTrackerSchema);
export const EffectivenessKnowledgeBase = mongoose.model(
  'EffectivenessKnowledgeBase',
  effectivenessKnowledgeBaseSchema
);
export const AdaptiveModelCandidate = mongoose.model(
  'AdaptiveModelCandidate',
  adaptiveModelCandidateSchema
);
