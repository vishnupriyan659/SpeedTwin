import fs from 'fs';
import path from 'path';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';
import {
  PostedSpeedLimit,
  TrafficSignObservation,
  TransitionZone
} from '../../models/index.js';
import { fetchTrafficFlowForPoint, getTrafficProviderStatus } from '../chennai/trafficProviderService.js';
import { clamp, roundTo } from '../../utils/stats.js';

/**
 * MODULE 1 — SPEED INTELLIGENCE (PS1 Focus Area 1: Speed Management)
 *
 * Implements:
 *  6.1 Rural traffic coverage verification (NH-332, bypassed settlement roads, rural connectors, SH-58)
 *  6.2 Six separated speed intelligence categories
 *  6.3 Context-aware speed assessment (weather, day/night, alignment, VRU, separation)
 *  6.4 Continuous speed zone generation (suppressing 100m oscillation)
 *  6.5 High-to-low speed transition zone planning
 */

export async function getRuralTrafficCoverageAudit({ liveProbeSample = false, segments = [] } = {}) {
  const auditFile = path.join(env.ROOT_DIR, 'datasets', 'cached', 'rural_traffic_coverage_audit.json');
  const providerStatus = getTrafficProviderStatus();

  if (!liveProbeSample && fs.existsSync(auditFile)) {
    try {
      const cached = JSON.parse(fs.readFileSync(auditFile, 'utf8'));
      return {
        ...cached,
        providerConfigured: providerStatus.configured,
        sourceMode: 'CACHED_GENUINE_TOMTOM_AUDIT'
      };
    } catch {
      // Fall through to live probe if file unreadable
    }
  }

  if (!providerStatus.configured || segments.length === 0) {
    return {
      verifiedAt: new Date().toISOString(),
      provider: providerStatus.selectedProvider,
      providerConfigured: providerStatus.configured,
      segmentsTested: 0,
      segmentsWithLiveCoverage: 0,
      missingCoverageCount: 0,
      missingCoveragePct: 100,
      status: 'LIVE_TRAFFIC_UNAVAILABLE',
      probes: []
    };
  }

  const step = Math.max(1, Math.floor(segments.length / 8));
  const sampled = segments.filter((_, idx) => idx % step === 0).slice(0, 8);
  const probes = [];

  for (const seg of sampled) {
    const coord = seg.centroid?.coordinates || seg.startCoordinate;
    if (!coord) continue;
    const flow = await fetchTrafficFlowForPoint({
      lat: coord[1],
      lng: coord[0],
      roadKey: seg.osmWayIds?.[0] || seg.segmentCode,
      roadName: seg.highwayName || seg.segmentCode,
      roadClass: seg.roadClassification
    });
    probes.push({
      segmentCode: seg.segmentCode,
      roadName: seg.highwayName || seg.indiaClass,
      roadClass: seg.roadClassification,
      coordinate: coord,
      trafficAvailable: Boolean(flow.available),
      status: flow.available ? 'LIVE_DATA' : 'LIVE_TRAFFIC_UNAVAILABLE',
      currentSpeedKmh: flow.currentSpeedKmh ?? null,
      freeFlowSpeedKmh: flow.freeFlowSpeedKmh ?? null,
      confidence: flow.confidence ?? null,
      congestionLevel: flow.congestionLevel || 'GREY',
      lastUpdated: flow.lastUpdated || null
    });
  }

  const covered = probes.filter((p) => p.trafficAvailable).length;
  return {
    verifiedAt: new Date().toISOString(),
    provider: providerStatus.selectedProvider,
    providerConfigured: providerStatus.configured,
    segmentsTested: probes.length,
    segmentsWithLiveCoverage: covered,
    missingCoverageCount: probes.length - covered,
    missingCoveragePct: probes.length > 0 ? roundTo(((probes.length - covered) / probes.length) * 100, 1) : 100,
    probes
  };
}

/**
 * 6.2 & 6.3: Builds the 6 strictly separated speed categories and context-adjusted advisory benchmark.
 */
