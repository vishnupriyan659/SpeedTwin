import mongoose from 'mongoose';

/**
 * SpeedTwin V11 Phase 2 — Real-World Dataset Registry Model
 *
 * Stores dataset discovery metadata, SHA-256 integrity checksums, licences,
 * attribution, quality assessments, dry-run/import manifests, and rollback history
 * strictly separate from raw observation collections.
 */

export const DATASET_CLASSIFICATIONS = [
  'DIRECTLY_USABLE',
  'REQUIRES_PROCESSING',
  'CONTEXTUAL_EVIDENCE_ONLY',
  'REQUIRES_PERMISSION',
  'UNAVAILABLE',
  'INCOMPATIBLE_WITH_VALIDATION'
];

const importManifestEntrySchema = new mongoose.Schema(
  {
    importToken: { type: String, required: true },
    executedAt: { type: Date, default: Date.now },
    actor: { type: String, default: 'system' },
    dryRun: { type: Boolean, default: true },
    targetDatabaseName: { type: String, default: 'isolated_dev' },
    submittedCount: { type: Number, default: 0 },
    importedCount: { type: Number, default: 0 },
    rejectedCount: { type: Number, default: 0 },
    duplicateCount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['DRY_RUN_VERIFIED', 'IMPORTED', 'ROLLED_BACK', 'FAILED'],
      default: 'DRY_RUN_VERIFIED'
    },
    importedObservationIds: { type: [String], default: [] },
    rejectedSample: { type: [mongoose.Schema.Types.Mixed], default: [] },
    rolledBackAt: { type: Date, default: null },
    rolledBackBy: { type: String, default: null }
  },
  { _id: false }
);

const datasetRegistryRecordSchema = new mongoose.Schema(
  {
    datasetId: { type: String, required: true, unique: true, index: true },
    datasetVersion: { type: String, required: true },
    name: { type: String, required: true },
    sourceOrganisation: { type: String, required: true },
    originalUrl: { type: String, default: null },
    retrievedAt: { type: Date, default: null },
    publicationDate: { type: String, default: null },

    localCachePath: { type: String, default: null },
    fileChecksumSha256: { type: String, default: null },
    fileSizeBytes: { type: Number, default: null },
    fileIntegrityVerified: { type: Boolean, default: false },

    geographicBbox: { type: [Number], default: [] },
    geographicCoverage: { type: String, default: '' },
    temporalCoverage: { type: String, default: '' },
    availableAttributes: { type: [String], default: [] },
    dataSchema: { type: mongoose.Schema.Types.Mixed, default: {} },

    licence: { type: String, required: true },
    attribution: { type: String, required: true },
    redistributionPermission: { type: String, default: 'UNKNOWN' },
    downloadAvailability: { type: String, default: 'UNKNOWN' },
    classification: {
      type: String,
      enum: DATASET_CLASSIFICATIONS,
      required: true,
      index: true
    },

    sourceReliabilityDescription: { type: String, default: '' },
    measurementMethod: { type: String, default: '' },
    qualityAssessment: { type: String, default: '' },
    applicableValidationDomains: { type: [String], default: [] },

    importStatus: {
      type: String,
      enum: ['REGISTERED', 'DRY_RUN_VERIFIED', 'IMPORTED', 'ROLLED_BACK', 'BLOCKED'],
      default: 'REGISTERED',
      index: true
    },
    importedRecordCount: { type: Number, default: 0 },
    rejectedRecordCount: { type: Number, default: 0 },
    duplicateCount: { type: Number, default: 0 },
    versionHistory: {
      type: [
        {
          version: String,
          updatedAt: Date,
          checksumSha256: String,
          notes: String
        }
      ],
      default: []
    },
    importManifests: { type: [importManifestEntrySchema], default: [] }
  },
  { timestamps: true }
);

export const DatasetRegistryRecord =
  mongoose.models.DatasetRegistryRecord ||
  mongoose.model('DatasetRegistryRecord', datasetRegistryRecordSchema);
