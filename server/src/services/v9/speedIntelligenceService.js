import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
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
 * MODULE 1 — ADVANCED RURAL SPEED INTELLIGENCE (V9 + V10 Phase 1)
 *
 * Implements:
 *  - Configurable, documented contextual speed assessment engine using ONLY evidence-backed attributes
 *  - Strict separation of all 6 speed categories with source, timestamp, freshness, confidence & vehicle applicability
 *  - "Why this recommendation?" explainable speed reasoning
 *  - Enhanced uncertainty engine separating Model Uncertainty vs Evidence Completeness
 *  - Continuous speed zone generation (suppressing 100m oscillation)
 *  - Strengthened highway-to-village & divided-to-undivided transition intelligence with EN/TA driver warnings
 */

export const CONTEXTUAL_SPEED_CONFIG = {
  configVersion: 'speedtwin-contextual-v10.1.0',
  qualificationNotice:
    'Configurable Safe System screening parameters based on IRC:73, IRC:67, IRC:99, and WHO/iRAP rural speed principles. Outputs are preliminary engineering advisories — NOT legally enforceable speed limits.',
  adjustmentsKmh: {
    activeRainfallOver05Mm: -10,
    fogOrLowVisibilityUnder500m: -10,
    nightUnconfirmedLightingConflict: -10,
    unpavedOrDistressedSurface: -10,
    narrowRoadWidthUnder55m: -5,
    uncontrolledBusStopOrCrossing: -5,
    confirmedNoShoulderOnPrimary: -5,
    serviceRoadMergeConflict: -5
  },
  thresholds: {
    minAdvisoryBenchmarkKmh: 20,
    maxAdvisoryBenchmarkKmh: 100,
    freshTrafficMinutes: 15,
    recentTrafficMinutes: 60,
    excessiveUncertaintyCompletenessMin: 0.35,
    excessiveUncertaintyConfidenceMin: 0.40
  }
};

function computeFreshness(timestampIso, isStaticMap = false) {
  if (isStaticMap) return 'STATIC_MAP_DATA';
  if (!timestampIso) return 'UNAVAILABLE';
  const ageMin = (Date.now() - new Date(timestampIso).getTime()) / 60000;
  if (!Number.isFinite(ageMin) || ageMin < 0) return 'UNAVAILABLE';
  if (ageMin <= CONTEXTUAL_SPEED_CONFIG.thresholds.freshTrafficMinutes) return 'FRESH';
  if (ageMin <= CONTEXTUAL_SPEED_CONFIG.thresholds.recentTrafficMinutes) return 'RECENT';
  return 'STALE';
}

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
 * V10 Section 9: Enhanced Uncertainty & Confidence Engine
 * Explicitly separates Model Uncertainty from Evidence Completeness.
 */