export async function buildSegmentSpeedIntelligence({
  segment,
  liveTraffic = null,
  currentGpsSpeedKmh = null,
  gpsSpeedSource = 'UNAVAILABLE',
  daylightCondition = 'DAYTIME',
  weather = null,
  nightAssessment = null,
  historicalCrashCount = 0
}) {
  const roadKey = segment.osmWayIds?.[0] || segment.segmentCode;

  const [verifiedOverride, verifiedSign] = await Promise.all([
    PostedSpeedLimit.findOne({
      roadKey,
      provenanceClass: { $in: ['AUTHORITY_VERIFIED_LIMIT', 'FIELD_VERIFIED_LIMIT'] }
    })
      .sort({ updatedAt: -1 })
      .lean()
      .catch(() => null),
    TrafficSignObservation.findOne({
      segmentCode: segment.segmentCode,
      signType: 'SPEED_LIMIT',
      verificationStatus: 'SIGN_VERIFIED',
      isSampleDemo: false
    })
      .sort({ observedAt: -1 })
      .lean()
      .catch(() => null)
  ]);

  const verifiedLimitVal =
    verifiedOverride?.maxspeedKmh ?? verifiedSign?.numericSpeedLimitKmh ?? null;
  const verifiedLimitSource = verifiedOverride
    ? `${verifiedOverride.provenanceClass} (${verifiedOverride.sourceTag})`
    : verifiedSign
      ? `Verified Field Sign Survey (${verifiedSign.signCode})`
      : null;

  const osmMaxspeed = segment.infrastructure?.postedSpeedKmh ?? null;

  // Context-aware benchmark refinement with transparent documented adjustments
  const baseBench = segment.benchmark?.candidateBenchmarkKmh ?? 60;
  let adjustedBench = baseBench;
  const adjustmentReasons = [...(segment.benchmark?.applicableRules || [])];
  const missingEvidence = [...(segment.benchmark?.missingAttributes || [])];

  if (weather?.rainMm > 0.5 || weather?.fogIndicator) {
    adjustedBench = Math.max(25, adjustedBench - 10);
    adjustmentReasons.push(
      weather.fogIndicator
        ? 'Fog / low meteorological visibility advisory adjustment (-10 km/h wet/fog stopping margin)'
        : `Active rainfall (${weather.rainMm} mm) wet-pavement friction adjustment (-10 km/h)`
    );
  }

  if (
    (daylightCondition === 'NIGHTTIME' || daylightCondition === 'TWILIGHT') &&
    nightAssessment &&
    nightAssessment.nightAttentionScore >= 55
  ) {
    adjustedBench = Math.max(25, adjustedBench - 10);
    adjustmentReasons.push(
      `${daylightCondition} unconfirmed-lighting + curve/settlement conflict advisory (-10 km/h headlight SSD margin)`
    );
  }

  if (historicalCrashCount > 0) {
    adjustmentReasons.push(
      `${historicalCrashCount} verified historical crash/blackspot record(s) linked to segment — engineering speed review prioritised`
    );
  }

  // Round to practical 5 km/h advisory increments
  adjustedBench = Math.round(adjustedBench / 5) * 5;

  const opEst = segment.speedEstimate || {};
  const providerFlowAvailable = Boolean(liveTraffic?.available && liveTraffic?.currentSpeedKmh != null);

  return {
    categories: {
      // 1. Verified legal posted speed limit
      verifiedLegalPostedSpeedLimit: {
        valueKmh: verifiedLimitVal,
        status: verifiedLimitVal != null ? 'VERIFIED_APPLICABLE_LIMIT' : 'UNVERIFIED_OR_UNKNOWN',
        source: verifiedLimitSource || 'No authority gazette or human-verified speed-limit sign on record'
      },
      // 2. Map-recorded speed limit
      mapRecordedSpeedLimit: {
        valueKmh: osmMaxspeed,
        status: osmMaxspeed != null ? 'OSM_RECORDED_UNVERIFIED' : 'MISSING_IN_OSM',
        source: osmMaxspeed != null ? 'OpenStreetMap maxspeed tag (unverified for legal enforcement)' : 'OSM maxspeed tag absent'
      },
      // 3. Current smartphone GPS speed
      currentSmartphoneGpsSpeed: {
        valueKmh: currentGpsSpeedKmh,
        status: currentGpsSpeedKmh != null ? gpsSpeedSource : 'UNAVAILABLE',
        source: 'Browser Geolocation API (live vehicle device only)'
      },
      // 4. Provider-reported traffic speed
      providerReportedTrafficSpeed: {
        valueKmh: providerFlowAvailable ? liveTraffic.currentSpeedKmh : null,
        freeFlowSpeedKmh: providerFlowAvailable ? liveTraffic.freeFlowSpeedKmh : null,
        confidence: providerFlowAvailable ? liveTraffic.confidence : null,
        lastUpdated: providerFlowAvailable ? liveTraffic.lastUpdated : null,
        status: providerFlowAvailable ? 'PROVIDER_REPORTED' : 'LIVE_TRAFFIC_UNAVAILABLE',
        source: providerFlowAvailable
          ? `${liveTraffic.provider} (instantaneous probe flow, NOT 85th-percentile operating distribution)`
          : 'LIVE_TRAFFIC_UNAVAILABLE (rural road lacks real-time probe coverage)'
      },
      // 5. Estimated operating-speed distribution
      estimatedOperatingSpeedDistribution: {
        centralKmh: opEst.centralEstimateKmh ?? null,
        meanKmh: opEst.meanSpeedKmh ?? null,
        medianKmh: opEst.medianSpeedKmh ?? null,
        v85Kmh: opEst.v85SpeedKmh ?? null,
        stdKmh: opEst.stdSpeedKmh ?? null,
        uncertaintyIntervalKmh: opEst.uncertaintyIntervalKmh || [],
        sampleSize: opEst.sampleSize || 0,
        provenanceStatus: opEst.provenanceStatus || 'MISSING',
        mode: opEst.mode || 'UNKNOWN'
      },
      // 6. Candidate safety benchmark
      candidateSafetyBenchmark: {
        valueKmh: adjustedBench,
        baseStaticBenchmarkKmh: baseBench,
        rangeKmh: [Math.max(20, adjustedBench - 5), adjustedBench + 5],
        status: 'CANDIDATE_ADVISORY_BENCHMARK_NOT_LEGAL_LIMIT',
        supportingReasons: adjustmentReasons,
        missingEvidence,
        dataConfidence: roundTo(clamp(segment.quickSummary?.confidenceScore ?? 0.45, 0.1, 0.98), 2)
      }
    }
  };
}

