import { clamp, roundTo } from '../../../utils/stats.js';
import { calculateStoppingSightDistance } from '../../v9/nightSightService.js';
import { MATCH_STATUS, GPS_QUALITY_STATE } from './predictiveMapMatchingService.js';
import { TRAFFIC_FRESHNESS_STATE } from './trafficFreshnessService.js';

/**
 * SpeedTwin V11 — Phase 3.5:
 *  - Versioned Adaptive Hazard Lookahead Engine (IRC:73-1980, IRC:67-2022, AASHTO Green Book 2018)
 *  - Predictive Hazard Anticipation Engine (19 categories, per-hazard adaptive horizon, direction-aware)
 *  - Multi-Hazard Prioritisation, Critical Precedence & Alert Fatigue Metrics
 *  - Separate 7-Concept Safety Data Quality & Uncalibrated Heuristic Confidence Model
 *  - Bilingual English & Tamil Structured Voice Guidance Events
 */

export const ADAPTIVE_WARNING_CONFIG = {
  configVersion: 'speedtwin-v11-phase35-adaptive-1.0.0',
  references: [
    'IRC:73-1980 (Geometric Design Standards for Rural Highways — Stopping Sight Distance & Reaction Time 2.5 s)',
    'IRC:67-2022 (Code of Practice for Road Signs — Advance Warning Sign Placement)',
    'AASHTO Policy on Geometric Design of Highways and Streets (2018 — Comfortable Deceleration & SSD)'
  ],
  reactionTimeSec: {
    DAYTIME: 2.5,
    TWILIGHT: 2.7,
    NIGHTTIME: 2.7
  },
  processingAndVoiceLatencySec: 2.0,
  gpsSamplingCoverageFactor: 0.75,
  defaultGpsSamplingIntervalSec: 1.5,
  comfortableDecelMs2: {
    car: 1.8,
    motorcycle: 1.7,
    bus: 1.35,
    truck: 1.25
  },
  wetDecelMultiplier: 0.78,
  maxAdvanceWarningDistanceM: 750,
  minAdvanceWarningDistanceM: 160,
  maxAdvanceTimeToHazardSec: {
    CRITICAL: 28,
    HIGH: 25,
    MEDIUM: 22,
    INFO: 16
  },
  // Relative target speed fractions used ONLY for advance-warning deceleration distance computation
  // (NEVER emitted to drivers as legal speed limits or hardcoded speed rules!)
  hazardDecelProfile: {
    RAILWAY_CROSSING: { mode: 'FULL_STOP_SSD', extraBufferM: 55, tier: 'CRITICAL' },
    ROAD_CLOSURE: { mode: 'FULL_STOP_SSD', extraBufferM: 60, tier: 'CRITICAL' },
    PEDESTRIAN_CROSSING: { mode: 'FULL_STOP_SSD', extraBufferM: 45, tier: 'HIGH' },
    SCHOOL_CROSSING: { mode: 'FULL_STOP_SSD', extraBufferM: 50, tier: 'CRITICAL' },
    VERIFIED_SPEED_LIMIT_TRANSITION: { mode: 'TARGET_LIMIT_DECEL', extraBufferM: 40, tier: 'CRITICAL' },
    SCHOOL_PROXIMITY: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.55, extraBufferM: 45, tier: 'HIGH' },
    HOSPITAL_ENTRANCE: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.60, extraBufferM: 40, tier: 'HIGH' },
    SHARP_CURVE_CANDIDATE: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.55, extraBufferM: 45, tier: 'HIGH' },
    MAJOR_JUNCTION: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.50, extraBufferM: 50, tier: 'HIGH' },
    ROADWORKS: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.50, extraBufferM: 50, tier: 'HIGH' },
    REPORTED_TRAFFIC_INCIDENT: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.50, extraBufferM: 50, tier: 'HIGH' },
    ROUNDABOUT: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.55, extraBufferM: 40, tier: 'MEDIUM' },
    VILLAGE_ENTRANCE: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.60, extraBufferM: 45, tier: 'MEDIUM' },
    RESIDENTIAL_AREA: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.65, extraBufferM: 35, tier: 'MEDIUM' },
    SPEED_BREAKER: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.50, extraBufferM: 35, tier: 'MEDIUM' },
    NARROW_ROAD: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.65, extraBufferM: 35, tier: 'MEDIUM' },
    BRIDGE: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.70, extraBufferM: 30, tier: 'MEDIUM' },
    BUS_STOP: { mode: 'RELATIVE_REDUCTION', speedRetentionRatio: 0.70, extraBufferM: 25, tier: 'INFO' },
    POOR_VISIBILITY_CONDITION: { mode: 'FULL_STOP_SSD', extraBufferM: 40, tier: 'HIGH' }
  }
};

export const HAZARD_PROVENANCE = {
  MAPPED_HAZARD: 'MAPPED_HAZARD',
  FIELD_VERIFIED_HAZARD: 'FIELD_VERIFIED_HAZARD',
  LIVE_PROVIDER_INCIDENT: 'LIVE_PROVIDER_INCIDENT',
  USER_REPORTED_HAZARD: 'USER_REPORTED_HAZARD',
  MODEL_DERIVED_HAZARD: 'MODEL_DERIVED_HAZARD',
  SIMULATED_HAZARD: 'SIMULATED_HAZARD'
};

export const SUPPORTED_HAZARD_CATEGORIES = [
  'SCHOOL_PROXIMITY',
  'SCHOOL_CROSSING',
  'VILLAGE_ENTRANCE',
  'RESIDENTIAL_AREA',
  'PEDESTRIAN_CROSSING',
  'SHARP_CURVE_CANDIDATE',
  'MAJOR_JUNCTION',
  'BUS_STOP',
  'HOSPITAL_ENTRANCE',
  'SPEED_BREAKER',
  'ROUNDABOUT',
  'NARROW_ROAD',
  'BRIDGE',
  'ROADWORKS',
  'ROAD_CLOSURE',
  'RAILWAY_CROSSING',
  'POOR_VISIBILITY_CONDITION',
  'REPORTED_TRAFFIC_INCIDENT',
  'VERIFIED_SPEED_LIMIT_TRANSITION'
];

// Normalize legacy V10 hazard type names to V11 Phase 3 canonical categories
export function canonicaliseHazardCategory(rawType) {
  const map = {
    SCHOOL_ZONE: 'SCHOOL_PROXIMITY',
    HOSPITAL_ZONE: 'HOSPITAL_ENTRANCE',
    VILLAGE_SETTLEMENT: 'VILLAGE_ENTRANCE',
    SHARP_CURVE: 'SHARP_CURVE_CANDIDATE',
    ROUTE_JUNCTION_TURN: 'MAJOR_JUNCTION',
    TRAFFIC_SIGNAL: 'MAJOR_JUNCTION',
    REPORTED_INCIDENT: 'REPORTED_TRAFFIC_INCIDENT',
    NIGHTTIME_CAUTION: 'POOR_VISIBILITY_CONDITION',
    WEATHER_CAUTION: 'POOR_VISIBILITY_CONDITION'
  };
  return map[rawType] || rawType || 'MAJOR_JUNCTION';
}

