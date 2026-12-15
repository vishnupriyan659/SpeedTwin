import mongoose from 'mongoose';

const gpsObservationSchema = new mongoose.Schema(
  {
    journeyId: { type: mongoose.Schema.Types.ObjectId, ref: 'GPSJourney', required: true, index: true },
    anonymousSessionId: { type: String, required: true },
    location: {
      type: { type: String, enum: ['Point'], required: true },
      coordinates: { type: [Number], required: true } // [lng, lat]
    },
    timestamp: { type: Date, required: true, index: true },
    accuracyMetres: { type: Number, default: null },
    rawDeviceSpeedMs: { type: Number, default: null },
    speedKmh: { type: Number, default: null },
    headingDeg: { type: Number, default: null },
    altitudeM: { type: Number, default: null },
    measurementSource: {
      type: String,
      enum: ['DEVICE_GPS', 'GPS_DISTANCE_ESTIMATE', 'UNAVAILABLE', 'SYNTHETIC_DEMO'],
      required: true
    },
    speedConfidence: { type: Number, min: 0, max: 1, default: 0 },
    matchedRoadKey: { type: String, default: null },
    matchedRoadName: { type: String, default: null },
    matchedSegmentCode: { type: String, default: null },
    matchStatus: {
      type: String,
      enum: ['MATCHED', 'ROAD_MATCH_UNCERTAIN', 'UNMAPPED'],
      default: 'UNMAPPED'
    },
    matchConfidence: { type: Number, min: 0, max: 1, default: 0 },
    qualityStatus: {
      type: String,
      enum: ['VALID', 'POOR_ACCURACY', 'STALE', 'STATIONARY_DRIFT', 'OUTLIER_SPEED', 'INVALID_COORDS'],
      default: 'VALID'
    },
    provenanceMode: {
      type: String,
      enum: ['REAL_GPS', 'SYNTHETIC_DEMO'],
      required: true
    }
  },
  { timestamps: true }
);

gpsObservationSchema.index({ location: '2dsphere' });
gpsObservationSchema.index({ matchedRoadKey: 1, timestamp: -1 });

export const GPSObservation =
  mongoose.models.GPSObservation || mongoose.model('GPSObservation', gpsObservationSchema);
