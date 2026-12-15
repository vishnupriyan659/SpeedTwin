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
  updateSettingsSchema
} from '../middleware/validate.js';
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
    service: 'SpeedTwin v7 API',
    version: 'v7.0.0',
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

export default router;