export const VOICE_TEMPLATES = {
  SCHOOL_PROXIMITY: {
    messageId: 'MSG_SCHOOL_PROXIMITY',
    en: 'School area ahead. Watch for pedestrians.',
    ta: 'முன்னால் பள்ளிப் பகுதி உள்ளது. பாதசாரிகளைக் கவனிக்கவும்.'
  },
  SCHOOL_CROSSING: {
    messageId: 'MSG_SCHOOL_CROSSING',
    en: 'School crossing ahead. Slow down and watch for children.',
    ta: 'முன்னால் பள்ளி கடப்பு உள்ளது. மெதுவாகச் சென்று குழந்தைகளைக் கவனிக்கவும்.'
  },
  VILLAGE_ENTRANCE: {
    messageId: 'MSG_VILLAGE_ENTRANCE',
    en: 'Village entrance ahead.',
    ta: 'முன்னால் கிராம நுழைவுப் பகுதி உள்ளது.'
  },
  RESIDENTIAL_AREA: {
    messageId: 'MSG_RESIDENTIAL_AREA',
    en: 'Residential area ahead. Watch for local traffic.',
    ta: 'முன்னால் குடியிருப்புப் பகுதி உள்ளது. உள்ளூர் போக்குவரத்தைக் கவனிக்கவும்.'
  },
  PEDESTRIAN_CROSSING: {
    messageId: 'MSG_PEDESTRIAN_CROSSING',
    en: 'Pedestrian crossing ahead. Be ready to yield.',
    ta: 'முன்னால் பாதசாரி கடப்பு உள்ளது. வழிவிடத் தயாராக இருங்கள்.'
  },
  SHARP_CURVE_CANDIDATE: {
    messageId: 'MSG_SHARP_CURVE',
    en: 'Sharp curve ahead. Proceed with caution.',
    ta: 'முன்னால் கூர்மையான வளைவு உள்ளது. கவனமாகச் செல்லவும்.'
  },
  MAJOR_JUNCTION: {
    messageId: 'MSG_MAJOR_JUNCTION',
    en: 'Major junction ahead. Watch for merging vehicles.',
    ta: 'முன்னால் முக்கிய சாலை சந்திப்பு உள்ளது. வரும் வாகனங்களைக் கவனிக்கவும்.'
  },
  BUS_STOP: {
    messageId: 'MSG_BUS_STOP',
    en: 'Bus stop ahead. Watch for boarding passengers.',
    ta: 'முன்னால் பேருந்து நிறுத்தம் உள்ளது. பயணிகளைக் கவனிக்கவும்.'
  },
  HOSPITAL_ENTRANCE: {
    messageId: 'MSG_HOSPITAL_ENTRANCE',
    en: 'Hospital area ahead. Proceed quietly with caution.',
    ta: 'முன்னால் மருத்துவமனை பகுதி உள்ளது. கவனமாகச் செல்லவும்.'
  },
  SPEED_BREAKER: {
    messageId: 'MSG_SPEED_BREAKER',
    en: 'Speed breaker ahead. Reduce speed.',
    ta: 'முன்னால் வேகத்தடை உள்ளது. வேகத்தைக் குறைக்கவும்.'
  },
  ROUNDABOUT: {
    messageId: 'MSG_ROUNDABOUT',
    en: 'Roundabout ahead. Yield to traffic inside.',
    ta: 'முன்னால் ரவுண்டானா உள்ளது. உள்ளே உள்ள வாகனங்களுக்கு வழிவிடவும்.'
  },
  NARROW_ROAD: {
    messageId: 'MSG_NARROW_ROAD',
    en: 'Narrow road ahead. Watch oncoming traffic.',
    ta: 'முன்னால் குறுகிய சாலை உள்ளது. எதிர் வாகனங்களைக் கவனிக்கவும்.'
  },
  BRIDGE: {
    messageId: 'MSG_BRIDGE',
    en: 'Bridge approach ahead. Keep within your lane.',
    ta: 'முன்னால் பாலம் உள்ளது. உங்கள் பாதையில் கவனமாகச் செல்லவும்.'
  },
  ROADWORKS: {
    messageId: 'MSG_ROADWORKS',
    en: 'Roadworks reported ahead. Reduce speed.',
    ta: 'முன்னால் சாலைப் பணி நடைபெறுகிறது. வேகத்தைக் குறைக்கவும்.'
  },
  ROAD_CLOSURE: {
    messageId: 'MSG_ROAD_CLOSURE',
    en: 'Road closure reported ahead. Prepare to reroute.',
    ta: 'முன்னால் சாலை மூடப்பட்டுள்ளது. மாற்றுப் பாதையைப் பின்பற்றவும்.'
  },
  RAILWAY_CROSSING: {
    messageId: 'MSG_RAILWAY_CROSSING',
    en: 'Railway crossing ahead. Slow down and check both sides.',
    ta: 'முன்னால் ரயில்வே கடவுப்பாதை உள்ளது. மெதுவாகச் சென்று இருபுறமும் கவனிக்கவும்.'
  },
  POOR_VISIBILITY_CONDITION: {
    messageId: 'MSG_POOR_VISIBILITY',
    en: 'Reduced visibility conditions. Drive within stopping distance.',
    ta: 'பார்வைத் தூரம் குறைவாக உள்ளது. நிறுத்தும் தூரத்திற்குள் கவனமாகச் செல்லவும்.'
  },
  REPORTED_TRAFFIC_INCIDENT: {
    messageId: 'MSG_TRAFFIC_INCIDENT',
    en: 'Traffic incident reported ahead. Proceed carefully.',
    ta: 'முன்னால் போக்குவரத்து இடையூறு அறிவிக்கப்பட்டுள்ளது. கவனமாகச் செல்லவும்.'
  },
  VERIFIED_SPEED_LIMIT_TRANSITION: {
    messageId: 'MSG_SPEED_LIMIT_CHANGE',
    en: 'Speed limit changes ahead. Follow posted signs.',
    ta: 'முன்னால் வேக வரம்பு மாறுகிறது. சாலைப் பலகைகளைப் பின்பற்றவும்.'
  },
  GROUPED_HAZARDS: {
    messageId: 'MSG_GROUPED_HAZARDS',
    en: 'Multiple road hazards ahead. Proceed with extra caution.',
    ta: 'முன்னால் பல சாலை அபாயங்கள் உள்ளன. மிகுந்த கவனத்துடன் செல்லவும்.'
  },
  LOW_GPS_DATA_QUALITY: {
    messageId: 'MSG_LOW_GPS_QUALITY',
    en: 'GPS accuracy is low. Follow physical roadside signs.',
    ta: 'ஜி.பி.எஸ் துல்லியம் குறைவாக உள்ளது. சாலைப் பலகைகளைப் பின்பற்றவும்.'
  },
  GPS_UNAVAILABLE: {
    messageId: 'MSG_GPS_UNAVAILABLE',
    en: 'GPS signal unavailable. Navigation alerts paused.',
    ta: 'ஜி.பி.எஸ் சிக்னல் கிடைக்கவில்லை. வழிகாட்டல் எச்சரிக்கைகள் நிறுத்தப்பட்டுள்ளன.'
  }
};

const WARNING_CATEGORY_PRIORITY = {
  GPS_UNAVAILABLE_NOTIFICATION: 100,
  VERIFIED_REGULATORY_REMINDER: 90,
  NAVIGATION_INSTRUCTION: 85,
  APPROACHING_HAZARD: 75,
  DATA_QUALITY_WARNING: 65,
  ADVANCE_CAUTION: 55,
  INFORMATIONAL: 30
};

/**
 * Phase 3.5 Adaptive Hazard Lookahead & Kinematic Transition Calculator.
 * Explicitly separates:
 *  - perceptionReactionDistanceM (v0 * t_r)
 *  - decelerationDistanceM (comfortable deceleration or full-stop braking)
 *  - stoppingSightDistanceM (IRC:73 / AASHTO level or verified-gradient SSD)
 *  - availableSightDistanceM (null unless independently surveyed — never equated to atmospheric visibility!)
 *  - gpsSamplingCompensationM (0.75 * v0 * dt_gps)
 *  - processingLatencyDistanceM (v0 * t_proc)
 *  - recommendedAdvanceWarningM (capped by upper distance AND upper time-to-hazard to avoid premature spam)
 */