export function assessEnhancedSpeedUncertainty({
  segment,
  liveTraffic = null,
  gpsAccuracyMetres = null,
  independentSampleCount = 0,
  modelMaeKmh = null
}) {
  const inf = segment.infrastructure || {};
  const cf = segment.contextualFeatures || {};

  // 1. Road attribute completeness (counts only genuinely populated fields; UNKNOWN = missing)
  const attrChecks = [
    { key: 'roadClassification', present: Boolean(segment.roadClassification) },
    { key: 'laneCount', present: inf.laneCount != null },
    { key: 'medianAvailable', present: inf.medianAvailable && inf.medianAvailable !== 'UNKNOWN' },
    { key: 'pavedShoulder', present: inf.pavedShoulder && inf.pavedShoulder !== 'UNKNOWN' },
    { key: 'surfaceType', present: inf.surfaceType && inf.surfaceType !== 'UNKNOWN' },
    { key: 'pedestrianSeparation', present: inf.pedestrianSeparation && inf.pedestrianSeparation !== 'UNKNOWN' },
    { key: 'postedSpeedKmh', present: inf.postedSpeedKmh != null },
    { key: 'curvatureGeometry', present: cf.curvatureDegPer100m != null }
  ];
  const presentAttrs = attrChecks.filter((a) => a.present).length;
  const roadAttributeCompleteness = roundTo(presentAttrs / attrChecks.length, 2);
  const missingRoadAttributes = attrChecks.filter((a) => !a.present).map((a) => a.key);

  // 2. Evidence completeness (combines road attributes + segment ledger completeness)
  const ledgerCompleteness = segment.quickSummary?.evidenceCompleteness ?? roadAttributeCompleteness;
  const evidenceCompleteness = roundTo(clamp(0.55 * ledgerCompleteness + 0.45 * roadAttributeCompleteness, 0, 1), 2);

  // 3. Source reliability & traffic freshness
  const trafficFreshness = computeFreshness(liveTraffic?.lastUpdated, false);
  const trafficReliability = liveTraffic?.available
    ? trafficFreshness === 'FRESH'
      ? Number(liveTraffic.confidence ?? 0.78)
      : trafficFreshness === 'RECENT'
        ? 0.55
        : 0.3
    : 0;

  // 4. GPS accuracy contribution (if live GPS active)
  const gpsQuality =
    gpsAccuracyMetres == null
      ? null
      : gpsAccuracyMetres <= 15
        ? 'HIGH_ACCURACY'
        : gpsAccuracyMetres <= 40
          ? 'MODERATE_ACCURACY'
          : 'POOR_GPS_ACCURACY';

  // 5. Model Uncertainty (distinct from Evidence Completeness!)
  const opEst = segment.speedEstimate || {};
  const effectiveSamples = Math.max(independentSampleCount || 0, opEst.sampleSize || 0);
  let modelUncertaintyLevel = 'HIGH_UNOBSERVED_PRIOR';
  let modelUncertaintyNotes = [];

  if (modelMaeKmh != null && effectiveSamples >= 15) {
    modelUncertaintyLevel = modelMaeKmh <= 6 ? 'LOW_EMPIRICALLY_CALIBRATED' : 'MODERATE_EMPIRICALLY_CALIBRATED';
    modelUncertaintyNotes.push(`Held-out model MAE = ${modelMaeKmh} km/h across independent observations.`);
  } else if (effectiveSamples >= 5 && opEst.provenanceStatus === 'OBSERVED') {
    modelUncertaintyLevel = 'MODERATE_SMALL_SAMPLE';
    modelUncertaintyNotes.push(`Operating speed based on ${effectiveSamples} observed samples; interval widens with small n.`);
  } else {
    modelUncertaintyLevel = 'HIGH_UNOBSERVED_PRIOR';
    modelUncertaintyNotes.push(
      'No calibrated real-world operating-speed training set on this segment; operating speed relies on transparent rule/prior screening.'
    );
  }

  // 6. Overall Confidence Classification (never an invented arbitrary percentage!)
  let confidenceClass = 'MODERATE';
  let assessmentStatus = 'SCREENING_AVAILABLE';

  const excessiveUncertainty =
    evidenceCompleteness < CONTEXTUAL_SPEED_CONFIG.thresholds.excessiveUncertaintyCompletenessMin ||
    (gpsAccuracyMetres != null && gpsAccuracyMetres > 55) ||
    (missingRoadAttributes.length >= 6 && effectiveSamples === 0);

  if (excessiveUncertainty) {
    confidenceClass = 'INSUFFICIENT_EVIDENCE';
    assessmentStatus = 'INSUFFICIENT EVIDENCE — FIELD VERIFICATION REQUIRED';
  } else if (evidenceCompleteness >= 0.72 && (effectiveSamples >= 10 || trafficReliability >= 0.7)) {
    confidenceClass = 'HIGH';
  } else if (evidenceCompleteness < 0.52) {
    confidenceClass = 'LOW';
  }

  return {
    assessmentStatus,
    confidenceClass,
    evidenceCompleteness,
    roadAttributeCompleteness,
    missingRoadAttributes,
    modelUncertainty: {
      level: modelUncertaintyLevel,
      independentSampleCount: effectiveSamples,
      heldOutModelMaeKmh: modelMaeKmh,
      notes: modelUncertaintyNotes
    },
    telemetryQuality: {
      gpsAccuracyMetres: gpsAccuracyMetres ?? null,
      gpsQuality: gpsQuality || 'NOT_IN_LIVE_GPS_MODE',
      trafficDataFreshness: trafficFreshness,
      trafficSourceReliability: trafficReliability || null
    },
    methodologyNote:
      'Evidence Completeness measures how many physical road attributes are actually mapped/verified. Model Uncertainty measures statistical error in speed estimation. They are tracked independently.'
  };
}

/**
 * V10 Sections 3, 4 & 8: Builds all 6 strictly separated speed categories, configurable contextual
 * advisory benchmark, "Why this recommendation?" explanation, and enhanced uncertainty.
 */
