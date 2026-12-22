import fs from 'fs';
import path from 'path';
import { env } from '../../config/env.js';
import {
  Corridor,
  RoadSegment,
  HistoricalCrashRecord,
  ScientificEvidenceObservation
} from '../../models/index.js';
import { CV_MODEL_REGISTRY } from '../v9/cvDetectionService.js';
import {
  createScientificObservation,
  V11_FIELD_COLLECTION_SAFETY_NOTICE
} from './scientificEvidenceService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V11 Phase 2 — Historical Crash Intelligence, ERA5 Weather Archive,
 * SignAudit Workflow, CIT Kundrathur Student Template & Mobile Offline Queue Sync
 */

export const CRASH_RISK_CLASSIFICATIONS = [
  'OFFICIALLY_DECLARED_BLACKSPOT',
  'OBSERVED_CRASH_CLUSTER',
  'MODEL_IDENTIFIED_RISK',
  'INSUFFICIENT_EVIDENCE'
];

export const MORTH_TAMIL_NADU_CONTEXTUAL_EVIDENCE = {
  evidenceCategory: 'CONTEXTUAL_EVIDENCE_ONLY',
  sourceOrganisation: 'Ministry of Road Transport and Highways (MoRTH), Transport Research Wing, Govt. of India',
  sourceReport: 'Road Accidents in India (2022 & 2023 Annual Reports)',
  sourceUrl: 'https://morth.nic.in/road-accident-in-india',
  allocationRule:
    'STATE_AGGREGATE_ONLY — MUST NEVER be disaggregated or allocated to individual 100m NH-332 or SH-58 segments.',
  annualFigures: [
    {
      year: 2022,
      state: 'Tamil Nadu',
      totalRoadAccidents: 64105,
      nationalRankByAccidents: 1,
      totalFatalities: 17884,
      nationalRankByFatalities: 2,
      nationalHighwayAccidents: 18972
    },
    {
      year: 2023,
      state: 'Tamil Nadu',
      totalRoadAccidents: 67213,
      nationalRankByAccidents: 1,
      totalFatalities: 18347,
      nationalRankByFatalities: 2,
      overspeedingCitedAccidents: 13363,
      overspeedingCitedFatalities: 3932
    }
  ],
  corridorContextNotes: [
    'NH-332 (Villupuram–Puducherry corridor) and SH-58 (Chengalpattu–Kancheepuram–Thiruttani arterial) are documented in Tamil Nadu Highways / TNRSP-II / MoRTH district safety analyses as high-volume mixed-traffic rural corridors.',
    'Segment-level GPS crash coordinates from iRAD / eDAR / TN Police require formal government authorisation and are NOT fabricated.'
  ]
};

/**
 * Historical Crash Intelligence & Screening Report (Section 8)
 */
