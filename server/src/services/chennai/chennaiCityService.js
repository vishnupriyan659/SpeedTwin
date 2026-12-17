import * as turf from '@turf/turf';
import { ChennaiIncident, PostedSpeedLimit, AuditLog } from '../../models/index.js';
import {
  CHENNAI_BBOX,
  CHENNAI_DEMO_HUBS,
  isPointInsideChennaiBounds
} from './chennaiLocations.js';
import {
  fetchDynamicRoadsNearPoint,
  assessDynamicRoadCandidate
} from '../live/roadLookupService.js';
import {
  fetchTrafficFlowForPoint,
  fetchTrafficFlowBatchForRoads,
  fetchChennaiIncidents,
  getTrafficProviderStatus
} from './trafficProviderService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * Loads a viewport-scoped Chennai road network tile + traffic signals + flow + incidents
 * and computes strictly genuine live city statistics without hardcoded numbers.
 */
export async function getChennaiViewportIntelligence({
  lat = 13.0569,
  lng = 80.2522,
  radiusMetres = 1100,
  hubId = null,
  forceRefresh = false,
  recordTrafficObservations = false
}) {
  const hub = CHENNAI_DEMO_HUBS.find((h) => h.id === hubId) || null;
  const targetLat = hub ? hub.lat : Number(lat);
  const targetLng = hub ? hub.lng : Number(lng);
  const targetRadius = hub ? hub.radiusMetres : Math.min(2000, Math.max(350, Number(radiusMetres) || 1000));

  const osmBundle = await fetchDynamicRoadsNearPoint({
    latitude: targetLat,
    longitude: targetLng,
    radiusMetres: targetRadius,
    forceRefresh
  });

  const roads = osmBundle.roads || [];
  const osmFeatures = osmBundle.osmFeatures || {};
  const signals = osmFeatures.trafficSignals || [];
  const schools = osmFeatures.schools || [];
  const hospitals = osmFeatures.hospitals || [];
  const crossings = osmFeatures.crossings || [];
  const busStops = osmFeatures.busStops || [];
  const junctions = osmFeatures.junctions || [];
  const speedBreakers = osmFeatures.speedBreakers || [];
  const roundabouts = osmFeatures.roundabouts || [];

  // Check verified speed limit overrides cleanly in one batch
  const roadKeys = roads.map((r) => r.roadKey).filter(Boolean);
  const verifiedOverrides = await PostedSpeedLimit.find({
    roadKey: { $in: roadKeys },
    provenanceClass: { $in: ['AUTHORITY_VERIFIED_LIMIT', 'FIELD_VERIFIED_LIMIT'] }
  })
    .lean()
    .catch(() => []);
  const overrideMap = new Map(verifiedOverrides.map((v) => [v.roadKey, v]));

  // Enrich each road with lightweight safety risk, benchmark & predicted operating speed summary
  const enrichedRoads = roads.map((r) => {
    const quick = assessLightWeightRoadMetrics(r, osmFeatures, overrideMap.get(r.roadKey));
    return {
      ...r,
      ...quick
    };
  });

  // Fetch traffic flow probes & live incidents concurrently within bounded rate limits
  const [trafficBatch, incidentsBundle] = await Promise.all([
    fetchTrafficFlowBatchForRoads(enrichedRoads, {
      maxProbes: 10,
      forceRefresh,
      recordObservations: recordTrafficObservations
    }),
    fetchChennaiIncidents({
      bbox: osmBundle.bbox || CHENNAI_BBOX,
      forceRefresh
    })
  ]);

  const finalRoads = enrichedRoads.map((r) => {
    const flow = trafficBatch.flowsByRoadKey[r.roadKey] || null;
    return {
      ...r,
      trafficFlow: flow || {
        available: false,
        congestionLevel: 'GREY',
        congestionLabel: trafficBatch.providerStatus.configured
          ? 'Not Probed / Data Unavailable'
          : 'Traffic API Key Not Configured',
        color: '#64748B',
        currentSpeedKmh: null,
        freeFlowSpeedKmh: null
      }
    };
  });

  // Calculate all dashboard metrics strictly from real loaded records (ZERO hardcoded stats)
  const liveFlows = finalRoads.map((r) => r.trafficFlow).filter((f) => f && f.available && f.currentSpeedKmh != null);
  const congestedCount = liveFlows.filter((f) => f.congestionLevel === 'ORANGE' || f.congestionLevel === 'RED').length;
  const avgTrafficSpeed =
    liveFlows.length > 0
      ? roundTo(liveFlows.reduce((acc, f) => acc + f.currentSpeedKmh, 0) / liveFlows.length, 1)
      : null;

  const activeIncidents = incidentsBundle.incidents || [];
  const roadClosuresCount =
    activeIncidents.filter((i) => i.roadClosed || i.incidentType === 'ROAD_CLOSURE').length +
    liveFlows.filter((f) => f.roadClosure).length;

  const safetyReviewCount = finalRoads.filter(
    (r) => r.decision === 'PRIORITY_REVIEW' || r.decision === 'VERIFY_FIRST'
  ).length;

  const trafficCoveragePct =
    finalRoads.length > 0 ? roundTo((liveFlows.length / finalRoads.length) * 100, 1) : 0;

  return {
    pilotCity: 'Chennai, Tamil Nadu, India',
    insideChennaiBounds: isPointInsideChennaiBounds(targetLat, targetLng),
    center: { lat: targetLat, lng: targetLng },
    bbox: osmBundle.bbox,
    activeHub: hub,
    hubs: CHENNAI_DEMO_HUBS,
    osmProvenance: {
      provenanceMode: osmBundle.provenanceMode,
      sourceEndpoint: osmBundle.sourceEndpoint,
      attribution: osmBundle.attribution,
      retrievedAt: osmBundle.retrievedAt,
      cacheHit: Boolean(osmBundle.cacheHit),
      fallbackWarning: osmBundle.fallbackWarning || null
    },
    trafficProvider: trafficBatch.providerStatus,
    signalFeedStatus: {
      status: 'LIVE_SIGNAL_STATUS_UNAVAILABLE',
      reason:
        'Authorised Greater Chennai Traffic Police (GCTP) / CSCL ATCS live signal phase timing feeds are internal and not publicly accessible.',
      optionalSimulationSupported: true
    },
    statistics: {
      mappedRoads: finalRoads.length,
      mappedTrafficSignals: signals.length,
      monitoredTrafficSegments: liveFlows.length,
      congestedSegments: congestedCount,
      activeReportedIncidents: activeIncidents.length,
      reportedRoadClosures: roadClosuresCount,
      averageObservedTrafficSpeedKmh: avgTrafficSpeed,
      segmentsRequiringSafetyReview: safetyReviewCount,
      trafficDataCoveragePct: trafficCoveragePct,
      lastDataRefreshTime: new Date().toISOString()
    },
    layers: {
      roads: finalRoads,
      trafficSignals: signals,
      incidents: activeIncidents,
      schools,
      hospitals,
      crossings,
      busStops,
      junctions,
      speedBreakers,
      roundabouts
    }
  };
}

