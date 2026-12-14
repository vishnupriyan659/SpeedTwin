import mongoose from 'mongoose';

const speedObservationSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', default: null, index: true },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true
      },
      coordinates: {
        type: [Number],
        required: true
      }
    },
    timestamp: { type: Date, required: true },
    speedKmh: { type: Number, required: true },
    vehicleCategory: {
      type: String,
      enum: ['car_m1', 'two_wheeler', 'heavy_truck_bus', 'lcv', 'auto_rickshaw', 'unspecified'],
      default: 'unspecified'
    },
    observationSource: { type: String, required: true },
    provenanceStatus: {
      type: String,
      enum: ['OBSERVED', 'SYNTHETIC'],
      required: true
    },
    snapDistanceMetres: { type: Number, default: null },
    qualityFlags: [{ type: String }],
    acceptedForAnalysis: { type: Boolean, default: true }
  },
  { timestamps: true }
);

speedObservationSchema.index({ location: '2dsphere' });

export const SpeedObservation =
  mongoose.models.SpeedObservation || mongoose.model('SpeedObservation', speedObservationSchema);