export function computePredictiveSpeedTransition({
  currentSpeedKmh = null,
  targetReferenceSpeedKmh = null,
  targetReferenceSource = null,
  hazardCategory = null,
  vehicleCategory = 'car',
  surfaceCondition = 'DRY_ASPHALT',
  verifiedGradientPct = null,
  verifiedAvailableSightDistanceM = null,
  gpsAccuracyMetres = 12,
  gpsSamplingIntervalSec = ADAPTIVE_WARNING_CONFIG.defaultGpsSamplingIntervalSec,
  processingLatencySec = ADAPTIVE_WARNING_CONFIG.processingAndVoiceLatencySec,
  daylightCondition = 'DAYTIME',
  weather = null,
  config = ADAPTIVE_WARNING_CONFIG
} = {}) {
  const cfg = { ...ADAPTIVE_WARNING_CONFIG, ...(config || {}) };
  const vKmh = currentSpeedKmh != null && Number.isFinite(Number(currentSpeedKmh)) ? Number(currentSpeedKmh) : null;
  const vTarget = targetReferenceSpeedKmh != null && Number.isFinite(Number(targetReferenceSpeedKmh)) ? Number(targetReferenceSpeedKmh) : null;

  const vehKey = String(vehicleCategory || 'car').toLowerCase();
  const wetFactor = surfaceCondition === 'WET_ASPHALT' || weather?.rainMm > 0.3 ? cfg.wetDecelMultiplier : 1.0;
  const comfDecelMs2 = roundTo((cfg.comfortableDecelMs2[vehKey] || 1.8) * wetFactor, 2);
  const reactionTimeSec = cfg.reactionTimeSec[daylightCondition] ?? 2.5;
  const dtGps = clamp(Number(gpsSamplingIntervalSec) || cfg.defaultGpsSamplingIntervalSec, 0.5, 10.0);
  const tProc = clamp(Number(processingLatencySec) || cfg.processingAndVoiceLatencySec, 0, 5.0);

  if (vKmh == null || vKmh < 5) {
    return {
      configVersion: cfg.configVersion,
      calculationMethod: 'QUALITATIVE_MIN_PREVIEW_SPEED_UNAVAILABLE',
      numericTransitionComputed: false,
      recommendedAdvanceWarningM: 250,
      estimatedLeadTimeSec: null,
      perceptionReactionDistanceM: null,
      decelerationDistanceM: null,
      stoppingSightDistanceM: null,
      availableSightDistanceM: verifiedAvailableSightDistanceM ?? null,
      gpsSamplingCompensationM: 0,
      processingLatencyDistanceM: 0,
      gpsUncertaintyBufferM: Math.round(clamp((Number(gpsAccuracyMetres) || 15) * 1.5, 15, 80)),
      speedDeltaKmh: null,
      assumptions: {
        reactionTimeSec,
        comfortableDecelMs2: comfDecelMs2,
        gpsSamplingIntervalSec: dtGps,
        processingLatencySec: tProc,
        vehicleCategory: vehKey,
        surfaceCondition,
        verifiedGradientPct: verifiedGradientPct ?? null,
        gradientUsed: false
      },
      validationStatus: 'EXPERIMENTAL_ENGINEERING_ESTIMATE_UNVALIDATED',
      reason: 'Vehicle speed unavailable or stationary; using qualitative minimum advance preview distance (250m).'
    };
  }

  const v0 = vKmh / 3.6;
  const reactionM = roundTo(v0 * reactionTimeSec, 1);

  const ssd = calculateStoppingSightDistance({
    speedKmh: vKmh,
    reactionTimeSec,
    surfaceCondition: wetFactor < 1 ? 'WET_ASPHALT' : surfaceCondition
  });
  let ssdAdjustedM = ssd.totalStoppingDistanceM;
  if (verifiedGradientPct != null && Number.isFinite(Number(verifiedGradientPct))) {
    const f = ssd.assumptions.frictionCoefficient;
    const gTerm = Math.max(0.12, f + Number(verifiedGradientPct) / 100);
    ssdAdjustedM = roundTo(reactionM + (v0 * v0) / (2 * 9.81 * gTerm), 1);
  }

  const canonicalCat = hazardCategory ? canonicaliseHazardCategory(hazardCategory) : null;
  const profile = (canonicalCat && cfg.hazardDecelProfile[canonicalCat]) || {
    mode: 'RELATIVE_REDUCTION',
    speedRetentionRatio: 0.60,
    extraBufferM: 35,
    tier: 'MEDIUM'
  };

  // Compute physical deceleration distance based on hazard profile OR explicit verified lower target speed
  let decelM = 0;
  let speedDeltaKmh = null;
  let decelBasis = 'COMFORTABLE_DECELERATION';

  if (profile.mode === 'FULL_STOP_SSD') {
    // Stop-capable hazard (pedestrian crossing, railway crossing, road closure): comfortable deceleration to rest
    decelM = roundTo((v0 * v0) / (2 * comfDecelMs2), 1);
    decelBasis = 'FULL_STOP_COMFORTABLE_DECELERATION';
    speedDeltaKmh = roundTo(vKmh, 1);
  } else if (vTarget != null && vKmh > vTarget) {
    const vt = vTarget / 3.6;
    const explicitDecelM = (v0 * v0 - vt * vt) / (2 * comfDecelMs2);
    // If hazard category requires stronger relative caution than the open-road segment benchmark, honour the conservative need
    const relVt = v0 * (profile.speedRetentionRatio ?? 0.6);
    const relDecelM = (v0 * v0 - relVt * relVt) / (2 * comfDecelMs2);
    decelM = roundTo(profile.mode === 'TARGET_LIMIT_DECEL' ? explicitDecelM : Math.max(explicitDecelM, relDecelM), 1);
    speedDeltaKmh = roundTo(vKmh - vTarget, 1);
  } else {
    // Open highway where current speed <= open-road benchmark, OR missing speed reference:
    // use relative speed-reduction deceleration for the upcoming hazard class (NO hardcoded universal km/h rule!)
    const relVt = v0 * (profile.speedRetentionRatio ?? 0.6);
    const relDecelM = (v0 * v0 - relVt * relVt) / (2 * comfDecelMs2);
    decelM = roundTo(Math.max(ssd.brakingDistanceM, relDecelM), 1);
    decelBasis = 'HAZARD_CLASS_RELATIVE_DECELERATION';
  }

  const gpsSamplingCompensationM = roundTo(cfg.gpsSamplingCoverageFactor * v0 * dtGps, 1);
  const processingLatencyDistanceM = roundTo(v0 * tProc, 1);
  const gpsBufferM = Math.round(clamp((Number(gpsAccuracyMetres) || 15) * 1.5, 18, 90));
  const nightWeatherMarginM =
    daylightCondition === 'NIGHTTIME' || weather?.fogIndicator || weather?.rainMm > 0.5 ? 55 : 20;
  const hazardExtraM = profile.extraBufferM ?? 30;

  const rawAdvanceM =
    reactionM +
    decelM +
    gpsSamplingCompensationM +
    processingLatencyDistanceM +
    gpsBufferM +
    nightWeatherMarginM +
    hazardExtraM;

  // Cap by upper time-to-hazard to prevent excessively early / premature alerts
  const maxTimeSec = cfg.maxAdvanceTimeToHazardSec[profile.tier] ?? 22;
  const maxTimeDistM = Math.round(v0 * maxTimeSec);
  const effectiveUpperM = Math.max(cfg.minAdvanceWarningDistanceM, Math.min(cfg.maxAdvanceWarningDistanceM, maxTimeDistM));

  const recommendedAdvanceWarningM = Math.round(clamp(rawAdvanceM, cfg.minAdvanceWarningDistanceM, effectiveUpperM));
  const estimatedLeadTimeSec = roundTo(recommendedAdvanceWarningM / Math.max(1, v0), 1);

  return {
    configVersion: cfg.configVersion,
    calculationMethod: 'IRC73_AASHTO_ADAPTIVE_KINEMATIC_LATENCY_COMPENSATED',
    decelBasis,
    hazardCategory: canonicalCat,
    numericTransitionComputed: vTarget != null,
    targetReferenceSpeedKmh: vTarget,
    targetReferenceSource: targetReferenceSource || null,
    recommendedAdvanceWarningM,
    estimatedLeadTimeSec,
    perceptionReactionDistanceM: reactionM,
    decelerationDistanceM: decelM,
    stoppingSightDistanceM: ssdAdjustedM,
    availableSightDistanceM: verifiedAvailableSightDistanceM ?? null,
    exceedsLowBeamHeadlightReach65m: ssdAdjustedM > 65,
    gpsSamplingCompensationM,
    processingLatencyDistanceM,
    gpsUncertaintyBufferM: gpsBufferM,
    nightWeatherMarginM,
    hazardClassBufferM: hazardExtraM,
    speedDeltaKmh,
    assumptions: {
      currentSpeedKmh: vKmh,
      reactionTimeSec,
      comfortableDecelMs2: comfDecelMs2,
      frictionCoefficient: ssd.assumptions.frictionCoefficient,
      gpsSamplingIntervalSec: dtGps,
      processingLatencySec: tProc,
      vehicleCategory: vehKey,
      surfaceCondition: wetFactor < 1 ? 'WET_ASPHALT' : surfaceCondition,
      verifiedGradientPct: verifiedGradientPct ?? null,
      gradientUsed: verifiedGradientPct != null
    },
    validationStatus: 'EXPERIMENTAL_ENGINEERING_ESTIMATE_UNVALIDATED',
    reason:
      `At ${vKmh} km/h (${vehKey}, ${wetFactor < 1 ? 'wet' : 'dry'}, ${daylightCondition}, Δt_GPS=${dtGps}s), adaptive advance warning requires ${reactionM}m reaction + ${decelM}m deceleration + ${gpsSamplingCompensationM}m sampling + ${processingLatencyDistanceM}m latency + ${gpsBufferM + nightWeatherMarginM + hazardExtraM}m safety margins -> ${recommendedAdvanceWarningM}m (~${estimatedLeadTimeSec}s).`
  };
}

