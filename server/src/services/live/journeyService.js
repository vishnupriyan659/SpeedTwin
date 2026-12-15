import * as turf from '@turf/turf';
import {
  GPSJourney,
  GPSObservation,
  RoadMatch,
  RoadSafetyAlert,
  OperatingSpeedStatistics,
  UserConsent,
  AuditLog
} from '../../models/index.js';
import { computeDescriptiveStats, roundTo } from '../../utils/stats.js';

/**
 * Consent-Gated GPS Journey & Operating-Speed Aggregation Service (Sections 14, 15, 21, 27)
 */

export async function startConsentedJourney({
  anonymousSessionId,
  consentGranted,
  mode = 'REAL_GPS',
  retentionDays = 30
}) {
  if (mode === 'REAL_GPS' && !consentGranted) {
    throw new Error('Explicit user consent is mandatory before collecting real GPS journey observations.');
  }

  let consentDoc = null;
  if (consentGranted) {
    consentDoc = await UserConsent.create({
      anonymousSessionId,
      consentType: 'GPS_OBSERVATION_COLLECTION',
      granted: true,
      grantedAt: new Date(),
      retentionDays: Math.min(365, Math.max(1, Number(retentionDays) || 30))
    });
  }

  const journeyCode = `JRN-${Date.now().toString(36).toUpperCase()}`;
  const cleanRetention = Math.min(365, Math.max(1, Number(retentionDays) || 30));

  const journey = await GPSJourney.create({
    journeyCode,
    anonymousSessionId,
    consentId: consentDoc?._id || null,
    consentGranted: Boolean(consentGranted),
    mode,
    status: 'ACTIVE',
    startedAt: new Date(),
    retentionDays: cleanRetention,
    retentionExpiresAt: new Date(Date.now() + cleanRetention * 86400000)
  });

  await AuditLog.create({
    eventType: 'GPS_JOURNEY_STARTED',
    actor: `anon:${anonymousSessionId.slice(0, 8)}`,
    summary: `Started ${mode} journey ${journeyCode} (consent=${Boolean(consentGranted)}, retention=${cleanRetention}d)`
  });

  return journey;
}

export async function recordJourneyObservation({
  journeyId,
  fix,
  speedResult,
  matchResult,
  roadAssessment,
  alerts = []
}) {
  const journey = await GPSJourney.findById(journeyId);
  if (!journey) throw new Error('Journey not found');
  if (journey.status === 'COMPLETED') {
    throw new Error('Cannot append observations to a completed journey.');
  }
  if (journey.mode === 'REAL_GPS' && !journey.consentGranted) {
    throw new Error('Consent not granted for real GPS observation recording.');
  }

  const obs = await GPSObservation.create({
    journeyId: journey._id,
    anonymousSessionId: journey.anonymousSessionId,
    location: {
      type: 'Point',
      coordinates: [Number(fix.longitude), Number(fix.latitude)]
    },
    timestamp: fix.timestamp ? new Date(fix.timestamp) : new Date(),
    accuracyMetres: fix.accuracyMetres ?? null,
    rawDeviceSpeedMs: fix.speedMs ?? null,
    speedKmh: speedResult.speedKmh,
    headingDeg: fix.headingDeg ?? null,
    altitudeM: fix.altitudeM ?? null,
    measurementSource: speedResult.measurementSource,
    speedConfidence: speedResult.speedConfidence,
    matchedRoadKey: matchResult?.selected?.candidate?.roadKey || null,
    matchedRoadName: matchResult?.selected?.candidate?.highwayName || null,
    matchedSegmentCode: roadAssessment?.segmentCode || matchResult?.selected?.candidate?.segmentCode || null,
    matchStatus: matchResult?.status || 'UNMAPPED',
    matchConfidence: matchResult?.confidence || 0,
    qualityStatus: speedResult.qualityStatus || 'VALID',
    provenanceMode: journey.mode
  });

  if (matchResult) {
    await RoadMatch.create({
      journeyId: journey._id,
      observationId: obs._id,
      location: obs.location,
      candidateCount: matchResult.candidatesEvaluated || 0,
      selectedRoadKey: obs.matchedRoadKey,
      selectedRoadName: obs.matchedRoadName,
      selectedSegmentCode: obs.matchedSegmentCode,
      distanceMetres: matchResult.selected?.distM ?? null,
      headingCompatibility: matchResult.selected?.headingDiffDeg ?? null,
      confidence: matchResult.confidence || 0,
      status: matchResult.status,
      ambiguityReason: matchResult.ambiguityReason || null
    });
  }

  if (alerts.length > 0) {
    await RoadSafetyAlert.insertMany(
      alerts.map((a) => ({
        journeyId: journey._id,
        roadKey: obs.matchedRoadKey,
        segmentCode: obs.matchedSegmentCode,
        alertType: a.alertType,
        title: a.title,
        severity: a.severity,
        distanceAheadM: a.distanceAheadM,
        location: { type: 'Point', coordinates: a.coordinates || obs.location.coordinates },
        triggeredAt: new Date()
      }))
    );
  }

  // Track roads & segments on journey doc cleanly
  const updateSet = {};
  if (obs.matchedRoadName && !journey.roadsTravelled.includes(obs.matchedRoadName)) {
    updateSet.$addToSet = { ...(updateSet.$addToSet || {}), roadsTravelled: obs.matchedRoadName };
  }
  if (obs.matchedSegmentCode && !journey.segmentKeysVisited.includes(obs.matchedSegmentCode)) {
    updateSet.$addToSet = {
      ...(updateSet.$addToSet || {}),
      segmentKeysVisited: obs.matchedSegmentCode
    };
  }
  if (Object.keys(updateSet).length > 0) {
    await GPSJourney.updateOne({ _id: journey._id }, updateSet);
  }

  return obs;
}

