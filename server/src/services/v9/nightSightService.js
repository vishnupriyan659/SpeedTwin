import axios from 'axios';
import {
  NightVisibilityAssessment,
  WeatherObservation,
  RoadMarkingObservation,
  RoadSurvey
} from '../../models/index.js';
import { clamp, roundTo } from '../../utils/stats.js';

/**
 * MODULE 5 — NIGHTSIGHT (PS1 Focus Area 5: Night Visibility & Adverse Weather)
 *
 * Implements:
 *  10.1 Exact NOAA Solar Declination Sunrise / Sunset / Twilight Calculator
 *  10.2 Real Open-Meteo Weather Intelligence (CC-BY 4.0, free, no API key) with caching
 *  10.3 Evidence-graded Streetlight Status (LIGHTING_CONFIRMED / UNLIT_CONFIRMED / LIGHTING_UNKNOWN / LIGHTING_REQUIRES_INSPECTION)
 *  10.4 Multi-factor Nighttime Screening (NO blanket nighttime multiplier)
 *  10.6 Transparent Engineering Stopping Sight Distance (SSD) Calculator
 */

export function computeSolarDaylightState({
  latitude = 11.926,
  longitude = 79.546,
  date = new Date(),
  timezoneOffsetMinutes = 330 // Asia/Kolkata (UTC+05:30)
} = {}) {
  const dt = date instanceof Date ? date : new Date(date);
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  // Day of year (1..366)
  const startOfYear = new Date(Date.UTC(dt.getUTCFullYear(), 0, 0));
  const dayOfYear = Math.floor((dt.getTime() - startOfYear.getTime()) / 86400000);
  const utcMinutes = dt.getUTCHours() * 60 + dt.getUTCMinutes() + dt.getUTCSeconds() / 60;
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcMinutes / 60 - 12) / 24);

  // Equation of time (minutes) and solar declination (radians)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = Number(latitude) * rad;
  const calcHourAngleDeg = (zenithDeg) => {
    const cosHA =
      Math.cos(zenithDeg * rad) / (Math.cos(latRad) * Math.cos(decl)) -
      Math.tan(latRad) * Math.tan(decl);
    return Math.acos(clamp(cosHA, -1, 1)) * deg;
  };

  const haSunrise = calcHourAngleDeg(90.833);
  const haCivilTwilight = calcHourAngleDeg(96.0);

  const solarNoonUtcMin = 720 - 4 * Number(longitude) - eqTime;
  const sunriseLocalMin = solarNoonUtcMin - haSunrise * 4 + timezoneOffsetMinutes;
  const sunsetLocalMin = solarNoonUtcMin + haSunrise * 4 + timezoneOffsetMinutes;
  const dawnLocalMin = solarNoonUtcMin - haCivilTwilight * 4 + timezoneOffsetMinutes;
  const duskLocalMin = solarNoonUtcMin + haCivilTwilight * 4 + timezoneOffsetMinutes;

  // Current solar elevation
  const trueSolarTimeMin = (utcMinutes + eqTime + 4 * Number(longitude) + 1440) % 1440;
  const hourAngleRad = ((trueSolarTimeMin / 4 < 0 ? trueSolarTimeMin / 4 + 180 : trueSolarTimeMin / 4 - 180)) * rad;
  const sinElev =
    Math.sin(latRad) * Math.sin(decl) +
    Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngleRad);
  const solarElevationDeg = roundTo(Math.asin(clamp(sinElev, -1, 1)) * deg, 2);

  let actualCondition = 'NIGHTTIME';
  if (solarElevationDeg >= 0) {
    actualCondition = 'DAYTIME';
  } else if (solarElevationDeg >= -6) {
    actualCondition = 'TWILIGHT';
  }

  const fmtMin = (m) => {
    const norm = ((Math.round(m) % 1440) + 1440) % 1440;
    const hh = String(Math.floor(norm / 60)).padStart(2, '0');
    const mm = String(norm % 60).padStart(2, '0');
    return `${hh}:${mm} IST`;
  };

  return {
    latitude: Number(latitude),
    longitude: Number(longitude),
    evaluatedTimestamp: dt.toISOString(),
    timezone: 'Asia/Kolkata (UTC+05:30)',
    solarElevationDeg,
    actualCondition,
    civilDawnLocal: fmtMin(dawnLocalMin),
    sunriseLocal: fmtMin(sunriseLocalMin),
    sunsetLocal: fmtMin(sunsetLocalMin),
    civilDuskLocal: fmtMin(duskLocalMin)
  };
}

const WMO_LABELS = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  80: 'Rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm'
};

