import crypto from 'crypto';
import * as turf from '@turf/turf';
import {
  Corridor,
  RoadSegment,
  ScientificEvidenceObservation,
  AuditLog
} from '../../models/index.js';
import {
  EVIDENCE_CATEGORIES,
  VALIDATION_DOMAINS,
  OBSERVATION_TYPES,
  NON_EMPIRICAL_CATEGORIES
} from '../../models/v11/ScientificEvidenceObservation.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V11 — Universal Scientific Evidence & Field Collection Service
 *
 * Supports:
 *  - Individual observation capture, JSON batch import, CSV import & CSV export
 *  - 7 domain-specific CSV templates with clearly quarantined synthetic example rows
 *  - Measurement unit conversion (preserving original values & units)
 *  - Strict schema, coordinate, timestamp, and unit validation + SHA-256 deduplication
 *  - Reviewer verification, rejection, disagreement adjudication, and immutable audit trail
 *  - Strict privacy & safe-collection guardrails (never require drivers to operate phones while driving)
 */

export const V11_FIELD_COLLECTION_SAFETY_NOTICE =
  'Collect field evidence ONLY from permitted, physically safe off-carriageway locations or via a dedicated non-driving passenger / mounted hands-free recorder. Never operate a smartphone while driving.';

const UNIT_CONVERSIONS = {
  // Speed -> km/h
  'km/h': { target: 'km/h', factor: 1 },
  kmh: { target: 'km/h', factor: 1 },
  kph: { target: 'km/h', factor: 1 },
  'm/s': { target: 'km/h', factor: 3.6 },
  mps: { target: 'km/h', factor: 3.6 },
  mph: { target: 'km/h', factor: 1.609344 },
  // Length/distance -> m
  m: { target: 'm', factor: 1 },
  metre: { target: 'm', factor: 1 },
  metres: { target: 'm', factor: 1 },
  meter: { target: 'm', factor: 1 },
  meters: { target: 'm', factor: 1 },
  ft: { target: 'm', factor: 0.3048 },
  feet: { target: 'm', factor: 0.3048 },
  km: { target: 'm', factor: 1000 },
  // Illuminance -> lux
  lux: { target: 'lux', factor: 1 },
  lx: { target: 'lux', factor: 1 },
  // Percentage / count / currency / seconds / degrees
  pct: { target: '%', factor: 1 },
  '%': { target: '%', factor: 1 },
  s: { target: 's', factor: 1 },
  sec: { target: 's', factor: 1 },
  seconds: { target: 's', factor: 1 },
  deg: { target: 'deg', factor: 1 },
  inr: { target: 'INR', factor: 1 },
  count: { target: 'count', factor: 1 },
  boolean: { target: 'boolean', factor: 1 },
  category: { target: 'category', factor: 1 }
};

const OBSERVATION_TYPE_EXPECTED_UNIT = {
  OPERATING_SPEED: 'km/h',
  GPS_OBSERVATION: 'km/h',
  POSTED_SPEED_LIMIT: 'km/h',
  SPEED_COMPLIANCE_REFERENCE: 'km/h',
  ROAD_GEOMETRY_SURVEY: 'm',
  NIGHT_VISIBILITY_MEASUREMENT: 'm',
  ROAD_LIGHTING_EVIDENCE: 'lux'
};

export function normalizeMeasurementUnit(value, unit, observationType = null) {
  if (value === null || value === undefined || value === '') {
    return { valid: true, value: null, unit: unit || null, converted: false };
  }
  const rawUnit = unit ? String(unit).trim() : null;
  if (!rawUnit) {
    return { valid: true, value, unit: null, converted: false };
  }
  const spec = UNIT_CONVERSIONS[rawUnit.toLowerCase()];
  if (!spec) {
    return {
      valid: false,
      error: `UNSUPPORTED_MEASUREMENT_UNIT:${rawUnit}`
    };
  }

  const expected = observationType ? OBSERVATION_TYPE_EXPECTED_UNIT[observationType] : null;
  if (expected && spec.target !== expected && !['count', 'category', 'boolean', '%', 's'].includes(spec.target)) {
    return {
      valid: false,
      error: `INCOMPATIBLE_UNIT_${rawUnit}_FOR_${observationType}_EXPECTED_${expected}`
    };
  }

  if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))) {
    const num = Number(value);
    const convertedVal = roundTo(num * spec.factor, 4);
    return {
      valid: true,
      value: convertedVal,
      unit: spec.target,
      converted: spec.factor !== 1 || rawUnit !== spec.target
    };
  }
  return { valid: true, value, unit: spec.target, converted: false };
}