/**
 * Builds complete Click-Any-Signal inspection payload.
 */
export async function inspectChennaiSignal({ signal, roads = [], osmFeatures = {}, simulatePhaseDemo = false }) {
  if (!signal || !Array.isArray(signal.coordinates)) {
    throw new Error('Valid signal coordinates are required.');
  }

  const sigPt = turf.point(signal.coordinates);
  const nearbyRoads = roads
    .map((r) => {
      if (!r.geometry?.coordinates || r.geometry.coordinates.length < 2) return null;
      const distM = roundTo(
        turf.pointToLineDistance(sigPt, turf.lineString(r.geometry.coordinates), { units: 'kilometers' }) * 1000,
        1
      );
      return { road: r, distM };
    })
    .filter((x) => x && x.distM <= 120)
    .sort((a, b) => a.distM - b.distM);

  const primaryRoad = nearbyRoadPick(nearbyRoads);
  const nearbyCrossings = (osmFeatures.crossings || []).filter((c) => {
    if (!c.coordinates) return false;
    return turf.distance(sigPt, turf.point(c.coordinates), { units: 'kilometers' }) * 1000 <= 90;
  });

  const trafficFlow = await fetchTrafficFlowForPoint({
    lat: signal.coordinates[1],
    lng: signal.coordinates[0],
    roadKey: primaryRoad?.roadKey || signal.osmId,
    roadName: primaryRoad?.highwayName || signal.name || 'Chennai Junction'
  });

  let safeSpeedBenchmarkKmh = 30;
  let benchmarkReason = 'Signalized urban junction with pedestrian crossing exposure -> Safe System Urban Intersection threshold <= 30-40 km/h.';
  if (primaryRoad) {
    const assessed = await assessDynamicRoadCandidate(primaryRoad, osmFeatures);
    safeSpeedBenchmarkKmh = assessed.benchmark?.candidateBenchmarkKmh ?? 30;
    benchmarkReason = assessed.benchmark?.explanation || assessed.quickSummary?.explanation || benchmarkReason;
  }

  // Strictly honest signal timing status
  const signalTiming = {
    status: 'LIVE_SIGNAL_STATUS_UNAVAILABLE',
    currentPhase: null,
    remainingPhaseSec: null,
    lastUpdated: null,
    source: 'GCTP / CSCL ITMS Public API Unavailable',
    message: 'LIVE SIGNAL STATUS UNAVAILABLE — Authorised Chennai ATCS/ITMS phase timing data is not publicly exposed.'
  };

  let simulatedDemoPhase = null;
  if (simulatePhaseDemo) {
    const phases = ['GREEN', 'YELLOW', 'RED'];
    const idx = Math.floor(Date.now() / 15000) % 3;
    simulatedDemoPhase = {
      isSimulatedDemo: true,
      banner: 'SIMULATED DEMONSTRATION ONLY — NOT REAL CHENNAI SIGNAL TIMING',
      phase: phases[idx],
      remainingPhaseSec: 15 - (Math.floor(Date.now() / 1000) % 15),
      cycleSec: 45
    };
  }

  return {
    signal: {
      osmId: signal.osmId,
      coordinates: signal.coordinates,
      junctionName: signal.junctionName || signal.name || primaryRoad?.highwayName || 'Mapped Signalized Junction',
      associatedRoadName: primaryRoad?.highwayName || 'Unnamed Intersecting Road',
      nearbyRoadNames: Array.from(new Set(nearbyRoads.map((n) => n.road.highwayName).filter(Boolean))).slice(0, 5),
      nearbyPedestrianCrossingsCount: nearbyCrossings.length,
      trafficConditions: trafficFlow,
      approachSpeedKmh: trafficFlow.available ? trafficFlow.currentSpeedKmh : null,
      safeSpeedBenchmarkKmh,
      benchmarkReason,
      signalTiming,
      simulatedDemoPhase,
      dataSource: 'OpenStreetMap (highway=traffic_signals) + TomTom Flow API (when configured)'
    }
  };
}

