import crypto from 'crypto';
import * as turf from '@turf/turf';
import {
  Corridor,
  RoadSegment,
  ScientificEvidenceObservation,
  FieldSpeedObservation,
  SpeedObservation,
  AuditLog
} from '../../models/index.js';
import { FieldValidationExperiment, PHASE5_PROVENANCE_CATEGORIES } from '../../models/v11/FieldValidationExperiment.js';
import {
  computeRegressionMetrics,
  computeWilsonCI,
  computePairedComparison,
  computeCohensKappa,
  computeSampleSizePlan,
  computeStatisticalSummary
} from './statisticalEvaluationService.js';
import {
  filterEmpiricalObservations,
  buildLeakageFreeHoldoutSplit
} from './validationMethodologyService.js';
import {
  buildRoadSpeedFeatureVector,
  fitRidgeLinearModel,
  predictWithRidgeWeights,
  predictBaselineSpeeds
} from '../v10/speedPredictionValidationService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V11 — Phase 5: Real-World Field Data Collection, 14-Check Non-Destructive QC,
 * One-to-One Hazard Encounter Matching, Empirical Speed & Map-Matching Validation Service.
 */

export const PHASE5_QC_THRESHOLDS = {
  configVersion: 'speedtwin-v11-phase5-qc-1.0.0',
  reliableGpsAccuracyMaxM: 25,
  hardExcludeGpsAccuracyM: 55,
  maxPlausibleSpeedKmh: 160,
  impossibleJumpSpeedKmh: 180,
  impossibleJumpMinDistM: 80,
  staleSensorAgeSec: 20,
  maxCorridorLateralDistanceM: 350,
  defaultHazardMatchToleranceM: 75,
  justifications: {
    gpsAccuracy: 'Standard smartphone GNSS 95% CEP is 5-15m in open rural highways; >25m degrades lane/parallel separation and >55m cannot reliably resolve 100m segments.',
    maxSpeed: 'Rural Tamil Nadu NH/SH physical vehicle speeds above 160 km/h indicate GNSS multipath spike or unit error.',
    staleSensor: 'Readings older than 20 s cannot reflect current vehicle kinematics at 50-80 km/h (>270 m travel).',
    hazardMatchTolerance: '75 m one-to-one spatial tolerance accounts for rural school/junction footprint extent plus ±15 m smartphone GPS uncertainty without cross-matching separate hazards.'
  }
};

export const PHASE5_EVALUATION_STATUSES = [
  'NOT_EVALUATED',
  'INSUFFICIENT_INDEPENDENT_SAMPLES',
  'REQUIRES_FIELD_OBSERVATIONS',
  'PILOT_EVIDENCE_ONLY',
  'EVALUATED_WITH_LIMITATIONS',
  'INDEPENDENTLY_EVALUATED'
];

function pseudonymizeParticipant(rawId) {
  const clean = String(rawId || 'anon-participant');
  const hash = crypto.createHash('sha256').update(`speedtwin-p5-salt:${clean}`).digest('hex').slice(0, 12);
  return `PART-${hash.toUpperCase()}`;
}

/**
 * 14-Check Non-Destructive Ground-Truth Quality Control Engine (Task 4).
 * Never silently discards observations: returns explicit `qcFlags[]`, `exclusionReasons[]`,
 * and `qcAccepted` so raw records are preserved with full auditability.
 */
