import {
  PostedSpeedLimit,
  OperatingSpeedStatistics,
  RoadDataCache
} from '../models/index.js';
import { loadCountryPack } from '../config/countryPack.js';
import {
  fetchDynamicRoadsNearPoint,
  assessDynamicRoadCandidate,
  buildConnectedCustomCorridor
} from '../services/live/roadLookupService.js';
import { evaluateLiveSpeedSample } from '../services/live/liveSpeedService.js';
import { matchGpsPointToRoads } from '../services/live/mapMatchingService.js';
import { evaluateUpcomingRoadHazards } from '../services/live/hazardAlertService.js';
import { extractPostedSpeedLimitInfo } from '../services/live/postedSpeedLimitService.js';
import { fetchTrafficFlowForPoint, fetchChennaiIncidents } from '../services/chennai/trafficProviderService.js';
import { computeSolarDaylightState, fetchRuralWeatherIntelligence } from '../services/v9/nightSightService.js';

export async function getNearbyRoads(req, res, next) {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const radius = Number(req.query.radius || 900);
    const forceRefresh = req.query.refresh === 'true';

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({
        success: false,
        error: 'Valid lat and lng query parameters are required.'
      });
    }

    const bundle = await fetchDynamicRoadsNearPoint({
      latitude: lat,
      longitude: lng,
      radiusMetres: radius,
      forceRefresh
    });

    res.json({
      success: true,
      ...bundle
    });
  } catch (err) {
    next(err);
  }
}

export async function assessSelectedRoad(req, res, next) {
  try {
    const { road, osmFeatures, travelDirection, osmRetrievedAt } = req.body || {};
    if (!road || !road.geometry?.coordinates) {
      return res.status(400).json({
        success: false,
        error: 'Road feature with valid LineString geometry is required.'
      });
    }

    const assessment = await assessDynamicRoadCandidate(road, osmFeatures || {}, {
      travelDirection: travelDirection || 'BOTH',
      osmRetrievedAt: osmRetrievedAt || null
    });

    res.json({
      success: true,
      assessment
    });
  } catch (err) {
    next(err);
  }
}

export async function matchAndAssessLivePosition(req, res, next) {
  try {
    const startedMs = Date.now();
    const {
      latitude,
      longitude,
      timestamp,
      accuracyMetres = null,
      speedMs = null,
      headingDeg = null,
      altitudeM = null,
      prevState = null,
      prevMatch = null,
      recentAlertKeys = [],
      lookAheadMetres = 450,
      isSynthetic = false,
      radiusMetres = 900
    } = req.validatedBody;

    const speedResult = evaluateLiveSpeedSample(
      {
        latitude,
        longitude,
        timestamp,
        accuracyMetres,
        speedMs,
        headingDeg,
        altitudeM,
        isSynthetic
      },
      prevState
    );

    const roadBundle = await fetchDynamicRoadsNearPoint({
      latitude,
      longitude,
      radiusMetres
    });

    const matchResult = matchGpsPointToRoads(
      {
        latitude,
        longitude,
        accuracyMetres: accuracyMetres ?? 15,
        headingDeg,
        prevMatch
      },
      roadBundle.roads || []
    );

    let roadAssessment = null;
    if (matchResult.selected?.candidate) {
      roadAssessment = await assessDynamicRoadCandidate(
        matchResult.selected.candidate,
        roadBundle.osmFeatures || {},
        {
          travelDirection: matchResult.selected.travelDirection || 'BOTH',
          osmRetrievedAt: roadBundle.retrievedAt
        }
      );
    }

    const [liveTraffic, incidentsRes] = await Promise.all([
      fetchTrafficFlowForPoint({
        lat: Number(latitude),
        lng: Number(longitude),
        roadKey: roadAssessment?.roadKey || null,
        roadName: roadAssessment?.highwayName || null,
        roadClass: roadAssessment?.roadClassification || null,
        predictedOperatingSpeedKmh: roadAssessment?.speedEstimate?.meanKmh ?? null
      }),
      fetchChennaiIncidents({
        bbox: [
          Number(longitude) - 0.01,
          Number(latitude) - 0.01,
          Number(longitude) + 0.01,
          Number(latitude) + 0.01
        ]
      })
    ]);

    const solar = computeSolarDaylightState({ latitude: Number(latitude), longitude: Number(longitude) });
    const weather = await fetchRuralWeatherIntelligence({
      latitude: Number(latitude),
      longitude: Number(longitude)
    }).catch(() => null);

    const hazards = evaluateUpcomingRoadHazards({
      position: [Number(longitude), Number(latitude)],
      headingDeg,
      matchedRoad: roadAssessment,
      osmFeatures: roadBundle.osmFeatures || {},
      segments: roadBundle.roads?.map((r) => r.precomputedSegment).filter(Boolean) || [],
      incidents: incidentsRes?.incidents || [],
      lookAheadMetres,
      recentAlertKeys: new Set(recentAlertKeys),
      daylightCondition: solar.actualCondition,
      weather
    });

    const io = req.app.get('io');
    const payload = {
      success: true,
      latencyMs: Date.now() - startedMs,
      provenanceMode: isSynthetic ? 'SYNTHETIC_DEMO' : roadBundle.provenanceMode,
      cacheHit: Boolean(roadBundle.cacheHit),
      osmRetrievedAt: roadBundle.retrievedAt,
      fallbackWarning: roadBundle.fallbackWarning || roadBundle.error || null,
      speedResult,
      liveTraffic,
      matchResult: {
        status: matchResult.status,
        confidence: matchResult.confidence,
        ambiguityReason: matchResult.ambiguityReason,
        candidatesEvaluated: matchResult.candidatesEvaluated,
        distM: matchResult.selected?.distM ?? null,
        snappedCoordinate: matchResult.selected?.snappedCoordinate ?? null,
        travelDirection: matchResult.selected?.travelDirection ?? 'BOTH',
        roadKey: matchResult.selected?.candidate?.roadKey ?? null,
        highwayName: matchResult.selected?.candidate?.highwayName ?? null,
        alternativeRoadName: matchResult.alternativeCandidate?.candidate?.highwayName ?? null
      },
      roadAssessment,
      hazards
    };

    if (io && req.body.socketRoom) {
      io.to(req.body.socketRoom).emit('live:update', payload);
    }

    res.json(payload);
  } catch (err) {
    next(err);
  }
}

