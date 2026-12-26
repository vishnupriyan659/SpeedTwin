/**
 * SpeedTwin V10 Frontend API Contracts & Shared Domain Types
 *
 * Central typed contract layer prepared for the completed V10 MERN backend.
 * NOTE: FRONTEND_API_CONTRACTS.md was not present in the uploaded frontend archive.
 * All existing verified V9 routes are preserved verbatim and V10 endpoints are
 * explicitly catalogued below and in INTEGRATION_CONTRACTS.md for Antigravity
 * local MERN wiring.
 */

export type DataProvenance =
  | 'CONNECTED_BACKEND'
  | 'CACHED_REAL'
  | 'UI_PREVIEW_DEMO'
  | 'SIMULATED_JOURNEY'
  | 'DATA_UNAVAILABLE';

export const PROVENANCE_META: Record<
  DataProvenance,
  {
    id: DataProvenance;
    label: string;
    shortLabel: string;
    description: string;
    tone: 'emerald' | 'sky' | 'amber' | 'violet' | 'slate';
  }
> = {
  CONNECTED_BACKEND: {
    id: 'CONNECTED_BACKEND',
    label: 'Connected backend data',
    shortLabel: 'Live Backend',
    description: 'Retrieved directly from the configured SpeedTwin MERN API.',
    tone: 'emerald',
  },
  CACHED_REAL: {
    id: 'CACHED_REAL',
    label: 'Cached real data',
    shortLabel: 'Cached Real',
    description: 'Previously retrieved from the live SpeedTwin backend and cached for this session.',
    tone: 'sky',
  },
  UI_PREVIEW_DEMO: {
    id: 'UI_PREVIEW_DEMO',
    label: 'UI preview demonstration',
    shortLabel: 'UI Preview',
    description: 'Static preview structure for frontend inspection before backend connection.',
    tone: 'amber',
  },
  SIMULATED_JOURNEY: {
    id: 'SIMULATED_JOURNEY',
    label: 'Simulated journey',
    shortLabel: 'Simulated',
    description: 'Illustrative client-side simulation — never counted as real GPS or empirical evidence.',
    tone: 'violet',
  },
  DATA_UNAVAILABLE: {
    id: 'DATA_UNAVAILABLE',
    label: 'Data unavailable',
    shortLabel: 'Unavailable',
    description: 'Backend endpoint not configured, unreachable, or empirical field data has not yet been collected.',
    tone: 'slate',
  },
};

export type UserRole = 'viewer' | 'engineer' | 'police' | 'reviewer' | 'authority_reviewer' | 'researcher';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organisation?: string;
}

export type VehicleCategory =
  | 'two_wheeler'
  | 'passenger_car'
  | 'light_commercial'
  | 'heavy_truck'
  | 'bus';

export interface VehicleCategoryOption {
  id: VehicleCategory;
  label: string;
  shortLabel: string;
  maxDesignAdvisoryCapKmh: number;
}

export const VEHICLE_CATEGORIES: VehicleCategoryOption[] = [
  { id: 'two_wheeler', label: 'Two-Wheeler / Motorcycle', shortLabel: 'Two-Wheeler', maxDesignAdvisoryCapKmh: 60 },
  { id: 'passenger_car', label: 'Passenger Car / SUV', shortLabel: 'Car', maxDesignAdvisoryCapKmh: 80 },
  { id: 'light_commercial', label: 'Light Commercial Vehicle', shortLabel: 'LCV', maxDesignAdvisoryCapKmh: 65 },
  { id: 'heavy_truck', label: 'Heavy Truck / Multi-Axle', shortLabel: 'Heavy Truck', maxDesignAdvisoryCapKmh: 55 },
  { id: 'bus', label: 'Bus / Public Transit', shortLabel: 'Bus', maxDesignAdvisoryCapKmh: 60 },
];

export interface DriverGuidance {
  mode: 'VERIFIED_POSTED_LIMIT' | 'CONTEXTUAL_ADVISORY' | 'SUPPRESSED_CAUTION_ONLY';
  numericalGuidanceSuppressed: boolean;
  suppressionReason: string | null;
  verifiedPostedLimitKmh: number | null;
  osmRecordedSpeedKmh: number | null;
  experimentalBenchmarkKmh: number | null;
  advisorySpeedKmh: number | null;
  cautionMessage: string;
  confidence: 'high' | 'medium' | 'low' | 'insufficient';
  evidenceSource: string;
  updatedAt: string | null;
}

