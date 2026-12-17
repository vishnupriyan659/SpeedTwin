import mongoose from 'mongoose';

const pointSchema = {
  type: { type: String, enum: ['Point'], default: 'Point' },
  coordinates: { type: [Number], required: true }
};

const virtualSpeedCheckpointSchema = new mongoose.Schema(
  {
    checkpointCode: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    entrySegmentCode: { type: String, required: true },
    exitSegmentCode: { type: String, required: true },
    coveredSegmentCodes: [{ type: String }],
    entryLocation: pointSchema,
    exitLocation: pointSchema,
    routeGeometry: {
      type: { type: String, enum: ['LineString'], default: 'LineString' },
      coordinates: { type: [[Number]], required: true }
    },
    direction: { type: String, enum: ['FORWARD', 'BACKWARD', 'BOTH'], default: 'FORWARD' },
    sectionDistanceMetres: { type: Number, required: true, min: 100 },
    applicableVerifiedSpeedLimitKmh: { type: Number, default: null },
    candidateAdvisoryBenchmarkKmh: { type: Number, default: null },
    isVariableLimitSection: { type: Boolean, default: false },
    segmentLimits: [{ segmentCode: String, postedLimitKmh: Number, benchmarkKmh: Number }],
    legalDisclaimer: {
      type: String,
      default: 'Voluntary smartphone-based average-speed compliance screening only — NOT certified legal enforcement evidence.'
    },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);
virtualSpeedCheckpointSchema.index({ entryLocation: '2dsphere' });
virtualSpeedCheckpointSchema.index({ exitLocation: '2dsphere' });

const speedComplianceObservationSchema = new mongoose.Schema(
  {
    checkpointId: { type: mongoose.Schema.Types.ObjectId, ref: 'VirtualSpeedCheckpoint', default: null, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    journeyId: { type: String, required: true, index: true },
    segmentCode: { type: String, default: null, index: true },
    distanceTravelledMetres: { type: Number, required: true },
    elapsedTimeSeconds: { type: Number, required: true },
    averageSpeedKmh: { type: Number, required: true },
    applicableVerifiedLimitKmh: { type: Number, default: null },
    advisoryBenchmarkKmh: { type: Number, default: null },
    complianceStatus: {
      type: String,
      enum: [
        'COMPLIANT',
        'POSTED_LIMIT_EXCEEDED',
        'ADVISORY_BENCHMARK_EXCEEDED',
        'POSTED_LIMIT_UNKNOWN',
        'VARIABLE_SECTION_ANALYSED',
        'REJECTED_QUALITY_GATE'
      ],
      required: true
    },
    qualityValidation: {
      validForAnalytics: { type: Boolean, default: true },
      maxGpsGapSeconds: { type: Number, default: 0 },
      maxLateralDeviationMetres: { type: Number, default: 0 },
      worstAccuracyMetres: { type: Number, default: 0 },
      rejectionFlags: [{ type: String }]
    },
    interventionEpoch: { type: String, enum: ['BEFORE', 'AFTER'], default: 'BEFORE' },
    provenanceMode: { type: String, enum: ['REAL_GPS', 'SYNTHETIC_DEMO'], default: 'REAL_GPS', index: true },
    observedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

const speedComplianceStatisticsSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    independentJourneyCount: { type: Number, default: 0 },
    meanObservedSpeedKmh: { type: Number, default: null },
    medianObservedSpeedKmh: { type: Number, default: null },
    v85ObservedSpeedKmh: { type: Number, default: null },
    pctJourneysExceedingVerifiedLimit: { type: Number, default: null },
    pctJourneysExceedingBenchmark: { type: Number, default: null },
    recurringSpeedingObserved: { type: Boolean, default: false },
    sufficientCoverage: { type: Boolean, default: false },
    coverageNote: { type: String, default: 'Insufficient independent journey observations.' },
    lastObservedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

const enforcementPlanSchema = new mongoose.Schema(
  {
    planCode: { type: String, required: true, unique: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    availableTeams: { type: Number, required: true, min: 1 },
    availableHoursPerShift: { type: Number, required: true, min: 1 },
    allocations: [{ type: mongoose.Schema.Types.Mixed }],
    baselineComparisons: { type: mongoose.Schema.Types.Mixed, default: {} },
    assumptions: { type: mongoose.Schema.Types.Mixed, default: {} },
    disclaimer: {
      type: String,
      default: 'Advisory safety patrol & speed-awareness resource planning only — no automated fines, ANPR vehicle tracking, or legal penalties.'
    }
  },
  { timestamps: true }
);

export const VirtualSpeedCheckpoint =
  mongoose.models.VirtualSpeedCheckpoint ||
  mongoose.model('VirtualSpeedCheckpoint', virtualSpeedCheckpointSchema);
export const SpeedComplianceObservation =
  mongoose.models.SpeedComplianceObservation ||
  mongoose.model('SpeedComplianceObservation', speedComplianceObservationSchema);
export const SpeedComplianceStatistics =
  mongoose.models.SpeedComplianceStatistics ||
  mongoose.model('SpeedComplianceStatistics', speedComplianceStatisticsSchema);
export const EnforcementPlan =
  mongoose.models.EnforcementPlan || mongoose.model('EnforcementPlan', enforcementPlanSchema);
