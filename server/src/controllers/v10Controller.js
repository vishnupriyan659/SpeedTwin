import mongoose from 'mongoose';
import {
  RoadSegment,
  FieldObservationSession,
  FieldSpeedObservation,
  SpeedPredictionLog
} from '../models/index.js';
import {
  CONTEXTUAL_SPEED_CONFIG,
  buildSegmentSpeedIntelligence,
  detectCorridorTransitions
} from '../services/v9/speedIntelligenceService.js';
import {
  SPEED_MODEL_VERSION,
  FIELD_OBSERVATION_CSV_TEMPLATE,
  runV10SpeedPredictionValidation,
  recordFieldObservation,
  discoverGenuineRuralPilotExamples,
  logSpeedPrediction,
  linkIndependentObservationToPrediction
} from '../services/v10/speedPredictionValidationService.js';
import { computeSolarDaylightState, fetchRuralWeatherIntelligence, evaluateSegmentNightVisibility } from '../services/v9/nightSightService.js';

/**
 * SpeedTwin V10 — Phase 1 Controller
 * Exposes configurable contextual speed intelligence, leakage-free speed prediction validation,
 * field data collection workspace, 6 automated rural pilot examples, and self-learning prediction logs.
 */

export async function getContextualSpeedConfigController(_req, res) {
  res.json({
    success: true,
    modelVersion: SPEED_MODEL_VERSION,
    config: CONTEXTUAL_SPEED_CONFIG
  });
}

export async function getSegmentExplainableSpeedController(req, res, next) {
  try {
    const seg = await RoadSegment.findById(req.params.id).lean();
    if (!seg) return res.status(404).json({ success: false, error: 'RoadSegment not found.' });

    const coords = seg.centroid?.coordinates || [79.546, 11.926];
    const solar = computeSolarDaylightState({ latitude: coords[1], longitude: coords[0] });
    const daylightCondition = req.query.daylightScenario && req.query.daylightScenario !== 'ACTUAL'
      ? req.query.daylightScenario
      : solar.actualCondition;
    const weather = await fetchRuralWeatherIntelligence({ latitude: coords[1], longitude: coords[0], corridorId: seg.corridorId });
    const nightVis = await evaluateSegmentNightVisibility({ segment: seg, weather, persist: false });

    const speedIntel = await buildSegmentSpeedIntelligence({
      segment: seg,
      daylightCondition,
      weather,
      nightAssessment: nightVis,
      vehicleCategory: req.query.vehicleCategory || 'ALL_GENERAL_VEHICLES'
    });

    let predictionLog = null;
    if (req.query.logPrediction !== 'false') {
      // Throttle automatic logging to once per 10 min per segment unless explicitly forced via logPrediction=true
      const recentLog =
        req.query.logPrediction === 'true'
          ? null
          : await SpeedPredictionLog.findOne({
              roadSegmentId: seg._id,
              predictionTimestamp: { $gte: new Date(Date.now() - 10 * 60 * 1000) }
            }).lean();
      if (recentLog) {
        predictionLog = recentLog;
      } else {
        predictionLog = await logSpeedPrediction({
          segment: seg,
          speedIntel,
          daylightCondition,
          weatherCondition: weather?.conditionLabel || 'UNKNOWN',
          actor: req.actorName || 'Safety Engineer'
        });
      }
    }

    res.json({
      success: true,
      segmentCode: seg.segmentCode,
      daylightCondition,
      weather,
      ...speedIntel,
      predictionLog
    });
  } catch (err) {
    next(err);
  }
}

export async function getV10TransitionsController(req, res, next) {
  try {
    const segments = await RoadSegment.find({ corridorId: req.params.corridorId }).sort({ sequenceIndex: 1 }).lean();
    const transitions = detectCorridorTransitions(req.params.corridorId, segments);
    res.json({
      success: true,
      corridorId: req.params.corridorId,
      transitionCount: transitions.length,
      transitions
    });
  } catch (err) {
    next(err);
  }
}

export async function getV10SpeedValidationController(req, res, next) {
  try {
    const result = await runV10SpeedPredictionValidation({
      corridorId: req.query.corridorId || null,
      predictionTarget: req.query.target === 'V85_FREE_FLOW_SPEED' ? 'V85_FREE_FLOW_SPEED' : 'MEAN_OPERATING_SPEED',
      holdoutMode: req.query.holdoutMode === 'GEOGRAPHIC_CORRIDOR' ? 'GEOGRAPHIC_CORRIDOR' : 'TEMPORAL_OR_JOURNEY_SPLIT'
    });
    res.json({ success: true, validation: result });
  } catch (err) {
    next(err);
  }
}

