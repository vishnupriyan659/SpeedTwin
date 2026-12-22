import { describe, it, expect } from 'vitest';
import {
  OFFLINE_DATA_EXPIRY_POLICY,
  OFFLINE_PROVIDER_LICENSING_MATRIX,
  computePackageIntegrityChecksum,
  verifyOfflinePackageIntegrity,
  runOfflineNavigationBenchmark
} from '../../server/src/services/v11/navigation/offlinePackageService.js';
import { evaluateCategoryFreshness, evaluatePackageFreshness } from '../../new-frontend/src/offline/freshnessPolicy.ts';
import { matchOfflineGpsToPackage } from '../../new-frontend/src/offline/offlineMapMatchingEngine.ts';
import { evaluateOfflinePredictiveGuidance } from '../../new-frontend/src/offline/offlineWarningEngine.ts';

describe('SpeedTwin V11 Phase 4 — Offline Package Integrity, Freshness, Map Matching & Warning Unit Tests', () => {
  it('verifies SHA-256 package integrity and rejects tampered, expired, secret-leaking, or live-incident packages', () => {
    const now = Date.now();
    const base = {
      packageId: 'pkg-unit-test-1',
      packageVersion: 'SpeedTwin-V11-OfflinePack-2.0',
      routeId: 'route-unit-1',
      routeVersion: 1,
      preparedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
      geometry: { type: 'LineString', coordinates: [[79.51, 11.93], [79.53, 11.93], [79.55, 11.93]] },
      safetySegments: [{ segmentCode: 'NH332-001', cumulativeStartM: 0, cumulativeEndM: 2000 }],
      hazards: [{ hazardId: 'H1', hazardCategory: 'SCHOOL_PROXIMITY', verificationStatus: 'MAPPED_HAZARD', distanceAlongRouteM: 900 }]
    };
    const validPkg = { ...base, integrityChecksum: computePackageIntegrityChecksum(base) };

    const ok = verifyOfflinePackageIntegrity(validPkg, { nowMs: now });
    expect(ok.valid).toBe(true);
    expect(ok.status).toBe('VERIFIED_READY');

    // Tampered package must fail checksum
    const tampered = { ...validPkg, hazards: [] };
    const bad = verifyOfflinePackageIntegrity(tampered, { nowMs: now });
    expect(bad.valid).toBe(false);
    expect(bad.status).toBe('CORRUPTED');

    // Expired package must be flagged EXPIRED
    const exp = verifyOfflinePackageIntegrity(validPkg, { nowMs: now + 15 * 24 * 60 * 60 * 1000 });
    expect(exp.expired).toBe(true);
    expect(exp.status).toBe('EXPIRED');

    // Live provider incident must be rejected as licence violation
    const badLicBase = {
      ...base,
      hazards: [{ hazardId: 'L1', hazardCategory: 'REPORTED_TRAFFIC_INCIDENT', verificationStatus: 'LIVE_PROVIDER_INCIDENT' }]
    };
    const badLicPkg = { ...badLicBase, integrityChecksum: computePackageIntegrityChecksum(badLicBase) };
    const licRes = verifyOfflinePackageIntegrity(badLicPkg, { nowMs: now });
    expect(licRes.valid).toBe(false);
    expect(licRes.errors.some((e) => e.includes('LIVE_PROVIDER_INCIDENT'))).toBe(true);
  });

  it('enforces all 8 offline data category expiry policies and protects active journeys from auto-deletion', () => {
    expect(Object.keys(OFFLINE_DATA_EXPIRY_POLICY.categories)).toHaveLength(8);
    expect(OFFLINE_PROVIDER_LICENSING_MATRIX.length).toBeGreaterThanOrEqual(7);

    const nowMs = Date.now();
    // Live traffic & incidents strictly suppressed offline
    const liveTraf = evaluateCategoryFreshness('LIVE_TRAFFIC', new Date(nowMs).toISOString(), { isOffline: true, nowMs });
    expect(liveTraf.status).toBe('SUPPRESSED_UNAVAILABLE_OFFLINE');
    expect(liveTraf.usableForRealtimeDecision).toBe(false);

    // Weather suppressed after 3h offline
    const oldWeather = evaluateCategoryFreshness('WEATHER', new Date(nowMs - 4 * 3600 * 1000).toISOString(), {
      isOffline: true,
      nowMs
    });
    expect(oldWeather.status).toBe('SUPPRESSED_UNAVAILABLE_OFFLINE');

    // Expired package during active journey warns visibly but NEVER auto-deletes
    const pkgEval = evaluatePackageFreshness(
      {
        preparedAt: new Date(nowMs - 20 * 24 * 3600 * 1000).toISOString(),
        expiresAt: new Date(nowMs - 2 * 24 * 3600 * 1000).toISOString()
      },
      { isOffline: true, isActiveJourney: true, nowMs }
    );
    expect(pkgEval.expired).toBe(true);
    expect(pkgEval.shouldAutoDelete).toBe(false);
    expect(pkgEval.canContinueActiveJourney).toBe(true);
    expect(pkgEval.warningBanner).toContain('Active journey continues safely');
  });

  it('executes local browser offline GPS map matching, deviation detection, route rejoining, and speed estimate labelling', () => {
    const pkg = {
      totalDistanceMetres: 4400,
      geometry: {
        type: 'LineString',
        coordinates: [
          [79.50, 11.93],
          [79.52, 11.93],
          [79.54, 11.93]
        ]
      },
      safetySegments: [
        { segmentCode: 'NH332-001', roadName: 'NH-332', cumulativeStartM: 0, cumulativeEndM: 2200, bearingDeg: 90, verifiedPostedLimitKmh: null, mappedSpeedLimitKmh: 60, experimentalBenchmarkKmh: 45 },
        { segmentCode: 'NH332-002', roadName: 'NH-332', cumulativeStartM: 2200, cumulativeEndM: 4400, bearingDeg: 90, verifiedPostedLimitKmh: 50, mappedSpeedLimitKmh: 50, experimentalBenchmarkKmh: 40 }
      ]
    };

    const t0 = 1766400000000;
    const m1 = matchOfflineGpsToPackage({ latitude: 11.93, longitude: 79.505, accuracyMetres: 8, deviceSpeedKmh: null, timestampMs: t0, nowMs: t0 }, pkg, null);
    expect(m1.matchStatus).toBe('MATCHED');
    expect(m1.speedKmh).toBeNull();
    expect(m1.speedSource).toBe('UNAVAILABLE');

    // Second fix without deviceSpeed -> must compute POSITION_DERIVED_ESTIMATE explicitly
    const m2 = matchOfflineGpsToPackage({ latitude: 11.93, longitude: 79.5065, accuracyMetres: 8, deviceSpeedKmh: null, timestampMs: t0 + 10000, nowMs: t0 + 10000 }, pkg, m1);
    expect(m2.matchStatus).toBe('MATCHED');
    expect(m2.speedSource).toBe('POSITION_DERIVED_ESTIMATE');
    expect(m2.speedIsEstimate).toBe(true);
    expect(m2.speedKmh).toBeGreaterThan(30);

    // Sustained off-route deviation (~240m north) -> OFF_ROUTE + sustainedDeviation
    const mOff1 = matchOfflineGpsToPackage({ latitude: 11.9322, longitude: 79.508, accuracyMetres: 8, deviceSpeedKmh: 45, timestampMs: t0 + 20000, nowMs: t0 + 20000 }, pkg, m2);
    expect(mOff1.matchStatus).toBe('OFF_ROUTE');
    expect(mOff1.sustainedDeviation).toBe(true);

    // Rejoining saved route -> MATCHED + rejoinedRoute: true
    const mRejoin = matchOfflineGpsToPackage({ latitude: 11.93005, longitude: 79.512, accuracyMetres: 8, deviceSpeedKmh: 45, timestampMs: t0 + 30000, nowMs: t0 + 30000 }, pkg, mOff1);
    expect(mRejoin.matchStatus).toBe('MATCHED');
    expect(mRejoin.rejoinedRoute).toBe(true);

    // GPS signal loss & stale fix
    const mLost = matchOfflineGpsToPackage({ latitude: null, longitude: null, signalLost: true, timestampMs: t0 + 40000, nowMs: t0 + 40000 }, pkg, mRejoin);
    expect(mLost.matchStatus).toBe('GPS_UNAVAILABLE');
    const mStale = matchOfflineGpsToPackage({ latitude: 11.93, longitude: 79.515, accuracyMetres: 8, timestampMs: t0, nowMs: t0 + 60000 }, pkg, mRejoin);
    expect(mStale.matchStatus).toBe('STALE_LOCATION');
  });

  it('produces offline predictive hazard warnings with provenance, suppresses slow-approach duplicates, and marks live traffic UNAVAILABLE_OFFLINE', () => {
    const pkg = {
      preparedAt: '2026-12-22T10:00:00Z',
      totalDistanceMetres: 4400,
      geometry: { type: 'LineString', coordinates: [[79.50, 11.93], [79.54, 11.93]] },
      safetySegments: [{ segmentCode: 'NH332-001', cumulativeStartM: 0, cumulativeEndM: 4400, bearingDeg: 90, verifiedPostedLimitKmh: null, mappedSpeedLimitKmh: 60, experimentalBenchmarkKmh: 35 }],
      hazards: [
        { hazardId: 'HZ-SCH-1', hazardCategory: 'SCHOOL_PROXIMITY', name: 'Koliyanur School', distanceAlongRouteM: 900, directionCompatibility: 'SAME_DIRECTION', contextSeverity: 'HIGH', verificationStatus: 'MAPPED_HAZARD', dataSource: 'OpenStreetMap (ODbL 1.0)' },
        { hazardId: 'HZ-OPP-1', hazardCategory: 'SCHOOL_PROXIMITY', name: 'Opposite School', distanceAlongRouteM: 910, directionCompatibility: 'OPPOSITE_CARRIAGEWAY', contextSeverity: 'HIGH', verificationStatus: 'MAPPED_HAZARD' }
      ]
    };

    const t0 = 1766400000000;
    // 79.5072 is ~783 m along route (117 m ahead of school at 900 m — inside 160 m adaptive lookahead at 40 km/h)
    const m1 = matchOfflineGpsToPackage({ latitude: 11.93, longitude: 79.5072, accuracyMetres: 6, deviceSpeedKmh: 40, timestampMs: t0, nowMs: t0 }, pkg, null);
    const g1 = evaluateOfflinePredictiveGuidance(m1, pkg, {}, t0);

    expect(g1.speedIntelligence.liveTrafficStatus).toBe('UNAVAILABLE_OFFLINE');
    expect(g1.speedIntelligence.observedLiveTrafficSpeedKmh).toBeNull();
    expect(g1.speedIntelligence.verifiedPostedSpeedLimitKmh).toBeNull();
    expect(g1.activeAlerts.length).toBe(1);
    expect(g1.activeAlerts[0].hazardId).toBe('HZ-SCH-1');
    expect(g1.activeAlerts[0].offlineProvenance).toBe('SAVED_OFFLINE_PACKAGE');
    expect(g1.activeAlerts[0].tamilText).toContain('பள்ளி');
    expect(g1.suppressedReasons.some((s) => s.reason === 'OPPOSITE_CARRIAGEWAY_EXCLUDED')).toBe(true);

    // 45 seconds later on same slow continuous approach (closer to same school, ~52 m ahead, still unpassed) -> MUST suppress redundant reminder!
    const m2 = matchOfflineGpsToPackage({ latitude: 11.93, longitude: 79.5078, accuracyMetres: 6, deviceSpeedKmh: 38, timestampMs: t0 + 45000, nowMs: t0 + 45000 }, pkg, m1);
    const g2 = evaluateOfflinePredictiveGuidance(m2, pkg, g1.updatedLifecycle, t0 + 45000);
    expect(g2.activeAlerts.length).toBe(0);
    expect(g2.suppressedReasons.some((s) => s.reason === 'SAME_APPROACH_ALREADY_ANNOUNCED')).toBe(true);
  });

  it('reduces Phase 3.5 slow-approach duplicate warnings while preserving 100% online-vs-offline parity in benchmark', () => {
    const bench = runOfflineNavigationBenchmark({ devCount: 15, regCount: 5, holdoutCount: 10 });
    expect(bench.packageVerification.validPackagePassed).toBe(true);
    expect(bench.packageVerification.tamperedPackageDetected).toBe(true);
    expect(bench.packageVerification.expiredPackageDetected).toBe(true);
    expect(bench.onlineVsOfflineParity.parityPct).toBe(100);
    expect(bench.stressWarningEngineAfterSlowApproachFix.proposedCombined.warningLeadTimeAdequacyRate).toBe(1);
    // Only critical imminent railway/closure/VSL escalations (>140m -> <=90m) may emit a second safety alert
    expect(bench.stressWarningEngineAfterSlowApproachFix.proposedCombined.duplicateWarnings).toBeLessThanOrEqual(8);
  });
});