export interface NavigationPlace {
  id: string;
  name: string;
  subtitle: string;
  district: string;
  coord: [number, number]; // [lon, lat]
  source: 'backend' | 'nominatim' | 'tn_directory';
}

export interface RoadAuditAssessment {
  id: string;
  corridorId: string;
  corridorCode: string;
  segmentNumber: number | null;
  title: string;
  status: 'DRAFT' | 'PENDING_INSPECTION' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  createdBy: string;
  curvatureDegPer100m: number | null;
  alignmentSummary: string;
  junctionCount: number;
  narrowingEvidence: string;
  estimatedTerrainGradientPct: number | null; // Strictly terrain proxy
  widthShoulderEvidence: string;
  evidenceGaps: string[];
  recommendedImprovements: string[];
  provenance: DataProvenance;
}

export interface SpeedGuardCheckpoint {
  id: string;
  corridorId: string;
  name: string;
  startKm: number;
  endKm: number;
  sectionLengthKm: number;
  verifiedPostedLimitKmh: number | null;
  validCrossingsCount: number;
  rejectedCrossingsCount: number;
  minSampleRequired: number;
  avgSectionSpeedKmh: number | null;
  compliancePct: number | null;
  status: 'ACTIVE' | 'INSUFFICIENT_SAMPLE' | 'DRAFT_PREVIEW';
  provenance: DataProvenance;
}

export type ManualSignCondition = 'GOOD' | 'FADED' | 'DAMAGED' | 'OBSTRUCTED' | 'MISSING' | 'UNINSPECTED';

export interface SignAuditRecord {
  id: string;
  corridorId: string;
  segmentNumber: number;
  coord: [number, number];
  expectedSignType: string;
  observedSignType: string | null;
  ocrExtractedDigits: string | null;
  aiConfidence: number | null;
  manualCondition: ManualSignCondition;
  conflictAlert: string | null;
  reviewStatus: 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'MAINTENANCE_REQUESTED';
  boundingBox?: { x: number; y: number; width: number; height: number } | null;
  provenance: DataProvenance;
}

export interface DigitalTwinLifecycleStage {
  stepNumber: number;
  id: string;
  label: string;
  shortLabel: string;
  status: 'COMPLETED' | 'ACTIVE' | 'PENDING' | 'BLOCKED_NO_EMPIRICAL_DATA';
  summary: string;
}

export interface ScientificValidationDomain {
  id: string;
  domainName: string;
  status: 'NOT_EVALUATED' | 'PARTIAL' | 'EVALUATED';
  independentSamples: number;
  dataSources: string[];
  modelVersion: string;
  missingEvidence: string;
  requiredFieldData: string;
  csvTemplateKey: string;
  csvTemplateFilename: string;
  csvHeaders: string[];
}

/**
 * Documented V9 (existing verified) + V10 Backend API Endpoint Registry.
 * Antigravity local MERN wiring can align or override any V10 route path in one place.
 */
