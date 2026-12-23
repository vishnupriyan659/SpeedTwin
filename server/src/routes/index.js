import { Router } from 'express';
import { getPublicDatabaseStatus } from '../config/database.js';
import { env } from '../config/env.js';
import { requireReviewerRole, uploadMiddleware, imageUploadMiddleware } from '../middleware/security.js';
import {
  validateBody,
  validateObjectIdParam,
  createCorridorSchema,
  confirmVerificationSchema,
  evaluateScenarioSchema,
  optimiseBudgetSchema,
  updateSettingsSchema,
  liveMatchAssessSchema,
  customCorridorSchema,
  verifiedSpeedLimitSchema,
  startJourneySchema,
  chennaiIncidentSchema
} from '../middleware/validate.js';
import {
  getChennaiPilotViewport,
  inspectChennaiSignalController,
  inspectChennaiRoadController,
  listChennaiIncidentsController,
  submitChennaiIncidentController,
  verifyChennaiIncidentController,
  getChennaiProviderStatusController,
  getChennaiSpeedValidationController,
  getChennaiTrafficTileController
} from '../controllers/chennaiController.js';
import {
  getCommandCentreController,
  getVillupuramRuralNetworkController,
  getUnifiedSegmentController,
  getRuralTrafficCoverageController,
  getSpeedZonesAndTransitionsController,
  listRoadSurveysController,
  submitRoadSurveyController,
  simulateDesignScenarioController,
  getRoadDesignAuditReportController,
  listVirtualCheckpointsController,
  createVirtualCheckpointController,
  evaluateVirtualCheckpointController,
  checkComplianceAlertController,
  getComplianceAnalyticsController,
  optimiseEnforcementController,
  getOfflineCorridorPackController,
  listSignInventoryController,
  inspectSignImageController,
  verifySignController,
  getSignageGapAuditController,
  resolveSignMaintenanceTaskController,
  exportSignageAuditReportController,
  getNightSightContextController,
  calculateStoppingDistanceController,
  submitRoadMarkingInspectionController,
  listHistoricalCrashesController,
  importHistoricalCrashesController
} from '../controllers/v9Controller.js';
import {
  getContextualSpeedConfigController,
  getSegmentExplainableSpeedController,
  getV10TransitionsController,
  getV10SpeedValidationController,
  listFieldSessionsController,
  startFieldSessionController,
  stopFieldSessionController,
  recordFieldObservationController,
  importFieldObservationsCsvController,
  downloadFieldCsvTemplateController,
  exportFieldObservationsCsvController,
  deleteFieldJourneyController,
  getRuralPilotExamplesController,
  listPredictionLogsController,
  linkPredictionObservationController
} from '../controllers/v10Controller.js';
import {
  getNearbyRoads,
  assessSelectedRoad,
  matchAndAssessLivePosition,
  createConnectedCustomCorridor,
  getPostedSpeedLimit,
  upsertVerifiedSpeedLimit,
  getOperatingSpeedStats
} from '../controllers/liveController.js';
import {
  startJourney,
  observeJourneyPoint,
  stopJourney,
  listJourneys,
  getJourneyDetails,
  exportJourneyCsv,
  deleteJourney,
  cleanupExpiredJourneys
} from '../controllers/journeyController.js';
import {
  listCorridors,
  getCorridorById,
  getCorridorMapBundle,
  createCorridor,
  analyseCorridor,
  toggleSyntheticDemo,
  listCorridorSegments,
  listCorridorZones,
  exportCorridorReport
} from '../controllers/corridorController.js';
import { getSegmentDetails } from '../controllers/segmentController.js';
import {
  listVerificationTasks,
  confirmVerificationTask,
  dismissVerificationTask
} from '../controllers/verificationController.js';
import {
  listInterventions,
  evaluateScenario,
  listScenarios
} from '../controllers/scenarioController.js';
import {
  runBudgetOptimisation,
  listBudgetPlans
} from '../controllers/budgetController.js';
import {
  listDatasets,
  importSpeedObservations,
  importBuildings,
  importTrafficAnchors,
  importBlackspots
} from '../controllers/datasetController.js';
import {
  listValidationRuns,
  runScientificValidation
} from '../controllers/validationController.js';
import { getSettings, updateSettings } from '../controllers/settingsController.js';
import { listAuditLogs } from '../controllers/auditController.js';
import {
  registerUserController,
  loginUserController,
  getCurrentUserController,
  logoutUserController
} from '../controllers/authController.js';
import {
  geocodeController,
  autocompleteController,
  reverseGeocodeController,
  calculateRouteController,
  getNavigationRouteController,
  analyseRouteSafetyController,
  getRouteSafetyProfileController,
  getRouteUpcomingHazardsController,
  getOfflineRoutePackController,
  startNavigationSessionController,
  getNavigationSessionController,
  pauseNavigationSessionController,
  resumeNavigationSessionController,
  completeNavigationSessionController,
  stopNavigationSessionController,
  deleteNavigationSessionController,
  updateNavigationPositionController,
  rerouteNavigationSessionController,
  replayNavigationStepController,
  endNavigationSessionController,
  listNavigationDemoScenariosController,
  controlNavigationDemoReplayController,
  getNavigationBenchmarkController
} from '../controllers/navigationController.js';
import {
  listRoadDesignAssessmentsController,
  generateRoadDesignAssessmentController,
  reviewRoadDesignAssessmentController,
  getCorridorComplianceHeatmapController,
  getSignageConflictsController,
  getSignAuditValidationController,
  compareDayTwilightNightController,
  listInterventionTrackersController,
  createInterventionTrackerController,
  getInterventionTrackerController,
  updateInterventionStatusController,
  recordInterventionOutcomeController,
  getKnowledgeBaseController,
  getSimilarRoadsController,
  getModelDriftController,
  listAdaptiveCandidatesController,
  proposeAdaptiveCandidateController,
  reviewAdaptiveCandidateController,
  rollbackAdaptiveCandidateController,
  getComprehensiveValidationController,
  downloadFieldTemplateByTypeController
} from '../controllers/phase4to9Controller.js';
import {
  getV11ValidationOverviewController,
  getV11ValidationDomainsController,
  getV11SpeedValidationController,
  getV11RoadAuditValidationController,
  getV11SpeedGuardValidationController,
  getV11SignAuditValidationController,
  getV11NightSightValidationController,
  getV11BudgetValidationController,
  getV11InterventionsValidationController,
  getV11BaselinesController,
  getV11UncertaintyController,
  getV11EvidenceQualityController,
  getV11ReproducibilityController,
  listV11ObservationsController,
  createV11ObservationController,
  reviewV11ObservationController,
  importV11ObservationsController,
  evaluateV11ValidationController,
  exportV11ValidationController
} from '../controllers/v11ValidationController.js';
import {
  getPhase2DatasetRegistryController,
  importPhase2DatasetController,
  rollbackPhase2DatasetImportController,
  getPhase2EnrichmentCoverageController,
  getPhase2CrashIntelligenceController,
  getPhase2HistoricalWeatherController,
  getPhase2InspectionPlannerController,
  downloadCitStudentCsvTemplateController,
  syncOfflineFieldQueueController,
  getPhase2ExperimentsController,
  getPhase2AcademicDemoController
} from '../controllers/v11Phase2Controller.js';