// --- Section 11: Field Data Collection Workspace ---
export async function listFieldSessionsController(req, res, next) {
  try {
    const collectorId = req.headers['x-speedtwin-session'] || req.query.sessionId || 'anon-collector';
    const [sessions, observations] = await Promise.all([
      FieldObservationSession.find({ anonymousCollectorId: collectorId, status: { $ne: 'DELETED' } })
        .sort({ startedAt: -1 })
        .limit(40)
        .lean(),
      FieldSpeedObservation.find({ anonymousCollectorId: collectorId })
        .sort({ observedAt: -1 })
        .limit(120)
        .lean()
    ]);
    const distinctJourneys = new Set(observations.map((o) => o.journeyId)).size;
    res.json({
      success: true,
      sessions,
      observations,
      summary: {
        totalObservations: observations.length,
        distinctIndependentJourneys: distinctJourneys
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function startFieldSessionController(req, res, next) {
  try {
    const body = req.body || {};
    if (body.consentGranted !== true) {
      return res.status(400).json({
        success: false,
        error: 'Explicit user consent (consentGranted: true) is required before starting field observation collection.'
      });
    }
    const collectorId = req.headers['x-speedtwin-session'] || body.anonymousCollectorId || 'anon-collector';
    const doc = await FieldObservationSession.create({
      sessionCode: `FSESS-${Date.now().toString(36).toUpperCase()}`,
      anonymousCollectorId: collectorId,
      corridorId: body.corridorId || null,
      consentGranted: true,
      consentTimestamp: new Date(),
      vehicleCategory: body.vehicleCategory || 'CAR_LMV',
      collectionMethod: body.collectionMethod || 'SMARTPHONE_GPS',
      status: 'ACTIVE',
      notes: body.notes || ''
    });
    res.status(201).json({ success: true, session: doc.toObject() });
  } catch (err) {
    next(err);
  }
}

export async function stopFieldSessionController(req, res, next) {
  try {
    const collectorId = req.headers['x-speedtwin-session'] || req.query.sessionId || 'anon-collector';
    const doc = await FieldObservationSession.findOneAndUpdate(
      { _id: req.params.id, anonymousCollectorId: collectorId },
      { $set: { status: 'STOPPED', stoppedAt: new Date() } },
      { new: true }
    ).lean();
    if (!doc) return res.status(404).json({ success: false, error: 'Field session not found for this collector session.' });
    res.json({ success: true, session: doc });
  } catch (err) {
    next(err);
  }
}

export async function recordFieldObservationController(req, res, next) {
  try {
    const body = req.body || {};
    const collectorId = req.headers['x-speedtwin-session'] || body.anonymousCollectorId || 'anon-collector';
    const result = await recordFieldObservation({
      sessionId: body.sessionId || null,
      journeyId: body.journeyId || body.sessionId || `JRN-${Date.now().toString(36)}`,
      anonymousCollectorId: collectorId,
      corridorId: body.corridorId || null,
      segmentId: body.segmentId || null,
      latitude: body.latitude,
      longitude: body.longitude,
      observedSpeedKmh: body.observedSpeedKmh,
      manualReferenceSpeedKmh: body.manualReferenceSpeedKmh ?? null,
      vehicleCategory: body.vehicleCategory || 'CAR_LMV',
      gpsAccuracyMetres: body.gpsAccuracyMetres ?? null,
      sourceType: body.sourceType || 'CONSENTED_SMARTPHONE_GPS',
      daylightCondition: body.daylightCondition || 'UNKNOWN',
      weatherCondition: body.weatherCondition || 'UNKNOWN',
      observedAt: body.observedAt || new Date(),
      notes: body.notes || ''
    });
    res.status(result.accepted ? 201 : 400).json({ success: result.accepted, ...result });
  } catch (err) {
    next(err);
  }
}

export async function importFieldObservationsCsvController(req, res, next) {
  try {
    const body = req.body || {};
    const csvText = String(body.csvContent || '');
    if (!csvText.trim()) {
      return res.status(400).json({ success: false, error: 'Non-empty csvContent is required.' });
    }
    const collectorId = req.headers['x-speedtwin-session'] || body.anonymousCollectorId || 'anon-collector';
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    let acceptedCount = 0;
    let rejectedCount = 0;
    const rejectionBreakdown = {};

    const maxRows = 500;
    const dataLines = lines.filter((l) => !l.toLowerCase().startsWith('journey_id'));
    const truncated = dataLines.length > maxRows;

    for (const line of dataLines.slice(0, maxRows)) {
      const parts = line.split(',').map((p) => p.trim());
      const [
        journeyId,
        timestampIso,
        lat,
        lng,
        obsSpeed,
        manualRef,
        vehCat,
        gpsAcc,
        srcType,
        daylight,
        weather
      ] = parts;

      const r = await recordFieldObservation({
        journeyId: journeyId || `CSV-${Date.now().toString(36)}`,
        anonymousCollectorId: collectorId,
        corridorId: body.corridorId || null,
        latitude: lat,
        longitude: lng,
        observedSpeedKmh: obsSpeed,
        manualReferenceSpeedKmh: manualRef || null,
        vehicleCategory: vehCat || 'CAR_LMV',
        gpsAccuracyMetres: gpsAcc || null,
        sourceType: srcType || 'INDEPENDENT_TRAFFIC_SURVEY',
        daylightCondition: daylight || 'UNKNOWN',
        weatherCondition: weather || 'UNKNOWN',
        observedAt: timestampIso || new Date()
      });

      if (r.accepted) {
        acceptedCount += 1;
      } else {
        rejectedCount += 1;
        for (const code of r.rejectionReasons || ['INVALID_ROW']) {
          rejectionBreakdown[code] = (rejectionBreakdown[code] || 0) + 1;
        }
      }
    }

    res.status(201).json({
      success: true,
      acceptedCount,
      rejectedCount,
      truncated,
      maxRowsPerImport: maxRows,
      rejectionBreakdown
    });
  } catch (err) {
    next(err);
  }
}

export async function downloadFieldCsvTemplateController(_req, res) {
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="speedtwin-v10-field-observations-template.csv"');
  res.send(FIELD_OBSERVATION_CSV_TEMPLATE);
}

export async function exportFieldObservationsCsvController(req, res, next) {
  try {
    const collectorId = req.headers['x-speedtwin-session'] || req.query.sessionId || 'anon-collector';
    const rows = await FieldSpeedObservation.find({ anonymousCollectorId: collectorId })
      .sort({ observedAt: -1 })
      .limit(1000)
      .lean();
    const header =
      'observation_code,journey_id,timestamp_iso,segment_code,latitude,longitude,observed_speed_kmh,manual_ref_speed_kmh,vehicle_category,gps_accuracy_m,source_type,daylight_condition,weather_condition\n';
    const body = rows
      .map((r) =>
        [
          r.observationCode,
          r.journeyId,
          new Date(r.observedAt).toISOString(),
          r.segmentCode || '',
          r.location?.coordinates?.[1] ?? '',
          r.location?.coordinates?.[0] ?? '',
          r.observedSpeedKmh,
          r.manualReferenceSpeedKmh ?? '',
          r.vehicleCategory,
          r.gpsAccuracyMetres ?? '',
          r.sourceType,
          r.daylightCondition,
          r.weatherCondition
        ].join(',')
      )
      .join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="speedtwin-v10-field-observations.csv"');
    res.send(header + body);
  } catch (err) {
    next(err);
  }
}

export async function deleteFieldJourneyController(req, res, next) {
  try {
    const collectorId = req.headers['x-speedtwin-session'] || req.query.sessionId || 'anon-collector';
    const { journeyId } = req.params;
    const delObs = await FieldSpeedObservation.deleteMany({
      journeyId,
      anonymousCollectorId: collectorId
    });
    const sessionQuery = {
      anonymousCollectorId: collectorId,
      $or: [{ sessionCode: journeyId }, ...(mongoose.isValidObjectId(journeyId) ? [{ _id: journeyId }] : [])]
    };
    const updSess = await FieldObservationSession.updateMany(sessionQuery, {
      $set: { status: 'DELETED', stoppedAt: new Date() }
    });
    res.json({
      success: true,
      deletedObservations: delObs.deletedCount,
      deletedSessions: updSess.modifiedCount
    });
  } catch (err) {
    next(err);
  }
}

// --- Section 12: Automated 6 Genuine Rural Pilot Examples ---
export async function getRuralPilotExamplesController(_req, res, next) {
  try {
    const data = await discoverGenuineRuralPilotExamples();
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

// --- Section 14: Self-Learning Prediction Audit Logs ---
export async function listPredictionLogsController(req, res, next) {
  try {
    const filter = req.query.corridorId ? { corridorId: req.query.corridorId } : {};
    const logs = await SpeedPredictionLog.find(filter).sort({ predictionTimestamp: -1 }).limit(80).lean();
    res.json({ success: true, modelVersion: SPEED_MODEL_VERSION, logs });
  } catch (err) {
    next(err);
  }
}

export async function linkPredictionObservationController(req, res, next) {
  try {
    const { observedSpeedKmh, source } = req.body || {};
    if (observedSpeedKmh == null || !Number.isFinite(Number(observedSpeedKmh))) {
      return res.status(400).json({ success: false, error: 'Numeric observedSpeedKmh is required.' });
    }
    const updated = await linkIndependentObservationToPrediction({
      predictionId: req.params.predictionId,
      observedSpeedKmh,
      source: source || 'INDEPENDENT_FIELD_SURVEY',
      actor: req.actorName || 'Safety Engineer'
    });
    res.json({ success: true, predictionLog: updated });
  } catch (err) {
    next(err);
  }
}
