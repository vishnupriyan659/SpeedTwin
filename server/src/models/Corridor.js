import mongoose from 'mongoose';

const corridorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true },
    highwayRef: { type: String, default: '' },
    stateRegion: { type: String, default: 'Tamil Nadu, India' },
    countryPack: { type: String, default: 'india' },
    description: { type: String, default: '' },
    provenanceMode: {
      type: String,
      enum: ['REAL_DATA', 'CACHED_REAL_DATA', 'ESTIMATED', 'SYNTHETIC_DEMO'],
      default: 'CACHED_REAL_DATA'
    },
    evidenceTier: {
      type: Number,
      enum: [0, 1, 2],
      default: 0
    },
    bbox: {
      type: [Number], // [minLng, minLat, maxLng, maxLat]
      default: []
    },
    geometry: {
      type: {
        type: String,
        enum: ['LineString', 'MultiLineString'],
        required: true
      },
      coordinates: {
        type: mongoose.Schema.Types.Mixed,
        required: true
      }
    },
    totalLengthKm: { type: Number, default: 0 },
    segmentCount: { type: Number, default: 0 },
    analysisStatus: {
      state: {
        type: String,
        enum: ['IDLE', 'IMPORTING', 'ANALYSING', 'COMPLETED', 'FAILED'],
        default: 'IDLE'
      },
      progressPct: { type: Number, default: 0 },
      stage: { type: String, default: 'Not analysed' },
      lastRunAt: { type: Date, default: null },
      error: { type: String, default: null },
      modelVersion: { type: String, default: 'v7.0.0' }
    },
    coverageSummary: {
      overallCompleteness: { type: Number, default: 0 },
      roadNetwork: { type: String, default: 'UNAVAILABLE' },
      buildingFootprints: { type: String, default: 'UNAVAILABLE' },
      institutions: { type: String, default: 'UNAVAILABLE' },
      streetImagery: { type: String, default: 'REQUIRES_CONFIGURATION' },
      postedSpeedLimits: { type: String, default: 'UNAVAILABLE' },
      trafficVolume: { type: String, default: 'UNAVAILABLE' },
      operatingSpeeds: { type: String, default: 'UNAVAILABLE' },
      independentValidation: { type: String, default: 'PARTIALLY_AVAILABLE' },
      feasibilityNotes: [{ type: String }],
      contextOnlyScreeningAllowed: { type: Boolean, default: true }
    },
    summaryCounts: {
      PRIORITY_REVIEW: { type: Number, default: 0 },
      VERIFY_FIRST: { type: Number, default: 0 },
      MONITOR: { type: Number, default: 0 },
      CANNOT_ASSESS: { type: Number, default: 0 }
    },
    spatialContextCache: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    datasetSources: [{ type: mongoose.Schema.Types.ObjectId, ref: 'DatasetSource' }]
  },
  { timestamps: true }
);

corridorSchema.index({ geometry: '2dsphere' });

export const Corridor = mongoose.models.Corridor || mongoose.model('Corridor', corridorSchema);