import {
  getOfflineCorridorPackageController,
  estimateOfflineRoutePackageController,
  verifyOfflinePackageController,
  getOfflineLicensingMatrixController,
  syncOfflineObservationsController,
  getOfflineNavigationBenchmarkController
} from '../controllers/v11OfflineController.js';

import {
  listFieldExperimentsController,
  createFieldExperimentController,
  transitionFieldExperimentController,
  uploadFieldExperimentGpsBatchController,
  recordFieldHazardEncounterController,
  deleteUserOwnedObservationController,
  getPhase5DashboardController,
  getPhase5AblationStudyController,
  getPhase5ImpactFrameworkController,
  evaluateHazardMatchingController,
  computeInterReviewerAgreementController,
  exportAnonymisedPhase5ReportController,
  getPhase5SpeedValidationController
} from '../controllers/v11Phase5Controller.js';

import {
  listPhase6LibraryController,
  listPhase6InterventionsController,
  createPhase6InterventionController,
  freezePhase6BaselineController,
  appendPhase6MonitoringController,
  getPhase6MatchedControlController,
  evaluatePhase6InterventionController,
  transitionPhase6LifecycleController,
  getPhase6RecommendationsController,
  comparePhase6BudgetStrategiesController,
  simulatePhase6WhatIfScenarioController,
  listPhase6ModelsController,
  createPhase6CandidateModelController,
  shadowEvaluatePhase6ModelController,
  promotePhase6ModelController,
  rollbackPhase6ModelController,
  getPhase6DriftReportController,
  getPhase6InspectionPrioritiesController,
  getPhase6HackathonDemoController,
  getPhase6ExperimentsController,
  exportPhase6ScientificReportController
} from '../controllers/v11Phase6Controller.js';