/**
 * Anticipates upcoming route-relative hazards strictly ahead of the vehicle's matched chainage.
 * Phase 3.5: Computes per-hazard-category adaptive advance warning distance when
 * `useAdaptivePerHazardLookahead: true` (preventing open-road benchmarks from hiding hazards!).
 */
export function anticipateUpcomingRouteHazards({
  hazards = [],
  distanceAlongRouteM = 0,
  currentSpeedKmh = null,
  lookAheadMetres = null,
  useAdaptivePerHazardLookahead = true,
  vehicleCategory = 'car',
  surfaceCondition = 'DRY_ASPHALT',
  gpsAccuracyMetres = 12,
  gpsSamplingIntervalSec = ADAPTIVE_WARNING_CONFIG.defaultGpsSamplingIntervalSec,
  daylightCondition = 'DAYTIME',
  weather = null,
  travelDirection = 'FORWARD',
  isSimulatedRoute = false
}) {
  if (travelDirection === 'OPPOSITE') {
    return [];
  }

  const curM = Number(distanceAlongRouteM) || 0;
  const vMs = currentSpeedKmh != null && currentSpeedKmh > 3 ? currentSpeedKmh / 3.6 : null;
  const results = [];

  for (const raw of hazards || []) {
    // Direction filter: strictly ignore opposite-carriageway hazards
    if (raw.relevantDirection === 'OPPOSITE' || raw.direction === 'OPPOSITE') continue;

    const category = canonicaliseHazardCategory(raw.hazardType || raw.category);
    const entryM = Number(raw.entryDistanceM ?? raw.distanceAlongRouteM ?? 0);
    const exitM = Number(raw.exitDistanceM ?? entryM + 40);

    // Passed-hazard suppression
    if (exitM < curM - 10) continue;

    // Parallel-road / far-offset filtering
    const latM = Number(raw.lateralOffsetM ?? 0);
    if (latM > 130 && category !== 'VILLAGE_ENTRANCE' && category !== 'RESIDENTIAL_AREA') continue;

    const distAheadM = Math.max(0, Math.round(entryM - curM));

    // Per-hazard adaptive horizon vs explicit global lookAheadMetres
    let effectiveHorizonM = lookAheadMetres != null ? Number(lookAheadMetres) : 450;
    let hazardKinematics = null;
    if (useAdaptivePerHazardLookahead) {
      hazardKinematics = computePredictiveSpeedTransition({
        currentSpeedKmh,
        targetReferenceSpeedKmh: raw.targetSpeedLimitKmh ?? null,
        targetReferenceSource: raw.targetSpeedLimitKmh != null ? 'VERIFIED_POSTED_SPEED_LIMIT' : null,
        hazardCategory: category,
        vehicleCategory,
        surfaceCondition,
        gpsAccuracyMetres,
        gpsSamplingIntervalSec,
        daylightCondition,
        weather
      });
      effectiveHorizonM = lookAheadMetres != null
        ? Math.max(Number(lookAheadMetres), hazardKinematics.recommendedAdvanceWarningM)
        : hazardKinematics.recommendedAdvanceWarningM;
    }

    if (distAheadM > effectiveHorizonM) continue;

    const etaSec = vMs != null ? roundTo(distAheadM / vMs, 1) : null;
    const verificationStatus = isSimulatedRoute
      ? HAZARD_PROVENANCE.SIMULATED_HAZARD
      : raw.verificationStatus ||
        (raw.evidenceQuality === 'ROUTE_GEOMETRY_DERIVED'
          ? HAZARD_PROVENANCE.MODEL_DERIVED_HAZARD
          : raw.sourceType === 'PROVIDER_TOMTOM_V5'
            ? HAZARD_PROVENANCE.LIVE_PROVIDER_INCIDENT
            : raw.sourceType === 'USER_REPORTED'
              ? HAZARD_PROVENANCE.USER_REPORTED_HAZARD
              : raw.fieldVerified
                ? HAZARD_PROVENANCE.FIELD_VERIFIED_HAZARD
                : HAZARD_PROVENANCE.MAPPED_HAZARD);

    const isCriticalCategory = ['RAILWAY_CROSSING', 'ROAD_CLOSURE', 'VERIFIED_SPEED_LIMIT_TRANSITION', 'SCHOOL_CROSSING'].includes(category);
    const severity = raw.severity || (isCriticalCategory || ['SCHOOL_PROXIMITY', 'HOSPITAL_ENTRANCE'].includes(category) ? 'HIGH' : 'MEDIUM');
    const recommendedWarningCategory =
      category === 'VERIFIED_SPEED_LIMIT_TRANSITION' || isCriticalCategory
        ? 'VERIFIED_REGULATORY_REMINDER'
        : distAheadM <= 240 || severity === 'HIGH'
          ? 'APPROACHING_HAZARD'
          : severity === 'INFO'
            ? 'INFORMATIONAL'
            : 'ADVANCE_CAUTION';

    const confidence =
      verificationStatus === HAZARD_PROVENANCE.FIELD_VERIFIED_HAZARD
        ? 0.92
        : verificationStatus === HAZARD_PROVENANCE.LIVE_PROVIDER_INCIDENT
          ? 0.8
          : raw.accessConnectivityStatus === 'SEPARATE_ROAD_ACCESS_UNCERTAIN'
            ? 0.48
            : 0.72;

    results.push({
      hazardId: raw.hazardId || `HZ-${category}-${Math.round(entryM)}`,
      hazardCategory: category,
      hazardType: raw.hazardType || category,
      isCriticalHazard: isCriticalCategory,
      name: raw.name || category.replace(/_/g, ' '),
      distanceAlongRouteM: Math.round(entryM),
      distanceAheadM: distAheadM,
      distanceAheadAlongRouteM: distAheadM,
      adaptiveHorizonM: effectiveHorizonM,
      estimatedTimeAheadSec: etaSec,
      relevantDirection: 'FORWARD',
      entryDistanceM: Math.round(entryM),
      exitDistanceM: Math.round(exitM),
      lateralOffsetM: latM,
      accessConnectivityStatus: raw.accessConnectivityStatus || 'DIRECT_ON_ROUTE',
      currentEvidence: raw.titleEn || raw.name || `${category} mapped along route`,
      dataSource: raw.dataSource || (verificationStatus === HAZARD_PROVENANCE.MODEL_DERIVED_HAZARD ? 'Route Geometry Curvature Analysis' : 'OpenStreetMap (ODbL 1.0)'),
      verificationStatus,
      contextSeverity: severity,
      confidence,
      recommendedWarningCategory,
      reasonForWarning:
        raw.accessConnectivityStatus === 'SEPARATE_ROAD_ACCESS_UNCERTAIN'
          ? `Mapped ${category.toLowerCase().replace(/_/g, ' ')} located ${latM}m off road centreline; direct highway frontage unverified (proximity caution only).`
          : `${raw.titleEn || category.replace(/_/g, ' ')} located ${distAheadM}m ahead along route (${verificationStatus}, adaptive horizon ${effectiveHorizonM}m).`,
      coordinates: raw.coordinates || null
    });
  }

  results.sort((a, b) => a.distanceAheadM - b.distanceAheadM);
  return results;
}

/**
 * Alert Prioritisation, Fatigue Prevention & Bilingual (EN/TA) Voice Guidance Engine.
 * Handles deduplication, cooldown, hysteresis, closely-spaced hazard grouping (<=90m),
 * passed-hazard cancellation, queue limits, and records every emitted or suppressed decision.
 */
