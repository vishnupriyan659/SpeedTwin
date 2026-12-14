import mongoose from 'mongoose';

const datasetSourceSchema = new mongoose.Schema(
  {
    sourceKey: { type: String, required: true, index: true },
    name: { type: String, required: true },
    category: {
      type: String,
      enum: [
        'road_network',
        'buildings',
        'population',
        'street_imagery',
        'traffic_volume',
        'gps_probe',
        'blackspots',
        'reference_labels'
      ],
      required: true
    },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null },
    status: {
      type: String,
      enum: ['AVAILABLE', 'PARTIALLY_AVAILABLE', 'UNAVAILABLE', 'REQUIRES_CONFIGURATION'],
      required: true
    },
    provenanceMode: {
      type: String,
      enum: ['REAL_DATA', 'CACHED_REAL_DATA', 'ESTIMATED', 'SYNTHETIC_DEMO'],
      required: true
    },
    sourceUrlOrFile: { type: String, required: true },
    accessDate: { type: Date, required: true },
    licence: { type: String, required: true },
    attribution: { type: String, default: '' },
    geographicalCoverage: { type: String, required: true },
    completenessRatio: { type: Number, min: 0, max: 1, default: 0 },
    recordCount: { type: Number, default: 0 },
    processingMethod: { type: String, required: true },
    knownLimitations: [{ type: String }],
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

export const DatasetSource =
  mongoose.models.DatasetSource || mongoose.model('DatasetSource', datasetSourceSchema);