export async function buildHistoricalCrashIntelligenceReport({ corridorId = null, startDate = null, endDate = null } = {}) {
  const segFilter = corridorId ? { corridorId } : {};
  const crashFilter = {
    provenanceStatus: { $in: ['AUTHORISED_IMPORT', 'PUBLIC_BLACKSPOT_RECORD'] },
    ...(corridorId ? { corridorId } : {})
  };
  if (startDate || endDate) {
    crashFilter.crashDate = {};
    if (startDate) crashFilter.crashDate.$gte = new Date(startDate);
    if (endDate) crashFilter.crashDate.$lte = new Date(endDate);
  }

  const [corridors, segments, genuineCrashes, sciCrashes] = await Promise.all([
    Corridor.find(corridorId ? { _id: corridorId } : {}).lean(),
    RoadSegment.find(segFilter).lean(),
    HistoricalCrashRecord.find(crashFilter).lean(),
    ScientificEvidenceObservation.find({
      observationType: 'HISTORICAL_CRASH_REFERENCE',
      isEmpiricalEligible: true,
      ...(corridorId ? { corridorId } : {})
    }).lean()
  ]);

  // Combine valid segment-level georeferenced crash records ONLY (reject DISTRICT_AGGREGATE_ONLY from segment allocation!)
  const segmentLevelCrashes = [];
  let rejectedDistrictAggregateCount = 0;

  for (const c of genuineCrashes) {
    segmentLevelCrashes.push({
      id: String(c._id),
      segmentCode: c.segmentCode || null,
      severity: c.severity || 'UNKNOWN',
      lighting: c.lightingCondition || 'UNKNOWN',
      locationPrecision: c.location?.coordinates?.length === 2 ? 'EXACT_GPS' : 'UNKNOWN',
      isOfficialBlackspot: c.provenanceStatus === 'PUBLIC_BLACKSPOT_RECORD',
      casualties: Number(c.fatalities || 0) + Number(c.grievousInjuries || 0) + Number(c.minorInjuries || 0)
    });
  }

  for (const sc of sciCrashes) {
    const p = sc.structuredPayload || {};
    if (String(p.locationPrecision || '').toUpperCase() === 'DISTRICT_AGGREGATE_ONLY') {
      rejectedDistrictAggregateCount += 1;
      continue;
    }
    segmentLevelCrashes.push({
      id: sc.observationId,
      segmentCode: sc.stableSegmentCode || null,
      severity: p.severity || 'UNKNOWN',
      lighting: sc.dayNightCondition || 'UNKNOWN',
      locationPrecision: p.locationPrecision || 'EXACT_GPS',
      isOfficialBlackspot: Boolean(p.officiallyDeclaredBlackspot),
      casualties: Number(p.casualties || 0)
    });
  }

  const severityDistribution = {};
  const lightingDistribution = { DAYTIME: 0, NIGHTTIME: 0, TWILIGHT: 0, UNKNOWN: 0 };
  const crashesBySegment = new Map();
  const officialBlackspotSegments = new Set();

  for (const c of segmentLevelCrashes) {
    severityDistribution[c.severity] = (severityDistribution[c.severity] || 0) + 1;
    const lKey = String(c.lighting || 'UNKNOWN').toUpperCase();
    if (lKey.includes('NIGHT') || lKey.includes('DARK')) lightingDistribution.NIGHTTIME += 1;
    else if (lKey.includes('DAY')) lightingDistribution.DAYTIME += 1;
    else if (lKey.includes('TWILIGHT') || lKey.includes('DUSK') || lKey.includes('DAWN')) lightingDistribution.TWILIGHT += 1;
    else lightingDistribution.UNKNOWN += 1;

    if (c.segmentCode) {
      crashesBySegment.set(c.segmentCode, (crashesBySegment.get(c.segmentCode) || 0) + 1);
      if (c.isOfficialBlackspot) officialBlackspotSegments.add(c.segmentCode);
    }
  }

  // Classify every segment into the 4 strict labels
  const classificationCounts = {
    OFFICIALLY_DECLARED_BLACKSPOT: 0,
    OBSERVED_CRASH_CLUSTER: 0,
    MODEL_IDENTIFIED_RISK: 0,
    INSUFFICIENT_EVIDENCE: 0
  };
  const flaggedSegments = [];

  for (const s of segments) {
    const cnt = crashesBySegment.get(s.segmentCode) || 0;
    const dec = s.quickSummary?.decisionClass;
    let label = 'INSUFFICIENT_EVIDENCE';
    if (officialBlackspotSegments.has(s.segmentCode)) {
      label = 'OFFICIALLY_DECLARED_BLACKSPOT';
    } else if (cnt >= 3) {
      label = 'OBSERVED_CRASH_CLUSTER';
    } else if (dec === 'PRIORITY_REVIEW' || (s.quickSummary?.safetyPriorityScore ?? 0) >= 40) {
      label = 'MODEL_IDENTIFIED_RISK';
    }
    classificationCounts[label] += 1;
    if (label !== 'INSUFFICIENT_EVIDENCE') {
      flaggedSegments.push({
        segmentCode: s.segmentCode,
        classification: label,
        matchedCrashCount: cnt,
        modelPriorityScore: s.quickSummary?.safetyPriorityScore ?? null
      });
    }
  }

  return {
    calculatedAt: new Date().toISOString(),
    resultCategory: segmentLevelCrashes.length > 0 ? 'EMPIRICAL_FIELD_RESULTS' : 'CONTEXTUAL_EVIDENCE_ONLY',
    segmentLevelCrashStatus:
      segmentLevelCrashes.length >= 10
        ? 'SEGMENT_CRASH_DATA_AVAILABLE'
        : segmentLevelCrashes.length > 0
          ? 'INSUFFICIENT_SEGMENT_CRASH_RECORDS'
          : 'NO_AUTHORISED_SEGMENT_CRASH_RECORDS_IMPORTED',
    corridorsCovered: corridors.map((c) => ({ id: String(c._id), ref: c.highwayRef, name: c.name })),
    totals: {
      totalSegments: segments.length,
      segmentLevelVerifiedCrashes: segmentLevelCrashes.length,
      rejectedDistrictAggregateFromSegmentAllocation: rejectedDistrictAggregateCount,
      exposureAdjustedRateComputed: false,
      exposureAdjustedRateReason: 'No verified AADT / vehicle-km exposure counts available for NH-332 or SH-58.'
    },
    severityDistribution,
    dayVsNightDistribution: lightingDistribution,
    fourTierSegmentClassificationCounts: classificationCounts,
    flaggedSegments: flaggedSegments.slice(0, 40),
    contextualStateEvidence: MORTH_TAMIL_NADU_CONTEXTUAL_EVIDENCE,
    piiExclusionNotice:
      'Victim names, FIR informant identities, licence plates, and phone numbers are strictly excluded from ingestion and storage.'
  };
}