export async function fetchRuralWeatherIntelligence({ latitude = 11.926, longitude = 79.546, corridorId = null, forceRefresh = false } = {}) {
  const lat = roundTo(Number(latitude), 3);
  const lng = roundTo(Number(longitude), 3);
  const cacheKey = `weather_${lng.toFixed(2)}_${lat.toFixed(2)}`;

  if (!forceRefresh) {
    const cached = await WeatherObservation.findOne({ cacheKey }).lean().catch(() => null);
    if (cached && new Date(cached.expiresAt).getTime() > Date.now()) {
      return {
        ...cached,
        available: true,
        cacheHit: true
      };
    }
  }

  try {
    const res = await axios.get('https://api.open-meteo.com/v1/forecast', {
      params: {
        latitude: lat,
        longitude: lng,
        current: 'temperature_2m,precipitation,rain,weather_code,wind_speed_10m',
        hourly: 'visibility,precipitation_probability,weather_code',
        forecast_days: 1,
        timezone: 'Asia/Kolkata'
      },
      timeout: 8000
    });

    const cur = res.data?.current || {};
    const hourly = res.data?.hourly || {};
    const wCode = Number(cur.weather_code ?? 0);
    const fogIndicator = wCode === 45 || wCode === 48;

    const visList = Array.isArray(hourly.visibility) ? hourly.visibility : [];
    const curHourIdx = Math.min(visList.length - 1, Math.max(0, new Date().getHours()));
    const atmVisM = visList.length > 0 ? Number(visList[curHourIdx]) : null;

    const forecastPreview = (hourly.time || []).slice(0, 6).map((t, idx) => ({
      forecastTimestamp: t,
      dataType: 'HOURLY_FORECAST',
      visibilityMetres: hourly.visibility?.[idx] ?? null,
      precipProbabilityPct: hourly.precipitation_probability?.[idx] ?? null,
      weatherLabel: WMO_LABELS[hourly.weather_code?.[idx]] || 'Forecast condition'
    }));

    const payload = {
      cacheKey,
      corridorId,
      location: { type: 'Point', coordinates: [lng, lat] },
      provider: 'OPEN_METEO_V1 (CC-BY 4.0)',
      observationType: 'CURRENT_MODELLED_OBSERVATION',
      conditionCode: wCode,
      conditionLabel: WMO_LABELS[wCode] || `WMO Code ${wCode}`,
      precipitationMm: Number(cur.precipitation ?? 0),
      rainMm: Number(cur.rain ?? 0),
      fogIndicator,
      atmosphericVisibilityMetres: Number.isFinite(atmVisM) ? atmVisM : null,
      windSpeedKmh: cur.wind_speed_10m != null ? Number(cur.wind_speed_10m) : null,
      temperatureC: cur.temperature_2m != null ? Number(cur.temperature_2m) : null,
      hourlyForecastPreview: forecastPreview,
      sightDistanceCaveat:
        'Atmospheric meteorological visibility is NOT roadway geometric Stopping Sight Distance (SSD); curve sightlines, headlight beam reach (~45-85m low/high beam), and vegetation control actual night visibility.',
      observedAt: cur.time ? new Date(cur.time) : new Date(),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000)
    };

    await WeatherObservation.findOneAndUpdate({ cacheKey }, { $set: payload }, { upsert: true }).catch(() => {});

    return {
      ...payload,
      available: true,
      cacheHit: false
    };
  } catch (err) {
    return {
      available: false,
      provider: 'OPEN_METEO_V1',
      status: 'WEATHER_UNAVAILABLE',
      conditionLabel: 'Weather Feed Temporarily Unavailable',
      precipitationMm: null,
      rainMm: null,
      fogIndicator: false,
      atmosphericVisibilityMetres: null,
      sightDistanceCaveat: 'Weather feed offline; no rainfall or fog values fabricated.',
      error: err.message
    };
  }
}

/**
 * 10.6 Transparent Engineering Stopping Sight Distance (SSD) Calculator
 * v = V / 3.6
 * d_react = v * t_r
 * d_brake = v^2 / (2 * g * f)
 */