/**
 * 6.4 Continuous Speed Zone Generation
 * Smooths 100m segment classifications into driver-credible continuous zones (>=200-300m)
 * avoiding erratic speed-limit oscillation every 100 metres.
 */
export function generateContinuousSpeedZones(segments = []) {
  if (!segments.length) return [];
  const ordered = [...segments].sort((a, b) => a.sequenceIndex - b.sequenceIndex);

  const rawClasses = ordered.map((s) => classifyContinuousZoneCategory(s));
  // Smooth isolated 1-segment islands unless it's a critical school/village/curve hazard
  const smoothed = [...rawClasses];
  for (let i = 1; i < smoothed.length - 1; i++) {
    const cur = smoothed[i];
    if (
      cur.zoneCategory === 'OPEN_HIGHWAY_ZONE' &&
      smoothed[i - 1].zoneCategory === smoothed[i + 1].zoneCategory &&
      smoothed[i - 1].zoneCategory !== 'OPEN_HIGHWAY_ZONE'
    ) {
      smoothed[i] = { ...smoothed[i - 1] };
    }
  }

  const zones = [];
  let group = [ordered[0]];
  let currentCat = smoothed[0];

  const flush = () => {
    if (!group.length) return;
    const first = group[0];
    const last = group[group.length - 1];
    const coords = [];
    for (const seg of group) {
      for (const c of seg.geometry?.coordinates || []) {
        const prev = coords[coords.length - 1];
        if (!prev || prev[0] !== c[0] || prev[1] !== c[1]) coords.push(c);
      }
    }
    const minBench = Math.min(...group.map((s) => s.benchmark?.candidateBenchmarkKmh || 60));
    const totalLenM = roundTo(group.reduce((a, s) => a + (s.lengthMetres || 100), 0), 1);

    zones.push({
      zoneIndex: zones.length + 1,
      zoneCode: `CSZ-${String(zones.length + 1).padStart(2, '0')}`,
      zoneCategory: currentCat.zoneCategory,
      label: currentCat.label,
      chainageStartKm: first.chainageStartKm,
      chainageEndKm: last.chainageEndKm,
      lengthMetres: totalLenM,
      segmentCodes: group.map((s) => s.segmentCode),
      recommendedZoneBenchmarkKmh: minBench,
      directionality: first.infrastructure?.medianAvailable === 'YES' ? 'DUAL_CARRIAGEWAY_DIRECTIONAL' : 'BI_DIRECTIONAL_SINGLE_CARRIAGEWAY',
      geometry: { type: 'LineString', coordinates: coords }
    });
  };

  for (let i = 1; i < ordered.length; i++) {
    if (smoothed[i].zoneCategory === currentCat.zoneCategory) {
      group.push(ordered[i]);
    } else {
      flush();
      group = [ordered[i]];
      currentCat = smoothed[i];
    }
  }
  flush();
  return zones;
}