/**
 * Historical Open-Meteo ERA5 Weather Analysis & Night Visibility Field Checklist (Section 10)
 */
export function buildHistoricalWeatherAndNightChecklistReport({ corridorSlug = null } = {}) {
  const weatherPath = path.join(env.ROOT_DIR, 'datasets', 'cached', 'openmeteo_historical_weather_nh332_sh58.json');
  if (!fs.existsSync(weatherPath)) {
    return {
      available: false,
      reason: 'Cached Open-Meteo ERA5 weather file not found. Run `node scripts/fetchPhase2OpenDatasets.mjs`.'
    };
  }

  const raw = JSON.parse(fs.readFileSync(weatherPath, 'utf8'));
  const summaries = [];

  for (const [slug, data] of Object.entries(raw.corridors || {})) {
    if (corridorSlug && slug !== corridorSlug) continue;
    const h = data.hourly || {};
    const d = data.daily || {};
    const times = h.time || [];
    const temps = (h.temperature_2m || []).filter(Number.isFinite);
    const precip = (h.precipitation || []).filter(Number.isFinite);
    const clouds = (h.cloud_cover || []).filter(Number.isFinite);
    const codes = h.weather_code || [];

    const rainyHours = precip.filter((p) => p > 0.2).length;
    const heavyRainHours = precip.filter((p) => p >= 5.0).length;
    const overcastNightHours = times.filter((t, idx) => {
      const hr = Number(String(t).slice(11, 13));
      const isNight = hr < 6 || hr >= 18;
      return isNight && Number(h.cloud_cover?.[idx] ?? 0) >= 75;
    }).length;
    const rainyNightHours = times.filter((t, idx) => {
      const hr = Number(String(t).slice(11, 13));
      const isNight = hr < 6 || hr >= 18;
      return isNight && Number(h.precipitation?.[idx] ?? 0) > 0.2;
    }).length;
    const fogCodeHours = codes.filter((c) => c === 45 || c === 48).length;

    summaries.push({
      corridorSlug: slug,
      corridorCode: data.corridorCode,
      corridorName: data.corridorName,
      coordinates: { latitude: data.latitude, longitude: data.longitude },
      elevationM: data.elevationM,
      hourlyObservationCount: times.length,
      dailyObservationCount: (d.time || []).length,
      sunriseRangeLocal: d.sunrise?.length ? [d.sunrise[0].slice(11), d.sunrise[d.sunrise.length - 1].slice(11)] : null,
      sunsetRangeLocal: d.sunset?.length ? [d.sunset[0].slice(11), d.sunset[d.sunset.length - 1].slice(11)] : null,
      meanTemperatureC: temps.length ? roundTo(temps.reduce((s, v) => s + v, 0) / temps.length, 1) : null,
      totalPrecipitationMm: roundTo(precip.reduce((s, v) => s + v, 0), 1),
      rainyHoursCount: rainyHours,
      rainyHoursPct: times.length ? roundTo((rainyHours / times.length) * 100, 1) : 0,
      heavyRainHoursCount: heavyRainHours,
      rainyNightHoursCount: rainyNightHours,
      overcastNightHoursCount: overcastNightHours,
      fogIndicatorHoursCount: fogCodeHours,
      meanCloudCoverPct: clouds.length ? roundTo(clouds.reduce((s, v) => s + v, 0) / clouds.length, 1) : null
    });
  }

  return {
    available: true,
    datasetId: raw.datasetId,
    provider: raw.provider,
    sourceUrl: raw.sourceUrl,
    retrievedAt: raw.retrievedAt,
    temporalCoverage: raw.temporalCoverage,
    spatialResolution: raw.spatialResolution,
    measurementOrModelStatus: raw.measurementOrModelStatus,
    licence: raw.licence,
    attribution: raw.attribution,
    reliabilityLimitations: raw.reliabilityLimitations,
    corridors: summaries,
    nightVisibilityFieldInspectionChecklist: [
      {
        itemId: 'NV-CHK-01',
        category: 'Streetlight Inventory',
        task: 'Count working vs non-working poles along village transitions and junctions (never fabricate lighting from OSM absence).',
        equipment: 'Safety vest, GPS tablet, flashlight',
        safetyRule: 'Inspect from off-carriageway verge only.'
      },
      {
        itemId: 'NV-CHK-02',
        category: 'Calibrated Illuminance',
        task: 'Record calibrated lux readings at pedestrian crossings and bus stops (do NOT substitute smartphone photo brightness for lux).',
        equipment: 'Calibrated digital lux meter (e.g., IEC 61672 / Class A)',
        safetyRule: 'Measure during dry, dark hours (20:00–22:00 IST) with traffic observer.'
      },
      {
        itemId: 'NV-CHK-03',
        category: 'Available Geometric Sight Distance',
        task: 'Measure available sight distance at curves and rural junctions using laser rangefinder; compare against IRC:73/AASHTO required SSD.',
        equipment: 'Laser distance meter / measuring wheel, target cone',
        safetyRule: 'Two-person team with high-visibility jackets.'
      },
      {
        itemId: 'NV-CHK-04',
        category: 'Delineation & Retroreflectivity',
        task: 'Inspect edge lines, centre lines, curve chevrons, and bi-directional road studs for wear, mud, or foliage occlusion.',
        equipment: 'Retroreflectometer (preferred) or paired daylight/nighttime audit form',
        safetyRule: 'Capture anonymised photos with zero identifiable faces or licence plates.'
      }
    ],
    signageAuditCapabilityNote: {
      activeDetector: CV_MODEL_REGISTRY.objectDetector.modelName,
      supportedCocoSignClasses: ['stop sign', 'traffic light'],
      ocrEngine: CV_MODEL_REGISTRY.ocrEngine.modelName,
      indianIrc67SpecialisedModelInstalled: false,
      privacyAnonymisationRule:
        'Blur human faces and vehicle registration plates before uploading road photos; max 5 MB JPEG/PNG/WebP enforced by imageUploadMiddleware.'
    }
  };
}

