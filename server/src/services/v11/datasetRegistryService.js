import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import {
  DatasetRegistryRecord,
  ScientificEvidenceObservation,
  AuditLog
} from '../../models/index.js';
import {
  validateObservationInput,
  createScientificObservation
} from './scientificEvidenceService.js';

/**
 * SpeedTwin V11 Phase 2 — Real-World Dataset Registry & Safe Import Engine
 *
 * Implements:
 *  - Reproducible manifest loading from datasets/manifests/phase2_dataset_registry_manifest.json
 *  - SHA-256 local file integrity verification
 *  - Dry-run schema validation & duplicate pre-check
 *  - Safe staged import with explicit target database logging & rollback tokens
 */

const MANIFEST_PATH = path.join(env.ROOT_DIR, 'datasets', 'manifests', 'phase2_dataset_registry_manifest.json');

export function computeLocalFileIntegrity(relativeFilePath) {
  if (!relativeFilePath) {
    return { exists: false, fileChecksumSha256: null, fileSizeBytes: null, fileIntegrityVerified: false };
  }
  const full = path.join(env.ROOT_DIR, relativeFilePath);
  if (!fs.existsSync(full)) {
    return { exists: false, fileChecksumSha256: null, fileSizeBytes: null, fileIntegrityVerified: false };
  }
  const buf = fs.readFileSync(full);
  return {
    exists: true,
    fileChecksumSha256: crypto.createHash('sha256').update(buf).digest('hex'),
    fileSizeBytes: buf.length,
    fileIntegrityVerified: true
  };
}

export function loadManifestFile() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return { manifestVersion: '0.0.0', datasets: [] };
  }
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
}

export async function syncAndListDatasetRegistry() {
  const manifest = loadManifestFile();
  const records = [];

  for (const item of manifest.datasets || []) {
    const integrity = computeLocalFileIntegrity(item.localCachePath);
    const existing = await DatasetRegistryRecord.findOne({ datasetId: item.datasetId });

    if (!existing) {
      const created = await DatasetRegistryRecord.create({
        datasetId: item.datasetId,
        datasetVersion: item.datasetVersion,
        name: item.name,
        sourceOrganisation: item.sourceOrganisation,
        originalUrl: item.originalUrl,
        retrievedAt: item.retrievedAt ? new Date(item.retrievedAt) : null,
        publicationDate: item.publicationDate || null,
        localCachePath: item.localCachePath || null,
        fileChecksumSha256: integrity.fileChecksumSha256,
        fileSizeBytes: integrity.fileSizeBytes,
        fileIntegrityVerified: integrity.fileIntegrityVerified,
        geographicBbox: item.geographicBbox || [],
        geographicCoverage: item.geographicCoverage || '',
        temporalCoverage: item.temporalCoverage || '',
        availableAttributes: item.availableAttributes || [],
        licence: item.licence,
        attribution: item.attribution,
        redistributionPermission: item.redistributionPermission || 'UNKNOWN',
        downloadAvailability: item.downloadAvailability || 'UNKNOWN',
        classification: item.classification,
        sourceReliabilityDescription: item.qualityLimitations || '',
        measurementMethod: item.measurementMethod || '',
        qualityAssessment: item.qualityLimitations || '',
        applicableValidationDomains: item.applicableValidationDomains || [],
        importStatus: item.classification === 'REQUIRES_PERMISSION' || item.classification === 'UNAVAILABLE' ? 'BLOCKED' : 'REGISTERED',
        versionHistory: [
          {
            version: item.datasetVersion,
            updatedAt: new Date(),
            checksumSha256: integrity.fileChecksumSha256,
            notes: 'Registered from reproducible Phase 2 manifest.'
          }
        ]
      });
      records.push(created.toObject());
    } else {
      // Refresh local checksum verification without overwriting import history
      existing.fileChecksumSha256 = integrity.fileChecksumSha256;
      existing.fileSizeBytes = integrity.fileSizeBytes;
      existing.fileIntegrityVerified = integrity.fileIntegrityVerified;
      await existing.save();
      records.push(existing.toObject());
    }
  }

  const byClassification = {};
  for (const r of records) {
    byClassification[r.classification] = (byClassification[r.classification] || 0) + 1;
  }

  return {
    manifestVersion: manifest.manifestVersion,
    totalDatasets: records.length,
    downloadedLocallyCount: records.filter((r) => r.fileIntegrityVerified).length,
    byClassification,
    datasets: records
  };
}

/**
 * Safe Dataset Import with Dry-Run Mode, Schema Validation, Duplicate Prevention & Rollback Token.
 */