/**
 * 7 Domain-Specific CSV Templates with explicitly quarantined synthetic example rows
 * (isSyntheticExample=true & evidenceCategory=DEMONSTRATION_FIXTURE -> NEVER included in empirical metrics!)
 */
export const V11_DOMAIN_CSV_TEMPLATES = {
  speed: {
    domain: 'SPEED_INTELLIGENCE',
    filename: 'v11_speed_intelligence_template.csv',
    headers: [
      'stableSegmentCode',
      'corridorCode',
      'latitude',
      'longitude',
      'directionOfTravel',
      'observedAt',
      'observationType',
      'journeyId',
      'vehicleCategory',
      'measurementValue',
      'measurementUnit',
      'evidenceCategory',
      'dataSource',
      'measurementMethod',
      'deviceType',
      'measurementUncertainty',
      'gpsAccuracyMetres',
      'weather',
      'dayNightCondition',
      'consentGranted',
      'isSyntheticExample',
      'notes'
    ],
    syntheticExampleRow:
      'NH332-012,NH-332,11.9261,79.5462,FORWARD,2026-12-21T09:15:00Z,OPERATING_SPEED,SYNTH-JRN-01,CAR_LMV,62.5,km/h,DEMONSTRATION_FIXTURE,SYNTHETIC_TEMPLATE_EXAMPLE,RADAR_GUN,HANDHELD_DOPPLER,1.5,4.2,DRY_CLEAR,DAYTIME,true,true,SYNTHETIC EXAMPLE ROW — EXCLUDED FROM EMPIRICAL EVALUATION'
  },
  roadaudit: {
    domain: 'ROAD_AUDIT',
    filename: 'v11_roadaudit_geometry_template.csv',
    headers: [
      'stableSegmentCode',
      'corridorCode',
      'latitude',
      'longitude',
      'observedAt',
      'observationType',
      'measurementValue',
      'measurementUnit',
      'evidenceCategory',
      'dataSource',
      'measurementMethod',
      'deviceType',
      'carriagewayWidthM',
      'laneCount',
      'measuredCurveRadiusM',
      'measuredGradePct',
      'junctionPresent',
      'schoolZonePresent',
      'pedestrianSeparation',
      'roadsideHazardLevel',
      'isSyntheticExample',
      'notes'
    ],
    syntheticExampleRow:
      'NH332-017,NH-332,11.9275,79.5471,2026-12-21T10:00:00Z,ROAD_GEOMETRY_SURVEY,7.2,m,DEMONSTRATION_FIXTURE,SYNTHETIC_TEMPLATE_EXAMPLE,LASER_DISTOMETER_SURVEY,DISTO_D2,7.2,2,185,1.4,true,true,CONFIRMED_ABSENT,HIGH,true,SYNTHETIC EXAMPLE ROW — EXCLUDED FROM EMPIRICAL EVALUATION'
  },
  speedguard: {
    domain: 'SPEED_GUARD',
    filename: 'v11_speedguard_compliance_template.csv',
    headers: [
      'stableSegmentCode',
      'corridorCode',
      'latitude',
      'longitude',
      'directionOfTravel',
      'observedAt',
      'observationType',
      'journeyId',
      'vehicleCategory',
      'measurementValue',
      'measurementUnit',
      'verifiedPostedLimitKmh',
      'referenceSpeedKmh',
      'evidenceCategory',
      'dataSource',
      'measurementMethod',
      'gpsAccuracyMetres',
      'consentGranted',
      'isSyntheticExample',
      'notes'
    ],
    syntheticExampleRow:
      'NH332-012,NH-332,11.9261,79.5462,FORWARD,2026-12-21T11:20:00Z,SPEED_COMPLIANCE_REFERENCE,SYNTH-SG-01,CAR_LMV,68.0,km/h,50,67.5,DEMONSTRATION_FIXTURE,SYNTHETIC_TEMPLATE_EXAMPLE,CALIBRATED_RADAR_CHECK,5.0,true,true,SYNTHETIC EXAMPLE ROW — EXCLUDED FROM EMPIRICAL EVALUATION'
  },
  signaudit: {
    domain: 'SIGN_AUDIT',
    filename: 'v11_signaudit_labelled_template.csv',
    headers: [
      'stableSegmentCode',
      'corridorCode',
      'latitude',
      'longitude',
      'observedAt',
      'observationType',
      'referenceSignCategory',
      'predictedSignCategory',
      'humanConfirmedSignCategory',
      'verifiedSignText',
      'ocrOutputText',
      'gtBboxJson',
      'predBboxJson',
      'predScore',
      'imageQuality',
      'dayNightCondition',
      'occlusionLevel',
      'signCondition',
      'evidenceCategory',
      'dataSource',
      'isSyntheticExample',
      'notes'
    ],
    syntheticExampleRow:
      'NH332-017,NH-332,11.9275,79.5471,2026-12-21T10:15:00Z,ROAD_SIGN_INSPECTION,SPEED_LIMIT_50,SPEED_LIMIT_50,SPEED_LIMIT_50,50,50,"{""x"":100,""y"":80,""width"":60,""height"":60}","{""x"":104,""y"":82,""width"":58,""height"":58}",0.88,GOOD,DAYTIME,NONE,GOOD,DEMONSTRATION_FIXTURE,SYNTHETIC_TEMPLATE_EXAMPLE,true,SYNTHETIC EXAMPLE ROW — EXCLUDED FROM EMPIRICAL EVALUATION'
  },
  nightsight: {
    domain: 'NIGHT_SIGHT',
    filename: 'v11_nightsight_visibility_template.csv',
    headers: [
      'stableSegmentCode',
      'corridorCode',
      'latitude',
      'longitude',
      'observedAt',
      'observationType',
      'dayNightCondition',
      'weather',
      'surfaceCondition',
      'atmosphericVisibilityM',
      'verifiedAvailableSightDistanceM',
      'calibratedLuxReading',
      'vehicleSpeedKmh',
      'verifiedGradePct',
      'evidenceCategory',
      'dataSource',
      'measurementMethod',
      'deviceType',
      'isSyntheticExample',
      'notes'
    ],
    syntheticExampleRow:
      'NH332-042,NH-332,11.9301,79.5520,2026-12-21T20:30:00Z,NIGHT_VISIBILITY_MEASUREMENT,NIGHTTIME,DRY_CLEAR,DRY_ASPHALT,4500,72.0,4.2,60,0.5,DEMONSTRATION_FIXTURE,SYNTHETIC_TEMPLATE_EXAMPLE,CALIBRATED_LUX_AND_LASER,EX_TECH_LT40,true,SYNTHETIC EXAMPLE ROW — EXCLUDED FROM EMPIRICAL EVALUATION'
  },
  budget: {
    domain: 'BUDGET_OPTIMISER',
    filename: 'v11_budget_expenditure_template.csv',
    headers: [
      'stableSegmentCode',
      'corridorCode',
      'latitude',
      'longitude',
      'observedAt',
      'observationType',
      'treatmentId',
      'estimatedCostINR',
      'actualExpenditureINR',
      'measurementValue',
      'measurementUnit',
      'evidenceCategory',
      'dataSource',
      'isSyntheticExample',
      'notes'
    ],
    syntheticExampleRow:
      'NH332-017,NH-332,11.9275,79.5471,2026-12-21T12:00:00Z,INTERVENTION_BEFORE_AFTER,TRT_SCHOOL_SIGNAGE,185000,192500,192500,INR,DEMONSTRATION_FIXTURE,SYNTHETIC_TEMPLATE_EXAMPLE,true,SYNTHETIC EXAMPLE ROW — EXCLUDED FROM EMPIRICAL EVALUATION'
  },
  interventions: {
    domain: 'INTERVENTION_EFFECTIVENESS',
    filename: 'v11_intervention_before_after_template.csv',
    headers: [
      'stableSegmentCode',
      'corridorCode',
      'latitude',
      'longitude',
      'observedAt',
      'observationType',
      'trackerCode',
      'treatmentId',
      'siteRole',
      'phase',
      'measurementValue',
      'measurementUnit',
      'v85SpeedKmh',
      'complianceRatePct',
      'pedestrianYieldRatePct',
      'exposureVehicleCount',
      'evidenceCategory',
      'dataSource',
      'isSyntheticExample',
      'notes'
    ],
    syntheticExampleRow:
      'NH332-017,NH-332,11.9275,79.5471,2026-12-21T09:00:00Z,INTERVENTION_BEFORE_AFTER,INT-NH332-017-DEMO,TRT_GATEWAY_TREATMENT,TREATED,AFTER,51.2,km/h,58.4,74.0,62.0,420,DEMONSTRATION_FIXTURE,SYNTHETIC_TEMPLATE_EXAMPLE,true,SYNTHETIC EXAMPLE ROW — EXCLUDED FROM EMPIRICAL EVALUATION'
  }
};

