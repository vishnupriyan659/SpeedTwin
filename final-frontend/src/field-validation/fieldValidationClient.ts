/**
 * SpeedTwin V11 — Phase 5 Field Validation Client
 *
 * Bridges the isolated /field-validation mobile research workspace with:
 *  - Backend Phase 5 Field Validation APIs (/api/v11/field-validation/*)
 *  - Existing Phase 4 IndexedDB storage & secure sync manager (offline-first!)
 */

import { getApiBaseUrl, getAuthToken, getAnonymousSessionId } from '../services/speedtwinApiClient.js';

function resolveUrl(path: string): string {
  const base = getApiBaseUrl();
  return base ? `${base}${path}` : path;
}

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'x-speedtwin-session': getAnonymousSessionId(),
  };
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export async function createBackendFieldExperiment(payload: Record<string, any>) {
  const resp = await fetch(resolveUrl('/api/v11/field-validation/experiments'), {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify(payload),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json?.error || `HTTP ${resp.status}`);
  return json.experiment;
}

export async function transitionBackendFieldExperiment(
  experimentId: string,
  action: 'start' | 'pause' | 'resume' | 'stop'
) {
  const resp = await fetch(
    resolveUrl(`/api/v11/field-validation/experiments/${encodeURIComponent(experimentId)}/${action}`),
    { method: 'POST', headers: buildHeaders() }
  );
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json?.error || `HTTP ${resp.status}`);
  return json.experiment;
}

export async function uploadBackendGpsBatch(experimentId: string, samples: Array<Record<string, any>>) {
  const resp = await fetch(
    resolveUrl(`/api/v11/field-validation/experiments/${encodeURIComponent(experimentId)}/gps-batch`),
    {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify({ samples }),
    }
  );
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json?.error || `HTTP ${resp.status}`);
  return json.batch;
}

export async function recordBackendHazardEncounter(experimentId: string, payload: Record<string, any>) {
  const resp = await fetch(
    resolveUrl(`/api/v11/field-validation/experiments/${encodeURIComponent(experimentId)}/hazards`),
    {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify(payload),
    }
  );
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json?.error || `HTTP ${resp.status}`);
  return json.encounter;
}

export async function fetchPhase5Dashboard() {
  const resp = await fetch(resolveUrl('/api/v11/field-validation/dashboard'), {
    method: 'GET',
    headers: buildHeaders(),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json?.error || `HTTP ${resp.status}`);
  return json.dashboard;
}

export async function fetchPhase5AblationStudy() {
  const resp = await fetch(resolveUrl('/api/v11/field-validation/ablation?devCount=8&regCount=4&holdoutCount=6'), {
    method: 'GET',
    headers: buildHeaders(),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json?.error || `HTTP ${resp.status}`);
  return json.ablation;
}

export async function exportAnonymisedPhase5Report(format: 'json' | 'csv' = 'json') {
  const resp = await fetch(resolveUrl(`/api/v11/field-validation/export?format=${format}`), {
    method: 'GET',
    headers: buildHeaders(),
  });
  if (!resp.ok) throw new Error(`Export failed with HTTP ${resp.status}`);
  return format === 'csv' ? resp.text() : resp.json();
}
