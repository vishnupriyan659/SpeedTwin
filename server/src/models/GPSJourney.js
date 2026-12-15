import mongoose from 'mongoose';

const gpsJourneySchema = new mongoose.Schema(
  {
    journeyCode: { type: String, required: true, unique: true, index: true },
    anonymousSessionId: { type: String, required: true, index: true },
    consentId: { type: mongoose.Schema.Types.ObjectId, ref: 'UserConsent', default: null },
    consentGranted: { type: Boolean, required: true, default: false },
    mode: {
      type: String,
      enum: ['REAL_GPS', 'SYNTHETIC_DEMO'],
      default: 'REAL_GPS'
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'PAUSED', 'COMPLETED'],
      default: 'ACTIVE'
    },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date, default: null },
    retentionDays: { type: Number, default: 30 },
    retentionExpiresAt: { type: Date, default: () => new Date(Date.now() + 30 * 86400000) },
    roadsTravelled: [{ type: String }],
    segmentKeysVisited: [{ type: String }],
    summary: {
      totalDistanceKm: { type: Number, default: 0 },
      durationSeconds: { type: Number, default: 0 },
      totalObservations: { type: Number, default: 0 },
      validObservations: { type: Number, default: 0 },
      rejectedObservations: { type: Number, default: 0 },
      avgSpeedKmh: { type: Number, default: null },
      maxReliableSpeedKmh: { type: Number, default: null },
      timeAboveBenchmarkSec: { type: Number, default: 0 },
      timeAboveVerifiedLimitSec: { type: Number, default: 0 },
      gpsCoveragePct: { type: Number, default: 0 },
      singleVehicleNotice: {
        type: String,
        default:
          'Single-vehicle journey trace only; does not represent corridor-wide traffic operating speeds or legal enforcement.'
      },
      missingInfo: [{ type: String }]
    }
  },
  { timestamps: true }
);

export const GPSJourney =
  mongoose.models.GPSJourney || mongoose.model('GPSJourney', gpsJourneySchema);