export function calculateStoppingSightDistance({
  speedKmh = 60,
  reactionTimeSec = 2.5,
  surfaceCondition = 'DRY_ASPHALT', // DRY_ASPHALT | WET_ASPHALT | DISTRESSED_GRAVEL | CUSTOM
  customFriction = null,
  verifiedAvailableSightDistanceM = null,
  isHypotheticalSightInput = false
} = {}) {
  const defaultFrictions = {
    DRY_ASPHALT: 0.35,
    WET_ASPHALT: 0.25,
    DISTRESSED_GRAVEL: 0.2
  };
  const f =
    customFriction != null && Number(customFriction) > 0.05
      ? Number(customFriction)
      : defaultFrictions[surfaceCondition] || 0.35;
  const tr = clamp(Number(reactionTimeSec) || 2.5, 0.8, 5.0);
  const V = clamp(Number(speedKmh) || 60, 10, 150);
  const g = 9.81;

  const vMs = V / 3.6;
  const reactionDistanceM = roundTo(vMs * tr, 1);
  const brakingDistanceM = roundTo((vMs * vMs) / (2 * g * f), 1);
  const totalStoppingDistanceM = roundTo(reactionDistanceM + brakingDistanceM, 1);

  let availableSightM = null;
  let sightDistanceStatus = 'UNKNOWN_NOT_VERIFIED';
  let potentialVisibilityDeficitM = null;

  if (verifiedAvailableSightDistanceM != null && Number.isFinite(Number(verifiedAvailableSightDistanceM))) {
    availableSightM = roundTo(Number(verifiedAvailableSightDistanceM), 1);
    sightDistanceStatus = isHypotheticalSightInput
      ? 'HYPOTHETICAL_SCENARIO_INPUT'
      : 'FIELD_VERIFIED_SIGHT_DISTANCE';
    potentialVisibilityDeficitM = roundTo(Math.max(0, totalStoppingDistanceM - availableSightM), 1);
  }

  return {
    analysisLabel: isHypotheticalSightInput
      ? 'HYPOTHETICAL SCENARIO ANALYSIS — Simplified level-road kinematic demonstration, not a certified safe-driving speed.'
      : 'ENGINEERING KINEMATIC APPROXIMATION (Level-Road IRC:73 Perception-Reaction + Braking Screening)',
    assumptions: {
      speedKmh: V,
      velocityMs: roundTo(vMs, 2),
      reactionTimeSec: tr,
      surfaceCondition,
      frictionCoefficient: f,
      gravityMs2: g
    },
    reactionDistanceM,
    brakingDistanceM,
    totalStoppingDistanceM,
    availableSightDistanceM: availableSightM,
    sightDistanceStatus,
    potentialVisibilityDeficitM,
    exceedsLowBeamHeadlightReach65m: totalStoppingDistanceM > 65
  };
}

/**
 * 10.3 & 10.4 Multi-Factor Segment NightSight Assessment (NO blanket nighttime multiplier)
 */
