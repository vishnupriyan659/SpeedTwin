import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 45000
});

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
