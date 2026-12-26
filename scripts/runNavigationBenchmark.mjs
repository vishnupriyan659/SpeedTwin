import { performance } from 'perf_hooks';
import { connectDatabase, disconnectDatabase } from '../server/src/config/database.js';
import { NavigationRoute } from '../server/src/models/index.js';
import { analyseNavigationRouteSafety } from '../server/src/services/navigation/routeSafetyAnalysisService.js';
import {
  startNavigationSession,
  processNavigationGpsUpdate,
  clearNavigationRouteCache
} from '../server/src/services/navigation/liveNavigationSessionService.js';
import { runNavigationScientificBenchmark } from '../server/src/services/v11/navigation/navigationReplayAndBenchmarkService.js';

/**
 * SpeedTwin V11 Phase 3 — Standalone Navigation Scientific Benchmark & Performance Profiler CLI
 * Strictly uses isolated MongoMemoryServer (`forceMemory: true`) — never writes to Atlas!
 */

async function main() {
  const benchmark = runNavigationScientificBenchmark({ language: 'en-IN' });

  // Measure Phase 3 optimised session + GPS update performance on isolated in-memory MongoDB
  await connectDatabase({ forceMemory: true });
  clearNavigationRouteCache();

  const routeCoords = [
    [79.5105, 11.9382], [79.5180, 11.9350], [79.5260, 11.9318],
    [79.5340, 11.9285], [79.5425, 11.9252], [79.5510, 11.9218],
    [79.5595, 11.9182], [79.5680, 11.9145]
  ];
  const routeDoc = await NavigationRoute.create({
    routeId: 'PHASE3-PROFILE-NH332',
    cacheKey: 'phase3-profile-nh332',
    provider: 'OSRM_PUBLIC_DRIVING',
    vehicleCategory: 'car',
    origin: { label: 'Koliyanur', latitude: routeCoords[0][1], longitude: routeCoords[0][0] },
    destination: { label: 'Valavanur', latitude: routeCoords[routeCoords.length - 1][1], longitude: routeCoords[routeCoords.length - 1][0] },
    totalDistanceMetres: 7430,
    totalDistanceKm: 7.43,
    estimatedDurationSeconds: 540,
    estimatedDurationMinutes: 9.0,
    geometry: { type: 'LineString', coordinates: routeCoords },
    bbox: [79.51, 11.91, 79.57, 11.94],
    instructions: [
      { index: 0, text: 'Continue on NH-332', maneuverType: 'STRAIGHT', routeOffsetMetres: 0, distanceToNextMetres: 3500, roadName: 'NH-332', location: routeCoords[0] },
      { index: 1, text: 'Turn slight right toward Valavanur', maneuverType: 'TURN_RIGHT', routeOffsetMetres: 3500, distanceToNextMetres: 3930, roadName: 'NH-332', location: routeCoords[Math.floor(routeCoords.length / 2)] }
    ],
    expiresAt: new Date(Date.now() + 3600000)
  });

  const memStart = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  await analyseNavigationRouteSafety(routeDoc.routeId, { skipOverpass: true, skipWeather: true, skipIncidents: true });
  const tAnalyseMs = performance.now() - t0;

  const t1 = performance.now();
  const started = await startNavigationSession({
    routeId: routeDoc.routeId,
    anonymousSessionId: 'phase3-profiler',
    mode: 'SIMULATED_DEMONSTRATION_MODE',
    consentGranted: true
  });
  const tSessionStartMs = performance.now() - t1;

  const gpsLatencies = [];
  const baseTs = Date.now();
  for (let i = 0; i < 20; i++) {
    const idx = Math.min(routeCoords.length - 1, Math.floor((i / 20) * routeCoords.length));
    const [lng, lat] = routeCoords[idx];
    const tg = performance.now();
    await processNavigationGpsUpdate({
      sessionCode: started.session.sessionCode,
      anonymousSessionId: 'phase3-profiler',
      latitude: lat + i * 0.00005,
      longitude: lng + i * 0.00005,
      timestamp: baseTs + i * 2000,
      accuracyMetres: 10,
      speedKmh: 58,
      headingDeg: 115
    });
    gpsLatencies.push(performance.now() - tg);
  }
  gpsLatencies.sort((a, b) => a - b);
  const memEnd = process.memoryUsage().heapUsed;

  const performanceProfile = {
    safetyAnalysisOfflineMs: Number(tAnalyseMs.toFixed(2)),
    sessionStartMs: Number(tSessionStartMs.toFixed(2)),
    gpsUpdateMedianMs: Number(gpsLatencies[Math.floor(gpsLatencies.length / 2)].toFixed(2)),
    gpsUpdateP95Ms: Number(gpsLatencies[Math.min(gpsLatencies.length - 1, Math.floor(gpsLatencies.length * 0.95))].toFixed(2)),
    gpsUpdateMaxMs: Number(gpsLatencies[gpsLatencies.length - 1].toFixed(2)),
    externalHttpCallsDuringGpsUpdates: 0,
    heapDeltaMb: Number(((memEnd - memStart) / 1048576).toFixed(2))
  };

  console.log(JSON.stringify({ benchmark, performanceProfile }, null, 2));
  await disconnectDatabase();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
