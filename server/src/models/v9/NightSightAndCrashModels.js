import mongoose from 'mongoose';

const nightVisibilityAssessmentSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    lightingStatus: {
      type: String,
      enum: ['LIGHTING_CONFIRMED', 'UNLIT_CONFIRMED', 'LIGHTING_UNKNOWN', 'LIGHTING_REQUIRES_INSPECTION'],
      default: 'LIGHTING_UNKNOWN'
    },
    lightingSource: { type: String, default: 'OSM lit tag absent -> LIGHTING_UNKNOWN' },
    markingStatus: {
      type: String,
      enum: ['CLEAR', 'POTENTIALLY_FADED', 'MISSING_OR_OBSCURED', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    nightAttentionScore: { type: Number, min: 0, max: 100, default: 0 },
    nightRiskFactors: [{ type: String }],
    stoppingDistanceEvaluation: { type: mongoose.Schema.Types.Mixed, default: {} },
    candidateVisibilityInterventions: [{ type: String }],
    confidence: { type: Number, min: 0, max: 1, default: 0.4 }
  },
  { timestamps: true }
);

const weatherObservationSchema = new mongoose.Schema(
  {
    cacheKey: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null, index: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true }
    },
    provider: { type: String, default: 'OPEN_METEO_V1' },
    observationType: {
      type: String,
      enum: ['CURRENT_MODELLED_OBSERVATION', 'HOURLY_FORECAST'],
      default: 'CURRENT_MODELLED_OBSERVATION'
    },
    conditionCode: { type: Number, default: 0 },
    conditionLabel: { type: String, default: 'Clear / Dry' },
    precipitationMm: { type: Number, default: 0 },
    rainMm: { type: Number, default: 0 },
    fogIndicator: { type: Boolean, default: false },
    atmosphericVisibilityMetres: { type: Number, default: null },
    windSpeedKmh: { type: Number, default: null },
    temperatureC: { type: Number, default: null },
    hourlyForecastPreview: { type: Array, default: [] },
    sightDistanceCaveat: {
      type: String,
      default: 'Atmospheric meteorological visibility is NOT roadway geometric Stopping Sight Distance (SSD).'
    },
    observedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true, index: { expires: 0 } }
  },
  { timestamps: true }
);
weatherObservationSchema.index({ location: '2dsphere' });

const roadMarkingObservationSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    imageEvidenceId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadImageEvidence', default: null },
    lightingContext: { type: String, enum: ['DAYTIME', 'TWILIGHT', 'NIGHTTIME'], default: 'DAYTIME' },
    centreLineVisibility: { type: String, enum: ['CLEAR', 'FADED', 'MISSING', 'UNKNOWN'], default: 'UNKNOWN' },
    edgeLineVisibility: { type: String, enum: ['CLEAR', 'FADED', 'MISSING', 'UNKNOWN'], default: 'UNKNOWN' },
    reflectiveRoadStuds: { type: String, enum: ['PRESENT_FUNCTIONAL', 'DAMAGED_OR_SPARSE', 'ABSENT', 'UNKNOWN'], default: 'UNKNOWN' },
    overallCondition: {
      type: String,
      enum: ['CLEAR', 'POTENTIALLY_FADED', 'MISSING_OR_OBSCURED', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    notes: { type: String, default: '', maxlength: 500 },
    provenanceStatus: { type: String, enum: ['FIELD_VERIFIED', 'OBSERVED', 'SYNTHETIC_DEMO'], default: 'FIELD_VERIFIED' },
    observedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

const historicalCrashRecordSchema = new mongoose.Schema(
  {
    crashCode: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', default: null, index: true },
    segmentCode: { type: String, default: null, index: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true }
    },
    occurredAt: { type: Date, default: null },
    reportedSeverity: {
      type: String,
      enum: ['FATAL', 'GRIEVOUS_INJURY', 'MINOR_INJURY', 'DAMAGE_ONLY', 'BLACKSPOT_AGGREGATE', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    roadType: { type: String, default: null },
    contributingFactors: [{ type: String }],
    sourceDataset: { type: String, required: true },
    geographicAccuracyMetres: { type: Number, default: 100 },
    provenanceStatus: {
      type: String,
      enum: ['AUTHORISED_IMPORT', 'PUBLIC_BLACKSPOT_RECORD', 'SYNTHETIC_DEMO'],
      default: 'AUTHORISED_IMPORT',
      index: true
    },
    notes: { type: String, default: '' }
  },
  { timestamps: true }
);
historicalCrashRecordSchema.index({ location: '2dsphere' });

const interventionScenarioSchema = new mongoose.Schema(
  {
    scenarioCode: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    name: { type: String, required: true },
    ps1FocusAreas: [{ type: String }],
    existingConditions: { type: mongoose.Schema.Types.Mixed, required: true },
    proposedModifications: { type: mongoose.Schema.Types.Mixed, required: true },
    selectedTreatmentIds: [{ type: String }],
    hypotheticalEvaluation: { type: mongoose.Schema.Types.Mixed, required: true },
    scenarioBanner: {
      type: String,
      default: 'HYPOTHETICAL ENGINEERING SCENARIO — Screening indicator projection only; not an approved design or crash-reduction guarantee.'
    }
  },
  { timestamps: true }
);

export const NightVisibilityAssessment =
  mongoose.models.NightVisibilityAssessment ||
  mongoose.model('NightVisibilityAssessment', nightVisibilityAssessmentSchema);
export const WeatherObservation =
  mongoose.models.WeatherObservation || mongoose.model('WeatherObservation', weatherObservationSchema);
export const RoadMarkingObservation =
  mongoose.models.RoadMarkingObservation ||
  mongoose.model('RoadMarkingObservation', roadMarkingObservationSchema);
export const HistoricalCrashRecord =
  mongoose.models.HistoricalCrashRecord ||
  mongoose.model('HistoricalCrashRecord', historicalCrashRecordSchema);
export const InterventionScenario =
  mongoose.models.InterventionScenario ||
  mongoose.model('InterventionScenario', interventionScenarioSchema);