/**
 * Simplified Student Field Collection CSV Template — CIT Kundrathur Pilot (Section 13)
 * Strictly tagged pilotScope=CIT_KUNDRATHUR_STUDENT_PILOT so it NEVER contaminates NH-332 / SH-58!
 */
export function generateCitKundrathurStudentCsvTemplate() {
  const headers = [
    'pilotScope',
    'corridorCode',
    'observationType',
    'latitude',
    'longitude',
    'observedAt',
    'directionOfTravel',
    'measurementValue',
    'measurementUnit',
    'featureObserved',
    'conditionOrNotes',
    'dayNightCondition',
    'gpsAccuracyMetres',
    'consentGranted',
    'evidenceCategory',
    'isSyntheticExample'
  ];
  const exampleRow =
    'CIT_KUNDRATHUR_STUDENT_PILOT,CIT-KUNDRATHUR,ROAD_SIGN_INSPECTION,12.9715,80.0431,2026-12-21T10:00:00Z,FORWARD,40,km/h,SPEED_LIMIT_SIGN_OR_CROSSING,SYNTHETIC EXAMPLE NEAR CIT KUNDRATHUR GATE — EXCLUDED FROM NH332/SH58,DAYTIME,5.0,true,DEMONSTRATION_FIXTURE,true';

  const csv = [
    '# SpeedTwin V11 — Simplified Student Field Collection Template (CIT Kundrathur Campus Area)',
    `# SAFETY: ${V11_FIELD_COLLECTION_SAFETY_NOTICE}`,
    '# ISOLATION RULE: Records tagged CIT_KUNDRATHUR_STUDENT_PILOT are strictly isolated from NH-332 & SH-58 rural corridor evaluations.',
    '# PRIVACY: Never include student names, phone numbers, email addresses, faces, or vehicle licence plates.',
    headers.join(','),
    exampleRow
  ].join('\n') + '\n';

  return {
    filename: 'v11_cit_kundrathur_student_field_template.csv',
    pilotScope: 'CIT_KUNDRATHUR_STUDENT_PILOT',
    csv
  };
}