export function evaluateObservationQualityControl(
  obs,
  {
    previousSample = null,
    seenHashes = null,
    corridorBbox = null,
    expectedDirection = null,
    existingVerifiedValue = null,
    nowMs = Date.now(),
    thresholds = PHASE5_QC_THRESHOLDS
  } = {}
) {
  const qcFlags = [];
  const exclusionReasons = [];

  // 1 & 2. Missing / invalid coordinates
  const lat = obs?.latitude != null ? Number(obs.latitude) : NaN;
  const lng = obs?.longitude != null ? Number(obs.longitude) : NaN;
  if (obs?.latitude == null || obs?.longitude == null) {
    qcFlags.push('MISSING_COORDINATES');
    exclusionReasons.push('MISSING_COORDINATES');
  } else if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) {
    qcFlags.push('INVALID_COORDINATES');
    exclusionReasons.push('INVALID_COORDINATES');
  }

  // 3. Poor GPS accuracy
  const acc = obs?.gpsAccuracyMetres ?? obs?.accuracyMetres ?? null;
  if (acc != null && Number.isFinite(Number(acc))) {
    if (Number(acc) > thresholds.hardExcludeGpsAccuracyM) {
      qcFlags.push('POOR_GPS_ACCURACY_EXCLUDED');
      exclusionReasons.push(`GPS_ACCURACY_GT_${thresholds.hardExcludeGpsAccuracyM}M`);
    } else if (Number(acc) > thresholds.reliableGpsAccuracyMaxM) {
      qcFlags.push('DEGRADED_GPS_ACCURACY');
    }
  }

  // 4. Duplicate record detection
  const tsMs = obs?.timestampMs != null ? Number(obs.timestampMs) : obs?.observedAt ? new Date(obs.observedAt).getTime() : NaN;
  const sig = `${roundTo(lat || 0, 5)}:${roundTo(lng || 0, 5)}:${tsMs}:${obs?.observationType || 'GPS'}`;
  if (seenHashes instanceof Set) {
    if (seenHashes.has(sig)) {
      qcFlags.push('DUPLICATE_RECORD');
      exclusionReasons.push('DUPLICATE_RECORD');
    } else {
      seenHashes.add(sig);
    }
  }

  // 5 & 6. Unreasonable timestamp ordering & implausible location jump
  if (Number.isFinite(tsMs) && previousSample && Number.isFinite(previousSample.timestampMs)) {
    const dtSec = (tsMs - previousSample.timestampMs) / 1000;
    if (dtSec <= 0) {
      qcFlags.push('OUT_OF_ORDER_OR_DUPLICATE_TIMESTAMP');
      exclusionReasons.push('OUT_OF_ORDER_TIMESTAMP');
    } else if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Number.isFinite(previousSample.latitude) &&
      Number.isFinite(previousSample.longitude)
    ) {
      const distM =
        turf.distance(
          turf.point([previousSample.longitude, previousSample.latitude]),
          turf.point([lng, lat]),
          { units: 'kilometers' }
        ) * 1000;
      const impliedKmh = (distM / dtSec) * 3.6;
      if (distM >= thresholds.impossibleJumpMinDistM && impliedKmh > thresholds.impossibleJumpSpeedKmh) {
        qcFlags.push('IMPLAUSIBLE_LOCATION_JUMP');
        exclusionReasons.push(`IMPLAUSIBLE_JUMP_${Math.round(impliedKmh)}KMH`);
      }
    }
  }

  // 7. Physically implausible speed observation
  const speedVal = obs?.deviceSpeedKmh ?? obs?.speedKmh ?? (obs?.observationType === 'OPERATING_SPEED' ? obs?.measurementValue : null);
  if (speedVal != null && speedVal !== '' && Number.isFinite(Number(speedVal))) {
    const s = Number(speedVal);
    if (s < 0 || s > thresholds.maxPlausibleSpeedKmh) {
      qcFlags.push('IMPLAUSIBLE_SPEED_OBSERVATION');
      exclusionReasons.push(`IMPLAUSIBLE_SPEED_${s}KMH`);
    }
  }

  // 8. Stale sensor value
  if (obs?.enforceRealtimeFreshness && Number.isFinite(tsMs)) {
    const ageSec = (nowMs - tsMs) / 1000;
    if (ageSec > thresholds.staleSensorAgeSec) {
      qcFlags.push('STALE_SENSOR_VALUE');
      exclusionReasons.push('STALE_SENSOR_VALUE');
    }
  }

  // 9. Incorrect corridor assignment (bounding box check with ~0.05 deg margin)
  if (Array.isArray(corridorBbox) && corridorBbox.length === 4 && Number.isFinite(lat) && Number.isFinite(lng)) {
    const [minLon, minLat, maxLon, maxLat] = corridorBbox;
    const pad = 0.05;
    if (lng < minLon - pad || lng > maxLon + pad || lat < minLat - pad || lat > maxLat + pad) {
      qcFlags.push('INCORRECT_CORRIDOR_ASSIGNMENT');
      exclusionReasons.push('COORDINATES_OUTSIDE_CORRIDOR_BBOX');
    }
  }

  // 10. Incorrect travel direction
  if (expectedDirection && obs?.travelDirection && obs.travelDirection !== 'UNKNOWN' && obs.travelDirection !== 'BIDIRECTIONAL') {
    if (expectedDirection !== 'UNKNOWN' && expectedDirection !== obs.travelDirection) {
      qcFlags.push('WRONG_TRAVEL_DIRECTION');
    }
  }

  // 11. Missing evidence metadata
  if (!obs?.dataSource && !obs?.groundTruthSource && !obs?.observationMethod) {
    qcFlags.push('MISSING_EVIDENCE_METADATA');
  }

  // 12. Conflicting observation vs existing verified ground truth
  if (existingVerifiedValue != null && obs?.measurementValue != null && String(existingVerifiedValue) !== String(obs.measurementValue)) {
    qcFlags.push('CONFLICTING_WITH_VERIFIED_OBSERVATION');
  }

  // 13. Reviewer disagreement flag
  if (obs?.verificationStatus === 'ADJUDICATION_REQUIRED') {
    qcFlags.push('REVIEWER_DISAGREEMENT_PENDING');
  }

  // 14. Repeated observations from the same journey (clustered non-independence flag)
  if (obs?.journeyId && previousSample?.journeyId && obs.journeyId === previousSample.journeyId) {
    qcFlags.push('SAME_JOURNEY_CLUSTERED_OBSERVATION');
  }

  return {
    qcAccepted: exclusionReasons.length === 0,
    qcFlags,
    exclusionReasons,
    thresholdsVersion: thresholds.configVersion
  };
}

