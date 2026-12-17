import { Router } from 'express';
import { getDatabaseStatus } from '../config/database.js';
import { env } from '../config/env.js';
import { requireReviewerRole, uploadMiddleware } from '../middleware/security.js';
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
    service: 'SpeedTwin v8 Live Road Intelligence API',
    version: 'v8.0.0',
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

export default router;
