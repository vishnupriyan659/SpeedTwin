/**
 * SpeedTwin V11 — Phase 4: Local Browser-Side Offline Predictive Hazard Warning
 * & Strict 6-Category Offline Speed Intelligence Engine.
 *
 * Ports Phase 3.5 Adaptive Hazard Lookahead + Multi-Hazard Prioritisation +
 * Phase 4 Slow-Approach Re-Alert Reduction directly into the browser:
 *  - ZERO external HTTP calls
 *  - Strict 6-category speed separation (never fabricates legal limits; live traffic &
 *    live incidents strictly marked UNAVAILABLE offline)
 *  - Every offline alert includes hazardId, hazardType, dataSource, savedAt,
 *    evidenceStatus, routePositionM, alertReason, and offlineProvenance
 */

import { OfflineMatchResult } from './offlineMapMatchingEngine';

export interface OfflineHazardRecord {
  hazardId: string;
  hazardCategory: string;
  name: string;
  distanceAlongRouteM: number;
  entryDistanceM?: number;
  exitDistanceM?: number;
  coordinates?: [number, number] | null;
  directionCompatibility?: string;
  contextSeverity?: string;
  verificationStatus?: string;
  dataSource?: string;
  confidence?: number;
  verifiedTargetLimitKmh?: number | null;
  savedAt?: string;
}

export interface OfflineAlertEvent {
  alertId: string;
  hazardId: string;
  hazardType: string;
  severity: string;
  priority: number;
  distanceAheadM: number;
  estimatedTimeToHazardSec: number | null;
  routePositionM: number;
  dataSource: string;
  savedAt: string;
  evidenceStatus: string;
  alertReason: string;
  offlineProvenance: 'SAVED_OFFLINE_PACKAGE';
  englishText: string;
  tamilText: string;
}

export interface OfflineSpeedIntelligence {
  currentDeviceGpsSpeedKmh: number | null;
  currentDeviceGpsSpeedSource: string;
  verifiedPostedSpeedLimitKmh: number | null;
  mappedOsmSpeedLimitKmh: number | null;
  observedLiveTrafficSpeedKmh: null;
  liveTrafficStatus: 'UNAVAILABLE_OFFLINE';
  predictedOperatingSpeedKmh: null;
  experimentalSafetyBenchmarkKmh: number | null;
  currentIncidentsStatus: 'UNAVAILABLE_OFFLINE';
  currentWeatherStatus: 'UNAVAILABLE_OFFLINE';
  cautionMessage: string;
  legalDisclaimer: string;
}

export interface OfflineGuidanceOutput {
  upcomingHazards: Array<OfflineHazardRecord & { distanceAheadM: number; requiredLookAheadM: number; tthSec: number | null }>;
  activeAlerts: OfflineAlertEvent[];
  suppressedReasons: Array<{ hazardId: string; reason: string }>;
  updatedLifecycle: Record<string, { lastEmittedMs: number; lastDistanceAheadM: number; state: string }>;
  speedIntelligence: OfflineSpeedIntelligence;
  offlineStatusBanner: { en: string; ta: string };
}

const HAZARD_DECEL_PROFILE: Record<string, { mode: 'FULL_STOP' | 'RELATIVE'; retention?: number; bufferM: number; priority: number; critical?: boolean }> = {
  RAILWAY_CROSSING: { mode: 'FULL_STOP', bufferM: 55, priority: 95, critical: true },
  ROAD_CLOSURE: { mode: 'FULL_STOP', bufferM: 60, priority: 96, critical: true },
  VERIFIED_SPEED_LIMIT_TRANSITION: { mode: 'RELATIVE', retention: 0.55, bufferM: 45, priority: 92, critical: true },
  SCHOOL_CROSSING: { mode: 'FULL_STOP', bufferM: 50, priority: 90, critical: true },
  PEDESTRIAN_CROSSING: { mode: 'FULL_STOP', bufferM: 45, priority: 82 },
  SCHOOL_PROXIMITY: { mode: 'RELATIVE', retention: 0.55, bufferM: 45, priority: 80 },
  HOSPITAL_ENTRANCE: { mode: 'RELATIVE', retention: 0.6, bufferM: 40, priority: 76 },
  SHARP_CURVE_CANDIDATE: { mode: 'RELATIVE', retention: 0.55, bufferM: 45, priority: 78 },
  MAJOR_JUNCTION: { mode: 'RELATIVE', retention: 0.5, bufferM: 50, priority: 75 },
  SPEED_BREAKER: { mode: 'RELATIVE', retention: 0.5, bufferM: 35, priority: 68 },
  ROUNDABOUT: { mode: 'RELATIVE', retention: 0.55, bufferM: 40, priority: 70 },
  VILLAGE_ENTRANCE: { mode: 'RELATIVE', retention: 0.6, bufferM: 45, priority: 72 },
  BUS_STOP: { mode: 'RELATIVE', retention: 0.7, bufferM: 25, priority: 55 },
};

