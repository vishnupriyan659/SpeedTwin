import mongoose from 'mongoose';

const roadDataCacheSchema = new mongoose.Schema(
  {
    cacheKey: { type: String, required: true, unique: true, index: true },
    center: {
      type: { type: String, enum: ['Point'], required: true },
      coordinates: { type: [Number], required: true }
    },
    bbox: { type: [Number], required: true },
    radiusMetres: { type: Number, default: 1200 },
    sourceEndpoint: { type: String, required: true },
    provenanceMode: {
      type: String,
      enum: ['REAL_DATA', 'CACHED_REAL_DATA'],
      default: 'REAL_DATA'
    },
    retrievedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: () => new Date(Date.now() + 24 * 3600 * 1000) },
    roadCount: { type: Number, default: 0 },
    payload: { type: mongoose.Schema.Types.Mixed, required: true }
  },
  { timestamps: true }
);

roadDataCacheSchema.index({ center: '2dsphere' });

export const RoadDataCache =
  mongoose.models.RoadDataCache || mongoose.model('RoadDataCache', roadDataCacheSchema);