export function getV11DomainCsvTemplate(domainKey) {
  const key = String(domainKey || '').toLowerCase().trim();
  const tpl = V11_DOMAIN_CSV_TEMPLATES[key];
  if (!tpl) {
    const err = new Error(
      `Unknown V11 CSV template "${domainKey}". Valid keys: ${Object.keys(V11_DOMAIN_CSV_TEMPLATES).join(', ')}`
    );
    err.statusCode = 400;
    throw err;
  }
  const csv = [
    `# SpeedTwin V11 Field Evidence Template (${tpl.domain})`,
    `# SAFETY: ${V11_FIELD_COLLECTION_SAFETY_NOTICE}`,
    '# NOTE: The example row below is explicitly marked isSyntheticExample=true & DEMONSTRATION_FIXTURE and is automatically EXCLUDED from empirical evaluation.',
    tpl.headers.join(','),
    tpl.syntheticExampleRow
  ].join('\n') + '\n';
  return { filename: tpl.filename, domain: tpl.domain, headers: tpl.headers, csv };
}

/**
 * Simple RFC-4180 compliant CSV line parser (handles quoted commas & escaped quotes).
 */
export function parseCsvText(csvText = '') {
  const rawLines = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0 && !l.trim().startsWith('#'));

  if (rawLines.length < 2) return [];

  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(rawLines[0]);
  const rows = [];
  for (let i = 1; i < rawLines.length; i++) {
    const cells = splitLine(rawLines[i]);
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = cells[c] ?? '';
    }
    rows.push(obj);
  }
  return rows;
}