const router = Router();

// Health & System
function countRegisteredRoutes(expressRouter) {
  let count = 0;
  for (const layer of expressRouter.stack || []) {
    if (layer.route?.methods) {
      count += Object.values(layer.route.methods).filter(Boolean).length;
    }
  }
  return count;
}

router.get('/health', (_req, res) => {
  const dbStatus = getPublicDatabaseStatus();
  res.json({
    success: true,
    status: 'ok',
    service: 'SpeedTwin V10 — Integrated Rural Road & Highway Safety Digital Twin API',
    version: 'v9.0.0',
    apiVersion: 'v10.0.0-phases0to9',
    phase: 'V10-Phase-1',
    backendRelease: 'V10-Phases-0-9',
    pilot: 'SpeedTwin — Villupuram Rural Safety Pilot',
    database: dbStatus,
    services: {
      tomtomConfigured: Boolean(env.TOMTOM_API_KEY),
      overpassEnabled: true,
      openMeteoWeatherAndElevationEnabled: true,
      registeredEndpointsCount: countRegisteredRoutes(router)
    },
    demoMode: env.DEMO_MODE,
    allowSyntheticDemo: env.ALLOW_SYNTHETIC_DEMO
  });
});

// Corridors & Geospatial Exports
router.get('/corridors', listCorridors);
router.post('/corridors', requireReviewerRole, validateBody(createCorridorSchema), createCorridor);
router.get('/corridors/:id', validateObjectIdParam('id'), getCorridorById);
router.get('/corridors/:id/map-bundle', validateObjectIdParam('id'), getCorridorMapBundle);
router.post('/corridors/:id/analyse', validateObjectIdParam('id'), requireReviewerRole, analyseCorridor);
router.post('/corridors/:id/synthetic-demo', validateObjectIdParam('id'), requireReviewerRole, toggleSyntheticDemo);
router.get('/corridors/:id/segments', validateObjectIdParam('id'), listCorridorSegments);
router.get('/corridors/:id/zones', validateObjectIdParam('id'), listCorridorZones);
router.get('/corridors/:id/export/:format', validateObjectIdParam('id'), exportCorridorReport);

// Segments
router.get('/segments/:id', validateObjectIdParam('id'), getSegmentDetails);

// Verification Queue
router.get('/verification', listVerificationTasks);
router.post(
  '/verification/:taskId/confirm',
  validateObjectIdParam('taskId'),
  requireReviewerRole,
  validateBody(confirmVerificationSchema),
  confirmVerificationTask
);
router.post('/verification/:taskId/dismiss', validateObjectIdParam('taskId'), requireReviewerRole, dismissVerificationTask);

// Interventions & Hypothetical Scenarios
router.get('/interventions', listInterventions);
router.get('/scenarios', listScenarios);
router.post('/scenarios/evaluate', validateBody(evaluateScenarioSchema), evaluateScenario);

// Budget Optimisation
router.get('/budget', listBudgetPlans);
router.post(
  '/budget/optimise',
  requireReviewerRole,
  validateBody(optimiseBudgetSchema),
  runBudgetOptimisation
);