/**
 * One-to-One Hazard Encounter Matching Engine (Task 6).
 * Greedy nearest-distance bipartite assignment within `toleranceM` (default 75 m) so one
 * ground-truth hazard can NEVER inflate multiple true positives.
 */
export function matchHazardsOneToOne(
  detectedHazards = [],
  groundTruthHazards = [],
  {
    toleranceM = PHASE5_QC_THRESHOLDS.defaultHazardMatchToleranceM,
    requireCategoryMatch = true,
    routeLengthKm = null
  } = {}
) {
  const pairs = [];
  for (let dIdx = 0; dIdx < detectedHazards.length; dIdx++) {
    const det = detectedHazards[dIdx];
    if (!det || det.directionCompatibility === 'OPPOSITE_CARRIAGEWAY') continue;
    for (let gIdx = 0; gIdx < groundTruthHazards.length; gIdx++) {
      const gt = groundTruthHazards[gIdx];
      if (!gt) continue;
      if (requireCategoryMatch && det.hazardCategory && gt.hazardCategory && det.hazardCategory !== gt.hazardCategory) {
        continue;
      }
      let distM = Infinity;
      if (det.latitude != null && det.longitude != null && gt.latitude != null && gt.longitude != null) {
        distM =
          turf.distance(
            turf.point([Number(det.longitude), Number(det.latitude)]),
            turf.point([Number(gt.longitude), Number(gt.latitude)]),
            { units: 'kilometers' }
          ) * 1000;
      } else if (det.distanceAlongRouteM != null && gt.distanceAlongRouteM != null) {
        distM = Math.abs(Number(det.distanceAlongRouteM) - Number(gt.distanceAlongRouteM));
      }
      if (distM <= toleranceM) {
        pairs.push({ dIdx, gIdx, distM: roundTo(distM, 2) });
      }
    }
  }

  // Greedy nearest-distance 1-to-1 assignment
  pairs.sort((a, b) => a.distM - b.distM);
  const matchedDet = new Set();
  const matchedGt = new Set();
  const matches = [];
  for (const p of pairs) {
    if (matchedDet.has(p.dIdx) || matchedGt.has(p.gIdx)) continue;
    matchedDet.add(p.dIdx);
    matchedGt.add(p.gIdx);
    matches.push({
      detectedId: detectedHazards[p.dIdx]?.hazardId || `DET-${p.dIdx}`,
      groundTruthId: groundTruthHazards[p.gIdx]?.encounterId || groundTruthHazards[p.gIdx]?.hazardId || `GT-${p.gIdx}`,
      hazardCategory: groundTruthHazards[p.gIdx]?.hazardCategory || detectedHazards[p.dIdx]?.hazardCategory,
      locationErrorM: p.distM,
      warningLeadDistanceM: detectedHazards[p.dIdx]?.warningLeadDistanceM ?? null,
      warningLeadTimeSec: detectedHazards[p.dIdx]?.warningLeadTimeSec ?? null
    });
  }

  // Count duplicate detections targeting an already-matched ground-truth hazard
  let duplicateAlertCount = 0;
  for (let dIdx = 0; dIdx < detectedHazards.length; dIdx++) {
    if (matchedDet.has(dIdx)) continue;
    const nearMatchedGt = pairs.some((p) => p.dIdx === dIdx && matchedGt.has(p.gIdx));
    if (nearMatchedGt) duplicateAlertCount += 1;
  }

  const tp = matches.length;
  const fp = Math.max(0, detectedHazards.filter((d) => d && d.directionCompatibility !== 'OPPOSITE_CARRIAGEWAY').length - tp);
  const fn = Math.max(0, groundTruthHazards.length - tp);

  const precision = tp + fp > 0 ? roundTo(tp / (tp + fp), 4) : null;
  const recall = tp + fn > 0 ? roundTo(tp / (tp + fn), 4) : null;
  const f1Score =
    precision != null && recall != null && precision + recall > 0
      ? roundTo((2 * precision * recall) / (precision + recall), 4)
      : null;
  const falseDiscoveryRate = precision != null ? roundTo(1 - precision, 4) : null;
  const missedHazardRate = recall != null ? roundTo(1 - recall, 4) : null;
  const falseAlertsPerKm = routeLengthKm && routeLengthKm > 0 ? roundTo(fp / routeLengthKm, 2) : null;
  const duplicateAlertRate = tp + fp > 0 ? roundTo(duplicateAlertCount / (tp + fp), 4) : null;
  const locErrors = matches.map((m) => m.locationErrorM);
  const locErrSummary = computeStatisticalSummary(locErrors, { decimals: 2 });

  return {
    matchingPolicy: { method: 'ONE_TO_ONE_GREEDY_NEAREST', toleranceM, requireCategoryMatch },
    counts: { truePositives: tp, falsePositives: fp, falseNegatives: fn, trueNegatives: null, trueNegativesNote: 'True negatives reported only where explicit negative-location sampling exists.' },
    precision,
    precisionWilson95CI: computeWilsonCI(tp, tp + fp).ci,
    recall,
    recallWilson95CI: computeWilsonCI(tp, tp + fn).ci,
    f1Score,
    falseDiscoveryRate,
    missedHazardRate,
    falseAlertsPerKm,
    duplicateAlertCount,
    duplicateAlertRate,
    locationErrorMetres: {
      mean: locErrSummary.mean,
      median: locErrSummary.median,
      p95: locErrSummary.p95
    },
    matches
  };
}