export async function buildSegmentSpeedIntelligence({
  segment,
  liveTraffic = null,
  currentGpsSpeedKmh = null,
  gpsSpeedSource = 'UNAVAILABLE',
  gpsAccuracyMetres = null,
  gpsTimestamp = null,
  vehicleCategory = 'ALL_GENERAL_VEHICLES',
  daylightCondition = 'DAYTIME',
  weather = null,
  nightAssessment = null,
  historicalCrashCount = 0,
  independentSampleCount = 0,
  modelMaeKmh = null,
  customConfig = null,
  verifiedOverrideInput = null,
  skipDbLookup = false
}) {
  const cfg = customConfig || CONTEXTUAL_SPEED_CONFIG;
  const roadKey = segment.osmWayIds?.[0] || segment.segmentCode;
  const inf = segment.infrastructure || {};
  const cf = segment.contextualFeatures || {};
  const ctxs = segment.contexts || [];

  const canQueryDb = !skipDbLookup && mongoose.connection.readyState === 1;
  const [verifiedOverride, verifiedSign] = verifiedOverrideInput
    ? [verifiedOverrideInput, null]
    : !canQueryDb
      ? [null, null]
      : await Promise.all([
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
  const verifiedLimitTimestamp = verifiedOverride?.verifiedAt || verifiedOverride?.updatedAt || verifiedSign?.observedAt || null;

  const osmMaxspeed = inf.postedSpeedKmh ?? null;

  // Configurable contextual benchmark refinement — uses ONLY genuinely observed/mapped attributes
  const baseBench = segment.benchmark?.candidateBenchmarkKmh ?? 60;
  let adjustedBench = baseBench;
  const contributingFactors = [];
  const evidenceSources = ['OpenStreetMap Road Geometry & Context (ODbL 1.0)'];
  const missingInformation = new Set(segment.benchmark?.missingAttributes || []);
  const recommendedVerifications = [];

  for (const ruleText of segment.benchmark?.applicableRules || []) {
    contributingFactors.push({
      factor: ruleText,
      category: 'BASE_SAFE_SYSTEM_CONTEXT',
      evidenceBasis: `Primary context: ${segment.primaryContext || 'general_highway'}`
    });
  }

  // Geometry: curvature
  if (cf.curvatureDegPer100m != null && cf.curvatureDegPer100m >= 18) {
    contributingFactors.push({
      factor: `Sharp horizontal curvature (${cf.curvatureDegPer100m}°/100m${cf.estimatedCurveRadiusM ? `, est. R≈${Math.round(cf.estimatedCurveRadiusM)}m` : ''})`,
      category: 'ROAD_GEOMETRY',
      evidenceBasis: 'OSM road polyline vertex deflection'
    });
    recommendedVerifications.push('Confirm field curve radius, superelevation & chevron signage');
  }

  // Junction density
  if ((cf.junctionCount75m || 0) >= 1) {
    contributingFactors.push({
      factor: `At-grade junction activity (${cf.junctionCount75m} intersecting leg(s) within 75m)`,
      category: 'JUNCTION_EXPOSURE',
      evidenceBasis: 'OSM road network topology'
    });
  }

  // Settlement / village / school / hospital / bus stop / crossing / service road evidence
  if (ctxs.includes('school_zone') || (cf.nearestSchoolDistM != null && cf.nearestSchoolDistM <= 250)) {
    contributingFactors.push({
      factor: `School proximity (${cf.nearestSchoolName || 'Mapped school'} within ${Math.round(cf.nearestSchoolDistM || 150)}m)`,
      category: 'VULNERABLE_ROAD_USERS',
      evidenceBasis: 'OSM amenity=school node'
    });
  }
  if (ctxs.includes('hospital_zone') || (cf.nearestHospitalDistM != null && cf.nearestHospitalDistM <= 250)) {
    contributingFactors.push({
      factor: `Hospital proximity (${cf.nearestHospitalName || 'Mapped hospital'} within ${Math.round(cf.nearestHospitalDistM || 180)}m)`,
      category: 'VULNERABLE_ROAD_USERS',
      evidenceBasis: 'OSM amenity=hospital node'
    });
  }
  if ((cf.busStopCount120m || 0) >= 1 || (cf.crossingCount120m || 0) >= 1) {
    adjustedBench = Math.max(cfg.thresholds.minAdvisoryBenchmarkKmh, adjustedBench + cfg.adjustmentsKmh.uncontrolledBusStopOrCrossing);
    contributingFactors.push({
      factor: `Pedestrian crossing / bus-stop activity (${cf.busStopCount120m || 0} bus stop(s), ${cf.crossingCount120m || 0} crossing(s))`,
      category: 'PEDESTRIAN_ACTIVITY',
      evidenceBasis: 'OSM highway=bus_stop / crossing'
    });
  }
  if (cf.serviceRoadConnection) {
    adjustedBench = Math.max(cfg.thresholds.minAdvisoryBenchmarkKmh, adjustedBench + cfg.adjustmentsKmh.serviceRoadMergeConflict);
    contributingFactors.push({
      factor: 'Service road merge / lateral friction connection',
      category: 'ACCESS_CONTROL',
      evidenceBasis: 'OSM highway=service topology'
    });
  }
  if ((cf.buildingCount60m || 0) >= 3 || ctxs.includes('village_core') || ctxs.includes('village_entrance')) {
    contributingFactors.push({
      factor: `Settlement frontage proximity (${cf.buildingCount60m || 0} mapped buildings within 60m)`,
      category: 'SETTLEMENT_PROXIMITY',
      evidenceBasis: 'OSM building footprint density'
    });
  }

  // Confirmed infrastructure attributes (strictly skipping UNKNOWN — never assuming absent!)
  if (inf.pavedShoulder === 'NO' && ['trunk', 'primary', 'secondary'].includes(segment.roadClassification)) {
    adjustedBench = Math.max(cfg.thresholds.minAdvisoryBenchmarkKmh, adjustedBench + cfg.adjustmentsKmh.confirmedNoShoulderOnPrimary);
    contributingFactors.push({
      factor: 'Confirmed absence of paved shoulder on rural highway',
      category: 'CROSS_SECTION',
      evidenceBasis: 'Confirmed road attribute (pavedShoulder=NO)'
    });
  } else if (!inf.pavedShoulder || inf.pavedShoulder === 'UNKNOWN') {
    missingInformation.add('pavedShoulder (UNKNOWN — not assumed absent)');
    recommendedVerifications.push('Verify paved/earthen shoulder width on site');
  }

  if (inf.widthMetres != null && Number(inf.widthMetres) < 5.5) {
    adjustedBench = Math.max(cfg.thresholds.minAdvisoryBenchmarkKmh, adjustedBench + cfg.adjustmentsKmh.narrowRoadWidthUnder55m);
    contributingFactors.push({
      factor: `Narrow confirmed carriageway width (${inf.widthMetres}m)`,
      category: 'CROSS_SECTION',
      evidenceBasis: 'Mapped/surveyed road width'
    });
  } else if (inf.widthMetres == null) {
    missingInformation.add('carriagewayWidthMetres (UNKNOWN)');
  }

  if (inf.surfaceType && ['unpaved', 'gravel', 'dirt', 'ground', 'compacted'].includes(String(inf.surfaceType).toLowerCase())) {
    adjustedBench = Math.max(cfg.thresholds.minAdvisoryBenchmarkKmh, adjustedBench + cfg.adjustmentsKmh.unpavedOrDistressedSurface);
    contributingFactors.push({
      factor: `Unpaved / lower-friction road surface (${inf.surfaceType})`,
      category: 'ROAD_SURFACE',
      evidenceBasis: `OSM/survey surface=${inf.surfaceType}`
    });
  } else if (!inf.surfaceType || inf.surfaceType === 'UNKNOWN') {
    missingInformation.add('surfaceType (UNKNOWN)');
  }

  if (!inf.medianAvailable || inf.medianAvailable === 'UNKNOWN') {
    missingInformation.add('medianAvailable (UNKNOWN — not assumed undivided)');
    recommendedVerifications.push('Verify median separation or physical divider');
  }

  // Weather & visibility conditions (Open-Meteo real feed)
  if (weather?.available) {
    evidenceSources.push(`${weather.provider || 'Open-Meteo v1'} (${weather.conditionLabel})`);
    if (weather.rainMm > 0.5) {
      adjustedBench = Math.max(cfg.thresholds.minAdvisoryBenchmarkKmh, adjustedBench + cfg.adjustmentsKmh.activeRainfallOver05Mm);
      contributingFactors.push({
        factor: `Active rainfall (${weather.rainMm} mm) reduces wet-pavement braking friction`,
        category: 'WEATHER_CONDITION',
        evidenceBasis: `${weather.provider} live observation`
      });
    }
    if (weather.fogIndicator || (weather.atmosphericVisibilityMetres != null && weather.atmosphericVisibilityMetres < 500)) {
      adjustedBench = Math.max(cfg.thresholds.minAdvisoryBenchmarkKmh, adjustedBench + cfg.adjustmentsKmh.fogOrLowVisibilityUnder500m);
      contributingFactors.push({
        factor: `Reduced atmospheric visibility (${weather.atmosphericVisibilityMetres ?? 'fog'}m)`,
        category: 'WEATHER_VISIBILITY',
        evidenceBasis: `${weather.provider} visibility / WMO code`
      });
    }
  } else {
    missingInformation.add('liveWeatherFeed (UNAVAILABLE)');
  }

  // Daylight & Road Lighting
  if (nightAssessment) {
    evidenceSources.push(`NightSight (${nightAssessment.lightingStatus})`);
    if (nightAssessment.lightingStatus === 'LIGHTING_UNKNOWN' || nightAssessment.lightingStatus === 'LIGHTING_REQUIRES_INSPECTION') {
      missingInformation.add(`roadLighting (${nightAssessment.lightingStatus} — not assumed unlit)`);
      recommendedVerifications.push('Inspect nighttime illumination & retroreflective delineation');
    }
    if ((daylightCondition === 'NIGHTTIME' || daylightCondition === 'TWILIGHT') && nightAssessment.nightAttentionScore >= 55) {
      adjustedBench = Math.max(cfg.thresholds.minAdvisoryBenchmarkKmh, adjustedBench + cfg.adjustmentsKmh.nightUnconfirmedLightingConflict);
      contributingFactors.push({
        factor: `${daylightCondition} conflict zone with ${nightAssessment.lightingStatus} (headlight SSD margin)`,
        category: 'NIGHT_VISIBILITY',
        evidenceBasis: `NOAA solar phase (${daylightCondition}) + NightSight screening`
      });
    }
  }

  // Signage & Historical Crash Evidence
  if (verifiedSign) {
    evidenceSources.push(`SignAudit Verified Sign (${verifiedSign.signCode})`);
  } else if (osmMaxspeed == null) {
    missingInformation.add('postedSpeedLimitSign (UNKNOWN_LIMIT)');
    recommendedVerifications.push('Survey roadside speed-limit signage and verify with authority records');
  }

  if (historicalCrashCount > 0) {
    evidenceSources.push(`Authorised Historical Crash Records (${historicalCrashCount})`);
    contributingFactors.push({
      factor: `${historicalCrashCount} authorised historical crash/blackspot record(s) near segment`,
      category: 'HISTORICAL_CRASH_CORROBORATION',
      evidenceBasis: 'Authorised crash register import (retrospective corroboration)'
    });
  }

  // Round to practical 5 km/h advisory increments
  adjustedBench = clamp(
    Math.round(adjustedBench / 5) * 5,
    cfg.thresholds.minAdvisoryBenchmarkKmh,
    cfg.thresholds.maxAdvisoryBenchmarkKmh
  );

  // Flag conflict if contextual Safe System benchmark exceeds recorded/verified posted limit (BUG-04 fix)
  const effectiveRecordedLim = verifiedLimitVal ?? osmMaxspeed;
  if (effectiveRecordedLim != null && adjustedBench > effectiveRecordedLim) {
    contributingFactors.push({
      factor: `Posted/OSM recorded limit (${effectiveRecordedLim} km/h) is lower than open-road Safe System benchmark (${adjustedBench} km/h) — lower legal sign always governs`,
      category: 'LIMIT_BENCHMARK_CONFLICT',
      evidenceBasis: verifiedLimitVal != null ? 'Verified Posted Speed Limit' : 'OpenStreetMap maxspeed tag'
    });
    recommendedVerifications.push(
      `Verify whether roadside ${effectiveRecordedLim} km/h sign reflects local hazard not mapped in OSM`
    );
  }

  const opEst = segment.speedEstimate || {};
  const providerFlowAvailable = Boolean(liveTraffic?.available && liveTraffic?.currentSpeedKmh != null);
  const uncertaintyAssessment = assessEnhancedSpeedUncertainty({
    segment,
    liveTraffic,
    gpsAccuracyMetres,
    independentSampleCount,
    modelMaeKmh
  });

  const nowIso = new Date().toISOString();

  // Strictly separated 6 speed categories with complete provenance metadata (Section 4)
  const categories = {
    // 1. Authority-verified / field-verified posted speed limit
    verifiedLegalPostedSpeedLimit: {
      valueKmh: verifiedLimitVal,
      status: verifiedLimitVal != null ? 'VERIFIED_APPLICABLE_LIMIT' : 'UNVERIFIED_OR_UNKNOWN',
      classification: verifiedLimitVal != null ? 'AUTHORITATIVE' : 'UNAVAILABLE',
      source: verifiedLimitSource || 'No authority gazette or human-verified speed-limit sign on record',
      observationTimestamp: verifiedLimitTimestamp,
      confidenceOrEvidenceQuality: verifiedLimitVal != null ? 'HIGH_VERIFIED' : 'MISSING',
      applicableVehicleCategory: verifiedOverride?.vehicleApplicability || vehicleCategory,
      dataFreshness: verifiedLimitTimestamp ? 'FIELD_OR_AUTHORITY_RECORD' : 'UNAVAILABLE'
    },
    // 2. OpenStreetMap-reported speed limit
    mapRecordedSpeedLimit: {
      valueKmh: osmMaxspeed,
      status: osmMaxspeed != null ? 'OSM_RECORDED_UNVERIFIED' : 'MISSING_IN_OSM',
      classification: osmMaxspeed != null ? 'OBSERVED_MAP_TAG_UNVERIFIED' : 'UNAVAILABLE',
      source: osmMaxspeed != null ? 'OpenStreetMap maxspeed tag (unverified for legal enforcement)' : 'OSM maxspeed tag absent',
      observationTimestamp: segment.updatedAt || null,
      confidenceOrEvidenceQuality: osmMaxspeed != null ? 'MODERATE_UNVERIFIED_OSM' : 'MISSING',
      applicableVehicleCategory: 'GENERAL_OSM_TAG',
      dataFreshness: osmMaxspeed != null ? 'STATIC_MAP_DATA' : 'UNAVAILABLE'
    },
    // 3. Current smartphone GPS vehicle speed
    currentSmartphoneGpsSpeed: {
      valueKmh: currentGpsSpeedKmh,
      status: currentGpsSpeedKmh != null ? gpsSpeedSource : 'UNAVAILABLE',
      classification: currentGpsSpeedKmh != null ? 'OBSERVED' : 'UNAVAILABLE',
      source: 'Browser Geolocation API (live vehicle device only)',
      observationTimestamp: gpsTimestamp || (currentGpsSpeedKmh != null ? nowIso : null),
      confidenceOrEvidenceQuality:
        currentGpsSpeedKmh == null
          ? 'UNAVAILABLE'
          : gpsAccuracyMetres != null && gpsAccuracyMetres > 40
            ? 'LOW_GPS_ACCURACY'
            : 'DEVICE_GPS_VALID',
      applicableVehicleCategory: vehicleCategory,
      dataFreshness: currentGpsSpeedKmh != null ? 'LIVE_DEVICE_STREAM' : 'UNAVAILABLE'
    },
    // 4. Observed live traffic speed (TomTom provider)
    providerReportedTrafficSpeed: {
      valueKmh: providerFlowAvailable ? liveTraffic.currentSpeedKmh : null,
      freeFlowSpeedKmh: providerFlowAvailable ? liveTraffic.freeFlowSpeedKmh : null,
      confidence: providerFlowAvailable ? liveTraffic.confidence : null,
      lastUpdated: providerFlowAvailable ? liveTraffic.lastUpdated : null,
      observationTimestamp: providerFlowAvailable ? liveTraffic.lastUpdated : null,
      status: providerFlowAvailable ? 'PROVIDER_REPORTED' : 'LIVE_TRAFFIC_UNAVAILABLE',
      classification: providerFlowAvailable ? 'OBSERVED' : 'UNAVAILABLE',
      source: providerFlowAvailable
        ? `${liveTraffic.provider} (prevailing traffic flow — NOT proof of a safe speed)`
        : 'LIVE_TRAFFIC_UNAVAILABLE (rural road lacks real-time probe coverage)',
      confidenceOrEvidenceQuality: providerFlowAvailable
        ? `Provider confidence ${liveTraffic.confidence ?? 'N/A'}`
        : 'UNAVAILABLE',
      applicableVehicleCategory: 'AGGREGATE_MIXED_TRAFFIC',
      dataFreshness: providerFlowAvailable ? computeFreshness(liveTraffic.lastUpdated, false) : 'UNAVAILABLE'
    },
    // 5. Predicted / estimated operating-speed distribution
    estimatedOperatingSpeedDistribution: {
      valueKmh: opEst.centralEstimateKmh ?? null,
      centralKmh: opEst.centralEstimateKmh ?? null,
      meanKmh: opEst.meanSpeedKmh ?? null,
      medianKmh: opEst.medianSpeedKmh ?? null,
      v85Kmh: opEst.v85SpeedKmh ?? null,
      stdKmh: opEst.stdSpeedKmh ?? null,
      uncertaintyIntervalKmh: opEst.uncertaintyIntervalKmh || [],
      sampleSize: opEst.sampleSize || 0,
      provenanceStatus: opEst.provenanceStatus || 'MISSING',
      classification: opEst.centralEstimateKmh != null ? 'PREDICTED' : 'UNAVAILABLE',
      mode: opEst.mode || 'UNKNOWN',
      source: opEst.calibrationStatus || 'SpeedTwin Bayesian / Rule Operating-Speed Engine',
      observationTimestamp: segment.updatedAt || nowIso,
      confidenceOrEvidenceQuality: uncertaintyAssessment.modelUncertainty.level,
      applicableVehicleCategory: 'FREE_FLOW_MIXED_TRAFFIC',
      dataFreshness: opEst.sampleSize > 0 ? 'CALIBRATED_BATCH' : 'UNAVAILABLE'
    },
    // 6. Contextual advisory speed benchmark
    candidateSafetyBenchmark: {
      valueKmh: adjustedBench,
      baseStaticBenchmarkKmh: baseBench,
      rangeKmh: [Math.max(20, adjustedBench - 5), adjustedBench + 5],
      status: 'CANDIDATE_ADVISORY_BENCHMARK_NOT_LEGAL_LIMIT',
      classification: 'ADVISORY',
      source: `SpeedTwin Contextual Safe System Engine (${cfg.configVersion})`,
      observationTimestamp: nowIso,
      confidenceOrEvidenceQuality: uncertaintyAssessment.confidenceClass,
      applicableVehicleCategory: vehicleCategory,
      dataFreshness: 'COMPUTED_ON_DEMAND',
      supportingReasons: contributingFactors.map((f) => f.factor),
      missingEvidence: Array.from(missingInformation),
      dataConfidence: roundTo(clamp(segment.quickSummary?.confidenceScore ?? uncertaintyAssessment.evidenceCompleteness, 0.1, 0.98), 2)
    }
  };

  // Section 8: "Why this recommendation?" Structured Explainability
  const explainability = {
    headline: `Contextual advisory benchmark ${adjustedBench} km/h (${uncertaintyAssessment.assessmentStatus})`,
    contributingRiskFactors: contributingFactors,
    evidenceSources: Array.from(new Set(evidenceSources)),
    missingInformation: Array.from(missingInformation),
    modelAssumptions: [
      cfg.qualificationNotice,
      'Prevailing traffic flow speed is never treated as proof of a safe driving speed.',
      'Missing OSM infrastructure attributes remain UNKNOWN and are not assumed absent unless field-confirmed.'
    ],
    confidenceLevel: uncertaintyAssessment.confidenceClass,
    recommendedVerificationActions: Array.from(new Set(recommendedVerifications)).slice(0, 5),
    configVersion: cfg.configVersion
  };

  // Phase 0 Safety-Critical Driver Guidance Resolution:
  // 1) Never recommend exceeding an applicable verified legal speed limit.
  // 2) Never present OSM maxspeed as verified law; suppress conflicting numeric guidance & instruct driver to obey signs.
  // 3) Suppress unsupported numeric speed guidance when evidence is critically incomplete (INSUFFICIENT_EVIDENCE).
  let driverFacingAdvisoryKmh = adjustedBench;
  let numericGuidanceSuppressed = false;
  let cappedByVerifiedLegalLimit = false;
  let guidanceStatus = 'EXPERIMENTAL_ADVISORY_AVAILABLE';
  let cautionMessage = `Experimental contextual advisory: ${adjustedBench} km/h. Always obey physical roadside signs; unvalidated advisories do not guarantee safe travel.`;
  let cautionMessageTa = `பாதுகாப்பு ஆலோசனை வேகம்: ${adjustedBench} கி.மீ/மணி. சாலையோர வேக பலகைகளைப் பின்பற்றவும்.`;

  if (verifiedLimitVal != null && adjustedBench > verifiedLimitVal) {
    driverFacingAdvisoryKmh = verifiedLimitVal;
    cappedByVerifiedLegalLimit = true;
    guidanceStatus = 'CAPPED_AT_VERIFIED_LEGAL_LIMIT';
    cautionMessage = `Verified posted speed limit (${verifiedLimitVal} km/h) governs over higher open-road model benchmark (${adjustedBench} km/h). Do not exceed ${verifiedLimitVal} km/h.`;
    cautionMessageTa = `அதிகாரப்பூர்வ வேக வரம்பு ${verifiedLimitVal} கி.மீ/மணி. இதற்கு மேல் செல்ல வேண்டாம்.`;
  } else if (verifiedLimitVal == null && osmMaxspeed != null && adjustedBench > osmMaxspeed) {
    driverFacingAdvisoryKmh = null;
    numericGuidanceSuppressed = true;
    guidanceStatus = 'SUPPRESSED_CONFLICT_WITH_OSM_LIMIT';
    cautionMessage = `Numeric advisory suppressed: OSM map records ${osmMaxspeed} km/h (unverified), which is lower than the ${adjustedBench} km/h screening model. Obey physical roadside signs.`;
    cautionMessageTa = `எச்சரிக்கை: வரைபட வேக வரம்பு (${osmMaxspeed} கி.மீ/மணி) மாறுபடுகிறது. சாலையோர பலகையைப் பின்பற்றவும்.`;
  } else if (uncertaintyAssessment.confidenceClass === 'INSUFFICIENT_EVIDENCE') {
    driverFacingAdvisoryKmh = null;
    numericGuidanceSuppressed = true;
    guidanceStatus = 'SUPPRESSED_INSUFFICIENT_EVIDENCE';
    cautionMessage = 'Insufficient road evidence for numeric speed guidance — drive with caution and confirm applicable posted speed restrictions.';
    cautionMessageTa = 'சாலைத் தகவல் குறைவாக உள்ளது — எச்சரிக்கையுடன் மெதுவாகச் செல்லவும்.';
  }

  const driverGuidance = {
    driverFacingAdvisoryKmh,
    numericGuidanceSuppressed,
    cappedByVerifiedLegalLimit,
    guidanceStatus,
    cautionMessage,
    cautionMessageTa,
    doesNotGuaranteeSafeDriving: true
  };

  return {
    categories,
    driverGuidance,
    explainability,
    uncertaintyAssessment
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
  // Smooth isolated 1-segment islands to prevent erratic oscillation
  const smoothed = [...rawClasses];
  for (let i = 1; i < smoothed.length - 1; i++) {
    const cur = smoothed[i];
    if (
      cur.zoneCategory === 'OPEN_HIGHWAY_ZONE' &&
      smoothed[i - 1].zoneCategory === smoothed[i + 1].zoneCategory &&
      smoothed[i - 1].zoneCategory !== 'OPEN_HIGHWAY_ZONE'
    ) {
      smoothed[i] = { ...smoothed[i - 1] };
    } else if (
      smoothed[i - 1].zoneCategory === 'OPEN_HIGHWAY_ZONE' &&
      smoothed[i + 1].zoneCategory === 'OPEN_HIGHWAY_ZONE' &&
      cur.zoneCategory === 'JUNCTION_INFLUENCE_ZONE' &&
      (ordered[i].contextualFeatures?.junctionCount75m || 0) < 2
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
      directionality:
        first.infrastructure?.medianAvailable === 'YES'
          ? 'DUAL_CARRIAGEWAY_DIRECTIONAL'
          : 'BI_DIRECTIONAL_SINGLE_CARRIAGEWAY',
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
 * V10 Section 6: Strengthened Highway-to-Village & Road Characteristic Transition Intelligence
 * Detects settlement entries, sharp curves, schools, uncontrolled junctions, pedestrian activity zones,
 * and divided-to-undivided transitions with EN/TA driver warnings and authority interventions.
 */
export function detectCorridorTransitions(corridorId, segments = []) {
  if (!segments.length) return [];
  const ordered = [...segments].sort((a, b) => a.sequenceIndex - b.sequenceIndex);
  const transitions = [];

  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1];
    const curr = ordered[i];
    const prevBench = prev.benchmark?.candidateBenchmarkKmh ?? 70;
    const currBench = curr.benchmark?.candidateBenchmarkKmh ?? 70;
    const drop = prevBench - currBench;

    const prevDivided = prev.infrastructure?.medianAvailable === 'YES';
    const currUndivided = curr.infrastructure?.medianAvailable === 'NO';
    const dividedToUndivided = prevDivided && currUndivided;

    const prevCtx = prev.contexts || [];
    const currCtx = curr.contexts || [];
    const enteringSchool = !prevCtx.includes('school_zone') && currCtx.includes('school_zone');
    const enteringCurve = !prevCtx.includes('sharp_curve') && currCtx.includes('sharp_curve');
    const enteringSettlement =
      !prevCtx.includes('village_core') &&
      !prevCtx.includes('village_entrance') &&
      (currCtx.includes('village_core') || currCtx.includes('village_entrance'));
    const enteringJunction = !prevCtx.includes('junction') && currCtx.includes('junction') && drop >= 10;

    if (drop < 15 && !dividedToUndivided && !enteringSchool && !enteringCurve) continue;

    let transitionType = 'HIGHWAY_TO_SETTLEMENT';
    let warningEn = `Slow down ahead: approaching lower-speed zone (${currBench} km/h advisory).`;
    let warningTa = `முன்னால் மெதுவாகச் செல்லவும்: குறைந்த வேகப் பகுதி (${currBench} கி.மீ/மணி ஆலோசனை).`;
    let authorityAction = 'Candidate Village Gateway Optical Transverse Bars & Advance Warning Sign Review (IRC:67 / IRC:99)';

    if (dividedToUndivided) {
      transitionType = 'DIVIDED_TO_UNDIVIDED_TRANSITION';
      warningEn = `Caution: divided highway ends ahead — undivided two-way traffic (${currBench} km/h advisory).`;
      warningTa = `கவனம்: பிரிவு நெடுஞ்சாலை முடிகிறது — இருவழிச் சாலை (${currBench} கி.மீ/மணி).`;
      authorityAction = 'Median end-taper delineation, chevron boards & keep-left illuminated bollard assessment';
    } else if (enteringSchool) {
      transitionType = 'APPROACHING_SCHOOL_ZONE';
      warningEn = `School zone ahead (${curr.contextualFeatures?.nearestSchoolName || 'rural school'}): reduce speed toward ${currBench} km/h.`;
      warningTa = `முன்னால் பள்ளி பகுதி: வேகத்தை ${currBench} கி.மீ/மணி ஆகக் குறைக்கவும்.`;
      authorityAction = 'School zone advance warning signs, raised pedestrian table & refuge assessment (IRC:103)';
    } else if (enteringCurve) {
      transitionType = 'APPROACHING_SHARP_CURVE';
      warningEn = `Sharp curve ahead (${curr.contextualFeatures?.curvatureDegPer100m || ''}°/100m): reduce speed toward ${currBench} km/h.`;
      warningTa = `முன்னால் கூர்மையான வளைவு: வேகத்தை ${currBench} கி.மீ/மணி ஆகக் குறைக்கவும்.`;
      authorityAction = 'Curve chevron markers, advisory speed plaque & sight-distance survey (IRC:67)';
    } else if (enteringSettlement) {
      transitionType = 'HIGHWAY_TO_SETTLEMENT';
      warningEn = `Village settlement ahead: transition from ${prevBench} to ${currBench} km/h advisory.`;
      warningTa = `முன்னால் கிராமப் பகுதி: வேகத்தை ${currBench} கி.மீ/மணி ஆகக் குறைக்கவும்.`;
    } else if (enteringJunction) {
      transitionType = 'APPROACHING_UNCONTROLLED_JUNCTION';
      warningEn = `Rural junction ahead: watch for crossing two-wheelers & slow traffic (${currBench} km/h advisory).`;
      warningTa = `முன்னால் சாலை சந்திப்பு: குறுக்கே வரும் வாகனங்களைக் கவனிக்கவும்.`;
      authorityAction = 'Minor-road STOP/Give-Way sign audit, rumble strips & junction sight-triangle clearance';
    }

    // Compute speed-sensitive advance warning point (min 150m upstream, scaled by approach speed)
    const v0 = prevBench / 3.6;
    const vt = currBench / 3.6;
    const decelDistM = Math.max(150, Math.round(v0 * 2.5 + Math.max(0, (v0 * v0 - vt * vt) / (2 * 1.8))));
    const prevCoords = prev.geometry?.coordinates || [];
    let advanceCoord = prev.startCoordinate || prevCoords[0];
    if (prevCoords.length >= 2) {
      try {
        const line = turf.lineString(prevCoords);
        const lenKm = turf.length(line, { units: 'kilometers' });
        const pt = turf.along(line, Math.max(0, lenKm - Math.min(lenKm, decelDistM / 1000)), { units: 'kilometers' });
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
      (dividedToUndivided
        ? `Divided-to-Undivided Transition (km ${curr.chainageStartKm})`
        : curr.contexts?.includes('village_core') || curr.contexts?.includes('village_entrance')
          ? `${curr.highwayName || 'Rural'} Settlement Gateway (km ${curr.chainageStartKm})`
          : `${transitionType.replace(/_/g, ' ')} (km ${curr.chainageStartKm})`);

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

    const comp = curr.quickSummary?.evidenceCompleteness ?? 0.45;
    const evidenceQuality = comp >= 0.7 ? 'HIGH' : comp >= 0.45 ? 'MODERATE' : 'LOW_VERIFY_ON_SITE';

    transitions.push({
      transitionCode: `TZ-${String(transitions.length + 1).padStart(2, '0')}-${curr.segmentCode}`,
      corridorId,
      transitionType,
      settlementName: settlementLabel,
      transitionDirection: 'HIGH_TO_LOW_SPEED_ENTRY',
      upstreamSegmentCode: prev.segmentCode,
      downstreamSegmentCode: curr.segmentCode,
      segmentCodes: [prev.segmentCode, curr.segmentCode],
      startCoordinate: prev.startCoordinate,
      endCoordinate: curr.endCoordinate,
      advanceWarningCoordinate: advanceCoord,
      distanceToHazardMetres: decelDistM,
      geometry: { type: 'LineString', coordinates: mergedCoords },
      upstreamBenchmarkKmh: prevBench,
      downstreamBenchmarkKmh: currBench,
      speedDropKmh: Math.max(0, drop),
      riskExplanation: `${transitionType.replace(/_/g, ' ')}: upstream ${prev.primaryContext} (${prevBench} km/h) transitions to ${curr.primaryContext} (${currBench} km/h) with ${conflictPoints.length} mapped conflict indicator(s).`,
      evidenceQuality,
      driverAdvanceWarning: {
        en: warningEn,
        ta: warningTa,
        leadDistanceMetres: decelDistM,
        assumptionNote: 'Experimental kinematic transition calculation (t_r = 2.5s, comfortable deceleration a = 1.8 m/s²).'
      },
      pedestrianConflictPoints: conflictPoints,
      candidateGatewayTreatments: [
        authorityAction,
        'Advance Speed-Transition Warning Sign Assessment (IRC:67-2022)',
        'Approach Sight-Distance & Shoulder Edge-Line Pinch Review'
      ],
      supportingEvidence: [
        `Upstream context: ${prev.primaryContext} (${prevBench} km/h benchmark)`,
        `Downstream context: ${curr.primaryContext} (${currBench} km/h benchmark)`,
        `Frontage buildings (60m): ${curr.contextualFeatures?.buildingCount60m || 0}`
      ],
      verificationRequirements: [
        'Measure actual approach 85th-percentile speed 250m upstream of threshold',
        'Verify unobstructed sight distance to candidate advance warning location',
        'Confirm physical sign placement and NHAI/PWD approval'
      ]
    });
  }

  return transitions;
}

export async function generateAndPersistTransitionZones(corridorId, segments = []) {
  const transitions = detectCorridorTransitions(corridorId, segments);
  if (corridorId && transitions.length > 0) {
    await TransitionZone.deleteMany({ corridorId }).catch(() => {});
    await TransitionZone.insertMany(transitions).catch(() => {});
  }
  return transitions;
}
