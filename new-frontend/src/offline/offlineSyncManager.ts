/**
 * SpeedTwin V11 — Phase 4: Offline Field Evidence Queue & Secure Automatic Sync Manager
 *
 * Guarantees:
 *  - Explicit user consent required before capturing GPS/photo observations
 *  - Cross-user isolation via ownerUserId scoping (account switching or logout never mixes queues)
 *  - Idempotent uploads keyed by clientObservationId (retry never creates duplicate server rows)
 *  - Reviewer-approved conflict detection (CONFLICT_DETECTED -> human adjudication, original preserved)
 *  - Expired auth (HTTP 401) preserves local queue intact and surfaces re-authentication prompt
 *  - Simulated demo observations strictly tagged `isSimulatedDemo: true` (excluded from empirical validation)
 *  - Foreground reconnection auto-sync (honestly notes Background Sync is not guaranteed on all mobile browsers)
 */

import { getApiBaseUrl, getAuthToken, getAnonymousSessionId } from '../services/speedtwinApiClient.js';
import {
  OfflineFieldObservationRecord,
  SyncHistoryRecord,
  deleteOfflineObservation,
  enqueueOfflineObservation,
  listOfflineObservations,
  listSyncHistory,
  recordSyncHistory,
  updateOfflineObservationStatus,
} from './indexedDbManager';

export interface CreateOfflineObservationInput {
  ownerUserId: string;
  corridorCode: string | null;
  stableSegmentCode?: string | null;
  domain?: string;
  observationType: string;
  latitude: number;
  longitude: number;
  gpsAccuracyMetres?: number | null;
  measurementValue?: string | number | null;
  measurementUnit?: string | null;
  notes?: string;
  consentGranted: boolean;
  isSimulatedDemo?: boolean;
  attachmentMetadata?: { fileName: string; mimeType: string; sizeBytes: number } | null;
}

export interface SyncExecutionResult {
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'AUTH_EXPIRED' | 'NO_PENDING' | 'OFFLINE';
  attemptedCount: number;
  syncedCount: number;
  duplicateCount: number;
  conflictCount: number;
  failedCount: number;
  message: string;
}

let activeSyncPromise: Promise<SyncExecutionResult> | null = null;

