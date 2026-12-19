import { Router } from 'express';
import { getDatabaseStatus } from '../config/database.js';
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

const router = Router();

// Health & System
router.get('/health', (_req, res) => {
  res.json({
    success: true,
    status: 'ok',
    service: 'SpeedTwin v9 — Integrated Rural Road & Highway Safety Intelligence API',
    version: 'v9.0.0',
    pilot: 'SpeedTwin — Villupuram Rural Safety Pilot',
    database: getDatabaseStatus(),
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

export default router;