function classifyContinuousZoneCategory(seg) {
  const ctx = seg.contexts || [];
  if (ctx.includes('school_zone') || ctx.includes('hospital_zone') || ctx.includes('market_zone')) {
    return { zoneCategory: 'PEDESTRIAN_EXPOSURE_ZONE', label: 'High Pedestrian / Institutional Exposure Zone' };
  }
  if (ctx.includes('village_core') || seg.contextualFeatures?.settlementTransition === 'CORE') {
    return { zoneCategory: 'VILLAGE_SETTLEMENT_ZONE', label: 'Rural Village Settlement Core Zone' };
  }
  if (ctx.includes('village_entrance') || ['ENTRY', 'EXIT'].includes(seg.contextualFeatures?.settlementTransition)) {
    return { zoneCategory: 'TRANSITION_ZONE', label: 'Highway-to-Settlement Speed Transition Zone' };
  }
  if (ctx.includes('sharp_curve') || (seg.contextualFeatures?.curvatureDegPer100m || 0) >= 18) {
    return { zoneCategory: 'CURVE_HAZARD_ZONE', label: 'Horizontal Curve Speed-Advisory Zone' };
  }
  if (ctx.includes('junction') || (seg.contextualFeatures?.junctionCount75m || 0) >= 2) {
    return { zoneCategory: 'JUNCTION_INFLUENCE_ZONE', label: 'Rural Intersection Conflict Zone' };
  }
  return { zoneCategory: 'OPEN_HIGHWAY_ZONE', label: 'Open Rural Highway Zone' };
}

/**
 * 6.5 Speed Transition Planning
 * Identifies high-speed -> lower-speed benchmark drops (>= 15 km/h) along corridor alignment
 * and persists candidate TransitionZone records for engineering review.
 */
