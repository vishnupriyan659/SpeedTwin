/**
 * SpeedTwin V11 — Phase 6 Self-Learning Digital Twin API Client
 *
 * Bridges the isolated /intervention-learning research workspace with
 * the 21 Phase 6 REST endpoints (/api/v11/digital-twin/*) and corridor lookups.
 */

import { getApiBaseUrl, getAuthToken, getAnonymousSessionId } from '../services/speedtwinApiClient.js';
import { API_ENDPOINTS } from '../services/apiContracts';

export interface GovernanceActorContext {
  actorName?: string;
  role?: 'engineer' | 'admin' | 'viewer';
}

function resolveUrl(path: string): string {
  const base = getApiBaseUrl();
  return base ? `${base}${path}` : path;
}

function buildHeaders(actorCtx?: GovernanceActorContext): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'x-speedtwin-session': getAnonymousSessionId(),
  };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (actorCtx?.actorName) {
    headers['x-speedtwin-actor'] = actorCtx.actorName;
    headers['x-speedtwin-user-id'] = actorCtx.actorName;
  }
  if (actorCtx?.role) {
    headers['x-speedtwin-role'] = actorCtx.role;
  }
  return headers;
}

async function requestJson<T = any>(
  path: string,
  options: { method?: string; body?: any; actorCtx?: GovernanceActorContext } = {}
): Promise<T> {
  const resp = await fetch(resolveUrl(path), {
    method: options.method || 'GET',
    headers: buildHeaders(options.actorCtx),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(json?.error || `HTTP ${resp.status}`);
  }
  return json as T;
}

export async function fetchCorridorsList() {
  const json = await requestJson<{ corridors: any[] }>(API_ENDPOINTS.corridors.list);
  return json.corridors || [];
}

export async function fetchCorridorSegments(corridorId: string) {
  const json = await requestJson<{ segments: any[] }>(API_ENDPOINTS.corridors.segments(corridorId));
  return json.segments || [];
}

export async function fetchPhase6Library(domain?: string) {
  const qs = domain ? `?domain=${encodeURIComponent(domain)}` : '';
  return requestJson(`${API_ENDPOINTS.digitalTwinPhase6.library}${qs}`);
}

export async function fetchPhase6Interventions(includeSimulated = false) {
  return requestJson(`${API_ENDPOINTS.digitalTwinPhase6.interventions}?includeSimulated=${includeSimulated}`);
}

export async function createPhase6Intervention(payload: Record<string, any>, actorCtx?: GovernanceActorContext) {
  const json = await requestJson(API_ENDPOINTS.digitalTwinPhase6.interventions, {
    method: 'POST',
    body: payload,
    actorCtx,
  });
  return json.intervention;
}

export async function freezePhase6Baseline(
  interventionId: string,
  payload: Record<string, any>,
  actorCtx?: GovernanceActorContext
) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.freezeBaseline(interventionId), {
    method: 'POST',
    body: payload,
    actorCtx,
  });
}

export async function appendPhase6Monitoring(
  interventionId: string,
  payload: Record<string, any>,
  actorCtx?: GovernanceActorContext
) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.monitoring(interventionId), {
    method: 'POST',
    body: payload,
    actorCtx,
  });
}

export async function fetchPhase6ControlMatch(interventionId: string) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.controlMatch(interventionId));
}

export async function evaluatePhase6Intervention(
  interventionId: string,
  payload: Record<string, any> = {},
  actorCtx?: GovernanceActorContext
) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.evaluate(interventionId), {
    method: 'POST',
    body: payload,
    actorCtx,
  });
}

export async function transitionPhase6Lifecycle(
  interventionId: string,
  payload: { targetStatus: string; notes?: string; actualCostINR?: number },
  actorCtx?: GovernanceActorContext
) {
  const json = await requestJson(API_ENDPOINTS.digitalTwinPhase6.transition(interventionId), {
    method: 'POST',
    body: payload,
    actorCtx,
  });
  return json.intervention;
}

export async function fetchPhase6Recommendations(segmentCode: string) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.recommendations(segmentCode));
}

export async function comparePhase6Budget(payload: { corridorId?: string; budgetINR: number }) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.budgetCompare, {
    method: 'POST',
    body: payload,
  });
}

export async function simulatePhase6Scenario(payload: { segmentCode?: string; interventionTypeIds: string[] }) {
  const json = await requestJson(API_ENDPOINTS.digitalTwinPhase6.simulateScenario, {
    method: 'POST',
    body: payload,
  });
  return json.simulation;
}

export async function fetchPhase6Models(includeSimulated = true) {
  return requestJson(`${API_ENDPOINTS.digitalTwinPhase6.models}?includeSimulated=${includeSimulated}`);
}

export async function createPhase6CandidateModel(
  payload: { interventionIds?: string[]; allowSimulatedShadowDemo?: boolean; changeReasons?: string[] },
  actorCtx?: GovernanceActorContext
) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.createCandidate, {
    method: 'POST',
    body: payload,
    actorCtx,
  });
}

export async function shadowEvaluatePhase6Model(modelId: string, actorCtx?: GovernanceActorContext) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.shadowEvaluate(modelId), {
    method: 'POST',
    body: {},
    actorCtx,
  });
}

export async function promotePhase6Model(modelId: string, notes: string, actorCtx?: GovernanceActorContext) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.promoteModel(modelId), {
    method: 'POST',
    body: { notes },
    actorCtx,
  });
}

export async function rollbackPhase6Model(modelId: string, reason: string, actorCtx?: GovernanceActorContext) {
  return requestJson(API_ENDPOINTS.digitalTwinPhase6.rollbackModel(modelId), {
    method: 'POST',
    body: { reason },
    actorCtx,
  });
}

export async function fetchPhase6Drift() {
  const json = await requestJson(API_ENDPOINTS.digitalTwinPhase6.drift);
  return json.drift;
}

export async function fetchPhase6InspectionPriorities(corridorId?: string) {
  const qs = corridorId ? `?corridorId=${encodeURIComponent(corridorId)}&limit=12` : '?limit=12';
  return requestJson(`${API_ENDPOINTS.digitalTwinPhase6.inspectionPriorities}${qs}`);
}

export async function fetchPhase6HackathonDemo(corridorSlug = 'nh332-koliyanur-valavanur-tn') {
  const json = await requestJson(
    `${API_ENDPOINTS.digitalTwinPhase6.demo}?corridorSlug=${encodeURIComponent(corridorSlug)}`
  );
  return json.demo;
}

export async function fetchPhase6Experiments() {
  const json = await requestJson(API_ENDPOINTS.digitalTwinPhase6.experiments);
  return json.suite;
}

export async function exportPhase6Report(format: 'json' | 'csv' = 'json') {
  const resp = await fetch(resolveUrl(API_ENDPOINTS.digitalTwinPhase6.exportReport(format)), {
    method: 'GET',
    headers: buildHeaders(),
  });
  if (!resp.ok) throw new Error(`Export failed with HTTP ${resp.status}`);
  return format === 'csv' ? resp.text() : resp.json();
}