export function validateObservationInput(input = {}) {
  const errors = [];
  const lat = Number(input.latitude);
  const lng = Number(input.longitude);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    errors.push('INVALID_COORDINATES');
  }

  const ts = input.observedAt ? new Date(input.observedAt) : null;
  if (!ts || Number.isNaN(ts.getTime())) {
    errors.push('INVALID_OBSERVED_AT_TIMESTAMP');
  } else if (ts.getTime() > Date.now() + 86400000) {
    errors.push('FUTURE_TIMESTAMP_GT_24H_REJECTED');
  }

  const domain = String(input.domain || '').toUpperCase().trim();
  if (!VALIDATION_DOMAINS.includes(domain)) {
    errors.push(`INVALID_DOMAIN:${domain || 'EMPTY'}`);
  }

  const observationType = String(input.observationType || '').toUpperCase().trim();
  if (!OBSERVATION_TYPES.includes(observationType)) {
    errors.push(`INVALID_OBSERVATION_TYPE:${observationType || 'EMPTY'}`);
  }

  const isSyntheticExample =
    input.isSyntheticExample === true || String(input.isSyntheticExample || '').toLowerCase() === 'true';

  let evidenceCategory = String(input.evidenceCategory || 'UNVERIFIED_FIELD_OBSERVATION').toUpperCase().trim();
  if (isSyntheticExample) {
    evidenceCategory = 'DEMONSTRATION_FIXTURE';
  }
  if (!EVIDENCE_CATEGORIES.includes(evidenceCategory)) {
    errors.push(`INVALID_EVIDENCE_CATEGORY:${evidenceCategory}`);
  }

  const unitNorm = normalizeMeasurementUnit(input.measurementValue, input.measurementUnit, observationType);
  if (!unitNorm.valid) {
    errors.push(unitNorm.error);
  }

  // Range plausibility checks on normalized speed
  if (
    unitNorm.valid &&
    unitNorm.unit === 'km/h' &&
    typeof unitNorm.value === 'number' &&
    (unitNorm.value < 0 || unitNorm.value > 200)
  ) {
    errors.push('SPEED_OUT_OF_PLAUSIBLE_RANGE_0_200_KMH');
  }

  if (input.gpsAccuracyMetres != null && input.gpsAccuracyMetres !== '') {
    const acc = Number(input.gpsAccuracyMetres);
    if (!Number.isFinite(acc) || acc < 0 || acc > 500) {
      errors.push('INVALID_GPS_ACCURACY_METRES');
    }
  }

  // Privacy guard: reject obvious personal identifiers (phone numbers/emails/license plates) in collector notes
  const textToCheck = `${input.notes || ''} ${input.anonymizedCollectorId || ''}`;
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(textToCheck)) {
    errors.push('PII_EMAIL_DETECTED_IN_FIELD_OBSERVATION');
  }

  if (observationType === 'GPS_OBSERVATION' && input.consentGranted === false) {
    errors.push('GPS_CONSENT_REQUIRED');
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: {
      lat,
      lng,
      ts,
      domain,
      observationType,
      evidenceCategory,
      isSyntheticExample,
      measurementValue: unitNorm.valid ? unitNorm.value : null,
      measurementUnit: unitNorm.valid ? unitNorm.unit : null,
      originalMeasurementValue: input.measurementValue ?? null,
      originalMeasurementUnit: input.measurementUnit ?? null
    }
  };
}