export async function evaluateSegmentNightVisibility({
  segment,
  osmLitTag = null,
  nearbyStreetLampsCount = 0,
  weather = null,
  signGapStatus = 'INSUFFICIENT_SURVEY_COVERAGE',
  persist = false
}) {
  const [survey, markingObs] = await Promise.all([
    RoadSurvey.findOne({ segmentCode: segment.segmentCode, verificationStatus: 'CONFIRMED' })
      .sort({ surveyDate: -1 })
      .lean()
      .catch(() => null),
    RoadMarkingObservation.findOne({ segmentCode: segment.segmentCode })
      .sort({ observedAt: -1 })
      .lean()
      .catch(() => null)
  ]);

  let lightingStatus = 'LIGHTING_UNKNOWN';
  let lightingSource = 'OSM lit tag absent and no field survey recorded -> LIGHTING_UNKNOWN (not assumed unlit).';

  if (survey?.observedFeatures?.lightingStatus && survey.observedFeatures.lightingStatus !== 'LIGHTING_UNKNOWN') {
    lightingStatus = survey.observedFeatures.lightingStatus;
    lightingSource = `Field RoadAudit Survey (${survey.surveyCode})`;
  } else if (osmLitTag === 'yes' || osmLitTag === '24/7' || nearbyStreetLampsCount > 0) {
    lightingStatus = 'LIGHTING_CONFIRMED';
    lightingSource = nearbyStreetLampsCount > 0 ? `${nearbyStreetLampsCount} OSM street_lamp node(s)` : 'OpenStreetMap lit=yes tag';
  } else if (osmLitTag === 'no') {
    lightingStatus = 'UNLIT_CONFIRMED';
    lightingSource = 'OpenStreetMap explicit lit=no tag';
  }

  const cf = segment.contextualFeatures || {};
  const ctx = segment.contexts || [];
  const factors = [];
  const interventions = [];
  let attentionRaw = 0;

  // Multi-factor causal screening (tangent open road with no conflicts does NOT get artificial night inflation)
  if (ctx.includes('sharp_curve') || (cf.curvatureDegPer100m || 0) >= 16) {
    attentionRaw += 26;
    factors.push(`Horizontal curve (${cf.curvatureDegPer100m}°/100m) limits nighttime low-beam preview sightline`);
    interventions.push('Reflective curve chevron markers (IRC:67) & bi-directional reflective road studs');
  }

  if (ctx.includes('junction') || (cf.junctionCount75m || 0) >= 1) {
    attentionRaw += 22;
    factors.push(`At-grade rural junction (${cf.junctionCount75m} intersecting leg(s)) creates unlit lateral crossing conflict`);
    interventions.push('Rural junction illumination assessment & minor-road reflective warning signage');
  }

  if (ctx.includes('village_core') || ctx.includes('village_entrance') || ctx.includes('school_zone')) {
    attentionRaw += 24;
    factors.push('Rural settlement / pedestrian & unlit two-wheeler/agricultural movement frontage');
    interventions.push('Village transition illumination & thermoplastic edge-line delineation');
  }

  if (segment.infrastructure?.roadsideHazards === 'HIGH' || segment.infrastructure?.pavedShoulder === 'NO') {
    attentionRaw += 14;
    factors.push('Narrow/unconfirmed shoulder recovery margin at night');
    interventions.push('Roadside hazard delineators (IRC:79) & vegetation sightline clearance check');
  }

  if (lightingStatus === 'UNLIT_CONFIRMED' && attentionRaw > 0) {
    attentionRaw += 18;
    factors.push('Confirmed unlit conflict zone');
  } else if (lightingStatus === 'LIGHTING_UNKNOWN' && attentionRaw >= 22) {
    lightingStatus = 'LIGHTING_REQUIRES_INSPECTION';
    lightingSource = 'High-conflict curve/junction/settlement with unverified lighting -> targeted night inspection required';
    attentionRaw += 10;
  } else if (lightingStatus === 'LIGHTING_CONFIRMED') {
    attentionRaw = Math.max(0, attentionRaw - 14);
    factors.push('Confirmed street lighting partially mitigates dark conflict visibility deficit');
  }

  const markingCondition = markingObs?.overallCondition || survey?.observedFeatures?.markingCondition || 'UNKNOWN';
  if (markingCondition === 'MISSING_OR_OBSCURED' || markingCondition === 'POTENTIALLY_FADED') {
    attentionRaw += 16;
    factors.push(`Observed road marking condition: ${markingCondition}`);
    interventions.push('Thermoplastic centre/edge line repainting & reflective pavement studs (IRC:35)');
  }

  if (signGapStatus === 'POSSIBLE_SIGNAGE_GAP' || signGapStatus === 'SIGN_CONDITION_REVIEW') {
    attentionRaw += 10;
    factors.push(`Night retroreflective warning cue uncertainty (${signGapStatus})`);
    interventions.push('Retroreflective warning sign inspection');
  }

  const isWetOrFog = Boolean(weather?.rainMm > 0.2 || weather?.fogIndicator);
  if (isWetOrFog && attentionRaw > 0) {
    attentionRaw += 12;
    factors.push('Wet pavement / fog reduces stopping friction and headlight contrast');
  }

  const refSpeed =
    segment.speedEstimate?.centralEstimateKmh ??
    segment.benchmark?.candidateBenchmarkKmh ??
    60;
  const ssd = calculateStoppingSightDistance({
    speedKmh: refSpeed,
    surfaceCondition: isWetOrFog ? 'WET_ASPHALT' : 'DRY_ASPHALT',
    verifiedAvailableSightDistanceM: null,
    isHypotheticalSightInput: false
  });

  if (ssd.exceedsLowBeamHeadlightReach65m && lightingStatus !== 'LIGHTING_CONFIRMED') {
    attentionRaw += 10;
    factors.push(
      `Estimated stopping distance (${ssd.totalStoppingDistanceM}m at ${refSpeed} km/h) exceeds typical ~65m low-beam headlight visibility`
    );
    interventions.push('Speed management review & night sight-distance verification');
  }

  const nightAttentionScore = roundTo(clamp(attentionRaw, 0, 100), 1);
  const confidence = roundTo(
    clamp(
      0.35 +
        (lightingStatus === 'LIGHTING_CONFIRMED' || lightingStatus === 'UNLIT_CONFIRMED' ? 0.25 : 0) +
        (markingCondition !== 'UNKNOWN' ? 0.2 : 0) +
        (weather?.available ? 0.1 : 0),
      0.2,
      0.95
    ),
    2
  );

  const uniqueInterventions = Array.from(new Set(interventions));
  const result = {
    corridorId: segment.corridorId,
    segmentId: segment._id,
    segmentCode: segment.segmentCode,
    lightingStatus,
    lightingSource,
    markingStatus: markingCondition,
    nightAttentionScore,
    nightRiskFactors: factors,
    stoppingDistanceEvaluation: ssd,
    candidateVisibilityInterventions: uniqueInterventions,
    confidence
  };

  if (persist && segment._id && segment.corridorId) {
    await NightVisibilityAssessment.findOneAndUpdate(
      { segmentId: segment._id },
      { $set: result },
      { upsert: true }
    ).catch(() => {});
  }

  return result;
}
