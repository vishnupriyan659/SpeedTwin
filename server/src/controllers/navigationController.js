import { NavigationRoute, NavigationSession } from '../models/index.js';
import {
  geocodeLocation,
  autocompleteLocations,
  reverseGeocodePoint,
  calculateNavigationRoute
} from '../services/navigation/routingProviderService.js';
import { analyseNavigationRouteSafety } from '../services/navigation/routeSafetyAnalysisService.js';
import {
  startNavigationSession,
  processNavigationGpsUpdate,
  rerouteNavigationSession,
  stepNavigationReplay,
  buildOfflineRouteSafetyPack
} from '../services/navigation/liveNavigationSessionService.js';

export async function geocodeController(req, res, next) {
  try {
    const data = await geocodeLocation(req.query.q, {
      limit: req.query.limit,
      countrySet: req.query.countrySet || 'IN'
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function autocompleteController(req, res, next) {
  try {
    const data = await autocompleteLocations(req.query.q, {
      limit: req.query.limit,
      countrySet: req.query.countrySet || 'IN',
      lat: req.query.lat ?? null,
      lng: req.query.lng ?? null
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function reverseGeocodeController(req, res, next) {
  try {
    const data = await reverseGeocodePoint(req.query.lat, req.query.lng);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function calculateRouteController(req, res, next) {
  try {
    const { origin, destination, vehicleCategory, includeAlternatives, forceRefresh, autoAnalyseSafety } = req.body || {};
    let route = await calculateNavigationRoute({
      origin,
      destination,
      vehicleCategory,
      includeAlternatives: includeAlternatives !== false,
      forceRefresh: Boolean(forceRefresh)
    });
    if (autoAnalyseSafety === true && (!route.safetyAnalysisCompleted || forceRefresh === true)) {
      route = await analyseNavigationRouteSafety(route.routeId);
    }
    res.status(201).json({ success: true, route });
  } catch (err) {
    next(err);
  }
}

export async function getNavigationRouteController(req, res, next) {
  try {
    const route = await NavigationRoute.findOne({ routeId: req.params.routeId }).lean();
    if (!route) return res.status(404).json({ success: false, error: 'NavigationRoute not found.' });
    res.json({ success: true, route });
  } catch (err) {
    next(err);
  }
}

export async function analyseRouteSafetyController(req, res, next) {
  try {
    const route = await analyseNavigationRouteSafety(req.params.routeId, {
      skipOverpass: req.query.skipOverpass === 'true'
    });
    res.json({ success: true, route });
  } catch (err) {
    next(err);
  }
}

export async function getOfflineRoutePackController(req, res, next) {
  try {
    const offlinePack = await buildOfflineRouteSafetyPack(req.params.routeId);
    res.json({ success: true, offlinePack });
  } catch (err) {
    next(err);
  }
}

export async function startNavigationSessionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || 'anon-driver';
    const data = await startNavigationSession({
      routeId: req.body?.routeId,
      anonymousSessionId: anonId,
      mode: req.body?.mode || 'LIVE_GPS_MODE',
      vehicleCategory: req.body?.vehicleCategory || 'car',
      consentGranted: req.body?.consentGranted === true
    });
    res.status(201).json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function updateNavigationPositionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || 'anon-driver';
    const data = await processNavigationGpsUpdate({
      sessionCode: req.params.sessionCode,
      anonymousSessionId: anonId,
      ...(req.body || {})
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function rerouteNavigationSessionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || 'anon-driver';
    const data = await rerouteNavigationSession({
      sessionCode: req.params.sessionCode,
      anonymousSessionId: anonId,
      latitude: req.body?.latitude,
      longitude: req.body?.longitude
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function replayNavigationStepController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || 'anon-driver';
    const data = await stepNavigationReplay({
      sessionCode: req.params.sessionCode,
      anonymousSessionId: anonId,
      stepMeters: req.body?.stepMeters ?? 500,
      simulatedSpeedKmh: req.body?.simulatedSpeedKmh ?? 54
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function endNavigationSessionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || 'anon-driver';
    const doc = await NavigationSession.findOneAndUpdate(
      { sessionCode: req.params.sessionCode, anonymousSessionId: anonId },
      { $set: { status: 'ENDED', endedAt: new Date() } },
      { new: true }
    ).lean();
    if (!doc) return res.status(404).json({ success: false, error: 'Navigation session not found.' });
    res.json({ success: true, session: doc });
  } catch (err) {
    next(err);
  }
}