/**
 * Builds complete Click-Any-Road assessment combining SpeedTwin engines, live traffic, and nearby incidents.
 */
export async function inspectChennaiRoad({ road, osmFeatures = {}, travelDirection = 'BOTH', forceRefresh = false }) {
  const assessment = await assessDynamicRoadCandidate(road, osmFeatures, { travelDirection });

  const coords = road.geometry?.coordinates || [];
  const mid = coords[Math.floor(coords.length / 2)] || coords[0];
  const predictedSpeed =
    assessment.speedEstimate?.centralEstimateKmh ?? road.predictedOperatingSpeedKmh ?? null;

  const liveTraffic = mid
    ? await fetchTrafficFlowForPoint({
        lat: mid[1],
        lng: mid[0],
        roadKey: assessment.roadKey,
        roadName: assessment.highwayName,
        roadClass: assessment.roadClassification,
        predictedOperatingSpeedKmh: predictedSpeed,
        forceRefresh,
        recordObservation: true
      })
    : { available: false, congestionLevel: 'GREY', congestionLabel: 'Data Unavailable', currentSpeedKmh: null };

  const roadLine = coords.length >= 2 ? turf.lineString(coords) : null;
  const withinRoadCorridor = (ptCoords, maxM = 120) => {
    if (!roadLine || !ptCoords) return false;
    return turf.pointToLineDistance(turf.point(ptCoords), roadLine, { units: 'kilometers' }) * 1000 <= maxM;
  };

  const nearbySignals = (osmFeatures.trafficSignals || []).filter((s) => withinRoadCorridor(s.coordinates, 80));
  const nearbySchools = (osmFeatures.schools || []).filter((s) => withinRoadCorridor(s.coordinates, 200));
  const nearbyHospitals = (osmFeatures.hospitals || []).filter((s) => withinRoadCorridor(s.coordinates, 200));
  const nearbySpeedBreakers = (osmFeatures.speedBreakers || []).filter((s) => withinRoadCorridor(s.coordinates, 60));

  const bbox = roadLine ? turf.bbox(roadLine) : CHENNAI_BBOX;
  const padBbox = [bbox[0] - 0.005, bbox[1] - 0.005, bbox[2] + 0.005, bbox[3] + 0.005];
  const incidentsRes = await fetchChennaiIncidents({ bbox: padBbox });
  const nearbyIncidents = (incidentsRes.incidents || []).filter((i) =>
    withinRoadCorridor(i.location?.coordinates, 150)
  );

  const postedStatus = assessment.postedSpeedLimit?.status || 'UNKNOWN_LIMIT';
  const legalLimitDisplay =
    assessment.postedSpeedLimit?.maxspeedKmh != null
      ? `${assessment.postedSpeedLimit.maxspeedKmh} km/h (${postedStatus})`
      : 'UNKNOWN (No OSM maxspeed or verified sign record)';

  const completenessPct = Math.round((assessment.quickSummary?.evidenceCompleteness ?? 0) * 100);

  return {
    assessment,
    liveTraffic,
    coverageStatus: liveTraffic.available ? 'MONITORED_LIVE_FLOW' : 'NO_FLOW_DATA_AT_ROAD',
    legalLimitDisplay,
    nearbySignals,
    nearbySchools,
    nearbyHospitals,
    nearbySpeedBreakers,
    nearbyIncidents,
    evidenceCompletenessPct: completenessPct,
    dataConfidence:
      completenessPct >= 65
        ? 'MODERATE_TO_HIGH'
        : completenessPct >= 40
          ? 'MODERATE'
          : 'INSUFFICIENT_EVIDENCE'
  };
}