export async function generateAndPersistTransitionZones(corridorId, segments = []) {
  if (!segments.length) return [];
  const ordered = [...segments].sort((a, b) => a.sequenceIndex - b.sequenceIndex);
  const transitions = [];

  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1];
    const curr = ordered[i];
    const prevBench = prev.benchmark?.candidateBenchmarkKmh ?? 70;
    const currBench = curr.benchmark?.candidateBenchmarkKmh ?? 70;
    const drop = prevBench - currBench;

    if (drop >= 15) {
      // Compute advance warning point ~150m upstream along upstream segment geometry
      const prevCoords = prev.geometry?.coordinates || [];
      let advanceCoord = prev.startCoordinate || prevCoords[0];
      if (prevCoords.length >= 2) {
        try {
          const line = turf.lineString(prevCoords);
          const lenKm = turf.length(line, { units: 'kilometers' });
          const pt = turf.along(line, Math.max(0, lenKm - 0.15), { units: 'kilometers' });
          advanceCoord = pt.geometry.coordinates;
        } catch {
          // fallback to startCoordinate
        }
      }

      const mergedCoords = [
        ...(prev.geometry?.coordinates || []),
        ...(curr.geometry?.coordinates || []).slice(1)
      ];

      const settlementLabel =
        curr.contextualFeatures?.nearestSchoolName ||
        (curr.contexts?.includes('village_core') || curr.contexts?.includes('village_entrance')
          ? `${curr.highwayName || 'Rural'} Settlement Gateway (km ${curr.chainageStartKm})`
          : `Hazard Approach Transition (km ${curr.chainageStartKm})`);

      const conflictPoints = [];
      if (curr.contextualFeatures?.nearestSchoolDistM != null && curr.contextualFeatures.nearestSchoolDistM <= 250) {
        conflictPoints.push({
          type: 'SCHOOL_FRONTAGE_ACCESS',
          label: curr.contextualFeatures.nearestSchoolName || 'School Access',
          coordinate: curr.centroid?.coordinates
        });
      }
      if ((curr.contextualFeatures?.buildingCount60m || 0) >= 3) {
        conflictPoints.push({
          type: 'VILLAGE_FRONTAGE_CROSSING',
          label: `${curr.contextualFeatures.buildingCount60m} buildings within 60m`,
          coordinate: curr.centroid?.coordinates
        });
      }
      if ((curr.contextualFeatures?.junctionCount75m || 0) >= 1) {
        conflictPoints.push({
          type: 'AT_GRADE_RURAL_JUNCTION',
          label: `${curr.contextualFeatures.junctionCount75m} intersecting rural access road(s)`,
          coordinate: curr.startCoordinate
        });
      }

      transitions.push({
        transitionCode: `TZ-${String(transitions.length + 1).padStart(2, '0')}-${curr.segmentCode}`,
        corridorId,
        settlementName: settlementLabel,
        transitionDirection: 'HIGH_TO_LOW_SPEED_ENTRY',
        upstreamSegmentCode: prev.segmentCode,
        downstreamSegmentCode: curr.segmentCode,
        segmentCodes: [prev.segmentCode, curr.segmentCode],
        startCoordinate: prev.startCoordinate,
        endCoordinate: curr.endCoordinate,
        advanceWarningCoordinate: advanceCoord,
        geometry: { type: 'LineString', coordinates: mergedCoords },
        upstreamBenchmarkKmh: prevBench,
        downstreamBenchmarkKmh: currBench,
        speedDropKmh: drop,
        pedestrianConflictPoints: conflictPoints,
        candidateGatewayTreatments: [
          'Candidate Village Gateway Optical Transverse Bars (IRC:99-2018 review)',
          'Advance Speed-Transition Warning Sign Assessment (IRC:67-2022)',
          'Approach Sight-Distance & Shoulder Edge-Line Pinch Review'
        ],
        supportingEvidence: [
          `Upstream context: ${prev.primaryContext} (${prevBench} km/h benchmark)`,
          `Downstream context: ${curr.primaryContext} (${currBench} km/h benchmark)`,
          `Frontage buildings (60m): ${curr.contextualFeatures?.buildingCount60m || 0}`
        ],
        verificationRequirements: [
          'Measure actual approach 85th-percentile speed 250m upstream of settlement threshold',
          'Verify unobstructed sight distance to candidate advance warning location',
          'Confirm village habitation boundary & school/bus-stop crossing desire lines'
        ]
      });
    }
  }

  if (corridorId && transitions.length > 0) {
    await TransitionZone.deleteMany({ corridorId }).catch(() => {});
    await TransitionZone.insertMany(transitions).catch(() => {});
  }

  return transitions;
}
