import mongoose from 'mongoose';

const chennaiIncidentSchema = new mongoose.Schema(
  {
    incidentKey: { type: String, required: true, unique: true, index: true },
    incidentType: {
      type: String,
      enum: [
        'ACCIDENT',
        'ROAD_CLOSURE',
        'BROKEN_DOWN_VEHICLE',
        'ROADWORKS',
        'ROAD_OBSTRUCTION',
        'SEVERE_CONGESTION',
        'OTHER_HAZARD'
      ],
      required: true,
      index: true
    },
    sourceType: {
      type: String,
      enum: ['PROVIDER_TOMTOM_V5', 'PROVIDER_HERE_V7', 'CROWDSOURCED_USER', 'AUTHORITY_VERIFIED'],
      required: true,
      index: true
    },
    verificationStatus: {
      type: String,
      enum: ['PROVIDER_REPORTED', 'UNVERIFIED_USER_REPORT', 'VERIFIED_INCIDENT', 'DISMISSED'],
      default: 'UNVERIFIED_USER_REPORT',
      index: true
    },
    severity: {
      type: String,
      enum: ['LOW', 'MODERATE', 'MAJOR', 'CRITICAL', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, default: '', maxlength: 500 },
    roadName: { type: String, default: null },
    locationLabel: { type: String, default: 'Chennai Pilot Corridor' },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true } // [lng, lat]
    },
    delaySeconds: { type: Number, default: null },
    roadClosed: { type: Boolean, default: false },
    anonymousSessionId: { type: String, default: null, index: true },
    reportedAt: { type: Date, default: Date.now, index: true },
    lastUpdatedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true, index: { expires: 0 } }
  },
  { timestamps: true }
);

chennaiIncidentSchema.index({ location: '2dsphere' });

export const ChennaiIncident = mongoose.model('ChennaiIncident', chennaiIncidentSchema);
