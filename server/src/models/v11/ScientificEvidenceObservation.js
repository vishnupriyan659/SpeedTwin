import mongoose from 'mongoose';

/**
 * SpeedTwin V11 — Universal Scientific Evidence Observation Model
 *
 * Provides a single auditable, provenance-strict schema for empirical field observations,
 * authoritative ground-truth references, provider observations, and isolated simulated/demo records
 * across all 7 road safety validation domains without breaking legacy collections.
 */

export const EVIDENCE_CATEGORIES = [
  'VERIFIED_FIELD_OBSERVATION',
  'UNVERIFIED_FIELD_OBSERVATION',
  'AUTHORITATIVE_DATA',
  'LIVE_PROVIDER_DATA',
  'CACHED_PROVIDER_DATA',
  'MAP_DERIVED_DATA',
  'MODEL_PREDICTION',
  'SIMULATED_DATA',
  'DEMONSTRATION_FIXTURE'
];

export const EMPIRICAL_ELIGIBLE_CATEGORIES = [
  'VERIFIED_FIELD_OBSERVATION',
  'AUTHORITATIVE_DATA'
];

export const NON_EMPIRICAL_CATEGORIES = [
  'MODEL_PREDICTION',
  'SIMULATED_DATA',
  'DEMONSTRATION_FIXTURE'
];

export const VALIDATION_DOMAINS = [
  'SPEED_INTELLIGENCE',
  'ROAD_AUDIT',
  'SPEED_GUARD',
  'SIGN_AUDIT',
  'NIGHT_SIGHT',
  'BUDGET_OPTIMISER',
  'INTERVENTION_EFFECTIVENESS',
  'HAZARD_WARNING',
  'GENERAL'
];

export const OBSERVATION_TYPES = [
  'GPS_OBSERVATION',
  'OPERATING_SPEED',
  'POSTED_SPEED_LIMIT',
  'HAZARD_WARNING_EVENT',
  'ROAD_SIGN_INSPECTION',
  'SCHOOL_ZONE_VERIFICATION',
  'JUNCTION_VERIFICATION',
  'PEDESTRIAN_CROSSING_ASSESSMENT',
  'ROAD_LIGHTING_EVIDENCE',
  'ROAD_GEOMETRY_SURVEY',
  'HAZARD_VERIFICATION',
  'SPEED_COMPLIANCE_REFERENCE',
  'NIGHT_VISIBILITY_MEASUREMENT',
  'INTERVENTION_BEFORE_AFTER',
  'HISTORICAL_CRASH_REFERENCE'
];

const correctionEntrySchema = new mongoose.Schema(
  {
    correctedAt: { type: Date, default: Date.now },
    correctedBy: { type: String, required: true },
    reason: { type: String, default: '' },
    previousValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
    previousUnit: { type: String, default: null },
    newUnit: { type: String, default: null },
    previousPayload: { type: mongoose.Schema.Types.Mixed, default: null }
  },
  { _id: false }
);

const adjudicationEntrySchema = new mongoose.Schema(
  {
    reviewedAt: { type: Date, default: Date.now },
    reviewerIdentity: { type: String, required: true },
    decision: {
      type: String,
      enum: ['VERIFIED', 'REJECTED', 'ADJUDICATION_REQUIRED', 'FLAGGED_DISAGREEMENT'],
      required: true
    },
    notes: { type: String, default: '' },
    proposedCorrection: { type: mongoose.Schema.Types.Mixed, default: null }
  },
  { _id: false }
);

