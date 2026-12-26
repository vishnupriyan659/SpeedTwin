import { verifyAuthToken } from './authController.js';
import {
  OFFLINE_DATA_EXPIRY_POLICY,
  OFFLINE_PROVIDER_LICENSING_MATRIX,
  buildEnhancedOfflineRoutePack,
  buildCorridorOfflineJourneyPack,
  verifyOfflinePackageIntegrity,
  syncOfflineObservationsSecure,
  runOfflineNavigationBenchmark
} from '../services/v11/navigation/offlinePackageService.js';

export async function getOfflineCorridorPackageController(req, res, next) {
  try {
    const estimateOnly = req.query.estimateOnly === 'true';
    const data = await buildCorridorOfflineJourneyPack(req.params.corridorIdOrSlug, { estimateOnly });
    res.json({ success: true, offlinePack: data });
  } catch (err) {
    next(err);
  }
}

export async function estimateOfflineRoutePackageController(req, res, next) {
  try {
    const estimate = await buildEnhancedOfflineRoutePack(req.params.routeId, { estimateOnly: true });
    res.json({ success: true, estimate });
  } catch (err) {
    next(err);
  }
}

export async function verifyOfflinePackageController(req, res, next) {
  try {
    const pkg = req.body?.offlinePack || req.body;
    const verification = verifyOfflinePackageIntegrity(pkg);
    res.status(verification.valid ? 200 : 422).json({ success: verification.valid, verification });
  } catch (err) {
    next(err);
  }
}

export function getOfflineLicensingMatrixController(_req, res) {
  res.json({
    success: true,
    expiryPolicy: OFFLINE_DATA_EXPIRY_POLICY,
    providers: OFFLINE_PROVIDER_LICENSING_MATRIX
  });
}

export async function syncOfflineObservationsController(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    let authenticatedUser = null;
    if (bearer) {
      authenticatedUser = verifyAuthToken(bearer);
      if (!authenticatedUser) {
        return res.status(401).json({
          success: false,
          code: 'AUTH_EXPIRED',
          error: 'Authentication token is invalid or expired. Queued offline observations remain preserved locally; please sign in again to retry sync.'
        });
      }
    }

    const ownerUserId = authenticatedUser?.id || authenticatedUser?.email || req.body?.ownerUserId || req.headers['x-speedtwin-session'] || null;
    const actor = authenticatedUser?.name || req.body?.actor || 'Offline Field Collector';
    const data = await syncOfflineObservationsSecure({
      observations: req.body?.observations,
      authenticatedUser,
      ownerUserId,
      deviceQueueId: req.body?.deviceQueueId || 'web-offline-queue',
      pilotScope: req.body?.pilotScope || 'RURAL_CORRIDOR',
      actor
    });

    res.status(200).json({ success: true, sync: data });
  } catch (err) {
    next(err);
  }
}

export function getOfflineNavigationBenchmarkController(req, res, next) {
  try {
    const devCount = Math.min(60, Math.max(5, Number(req.query.devCount) || 20));
    const regCount = Math.min(20, Math.max(4, Number(req.query.regCount) || 10));
    const holdoutCount = Math.min(40, Math.max(5, Number(req.query.holdoutCount) || 15));
    const benchmark = runOfflineNavigationBenchmark({ devCount, regCount, holdoutCount });
    res.json({ success: true, benchmark });
  } catch (err) {
    next(err);
  }
}
