import {
  ChennaiIncident,
  TrafficObservation,
  AuditLog
} from '../models/index.js';
import { CHENNAI_BBOX, CHENNAI_DEMO_HUBS } from '../services/chennai/chennaiLocations.js';
import {
  getChennaiViewportIntelligence,
  inspectChennaiSignal,
  inspectChennaiRoad,
  submitCrowdsourcedIncident
} from '../services/chennai/chennaiCityService.js';
import {
  fetchChennaiIncidents,
  fetchTomTomTrafficTile,
  getTrafficProviderStatus
} from '../services/chennai/trafficProviderService.js';
import { roundTo } from '../utils/stats.js';

export async function getChennaiPilotViewport(req, res, next) {
  try {
    const lat = req.query.lat != null ? Number(req.query.lat) : 13.0569;
    const lng = req.query.lng != null ? Number(req.query.lng) : 80.2522;
    const radiusMetres = req.query.radius != null ? Number(req.query.radius) : 1100;
    const hubId = req.query.hub || null;
    const forceRefresh = req.query.refresh === 'true';
    const recordTrafficObservations = req.query.recordSamples === 'true';

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ success: false, error: 'Valid lat and lng coordinates are required.' });
    }

    const payload = await getChennaiViewportIntelligence({
      lat,
      lng,
      radiusMetres,
      hubId,
      forceRefresh,
      recordTrafficObservations
    });

    res.json({ success: true, ...payload });
  } catch (err) {
    next(err);
  }
}

export async function inspectChennaiSignalController(req, res, next) {
  try {
    const { signal, roads = [], osmFeatures = {}, simulatePhaseDemo = false } = req.body || {};
    if (!signal || !Array.isArray(signal.coordinates) || signal.coordinates.length < 2) {
      return res.status(400).json({ success: false, error: 'Signal object with [lng, lat] coordinates is required.' });
    }
    const result = await inspectChennaiSignal({
      signal,
      roads,
      osmFeatures,
      simulatePhaseDemo: Boolean(simulatePhaseDemo)
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function inspectChennaiRoadController(req, res, next) {
  try {
    const { road, osmFeatures = {}, travelDirection = 'BOTH', forceRefresh = false } = req.body || {};
    if (!road || !road.geometry?.coordinates) {
      return res.status(400).json({ success: false, error: 'Road object with valid LineString geometry is required.' });
    }
    const result = await inspectChennaiRoad({
      road,
      osmFeatures,
      travelDirection,
      forceRefresh: Boolean(forceRefresh)
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getChennaiTrafficTileController(req, res) {
  try {
    const { style, z, x, yFile } = req.params;
    const y = String(yFile || '').replace(/\.png$/i, '');
    const tile = await fetchTomTomTrafficTile({
      style,
      z,
      x,
      y,
      forceRefresh: req.query.refresh === 'true'
    });
    if (!tile) {
      return res.status(204).end();
    }
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=180');
    res.set('X-SpeedTwin-Tile-Cache', tile.cacheHit ? 'HIT' : 'MISS');
    return res.send(tile.buffer);
  } catch {
    return res.status(204).end();
  }
}

export async function listChennaiIncidentsController(req, res, next) {
  try {
    const forceRefresh = req.query.refresh === 'true';
    const bboxParam = req.query.bbox
      ? String(req.query.bbox)
          .split(',')
          .map((n) => Number(n.trim()))
      : CHENNAI_BBOX;
    const validBbox = bboxParam.length === 4 && bboxParam.every(Number.isFinite) ? bboxParam : CHENNAI_BBOX;
    const result = await fetchChennaiIncidents({ bbox: validBbox, forceRefresh });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function submitChennaiIncidentController(req, res, next) {
  try {
    const { incidentType, title, description, roadName, latitude, longitude, severity } = req.validatedBody;
    const sessionId = req.headers['x-speedtwin-session'] || null;
    const incident = await submitCrowdsourcedIncident({
      incidentType,
      title,
      description,
      roadName,
      latitude,
      longitude,
      severity,
      sessionId
    });
    res.status(201).json({ success: true, incident });
  } catch (err) {
    next(err);
  }
}

export async function verifyChennaiIncidentController(req, res, next) {
  try {
    const action = req.body?.action === 'dismiss' ? 'DISMISSED' : 'VERIFIED_INCIDENT';
    const doc = await ChennaiIncident.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          verificationStatus: action,
          sourceType: action === 'VERIFIED_INCIDENT' ? 'AUTHORITY_VERIFIED' : undefined,
          lastUpdatedAt: new Date()
        }
      },
      { new: true }
    ).lean();
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Incident not found.' });
    }
    await AuditLog.create({
      actor: req.actorName || 'engineer',
      role: req.reviewerRole || 'engineer',
      action: `CHENNAI_INCIDENT_${action}`,
      entityType: 'ChennaiIncident',
      entityId: String(doc._id)
    }).catch(() => {});
    res.json({ success: true, incident: doc });
  } catch (err) {
    next(err);
  }
}

export async function getChennaiProviderStatusController(_req, res) {
  res.json({
    success: true,
    hubs: CHENNAI_DEMO_HUBS,
    bbox: CHENNAI_BBOX,
    provider: getTrafficProviderStatus()
  });
}

export async function getChennaiSpeedValidationController(_req, res, next) {
  try {
    const heldOut = await TrafficObservation.find({
      holdoutSplit: 'HELD_OUT_VALIDATION',
      predictedOperatingSpeedKmh: { $ne: null }
    })
      .sort({ observedAt: -1 })
      .limit(500)
      .lean();

    const totalObs = await TrafficObservation.countDocuments();
    let maeKmh = null;
    let rmseKmh = null;
    let status = 'NOT_EVALUATED';

    if (heldOut.length >= 10) {
      let absErr = 0;
      let sqErr = 0;
      for (const o of heldOut) {
        const diff = o.predictedOperatingSpeedKmh - o.currentSpeedKmh;
        absErr += Math.abs(diff);
        sqErr += diff * diff;
      }
      maeKmh = roundTo(absErr / heldOut.length, 2);
      rmseKmh = roundTo(Math.sqrt(sqErr / heldOut.length), 2);
      status = 'EVALUATED_WITH_PROVIDER_FLOW_HOLDOUT';
    } else if (heldOut.length > 0) {
      status = 'INSUFFICIENT_HELD_OUT_SAMPLES';
    }

    res.json({
      success: true,
      validation: {
        status,
        totalProviderObservations: totalObs,
        heldOutPairedCount: heldOut.length,
        minimumRequired: 10,
        maeKmh,
        rmseKmh,
        recentSamples: heldOut.slice(0, 12).map((o) => ({
          roadName: o.roadName || o.roadKey,
          provider: o.provider,
          observedTrafficSpeedKmh: o.currentSpeedKmh,
          freeFlowSpeedKmh: o.freeFlowSpeedKmh,
          predictedOperatingSpeedKmh: o.predictedOperatingSpeedKmh,
          congestionLevel: o.congestionLevel,
          observedAt: o.observedAt
        }))
      }
    });
  } catch (err) {
    next(err);
  }
}
