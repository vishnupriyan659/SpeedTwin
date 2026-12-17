import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function getAnonymousSessionId() {
  if (typeof window === 'undefined') return 'server-test-session';
  let id = window.localStorage.getItem('speedtwin_anon_session');
  if (!id) {
    id = `anon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem('speedtwin_anon_session', id);
  }
  return id;
}

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 45000
});

api.defaults.headers.common['x-speedtwin-session'] = getAnonymousSessionId();

export function setReviewerHeaders({ role = 'engineer', actor = 'Highway Safety Engineer' } = {}) {
  api.defaults.headers.common['x-speedtwin-role'] = role;
  api.defaults.headers.common['x-speedtwin-actor'] = actor;
}

setReviewerHeaders();

export const corridorApi = {
  health: () => api.get('/health').then((r) => r.data),
  list: () => api.get('/corridors').then((r) => r.data),
  getById: (id) => api.get(`/corridors/${id}`).then((r) => r.data),
  getMapBundle: (id) => api.get(`/corridors/${id}/map-bundle`).then((r) => r.data),
  create: (payload) => api.post('/corridors', payload).then((r) => r.data),
  analyse: (id, payload = {}) => api.post(`/corridors/${id}/analyse`, payload).then((r) => r.data),
  toggleSyntheticDemo: (id, action = 'enable') =>
    api.post(`/corridors/${id}/synthetic-demo`, { action }).then((r) => r.data),
  segments: (id, params = {}) => api.get(`/corridors/${id}/segments`, { params }).then((r) => r.data),
  zones: (id) => api.get(`/corridors/${id}/zones`).then((r) => r.data),
  exportUrl: (id, format) => `${API_BASE}/corridors/${id}/export/${format}`
};

export const liveApi = {
  nearbyRoads: (lat, lng, radius = 900, refresh = false) =>
    api
      .get('/live/nearby-roads', { params: { lat, lng, radius, refresh } })
      .then((r) => r.data),
  assessRoad: (payload) => api.post('/live/assess-road', payload).then((r) => r.data),
  matchAndAssess: (payload) => api.post('/live/match-and-assess', payload).then((r) => r.data),
  createCustomCorridor: (payload) => api.post('/live/custom-corridor', payload).then((r) => r.data),
  getSpeedLimit: (roadKey, roadClass = 'primary') =>
    api
      .get(`/live/speed-limits/${encodeURIComponent(roadKey)}`, { params: { roadClass } })
      .then((r) => r.data),
  upsertSpeedLimit: (payload) => api.post('/live/speed-limits', payload).then((r) => r.data),
  operatingStats: (roadKey = null) =>
    api.get('/live/operating-stats', { params: roadKey ? { roadKey } : {} }).then((r) => r.data),
  startJourney: (payload) => api.post('/live/journeys/start', payload).then((r) => r.data),
  observeJourney: (id, payload) =>
    api.post(`/live/journeys/${id}/observe`, payload).then((r) => r.data),
  stopJourney: (id, payload = {}) =>
    api.post(`/live/journeys/${id}/stop`, payload).then((r) => r.data),
  listJourneys: () =>
    api
      .get('/live/journeys', { params: { sessionId: getAnonymousSessionId() } })
      .then((r) => r.data),
  getJourney: (id) =>
    api
      .get(`/live/journeys/${id}`, { params: { sessionId: getAnonymousSessionId() } })
      .then((r) => r.data),
  deleteJourney: (id) => api.delete(`/live/journeys/${id}`).then((r) => r.data),
  exportJourneyCsvUrl: (id) =>
    `${API_BASE}/live/journeys/${id}/export/csv?sessionId=${encodeURIComponent(
      getAnonymousSessionId()
    )}`
};

export const segmentApi = {
  getDetails: (id) => api.get(`/segments/${id}`).then((r) => r.data)
};

export const verificationApi = {
  list: (params = {}) => api.get('/verification', { params }).then((r) => r.data),
  confirm: (taskId, payload) =>
    api.post(`/verification/${taskId}/confirm`, payload).then((r) => r.data),
  dismiss: (taskId, reason) =>
    api.post(`/verification/${taskId}/dismiss`, { reason }).then((r) => r.data)
};

export const scenarioApi = {
  listInterventions: () => api.get('/interventions').then((r) => r.data),
  evaluate: (payload) => api.post('/scenarios/evaluate', payload).then((r) => r.data),
  list: (params = {}) => api.get('/scenarios', { params }).then((r) => r.data)
};

export const budgetApi = {
  optimise: (payload) => api.post('/budget/optimise', payload).then((r) => r.data),
  list: (params = {}) => api.get('/budget', { params }).then((r) => r.data)
};

export const datasetApi = {
  list: (params = {}) => api.get('/datasets', { params }).then((r) => r.data),
  importSpeeds: (formDataOrPayload, isMultipart = false) =>
    api
      .post(
        '/datasets/import-speeds',
        formDataOrPayload,
        isMultipart ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined
      )
      .then((r) => r.data),
  importBuildings: (formDataOrPayload, isMultipart = false) =>
    api
      .post(
        '/datasets/import-buildings',
        formDataOrPayload,
        isMultipart ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined
      )
      .then((r) => r.data),
  importTrafficAnchors: (payload) =>
    api.post('/datasets/import-traffic-anchors', payload).then((r) => r.data),
  importBlackspots: (payload) => api.post('/datasets/import-blackspots', payload).then((r) => r.data)
};

export const validationApi = {
  list: () => api.get('/validation').then((r) => r.data),
  run: (corridorId = null) => api.post('/validation/run', { corridorId }).then((r) => r.data)
};

export const settingsApi = {
  get: () => api.get('/settings').then((r) => r.data),
  update: (payload) => api.put('/settings', payload).then((r) => r.data)
};

export const auditApi = {
  list: (params = {}) => api.get('/audit', { params }).then((r) => r.data)
};

export const chennaiApi = {
  providerStatus: () => api.get('/chennai/provider-status').then((r) => r.data),
  viewport: (params = {}) => api.get('/chennai/viewport', { params }).then((r) => r.data),
  inspectSignal: (payload) => api.post('/chennai/inspect-signal', payload).then((r) => r.data),
  inspectRoad: (payload) => api.post('/chennai/inspect-road', payload).then((r) => r.data),
  incidents: (params = {}) => api.get('/chennai/incidents', { params }).then((r) => r.data),
  submitIncident: (payload) => api.post('/chennai/incidents', payload).then((r) => r.data),
  verifyIncident: (id, action = 'verify') =>
    api.post(`/chennai/incidents/${id}/verify`, { action }).then((r) => r.data),
  speedValidation: () => api.get('/chennai/speed-validation').then((r) => r.data)
};