/**
 * Mobile Offline Field Observation Queue Synchronisation (Section 13)
 * Accepts queued observations captured offline, enforces idempotent deduplication,
 * rejects invalid coordinates/units/PII, and keeps all new records in PENDING_REVIEW until human approval.
 */
export async function syncOfflineFieldQueue({
  deviceQueueId = 'mobile-offline-queue',
  pilotScope = 'RURAL_CORRIDOR',
  observations = [],
  actor = 'Mobile Field Collector'
} = {}) {
  if (!Array.isArray(observations) || observations.length === 0) {
    const err = new Error('observations must be a non-empty array.');
    err.statusCode = 400;
    throw err;
  }

  const MAX_SYNC = 200;
  const slice = observations.slice(0, MAX_SYNC);
  const synced = [];
  const duplicates = [];
  const rejected = [];

  for (let i = 0; i < slice.length; i++) {
    const raw = slice[i] || {};
    const clientLocalId = raw.clientLocalId || `local-${i + 1}`;
    const payload = {
      ...raw,
      evidenceCategory:
        raw.isSyntheticExample === true ? 'DEMONSTRATION_FIXTURE' : 'UNVERIFIED_FIELD_OBSERVATION',
      dataSource: raw.dataSource || `MOBILE_OFFLINE_SYNC:${deviceQueueId}`,
      structuredPayload: {
        ...(raw.structuredPayload || {}),
        clientLocalId,
        deviceQueueId,
        pilotScope: raw.pilotScope || pilotScope,
        capturedOffline: true
      }
    };

    const res = await createScientificObservation(payload, { actor });
    if (res.accepted) {
      synced.push({
        clientLocalId,
        observationId: res.observation.observationId,
        verificationStatus: res.observation.verificationStatus,
        isEmpiricalEligible: res.observation.isEmpiricalEligible
      });
    } else if (res.errors?.includes('DUPLICATE_OBSERVATION')) {
      duplicates.push({ clientLocalId, duplicateOf: res.duplicateOf || null });
    } else {
      rejected.push({ clientLocalId, errors: res.errors });
    }
  }

  return {
    deviceQueueId,
    pilotScope,
    submittedCount: observations.length,
    processedCount: slice.length,
    truncatedAtMaxSync: observations.length > MAX_SYNC ? MAX_SYNC : null,
    syncedCount: synced.length,
    duplicateCount: duplicates.length,
    rejectedCount: rejected.length,
    requiresHumanVerificationNotice:
      'All synced field observations enter PENDING_REVIEW (UNVERIFIED_FIELD_OBSERVATION) and require explicit reviewer approval before entering empirical validation.',
    synced,
    duplicates,
    rejected
  };
}
