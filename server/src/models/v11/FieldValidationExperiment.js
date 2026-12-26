import mongoose from 'mongoose';

/**
 * SpeedTwin V11 — Phase 5: Field Validation Experiment & Session Model
 *
 * Privacy-by-design experiment record linking:
 *  - Pseudonymous participant IDs & explicit consent
 *  - Configurable retention policy for trajectory telemetry
 *  - Strict provenance categories (11 categories separating real field vs simulated)
 *  - Non-destructive QC flag summaries (raw observations preserved with exclusion reasons)
 *  - Independent field hazard encounters & Phase 6 intervention baseline preparation
 */

export const PHASE5_PROVENANCE_CATEGORIES = [
  'FIELD_OBSERVED',
  'FIELD_VERIFIED',
  'AUTHORITY_VERIFIED',
  'INDEPENDENT_REFERENCE',
  'PROVIDER_OBSERVED',
  'OPEN_DATA',
  'MODEL_ESTIMATED',
  'SIMULATED',
  'SYNTHETIC',
  'UNVERIFIED_USER_REPORT',
  'UNAVAILABLE'
];

const gpsSampleSummarySchema = new mongoose.Schema(
  {
    seq: { type: Number, required: true },
    timestampMs: { type: Number, required: true },
    // Rounded to 4 decimals (~11 m) in stored trajectory to minimise home/personal location exposure unless full precision explicitly consented
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    accuracyMetres: { type: Number, default: null },
    deviceSpeedKmh: { type: Number, default: null },
    positionDerivedSpeedKmh: { type: Number, default: null },
    headingDeg: { type: Number, default: null },
    onlineState: { type: String, enum: ['ONLINE', 'OFFLINE', 'DEGRADED'], default: 'ONLINE' },
    matchedSegmentCode: { type: String, default: null },
    qcAccepted: { type: Boolean, default: true },
    qcFlags: { type: [String], default: [] }
  },
  { _id: false }
);

const hazardEncounterSchema = new mongoose.Schema(
  {
    encounterId: { type: String, required: true },
    observedAt: { type: Date, default: Date.now },
    hazardCategory: { type: String, required: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    gpsAccuracyMetres: { type: Number, default: null },
    travelDirection: { type: String, enum: ['FORWARD', 'REVERSE', 'BIDIRECTIONAL', 'UNKNOWN'], default: 'FORWARD' },
    groundTruthSource: { type: String, default: 'PASSENGER_FIELD_ANNOTATION' },
    systemAlertTriggered: { type: Boolean, default: false },
    warningLeadDistanceM: { type: Number, default: null },
    warningLeadTimeSec: { type: Number, default: null },
    onlineState: { type: String, enum: ['ONLINE', 'OFFLINE', 'DEGRADED'], default: 'ONLINE' },
    provenanceCategory: { type: String, enum: PHASE5_PROVENANCE_CATEGORIES, default: 'FIELD_OBSERVED' },
    verificationStatus: { type: String, enum: ['PENDING_REVIEW', 'VERIFIED', 'REJECTED'], default: 'PENDING_REVIEW' },
    notes: { type: String, default: '' },
    qcFlags: { type: [String], default: [] }
  },
  { _id: false }
);

const fieldValidationExperimentSchema = new mongoose.Schema(
  {
    experimentId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null, index: true },
    corridorCode: { type: String, default: null, index: true },
    corridorSlug: { type: String, default: null },
    routeId: { type: String, default: null },
    vehicleCategory: {
      type: String,
      enum: ['TWO_WHEELER', 'AUTO_RICKSHAW', 'CAR_LMV', 'LCV', 'BUS_TRUCK', 'PEDESTRIAN', 'UNKNOWN'],
      default: 'CAR_LMV'
    },
    observationFocus: { type: String, default: 'MULTI_DOMAIN_FIELD_STUDY' },
    connectivityMode: {
      type: String,
      enum: ['ONLINE_FIELD', 'OFFLINE_FIELD', 'MIXED_CONNECTIVITY', 'SIMULATED_BROWSER_TEST'],
      default: 'ONLINE_FIELD'
    },
    provenanceCategory: {
      type: String,
      enum: PHASE5_PROVENANCE_CATEGORIES,
      default: 'FIELD_OBSERVED',
      index: true
    },
    isSimulated: { type: Boolean, default: false, index: true },

    // Privacy-by-design ownership & consent
    ownerUserId: { type: String, required: true, index: true },
    pseudonymousParticipantId: { type: String, required: true, index: true },
    consentGranted: { type: Boolean, required: true, default: false },
    passengerSafetyConfirmed: { type: Boolean, required: true, default: false },
    retentionDays: { type: Number, default: 30, min: 1, max: 365 },
    retentionExpiresAt: { type: Date, index: true },

    // Session lifecycle
    status: {
      type: String,
      enum: ['CREATED', 'RECORDING', 'PAUSED', 'COMPLETED', 'CANCELLED'],
      default: 'CREATED',
      index: true
    },
    startedAt: { type: Date, default: null },
    pausedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    recordingDurationSec: { type: Number, default: 0 },
    distanceTravelledM: { type: Number, default: 0 },
    sampleCount: { type: Number, default: 0 },
    acceptedSampleCount: { type: Number, default: 0 },
    flaggedSampleCount: { type: Number, default: 0 },
    gpsSamples: { type: [gpsSampleSummarySchema], default: [] },
    hazardEncounters: { type: [hazardEncounterSchema], default: [] },

    // Environment & version metadata
    weatherContext: { type: String, default: 'UNKNOWN' },
    weatherSource: { type: String, default: 'UNAVAILABLE' },
    dayNightCondition: { type: String, enum: ['DAYTIME', 'TWILIGHT', 'NIGHTTIME', 'UNKNOWN'], default: 'UNKNOWN' },
    datasetVersion: { type: String, default: 'v11-phase5-field-1.0' },
    algorithmVersion: { type: String, default: 'speedtwin-v11.5.0' },

    // Phase 6 Intervention Evaluation Preparation Metadata (no automatic weight updates in Phase 5!)
    interventionBaseline: {
      interventionType: { type: String, default: null },
      implementationDate: { type: Date, default: null },
      controlSegmentCode: { type: String, default: null },
      exposureVehiclesPerHour: { type: Number, default: null },
      confounders: { type: [String], default: [] },
      phase: { type: String, enum: ['NONE', 'PRE_INTERVENTION', 'POST_INTERVENTION'], default: 'NONE' }
    },

    notes: { type: String, default: '' }
  },
  { timestamps: true }
);

fieldValidationExperimentSchema.pre('validate', function enforceProvenanceAndRetention(next) {
  if (['SIMULATED', 'SYNTHETIC'].includes(this.provenanceCategory) || this.connectivityMode === 'SIMULATED_BROWSER_TEST') {
    this.isSimulated = true;
  }
  if (!this.retentionExpiresAt) {
    const days = Number(this.retentionDays) || 30;
    this.retentionExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }
  next();
});

export const FieldValidationExperiment =
  mongoose.models.FieldValidationExperiment ||
  mongoose.model('FieldValidationExperiment', fieldValidationExperimentSchema);