export async function captureOfflineFieldObservation(
  input: CreateOfflineObservationInput
): Promise<OfflineFieldObservationRecord> {
  if (!input.consentGranted) {
    throw new Error('Explicit user consent is required before saving location or inspection evidence.');
  }
  if (!Number.isFinite(input.latitude) || !Number.isFinite(input.longitude)) {
    throw new Error('Valid latitude and longitude coordinates are required.');
  }

  const nowIso = new Date().toISOString();
  const clientObservationId = `offobs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const record: OfflineFieldObservationRecord = {
    clientObservationId,
    ownerUserId: input.ownerUserId || 'anonymous-device',
    corridorCode: input.corridorCode || null,
    stableSegmentCode: input.stableSegmentCode || null,
    domain: input.domain || 'SIGN_AUDIT',
    observationType: input.observationType || 'ROAD_SIGN_INSPECTION',
    latitude: Number(input.latitude),
    longitude: Number(input.longitude),
    gpsAccuracyMetres: input.gpsAccuracyMetres ?? null,
    observedAt: nowIso,
    localCreatedAt: nowIso,
    measurementValue: input.measurementValue ?? null,
    measurementUnit: input.measurementUnit ?? null,
    notes: String(input.notes || '').slice(0, 600),
    consentGranted: true,
    isSimulatedDemo: Boolean(input.isSimulatedDemo),
    attachmentMetadata: input.attachmentMetadata || null,
    schemaVersion: 'v11-offline-obs-1.0',
    source: input.isSimulatedDemo ? 'OFFLINE_DEMO_SIMULATION' : 'OFFLINE_FIELD_INSPECTOR',
    syncStatus: 'PENDING_SYNC',
    retryCount: 0,
    lastError: null,
    serverObservationId: null,
    conflictingVerifiedObservationId: null,
  };

  return enqueueOfflineObservation(record);
}

export async function getUserOfflineObservations(ownerUserId: string) {
  return listOfflineObservations(ownerUserId);
}

export async function removeUserOfflineObservation(clientObservationId: string, ownerUserId: string) {
  return deleteOfflineObservation(clientObservationId, ownerUserId);
}

export async function getUserSyncHistory(ownerUserId: string) {
  return listSyncHistory(ownerUserId);
}

/**
 * Synchronises pending observations strictly for the currently active `ownerUserId`.
 * Deduplicates concurrent sync triggers and handles partial success, conflicts, and 401 expiry safely.
 */
export async function syncPendingOfflineObservations(options: {
  ownerUserId: string;
  deviceQueueId?: string;
  pilotScope?: string;
}): Promise<SyncExecutionResult> {
  if (activeSyncPromise) return activeSyncPromise;

  const work = (async (): Promise<SyncExecutionResult> => {
    const ownerUserId = options.ownerUserId || 'anonymous-device';
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        status: 'OFFLINE',
        attemptedCount: 0,
        syncedCount: 0,
        duplicateCount: 0,
        conflictCount: 0,
        failedCount: 0,
        message: 'Device is offline. Pending observations remain safely queued in IndexedDB.',
      };
    }

    const all = await listOfflineObservations(ownerUserId);
    const pending = all.filter((o) => o.syncStatus === 'PENDING_SYNC' || o.syncStatus === 'SYNC_FAILED');
    if (pending.length === 0) {
      return {
        status: 'NO_PENDING',
        attemptedCount: 0,
        syncedCount: 0,
        duplicateCount: 0,
        conflictCount: 0,
        failedCount: 0,
        message: 'No pending offline observations to synchronise.',
      };
    }

    // Mark items SYNCING
    for (const obs of pending) {
      await updateOfflineObservationStatus(obs.clientObservationId, { syncStatus: 'SYNCING' });
    }

    const baseUrl = getApiBaseUrl();
    const syncUrl = baseUrl ? `${baseUrl}/api/v11/offline/sync/observations` : '/api/v11/offline/sync/observations';
    const token = getAuthToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-speedtwin-session': getAnonymousSessionId(),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const resp = await fetch(syncUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          deviceQueueId: options.deviceQueueId || `pwa-${getAnonymousSessionId()}`,
          ownerUserId,
          pilotScope: options.pilotScope || 'RURAL_CORRIDOR',
          observations: pending.map((o) => ({
            clientObservationId: o.clientObservationId,
            ownerUserId: o.ownerUserId,
            corridorCode: o.corridorCode,
            stableSegmentCode: o.stableSegmentCode,
            domain: o.domain,
            observationType: o.observationType,
            latitude: o.latitude,
            longitude: o.longitude,
            gpsAccuracyMetres: o.gpsAccuracyMetres,
            observedAt: o.observedAt,
            localCreatedAt: o.localCreatedAt,
            measurementValue: o.measurementValue,
            measurementUnit: o.measurementUnit,
            notes: o.notes,
            consentGranted: o.consentGranted,
            isSimulatedDemo: o.isSimulatedDemo,
            isSyntheticExample: o.isSimulatedDemo,
            attachmentMetadata: o.attachmentMetadata,
            schemaVersion: o.schemaVersion,
          })),
        }),
      });

      if (resp.status === 401) {
        for (const obs of pending) {
          await updateOfflineObservationStatus(obs.clientObservationId, {
            syncStatus: 'SYNC_FAILED',
            retryCount: obs.retryCount + 1,
            lastError: 'Authentication expired; sign in again to retry sync.',
          });
        }
        await recordSyncHistory({
          syncRunId: `sync-${Date.now().toString(36)}`,
          ownerUserId,
          timestamp: new Date().toISOString(),
          attemptedCount: pending.length,
          syncedCount: 0,
          duplicateCount: 0,
          conflictCount: 0,
          failedCount: pending.length,
          status: 'AUTH_EXPIRED',
          notes: 'HTTP 401 — local queue preserved for re-authentication.',
        });
        return {
          status: 'AUTH_EXPIRED',
          attemptedCount: pending.length,
          syncedCount: 0,
          duplicateCount: 0,
          conflictCount: 0,
          failedCount: pending.length,
          message: 'Session authentication expired (HTTP 401). Your offline observations are preserved locally; sign in and retry.',
        };
      }

      if (!resp.ok) {
        throw new Error(`Sync endpoint returned HTTP ${resp.status}`);
      }

      const json = await resp.json();
      const syncData = json?.sync;
      const itemResults: any[] = Array.isArray(syncData?.results) ? syncData.results : [];

      for (const r of itemResults) {
        const prev = pending.find((p) => p.clientObservationId === r.clientObservationId);
        if (!prev) continue;
        if (r.syncStatus === 'SYNCED') {
          await updateOfflineObservationStatus(r.clientObservationId, {
            syncStatus: 'SYNCED',
            serverObservationId: r.observationId || null,
            lastError: null,
          });
        } else if (r.syncStatus === 'CONFLICT_DETECTED') {
          await updateOfflineObservationStatus(r.clientObservationId, {
            syncStatus: 'CONFLICT_DETECTED',
            serverObservationId: r.observationId || null,
            conflictingVerifiedObservationId: r.conflictingVerifiedObservationId || null,
            lastError: 'Conflict with reviewer-approved evidence — queued for human adjudication.',
          });
        } else {
          await updateOfflineObservationStatus(r.clientObservationId, {
            syncStatus: 'SYNC_FAILED',
            retryCount: prev.retryCount + 1,
            lastError: Array.isArray(r.errors) ? r.errors.join('; ') : r.reason || 'Sync item failed.',
          });
        }
      }

      const syncedCount = Number(syncData?.syncedCount || 0);
      const duplicateCount = Number(syncData?.duplicateCount || 0);
      const conflictCount = Number(syncData?.conflictCount || 0);
      const failedCount = Number(syncData?.failedCount || 0);
      const overallStatus: SyncHistoryRecord['status'] =
        failedCount === 0 && conflictCount === 0
          ? 'SUCCESS'
          : syncedCount + duplicateCount > 0 || conflictCount > 0
            ? 'PARTIAL'
            : 'FAILED';

      await recordSyncHistory({
        syncRunId: `sync-${Date.now().toString(36)}`,
        ownerUserId,
        timestamp: new Date().toISOString(),
        attemptedCount: pending.length,
        syncedCount,
        duplicateCount,
        conflictCount,
        failedCount,
        status: overallStatus,
        notes: `Synced ${syncedCount}, idempotent duplicates ${duplicateCount}, conflicts ${conflictCount}, failed ${failedCount}.`,
      });

      return {
        status: overallStatus,
        attemptedCount: pending.length,
        syncedCount,
        duplicateCount,
        conflictCount,
        failedCount,
        message: `Sync complete: ${syncedCount} uploaded, ${duplicateCount} deduplicated, ${conflictCount} conflicts flagged, ${failedCount} failed.`,
      };
    } catch (err: any) {
      for (const obs of pending) {
        await updateOfflineObservationStatus(obs.clientObservationId, {
          syncStatus: 'SYNC_FAILED',
          retryCount: obs.retryCount + 1,
          lastError: err?.message || 'Network interruption during sync.',
        });
      }
      await recordSyncHistory({
        syncRunId: `sync-${Date.now().toString(36)}`,
        ownerUserId,
        timestamp: new Date().toISOString(),
        attemptedCount: pending.length,
        syncedCount: 0,
        duplicateCount: 0,
        conflictCount: 0,
        failedCount: pending.length,
        status: 'FAILED',
        notes: err?.message || 'Network error during sync.',
      });
      return {
        status: 'FAILED',
        attemptedCount: pending.length,
        syncedCount: 0,
        duplicateCount: 0,
        conflictCount: 0,
        failedCount: pending.length,
        message: `Synchronisation paused (${err?.message || 'network unreachable'}). Pending items remain safely stored locally.`,
      };
    } finally {
      activeSyncPromise = null;
    }
  })();

  activeSyncPromise = work;
  return work;
}