export function evaluatePrioritisedAlertsAndVoice({
  upcomingHazards = [],
  nextTurnInstruction = null,
  distanceToNextTurnM = null,
  matchResult,
  daylightCondition = 'DAYTIME',
  weather = null,
  routeVersion = 1,
  nowMs = Date.now(),
  alertLifecycleMap = {},
  preferredLanguage = 'en-IN',
  cooldownMs = 35000,
  envCooldownMs = 5 * 60 * 1000,
  groupingWindowM = 90,
  maxActiveQueue = 3
}) {
  const lifecycle = { ...(alertLifecycleMap || {}) };
  const alertDecisions = [];
  const candidates = [];

  // 0. Cancel outdated alerts from previous routeVersion (e.g. after reroute)
  for (const [key, entry] of Object.entries(lifecycle)) {
    if (entry && entry.routeVersion != null && entry.routeVersion !== routeVersion && entry.state !== 'CANCELLED') {
      lifecycle[key] = { ...entry, state: 'CANCELLED', cancelledAtMs: nowMs, cancelReason: 'ROUTE_VERSION_SUPERSEDED' };
      alertDecisions.push({ alertId: key, action: 'CANCELLED', reason: 'ROUTE_VERSION_SUPERSEDED' });
    }
  }

  // 1. GPS unavailable or data-quality alerts
  if (matchResult?.matchStatus === MATCH_STATUS.GPS_UNAVAILABLE) {
    candidates.push({
      alertId: `SYS_GPS_UNAVAILABLE_V${routeVersion}`,
      category: 'GPS_UNAVAILABLE_NOTIFICATION',
      hazardCategory: 'GPS_UNAVAILABLE',
      hazardId: null,
      severity: 'HIGH',
      distanceAheadM: 0,
      priority: WARNING_CATEGORY_PRIORITY.GPS_UNAVAILABLE_NOTIFICATION,
      cooldown: 60000,
      template: VOICE_TEMPLATES.GPS_UNAVAILABLE,
      reason: matchResult.reason
    });
  } else if ([MATCH_STATUS.LOW_CONFIDENCE, MATCH_STATUS.AMBIGUOUS, MATCH_STATUS.STALE_LOCATION].includes(matchResult?.matchStatus)) {
    candidates.push({
      alertId: `SYS_DATA_QUALITY_${matchResult.matchStatus}_V${routeVersion}`,
      category: 'DATA_QUALITY_WARNING',
      hazardCategory: 'LOW_GPS_DATA_QUALITY',
      hazardId: null,
      severity: 'MEDIUM',
      distanceAheadM: 0,
      priority: WARNING_CATEGORY_PRIORITY.DATA_QUALITY_WARNING,
      cooldown: 45000,
      template: VOICE_TEMPLATES.LOW_GPS_DATA_QUALITY,
      reason: matchResult.reason
    });
  }

  // 2. Navigation turn instruction (high priority — minor hazards must NOT interrupt!)
  if (nextTurnInstruction && distanceToNextTurnM != null && distanceToNextTurnM <= 250 && matchResult?.matchStatus === MATCH_STATUS.MATCHED) {
    candidates.push({
      alertId: `NAV_TURN_${nextTurnInstruction.index}_V${routeVersion}`,
      category: 'NAVIGATION_INSTRUCTION',
      hazardCategory: 'MAJOR_JUNCTION',
      hazardId: `TURN-${nextTurnInstruction.index}`,
      severity: 'HIGH',
      distanceAheadM: distanceToNextTurnM,
      priority: WARNING_CATEGORY_PRIORITY.NAVIGATION_INSTRUCTION,
      cooldown: 25000,
      template: {
        messageId: `MSG_NAV_TURN_${nextTurnInstruction.index}`,
        en: `In ${distanceToNextTurnM} metres, ${nextTurnInstruction.text}.`,
        ta: `${distanceToNextTurnM} மீட்டரில் ${nextTurnInstruction.text}.`
      },
      reason: `Upcoming navigation maneuver at ${distanceToNextTurnM}m.`
    });
  }

  // 3. Group closely spaced hazards (<= groupingWindowM) to prevent driver alert fatigue
  if (matchResult?.matchStatus === MATCH_STATUS.MATCHED && upcomingHazards.length > 0) {
    const groups = [];
    for (const hz of upcomingHazards) {
      // Suppress weak unverified informational spam
      if (hz.confidence < 0.4 && hz.recommendedWarningCategory === 'INFORMATIONAL') {
        alertDecisions.push({ alertId: hz.hazardId, action: 'SUPPRESSED', reason: 'WEAK_UNVERIFIED_LOW_PRIORITY_EVIDENCE' });
        continue;
      }
      const prevGroup = groups[groups.length - 1];
      // Critical hazards (railway, road closure, verified speed-limit transition, school crossing)
      // must NEVER be hidden behind a lower-priority group!
      const isCrit = Boolean(hz.isCriticalHazard || hz.recommendedWarningCategory === 'VERIFIED_REGULATORY_REMINDER');
      const prevHasCrit = Boolean(prevGroup?.items?.some((x) => x.isCriticalHazard || x.recommendedWarningCategory === 'VERIFIED_REGULATORY_REMINDER'));
      // Single-linkage clustering within groupingWindowM (capped at 2*groupingWindowM total span)
      if (
        prevGroup &&
        !isCrit &&
        !prevHasCrit &&
        Math.abs(hz.distanceAheadM - prevGroup.lastDistM) <= groupingWindowM &&
        Math.abs(hz.distanceAheadM - prevGroup.anchorDistM) <= groupingWindowM * 2
      ) {
        prevGroup.items.push(hz);
        prevGroup.lastDistM = hz.distanceAheadM;
      } else {
        groups.push({ anchorDistM: hz.distanceAheadM, lastDistM: hz.distanceAheadM, items: [hz] });
      }
    }

    for (const grp of groups) {
      if (grp.items.length === 1) {
        const h = grp.items[0];
        const tmpl = VOICE_TEMPLATES[h.hazardCategory] || VOICE_TEMPLATES.MAJOR_JUNCTION;
        candidates.push({
          alertId: h.hazardId,
          category: h.recommendedWarningCategory,
          hazardCategory: h.hazardCategory,
          hazardId: h.hazardId,
          severity: h.contextSeverity,
          distanceAheadM: h.distanceAheadM,
          priority: WARNING_CATEGORY_PRIORITY[h.recommendedWarningCategory] || 50,
          cooldown: cooldownMs,
          template: tmpl,
          verificationStatus: h.verificationStatus,
          dataSource: h.dataSource || 'OpenStreetMap (ODbL 1.0)',
          confidence: h.confidence ?? 0.65,
          locationInfo: { name: h.name, distanceAheadM: h.distanceAheadM, coordinates: h.coordinates || null },
          reason: h.reasonForWarning
        });
      } else {
        // Grouped cluster alert
        const primary = [...grp.items].sort(
          (a, b) => (WARNING_CATEGORY_PRIORITY[b.recommendedWarningCategory] || 50) - (WARNING_CATEGORY_PRIORITY[a.recommendedWarningCategory] || 50)
        )[0];
        const clusterKey = `GRP_${grp.items.map((x) => x.hazardId).sort().join('__').slice(0, 48)}`;
        const labelsEn = Array.from(new Set(grp.items.map((x) => x.hazardCategory.toLowerCase().replace(/_/g, ' ')))).slice(0, 3).join(', ');
        candidates.push({
          alertId: clusterKey,
          category: primary.recommendedWarningCategory,
          hazardCategory: primary.hazardCategory,
          hazardId: primary.hazardId,
          groupedHazardIds: grp.items.map((x) => x.hazardId),
          severity: primary.contextSeverity,
          distanceAheadM: grp.anchorDistM,
          priority: (WARNING_CATEGORY_PRIORITY[primary.recommendedWarningCategory] || 55) + 2,
          cooldown: cooldownMs,
          template: {
            messageId: 'MSG_GROUPED_HAZARDS',
            en: `Multiple hazards ahead (${labelsEn}) in ${grp.anchorDistM} metres. Proceed with caution.`,
            ta: `முன்னால் பல சாலை அபாயங்கள் (${grp.anchorDistM} மீட்டரில்) உள்ளன. கவனமாகச் செல்லவும்.`
          },
          verificationStatus: primary.verificationStatus,
          dataSource: primary.dataSource || 'OpenStreetMap (ODbL 1.0)',
          confidence: primary.confidence ?? 0.65,
          locationInfo: { name: `${grp.items.length} grouped hazards (${labelsEn})`, distanceAheadM: grp.anchorDistM, coordinates: primary.coordinates || null },
          reason: `Grouped ${grp.items.length} closely spaced hazards within ${groupingWindowM}m to prevent alert fatigue.`
        });
      }
    }
  }

  // 4. NightSight & Weather Environmental Caution (long cooldown, non-spammy)
  if (daylightCondition === 'NIGHTTIME' || daylightCondition === 'TWILIGHT') {
    candidates.push({
      alertId: `ENV_NIGHT_${daylightCondition}_V${routeVersion}`,
      category: 'ADVANCE_CAUTION',
      hazardCategory: 'POOR_VISIBILITY_CONDITION',
      hazardId: null,
      severity: 'MEDIUM',
      distanceAheadM: 0,
      priority: WARNING_CATEGORY_PRIORITY.ADVANCE_CAUTION - 5,
      cooldown: envCooldownMs,
      template: {
        messageId: 'MSG_NIGHT_VISIBILITY',
        en: `${daylightCondition === 'NIGHTTIME' ? 'Nighttime' : 'Twilight'} driving caution. Drive within headlight stopping sight distance.`,
        ta: 'இரவு நேர பார்வை எச்சரிக்கை. முகப்பு விளக்கு பார்வைத் தூரத்திற்குள் கவனமாகச் செல்லவும்.'
      },
      reason: `Solar elevation indicates ${daylightCondition}.`
    });
  }
  if (weather?.available && (weather.rainMm > 0.5 || weather.fogIndicator)) {
    candidates.push({
      alertId: `ENV_WEATHER_${weather.fogIndicator ? 'FOG' : 'RAIN'}_V${routeVersion}`,
      category: 'APPROACHING_HAZARD',
      hazardCategory: 'POOR_VISIBILITY_CONDITION',
      hazardId: null,
      severity: 'HIGH',
      distanceAheadM: 0,
      priority: WARNING_CATEGORY_PRIORITY.APPROACHING_HAZARD - 2,
      cooldown: envCooldownMs,
      template: {
        messageId: weather.fogIndicator ? 'MSG_FOG_CAUTION' : 'MSG_RAIN_CAUTION',
        en: weather.fogIndicator
          ? 'Fog reported in corridor area. Reduce speed and watch road edges.'
          : `Rainfall reported (${weather.rainMm} mm). Wet road increases stopping distance.`,
        ta: weather.fogIndicator
          ? 'மூடுபனி எச்சரிக்கை. வேகத்தைக் குறைத்து சாலையோரங்களைக் கவனிக்கவும்.'
          : 'மழை எச்சரிக்கை. ஈரமான சாலையில் நிறுத்தும் தூரம் அதிகமாகும்; மெதுவாகச் செல்லவும்.'
      },
      reason: `Open-Meteo live/historical weather reports ${weather.conditionLabel}.`
    });
  }

  // 5. Sort by priority descending, then nearest distance, and apply cooldown + hysteresis + queue cap
  candidates.sort((a, b) => b.priority - a.priority || a.distanceAheadM - b.distanceAheadM);

  const emittedAlerts = [];
  const voiceGuidanceEvents = [];
  const langKey = String(preferredLanguage || 'en-IN').toLowerCase().startsWith('ta') ? 'ta-IN' : 'en-IN';

  for (const cand of candidates) {
    const memberIds = Array.isArray(cand.groupedHazardIds) && cand.groupedHazardIds.length > 0
      ? cand.groupedHazardIds
      : cand.hazardId
        ? [cand.hazardId]
        : [];
    const prev =
      lifecycle[cand.alertId] ||
      memberIds.map((mid) => lifecycle[mid]).find((entry) => entry && entry.state !== 'CANCELLED');

    if (prev && prev.state !== 'CANCELLED') {
      const elapsed = nowMs - Number(prev.lastEmittedMs || 0);
      // BUG-P3-AUDIT-01 + Phase 4 Slow-Approach Re-Alert Reduction:
      // 1) Critical regulatory/closure/railway hazards may emit one imminent transition alert (>140m -> <=90m).
      // 2) For any hazard already announced during the SAME continuous approach (vehicle steadily closing in
      //    without retreating >120m and re-approaching), suppress redundant reminders for up to 120 s so slow
      //    rural approaches (35-45 km/h over 300-450 m lookahead) do not cause duplicate alert fatigue.
      const isCriticalImminentType =
        cand.category === 'VERIFIED_REGULATORY_REMINDER' ||
        cand.hazardCategory === 'ROAD_CLOSURE' ||
        cand.hazardCategory === 'RAILWAY_CROSSING';
      const imminentTransition =
        isCriticalImminentType && prev.lastDistanceAheadM > 140 && cand.distanceAheadM <= 90 && elapsed > 8000;
      const isSameContinuousApproach =
        cand.distanceAheadM > 0 &&
        prev.lastDistanceAheadM != null &&
        cand.distanceAheadM <= prev.lastDistanceAheadM + 120 &&
        elapsed < 120000;
      if ((elapsed < cand.cooldown || isSameContinuousApproach) && !imminentTransition) {
        alertDecisions.push({
          alertId: cand.alertId,
          action: 'SUPPRESSED',
          reason:
            elapsed < cand.cooldown
              ? `COOLDOWN_ACTIVE (${Math.round(elapsed / 1000)}s < ${Math.round(cand.cooldown / 1000)}s)`
              : `SAME_APPROACH_ALREADY_ANNOUNCED (${Math.round(elapsed / 1000)}s < 120s, dist ${cand.distanceAheadM}m <= ${prev.lastDistanceAheadM}m)`
        });
        continue;
      }
    }

    if (emittedAlerts.length >= maxActiveQueue) {
      alertDecisions.push({
        alertId: cand.alertId,
        action: 'SUPPRESSED',
        reason: `ALERT_QUEUE_LIMIT_REACHED (max ${maxActiveQueue})`
      });
      continue;
    }

    const expiresAt = new Date(nowMs + 25000).toISOString();
    const record = {
      state: 'EMITTED',
      routeVersion,
      lastEmittedMs: nowMs,
      lastDistanceAheadM: cand.distanceAheadM,
      expiresAt
    };
    lifecycle[cand.alertId] = record;
    for (const mid of memberIds) {
      lifecycle[mid] = record;
    }

    const distSuffixEn = cand.distanceAheadM > 0 ? ` (${cand.distanceAheadM} m)` : '';
    const distSuffixTa = cand.distanceAheadM > 0 ? ` (${cand.distanceAheadM} மீ)` : '';
    const enText = cand.template.en;
    const taText = cand.template.ta;

    emittedAlerts.push({
      alertId: cand.alertId,
      category: cand.category,
      type: cand.hazardCategory,
      severity: cand.severity,
      priority: cand.priority,
      distanceAheadM: cand.distanceAheadM,
      groupedHazardIds: cand.groupedHazardIds || (cand.hazardId ? [cand.hazardId] : []),
      verificationStatus: cand.verificationStatus || 'SYSTEM_TELEMETRY',
      evidenceStatus: cand.verificationStatus || 'SYSTEM_TELEMETRY',
      source: cand.dataSource || (String(cand.alertId).startsWith('ENV_') ? 'NightSight / Open-Meteo' : 'SpeedTwin Navigation Engine'),
      timestamp: new Date(nowMs).toISOString(),
      confidence: cand.confidence ?? matchResult?.confidence ?? null,
      relevantUpcomingLocation: cand.locationInfo || { name: cand.hazardCategory, distanceAheadM: cand.distanceAheadM, coordinates: null },
      voiceEn: `${enText}${distSuffixEn}`,
      voiceTa: `${taText}${distSuffixTa}`,
      expiresAt,
      reason: cand.reason
    });

    const interruptionPolicy =
      cand.priority >= WARNING_CATEGORY_PRIORITY.NAVIGATION_INSTRUCTION
        ? 'INTERRUPT_LOWER_PRIORITY'
        : cand.priority >= WARNING_CATEGORY_PRIORITY.APPROACHING_HAZARD
          ? 'QUEUE_AFTER_CURRENT'
          : 'DROP_IF_BUSY';

    voiceGuidanceEvents.push({
      language: langKey,
      messageId: cand.template.messageId,
      localisedText: langKey === 'ta-IN' ? taText : enText,
      englishText: enText,
      tamilText: taText,
      hazardId: cand.hazardId,
      priority: cand.priority,
      expiresAt,
      announcementEligible: cand.priority >= WARNING_CATEGORY_PRIORITY.ADVANCE_CAUTION - 5,
      interruptionPolicy,
      browserSpeechSynthesisContract: {
        preferredLang: langKey,
        fallbackLang: 'en-IN',
        tamilVoiceFallbackPolicy:
          'If navigator.speechSynthesis lacks a ta-IN voice on the user device, display Tamil caption banner prominently and fall back to en-IN speech or non-speech chime; never claim Tamil speech played when unavailable.',
        physicalDeviceVoiceTested: false
      }
    });

    alertDecisions.push({
      alertId: cand.alertId,
      action: 'EMITTED',
      reason: cand.reason,
      priority: cand.priority
    });
  }

  return {
    activeAlerts: emittedAlerts,
    voiceGuidanceEvents,
    alertDecisions,
    updatedLifecycleMap: lifecycle
  };
}