const DEFAULT_TEMPLATES: Record<string, { en: string; ta: string }> = {
  SCHOOL_PROXIMITY: {
    en: 'School area ahead. Watch for pedestrians.',
    ta: 'முன்னால் பள்ளிப் பகுதி உள்ளது. பாதசாரிகளைக் கவனிக்கவும்.',
  },
  SCHOOL_CROSSING: {
    en: 'School crossing ahead. Slow down and watch for children.',
    ta: 'முன்னால் பள்ளி பாதசாரி கடவு உள்ளது. வேகத்தைக் குறைத்து கவனமாகச் செல்லவும்.',
  },
  SHARP_CURVE_CANDIDATE: {
    en: 'Sharp curve ahead.',
    ta: 'முன்னால் கூர்மையான வளைவு உள்ளது.',
  },
  VILLAGE_ENTRANCE: {
    en: 'Village entrance ahead.',
    ta: 'முன்னால் கிராம நுழைவுப் பகுதி உள்ளது.',
  },
  MAJOR_JUNCTION: {
    en: 'Major rural junction ahead. Watch for crossing traffic.',
    ta: 'முன்னால் முக்கிய சந்திப்பு உள்ளது. குறுக்கே வரும் வாகனங்களைக் கவனிக்கவும்.',
  },
  PEDESTRIAN_CROSSING: {
    en: 'Pedestrian crossing ahead. Be prepared to yield.',
    ta: 'முன்னால் பாதசாரி கடவு உள்ளது. கவனமாகச் செல்லவும்.',
  },
  SPEED_BREAKER: {
    en: 'Speed breaker ahead. Reduce speed gradually.',
    ta: 'முன்னால் வேகத்தடை உள்ளது. வேகத்தைக் குறைக்கவும்.',
  },
  BUS_STOP: {
    en: 'Bus stop ahead. Watch for stopping buses and pedestrians.',
    ta: 'முன்னால் பேருந்து நிறுத்தம் உள்ளது. கவனமாகச் செல்லவும்.',
  },
  ROUNDABOUT: {
    en: 'Roundabout ahead. Yield to circulating traffic.',
    ta: 'முன்னால் ரவுண்டானா உள்ளது. கவனமாகச் செல்லவும்.',
  },
  RAILWAY_CROSSING: {
    en: 'Railway level crossing ahead. Be prepared to stop.',
    ta: 'முன்னால் ரயில்வே கடவு உள்ளது. நிறுத்தத் தயாராக இருங்கள்.',
  },
  VERIFIED_SPEED_LIMIT_TRANSITION: {
    en: 'Lower verified posted speed limit ahead.',
    ta: 'முன்னால் குறைந்த சரிபார்க்கப்பட்ட வேக வரம்பு உள்ளது.',
  },
};

function computeAdaptiveLookAheadM(
  category: string,
  speedKmh: number | null,
  gpsSamplingSec: number | null
): number {
  const prof = HAZARD_DECEL_PROFILE[category] || { mode: 'RELATIVE', retention: 0.6, bufferM: 40, priority: 65 };
  const v0 = Math.max(5, (speedKmh ?? 50) / 3.6); // m/s
  const tReact = 2.5; // IRC:73-1980
  const tProc = 2.0; // TTS & UI processing margin
  const tGps = 0.75 * Math.min(10, Math.max(0.5, gpsSamplingSec ?? 1.5));
  const decel = 1.8; // m/s^2 comfortable passenger car deceleration
  const vTarget = prof.mode === 'FULL_STOP' ? 0 : v0 * (prof.retention ?? 0.6);
  const dDecel = Math.max(0, (v0 * v0 - vTarget * vTarget) / (2 * decel));
  const rawM = v0 * (tReact + tProc + tGps) + dDecel + prof.bufferM;
  const maxByTth = v0 * (prof.critical ? 28 : 24);
  return Math.round(Math.max(160, Math.min(750, rawM, Math.max(220, maxByTth))));
}