/**
 * Allows voluntary crowdsourced incident reporting strictly labelled UNVERIFIED_USER_REPORT.
 */
export async function submitCrowdsourcedIncident({
  incidentType,
  title,
  description = '',
  roadName = null,
  latitude,
  longitude,
  severity = 'MODERATE',
  sessionId = null
}) {
  const incidentKey = `user:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const doc = await ChennaiIncident.create({
    incidentKey,
    incidentType,
    sourceType: 'CROWDSOURCED_USER',
    verificationStatus: 'UNVERIFIED_USER_REPORT',
    severity,
    title: String(title).trim(),
    description: String(description || '').trim(),
    roadName: roadName || null,
    locationLabel: 'Chennai Crowdsourced Report',
    location: { type: 'Point', coordinates: [Number(longitude), Number(latitude)] },
    roadClosed: incidentType === 'ROAD_CLOSURE',
    anonymousSessionId: sessionId || null,
    reportedAt: new Date(),
    lastUpdatedAt: new Date(),
    expiresAt: new Date(Date.now() + 24 * 3600 * 1000)
  });

  await AuditLog.create({
    actor: sessionId || 'Anonymous User',
    role: 'citizen_reporter',
    action: 'CHENNAI_CROWDSOURCED_INCIDENT_SUBMITTED',
    entityType: 'ChennaiIncident',
    entityId: String(doc._id),
    details: { incidentType, roadName, verificationStatus: 'UNVERIFIED_USER_REPORT' }
  }).catch(() => {});

  return doc.toObject();
}

function nearbyRoadPick(list) {
  if (!list.length) return null;
  const nonService = list.find((x) => !['service', 'unclassified'].includes(x.road.roadClassification));
  return (nonService || list[0]).road;
}

function assessLightWeightRoadMetrics(road, osmFeatures, verifiedOverride) {
  const line = turf.lineString(road.geometry.coordinates);
  const near = (arr = [], maxM) =>
    arr.some((x) => {
      const c = x.coordinates || x.geometry?.coordinates;
      return c && turf.pointToLineDistance(turf.point(c), line, { units: 'kilometers' }) * 1000 <= maxM;
    });

  const hasSchool = near(osmFeatures.schools, 180);
  const hasHospital = near(osmFeatures.hospitals, 180);
  const hasSignal = near(osmFeatures.trafficSignals, 60);
  const hasSpeedBreaker = near(osmFeatures.speedBreakers, 50);

  let safeSpeedBenchmarkKmh = 50;
  if (hasSchool || hasHospital) safeSpeedBenchmarkKmh = 30;
  else if (hasSignal || road.isRoundabout) safeSpeedBenchmarkKmh = 40;
  else if (['residential', 'service', 'unclassified'].includes(road.roadClassification)) safeSpeedBenchmarkKmh = 30;
  else if (road.roadClassification === 'trunk' && road.divided) safeSpeedBenchmarkKmh = 70;
  else if (road.roadClassification === 'primary') safeSpeedBenchmarkKmh = 50;
  else if (road.roadClassification === 'secondary' || road.roadClassification === 'tertiary') safeSpeedBenchmarkKmh = 40;

  const rawMax = verifiedOverride?.maxspeedKmh ?? parseNumMaxspeed(road.rawTags?.maxspeed);
  const limitStatus = verifiedOverride
    ? verifiedOverride.provenanceClass
    : rawMax != null
      ? 'OSM_RECORDED_LIMIT'
      : 'UNKNOWN_LIMIT';

  // Estimated operating speed from road class & friction (strictly model estimate)
  let predictedOperatingSpeedKmh =
    road.roadClassification === 'trunk'
      ? 62
      : road.roadClassification === 'primary'
        ? 50
        : road.roadClassification === 'secondary'
          ? 42
          : road.roadClassification === 'tertiary'
            ? 36
            : 28;
  if (hasSchool || hasHospital || hasSignal) predictedOperatingSpeedKmh = Math.max(24, predictedOperatingSpeedKmh - 6);
  if (hasSpeedBreaker) predictedOperatingSpeedKmh = Math.max(20, predictedOperatingSpeedKmh - 8);

  const presentAttrs = [
    road.highwayName,
    road.roadClassification,
    road.lanes,
    road.rawTags?.surface,
    road.rawTags?.sidewalk,
    rawMax
  ].filter((v) => v != null && v !== '').length;
  const evidenceCompletenessPct = Math.round((presentAttrs / 6) * 100);

  const gap = Math.max(0, predictedOperatingSpeedKmh - safeSpeedBenchmarkKmh);
  let decision = 'MONITOR';
  if (evidenceCompletenessPct < 45) decision = 'VERIFY_FIRST';
  else if (gap >= 15 || (hasSchool && predictedOperatingSpeedKmh >= 42)) decision = 'PRIORITY_REVIEW';
  else if (gap >= 8) decision = 'VERIFY_FIRST';

  return {
    postedSpeedLimitKmh: rawMax,
    postedLimitStatus: limitStatus,
    safeSpeedBenchmarkKmh,
    predictedOperatingSpeedKmh,
    hasSchoolOrHospital: hasSchool || hasHospital,
    hasTrafficSignal: hasSignal,
    hasSpeedBreaker,
    evidenceCompletenessPct,
    decision
  };
}

function parseNumMaxspeed(val) {
  if (!val) return null;
  const m = String(val).match(/(\d+)/);
  return m ? Number(m[1]) : null;
}
