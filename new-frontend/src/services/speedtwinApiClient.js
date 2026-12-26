/**
 * Centralized SpeedTwin V10 Backend API Client (Integrated with MERN Express Backend)
 *
 * Security & Integrity Guarantees:
 * - Reads VITE_SPEEDTWIN_API_BASE_URL from environment (never hardcodes secrets or admin keys).
 * - Attaches Authorization: Bearer <token> strictly from in-memory Zustand session (never localStorage/sessionStorage).
 * - Attaches per-tab anonymous session header (x-speedtwin-session) for navigation & field collection ownership.
 * - NEVER silently substitutes mock/preview data when a live backend call fails; returns explicit
 *   error and DATA_UNAVAILABLE provenance so the UI remains transparent.
 */

import { API_ENDPOINTS } from './apiContracts.ts';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

// Strictly in-memory token getter registered by the Zustand auth slice (never persisted to web storage)
let inMemoryTokenGetter = () => null;
const TAB_ANON_SESSION_ID = `st-web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function registerAuthTokenGetter(getterFn) {
  inMemoryTokenGetter = typeof getterFn === 'function' ? getterFn : () => null;
}

export function getAuthToken() {
  return inMemoryTokenGetter?.() || null;
}

export function getAnonymousSessionId() {
  return TAB_ANON_SESSION_ID;
}

/**
 * Resolves the backend API base URL for local, LAN, and same-origin deployments.
 * - Empty/unset preserves UI_PREVIEW_DEMO mode.
 * - "/" or "same-origin" resolves to window.location.origin (e.g. Express static hosting or Vite proxy).
 * - Loopback hosts ("localhost" / "127.0.0.1") automatically adapt to the active LAN hostname when opened remotely.
 */
export function resolveBackendBaseUrl(rawValue) {
  const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!raw) return '';

  if (raw === '/' || raw.toLowerCase() === 'same-origin') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin.replace(/\/+$/, '');
    }
    return 'http://127.0.0.1:5000';
  }

  const cleaned = raw.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const pageHost = window.location.hostname;
    const isLocalPage =
      pageHost === 'localhost' || pageHost === '127.0.0.1' || pageHost === '::1' || pageHost === '[::1]';
    if (!isLocalPage) {
      try {
        const parsed = new URL(cleaned);
        if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
          parsed.hostname = pageHost;
          return parsed.toString().replace(/\/+$/, '');
        }
      } catch {
        // Fall through to cleaned string when non-URL relative value is supplied
      }
    }
  }
  return cleaned;
}

export function getApiBaseUrl() {
  return resolveBackendBaseUrl(import.meta.env?.VITE_SPEEDTWIN_API_BASE_URL);
}

export function isBackendConfigured() {
  return Boolean(getApiBaseUrl());
}

/**
 * Distinguishes connected backend mode from explicit opt-in preview mode and
 * unconfigured production deployments (which must surface an explicit unavailable notice
 * instead of silently masquerading as connected data).
 */
export function isPreviewDemoAllowed() {
  const isProd = Boolean(import.meta.env?.PROD);
  if (!isProd) return true;
  return String(import.meta.env?.VITE_ENABLE_PREVIEW_DEMO || '').toLowerCase() === 'true';
}

export function getBackendConnectivityMode() {
  if (isBackendConfigured()) return 'CONNECTED_BACKEND';
  return isPreviewDemoAllowed() ? 'EXPLICIT_PREVIEW_DEMO' : 'PRODUCTION_BACKEND_UNCONFIGURED';
}

export function isValidMongoObjectId(id) {
  return typeof id === 'string' && OBJECT_ID_REGEX.test(id.trim());
}

/**
 * Core HTTP helper with strict error transparency (no silent mock fallback).
 */
export async function apiRequest(path, options = {}) {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return {
      ok: false,
      status: 0,
      provenance: 'UI_PREVIEW_DEMO',
      backendConfigured: false,
      error: 'Live SpeedTwin backend URL (VITE_SPEEDTWIN_API_BASE_URL) is not configured in this preview environment.',
      data: null,
    };
  }

  const {
    method = 'GET',
    body = undefined,
    isFormData = false,
    headers = {},
    signal = undefined,
    timeoutMs = 25000,
  } = options;

  const token = inMemoryTokenGetter?.();
  const reqHeaders = {
    Accept: 'application/json',
    'x-speedtwin-session': TAB_ANON_SESSION_ID,
    ...headers,
  };

  if (!isFormData && body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  const controller = !signal ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
      signal: signal || controller?.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    let payload = null;
    if (contentType.includes('application/json')) {
      payload = await response.json().catch(() => null);
    } else if (contentType.includes('text/')) {
      payload = await response.text().catch(() => null);
    } else {
      payload = await response.blob().catch(() => null);
    }

    if (!response.ok) {
      const serverMsg =
        (payload && typeof payload === 'object' && (payload.message || payload.error)) ||
        `Backend responded with HTTP ${response.status}`;
      return {
        ok: false,
        status: response.status,
        provenance: 'DATA_UNAVAILABLE',
        backendConfigured: true,
        error: serverMsg,
        data: null,
      };
    }

    return {
      ok: true,
      status: response.status,
      provenance: 'CONNECTED_BACKEND',
      backendConfigured: true,
      error: null,
      data: payload,
    };
  } catch (err) {
    const aborted = err?.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      provenance: 'DATA_UNAVAILABLE',
      backendConfigured: true,
      error: aborted
        ? 'Backend request timed out. Live data could not be loaded.'
        : err?.message || 'Network error while reaching SpeedTwin backend.',
      data: null,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function mapVehicleCategoryForBackend(v) {
  const s = String(v || 'passenger_car').toLowerCase();
  if (s === 'two_wheeler' || s === 'motorcycle') return 'motorcycle';
  if (s === 'bus') return 'bus';
  if (s === 'heavy_truck' || s === 'light_commercial' || s === 'truck') return 'truck';
  return 'car';
}

export const speedtwinApi = {
  // 0. Health
  health: () => apiRequest(API_ENDPOINTS.health),

  // 1. Auth
  auth: {
    login: ({ email, password }) =>
      apiRequest(API_ENDPOINTS.auth.login, {
        method: 'POST',
        body: { email: String(email || '').trim(), password: String(password || '') },
      }),
    register: ({ name, email, password, organisation }) =>
      // Never sends an elevated role from client UI; backend enforces default viewer role
      apiRequest(API_ENDPOINTS.auth.register, {
        method: 'POST',
        body: {
          name: String(name || '').trim(),
          email: String(email || '').trim(),
          password: String(password || ''),
          organisation: String(organisation || '').trim(),
        },
      }),
    me: () => apiRequest(API_ENDPOINTS.auth.me),
    logout: () => apiRequest(API_ENDPOINTS.auth.logout, { method: 'POST' }),
  },

  // 2. Destination-Based Navigation, Dynamic Route Safety & Live Drive Sessions
  navigation: {
    geocode: (query, limit = 6) =>
      apiRequest(
        `${API_ENDPOINTS.navigation.geocode}?q=${encodeURIComponent(String(query || '').trim())}&limit=${limit}`
      ),
    autocomplete: (query, limit = 6) =>
      apiRequest(
        `${API_ENDPOINTS.navigation.autocomplete}?q=${encodeURIComponent(String(query || '').trim())}&limit=${limit}`
      ),
    reverse: (lat, lng) =>
      apiRequest(`${API_ENDPOINTS.navigation.reverse}?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`),
    calculateRoute: ({ origin, destination, vehicleCategory, includeAlternatives = true, autoAnalyseSafety = true }) =>
      apiRequest(API_ENDPOINTS.navigation.route, {
        method: 'POST',
        timeoutMs: 45000,
        body: {
          origin,
          destination,
          vehicleCategory: mapVehicleCategoryForBackend(vehicleCategory),
          includeAlternatives,
          autoAnalyseSafety,
        },
      }),
    getRoute: (routeId) => apiRequest(API_ENDPOINTS.navigation.routeById(routeId)),
    analyseRoute: (routeId) =>
      apiRequest(API_ENDPOINTS.navigation.analyseRoute(routeId), { method: 'POST', timeoutMs: 40000 }),
    offlinePack: (routeId) => apiRequest(API_ENDPOINTS.navigation.offlinePack(routeId)),
    startSession: ({ routeId, mode = 'LIVE_GPS_MODE', vehicleCategory = 'car', consentGranted = false }) =>
      apiRequest(API_ENDPOINTS.navigation.startSession, {
        method: 'POST',
        body: {
          routeId,
          mode,
          vehicleCategory: mapVehicleCategoryForBackend(vehicleCategory),
          consentGranted,
        },
      }),
    updateSession: (sessionCode, fixPayload) =>
      apiRequest(API_ENDPOINTS.navigation.updateSession(sessionCode), {
        method: 'POST',
        body: fixPayload,
      }),
    rerouteSession: (sessionCode, { latitude, longitude }) =>
      apiRequest(API_ENDPOINTS.navigation.rerouteSession(sessionCode), {
        method: 'POST',
        timeoutMs: 40000,
        body: { latitude, longitude },
      }),
    replayStep: (sessionCode, { stepMeters = 400, simulatedSpeedKmh = 54 } = {}) =>
      apiRequest(API_ENDPOINTS.navigation.replayStep(sessionCode), {
        method: 'POST',
        body: { stepMeters, simulatedSpeedKmh },
      }),
    endSession: (sessionCode) =>
      apiRequest(API_ENDPOINTS.navigation.endSession(sessionCode), { method: 'POST', body: {} }),
    fetchGuidance: ({ lat, lon, vehicleCategory, corridorId }) =>
      apiRequest(API_ENDPOINTS.navigation.driverGuidance, {
        method: 'POST',
        body: {
          latitude: lat,
          longitude: lon,
          vehicleCategory: mapVehicleCategoryForBackend(vehicleCategory),
          corridorId,
        },
      }),
  },

  // 3. Corridors & Overview/Explore
  corridors: {
    list: () => apiRequest(API_ENDPOINTS.corridors.list),
    mapBundle: (corridorId) => {
      if (!isValidMongoObjectId(corridorId)) {
        return Promise.resolve({
          ok: false,
          status: 400,
          provenance: 'UI_PREVIEW_DEMO',
          backendConfigured: isBackendConfigured(),
          error: 'Corridor ID is a preview identifier rather than a MongoDB ObjectId.',
          data: null,
        });
      }
      return apiRequest(API_ENDPOINTS.corridors.mapBundle(corridorId));
    },
    analyse: (corridorId) =>
      apiRequest(API_ENDPOINTS.corridors.analyse(corridorId), { method: 'POST', timeoutMs: 45000 }),
    create: (payload) =>
      apiRequest(API_ENDPOINTS.corridors.list, { method: 'POST', body: payload, timeoutMs: 45000 }),
    createCustom: (payload) =>
      apiRequest('/api/live/custom-corridor', { method: 'POST', body: payload, timeoutMs: 45000 }),
    toggleSyntheticDemo: (corridorId, enabled) =>
      apiRequest(`/api/corridors/${corridorId}/synthetic-demo`, {
        method: 'POST',
        body: { enabled: Boolean(enabled) },
      }),
    commandCentre: (corridorId) => apiRequest(API_ENDPOINTS.corridors.commandCentre(corridorId)),
    exportReport: (corridorId, format) =>
      apiRequest(API_ENDPOINTS.validation.exportCorridor(corridorId, format), { timeoutMs: 30000 }),
    roadAuditReport: (corridorId) =>
      apiRequest(API_ENDPOINTS.roadAudit.report(corridorId), { timeoutMs: 30000 }),
    signAuditExport: (corridorId, format = 'pdf') =>
      apiRequest(API_ENDPOINTS.signAudit.export(corridorId, format), { timeoutMs: 30000 }),
  },

  // 4. Speed Intelligence
  speed: {
    config: () => apiRequest(API_ENDPOINTS.speed.config),
    zones: (corridorId) => apiRequest(API_ENDPOINTS.speed.zones(corridorId)),
    transitions: (corridorId) => apiRequest(API_ENDPOINTS.speed.transitions(corridorId)),
    ruralCoverage: () => apiRequest(API_ENDPOINTS.speed.ruralTrafficCoverage),
    segmentGuidance: (segmentId) =>
      apiRequest(`${API_ENDPOINTS.speed.segmentGuidance(segmentId)}?logPrediction=false`),
  },

  // 5. RoadAudit
  roadAudit: {
    list: (corridorId) => apiRequest(API_ENDPOINTS.roadAudit.list(corridorId)),
    createForSegment: (segmentId, includeElevation = true) =>
      apiRequest(`${API_ENDPOINTS.roadAudit.createForSegment(segmentId)}?includeElevation=${includeElevation}`, {
        method: 'POST',
      }),
    review: (assessmentId, { status, decision, notes = '' }) =>
      apiRequest(API_ENDPOINTS.roadAudit.review(assessmentId), {
        method: 'POST',
        body: { status: status || decision || 'APPROVED', notes },
      }),
    uploadEvidence: (formData) =>
      apiRequest(API_ENDPOINTS.roadAudit.uploadSurvey, {
        method: 'POST',
        body: formData,
        isFormData: true,
      }),
    listSurveys: (corridorId) => apiRequest(API_ENDPOINTS.roadAudit.surveys(corridorId)),
    simulate: (payload) => apiRequest(API_ENDPOINTS.roadAudit.simulate, { method: 'POST', body: payload }),
  },

  // 6. SpeedGuard
  speedGuard: {
    analytics: (corridorId) => apiRequest(API_ENDPOINTS.speedGuard.analytics(corridorId)),
    checkpoints: (corridorId) => apiRequest(API_ENDPOINTS.speedGuard.checkpoints(corridorId)),
    createCheckpoint: (payload) =>
      apiRequest(API_ENDPOINTS.speedGuard.createCheckpoint, { method: 'POST', body: payload }),
    heatmap: (corridorId) => apiRequest(API_ENDPOINTS.speedGuard.heatmap(corridorId)),
    optimiseEnforcement: (payload) =>
      apiRequest(API_ENDPOINTS.speedGuard.enforcementOptimise, { method: 'POST', body: payload }),
  },

  // 7. SignAudit AI
  signAudit: {
    inventory: (corridorId) => apiRequest(API_ENDPOINTS.signAudit.inventory(corridorId)),
    gapAudit: (corridorId) => apiRequest(API_ENDPOINTS.signAudit.gapAudit(corridorId)),
    conflicts: (segmentId) => apiRequest(API_ENDPOINTS.signAudit.conflicts(segmentId)),
    validation: () => apiRequest(API_ENDPOINTS.signAudit.validation),
    inferImage: (formData) =>
      apiRequest(API_ENDPOINTS.signAudit.inferImage, {
        method: 'POST',
        body: formData,
        isFormData: true,
        timeoutMs: 45000,
      }),
    reviewSign: (signId, payload) =>
      apiRequest(API_ENDPOINTS.signAudit.reviewSign(signId), {
        method: 'POST',
        body: payload,
      }),
  },

  // 8. NightSight
  nightSight: {
    context: ({ lat, lng, lon, corridorId = null }) => {
      const q = new URLSearchParams({ lat: String(lat), lng: String(lng ?? lon) });
      if (corridorId && isValidMongoObjectId(corridorId)) q.set('corridorId', corridorId);
      return apiRequest(`${API_ENDPOINTS.nightSight.context}?${q.toString()}`);
    },
    dayNightCompare: (segmentId) => apiRequest(API_ENDPOINTS.nightSight.dayNightCompare(segmentId)),
    stoppingDistance: (payload) =>
      apiRequest(API_ENDPOINTS.nightSight.stoppingDistance, { method: 'POST', body: payload }),
    analyzeImage: (formData) =>
      apiRequest(API_ENDPOINTS.nightSight.analyzeImage, {
        method: 'POST',
        body: formData,
        isFormData: true,
      }),
  },

  // 9. Strategy & Implementation Tracker (Backed by Phase 8 Self-Learning InterventionTracker)
  strategy: {
    interventions: () => apiRequest(API_ENDPOINTS.strategy.interventions),
    scenarios: (corridorId = null) =>
      apiRequest(
        corridorId && isValidMongoObjectId(corridorId)
          ? `${API_ENDPOINTS.strategy.scenarios}?corridorId=${encodeURIComponent(corridorId)}`
          : API_ENDPOINTS.strategy.scenarios
      ),
    evaluateScenario: (payload) =>
      apiRequest(API_ENDPOINTS.strategy.evaluateScenario, { method: 'POST', body: payload }),
    budgetPlans: (corridorId) => apiRequest(API_ENDPOINTS.strategy.budget(corridorId)),
    optimiseBudget: (payload) =>
      apiRequest(API_ENDPOINTS.strategy.optimiseBudget, { method: 'POST', body: payload }),
    listImplementations: (corridorId) => apiRequest(API_ENDPOINTS.strategy.implementationTracker(corridorId)),
    createImplementation: (payload) =>
      apiRequest(API_ENDPOINTS.strategy.createImplementation, { method: 'POST', body: payload }),
    updateImplementation: (id, payload) =>
      apiRequest(API_ENDPOINTS.strategy.updateImplementation(id), { method: 'PATCH', body: payload }),
  },

  // 10. Self-Learning Digital Twin (Phase 8)
  digitalTwin: {
    interventions: (corridorId) => apiRequest(API_ENDPOINTS.digitalTwin.interventions(corridorId)),
    createTracker: (payload) =>
      apiRequest(API_ENDPOINTS.digitalTwin.createTracker, { method: 'POST', body: payload }),
    updateStatus: (trackerId, payload) =>
      apiRequest(API_ENDPOINTS.digitalTwin.updateTrackerStatus(trackerId), { method: 'PATCH', body: payload }),
    recordOutcome: (trackerId, payload) =>
      apiRequest(API_ENDPOINTS.digitalTwin.recordOutcome(trackerId), { method: 'POST', body: payload }),
    knowledgeBase: (includeSimulated = false) =>
      apiRequest(`${API_ENDPOINTS.digitalTwin.knowledgeBase}?includeSimulated=${includeSimulated}`),
    similarRoads: (segmentId, limit = 5) =>
      apiRequest(`${API_ENDPOINTS.digitalTwin.similarRoads(segmentId)}?limit=${limit}`),
    drift: () => apiRequest(API_ENDPOINTS.digitalTwin.drift),
    candidates: () => apiRequest(API_ENDPOINTS.digitalTwin.candidates),
    proposeCandidate: (payload = {}) =>
      apiRequest(API_ENDPOINTS.digitalTwin.proposeCandidate, { method: 'POST', body: payload }),
    reviewCandidate: (candidateId, payload) =>
      apiRequest(API_ENDPOINTS.digitalTwin.reviewCandidate(candidateId), { method: 'POST', body: payload }),
    rollbackVersion: (candidateId, payload) =>
      apiRequest(API_ENDPOINTS.digitalTwin.rollbackVersion(candidateId), { method: 'POST', body: payload }),
    auditHistory: () => apiRequest(API_ENDPOINTS.digitalTwin.auditHistory),
  },

  // 11. Validation, Crashes, Verification & Settings
  validation: {
    comprehensive: (corridorId = null) =>
      apiRequest(
        corridorId && isValidMongoObjectId(corridorId)
          ? `${API_ENDPOINTS.validation.comprehensive}?corridorId=${encodeURIComponent(corridorId)}`
          : API_ENDPOINTS.validation.comprehensive
      ),
    summary: () => apiRequest(API_ENDPOINTS.validation.summary),
    run: (corridorId = null) =>
      apiRequest('/api/validation/run', {
        method: 'POST',
        body: corridorId && isValidMongoObjectId(corridorId) ? { corridorId } : {},
        timeoutMs: 30000,
      }),
    chennaiSpeed: () => apiRequest(API_ENDPOINTS.validation.chennaiSpeed),
    speedV10: () => apiRequest('/api/v10/validation/speed'),
    downloadCsvTemplate: (domainKey) => apiRequest(API_ENDPOINTS.validation.csvTemplate(domainKey)),
  },

  crashes: {
    list: (corridorId = null) =>
      apiRequest(
        corridorId && isValidMongoObjectId(corridorId)
          ? `/api/v9/crashes?corridorId=${encodeURIComponent(corridorId)}`
          : '/api/v9/crashes'
      ),
    importRecords: (payload) =>
      apiRequest('/api/v9/crashes/import', { method: 'POST', body: payload }),
  },

  verification: {
    list: (corridorId = null) =>
      apiRequest(
        corridorId && isValidMongoObjectId(corridorId)
          ? `${API_ENDPOINTS.validation.verification}?corridorId=${encodeURIComponent(corridorId)}`
          : API_ENDPOINTS.validation.verification
      ),
    confirm: (taskId, payload) =>
      apiRequest(`/api/verification/${encodeURIComponent(taskId)}/confirm`, {
        method: 'POST',
        body: payload,
      }),
    dismiss: (taskId, payload = {}) =>
      apiRequest(`/api/verification/${encodeURIComponent(taskId)}/dismiss`, {
        method: 'POST',
        body: payload,
      }),
  },

  settings: {
    get: () => apiRequest('/api/settings'),
    update: (payload) => apiRequest('/api/settings', { method: 'PUT', body: payload }),
  },
};