const scientificEvidenceObservationSchema = new mongoose.Schema(
  {
    observationId: { type: String, required: true, unique: true, index: true },
    dedupeHash: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null, index: true },
    corridorCode: { type: String, default: null, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', default: null, index: true },
    stableSegmentCode: { type: String, default: null, index: true },

    domain: { type: String, enum: VALIDATION_DOMAINS, required: true, index: true },
    observationType: { type: String, enum: OBSERVATION_TYPES, required: true, index: true },

    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true } // [longitude, latitude]
    },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    directionOfTravel: {
      type: String,
      enum: ['FORWARD', 'REVERSE', 'BIDIRECTIONAL', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    headingDeg: { type: Number, min: 0, max: 360, default: null },
    observedAt: { type: Date, required: true, index: true },

    journeyId: { type: String, default: null, index: true },
    vehicleCategory: {
      type: String,
      enum: ['TWO_WHEELER', 'AUTO_RICKSHAW', 'CAR_LMV', 'LCV', 'BUS_TRUCK', 'TRACTOR_AGRI', 'PEDESTRIAN', 'NONE', 'UNKNOWN'],
      default: 'UNKNOWN'
    },

    // Primary normalized measurement value + preserved original value/unit
    measurementValue: { type: mongoose.Schema.Types.Mixed, default: null },
    measurementUnit: { type: String, default: null },
    originalMeasurementValue: { type: mongoose.Schema.Types.Mixed, default: null },
    originalMeasurementUnit: { type: String, default: null },
    structuredPayload: { type: mongoose.Schema.Types.Mixed, default: {} },

    // Strict scientific provenance classification
    evidenceCategory: {
      type: String,
      enum: EVIDENCE_CATEGORIES,
      required: true,
      index: true
    },
    isEmpiricalEligible: { type: Boolean, default: false, index: true },
    isSyntheticExample: { type: Boolean, default: false, index: true },
    usedAsModelInput: { type: Boolean, default: false, index: true },

    dataSource: { type: String, required: true },
    measurementMethod: { type: String, default: 'FIELD_MANUAL' },
    deviceType: { type: String, default: 'UNKNOWN' },
    measurementUncertainty: { type: Number, min: 0, default: null },
    gpsAccuracyMetres: { type: Number, min: 0, default: null },

    environmentalConditions: {
      weather: { type: String, default: 'UNKNOWN' },
      surfaceCondition: { type: String, default: 'UNKNOWN' },
      atmosphericVisibilityM: { type: Number, min: 0, default: null },
      temperatureC: { type: Number, default: null }
    },
    dayNightCondition: {
      type: String,
      enum: ['DAYTIME', 'TWILIGHT', 'NIGHTTIME', 'UNKNOWN'],
      default: 'UNKNOWN'
    },

    datasetVersion: { type: String, default: 'v11-field-dataset-1.0' },
    algorithmVersion: { type: String, default: 'speedtwin-v11.1.0' },

    verificationStatus: {
      type: String,
      enum: ['PENDING_REVIEW', 'VERIFIED', 'REJECTED', 'ADJUDICATION_REQUIRED', 'SUPERSEDED'],
      default: 'PENDING_REVIEW',
      index: true
    },
    reviewerIdentity: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    reviewNotes: { type: String, default: '' },
    adjudicationHistory: { type: [adjudicationEntrySchema], default: [] },

    evidenceAttachmentRef: { type: String, default: null },

    privacyAndConsent: {
      consentGranted: { type: Boolean, default: false },
      anonymizedCollectorId: { type: String, default: 'anon-collector' },
      containsPersonalIdentifiers: { type: Boolean, default: false },
      locationSafeCollectionConfirmed: { type: Boolean, default: true }
    },

    originalMeasurementSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    correctionHistory: { type: [correctionEntrySchema], default: [] },
    notes: { type: String, default: '' }
  },
  { timestamps: true }
);

scientificEvidenceObservationSchema.index({ location: '2dsphere' });
scientificEvidenceObservationSchema.index({ domain: 1, evidenceCategory: 1, verificationStatus: 1 });
scientificEvidenceObservationSchema.index({ corridorId: 1, stableSegmentCode: 1, observedAt: -1 });

// Enforce invariant: MODEL_PREDICTION, SIMULATED_DATA, DEMONSTRATION_FIXTURE can NEVER be empirical-eligible
scientificEvidenceObservationSchema.pre('validate', function enforceEmpiricalIsolation(next) {
  if (
    this.isSyntheticExample ||
    NON_EMPIRICAL_CATEGORIES.includes(this.evidenceCategory) ||
    this.verificationStatus === 'REJECTED' ||
    this.verificationStatus === 'SUPERSEDED'
  ) {
    this.isEmpiricalEligible = false;
  } else if (
    this.evidenceCategory === 'AUTHORITATIVE_DATA' &&
    this.verificationStatus !== 'REJECTED'
  ) {
    this.isEmpiricalEligible = true;
  } else if (
    this.evidenceCategory === 'VERIFIED_FIELD_OBSERVATION' &&
    this.verificationStatus === 'VERIFIED'
  ) {
    this.isEmpiricalEligible = true;
  } else {
    this.isEmpiricalEligible = false;
  }
  next();
});

export const ScientificEvidenceObservation =
  mongoose.models.ScientificEvidenceObservation ||
  mongoose.model('ScientificEvidenceObservation', scientificEvidenceObservationSchema);
