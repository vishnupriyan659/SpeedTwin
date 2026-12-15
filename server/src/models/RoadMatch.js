import mongoose from 'mongoose';

const roadMatchSchema = new mongoose.Schema(
  {
    journeyId: { type: mongoose.Schema.Types.ObjectId, ref: 'GPSJourney', default: null, index: true },
    observationId: { type: mongoose.Schema.Types.ObjectId, ref: 'GPSObservation', default: null },
    location: {
      type: { type: String, enum: ['Point'], required: true },
      coordinates: { type: [Number], required: true }
    },
    candidateCount: { type: Number, default: 0 },
    selectedRoadKey: { type: String, default: null },
    selectedRoadName: { type: String, default: null },
    selectedSegmentCode: { type: String, default: null },
    distanceMetres: { type: Number, default: null },
    headingCompatibility: { type: Number, default: null },
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    status: {
      type: String,
      enum: ['MATCHED', 'ROAD_MATCH_UNCERTAIN', 'UNMAPPED'],
      required: true
    },
    ambiguityReason: { type: String, default: null }
  },
  { timestamps: true }
);

roadMatchSchema.index({ location: '2dsphere' });

export const RoadMatch =
  mongoose.models.RoadMatch || mongoose.model('RoadMatch', roadMatchSchema);