// --- Field Experiment Session Lifecycle (Tasks 2, 15, 16) ---

export async function createFieldExperiment({
  title,
  corridorId = null,
  corridorCode = null,
  corridorSlug = null,
  routeId = null,
  vehicleCategory = 'CAR_LMV',
  observationFocus = 'MULTI_DOMAIN_FIELD_STUDY',
  connectivityMode = 'ONLINE_FIELD',
  provenanceCategory = 'FIELD_OBSERVED',
  ownerUserId,
  consentGranted = false,
  passengerSafetyConfirmed = false,
  retentionDays = 30,
  weatherContext = 'UNKNOWN',
  weatherSource = 'UNAVAILABLE',
  dayNightCondition = 'UNKNOWN',
  interventionBaseline = null,
  notes = ''
} = {}) {
  if (!consentGranted) {
    const err = new Error('EXPLICIT_CONSENT_REQUIRED: Data collection consent must be granted before creating a field experiment.');
    err.statusCode = 400;
    throw err;
  }
  if (!passengerSafetyConfirmed) {
    const err = new Error('SAFETY_CONFIRMATION_REQUIRED: Confirm that field recording is operated by a non-driving passenger or from a safe off-carriageway location.');
    err.statusCode = 400;
    throw err;
  }
  if (!PHASE5_PROVENANCE_CATEGORIES.includes(provenanceCategory)) {
    const err = new Error(`Invalid provenanceCategory. Allowed: ${PHASE5_PROVENANCE_CATEGORIES.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  let corridor = null;
  if (corridorId) {
    corridor = await Corridor.findById(corridorId).lean();
  } else if (corridorSlug || corridorCode) {
    corridor = await Corridor.findOne({
      $or: [
        ...(corridorSlug ? [{ slug: corridorSlug }] : []),
        ...(corridorCode ? [{ highwayRef: new RegExp(`^${corridorCode}$`, 'i') }] : [])
      ]
    }).lean();
  }

  const experimentId = `EXP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const doc = await FieldValidationExperiment.create({
    experimentId,
    title: String(title || `${corridor?.highwayRef || corridorCode || 'Rural Corridor'} Field Validation Experiment`).slice(0, 140),
    corridorId: corridor?._id || null,
    corridorCode: corridor?.highwayRef || corridorCode || null,
    corridorSlug: corridor?.slug || corridorSlug || null,
    routeId,
    vehicleCategory,
    observationFocus,
    connectivityMode,
    provenanceCategory,
    isSimulated: ['SIMULATED', 'SYNTHETIC'].includes(provenanceCategory) || connectivityMode === 'SIMULATED_BROWSER_TEST',
    ownerUserId: String(ownerUserId || 'anon-researcher'),
    pseudonymousParticipantId: pseudonymizeParticipant(ownerUserId),
    consentGranted: true,
    passengerSafetyConfirmed: true,
    retentionDays: Math.min(365, Math.max(1, Number(retentionDays) || 30)),
    status: 'CREATED',
    weatherContext,
    weatherSource,
    dayNightCondition,
    interventionBaseline: interventionBaseline || { phase: 'NONE' },
    notes: String(notes || '').slice(0, 800)
  });

  await AuditLog.create({
    eventType: 'V11_PHASE5_EXPERIMENT_CREATED',
    actor: doc.pseudonymousParticipantId,
    corridorId: doc.corridorId,
    summary: `Created Phase 5 field validation experiment ${doc.experimentId} (${doc.provenanceCategory}, simulated=${doc.isSimulated}).`
  });

  return doc.toObject();
}

export async function transitionFieldExperimentStatus(experimentId, action, ownerUserId) {
  const doc = await FieldValidationExperiment.findOne({ experimentId });
  if (!doc) {
    const err = new Error(`Field experiment "${experimentId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (ownerUserId && doc.ownerUserId !== String(ownerUserId)) {
    const err = new Error('OWNER_MISMATCH: Only the experiment owner can control this recording session.');
    err.statusCode = 403;
    throw err;
  }

  const now = new Date();
  if (action === 'start') {
    doc.status = 'RECORDING';
    if (!doc.startedAt) doc.startedAt = now;
    doc.pausedAt = null;
  } else if (action === 'pause') {
    if (doc.status === 'RECORDING' && doc.startedAt) {
      doc.recordingDurationSec += Math.max(0, Math.round((now.getTime() - new Date(doc.startedAt).getTime()) / 1000));
    }
    doc.status = 'PAUSED';
    doc.pausedAt = now;
  } else if (action === 'resume') {
    doc.status = 'RECORDING';
    doc.startedAt = now;
    doc.pausedAt = null;
  } else if (action === 'stop' || action === 'complete') {
    if (doc.status === 'RECORDING' && doc.startedAt) {
      doc.recordingDurationSec += Math.max(0, Math.round((now.getTime() - new Date(doc.startedAt).getTime()) / 1000));
    }
    doc.status = 'COMPLETED';
    doc.endedAt = now;
  } else {
    const err = new Error(`Unsupported session action "${action}". Use start, pause, resume, or stop.`);
    err.statusCode = 400;
    throw err;
  }

  await doc.save();
  return doc.toObject();
}

export async function appendFieldExperimentGpsBatch(experimentId, { samples = [], ownerUserId = null } = {}) {
  const doc = await FieldValidationExperiment.findOne({ experimentId });
  if (!doc) {
    const err = new Error(`Field experiment "${experimentId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (ownerUserId && doc.ownerUserId !== String(ownerUserId)) {
    const err = new Error('OWNER_MISMATCH: Cannot upload GPS batch to another user experiment.');
    err.statusCode = 403;
    throw err;
  }
  if (!Array.isArray(samples) || samples.length === 0) {
    const err = new Error('samples must be a non-empty array.');
    err.statusCode = 400;
    throw err;
  }

  const MAX_BATCH = 500;
  const slice = samples.slice(0, MAX_BATCH);
  const seenHashes = new Set(
    doc.gpsSamples.map((s) => `${roundTo(s.latitude, 5)}:${roundTo(s.longitude, 5)}:${s.timestampMs}:GPS`)
  );
  let prev = doc.gpsSamples.length ? doc.gpsSamples[doc.gpsSamples.length - 1] : null;
  let acceptedNow = 0;
  let flaggedNow = 0;

  for (const raw of slice) {
    const qc = evaluateObservationQualityControl(
      { ...raw, observationType: 'GPS', journeyId: doc.experimentId },
      { previousSample: prev, seenHashes }
    );
    const lat = Number(raw.latitude);
    const lng = Number(raw.longitude);
    const tsMs = Number(raw.timestampMs || Date.now());
    let derivedKmh = null;
    if (qc.qcAccepted && prev && Number.isFinite(lat) && Number.isFinite(lng) && tsMs > prev.timestampMs) {
      const stepM =
        turf.distance(turf.point([prev.longitude, prev.latitude]), turf.point([lng, lat]), { units: 'kilometers' }) * 1000;
      doc.distanceTravelledM = Math.round((doc.distanceTravelledM || 0) + stepM);
      derivedKmh = roundTo((stepM / ((tsMs - prev.timestampMs) / 1000)) * 3.6, 1);
    }

    const entry = {
      seq: doc.gpsSamples.length + 1,
      timestampMs: Number.isFinite(tsMs) ? tsMs : Date.now(),
      latitude: Number.isFinite(lat) ? roundTo(lat, 4) : 0, // Privacy minimisation (~11 m)
      longitude: Number.isFinite(lng) ? roundTo(lng, 4) : 0,
      accuracyMetres: raw.accuracyMetres != null ? Number(raw.accuracyMetres) : null,
      deviceSpeedKmh: raw.deviceSpeedKmh != null ? Number(raw.deviceSpeedKmh) : null,
      positionDerivedSpeedKmh: derivedKmh,
      headingDeg: raw.headingDeg != null ? Number(raw.headingDeg) : null,
      onlineState: ['ONLINE', 'OFFLINE', 'DEGRADED'].includes(raw.onlineState) ? raw.onlineState : 'ONLINE',
      matchedSegmentCode: raw.matchedSegmentCode || null,
      qcAccepted: qc.qcAccepted,
      qcFlags: qc.qcFlags
    };
    doc.gpsSamples.push(entry);
    if (qc.qcAccepted) {
      acceptedNow += 1;
      prev = { ...entry, latitude: lat, longitude: lng };
    } else {
      flaggedNow += 1;
    }
  }

  doc.sampleCount = doc.gpsSamples.length;
  doc.acceptedSampleCount = doc.gpsSamples.filter((s) => s.qcAccepted).length;
  doc.flaggedSampleCount = doc.gpsSamples.filter((s) => !s.qcAccepted).length;
  await doc.save();

  return {
    experimentId: doc.experimentId,
    submittedCount: samples.length,
    processedCount: slice.length,
    acceptedNow,
    flaggedNow,
    totalSamples: doc.sampleCount,
    distanceTravelledM: doc.distanceTravelledM
  };
}

export async function recordFieldHazardEncounter(experimentId, payload = {}, ownerUserId = null) {
  const doc = await FieldValidationExperiment.findOne({ experimentId });
  if (!doc) {
    const err = new Error(`Field experiment "${experimentId}" not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (ownerUserId && doc.ownerUserId !== String(ownerUserId)) {
    const err = new Error('OWNER_MISMATCH: Cannot record hazard encounter on another user experiment.');
    err.statusCode = 403;
    throw err;
  }

  const qc = evaluateObservationQualityControl(payload);
  if (!Number.isFinite(Number(payload.latitude)) || !Number.isFinite(Number(payload.longitude))) {
    const err = new Error('Valid latitude and longitude are required for a hazard encounter.');
    err.statusCode = 400;
    throw err;
  }

  const encounter = {
    encounterId: `ENC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    observedAt: payload.observedAt ? new Date(payload.observedAt) : new Date(),
    hazardCategory: String(payload.hazardCategory || 'SCHOOL_PROXIMITY').toUpperCase(),
    latitude: Number(payload.latitude),
    longitude: Number(payload.longitude),
    gpsAccuracyMetres: payload.gpsAccuracyMetres != null ? Number(payload.gpsAccuracyMetres) : null,
    travelDirection: payload.travelDirection || 'FORWARD',
    groundTruthSource: payload.groundTruthSource || 'PASSENGER_FIELD_ANNOTATION',
    systemAlertTriggered: Boolean(payload.systemAlertTriggered),
    warningLeadDistanceM: payload.warningLeadDistanceM != null ? Number(payload.warningLeadDistanceM) : null,
    warningLeadTimeSec: payload.warningLeadTimeSec != null ? Number(payload.warningLeadTimeSec) : null,
    onlineState: ['ONLINE', 'OFFLINE', 'DEGRADED'].includes(payload.onlineState) ? payload.onlineState : 'ONLINE',
    provenanceCategory: doc.isSimulated ? 'SIMULATED' : payload.provenanceCategory || 'FIELD_OBSERVED',
    verificationStatus: 'PENDING_REVIEW', // Never auto-verified solely because GPS coordinates exist!
    notes: String(payload.notes || '').slice(0, 500),
    qcFlags: qc.qcFlags
  };

  doc.hazardEncounters.push(encounter);
  await doc.save();
  return encounter;
}

/**
 * Privacy-by-design user-owned field observation deletion (Tasks 15 & 16).
 */
export async function deleteUserOwnedObservation(observationIdOrMongoId, requesterUserId) {
  const query = /^[0-9a-fA-F]{24}$/.test(String(observationIdOrMongoId))
    ? { _id: observationIdOrMongoId }
    : { observationId: observationIdOrMongoId };
  const doc = await ScientificEvidenceObservation.findOne(query);
  if (!doc) {
    const err = new Error('Observation not found.');
    err.statusCode = 404;
    throw err;
  }
  const ownerCandidates = [
    doc.structuredPayload?.ownerUserId,
    doc.structuredPayload?.submittedByUserId,
    doc.privacyAndConsent?.anonymizedCollectorId
  ]
    .filter(Boolean)
    .map((v) => String(v).trim().toLowerCase());

  const reqNorm = String(requesterUserId || '').trim().toLowerCase();
  if (!reqNorm || (ownerCandidates.length > 0 && !ownerCandidates.includes(reqNorm))) {
    const err = new Error('OWNER_MISMATCH: Users may only delete their own field observations.');
    err.statusCode = 403;
    throw err;
  }

  await ScientificEvidenceObservation.deleteOne({ _id: doc._id });
  await AuditLog.create({
    eventType: 'V11_PHASE5_USER_OBSERVATION_DELETED',
    actor: pseudonymizeParticipant(requesterUserId),
    corridorId: doc.corridorId,
    summary: `User deleted own observation ${doc.observationId} under privacy-by-design control.`
  });
  return { deleted: true, observationId: doc.observationId };
}

/**
 * Enhanced Phase 5 Empirical Speed Prediction & Multi-Baseline Validation (Task 5).
 * Compares SpeedTwin vs 5 scientific baselines on identical held-out independent observations.
 */
export async function runPhase5SpeedPredictionValidation({ corridorId = null, seed = 2027 } = {}) {
  const segFilter = corridorId ? { corridorId } : {};
  const [segments, sciObs, fieldObs, spotObs] = await Promise.all([
    RoadSegment.find(segFilter).lean(),
    ScientificEvidenceObservation.find({
      domain: 'SPEED_INTELLIGENCE',
      observationType: { $in: ['OPERATING_SPEED', 'GPS_OBSERVATION'] },
      ...(corridorId ? { corridorId } : {})
    }).lean(),
    FieldSpeedObservation.find({ acceptedForValidation: true, ...(corridorId ? { corridorId } : {}) }).lean(),
    SpeedObservation.find({ provenanceStatus: 'OBSERVED', acceptedForAnalysis: true, ...(corridorId ? { corridorId } : {}) }).lean()
  ]);

  const segById = new Map(segments.map((s) => [String(s._id), s]));
  const segByCode = new Map(segments.map((s) => [s.segmentCode, s]));
  const filtered = filterEmpiricalObservations(sciObs);

  const records = [];
  for (const o of filtered.eligible) {
    if (o.usedAsModelInput) continue; // Strict no-leakage guard!
    const seg = segById.get(String(o.segmentId)) || segByCode.get(o.stableSegmentCode);
    if (!seg || !Number.isFinite(Number(o.measurementValue))) continue;
    records.push({
      id: o.observationId,
      journeyId: o.journeyId || o.observationId,
      corridorCode: o.corridorCode || 'UNKNOWN',
      roadClassification: seg.roadClassification || 'primary',
      context: seg.primaryContext || 'open_undivided_highway',
      dayNight: o.dayNightCondition || 'UNKNOWN',
      vehicleCategory: o.vehicleCategory || 'UNKNOWN',
      weather: o.environmentalConditions?.weather || 'UNKNOWN',
      observedKmh: Number(o.measurementValue),
      segment: seg
    });
  }
  for (const fo of fieldObs) {
    const seg = segById.get(String(fo.segmentId)) || segByCode.get(fo.segmentCode);
    const val = Number(fo.manualReferenceSpeedKmh ?? fo.observedSpeedKmh);
    if (!seg || !Number.isFinite(val)) continue;
    records.push({
      id: fo.observationCode || String(fo._id),
      journeyId: String(fo.journeyId),
      corridorCode: fo.corridorCode || 'UNKNOWN',
      roadClassification: seg.roadClassification || 'primary',
      context: seg.primaryContext || 'open_undivided_highway',
      dayNight: fo.daylightCondition || 'UNKNOWN',
      vehicleCategory: fo.vehicleCategory || 'UNKNOWN',
      weather: 'UNKNOWN',
      observedKmh: val,
      segment: seg
    });
  }
  for (const sp of spotObs) {
    const seg = segById.get(String(sp.segmentId));
    if (!seg || !Number.isFinite(Number(sp.speedKmh))) continue;
    records.push({
      id: `SPOT-${sp._id}`,
      journeyId: `SPOT-${sp._id}`,
      corridorCode: 'UNKNOWN',
      roadClassification: seg.roadClassification || 'primary',
      context: seg.primaryContext || 'open_undivided_highway',
      dayNight: 'UNKNOWN',
      vehicleCategory: 'UNKNOWN',
      weather: 'UNKNOWN',
      observedKmh: Number(sp.speedKmh),
      segment: seg
    });
  }

  const independentJourneys = new Set(records.map((r) => r.journeyId)).size;
  const powerPlan = computeSampleSizePlan({ mode: 'MEAN_CI_WIDTH', stdDev: 8.5, targetHalfWidth: 2.5, icc: 0.25, avgClusterSize: 4 });

  if (records.length < 6 || independentJourneys < 2) {
    return {
      resultCategory: 'REAL_FIELD_RESULTS',
      evaluationStatus: records.length === 0 ? 'REQUIRES_FIELD_OBSERVATIONS' : 'INSUFFICIENT_INDEPENDENT_SAMPLES',
      sampleSize: records.length,
      independentJourneys,
      excludedObservations: filtered.excludedCount,
      exclusionReasons: filtered.exclusionReasons,
      v85EvaluationEligible: false,
      v85EligibilityNote:
        'A single journey cannot represent traffic operating speed distribution; V85 requires independently sampled free-flow vehicles across multiple sessions.',
      sampleSizePlan: powerPlan,
      baselines: null,
      pairedComparisonVsRoadClassMedian: null,
      subgroups: null
    };
  }

  const split = buildLeakageFreeHoldoutSplit(records, {
    strategy: 'GROUPED_JOURNEY_HOLDOUT',
    seed,
    groupKeyFn: (r) => r.journeyId
  });
  if (!split.feasible) {
    return {
      resultCategory: 'REAL_FIELD_RESULTS',
      evaluationStatus: 'INSUFFICIENT_INDEPENDENT_SAMPLES',
      sampleSize: records.length,
      independentJourneys,
      sampleSizePlan: powerPlan,
      reason: split.reason
    };
  }

  const trainMean = split.train.reduce((s, r) => s + r.observedKmh, 0) / split.train.length;
  const medianOf = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const rcMedians = new Map();
  const segHistMedians = new Map();
  for (const r of split.train) {
    if (!rcMedians.has(r.roadClassification)) rcMedians.set(r.roadClassification, []);
    rcMedians.get(r.roadClassification).push(r.observedKmh);
    if (!segHistMedians.has(r.segment.segmentCode)) segHistMedians.set(r.segment.segmentCode, []);
    segHistMedians.get(r.segment.segmentCode).push(r.observedKmh);
  }
  for (const [k, v] of rcMedians.entries()) rcMedians.set(k, medianOf(v));
  for (const [k, v] of segHistMedians.entries()) segHistMedians.set(k, medianOf(v));

  const ridge = split.train.length >= 10
    ? fitRidgeLinearModel(
        split.train.map((r) => buildRoadSpeedFeatureVector(r.segment)),
        split.train.map((r) => r.observedKmh),
        2.0
      )
    : null;

  const pTrainMean = [];
  const pRoadMedian = [];
  const pHistorical = [];
  const pV10Rule = [];
  const pSpeedTwin = [];
  const absErrSpeedTwin = [];
  const absErrRoadMed = [];
  const evalGroups = [];

  for (const r of split.eval) {
    const predMean = trainMean;
    const predRc = rcMedians.get(r.roadClassification) ?? trainMean;
    const predHist = segHistMedians.get(r.segment.segmentCode) ?? predRc;
    const v10Base = predictBaselineSpeeds(r.segment, 'MEAN_OPERATING_SPEED', trainMean).contextualRuleBaselineKmh;
    const predSt = ridge ? predictWithRidgeWeights(ridge, buildRoadSpeedFeatureVector(r.segment)) : v10Base;

    pTrainMean.push({ predicted: predMean, observed: r.observedKmh, groupId: r.journeyId });
    pRoadMedian.push({ predicted: predRc, observed: r.observedKmh, groupId: r.journeyId });
    pHistorical.push({ predicted: predHist, observed: r.observedKmh, groupId: r.journeyId });
    pV10Rule.push({ predicted: v10Base, observed: r.observedKmh, groupId: r.journeyId });
    pSpeedTwin.push({ predicted: predSt, observed: r.observedKmh, groupId: r.journeyId });
    absErrSpeedTwin.push(Math.abs(predSt - r.observedKmh));
    absErrRoadMed.push(Math.abs(predRc - r.observedKmh));
    evalGroups.push(r.journeyId);
  }

  return {
    resultCategory: 'REAL_FIELD_RESULTS',
    evaluationStatus: independentJourneys >= 15 && records.length >= 60 ? 'EVALUATED_WITH_LIMITATIONS' : 'PILOT_EVIDENCE_ONLY',
    sampleSize: records.length,
    evalSampleSize: split.eval.length,
    independentJourneys,
    holdoutStrategy: 'GROUPED_JOURNEY_HOLDOUT',
    sampleSizePlan: powerPlan,
    baselines: {
      trainingSetMean: computeRegressionMetrics(pTrainMean, { seed }),
      roadCategoryMedian: computeRegressionMetrics(pRoadMedian, { seed }),
      historicalSegmentMedian: computeRegressionMetrics(pHistorical, { seed }),
      v10ContextualRule: computeRegressionMetrics(pV10Rule, { seed }),
      speedTwinModel: computeRegressionMetrics(pSpeedTwin, { seed })
    },
    pairedComparisonVsRoadClassMedian: computePairedComparison(absErrSpeedTwin, absErrRoadMed, {
      groupIds: evalGroups,
      seed
    }),
    v85EvaluationEligible: independentJourneys >= 15 && records.length >= 100
  };
}

export { computeCohensKappa, computeWilsonCI, computePairedComparison, computeSampleSizePlan };