export const API_ENDPOINTS = {
  // Health & Authentication
  health: '/api/health',
  auth: {
    login: '/api/auth/login',
    register: '/api/auth/register',
    me: '/api/auth/me',
    logout: '/api/auth/logout',
  },
  // Destination-Based Navigation, Dynamic Route Safety & Live Drive Sessions (Phases 1-3)
  navigation: {
    geocode: '/api/nav/geocode',
    autocomplete: '/api/nav/autocomplete',
    reverse: '/api/nav/reverse',
    route: '/api/nav/routes',
    routeById: (routeId: string) => `/api/nav/routes/${encodeURIComponent(routeId)}`,
    analyseRoute: (routeId: string) => `/api/nav/routes/${encodeURIComponent(routeId)}/analyse`,
    safetyProfile: (routeId: string) => `/api/nav/routes/${encodeURIComponent(routeId)}/safety-profile`,
    upcomingHazards: (routeId: string) => `/api/nav/routes/${encodeURIComponent(routeId)}/upcoming-hazards`,
    offlinePack: (routeId: string) => `/api/nav/routes/${encodeURIComponent(routeId)}/offline-pack`,
    startSession: '/api/nav/sessions',
    getSession: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}`,
    updateSession: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}/location`,
    pauseSession: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}/pause`,
    resumeSession: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}/resume`,
    rerouteSession: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}/reroute`,
    replayStep: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}/replay-step`,
    completeSession: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}/complete`,
    stopSession: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}/stop`,
    endSession: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}/end`,
    deleteSession: (sessionCode: string) => `/api/nav/sessions/${encodeURIComponent(sessionCode)}`,
    driverGuidance: '/api/live/match-and-assess',
    demoScenarios: '/api/v11/navigation/demo-scenarios',
    replayDemoScenario: '/api/v11/navigation/demo-scenarios/replay',
    benchmark: '/api/v11/navigation/benchmark',
  },
  // Corridors & Overview/Explore (Existing V9 verified)
  corridors: {
    list: '/api/corridors',
    mapBundle: (id: string) => `/api/corridors/${id}/map-bundle`,
    analyse: (id: string) => `/api/corridors/${id}/analyse`,
    segments: (id: string) => `/api/corridors/${id}/segments`,
    zones: (id: string) => `/api/corridors/${id}/zones`,
    segmentDetail: (id: string) => `/api/segments/${id}`,
    commandCentre: (corridorId: string) => `/api/v9/command-centre?corridorId=${encodeURIComponent(corridorId)}`,
  },
  // Speed Intelligence (V9 + V10)
  speed: {
    config: '/api/v10/speed/config',
    zones: (corridorId: string) => `/api/v9/speed/zones/${corridorId}`,
    transitions: (corridorId: string) => `/api/v10/speed/transitions/${corridorId}`,
    ruralTrafficCoverage: '/api/v9/speed/rural-traffic-coverage',
    segmentGuidance: (segmentId: string) => `/api/v10/speed/explain/${segmentId}`,
  },
  // RoadAudit (V9 + Phase 4)
  roadAudit: {
    list: (corridorId: string) => `/api/v9/roadaudit/assessments?corridorId=${encodeURIComponent(corridorId)}`,
    createForSegment: (segmentId: string) => `/api/v9/roadaudit/assessments/${segmentId}`,
    review: (assessmentId: string) => `/api/v9/roadaudit/assessments/${assessmentId}/review`,
    uploadSurvey: '/api/v9/roadaudit/surveys',
    surveys: (corridorId: string) => `/api/v9/roadaudit/surveys?corridorId=${encodeURIComponent(corridorId)}`,
    simulate: '/api/v9/roadaudit/simulate',
    report: (corridorId: string) => `/api/v9/roadaudit/report/${corridorId}`,
  },
  // SpeedGuard (V9 + Phase 5)
  speedGuard: {
    analytics: (corridorId: string) => `/api/v9/speedguard/analytics/${corridorId}`,
    checkpoints: (corridorId: string) => `/api/v9/speedguard/checkpoints?corridorId=${encodeURIComponent(corridorId)}`,
    createCheckpoint: '/api/v9/speedguard/checkpoints',
    heatmap: (corridorId: string) => `/api/v9/speedguard/heatmap/${corridorId}`,
    enforcementOptimise: '/api/v9/speedguard/enforcement-optimise',
  },
  // SignAudit AI (V9 + Phase 6)
  signAudit: {
    inventory: (corridorId: string) => `/api/v9/signaudit/inventory?corridorId=${encodeURIComponent(corridorId)}`,
    gapAudit: (corridorId: string) => `/api/v9/signaudit/gap-audit/${corridorId}`,
    conflicts: (segmentId: string) => `/api/v9/signaudit/conflicts/${segmentId}`,
    validation: '/api/v9/signaudit/validation',
    inferImage: '/api/v9/signaudit/inspect',
    reviewSign: (signId: string) => `/api/v9/signaudit/${signId}/verify`,
    export: (corridorId: string, format: string) => `/api/v9/signaudit/export/${corridorId}/${format}`,
  },
  // NightSight (V9 + Phase 7)
  nightSight: {
    context: '/api/v9/nightsight/context',
    stoppingDistance: '/api/v9/nightsight/stopping-distance',
    dayNightCompare: (segmentId: string) => `/api/v9/nightsight/day-night-compare/${segmentId}`,
    analyzeImage: '/api/v9/nightsight/markings',
  },
  // Strategy, Budget & Implementation Tracker (V9 + Phase 8)
  strategy: {
    interventions: '/api/interventions',
    scenarios: '/api/scenarios',
    evaluateScenario: '/api/scenarios/evaluate',
    budget: (corridorId: string) => `/api/budget?corridorId=${encodeURIComponent(corridorId)}`,
    optimiseBudget: '/api/budget/optimise',
    implementationTracker: (corridorId: string) =>
      `/api/v10/self-learning/interventions?corridorId=${encodeURIComponent(corridorId)}`,
    createImplementation: '/api/v10/self-learning/interventions',
    updateImplementation: (id: string) => `/api/v10/self-learning/interventions/${id}/status`,
  },
  // Self-Learning Rural Safety Digital Twin (Phase 8)
  digitalTwin: {
    interventions: (corridorId: string) =>
      `/api/v10/self-learning/interventions?corridorId=${encodeURIComponent(corridorId)}`,
    createTracker: '/api/v10/self-learning/interventions',
    updateTrackerStatus: (id: string) => `/api/v10/self-learning/interventions/${id}/status`,
    recordOutcome: (id: string) => `/api/v10/self-learning/interventions/${id}/outcomes`,
    knowledgeBase: '/api/v10/self-learning/knowledge-base',
    similarRoads: (segmentId: string) => `/api/v10/self-learning/similar-roads/${segmentId}`,
    drift: '/api/v10/self-learning/drift',
    candidates: '/api/v10/self-learning/adaptive-candidates',
    proposeCandidate: '/api/v10/self-learning/adaptive-candidates/propose',
    reviewCandidate: (candidateId: string) => `/api/v10/self-learning/adaptive-candidates/${candidateId}/review`,
    rollbackVersion: (candidateId: string) => `/api/v10/self-learning/adaptive-candidates/${candidateId}/rollback`,
    auditHistory: '/api/audit',
  },
  // Reports & Comprehensive 7-Domain Scientific Validation (Phase 9)
  validation: {
    comprehensive: '/api/v10/validation/comprehensive',
    summary: '/api/validation',
    chennaiSpeed: '/api/chennai/speed-validation',
    verification: '/api/verification',
    audit: '/api/audit',
    csvTemplate: (domainKey: string) => `/api/v10/field/templates/${encodeURIComponent(domainKey)}.csv`,
    exportCorridor: (corridorId: string, format: string) => `/api/corridors/${corridorId}/export/${format}`,
  },
  // SpeedTwin V11 Phase 1 — Scientific Validation, Statistical Evaluation, Baselines & Reproducibility
  v11Validation: {
    overview: '/api/v11/validation/overview',
    domains: '/api/v11/validation/domains',
    baselines: '/api/v11/validation/baselines',
    uncertainty: '/api/v11/validation/uncertainty',
    evidenceQuality: '/api/v11/validation/evidence-quality',
    reproducibility: '/api/v11/validation/reproducibility',
    observations: '/api/v11/validation/observations',
    reviewObservation: (id: string) => `/api/v11/validation/observations/${encodeURIComponent(id)}/review`,
    evaluate: '/api/v11/validation/evaluate',
    exportReport: (format: 'json' | 'csv' = 'json') => `/api/v11/validation/export?format=${format}`,
  },
  // SpeedTwin V11 Phase 2 — Real-World Dataset Registry, Enrichment, Crash Intelligence, Historical Weather & Field Planner
  v11Phase2: {
    datasets: '/api/v11/phase2/datasets',
    importDataset: '/api/v11/phase2/datasets/import',
    rollbackImport: (token: string) => `/api/v11/phase2/datasets/rollback/${encodeURIComponent(token)}`,
    enrichmentCoverage: '/api/v11/phase2/enrichment/coverage',
    crashIntelligence: '/api/v11/phase2/crashes/intelligence',
    historicalWeather: '/api/v11/phase2/weather/historical',
    inspectionPlanner: '/api/v11/phase2/inspection-planner',
    citTemplateCsv: '/api/v11/phase2/field/cit-template.csv',
    offlineSync: '/api/v11/phase2/field/offline-sync',
    experiments: '/api/v11/phase2/experiments',
    academicDemo: '/api/v11/phase2/academic-demo',
  },
  // SpeedTwin V11 Phase 4 — Offline Rural Navigation, Package Verification, Licensing & Secure Sync
  offline: {
    corridorPackage: (corridorIdOrSlug: string) =>
      `/api/v11/offline/packages/corridor/${encodeURIComponent(corridorIdOrSlug)}`,
    routeEstimate: (routeId: string) => `/api/v11/offline/packages/route/${encodeURIComponent(routeId)}/estimate`,
    verifyPackage: '/api/v11/offline/packages/verify',
    licensingMatrix: '/api/v11/offline/licensing-matrix',
    syncObservations: '/api/v11/offline/sync/observations',
    benchmark: '/api/v11/offline/benchmark',
  },
  // SpeedTwin V11 Phase 5 — Real-World Field Validation, Experiments, Ablation, Impact & Anonymised Export
  fieldValidation: {
    experiments: '/api/v11/field-validation/experiments',
    transitionExperiment: (experimentId: string, action: 'start' | 'pause' | 'resume' | 'stop') =>
      `/api/v11/field-validation/experiments/${encodeURIComponent(experimentId)}/${action}`,
    uploadGpsBatch: (experimentId: string) =>
      `/api/v11/field-validation/experiments/${encodeURIComponent(experimentId)}/gps-batch`,
    recordHazard: (experimentId: string) =>
      `/api/v11/field-validation/experiments/${encodeURIComponent(experimentId)}/hazards`,
    deleteObservation: (id: string) => `/api/v11/field-validation/observations/${encodeURIComponent(id)}`,
    dashboard: '/api/v11/field-validation/dashboard',
    speed: '/api/v11/field-validation/speed',
    ablation: '/api/v11/field-validation/ablation',
    impact: '/api/v11/field-validation/impact',
    evaluateHazards: '/api/v11/field-validation/hazards/evaluate',
    interReviewerAgreement: '/api/v11/field-validation/inter-reviewer-agreement',
    exportReport: (format: 'json' | 'csv' = 'json') => `/api/v11/field-validation/export?format=${format}`,
  },
  // SpeedTwin V11 Phase 6 — Self-Learning Digital Twin, Counterfactual Evaluation & Human-Supervised Governance
  digitalTwinPhase6: {
    library: '/api/v11/digital-twin/library',
    interventions: '/api/v11/digital-twin/interventions',
    freezeBaseline: (interventionId: string) =>
      `/api/v11/digital-twin/interventions/${encodeURIComponent(interventionId)}/freeze-baseline`,
    monitoring: (interventionId: string) =>
      `/api/v11/digital-twin/interventions/${encodeURIComponent(interventionId)}/monitoring`,
    controlMatch: (interventionId: string) =>
      `/api/v11/digital-twin/interventions/${encodeURIComponent(interventionId)}/control-match`,
    evaluate: (interventionId: string) =>
      `/api/v11/digital-twin/interventions/${encodeURIComponent(interventionId)}/evaluate`,
    transition: (interventionId: string) =>
      `/api/v11/digital-twin/interventions/${encodeURIComponent(interventionId)}/transition`,
    recommendations: (segmentCode: string) =>
      `/api/v11/digital-twin/recommendations/${encodeURIComponent(segmentCode)}`,
    budgetCompare: '/api/v11/digital-twin/budget/compare',
    simulateScenario: '/api/v11/digital-twin/scenarios/simulate',
    models: '/api/v11/digital-twin/models',
    createCandidate: '/api/v11/digital-twin/models/candidates',
    shadowEvaluate: (modelId: string) =>
      `/api/v11/digital-twin/models/${encodeURIComponent(modelId)}/shadow-evaluate`,
    promoteModel: (modelId: string) =>
      `/api/v11/digital-twin/models/${encodeURIComponent(modelId)}/promote`,
    rollbackModel: (modelId: string) =>
      `/api/v11/digital-twin/models/${encodeURIComponent(modelId)}/rollback`,
    drift: '/api/v11/digital-twin/drift',
    inspectionPriorities: '/api/v11/digital-twin/inspection-priorities',
    demo: '/api/v11/digital-twin/demo',
    experiments: '/api/v11/digital-twin/experiments',
    exportReport: (format: 'json' | 'csv' = 'json') => `/api/v11/digital-twin/export?format=${format}`,
  },
};
