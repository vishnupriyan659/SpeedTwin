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
  getNavigationSessionState,
  pauseNavigationSession,
  resumeNavigationSession,
  completeNavigationSession,
  stopNavigationSession,
  deleteNavigationSession,
  processNavigationGpsUpdate,
  rerouteNavigationSession,
  stepNavigationReplay,
  getRouteSafetyProfile,
  getRouteUpcomingHazards,
  buildOfflineRouteSafetyPack
} from '../services/navigation/liveNavigationSessionService.js';
import {
  buildAllPhase3DemoScenarios,
  runDeterministicScenarioReplay,
  runNavigationScientificBenchmark
} from '../services/v11/navigation/navigationReplayAndBenchmarkService.js';
import { runPhase35StressBenchmark } from '../services/v11/navigation/phase35StressBenchmarkService.js';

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
      skipOverpass: req.query.skipOverpass === 'true',
      skipWeather: req.query.skipWeather === 'true',
      skipIncidents: req.query.skipIncidents === 'true'
    });
    res.json({ success: true, route });
  } catch (err) {
    next(err);
  }
}

export async function getRouteSafetyProfileController(req, res, next) {
  try {
    const profile = await getRouteSafetyProfile(req.params.routeId);
    res.json({ success: true, ...profile });
  } catch (err) {
    next(err);
  }
}

export async function getRouteUpcomingHazardsController(req, res, next) {
  try {
    const data = await getRouteUpcomingHazards(req.params.routeId, {
      distanceAlongRouteM: req.query.distanceAlongRouteM,
      latitude: req.query.lat ?? req.query.latitude,
      longitude: req.query.lng ?? req.query.longitude,
      lookAheadM: req.query.lookAheadM,
      currentSpeedKmh: req.query.speedKmh
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function getOfflineRoutePackController(req, res, next) {
  try {
    const offlinePack = await buildOfflineRouteSafetyPack(req.params.routeId, {
      estimateOnly: req.query.estimateOnly === 'true'
    });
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
      preferredLanguage: req.body?.preferredLanguage || 'en-IN',
      consentGranted: req.body?.consentGranted === true,
      persistHistoryConsented: req.body?.persistHistoryConsented === true
    });
    res.status(201).json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function getNavigationSessionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.query?.anonymousSessionId || 'anon-driver';
    const data = await getNavigationSessionState({
      sessionCode: req.params.sessionCode,
      anonymousSessionId: anonId,
      includeHistory: req.query.includeHistory === 'true'
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function pauseNavigationSessionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || 'anon-driver';
    const data = await pauseNavigationSession({
      sessionCode: req.params.sessionCode,
      anonymousSessionId: anonId
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function resumeNavigationSessionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || 'anon-driver';
    const data = await resumeNavigationSession({
      sessionCode: req.params.sessionCode,
      anonymousSessionId: anonId
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function completeNavigationSessionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || 'anon-driver';
    const data = await completeNavigationSession({
      sessionCode: req.params.sessionCode,
      anonymousSessionId: anonId
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function stopNavigationSessionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || 'anon-driver';
    const data = await stopNavigationSession({
      sessionCode: req.params.sessionCode,
      anonymousSessionId: anonId
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

export async function deleteNavigationSessionController(req, res, next) {
  try {
    const anonId = req.headers['x-speedtwin-session'] || req.query?.anonymousSessionId || 'anon-driver';
    const data = await deleteNavigationSession({
      sessionCode: req.params.sessionCode,
      anonymousSessionId: anonId
    });
    res.json({ success: true, ...data });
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
      longitude: req.body?.longitude,
      forceReroute: req.body?.forceReroute === true,
      skipOverpass: req.body?.skipOverpass === true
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
      simulatedSpeedKmh: req.body?.simulatedSpeedKmh ?? 54,
      preferredLanguage: req.body?.preferredLanguage || null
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

export async function listNavigationDemoScenariosController(req, res, next) {
  try {
    const scenarios = buildAllPhase3DemoScenarios();
    const code = req.query.scenario ? String(req.query.scenario).toUpperCase() : null;
    const lang = req.query.lang || 'en-IN';

    if (code) {
      const target = scenarios.find((s) => s.code === code || s.scenarioId === req.query.scenario);
      if (!target) return res.status(404).json({ success: false, error: `Demo scenario "${code}" not found (valid: A-J).` });
      const replay = runDeterministicScenarioReplay(target, { action: 'play', language: lang });
      return res.json({ success: true, replay });
    }

    res.json({
      success: true,
      journeySourceType: 'SIMULATED_JOURNEY',
      isEmpiricalEligible: false,
      totalScenarios: scenarios.length,
      scenarios: scenarios.map((s) => ({
        code: s.code,
        scenarioId: s.scenarioId,
        title: s.title,
        corridor: s.corridor,
        description: s.description,
        totalSteps: s.trace.length,
        hazardsCount: s.bundle.hazards.length,
        journeySourceType: s.journeySourceType,
        isEmpiricalEligible: s.isEmpiricalEligible
      }))
    });
  } catch (err) {
    next(err);
  }
}

export async function controlNavigationDemoReplayController(req, res, next) {
  try {
    const { scenarioId, code, action = 'play', seekStepIndex = null, seekDistanceM = null, speedMultiplier = 1, language = 'en-IN' } = req.body || {};
    const scenarios = buildAllPhase3DemoScenarios();
    const target = scenarios.find(
      (s) => (code && s.code === String(code).toUpperCase()) || (scenarioId && s.scenarioId === scenarioId)
    );
    if (!target) {
      return res.status(404).json({ success: false, error: 'Requested demo scenario not found (provide code A-J or scenarioId).' });
    }
    const replay = runDeterministicScenarioReplay(target, {
      action,
      seekStepIndex,
      seekDistanceM,
      speedMultiplier,
      language
    });
    res.json({ success: true, replay });
  } catch (err) {
    next(err);
  }
}

export async function getNavigationBenchmarkController(req, res, next) {
  try {
    const suite = String(req.query.suite || 'phase3').toLowerCase();
    if (suite === 'phase35' || suite === 'stress') {
      const devCount = Math.min(60, Math.max(5, Number(req.query.devCount) || 20));
      const regCount = Math.min(20, Math.max(4, Number(req.query.regCount) || 10));
      const holdoutCount = Math.min(40, Math.max(5, Number(req.query.holdoutCount) || 15));
      const stressBenchmark = runPhase35StressBenchmark({ devCount, regCount, holdoutCount });
      return res.json({ success: true, benchmark: stressBenchmark });
    }
    const lang = req.query.lang || 'en-IN';
    const benchmark = runNavigationScientificBenchmark({ language: lang });
    res.json({ success: true, benchmark });
  } catch (err) {
    next(err);
  }
}