// Datasets & Ingestion
router.get('/datasets', listDatasets);
router.post(
  '/datasets/import-speeds',
  requireReviewerRole,
  uploadMiddleware.single('file'),
  importSpeedObservations
);
router.post(
  '/datasets/import-buildings',
  requireReviewerRole,
  uploadMiddleware.single('file'),
  importBuildings
);
router.post(
  '/datasets/import-traffic-anchors',
  requireReviewerRole,
  uploadMiddleware.single('file'),
  importTrafficAnchors
);
router.post(
  '/datasets/import-blackspots',
  requireReviewerRole,
  uploadMiddleware.single('file'),
  importBlackspots
);

// Scientific Validation
router.get('/validation', listValidationRuns);
router.post('/validation/run', requireReviewerRole, runScientificValidation);

// Settings & Country Pack
router.get('/settings', getSettings);
router.put('/settings', requireReviewerRole, validateBody(updateSettingsSchema), updateSettings);

// Audit Log
router.get('/audit', listAuditLogs);

// SpeedTwin v8 — Live Road Intelligence & Dynamic Road Explorer
router.get('/live/nearby-roads', getNearbyRoads);
router.post('/live/assess-road', assessSelectedRoad);
router.post('/live/match-and-assess', validateBody(liveMatchAssessSchema), matchAndAssessLivePosition);
router.post('/live/custom-corridor', requireReviewerRole, validateBody(customCorridorSchema), createConnectedCustomCorridor);
router.get('/live/speed-limits/:roadKey', getPostedSpeedLimit);
router.post('/live/speed-limits', requireReviewerRole, validateBody(verifiedSpeedLimitSchema), upsertVerifiedSpeedLimit);
router.get('/live/operating-stats', getOperatingSpeedStats);

// SpeedTwin v8 — Consent-Gated GPS Journeys
router.get('/live/journeys', listJourneys);
router.post('/live/journeys/start', validateBody(startJourneySchema), startJourney);
router.post('/live/journeys/cleanup-expired', requireReviewerRole, cleanupExpiredJourneys);
router.get('/live/journeys/:id', validateObjectIdParam('id'), getJourneyDetails);
router.post('/live/journeys/:id/observe', validateObjectIdParam('id'), observeJourneyPoint);
router.post('/live/journeys/:id/stop', validateObjectIdParam('id'), stopJourney);
router.get('/live/journeys/:id/export/csv', validateObjectIdParam('id'), exportJourneyCsv);
router.delete('/live/journeys/:id', validateObjectIdParam('id'), deleteJourney);

// SpeedTwin v8 — Chennai City Pilot (Real OSM, Traffic Signals, TomTom Flow/Incidents & Validation)
router.get('/chennai/provider-status', getChennaiProviderStatusController);
router.get('/chennai/traffic-tile/:style/:z/:x/:yFile', getChennaiTrafficTileController);
router.get('/chennai/viewport', getChennaiPilotViewport);
router.post('/chennai/inspect-signal', inspectChennaiSignalController);
router.post('/chennai/inspect-road', inspectChennaiRoadController);
router.get('/chennai/incidents', listChennaiIncidentsController);
router.post('/chennai/incidents', validateBody(chennaiIncidentSchema), submitChennaiIncidentController);
router.post('/chennai/incidents/:id/verify', validateObjectIdParam('id'), requireReviewerRole, verifyChennaiIncidentController);
router.get('/chennai/speed-validation', getChennaiSpeedValidationController);

// SpeedTwin v9 — Integrated Rural Road & Highway Safety Intelligence (5 PS1 Modules)
router.get('/v9/command-centre', getCommandCentreController);
router.get('/v9/rural-pilot/network', getVillupuramRuralNetworkController);
router.get('/v9/segments/:id/unified', validateObjectIdParam('id'), getUnifiedSegmentController);

// Module 1: Speed Intelligence
router.get('/v9/speed/rural-traffic-coverage', getRuralTrafficCoverageController);
router.get('/v9/speed/zones/:corridorId', validateObjectIdParam('corridorId'), getSpeedZonesAndTransitionsController);