/**
 * Builds the unified, explainable Phase 3 `driverGuidance` object with strict 6-category
 * speed separation, concise driver messages, detailed engineering explanation, and
 * backward-compatible V10 keys.
 */
export function buildUnifiedDriverGuidance({
  matchResult,
  activeSegment = null,
  upcomingHazards = [],
  speedTransition = null,
  liveTraffic = null,
  daylightCondition = 'DAYTIME',
  weather = null
}) {
  const speedCats = activeSegment?.modules?.speedIntelligence?.categories || {};
  const legacyGuidance = activeSegment?.modules?.speedIntelligence?.driverGuidance || {};

  const currentSpeedKmh = matchResult?.computedSpeedKmh ?? null;
  const verifiedPostedLimitKmh = speedCats.verifiedLegalPostedSpeedLimit?.valueKmh ?? null;
  const mappedSpeedLimitKmh = speedCats.mapRecordedSpeedLimit?.valueKmh ?? null;
  const observedTrafficSpeedKmh = liveTraffic?.available ? liveTraffic.currentSpeedKmh : (speedCats.providerReportedTrafficSpeed?.valueKmh ?? null);
  const predictedOperatingSpeedKmh = speedCats.estimatedOperatingSpeedDistribution?.valueKmh ?? null;
  const experimentalBenchmarkKmh = speedCats.candidateSafetyBenchmark?.valueKmh ?? null;

  const nearestHz = upcomingHazards[0] || null;
  const reasonCodes = [];
  const sources = new Set(['OpenStreetMap Road Geometry (ODbL 1.0)']);
  const missingEvidence = new Set(speedCats.candidateSafetyBenchmark?.missingEvidence || []);

  if (verifiedPostedLimitKmh == null) missingEvidence.add('VERIFIED_POSTED_SPEED_LIMIT');
  if (observedTrafficSpeedKmh == null) missingEvidence.add('LIVE_TRAFFIC_FLOW');
  if (!weather?.available) missingEvidence.add('LIVE_WEATHER_OBSERVATION');
  else sources.add(weather.provider || 'Open-Meteo');
  if (activeSegment?.modules?.nightSight?.lightingStatus === 'LIGHTING_UNKNOWN' || activeSegment?.modules?.nightSight?.lightingStatus === 'LIGHTING_REQUIRES_INSPECTION') {
    missingEvidence.add('ROAD_LIGHTING_VERIFICATION');
  }
  if (liveTraffic?.available) sources.add(liveTraffic.provider || 'TomTom Traffic Flow');

  let mode = 'CAUTION_ONLY';
  let driverFacingAdvisoryKmh = null;
  let numericGuidanceSuppressed = true;
  let messageEn = 'Proceed with caution and obey physical roadside speed signs.';
  let messageTa = 'கவனமாகச் சென்று சாலையோர வேகப் பலகைகளைப் பின்பற்றவும்.';
  let engineeringExplanation = '';
  let confidence = matchResult?.confidence ?? 0.35;

  if (matchResult?.matchStatus !== MATCH_STATUS.MATCHED) {
    mode = 'CAUTION_ONLY';
    reasonCodes.push(`MAP_MATCH_${matchResult?.matchStatus || 'UNAVAILABLE'}`);
    messageEn =
      matchResult?.matchStatus === MATCH_STATUS.GPS_UNAVAILABLE
        ? 'GPS signal unavailable. Follow roadside signs and local conditions.'
        : matchResult?.matchStatus === MATCH_STATUS.OFF_ROUTE
          ? 'Vehicle appears off route. Recalculating guidance — obey roadside signs.'
          : 'Road matching confidence is insufficient for numeric speed guidance. Follow roadside signs.';
    messageTa = 'சாலைப் பொருத்தம் உறுதி இல்லை. சாலையோரப் பலகைகளைப் பின்பற்றவும்.';
    engineeringExplanation = `Numeric guidance suppressed because map matching status is ${matchResult?.matchStatus} (${matchResult?.reason || 'insufficient confidence'}).`;
  } else if (matchResult?.wrongDirectionDetected) {
    mode = 'CAUTION_ONLY';
    reasonCodes.push('WRONG_TRAVEL_DIRECTION_DETECTED');
    messageEn = 'Travel heading opposes planned route direction. Verify your direction safely.';
    messageTa = 'பயணத் திசை திட்டமிட்ட பாதைக்கு எதிராக உள்ளது. திசையைச் சரிபார்க்கவும்.';
    engineeringExplanation = `Device heading differs by ${matchResult.headingDiffDeg}° from active segment bearing.`;
  } else if (verifiedPostedLimitKmh != null && (experimentalBenchmarkKmh == null || verifiedPostedLimitKmh <= experimentalBenchmarkKmh)) {
    mode = 'VERIFIED_POSTED_LIMIT';
    driverFacingAdvisoryKmh = verifiedPostedLimitKmh;
    numericGuidanceSuppressed = false;
    reasonCodes.push('VERIFIED_POSTED_LIMIT_ACTIVE');
    messageEn = `Verified posted speed limit ${verifiedPostedLimitKmh} km/h. Follow roadside signs.`;
    messageTa = `சரிபார்க்கப்பட்ட வேக வரம்பு ${verifiedPostedLimitKmh} கி.மீ/மணி.`;
    engineeringExplanation = `Authoritative/field-verified posted limit (${verifiedPostedLimitKmh} km/h) governs.`;
  } else if (!legacyGuidance.numericGuidanceSuppressed && experimentalBenchmarkKmh != null) {
    mode = nearestHz ? 'EXPERIMENTAL_BENCHMARK_WITH_HAZARD_CAUTION' : 'EXPERIMENTAL_BENCHMARK';
    driverFacingAdvisoryKmh = legacyGuidance.driverFacingAdvisoryKmh ?? experimentalBenchmarkKmh;
    numericGuidanceSuppressed = false;
    reasonCodes.push('EXPERIMENTAL_SAFE_SYSTEM_BENCHMARK');
    if (nearestHz) {
      const tmpl = VOICE_TEMPLATES[nearestHz.hazardCategory] || VOICE_TEMPLATES.MAJOR_JUNCTION;
      reasonCodes.push(`UPCOMING_${nearestHz.hazardCategory}`);
      messageEn = tmpl.en;
      messageTa = tmpl.ta;
    } else {
      messageEn = `Experimental advisory context: ${driverFacingAdvisoryKmh} km/h. Always follow posted signs.`;
      messageTa = `பாதுகாப்பு ஆலோசனை வேகம் ${driverFacingAdvisoryKmh} கி.மீ/மணி. சாலைப் பலகைகளைப் பின்பற்றவும்.`;
    }
    engineeringExplanation =
      speedTransition?.reason ||
      `Experimental Safe System screening benchmark (${experimentalBenchmarkKmh} km/h) derived from mapped road context; NOT a legally enforceable speed limit.`;
  } else {
    mode = 'CAUTION_ONLY';
    reasonCodes.push(legacyGuidance.guidanceStatus || 'INSUFFICIENT_EVIDENCE_FOR_NUMERIC_SPEED');
    if (nearestHz) {
      const tmpl = VOICE_TEMPLATES[nearestHz.hazardCategory] || VOICE_TEMPLATES.MAJOR_JUNCTION;
      reasonCodes.push(`UPCOMING_${nearestHz.hazardCategory}`);
      messageEn = tmpl.en;
      messageTa = tmpl.ta;
    }
    engineeringExplanation =
      legacyGuidance.cautionMessage ||
      'Evidence completeness is insufficient for an experimental numeric benchmark; providing qualitative hazard caution only.';
  }

  if (daylightCondition === 'NIGHTTIME' || daylightCondition === 'TWILIGHT') {
    reasonCodes.push(`SOLAR_${daylightCondition}`);
  }
  if (weather?.available && (weather.rainMm > 0.5 || weather.fogIndicator)) {
    reasonCodes.push(weather.fogIndicator ? 'WEATHER_FOG' : 'WEATHER_RAIN');
  }

  const evidenceCompleteness =
    activeSegment?.evidenceCompleteness ??
    activeSegment?.modules?.speedIntelligence?.uncertaintyAssessment?.evidenceCompleteness ??
    0.38;

  return {
    matchedRoad: matchResult?.matchedRoad || activeSegment?.roadName || activeSegment?.roadClassification || 'Unidentified Road',
    // Strictly separated 6 speed categories (NEVER merged!)
    currentSpeedKmh,
    verifiedPostedLimitKmh,
    mappedSpeedLimitKmh,
    observedTrafficSpeedKmh,
    predictedOperatingSpeedKmh,
    experimentalBenchmarkKmh,
    upcomingHazard: nearestHz
      ? {
          hazardId: nearestHz.hazardId,
          type: nearestHz.hazardCategory,
          distanceAheadM: nearestHz.distanceAheadM,
          estimatedTimeAheadSec: nearestHz.estimatedTimeAheadSec,
          verificationStatus: nearestHz.verificationStatus
        }
      : null,
    guidance: {
      mode,
      message: messageEn,
      messageTa,
      engineeringExplanation,
      reasonCodes: Array.from(new Set(reasonCodes)),
      confidence: roundTo(clamp(confidence, 0, 1), 2),
      validationStatus: 'RESEARCH_PROTOTYPE_EXPERIMENTAL_NOT_CERTIFIED',
      calculationBasis: speedTransition || null
    },
    dataQuality: {
      source: Array.from(sources),
      missingEvidence: Array.from(missingEvidence),
      evidenceCompleteness: roundTo(evidenceCompleteness, 2),
      lastUpdated: new Date().toISOString()
    },
    // Backward-compatible V10 keys preserved seamlessly
    driverFacingAdvisoryKmh,
    numericGuidanceSuppressed,
    guidanceStatus:
      matchResult?.gpsQualityStatus === 'LOW_ACCURACY_GPS'
        ? 'SUPPRESSED_LOW_GPS_ACCURACY'
        : mode,
    cautionMessage: messageEn,
    cautionMessageTa: messageTa,
    doesNotGuaranteeSafeDriving: true,
    // Phase 3.5 Separate 7-Concept Safety Data Quality & Uncalibrated Heuristic Confidence Profile
    safetyDataQualityProfile: buildSafetyDataQualityProfile({
      matchResult,
      nearestHazard: nearestHz,
      liveTraffic,
      verifiedPostedLimitKmh,
      mappedSpeedLimitKmh,
      activeSegment,
      mode
    })
  };
}