export async function executeSafeDatasetImport({
  datasetId,
  records = [],
  dryRun = true,
  actor = 'Research Data Engineer'
} = {}) {
  if (!datasetId) {
    const err = new Error('datasetId is required.');
    err.statusCode = 400;
    throw err;
  }
  if (!Array.isArray(records) || records.length === 0) {
    const err = new Error('records must be a non-empty array.');
    err.statusCode = 400;
    throw err;
  }

  await syncAndListDatasetRegistry();
  const registryDoc = await DatasetRegistryRecord.findOne({ datasetId });
  if (!registryDoc) {
    const err = new Error(`Dataset "${datasetId}" is not registered in the dataset registry.`);
    err.statusCode = 404;
    throw err;
  }

  if (['REQUIRES_PERMISSION', 'UNAVAILABLE', 'INCOMPATIBLE_WITH_VALIDATION'].includes(registryDoc.classification)) {
    const err = new Error(
      `IMPORT_BLOCKED: Dataset "${datasetId}" is classified as ${registryDoc.classification} and cannot be imported into empirical validation.`
    );
    err.statusCode = 400;
    throw err;
  }

  const targetDatabaseName = mongoose.connection?.db?.databaseName || 'isolated_dev';
  const importToken = `IMP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const MAX_BATCH = 500;
  const slice = records.slice(0, MAX_BATCH);
  const validRows = [];
  const rejectedRows = [];
  let duplicateCount = 0;
  const seenInBatch = new Set();

  for (let i = 0; i < slice.length; i++) {
    const row = {
      ...slice[i],
      dataSource: slice[i].dataSource || registryDoc.name,
      datasetVersion: slice[i].datasetVersion || `${registryDoc.datasetId}@${registryDoc.datasetVersion}`
    };
    const check = validateObservationInput(row);
    if (!check.valid) {
      rejectedRows.push({ rowIndex: i + 1, errors: check.errors });
      continue;
    }
    const batchKey = `${check.normalized.domain}|${check.normalized.observationType}|${check.normalized.ts.toISOString()}|${check.normalized.lat.toFixed(5)}|${check.normalized.lng.toFixed(5)}|${check.normalized.measurementValue}`;
    if (seenInBatch.has(batchKey)) {
      duplicateCount += 1;
      rejectedRows.push({ rowIndex: i + 1, errors: ['DUPLICATE_IN_BATCH'] });
      continue;
    }
    seenInBatch.add(batchKey);
    validRows.push(row);
  }

  const importedIds = [];
  if (!dryRun) {
    for (let i = 0; i < validRows.length; i++) {
      const res = await createScientificObservation(validRows[i], { actor });
      if (res.accepted) {
        importedIds.push(res.observation.observationId);
      } else {
        if (res.errors?.includes('DUPLICATE_OBSERVATION')) duplicateCount += 1;
        rejectedRows.push({ rowIndex: i + 1, errors: res.errors, duplicateOf: res.duplicateOf || null });
      }
    }
  }

  const manifestEntry = {
    importToken,
    executedAt: new Date(),
    actor,
    dryRun: Boolean(dryRun),
    targetDatabaseName,
    submittedCount: records.length,
    importedCount: dryRun ? 0 : importedIds.length,
    rejectedCount: rejectedRows.length,
    duplicateCount,
    status: dryRun ? 'DRY_RUN_VERIFIED' : 'IMPORTED',
    importedObservationIds: importedIds,
    rejectedSample: rejectedRows.slice(0, 30)
  };

  registryDoc.importManifests.push(manifestEntry);
  if (dryRun) {
    if (registryDoc.importStatus === 'REGISTERED') registryDoc.importStatus = 'DRY_RUN_VERIFIED';
  } else {
    registryDoc.importStatus = 'IMPORTED';
    registryDoc.importedRecordCount += importedIds.length;
    registryDoc.rejectedRecordCount += rejectedRows.length;
    registryDoc.duplicateCount += duplicateCount;
  }
  await registryDoc.save();

  await AuditLog.create({
    eventType: dryRun ? 'V11_DATASET_IMPORT_DRY_RUN' : 'V11_DATASET_IMPORT_EXECUTED',
    actor,
    summary: `${dryRun ? 'Dry-run validated' : 'Imported'} dataset ${datasetId} on DB "${targetDatabaseName}" (valid=${validRows.length}, imported=${importedIds.length}, rejected=${rejectedRows.length}, duplicates=${duplicateCount}).`,
    details: { datasetId, importToken, dryRun, targetDatabaseName, importedCount: importedIds.length, rejectedCount: rejectedRows.length }
  });

  return {
    datasetId,
    importToken,
    dryRun: Boolean(dryRun),
    targetDatabaseName,
    attribution: registryDoc.attribution,
    licence: registryDoc.licence,
    submittedCount: records.length,
    truncatedAtMaxRows: records.length > MAX_BATCH ? MAX_BATCH : null,
    validSchemaCount: validRows.length,
    importedCount: dryRun ? 0 : importedIds.length,
    rejectedCount: rejectedRows.length,
    duplicateCount,
    importedObservationIds: importedIds,
    rejectedSample: rejectedRows.slice(0, 30),
    rollbackSupported: !dryRun && importedIds.length > 0
  };
}

export async function rollbackDatasetImport(importToken, { actor = 'Research Data Engineer' } = {}) {
  const registryDoc = await DatasetRegistryRecord.findOne({ 'importManifests.importToken': importToken });
  if (!registryDoc) {
    const err = new Error(`Import token "${importToken}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  const entry = registryDoc.importManifests.find((m) => m.importToken === importToken);
  if (!entry || entry.dryRun) {
    const err = new Error('Dry-run manifests have no persisted observations to roll back.');
    err.statusCode = 400;
    throw err;
  }
  if (entry.status === 'ROLLED_BACK') {
    const err = new Error(`Import token "${importToken}" was already rolled back.`);
    err.statusCode = 400;
    throw err;
  }

  const delRes = await ScientificEvidenceObservation.deleteMany({
    observationId: { $in: entry.importedObservationIds || [] }
  });

  entry.status = 'ROLLED_BACK';
  entry.rolledBackAt = new Date();
  entry.rolledBackBy = actor;
  registryDoc.importStatus = 'ROLLED_BACK';
  registryDoc.importedRecordCount = Math.max(0, registryDoc.importedRecordCount - (delRes.deletedCount || 0));
  await registryDoc.save();

  await AuditLog.create({
    eventType: 'V11_DATASET_IMPORT_ROLLED_BACK',
    actor,
    summary: `Rolled back dataset import ${importToken} (${delRes.deletedCount || 0} observations removed).`,
    details: { datasetId: registryDoc.datasetId, importToken, deletedCount: delRes.deletedCount || 0 }
  });

  return {
    datasetId: registryDoc.datasetId,
    importToken,
    deletedCount: delRes.deletedCount || 0,
    status: 'ROLLED_BACK'
  };
}