// Module 2: RoadAudit
router.get('/v9/roadaudit/surveys', listRoadSurveysController);
router.post('/v9/roadaudit/surveys', requireReviewerRole, imageUploadMiddleware.single('image'), submitRoadSurveyController);
router.post('/v9/roadaudit/simulate', simulateDesignScenarioController);
router.get('/v9/roadaudit/report/:corridorId', validateObjectIdParam('corridorId'), getRoadDesignAuditReportController);

// Module 3: SpeedGuard
router.get('/v9/speedguard/checkpoints', listVirtualCheckpointsController);
router.post('/v9/speedguard/checkpoints', requireReviewerRole, createVirtualCheckpointController);
router.post('/v9/speedguard/checkpoints/:id/evaluate', validateObjectIdParam('id'), evaluateVirtualCheckpointController);
router.post('/v9/speedguard/alert-check', checkComplianceAlertController);
router.get('/v9/speedguard/analytics/:corridorId', validateObjectIdParam('corridorId'), getComplianceAnalyticsController);
router.post('/v9/speedguard/enforcement-optimise', requireReviewerRole, optimiseEnforcementController);
router.get('/v9/speedguard/offline-pack/:corridorId', validateObjectIdParam('corridorId'), getOfflineCorridorPackController);

// Module 4: SignAudit AI
router.get('/v9/signaudit/inventory', listSignInventoryController);
router.post('/v9/signaudit/inspect', requireReviewerRole, imageUploadMiddleware.single('image'), inspectSignImageController);
router.post('/v9/signaudit/:id/verify', validateObjectIdParam('id'), requireReviewerRole, verifySignController);
router.get('/v9/signaudit/gap-audit/:corridorId', validateObjectIdParam('corridorId'), getSignageGapAuditController);
router.post('/v9/signaudit/tasks/:id/resolve', validateObjectIdParam('id'), requireReviewerRole, resolveSignMaintenanceTaskController);
router.get('/v9/signaudit/export/:corridorId/:format', validateObjectIdParam('corridorId'), exportSignageAuditReportController);

// Module 5: NightSight
router.get('/v9/nightsight/context', getNightSightContextController);
router.post('/v9/nightsight/stopping-distance', calculateStoppingDistanceController);
router.post('/v9/nightsight/markings', requireReviewerRole, imageUploadMiddleware.single('image'), submitRoadMarkingInspectionController);

// Section 12: Historical Crash Intelligence
router.get('/v9/crashes', listHistoricalCrashesController);
router.post('/v9/crashes/import', requireReviewerRole, importHistoricalCrashesController);

// SpeedTwin V10 — Phase 1: Advanced Rural Speed Intelligence, Validation, Field Collection & Self-Learning Logs
router.get('/v10/speed/config', getContextualSpeedConfigController);
router.get('/v10/speed/explain/:id', validateObjectIdParam('id'), getSegmentExplainableSpeedController);
router.get('/v10/speed/transitions/:corridorId', validateObjectIdParam('corridorId'), getV10TransitionsController);
router.get('/v10/validation/speed', getV10SpeedValidationController);
router.get('/v10/pilot/examples', getRuralPilotExamplesController);

// Field Data Collection Workspace (Section 11)
router.get('/v10/field/sessions', listFieldSessionsController);
router.post('/v10/field/sessions/start', startFieldSessionController);
router.post('/v10/field/sessions/:id/stop', validateObjectIdParam('id'), stopFieldSessionController);
router.post('/v10/field/observations', recordFieldObservationController);
router.post('/v10/field/observations/import-csv', importFieldObservationsCsvController);
router.get('/v10/field/template.csv', downloadFieldCsvTemplateController);
router.get('/v10/field/observations/export.csv', exportFieldObservationsCsvController);
router.delete('/v10/field/journeys/:journeyId', deleteFieldJourneyController);

// Self-Learning Digital Twin Prediction Audit Logs (Section 14)
router.get('/v10/predictions', listPredictionLogsController);
router.post('/v10/predictions/:predictionId/link-observation', requireReviewerRole, linkPredictionObservationController);

// Phase 0 — Real Authentication & Role-Based Authorization
router.post('/auth/register', registerUserController);
router.post('/auth/login', loginUserController);
router.get('/auth/me', getCurrentUserController);
router.post('/auth/logout', logoutUserController);

