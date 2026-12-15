import { GPSJourney, GPSObservation, RoadSafetyAlert } from '../models/index.js';
import {
  startConsentedJourney,
  recordJourneyObservation,
  completeJourneyAndSummarize,
  deleteJourneyCascade,
  generateJourneyCsv
} from '../services/live/journeyService.js';

function resolveSessionId(req) {
  return String(req.headers['x-speedtwin-session'] || req.body?.anonymousSessionId || req.query?.sessionId || '').trim();
}

export async function startJourney(req, res, next) {
  try {
    const { anonymousSessionId, consentGranted, mode, retentionDays } = req.validatedBody;
    const journey = await startConsentedJourney({
      anonymousSessionId,
      consentGranted,
      mode,
      retentionDays
    });
    res.status(201).json({ success: true, journey });
  } catch (err) {
    if (err.message.includes('consent')) {
      return res.status(403).json({ success: false, error: err.message });
    }
    next(err);
  }
}

export async function observeJourneyPoint(req, res, next) {
  try {
    const sessionId = resolveSessionId(req);
    const journey = await GPSJourney.findById(req.params.id).lean();
    if (!journey) {
      return res.status(404).json({ success: false, error: 'Journey not found' });
    }
    if (!sessionId || journey.anonymousSessionId !== sessionId) {
      return res.status(403).json({ success: false, error: 'Journey session mismatch.' });
    }

    const { fix, speedResult, matchResult, roadAssessment, alerts } = req.body || {};
    if (!fix || fix.latitude == null || fix.longitude == null) {
      return res.status(400).json({ success: false, error: 'Valid GPS fix coordinates are required.' });
    }

    const obs = await recordJourneyObservation({
      journeyId: journey._id,
      fix,
      speedResult: speedResult || { measurementSource: 'UNAVAILABLE', qualityStatus: 'VALID', speedConfidence: 0 },
      matchResult,
      roadAssessment,
      alerts: alerts || []
    });

    res.status(201).json({ success: true, observation: obs });
  } catch (err) {
    if (err.message.includes('Consent') || err.message.includes('completed')) {
      return res.status(400).json({ success: false, error: err.message });
    }
    next(err);
  }
}

export async function stopJourney(req, res, next) {
  try {
    const sessionId = resolveSessionId(req);
    const existing = await GPSJourney.findById(req.params.id).lean();
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Journey not found' });
    }
    if (!sessionId || existing.anonymousSessionId !== sessionId) {
      return res.status(403).json({ success: false, error: 'Journey session mismatch.' });
    }

    const result = await completeJourneyAndSummarize(req.params.id, {
      benchmarkHistory: req.body?.benchmarkHistory || []
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function listJourneys(req, res, next) {
  try {
    const sessionId = resolveSessionId(req);
    if (!sessionId) {
      return res.status(400).json({
        success: false,
        error: 'Anonymous session header (x-speedtwin-session) is required to view personal journey records.'
      });
    }
    const journeys = await GPSJourney.find({ anonymousSessionId: sessionId })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    res.json({ success: true, journeys });
  } catch (err) {
    next(err);
  }
}

export async function getJourneyDetails(req, res, next) {
  try {
    const sessionId = resolveSessionId(req);
    const journey = await GPSJourney.findById(req.params.id).lean();
    if (!journey) {
      return res.status(404).json({ success: false, error: 'Journey not found' });
    }
    if (!sessionId || journey.anonymousSessionId !== sessionId) {
      return res.status(403).json({
        success: false,
        error: 'Access denied: private GPS journey traces require matching anonymous session credentials.'
      });
    }

    const [observations, alerts] = await Promise.all([
      GPSObservation.find({ journeyId: journey._id }).sort({ timestamp: 1 }).lean(),
      RoadSafetyAlert.find({ journeyId: journey._id }).sort({ triggeredAt: 1 }).lean()
    ]);

    res.json({ success: true, journey, observations, alerts });
  } catch (err) {
    next(err);
  }
}

export async function exportJourneyCsv(req, res, next) {
  try {
    const sessionId = resolveSessionId(req);
    const journey = await GPSJourney.findById(req.params.id).lean();
    if (!journey) {
      return res.status(404).json({ success: false, error: 'Journey not found' });
    }
    if (!sessionId || journey.anonymousSessionId !== sessionId) {
      return res.status(403).json({ success: false, error: 'Session mismatch for journey export.' });
    }

    const observations = await GPSObservation.find({ journeyId: journey._id })
      .sort({ timestamp: 1 })
      .lean();
    const csv = generateJourneyCsv(journey, observations);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="speedtwin-${journey.journeyCode}.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

export async function deleteJourney(req, res, next) {
  try {
    const sessionId = resolveSessionId(req);
    const journey = await GPSJourney.findById(req.params.id).lean();
    if (!journey) {
      return res.status(404).json({ success: false, error: 'Journey not found' });
    }
    if (!sessionId || journey.anonymousSessionId !== sessionId) {
      return res.status(403).json({ success: false, error: 'Session mismatch for journey deletion.' });
    }

    await deleteJourneyCascade(req.params.id);
    res.json({ success: true, deletedJourneyId: req.params.id });
  } catch (err) {
    next(err);
  }
}

export async function cleanupExpiredJourneys(_req, res, next) {
  try {
    const expired = await GPSJourney.find({
      retentionExpiresAt: { $lte: new Date() }
    }).lean();

    let deletedCount = 0;
    for (const j of expired) {
      const ok = await deleteJourneyCascade(j._id);
      if (ok) deletedCount += 1;
    }

    res.json({ success: true, deletedCount });
  } catch (err) {
    next(err);
  }
}