/**
 * Phase 3.5 Section 12: Strictly separates the 7 independent safety data quality concepts
 * and explicitly labels heuristic confidence scores as UNCALIBRATED_HEURISTIC (never calibrated probabilities).
 */
export function buildSafetyDataQualityProfile({
  matchResult = null,
  nearestHazard = null,
  liveTraffic = null,
  verifiedPostedLimitKmh = null,
  mappedSpeedLimitKmh = null,
  activeSegment = null,
  mode = 'CAUTION_ONLY'
} = {}) {
  const gpsState =
    matchResult?.gpsQualityState ||
    (matchResult?.matchStatus === MATCH_STATUS.GPS_UNAVAILABLE
      ? GPS_QUALITY_STATE.GPS_UNAVAILABLE
      : matchResult?.matchStatus === MATCH_STATUS.STALE_LOCATION
        ? GPS_QUALITY_STATE.GPS_STALE
        : matchResult?.matchStatus === MATCH_STATUS.LOW_CONFIDENCE || matchResult?.matchStatus === MATCH_STATUS.AMBIGUOUS
          ? GPS_QUALITY_STATE.POSITION_UNCERTAIN
          : GPS_QUALITY_STATE.GPS_RELIABLE);

  const trafficState =
    liveTraffic?.freshnessState ||
    (liveTraffic?.available ? TRAFFIC_FRESHNESS_STATE.LIVE : TRAFFIC_FRESHNESS_STATE.UNAVAILABLE);

  const speedLimitVerification =
    verifiedPostedLimitKmh != null
      ? 'VERIFIED_AUTHORITATIVE_OR_FIELD'
      : mappedSpeedLimitKmh != null
        ? 'OSM_UNVERIFIED_TAG_ONLY'
        : 'UNKNOWN_UNVERIFIED';

  const overallGuidanceEligibility =
    matchResult?.matchStatus !== MATCH_STATUS.MATCHED
      ? 'GUIDANCE_SUPPRESSED'
      : mode === 'VERIFIED_POSTED_LIMIT'
        ? 'FULL_VERIFIED_GUIDANCE'
        : mode.startsWith('EXPERIMENTAL_BENCHMARK')
          ? 'EXPERIMENTAL_GUIDANCE_WITH_CAVEATS'
          : 'QUALITATIVE_CAUTION_ONLY';

  return {
    profileVersion: 'speedtwin-v11-phase35-dataquality-1.0.0',
    roadMatchingConfidence: {
      score: matchResult?.confidence ?? null,
      type: 'UNCALIBRATED_HEURISTIC',
      matchStatus: matchResult?.matchStatus || MATCH_STATUS.GPS_UNAVAILABLE,
      formula: '0.48*exp(-(d/sigma)^1.7) + 0.22*headingScore + 0.30*transitionScore',
      limitation: 'Heuristic continuity score — not an empirically calibrated probability.'
    },
    hazardEvidenceReliability: {
      provenance: nearestHazard?.verificationStatus || 'NO_UPCOMING_HAZARD',
      source: nearestHazard?.dataSource || null,
      heuristicScore: nearestHazard?.confidence ?? null
    },
    trafficFreshness: {
      state: trafficState,
      ageSeconds: liveTraffic?.ageSeconds ?? null,
      distanceFromProbeM: liveTraffic?.distanceFromProbeM ?? null,
      suppressedReason: liveTraffic?.suppressedReason || null
    },
    speedLimitVerification: {
      status: speedLimitVerification,
      verifiedLimitKmh: verifiedPostedLimitKmh,
      osmUnverifiedLimitKmh: mappedSpeedLimitKmh
    },
    predictionUncertainty: {
      class: activeSegment?.uncertaintyLevel || activeSegment?.modules?.speedIntelligence?.uncertaintyAssessment?.confidenceClass || 'UNASSESSED',
      evidenceCompleteness: activeSegment?.evidenceCompleteness ?? null
    },
    gpsAccuracy: {
      state: gpsState,
      accuracyMetres: matchResult?.diagnostics?.accuracyMetres ?? null,
      samplingIntervalSec: matchResult?.gpsSamplingIntervalSec ?? null,
      latencyCompensatedM: matchResult?.latencyCompensatedM ?? 0
    },
    overallGuidanceEligibility
  };
}

