import mongoose from 'mongoose';

const trafficObservationSchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      enum: ['TOMTOM_TRAFFIC_FLOW_V4', 'HERE_TRAFFIC_V7'],
      required: true,
      index: true
    },
    roadKey: { type: String, required: true, index: true },
    roadName: { type: String, default: null },
    roadClass: { type: String, default: null },
    coordinates: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true } // [lng, lat]
    },
    currentSpeedKmh: { type: Number, required: true, min: 0, max: 200 },
    freeFlowSpeedKmh: { type: Number, default: null },
    currentTravelTimeSec: { type: Number, default: null },
    freeFlowTravelTimeSec: { type: Number, default: null },
    congestionLevel: {
      type: String,
      enum: ['GREEN', 'YELLOW', 'ORANGE', 'RED', 'GREY'],
      default: 'GREY'
    },
    roadClosure: { type: Boolean, default: false },
    confidence: { type: Number, min: 0, max: 1, default: null },
    predictedOperatingSpeedKmh: { type: Number, default: null },
    holdoutSplit: {
      type: String,
      enum: ['CALIBRATION', 'HELD_OUT_VALIDATION'],
      default: 'HELD_OUT_VALIDATION',
      index: true
    },
    observedAt: { type: Date, default: Date.now, index: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } }
  },
  { timestamps: true }
);

trafficObservationSchema.index({ coordinates: '2dsphere' });

export const TrafficObservation = mongoose.model('TrafficObservation', trafficObservationSchema);