export async function completeJourneyAndSummarize(journeyId, { benchmarkHistory = [] } = {}) {
  const journey = await GPSJourney.findById(journeyId);
  if (!journey) throw new Error('Journey not found');

  const observations = await GPSObservation.find({ journeyId: journey._id })
    .sort({ timestamp: 1 })
    .lean();

  const validObs = observations.filter(
    (o) =>
      o.qualityStatus === 'VALID' ||
      o.qualityStatus === 'STATIONARY_DRIFT'
  );
  const rejectedObs = observations.filter(
    (o) => !['VALID', 'STATIONARY_DRIFT'].includes(o.qualityStatus)
  );

  let totalDistanceKm = 0;
  for (let i = 1; i < validObs.length; i++) {
    const d = turf.distance(
      turf.point(validObs[i - 1].location.coordinates),
      turf.point(validObs[i].location.coordinates),
      { units: 'kilometers' }
    );
    if (d <= 0.6) totalDistanceKm += d;
  }

  const endTime = new Date();
  const startTime = journey.startedAt ? new Date(journey.startedAt) : endTime;
  const durationSeconds = Math.max(
    observations.length >= 2
      ? Math.round((new Date(observations[observations.length - 1].timestamp) - new Date(observations[0].timestamp)) / 1000)
      : Math.round((endTime - startTime) / 1000),
    0
  );

  const validSpeeds = validObs
    .filter((o) => o.speedKmh != null && o.measurementSource !== 'UNAVAILABLE')
    .map((o) => o.speedKmh);

  const avgSpeedKmh =
    validSpeeds.length > 0
      ? roundTo(validSpeeds.reduce((a, b) => a + b, 0) / validSpeeds.length, 1)
      : null;
  const maxReliableSpeedKmh = validSpeeds.length > 0 ? roundTo(Math.max(...validSpeeds), 1) : null;

  // Estimate time above benchmark & verified limit from benchmarkHistory or sample intervals
  let timeAboveBenchmarkSec = 0;
  let timeAboveVerifiedLimitSec = 0;
  for (let i = 1; i < validObs.length; i++) {
    const dt = Math.min(15, Math.max(1, (new Date(validObs[i].timestamp) - new Date(validObs[i - 1].timestamp)) / 1000));
    const spd = validObs[i].speedKmh;
    if (spd == null) continue;
    const bh = benchmarkHistory[i] || {};
    if (bh.benchmarkKmh != null && spd > bh.benchmarkKmh) {
      timeAboveBenchmarkSec += dt;
    }
    if (bh.verifiedLimitKmh != null && spd > bh.verifiedLimitKmh) {
      timeAboveVerifiedLimitSec += dt;
    }
  }

  const matchedCount = validObs.filter((o) => o.matchStatus === 'MATCHED').length;
  const gpsCoveragePct = observations.length > 0 ? roundTo((matchedCount / observations.length) * 100, 1) : 0;

  const missingInfo = [];
  if (validSpeeds.length === 0) {
    missingInfo.push('No reliable GPS speed readings captured during this journey.');
  }
  if (journey.mode === 'SYNTHETIC_DEMO') {
    missingInfo.push('SYNTHETIC REPLAY: Simulated demonstration trajectory — excluded from real operating-speed statistics.');
  }

  journey.status = 'COMPLETED';
  journey.endedAt = endTime;
  journey.summary = {
    totalDistanceKm: roundTo(totalDistanceKm, 2),
    durationSeconds,
    totalObservations: observations.length,
    validObservations: validObs.length,
    rejectedObservations: rejectedObs.length,
    avgSpeedKmh,
    maxReliableSpeedKmh,
    timeAboveBenchmarkSec: Math.round(timeAboveBenchmarkSec),
    timeAboveVerifiedLimitSec: Math.round(timeAboveVerifiedLimitSec),
    gpsCoveragePct,
    singleVehicleNotice:
      'Single-vehicle journey trace only; does not represent corridor-wide traffic operating speeds or legal enforcement.',
    missingInfo
  };
  await journey.save();

  // Strictly only aggregate REAL_GPS journeys into OperatingSpeedStatistics
  if (journey.mode === 'REAL_GPS') {
    await refreshOperatingSpeedStatsForRoads(
      Array.from(new Set(validObs.map((o) => o.matchedRoadKey).filter(Boolean)))
    );
  }

  const alerts = await RoadSafetyAlert.find({ journeyId: journey._id }).lean();

  return {
    journey,
    observations,
    alerts
  };
}