/**
 * Computes objective driver alert fatigue metrics across a journey timeline (Section 9).
 */
export function computeAlertFatigueMetrics(timeline = [], { totalDistanceKm = 1, totalDurationMin = 1 } = {}) {
  const distKm = Math.max(0.1, Number(totalDistanceKm) || 1);
  const durMin = Math.max(0.1, Number(totalDurationMin) || 1);
  let totalEmitted = 0;
  let duplicateAlerts = 0;
  let repeatedMessages = 0;
  let criticalWarningsSuppressed = 0;
  const seenAlertIds = new Set();
  let lastMsgId = null;

  for (const step of timeline || []) {
    const emitted = step.emittedAlerts || step.activeVoiceAlerts || [];
    const voices = step.voiceGuidanceEvents || [];
    const decisions = step.alertDecisions || [];

    for (const a of emitted) {
      totalEmitted += 1;
      if (seenAlertIds.has(a.alertId)) duplicateAlerts += 1;
      seenAlertIds.add(a.alertId);
    }
    for (const v of voices) {
      if (lastMsgId && v.messageId === lastMsgId) repeatedMessages += 1;
      lastMsgId = v.messageId;
    }
    for (const d of decisions) {
      if (d.action === 'SUPPRESSED' && (String(d.alertId).includes('RAILWAY') || String(d.alertId).includes('CLOSURE') || String(d.alertId).includes('VSL'))) {
        if (!String(d.reason || '').startsWith('COOLDOWN_ACTIVE')) {
          criticalWarningsSuppressed += 1;
        }
      }
    }
  }

  return {
    totalAlertsEmitted: totalEmitted,
    alertsPerKm: roundTo(totalEmitted / distKm, 2),
    alertsPerMinute: roundTo(totalEmitted / durMin, 2),
    duplicateAlertCount: duplicateAlerts,
    repeatedMessageCount: repeatedMessages,
    criticalWarningsSuppressed
  };
}