export async function createConnectedCustomCorridor(req, res, next) {
  try {
    const { name, startCoord, endCoord, startLabel, endLabel } = req.validatedBody;
    const result = await buildConnectedCustomCorridor({
      name,
      startCoord,
      endCoord,
      startLabel,
      endLabel,
      actor: req.actorName || 'engineer'
    });
    res.status(201).json({
      success: true,
      ...result
    });
  } catch (err) {
    if (
      err.message.includes('not connected') ||
      err.message.includes('No mapped OSM roads') ||
      err.message.includes('>500m')
    ) {
      return res.status(400).json({ success: false, error: err.message });
    }
    next(err);
  }
}

export async function getPostedSpeedLimit(req, res, next) {
  try {
    const roadKey = decodeURIComponent(req.params.roadKey);
    const verified = await PostedSpeedLimit.findOne({ roadKey }).sort({ updatedAt: -1 }).lean();
    if (verified) {
      return res.json({ success: true, postedSpeedLimit: verified });
    }
    const pack = loadCountryPack('india');
    const fallback = extractPostedSpeedLimitInfo(
      { osmId: roadKey },
      { roadClassification: req.query.roadClass || 'primary', countryPack: pack }
    );
    res.json({ success: true, postedSpeedLimit: fallback });
  } catch (err) {
    next(err);
  }
}

export async function upsertVerifiedSpeedLimit(req, res, next) {
  try {
    const { roadKey, maxspeedKmh, provenanceClass, sourceTag, direction, conditionalRaw } =
      req.validatedBody;

    const doc = await PostedSpeedLimit.findOneAndUpdate(
      { roadKey },
      {
        $set: {
          roadKey,
          maxspeedKmh,
          maxspeedRaw: String(maxspeedKmh),
          provenanceClass,
          sourceTag,
          direction: direction || 'BOTH',
          conditionalRaw: conditionalRaw || null,
          verificationStatus: 'VERIFIED',
          confidence: provenanceClass === 'AUTHORITY_VERIFIED_LIMIT' ? 0.98 : 0.9,
          observationDate: new Date()
        }
      },
      { upsert: true, new: true }
    );

    res.status(201).json({ success: true, postedSpeedLimit: doc });
  } catch (err) {
    next(err);
  }
}

export async function getOperatingSpeedStats(req, res, next) {
  try {
    const filter = {};
    if (req.query.roadKey) filter.roadKey = req.query.roadKey;
    const stats = await OperatingSpeedStatistics.find(filter)
      .sort({ sampleCount: -1 })
      .limit(50)
      .lean();
    const cacheCount = await RoadDataCache.countDocuments();
    res.json({
      success: true,
      count: stats.length,
      cacheCount,
      statistics: stats
    });
  } catch (err) {
    next(err);
  }
}
