import mongoose from 'mongoose';

/**
 * SpeedTwin V10 — Phase 1 (Section 11): Integrated Field Data Collection Models
 *
 * Captures consented smartphone GPS observations, manual reference radar/stopwatch readings,
 * and CSV imports with journey-level grouping, deduplication, and anonymisation.
 */
const fieldObservationSessionSchema = new mongoose.Schema(
  {
    sessionCode: { type: String, required: true, unique: true, index: true },
    anonymousCollectorId: { type: String, required: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', index: true },
    consentGranted: { type: Boolean, required: true },
    consentTimestamp: { type: Date, required: true },
    vehicleCategory: {
      type: String,
      enum: ['TWO_WHEELER', 'AUTO_RICKSHAW', 'CAR_LMV', 'LCV', 'BUS_TRUCK', 'TRACTOR_AGRI', 'UNKNOWN'],
      default: 'CAR_LMV'
    },
    collectionMethod: {
      type: String,
      enum: ['SMARTPHONE_GPS', 'MANUAL_RADAR_SPOT', 'STOPWATCH_TRAP', 'CSV_FIELD_IMPORT'],
      default: 'SMARTPHONE_GPS'
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'STOPPED', 'DELETED'],
      default: 'ACTIVE'
    },
    startedAt: { type: Date, default: Date.now },
    stoppedAt: { type: Date, default: null },
    validObservationCount: { type: Number, default: 0 },
    rejectedObservationCount: { type: Number, default: 0 },
    notes: { type: String, default: '' }
  },
  { timestamps: true }
);

const fieldSpeedObservationSchema = new mongoose.Schema(
  {
    observationCode: { type: String, required: true, index: true },
    dedupeHash: { type: String, required: true, unique: true, index: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'FieldObservationSession', index: true },
    journeyId: { type: String, required: true, index: true },
    anonymousCollectorId: { type: String, required: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', index: true },
    segmentCode: { type: String, default: null, index: true },
    roadClassification: { type: String, default: 'unknown' },
    location: {
      type: { type: String, enum: ['Point'], required: true },
      coordinates: { type: [Number], required: true } // [lng, lat]
    },
    observedAt: { type: Date, required: true, index: true },
    observedSpeedKmh: { type: Number, required: true },
    manualReferenceSpeedKmh: { type: Number, default: null },
    vehicleCategory: {
      type: String,
      enum: ['TWO_WHEELER', 'AUTO_RICKSHAW', 'CAR_LMV', 'LCV', 'BUS_TRUCK', 'TRACTOR_AGRI', 'UNKNOWN'],
      default: 'CAR_LMV'
    },
    gpsAccuracyMetres: { type: Number, default: null },
    sourceType: {
      type: String,
      enum: [
        'CONSENTED_SMARTPHONE_GPS',
        'INDEPENDENT_TRAFFIC_SURVEY',
        'AUTHORISED_RADAR',
        'HISTORICAL_SPEED_DATASET',
        'EXTERNAL_TRAFFIC_PROVIDER'
      ],
      default: 'CONSENTED_SMARTPHONE_GPS'
    },
    daylightCondition: {
      type: String,
      enum: ['DAYTIME', 'TWILIGHT', 'NIGHTTIME', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    weatherCondition: {
      type: String,
      enum: ['DRY_CLEAR', 'RAIN_WET', 'FOG_LOW_VIS', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    isFreeFlow: { type: Boolean, default: true },
    acceptedForValidation: { type: Boolean, default: true },
    rejectionReasons: [{ type: String }],
    notes: { type: String, default: '' }
  },
  { timestamps: true }
);

fieldSpeedObservationSchema.index({ location: '2dsphere' });
fieldSpeedObservationSchema.index({ corridorId: 1, journeyId: 1, observedAt: 1 });

export const FieldObservationSession =
  mongoose.models.FieldObservationSession ||
  mongoose.model('FieldObservationSession', fieldObservationSessionSchema);

export const FieldSpeedObservation =
  mongoose.models.FieldSpeedObservation ||
  mongoose.model('FieldSpeedObservation', fieldSpeedObservationSchema);