/**
 * Aggregates ONLY genuine REAL_GPS observations across distinct journeys (Section 15).
 * Never lets synthetic traces or single-vehicle sampling be mistaken for representative highway speeds.
 */
export async function refreshOperatingSpeedStatsForRoads(roadKeys = []) {
  for (const roadKey of roadKeys) {
    const obs = await GPSObservation.find({
      matchedRoadKey: roadKey,
      provenanceMode: 'REAL_GPS',
      qualityStatus: 'VALID',
      speedKmh: { $ne: null, $gt: 2 }
    }).lean();

    if (obs.length === 0) continue;

    const speeds = obs.map((o) => o.speedKmh);
    const stats = computeDescriptiveStats(speeds);
    const distinctJourneyCount = new Set(obs.map((o) => String(o.journeyId))).size;
    const isRepresentativeTraffic = distinctJourneyCount >= 3 && obs.length >= 15;
    const se = stats.std ? stats.std / Math.sqrt(obs.length) : 4;

    const representationNote = isRepresentativeTraffic
      ? `Aggregated from ${obs.length} valid real GPS observations across ${distinctJourneyCount} distinct journeys.`
      : `Preliminary observed sample (${obs.length} points from ${distinctJourneyCount} journey${
          distinctJourneyCount === 1 ? '' : 's'
        }); NOT yet representative of full highway traffic (requires >=3 distinct journeys & >=15 samples).`;

    await OperatingSpeedStatistics.findOneAndUpdate(
      { roadKey, direction: 'ALL' },
      {
        $set: {
          roadKey,
          segmentCode: obs[0]?.matchedSegmentCode || null,
          sampleCount: obs.length,
          distinctJourneyCount,
          isRepresentativeTraffic,
          representationNote,
          meanKmh: stats.mean,
          medianKmh: stats.median,
          stdKmh: stats.std,
          v85Kmh: stats.p85,
          confidenceInterval95: [
            roundTo(Math.max(5, stats.mean - 1.96 * se), 1),
            roundTo(stats.mean + 1.96 * se, 1)
          ],
          lastObservedAt: obs[obs.length - 1].timestamp
        }
      },
      { upsert: true }
    );
  }
}

export async function deleteJourneyCascade(journeyId) {
  const journey = await GPSJourney.findById(journeyId);
  if (!journey) return false;

  const affectedRoads = Array.from(
    new Set(
      (await GPSObservation.find({ journeyId: journey._id }, { matchedRoadKey: 1 }).lean())
        .map((o) => o.matchedRoadKey)
        .filter(Boolean)
    )
  );

  await Promise.all([
    GPSObservation.deleteMany({ journeyId: journey._id }),
    RoadMatch.deleteMany({ journeyId: journey._id }),
    RoadSafetyAlert.deleteMany({ journeyId: journey._id }),
    GPSJourney.deleteOne({ _id: journey._id })
  ]);

  if (journey.mode === 'REAL_GPS' && affectedRoads.length > 0) {
    for (const rk of affectedRoads) {
      const rem = await GPSObservation.countDocuments({ matchedRoadKey: rk, provenanceMode: 'REAL_GPS' });
      if (rem === 0) {
        await OperatingSpeedStatistics.deleteMany({ roadKey: rk });
      }
    }
    await refreshOperatingSpeedStatsForRoads(affectedRoads);
  }

  await AuditLog.create({
    eventType: 'GPS_JOURNEY_DELETED',
    actor: `anon:${journey.anonymousSessionId.slice(0, 8)}`,
    summary: `Deleted journey ${journey.journeyCode} and all associated raw GPS observations.`
  });

  return true;
}

export function generateJourneyCsv(journey, observations = []) {
  const headers = [
    'journeyCode',
    'timestamp',
    'latitude',
    'longitude',
    'accuracyMetres',
    'speedKmh',
    'measurementSource',
    'qualityStatus',
    'matchedRoadName',
    'matchedSegmentCode',
    'matchStatus',
    'matchConfidence',
    'provenanceMode'
  ];
  const lines = [headers.join(',')];
  for (const o of observations) {
    const [lng, lat] = o.location?.coordinates || [null, null];
    lines.push(
      [
        journey.journeyCode,
        new Date(o.timestamp).toISOString(),
        lat ?? '',
        lng ?? '',
        o.accuracyMetres ?? '',
        o.speedKmh ?? '',
        o.measurementSource,
        o.qualityStatus,
        `"${String(o.matchedRoadName || '').replace(/"/g, '""')}"`,
        o.matchedSegmentCode || '',
        o.matchStatus,
        o.matchConfidence ?? '',
        o.provenanceMode
      ].join(',')
    );
  }
  return lines.join('\n');
}
