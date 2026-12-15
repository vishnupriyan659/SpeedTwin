import mongoose from 'mongoose';

const postedSpeedLimitSchema = new mongoose.Schema(
  {
    roadKey: { type: String, required: true, index: true },
    osmWayId: { type: String, default: null },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null },
    segmentCode: { type: String, default: null },
    maxspeedRaw: { type: String, default: null },
    maxspeedKmh: { type: Number, default: null },
    forwardKmh: { type: Number, default: null },
    backwardKmh: { type: Number, default: null },
    conditionalRaw: { type: String, default: null },
    vehicleLimits: { type: mongoose.Schema.Types.Mixed, default: {} },
    sourceTag: { type: String, default: 'OSM maxspeed tag inspection' },
    provenanceClass: {
      type: String,
      enum: [
        'AUTHORITY_VERIFIED_LIMIT',
        'FIELD_VERIFIED_LIMIT',
        'OSM_RECORDED_LIMIT',
        'STATUTORY_DEFAULT_CANDIDATE',
        'CONFLICTING_LIMIT',
        'UNKNOWN_LIMIT'
      ],
      required: true
    },
    verificationStatus: { type: String, default: 'UNVERIFIED' },
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    direction: { type: String, enum: ['BOTH', 'FORWARD', 'BACKWARD'], default: 'BOTH' },
    observationDate: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

export const PostedSpeedLimit =
  mongoose.models.PostedSpeedLimit || mongoose.model('PostedSpeedLimit', postedSpeedLimitSchema);