// Phases 1-3 & V11 Phase 3 — Destination-Based Predictive Navigation, Dynamic Route Safety & Live Sessions
router.get('/nav/geocode', geocodeController);
router.get('/nav/autocomplete', autocompleteController);
router.get('/nav/reverse', reverseGeocodeController);
router.post('/nav/routes', calculateRouteController);
router.get('/nav/routes/:routeId', getNavigationRouteController);
router.post('/nav/routes/:routeId/analyse', analyseRouteSafetyController);
router.get('/nav/routes/:routeId/safety-profile', getRouteSafetyProfileController);
router.get('/nav/routes/:routeId/upcoming-hazards', getRouteUpcomingHazardsController);
router.get('/nav/routes/:routeId/offline-pack', getOfflineRoutePackController);
router.post('/nav/sessions', startNavigationSessionController);
router.post('/nav/sessions/start', startNavigationSessionController);
router.get('/nav/sessions/:sessionCode', getNavigationSessionController);
router.post('/nav/sessions/:sessionCode/location', updateNavigationPositionController);
router.post('/nav/sessions/:sessionCode/update', updateNavigationPositionController);
router.post('/nav/sessions/:sessionCode/pause', pauseNavigationSessionController);
router.post('/nav/sessions/:sessionCode/resume', resumeNavigationSessionController);
router.post('/nav/sessions/:sessionCode/reroute', rerouteNavigationSessionController);
router.post('/nav/sessions/:sessionCode/replay-step', replayNavigationStepController);
router.post('/nav/sessions/:sessionCode/complete', completeNavigationSessionController);
router.post('/nav/sessions/:sessionCode/stop', stopNavigationSessionController);
router.post('/nav/sessions/:sessionCode/end', endNavigationSessionController);
router.delete('/nav/sessions/:sessionCode', deleteNavigationSessionController);

// Phases 4-7 — RoadAudit Persistence/Elevation, SpeedGuard Heatmap, SignAudit Conflicts, NightSight Comparison
router.get('/v9/roadaudit/assessments', listRoadDesignAssessmentsController);
router.post(
  '/v9/roadaudit/assessments/:segmentId',
  validateObjectIdParam('segmentId'),
  requireReviewerRole,
  generateRoadDesignAssessmentController
);
router.post(
  '/v9/roadaudit/assessments/:id/review',
  validateObjectIdParam('id'),
  requireReviewerRole,
  reviewRoadDesignAssessmentController
);
router.get('/v9/speedguard/heatmap/:corridorId', validateObjectIdParam('corridorId'), getCorridorComplianceHeatmapController);
router.get('/v9/signaudit/conflicts/:segmentId', validateObjectIdParam('segmentId'), getSignageConflictsController);
router.get('/v9/signaudit/validation', getSignAuditValidationController);
router.get('/v9/nightsight/day-night-compare/:segmentId', validateObjectIdParam('segmentId'), compareDayTwilightNightController);

// Phase 8 — Self-Learning Rural Safety Digital Twin (Intervention Lifecycle, KB, Similar Roads, Drift, Rollback)
router.get('/v10/self-learning/interventions', listInterventionTrackersController);
router.post('/v10/self-learning/interventions', requireReviewerRole, createInterventionTrackerController);
router.get('/v10/self-learning/interventions/:id', validateObjectIdParam('id'), getInterventionTrackerController);
router.patch('/v10/self-learning/interventions/:id/status', validateObjectIdParam('id'), requireReviewerRole, updateInterventionStatusController);
router.post('/v10/self-learning/interventions/:id/outcomes', validateObjectIdParam('id'), requireReviewerRole, recordInterventionOutcomeController);
router.get('/v10/self-learning/knowledge-base', getKnowledgeBaseController);
router.get('/v10/self-learning/similar-roads/:segmentId', validateObjectIdParam('segmentId'), getSimilarRoadsController);
router.get('/v10/self-learning/drift', getModelDriftController);
router.get('/v10/self-learning/adaptive-candidates', listAdaptiveCandidatesController);
router.post('/v10/self-learning/adaptive-candidates/propose', requireReviewerRole, proposeAdaptiveCandidateController);
router.post('/v10/self-learning/adaptive-candidates/:id/review', validateObjectIdParam('id'), requireReviewerRole, reviewAdaptiveCandidateController);
router.post('/v10/self-learning/adaptive-candidates/:id/rollback', validateObjectIdParam('id'), requireReviewerRole, rollbackAdaptiveCandidateController);