export function evaluateOfflinePredictiveGuidance(
  match: OfflineMatchResult,
  pkg: {
    preparedAt?: string;
    downloadedAt?: string;
    hazards?: OfflineHazardRecord[];
    safetySegments?: Array<Record<string, any>>;
    guidanceTemplates?: Record<string, { en: string; ta: string }>;
  },
  lifecycleMap: Record<string, { lastEmittedMs: number; lastDistanceAheadM: number; state: string }> = {},
  nowMs = Date.now()
): OfflineGuidanceOutput {
  const lifecycle = { ...lifecycleMap };
  const savedAt = pkg.preparedAt || pkg.downloadedAt || new Date(nowMs).toISOString();
  const activeSeg =
    match.matchedSegmentIndex != null && pkg.safetySegments
      ? pkg.safetySegments[match.matchedSegmentIndex] || null
      : null;

  const speedIntelligence: OfflineSpeedIntelligence = {
    currentDeviceGpsSpeedKmh: match.speedKmh,
    currentDeviceGpsSpeedSource: match.speedSource,
    verifiedPostedSpeedLimitKmh: activeSeg?.verifiedPostedLimitKmh ?? null,
    mappedOsmSpeedLimitKmh: activeSeg?.mappedSpeedLimitKmh ?? null,
    observedLiveTrafficSpeedKmh: null,
    liveTrafficStatus: 'UNAVAILABLE_OFFLINE',
    predictedOperatingSpeedKmh: null,
    experimentalSafetyBenchmarkKmh: activeSeg?.experimentalBenchmarkKmh ?? null,
    currentIncidentsStatus: 'UNAVAILABLE_OFFLINE',
    currentWeatherStatus: 'UNAVAILABLE_OFFLINE',
    cautionMessage:
      match.matchStatus === 'OFF_ROUTE' && match.sustainedDeviation
        ? 'Off saved route. Obsolete route guidance halted; reconnect to calculate a new route.'
        : activeSeg?.verifiedPostedLimitKmh != null
          ? `Saved verified limit: ${activeSeg.verifiedPostedLimitKmh} km/h. Live traffic unavailable offline.`
          : 'No field-verified legal speed limit saved for this segment. Follow physical road signage.',
    legalDisclaimer:
      'Experimental offline research guidance from saved route data — NOT a substitute for official road signs or traffic law.',
  };

  // Suppress obsolete hazard alerts when GPS is unavailable, stale, uncertain, or sustained off-route
  if (match.matchStatus !== 'MATCHED') {
    const offBanner =
      match.matchStatus === 'OFF_ROUTE' && match.sustainedDeviation
        ? {
            en: 'You have left the saved route. Internet connection is required to calculate a new route.',
            ta: 'சேமிக்கப்பட்ட பாதையிலிருந்து விலகிவிட்டீர்கள். புதிய பாதை கணக்கிட இணைய இணைப்பு தேவை.',
          }
        : {
            en: 'Internet connection unavailable. Saved route guidance is waiting for reliable GPS.',
            ta: 'இணைய இணைப்பு இல்லை. நம்பகமான GPS சமிக்ஞைக்காக காத்திருக்கிறது.',
          };
    return {
      upcomingHazards: [],
      activeAlerts: [],
      suppressedReasons: [{ hazardId: 'ALL', reason: `MATCH_STATUS_${match.matchStatus}` }],
      updatedLifecycle: lifecycle,
      speedIntelligence,
      offlineStatusBanner: offBanner,
    };
  }

  const upcomingHazards: Array<OfflineHazardRecord & { distanceAheadM: number; requiredLookAheadM: number; tthSec: number | null }> = [];
  const suppressedReasons: Array<{ hazardId: string; reason: string }> = [];

  for (const h of pkg.hazards || []) {
    if (h.directionCompatibility === 'OPPOSITE_CARRIAGEWAY') {
      suppressedReasons.push({ hazardId: h.hazardId, reason: 'OPPOSITE_CARRIAGEWAY_EXCLUDED' });
      continue;
    }
    const distAheadM = Math.round(Number(h.distanceAlongRouteM) - match.distanceAlongRouteM);
    if (distAheadM < -25) {
      // Mark passed hazard cleanly so it disappears and cannot re-fire
      if (lifecycle[h.hazardId]) {
        lifecycle[h.hazardId] = { ...lifecycle[h.hazardId], state: 'PASSED' };
      }
      continue;
    }
    if (distAheadM < 0) continue;

    const reqLookAhead = computeAdaptiveLookAheadM(h.hazardCategory, match.speedKmh, match.gpsSamplingIntervalSec);
    if (distAheadM <= reqLookAhead) {
      const speedMs = match.speedKmh && match.speedKmh > 1 ? match.speedKmh / 3.6 : null;
      const tthSec = speedMs ? Number((distAheadM / speedMs).toFixed(1)) : null;
      upcomingHazards.push({
        ...h,
        distanceAheadM: distAheadM,
        requiredLookAheadM: reqLookAhead,
        tthSec,
      });
    }
  }

  upcomingHazards.sort((a, b) => a.distanceAheadM - b.distanceAheadM);

  // Prioritise & apply Phase 4 continuous-approach duplicate suppression
  const templates = { ...DEFAULT_TEMPLATES, ...(pkg.guidanceTemplates || {}) };
  const activeAlerts: OfflineAlertEvent[] = [];
  const prioritized = [...upcomingHazards].sort((a, b) => {
    const pA = HAZARD_DECEL_PROFILE[a.hazardCategory]?.priority ?? 65;
    const pB = HAZARD_DECEL_PROFILE[b.hazardCategory]?.priority ?? 65;
    return pB - pA || a.distanceAheadM - b.distanceAheadM;
  });

  for (const h of prioritized) {
    const prev = lifecycle[h.hazardId];
    const prof = HAZARD_DECEL_PROFILE[h.hazardCategory] || { priority: 65, critical: false };
    if (prev && prev.state === 'EMITTED') {
      const elapsed = nowMs - prev.lastEmittedMs;
      const imminentCritical =
        Boolean(prof.critical) && prev.lastDistanceAheadM > 140 && h.distanceAheadM <= 90 && elapsed > 8000;
      const sameContinuousApproach = h.distanceAheadM <= prev.lastDistanceAheadM + 120 && elapsed < 120000;
      if ((elapsed < 35000 || sameContinuousApproach) && !imminentCritical) {
        suppressedReasons.push({
          hazardId: h.hazardId,
          reason: sameContinuousApproach ? 'SAME_APPROACH_ALREADY_ANNOUNCED' : 'COOLDOWN_ACTIVE',
        });
        continue;
      }
    }

    if (activeAlerts.length >= 2) {
      suppressedReasons.push({ hazardId: h.hazardId, reason: 'ACTIVE_ALERT_QUEUE_CAP_2' });
      continue;
    }

    const tmpl = templates[h.hazardCategory] || {
      en: `${h.name || 'Road hazard'} ahead. Proceed with caution.`,
      ta: 'முன்னால் சாலை அபாயம் உள்ளது. கவனமாகச் செல்லவும்.',
    };

    lifecycle[h.hazardId] = {
      lastEmittedMs: nowMs,
      lastDistanceAheadM: h.distanceAheadM,
      state: 'EMITTED',
    };

    activeAlerts.push({
      alertId: `OFFLINE-${h.hazardId}`,
      hazardId: h.hazardId,
      hazardType: h.hazardCategory,
      severity: h.contextSeverity || 'MEDIUM',
      priority: prof.priority,
      distanceAheadM: h.distanceAheadM,
      estimatedTimeToHazardSec: h.tthSec,
      routePositionM: Math.round(Number(h.distanceAlongRouteM)),
      dataSource: h.dataSource || 'OpenStreetMap (ODbL 1.0)',
      savedAt: h.savedAt || savedAt,
      evidenceStatus: h.verificationStatus || 'MAPPED_HAZARD',
      alertReason: `Saved ${h.hazardCategory.toLowerCase().replace(/_/g, ' ')} at ${h.distanceAheadM}m ahead (adaptive lookahead ${h.requiredLookAheadM}m).`,
      offlineProvenance: 'SAVED_OFFLINE_PACKAGE',
      englishText: `${tmpl.en} (${h.distanceAheadM} m)`,
      tamilText: `${tmpl.ta} (${h.distanceAheadM} மீ)`,
    });
  }

  return {
    upcomingHazards: upcomingHazards.slice(0, 6),
    activeAlerts,
    suppressedReasons,
    updatedLifecycle: lifecycle,
    speedIntelligence,
    offlineStatusBanner: {
      en: 'Internet connection unavailable. Saved route guidance is active.',
      ta: 'இணைய இணைப்பு இல்லை. சேமிக்கப்பட்ட வழிகாட்டுதல் செயல்படுகிறது.',
    },
  };
}