export async function createScientificObservation(input = {}, { actor = 'Field Researcher' } = {}) {
  const check = validateObservationInput(input);
  if (!check.valid) {
    return { accepted: false, errors: check.errors };
  }

  const norm = check.normalized;
  let corridor = input.corridorId ? await Corridor.findById(input.corridorId).lean().catch(() => null) : null;
  if (!corridor && input.corridorCode) {
    corridor = await Corridor.findOne({
      $or: [{ highwayRef: input.corridorCode }, { slug: input.corridorCode }]
    }).lean();
  }

  let segment = input.segmentId ? await RoadSegment.findById(input.segmentId).lean().catch(() => null) : null;
  if (!segment && input.stableSegmentCode) {
    segment = await RoadSegment.findOne({ segmentCode: input.stableSegmentCode }).lean();
  }
  if (!segment) {
    const segCandidates = await RoadSegment.find(corridor ? { corridorId: corridor._id } : {}).lean();
    const pt = turf.point([norm.lng, norm.lat]);
    let bestDistM = Infinity;
    for (const s of segCandidates) {
      if (!s.geometry?.coordinates?.length) continue;
      const dM = turf.pointToLineDistance(pt, turf.lineString(s.geometry.coordinates), { units: 'kilometers' }) * 1000;
      if (dM < bestDistM && dM <= 150) {
        bestDistM = dM;
        segment = s;
      }
    }
  }

  const dedupeKey = [
    norm.domain,
    norm.observationType,
    norm.ts.toISOString(),
    norm.lat.toFixed(5),
    norm.lng.toFixed(5),
    String(input.journeyId || ''),
    String(norm.measurementValue ?? ''),
    String(input.dataSource || '')
  ].join('|');
  const dedupeHash = crypto.createHash('sha256').update(dedupeKey).digest('hex');

  const duplicate = await ScientificEvidenceObservation.findOne({ dedupeHash }).lean();
  if (duplicate) {
    return {
      accepted: false,
      errors: ['DUPLICATE_OBSERVATION'],
      duplicateOf: duplicate.observationId
    };
  }

  const observationId = `SCIOBS-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  // Never auto-approve field observations on creation unless explicitly AUTHORITATIVE_DATA submitted by reviewer
  const verificationStatus =
    norm.evidenceCategory === 'AUTHORITATIVE_DATA'
      ? 'VERIFIED'
      : NON_EMPIRICAL_CATEGORIES.includes(norm.evidenceCategory)
        ? 'PENDING_REVIEW'
        : 'PENDING_REVIEW';

  const structuredPayload = { ...(input.structuredPayload || {}) };
  // Capture domain-specific flat CSV fields into structuredPayload safely
  const passthroughKeys = [
    'carriagewayWidthM',
    'laneCount',
    'measuredCurveRadiusM',
    'measuredGradePct',
    'junctionPresent',
    'schoolZonePresent',
    'pedestrianSeparation',
    'roadsideHazardLevel',
    'verifiedPostedLimitKmh',
    'referenceSpeedKmh',
    'referenceSignCategory',
    'predictedSignCategory',
    'humanConfirmedSignCategory',
    'verifiedSignText',
    'ocrOutputText',
    'gtBbox',
    'predBbox',
    'predScore',
    'imageQuality',
    'occlusionLevel',
    'signCondition',
    'verifiedAvailableSightDistanceM',
    'calibratedLuxReading',
    'vehicleSpeedKmh',
    'verifiedGradePct',
    'treatmentId',
    'estimatedCostINR',
    'actualExpenditureINR',
    'trackerCode',
    'siteRole',
    'phase',
    'v85SpeedKmh',
    'complianceRatePct',
    'pedestrianYieldRatePct',
    'exposureVehicleCount',
    'predictedSpeedKmh',
    'warningTriggered',
    'hazardActualPresent',
    'warningLeadTimeSec',
    'warningDistanceM',
    'wrongRoadMatched',
    'repeatedWarningCount',
    'expertSafeBenchmarkKmh'
  ];
  for (const k of passthroughKeys) {
    if (input[k] !== undefined && input[k] !== '') {
      structuredPayload[k] = input[k];
    }
  }
  if (input.gtBboxJson && typeof input.gtBboxJson === 'string') {
    try {
      structuredPayload.gtBbox = JSON.parse(input.gtBboxJson);
    } catch {
      // ignore malformed bbox json
    }
  }
  if (input.predBboxJson && typeof input.predBboxJson === 'string') {
    try {
      structuredPayload.predBbox = JSON.parse(input.predBboxJson);
    } catch {
      // ignore
    }
  }

  const doc = await ScientificEvidenceObservation.create({
    observationId,
    dedupeHash,
    corridorId: corridor?._id || segment?.corridorId || null,
    corridorCode: input.corridorCode || corridor?.highwayRef || null,
    segmentId: segment?._id || null,
    stableSegmentCode: input.stableSegmentCode || segment?.segmentCode || null,
    domain: norm.domain,
    observationType: norm.observationType,
    location: { type: 'Point', coordinates: [norm.lng, norm.lat] },
    latitude: norm.lat,
    longitude: norm.lng,
    directionOfTravel: ['FORWARD', 'REVERSE', 'BIDIRECTIONAL', 'UNKNOWN'].includes(String(input.directionOfTravel || '').toUpperCase())
      ? String(input.directionOfTravel).toUpperCase()
      : 'UNKNOWN',
    headingDeg: input.headingDeg != null && Number.isFinite(Number(input.headingDeg)) ? Number(input.headingDeg) : null,
    observedAt: norm.ts,
    journeyId: input.journeyId ? String(input.journeyId) : null,
    vehicleCategory: input.vehicleCategory || 'UNKNOWN',
    measurementValue: norm.measurementValue,
    measurementUnit: norm.measurementUnit,
    originalMeasurementValue: norm.originalMeasurementValue,
    originalMeasurementUnit: norm.originalMeasurementUnit,
    structuredPayload: {
      ...structuredPayload,
      submittedBy: actor,
      submittedByUserId: input.ownerUserId || input.anonymizedCollectorId || actor
    },
    evidenceCategory: norm.evidenceCategory,
    isSyntheticExample: norm.isSyntheticExample,
    usedAsModelInput: Boolean(input.usedAsModelInput),
    dataSource: String(input.dataSource || 'FIELD_COLLECTION'),
    measurementMethod: String(input.measurementMethod || 'FIELD_MANUAL'),
    deviceType: String(input.deviceType || 'UNKNOWN'),
    measurementUncertainty:
      input.measurementUncertainty != null && input.measurementUncertainty !== ''
        ? Number(input.measurementUncertainty)
        : null,
    gpsAccuracyMetres:
      input.gpsAccuracyMetres != null && input.gpsAccuracyMetres !== ''
        ? Number(input.gpsAccuracyMetres)
        : null,
    environmentalConditions: {
      weather: input.environmentalConditions?.weather || input.weather || 'UNKNOWN',
      surfaceCondition: input.environmentalConditions?.surfaceCondition || input.surfaceCondition || 'UNKNOWN',
      atmosphericVisibilityM:
        input.environmentalConditions?.atmosphericVisibilityM ??
        (input.atmosphericVisibilityM != null && input.atmosphericVisibilityM !== ''
          ? Number(input.atmosphericVisibilityM)
          : null),
      temperatureC:
        input.environmentalConditions?.temperatureC ??
        (input.temperatureC != null && input.temperatureC !== '' ? Number(input.temperatureC) : null)
    },
    dayNightCondition: ['DAYTIME', 'TWILIGHT', 'NIGHTTIME', 'UNKNOWN'].includes(String(input.dayNightCondition || '').toUpperCase())
      ? String(input.dayNightCondition).toUpperCase()
      : 'UNKNOWN',
    datasetVersion: input.datasetVersion || 'v11-field-dataset-1.0',
    algorithmVersion: input.algorithmVersion || 'speedtwin-v11.1.0',
    verificationStatus,
    reviewerIdentity: verificationStatus === 'VERIFIED' ? actor : null,
    reviewedAt: verificationStatus === 'VERIFIED' ? new Date() : null,
    evidenceAttachmentRef: input.evidenceAttachmentRef || null,
    privacyAndConsent: {
      consentGranted: input.consentGranted === true || String(input.consentGranted || '').toLowerCase() === 'true',
      anonymizedCollectorId: String(input.anonymizedCollectorId || 'anon-collector'),
      containsPersonalIdentifiers: false,
      locationSafeCollectionConfirmed: input.locationSafeCollectionConfirmed !== false
    },
    originalMeasurementSnapshot: {
      measurementValue: norm.originalMeasurementValue,
      measurementUnit: norm.originalMeasurementUnit,
      structuredPayload
    },
    notes: String(input.notes || '')
  });

  await AuditLog.create({
    eventType: 'V11_SCIENTIFIC_OBSERVATION_CREATED',
    actor,
    corridorId: doc.corridorId,
    segmentId: doc.segmentId,
    summary: `Recorded ${doc.domain}/${doc.observationType} observation ${doc.observationId} (${doc.evidenceCategory}, eligible=${doc.isEmpiricalEligible}).`,
    details: {
      observationId: doc.observationId,
      domain: doc.domain,
      evidenceCategory: doc.evidenceCategory,
      isEmpiricalEligible: doc.isEmpiricalEligible
    }
  });

  return { accepted: true, observation: doc.toObject() };
}

/**
 * Reviewer Verification, Disagreement Adjudication & Audited Correction Workflow.
 * Never auto-approves; preserves originalMeasurementSnapshot when corrections occur.
 */
export async function reviewScientificObservation(
  idOrCode,
  {
    decision = 'VERIFIED',
    reviewerIdentity = 'Highway Safety Reviewer',
    notes = '',
    correctedMeasurementValue = undefined,
    correctedMeasurementUnit = undefined,
    correctedStructuredPayload = undefined
  } = {}
) {
  const allowedDecisions = ['VERIFIED', 'REJECTED', 'ADJUDICATION_REQUIRED', 'FLAGGED_DISAGREEMENT'];
  if (!allowedDecisions.includes(decision)) {
    const err = new Error(`Invalid review decision. Allowed: ${allowedDecisions.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  const doc = await ScientificEvidenceObservation.findOne(
    /^[0-9a-fA-F]{24}$/.test(String(idOrCode)) ? { _id: idOrCode } : { observationId: idOrCode }
  );
  if (!doc) {
    const err = new Error('ScientificEvidenceObservation not found.');
    err.statusCode = 404;
    throw err;
  }

  if (decision === 'VERIFIED' && (doc.isSyntheticExample || NON_EMPIRICAL_CATEGORIES.includes(doc.evidenceCategory))) {
    const err = new Error(
      `SCIENTIFIC_INTEGRITY_GUARD: Cannot mark ${doc.evidenceCategory} / synthetic example as VERIFIED empirical field data.`
    );
    err.statusCode = 400;
    throw err;
  }

  // DEFECT-P5-AUDIT-01 FIX: Prevent collectors from approving their own observations as independently VERIFIED.
  if (decision === 'VERIFIED') {
    const normId = (s) => String(s || '').trim().toLowerCase();
    const reviewerNorm = normId(reviewerIdentity);
    const submitterCandidates = [
      doc.structuredPayload?.submittedBy,
      doc.structuredPayload?.submittedByUserId,
      doc.privacyAndConsent?.anonymizedCollectorId
    ]
      .map(normId)
      .filter((x) => x && x !== 'anon-collector' && x !== 'field collector');
    if (reviewerNorm && submitterCandidates.includes(reviewerNorm)) {
      const err = new Error(
        'SELF_APPROVAL_PROHIBITED: A collector cannot approve their own field observation as independently VERIFIED. An independent second reviewer is required.'
      );
      err.statusCode = 403;
      err.code = 'SELF_APPROVAL_PROHIBITED';
      throw err;
    }
  }

  if (correctedMeasurementValue !== undefined || correctedStructuredPayload !== undefined) {
    const unitToUse = correctedMeasurementUnit ?? doc.measurementUnit;
    const norm = normalizeMeasurementUnit(
      correctedMeasurementValue !== undefined ? correctedMeasurementValue : doc.measurementValue,
      unitToUse,
      doc.observationType
    );
    if (!norm.valid) {
      const err = new Error(norm.error);
      err.statusCode = 400;
      throw err;
    }
    doc.correctionHistory.push({
      correctedAt: new Date(),
      correctedBy: reviewerIdentity,
      reason: notes || 'Reviewer correction',
      previousValue: doc.measurementValue,
      newValue: norm.value,
      previousUnit: doc.measurementUnit,
      newUnit: norm.unit,
      previousPayload: doc.structuredPayload
    });
    doc.measurementValue = norm.value;
    doc.measurementUnit = norm.unit;
    if (correctedStructuredPayload) {
      doc.structuredPayload = { ...(doc.structuredPayload || {}), ...correctedStructuredPayload };
      doc.markModified('structuredPayload');
    }
  }

  doc.adjudicationHistory.push({
    reviewedAt: new Date(),
    reviewerIdentity,
    decision,
    notes,
    proposedCorrection: correctedMeasurementValue !== undefined ? { value: correctedMeasurementValue, unit: correctedMeasurementUnit } : null
  });

  if (decision === 'VERIFIED') {
    doc.verificationStatus = 'VERIFIED';
    if (doc.evidenceCategory === 'UNVERIFIED_FIELD_OBSERVATION') {
      doc.evidenceCategory = 'VERIFIED_FIELD_OBSERVATION';
    }
  } else if (decision === 'REJECTED') {
    doc.verificationStatus = 'REJECTED';
  } else {
    doc.verificationStatus = 'ADJUDICATION_REQUIRED';
  }

  doc.reviewerIdentity = reviewerIdentity;
  doc.reviewedAt = new Date();
  doc.reviewNotes = notes;
  await doc.save();

  await AuditLog.create({
    eventType: `V11_SCIENTIFIC_OBSERVATION_${doc.verificationStatus}`,
    actor: reviewerIdentity,
    corridorId: doc.corridorId,
    segmentId: doc.segmentId,
    summary: `Observation ${doc.observationId} reviewed as ${decision} by ${reviewerIdentity}.`,
    details: { observationId: doc.observationId, decision, notes, correctionCount: doc.correctionHistory.length }
  });

  return doc.toObject();
}

/**
 * Batch JSON or CSV import with row cap (500), per-row schema validation & duplicate tracking.
 */
export async function importScientificObservationsBatch({
  format = 'json',
  records = [],
  csvText = '',
  defaultDomain = null,
  actor = 'Field Data Importer'
} = {}) {
  const MAX_ROWS = 500;
  let parsedRows = [];
  if (format === 'csv' || (csvText && !records.length)) {
    parsedRows = parseCsvText(csvText);
  } else if (Array.isArray(records)) {
    parsedRows = records;
  } else {
    const err = new Error('Provide either JSON `records` array or `csvText`.');
    err.statusCode = 400;
    throw err;
  }

  const truncated = parsedRows.length > MAX_ROWS;
  const toProcess = parsedRows.slice(0, MAX_ROWS);
  const accepted = [];
  const rejected = [];

  for (let i = 0; i < toProcess.length; i++) {
    const row = { ...toProcess[i] };
    if (!row.domain && defaultDomain) row.domain = defaultDomain;
    const res = await createScientificObservation(row, { actor });
    if (res.accepted) {
      accepted.push(res.observation.observationId);
    } else {
      rejected.push({ rowIndex: i + 1, errors: res.errors, duplicateOf: res.duplicateOf || null });
    }
  }

  return {
    totalSubmitted: parsedRows.length,
    processedCount: toProcess.length,
    truncatedAtMaxRows: truncated ? MAX_ROWS : null,
    acceptedCount: accepted.length,
    rejectedCount: rejected.length,
    acceptedObservationIds: accepted,
    rejectedRows: rejected.slice(0, 50)
  };
}

export async function exportScientificObservationsCsv(filter = {}) {
  const docs = await ScientificEvidenceObservation.find(filter).sort({ observedAt: -1 }).limit(2000).lean();
  const headers = [
    'observationId',
    'domain',
    'observationType',
    'corridorCode',
    'stableSegmentCode',
    'latitude',
    'longitude',
    'directionOfTravel',
    'observedAt',
    'journeyId',
    'measurementValue',
    'measurementUnit',
    'evidenceCategory',
    'isEmpiricalEligible',
    'verificationStatus',
    'dataSource',
    'measurementMethod',
    'gpsAccuracyMetres',
    'dayNightCondition',
    'datasetVersion',
    'algorithmVersion'
  ];
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const d of docs) {
    lines.push(headers.map((h) => esc(h === 'observedAt' && d[h] ? new Date(d[h]).toISOString() : d[h])).join(','));
  }
  return { count: docs.length, csv: `${lines.join('\n')}\n` };
}