// Phase 9 — Comprehensive 7-Domain Scientific Validation & 7 Field Collection CSV Templates
router.get('/v10/validation/comprehensive', getComprehensiveValidationController);
router.get('/v10/field/templates/:type.csv', downloadFieldTemplateByTypeController);

// SpeedTwin V11 Phase 1 — Scientific Validation, Statistical Evaluation, Baselines, Sensitivity & Universal Field Evidence
router.get('/v11/validation/overview', getV11ValidationOverviewController);
router.get('/v11/validation/domains', getV11ValidationDomainsController);
router.get('/v11/validation/speed', getV11SpeedValidationController);
router.get('/v11/validation/roadaudit', getV11RoadAuditValidationController);
router.get('/v11/validation/speedguard', getV11SpeedGuardValidationController);
router.get('/v11/validation/signaudit', getV11SignAuditValidationController);
router.get('/v11/validation/nightsight', getV11NightSightValidationController);
router.get('/v11/validation/budget', getV11BudgetValidationController);
router.get('/v11/validation/interventions', getV11InterventionsValidationController);
router.get('/v11/validation/baselines', getV11BaselinesController);
router.get('/v11/validation/uncertainty', getV11UncertaintyController);
router.get('/v11/validation/evidence-quality', getV11EvidenceQualityController);
router.get('/v11/validation/reproducibility', getV11ReproducibilityController);
router.get('/v11/validation/observations', listV11ObservationsController);
router.post('/v11/validation/observations', createV11ObservationController);
router.patch('/v11/validation/observations/:id/review', requireReviewerRole, reviewV11ObservationController);
router.post('/v11/validation/import', requireReviewerRole, uploadMiddleware.single('file'), importV11ObservationsController);
router.post('/v11/validation/evaluate', requireReviewerRole, evaluateV11ValidationController);
router.get('/v11/validation/export', exportV11ValidationController);

// SpeedTwin V11 Phase 2 — Real-World Dataset Registry, Enrichment, Crashes, Weather, Inspection Planner & Experiments
router.get('/v11/phase2/datasets', getPhase2DatasetRegistryController);
router.post('/v11/phase2/datasets/import', requireReviewerRole, importPhase2DatasetController);
router.post('/v11/phase2/datasets/rollback/:importToken', requireReviewerRole, rollbackPhase2DatasetImportController);
router.get('/v11/phase2/enrichment/coverage', getPhase2EnrichmentCoverageController);
router.get('/v11/phase2/crashes/intelligence', getPhase2CrashIntelligenceController);
router.get('/v11/phase2/weather/historical', getPhase2HistoricalWeatherController);
router.get('/v11/phase2/inspection-planner', getPhase2InspectionPlannerController);
router.get('/v11/phase2/field/cit-template.csv', downloadCitStudentCsvTemplateController);
router.post('/v11/phase2/field/offline-sync', syncOfflineFieldQueueController);
router.get('/v11/phase2/experiments', getPhase2ExperimentsController);
router.get('/v11/phase2/academic-demo', getPhase2AcademicDemoController);

// SpeedTwin V11 Phase 3 — Predictive Navigation Benchmarks & Deterministic Demo Scenarios
router.get('/v11/navigation/demo-scenarios', listNavigationDemoScenariosController);
router.post('/v11/navigation/demo-scenarios/replay', controlNavigationDemoReplayController);
router.get('/v11/navigation/benchmark', getNavigationBenchmarkController);

