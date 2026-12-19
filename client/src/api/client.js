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

export const v9Api = {
  commandCentre: (params = {}) => api.get('/v9/command-centre', { params }).then((r) => r.data),
  ruralNetwork: () => api.get('/v9/rural-pilot/network').then((r) => r.data),
  unifiedSegment: (id, params = {}) =>
    api.get(`/v9/segments/${id}/unified`, { params }).then((r) => r.data),
  // Module 1: Speed Intelligence
  ruralTrafficCoverage: (params = {}) =>
    api.get('/v9/speed/rural-traffic-coverage', { params }).then((r) => r.data),
  speedZones: (corridorId) => api.get(`/v9/speed/zones/${corridorId}`).then((r) => r.data),
  // Module 2: RoadAudit
  listSurveys: (params = {}) => api.get('/v9/roadaudit/surveys', { params }).then((r) => r.data),
  submitSurvey: (formDataOrJson, isMultipart = false) =>
    api
      .post(
        '/v9/roadaudit/surveys',
        formDataOrJson,
        isMultipart ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined
      )
      .then((r) => r.data),
  simulateDesign: (payload) => api.post('/v9/roadaudit/simulate', payload).then((r) => r.data),
  roadAuditReport: (corridorId) =>
    api.get(`/v9/roadaudit/report/${corridorId}`).then((r) => r.data),
  roadAuditCsvUrl: (corridorId) => `${API_BASE}/v9/roadaudit/report/${corridorId}?format=csv`,
  // Module 3: SpeedGuard
  listCheckpoints: (params = {}) =>
    api.get('/v9/speedguard/checkpoints', { params }).then((r) => r.data),
  createCheckpoint: (payload) => api.post('/v9/speedguard/checkpoints', payload).then((r) => r.data),
  evaluateCheckpoint: (id, payload) =>
    api.post(`/v9/speedguard/checkpoints/${id}/evaluate`, payload).then((r) => r.data),
  checkAlert: (payload) => api.post('/v9/speedguard/alert-check', payload).then((r) => r.data),
  complianceAnalytics: (corridorId) =>
    api.get(`/v9/speedguard/analytics/${corridorId}`).then((r) => r.data),
  optimiseEnforcement: (payload) =>
    api.post('/v9/speedguard/enforcement-optimise', payload).then((r) => r.data),
  offlinePack: (corridorId) =>
    api.get(`/v9/speedguard/offline-pack/${corridorId}`).then((r) => r.data),
  // Module 4: SignAudit AI
  signInventory: (params = {}) => api.get('/v9/signaudit/inventory', { params }).then((r) => r.data),
  inspectSign: (formDataOrJson, isMultipart = false) =>
    api
      .post(
        '/v9/signaudit/inspect',
        formDataOrJson,
        isMultipart ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined
      )
      .then((r) => r.data),
  verifySign: (id, payload) => api.post(`/v9/signaudit/${id}/verify`, payload).then((r) => r.data),
  signGapAudit: (corridorId) => api.get(`/v9/signaudit/gap-audit/${corridorId}`).then((r) => r.data),
  resolveSignTask: (id, payload) =>
    api.post(`/v9/signaudit/tasks/${id}/resolve`, payload).then((r) => r.data),
  signExportUrl: (corridorId, format = 'pdf') =>
    `${API_BASE}/v9/signaudit/export/${corridorId}/${format}`,
  // Module 5: NightSight & Crashes
  nightSightContext: (params = {}) =>
    api.get('/v9/nightsight/context', { params }).then((r) => r.data),
  stoppingDistance: (payload) =>
    api.post('/v9/nightsight/stopping-distance', payload).then((r) => r.data),
  submitMarkings: (formDataOrJson, isMultipart = false) =>
    api
      .post(
        '/v9/nightsight/markings',
        formDataOrJson,
        isMultipart ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined
      )
      .then((r) => r.data),
  listCrashes: (params = {}) => api.get('/v9/crashes', { params }).then((r) => r.data),
  importCrashes: (payload) => api.post('/v9/crashes/import', payload).then((r) => r.data)
};

export const v10Api = {
  speedConfig: () => api.get('/v10/speed/config').then((r) => r.data),
  explainSegmentSpeed: (id, params = {}) =>
    api.get(`/v10/speed/explain/${id}`, { params }).then((r) => r.data),
  transitions: (corridorId) => api.get(`/v10/speed/transitions/${corridorId}`).then((r) => r.data),
  speedValidation: (params = {}) => api.get('/v10/validation/speed', { params }).then((r) => r.data),
  ruralPilotExamples: () => api.get('/v10/pilot/examples').then((r) => r.data),
  fieldSessions: () =>
    api.get('/v10/field/sessions', { params: { sessionId: getAnonymousSessionId() } }).then((r) => r.data),
  startFieldSession: (payload) => api.post('/v10/field/sessions/start', payload).then((r) => r.data),
  stopFieldSession: (id) => api.post(`/v10/field/sessions/${id}/stop`).then((r) => r.data),
  recordFieldObservation: (payload) => api.post('/v10/field/observations', payload).then((r) => r.data),
  importFieldCsv: (payload) => api.post('/v10/field/observations/import-csv', payload).then((r) => r.data),
  fieldTemplateUrl: () => `${API_BASE}/v10/field/template.csv`,
  fieldExportCsvUrl: () =>
    `${API_BASE}/v10/field/observations/export.csv?sessionId=${encodeURIComponent(getAnonymousSessionId())}`,
  deleteFieldJourney: (journeyId) =>
    api.delete(`/v10/field/journeys/${encodeURIComponent(journeyId)}`).then((r) => r.data),
  predictionLogs: (params = {}) => api.get('/v10/predictions', { params }).then((r) => r.data),
  linkPredictionObs: (predictionId, payload) =>
    api.post(`/v10/predictions/${encodeURIComponent(predictionId)}/link-observation`, payload).then((r) => r.data)
};