// SpeedTwin V11 Phase 4 — Offline Rural Safety Navigation Packages, Licensing, Secure Sync & Benchmarks
router.get('/v11/offline/packages/corridor/:corridorIdOrSlug', getOfflineCorridorPackageController);
router.get('/v11/offline/packages/route/:routeId/estimate', estimateOfflineRoutePackageController);
router.post('/v11/offline/packages/verify', verifyOfflinePackageController);
router.get('/v11/offline/licensing-matrix', getOfflineLicensingMatrixController);
router.post('/v11/offline/sync/observations', syncOfflineObservationsController);
router.get('/v11/offline/benchmark', getOfflineNavigationBenchmarkController);

// SpeedTwin V11 Phase 5 — Real-World Field Validation, Experiments, QC, Ablation, Impact & Anonymised Export
router.get('/v11/field-validation/experiments', listFieldExperimentsController);
router.post('/v11/field-validation/experiments', createFieldExperimentController);
router.post('/v11/field-validation/experiments/:experimentId/gps-batch', uploadFieldExperimentGpsBatchController);
router.post('/v11/field-validation/experiments/:experimentId/hazards', recordFieldHazardEncounterController);
router.post('/v11/field-validation/experiments/:experimentId/:action', transitionFieldExperimentController);
router.delete('/v11/field-validation/observations/:id', deleteUserOwnedObservationController);
router.get('/v11/field-validation/dashboard', getPhase5DashboardController);
router.get('/v11/field-validation/speed', getPhase5SpeedValidationController);
router.get('/v11/field-validation/ablation', getPhase5AblationStudyController);
router.get('/v11/field-validation/impact', getPhase5ImpactFrameworkController);
router.post('/v11/field-validation/hazards/evaluate', evaluateHazardMatchingController);
router.post('/v11/field-validation/inter-reviewer-agreement', computeInterReviewerAgreementController);
router.get('/v11/field-validation/export', exportAnonymisedPhase5ReportController);

// SpeedTwin V11 Phase 6 — Self-Learning Rural Road Safety Digital Twin, Counterfactual Evaluation & Human-Supervised Governance
router.get('/v11/digital-twin/library', listPhase6LibraryController);
router.get('/v11/digital-twin/interventions', listPhase6InterventionsController);
router.post('/v11/digital-twin/interventions', requireReviewerRole, createPhase6InterventionController);
router.post('/v11/digital-twin/interventions/:interventionId/freeze-baseline', requireReviewerRole, freezePhase6BaselineController);
router.post('/v11/digital-twin/interventions/:interventionId/monitoring', requireReviewerRole, appendPhase6MonitoringController);
router.get('/v11/digital-twin/interventions/:interventionId/control-match', getPhase6MatchedControlController);
router.post('/v11/digital-twin/interventions/:interventionId/evaluate', requireReviewerRole, evaluatePhase6InterventionController);
router.post('/v11/digital-twin/interventions/:interventionId/transition', requireReviewerRole, transitionPhase6LifecycleController);
router.get('/v11/digital-twin/recommendations/:segmentCode', getPhase6RecommendationsController);
router.post('/v11/digital-twin/budget/compare', comparePhase6BudgetStrategiesController);
router.post('/v11/digital-twin/scenarios/simulate', simulatePhase6WhatIfScenarioController);
router.get('/v11/digital-twin/models', listPhase6ModelsController);
router.post('/v11/digital-twin/models/candidates', requireReviewerRole, createPhase6CandidateModelController);
router.post('/v11/digital-twin/models/:modelId/shadow-evaluate', requireReviewerRole, shadowEvaluatePhase6ModelController);
router.post('/v11/digital-twin/models/:modelId/promote', requireReviewerRole, promotePhase6ModelController);
router.post('/v11/digital-twin/models/:modelId/rollback', requireReviewerRole, rollbackPhase6ModelController);
router.get('/v11/digital-twin/drift', getPhase6DriftReportController);
router.get('/v11/digital-twin/inspection-priorities', getPhase6InspectionPrioritiesController);
router.get('/v11/digital-twin/demo', getPhase6HackathonDemoController);
router.get('/v11/digital-twin/experiments', getPhase6ExperimentsController);
router.get('/v11/digital-twin/export', exportPhase6ScientificReportController);

export default router;
