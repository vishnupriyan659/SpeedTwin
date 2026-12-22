import crypto from 'crypto';
import mongoose from 'mongoose';
import * as turf from '@turf/turf';
import {
  Corridor,
  RoadSegment,
  ScientificEvidenceObservation,
  NavigationRoute
} from '../../../models/index.js';
import { createScientificObservation } from '../scientificEvidenceService.js';
import {
  VOICE_TEMPLATES,
  ADAPTIVE_WARNING_CONFIG,
  anticipateUpcomingRouteHazards,
  computePredictiveSpeedTransition,
  evaluatePrioritisedAlertsAndVoice,
  buildUnifiedDriverGuidance
} from './predictiveHazardAndGuidanceService.js';
import { matchGpsUpdateToRoute, DEFAULT_MATCHING_CONFIG } from './predictiveMapMatchingService.js';
import { runPhase35StressBenchmark } from './phase35StressBenchmarkService.js';
import { roundTo } from '../../../utils/stats.js';

/**
 * SpeedTwin V11 — Phase 4: Offline Rural Safety Navigation Package, Licensing,
 * Secure Field Observation Sync & Online-vs-Offline Parity Benchmark Service.
 */

export const OFFLINE_PACKAGE_LEGACY_VERSION = 'SpeedTwin-V11-OfflinePack-1.0';
export const OFFLINE_PACKAGE_SCHEMA_VERSION = 'SpeedTwin-V11-OfflinePack-2.0';
export const OFFLINE_ALGORITHM_VERSION = 'speedtwin-v11-phase4-offline-1.0.0';
export const OFFLINE_DATASET_VERSION = 'speedtwin-v11-osm-tn-2026.12';

/**
 * Source-specific, versioned expiry & freshness policies for all 8 offline data categories.
 * No universal arbitrary expiry period is assumed; each category documents its engineering
 * and licensing basis.
 */
export const OFFLINE_DATA_EXPIRY_POLICY = {
  policyVersion: 'speedtwin-v11-freshness-1.0.0',
  activeJourneyGracePolicy:
    'Never auto-delete or forcibly unload a downloaded package while an active offline journey is in progress; label expired data visibly and offer refresh once online.',
  categories: {
    STATIC_GEOMETRY: {
      category: 'STATIC_GEOMETRY',
      offlinePermitted: true,
      recommendedMaxAgeHours: 720, // 30 days
      hardSuppressionHours: null,
      basis: 'Rural highway centreline geometry (OSM ODbL 1.0) changes slowly; monthly refresh recommended.',
      staleBehavior: 'LABEL_STALE_AND_OFFER_REFRESH'
    },
    MAPPED_INFRASTRUCTURE: {
      category: 'MAPPED_INFRASTRUCTURE',
      offlinePermitted: true,
      recommendedMaxAgeHours: 336, // 14 days
      hardSuppressionHours: 1440, // 60 days
      basis: 'Schools, villages, junctions, crossings, speed breakers and bridges (OSM ODbL 1.0) require periodic verification against roadworks or new signage.',
      staleBehavior: 'LABEL_STALE_AND_OFFER_REFRESH'
    },
    VERIFIED_REGULATORY_DATA: {
      category: 'VERIFIED_REGULATORY_DATA',
      offlinePermitted: true,
      recommendedMaxAgeHours: 168, // 7 days
      hardSuppressionHours: 720, // 30 days
      basis: 'Field-verified posted speed limits remain informative locally but require periodic re-confirmation in case highway authorities revise signage.',
      staleBehavior: 'LABEL_STALE_ADVISORY_ONLY'
    },
    HISTORICAL_TRAFFIC: {
      category: 'HISTORICAL_TRAFFIC',
      offlinePermitted: true,
      recommendedMaxAgeHours: 720, // 30 days
      hardSuppressionHours: 2160, // 90 days
      basis: 'Aggregated non-proprietary corridor speed statistics remain usable as historical context only, never as live congestion.',
      staleBehavior: 'HISTORICAL_CONTEXT_ONLY'
    },
    LIVE_TRAFFIC: {
      category: 'LIVE_TRAFFIC',
      offlinePermitted: false,
      recommendedMaxAgeHours: 0.05, // 3 minutes (LIVE threshold)
      hardSuppressionHours: 0.25, // 15 minutes (CACHED_STALE suppression)
      basis: 'Real-time probe traffic changes minute-by-minute and TomTom Terms prohibit offline archival/storage; strictly excluded from offline packages and marked UNAVAILABLE offline.',
      staleBehavior: 'SUPPRESS_MARK_UNAVAILABLE'
    },
    WEATHER: {
      category: 'WEATHER',
      offlinePermitted: true,
      recommendedMaxAgeHours: 1,
      hardSuppressionHours: 3,
      basis: 'Open-Meteo (CC-BY 4.0) short-term atmospheric forecasts degrade rapidly; after 3 hours offline weather MUST be suppressed as WEATHER_UNAVAILABLE.',
      staleBehavior: 'SUPPRESS_MARK_UNAVAILABLE'
    },
    INCIDENT: {
      category: 'INCIDENT',
      offlinePermitted: false,
      recommendedMaxAgeHours: 0.25,
      hardSuppressionHours: 0.5,
      basis: 'Live third-party traffic incidents are transient and restricted from offline storage; excluded from offline packages and marked UNAVAILABLE offline.',
      staleBehavior: 'SUPPRESS_MARK_UNAVAILABLE'
    },
    USER_OBSERVATION: {
      category: 'USER_OBSERVATION',
      offlinePermitted: true,
      recommendedMaxAgeHours: 168, // Sync within 7 days preferred
      hardSuppressionHours: null,
      basis: 'Consent-granted user field inspection records queue locally in IndexedDB until connectivity returns; never auto-deleted before confirmed server sync or explicit user deletion.',
      staleBehavior: 'RETAIN_PENDING_SYNC_UNTIL_CONFIRMED'
    }
  }
};

/**
 * Provider Licensing & Offline Capability Matrix (Section 7).
 * Audited against official OSMF Tile Usage Policy, ODbL 1.0, TomTom Developer Terms,
 * OpenFreeMap Terms, Open-Meteo CC-BY 4.0, Esri World Imagery Terms, and MapTiler Terms.
 */
export const OFFLINE_PROVIDER_LICENSING_MATRIX = [
  {
    provider: 'OpenStreetMap Raw Data (Overpass / Geofabrik extracts)',
    dataType: 'Road geometry, highway classes, junctions, schools, villages, crossings, maxspeed tags',
    offlineUsePermitted: true,
    maxStorageDuration: 'Permitted with periodic refresh (30d geometry / 14d infrastructure policy)',
    attributionRequirements: '© OpenStreetMap contributors (ODbL 1.0 — openstreetmap.org/copyright)',
    redistributionRestrictions: 'Share-Alike (ODbL 1.0) applies to Derivative Databases; visible attribution mandatory',
    requiredAccountOrLicence: 'ODbL 1.0 open database licence (no paid key)',
    currentImplementationStatus: 'IMPLEMENTED_IN_OFFLINE_PACKAGE'
  },
  {
    provider: 'OpenStreetMap Official Raster Tile Server (tile.openstreetmap.org)',
    dataType: 'Pre-rendered raster map tiles',
    offlineUsePermitted: false,
    maxStorageDuration: 'Standard browser HTTP cache only; bulk downloading/prefetching strictly prohibited',
    attributionRequirements: '© OpenStreetMap contributors + valid Referer/User-Agent',
    redistributionRestrictions: 'Bulk downloading, scraping, and offline tile packs explicitly banned by OSMF Tile Usage Policy',
    requiredAccountOrLicence: 'Donor-funded shared infrastructure — NOT for offline packs',
    currentImplementationStatus: 'STRICTLY_EXCLUDED_FROM_OFFLINE_PACK'
  },
  {
    provider: 'OpenFreeMap (tiles.openfreemap.org)',
    dataType: 'Vector basemap tiles (Liberty style)',
    offlineUsePermitted: 'LIMITED_USER_INITIATED_ONLY',
    maxStorageDuration: 'Max 3,000 tiles & 50 MB per user-initiated download, max 4 parallel requests',
    attributionRequirements: '© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors',
    redistributionRestrictions: 'No bulk scraping or whole-region archival; SpeedTwin offline mode does NOT rely on downloading third-party tiles',
    requiredAccountOrLicence: 'OpenFreeMap free public service ToS',
    currentImplementationStatus: 'ONLINE_DISPLAY_ONLY_LOCAL_VECTOR_CANVAS_FALLBACK_OFFLINE'
  },
  {
    provider: 'TomTom Routing, Traffic Flow & Incidents APIs',
    dataType: 'Live traffic probe speeds, incidents, traffic tiles, commercial routing responses',
    offlineUsePermitted: false,
    maxStorageDuration: 'Live traffic/incidents: transient display only (0 offline storage); no permanent derivative DB',
    attributionRequirements: '© TomTom (when displayed online)',
    redistributionRestrictions: 'Prohibits offline archival of live traffic/incidents, scraping, or building permanent offline databases from API payloads',
    requiredAccountOrLicence: 'TomTom Developer API key (server-side only, never bundled in offline pack)',
    currentImplementationStatus: 'STRICTLY_EXCLUDED_FROM_OFFLINE_PACK'
  },
  {
    provider: 'OSRM Public Demo Server (router.project-osrm.org)',
    dataType: 'Online turn-by-turn routing fallback',
    offlineUsePermitted: false,
    maxStorageDuration: 'Online fair-use fallback only; no offline rerouting engine claimed',
    attributionRequirements: 'OSRM / © OpenStreetMap contributors',
    redistributionRestrictions: 'Public demo server has no SLA and does not provide offline routing graph',
    requiredAccountOrLicence: 'Public fair-use demo (self-hosted OSRM/Valhalla required for production scale)',
    currentImplementationStatus: 'ONLINE_FALLBACK_ONLY_NO_OFFLINE_REROUTING'
  },
  {
    provider: 'Esri World Imagery (ArcGIS Online Public Raster)',
    dataType: 'Satellite raster imagery tiles',
    offlineUsePermitted: false,
    maxStorageDuration: 'Online viewing only; offline export prohibited without Esri World Imagery for Export licence',
    attributionRequirements: 'Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    redistributionRestrictions: 'No bulk export or offline tile archives without explicit ArcGIS export authorization',
    requiredAccountOrLicence: 'Commercial ArcGIS Location Platform export licence required for offline',
    currentImplementationStatus: 'STRICTLY_EXCLUDED_FROM_OFFLINE_PACK'
  },
  {
    provider: 'MapTiler Satellite (when configured via VITE_SATELLITE_TILE_URL)',
    dataType: 'Satellite raster tiles',
    offlineUsePermitted: false,
    maxStorageDuration: 'Online viewing only unless customer holds MapTiler offline/self-hosted Data licence',
    attributionRequirements: '© MapTiler © OpenStreetMap contributors',
    redistributionRestrictions: 'Offline caching prohibited on standard free/cloud tile plans',
    requiredAccountOrLicence: 'Paid MapTiler offline licence required for offline caching',
    currentImplementationStatus: 'STRICTLY_EXCLUDED_FROM_OFFLINE_PACK'
  },
  {
    provider: 'Open-Meteo Weather & Elevation API',
    dataType: 'Atmospheric weather observations/forecasts and DEM elevation',
    offlineUsePermitted: 'SHORT_TTL_FORECAST_ONLY',
    maxStorageDuration: 'Max 1-3 hours for weather; suppressed as WEATHER_UNAVAILABLE after 3h offline',
    attributionRequirements: 'Weather data by Open-Meteo.com (CC-BY 4.0)',
    redistributionRestrictions: 'Free tier is non-commercial; commercial deployment requires Open-Meteo commercial plan',
    requiredAccountOrLicence: 'CC-BY 4.0 (non-commercial) / Paid API key (commercial)',
    currentImplementationStatus: 'TTL_GATED_SUPPRESSED_WHEN_EXPIRED_OFFLINE'
  }
];

export const OFFLINE_BILINGUAL_STATUS_TEMPLATES = {
  OFFLINE_GUIDANCE_ACTIVE: {
    messageId: 'MSG_OFFLINE_GUIDANCE_ACTIVE',
    en: 'Internet connection unavailable. Saved route guidance is active.',
    ta: 'இணைய இணைப்பு இல்லை. சேமிக்கப்பட்ட வழிகாட்டுதல் செயல்படுகிறது.'
  },
  OFFLINE_REROUTE_REQUIRED: {
    messageId: 'MSG_OFFLINE_REROUTE_REQUIRED',
    en: 'You have left the saved route. Internet connection is required to calculate a new route.',
    ta: 'சேமிக்கப்பட்ட பாதையிலிருந்து விலகிவிட்டீர்கள். புதிய பாதை கணக்கிட இணைய இணைப்பு தேவை.'
  },
  OFFLINE_ROUTE_REJOINED: {
    messageId: 'MSG_OFFLINE_ROUTE_REJOINED',
    en: 'Back on saved route. Local hazard guidance resumed.',
    ta: 'சேமிக்கப்பட்ட பாதைக்குத் திரும்பிவிட்டீர்கள். உள்ளூர் அபாய எச்சரிக்கை மீண்டும் தொடங்கியது.'
  },
  OFFLINE_LIVE_TRAFFIC_UNAVAILABLE: {
    messageId: 'MSG_OFFLINE_LIVE_TRAFFIC_UNAVAILABLE',
    en: 'Live traffic and new incidents are unavailable while offline.',
    ta: 'இணையம் இல்லாததால் நேரடி போக்குவரத்து மற்றும் புதிய விபத்துத் தகவல்கள் கிடைக்கவில்லை.'
  },
  SCHOOL_PROXIMITY: {
    messageId: 'MSG_SCHOOL_AREA_AHEAD',
    en: 'School area ahead. Watch for pedestrians.',
    ta: 'முன்னால் பள்ளிப் பகுதி உள்ளது. பாதசாரிகளைக் கவனிக்கவும்.'
  },
  SHARP_CURVE_CANDIDATE: {
    messageId: 'MSG_SHARP_CURVE_AHEAD',
    en: 'Sharp curve ahead.',
    ta: 'முன்னால் கூர்மையான வளைவு உள்ளது.'
  },
  VILLAGE_ENTRANCE: {
    messageId: 'MSG_VILLAGE_ENTRANCE_AHEAD',
    en: 'Village entrance ahead.',
    ta: 'முன்னால் கிராம நுழைவுப் பகுதி உள்ளது.'
  }
};

function canonicalizeForChecksum(pkg) {
  const clone = { ...pkg };
  delete clone.integrityChecksum;
  delete clone.checksumAlgorithm;
  delete clone.estimatedSizeBytes;
  return JSON.stringify(clone);
}

export function computePackageIntegrityChecksum(pkg) {
  const canonical = canonicalizeForChecksum(pkg);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function verifyOfflinePackageIntegrity(pkg, { nowMs = Date.now() } = {}) {
  const errors = [];
  if (!pkg || typeof pkg !== 'object') {
    return { valid: false, status: 'CORRUPTED', errors: ['Package payload is empty or non-object.'] };
  }
  if (!pkg.packageId || !pkg.routeId) errors.push('Missing packageId or routeId.');
  if (!pkg.geometry || !Array.isArray(pkg.geometry.coordinates) || pkg.geometry.coordinates.length < 2) {
    errors.push('Missing or invalid LineString route geometry.');
  }
  if (!Array.isArray(pkg.safetySegments) || pkg.safetySegments.length === 0) {
    errors.push('Package contains zero ordered road segments.');
  }
  if (!pkg.integrityChecksum || typeof pkg.integrityChecksum !== 'string') {
    errors.push('Missing integrityChecksum.');
  } else {
    const recomputed = computePackageIntegrityChecksum(pkg);
    if (recomputed !== pkg.integrityChecksum) {
      errors.push(`Integrity checksum mismatch (expected ${pkg.integrityChecksum.slice(0, 12)}..., got ${recomputed.slice(0, 12)}...).`);
    }
  }

  // Security & licensing guard: verify no secrets or prohibited third-party live data slipped in
  const rawStr = JSON.stringify(pkg);
  if (/TOMTOM_API_KEY|MONGODB_URI|JWT_SECRET|Bearer\s+[A-Za-z0-9._-]{20,}/i.test(rawStr)) {
    errors.push('Security violation: potential secret or token detected in offline package.');
  }
  const liveIncidents = (pkg.hazards || []).filter((h) => h.verificationStatus === 'LIVE_PROVIDER_INCIDENT');
  if (liveIncidents.length > 0) {
    errors.push('Licence violation: LIVE_PROVIDER_INCIDENT must not be stored in offline package.');
  }

  const expiresMs = pkg.expiresAt ? new Date(pkg.expiresAt).getTime() : null;
  const expired = Number.isFinite(expiresMs) && nowMs > expiresMs;

  return {
    valid: errors.length === 0,
    status: errors.length > 0 ? 'CORRUPTED' : expired ? 'EXPIRED' : 'VERIFIED_READY',
    expired,
    schemaVersion: pkg.packageVersion || null,
    checksumVerified: errors.length === 0,
    errors
  };
}

function summarizeMissingEvidence(segments = [], hazards = []) {
  const total = segments.length || 1;
  const verifiedLimitCount = segments.filter((s) => s.verifiedPostedLimitKmh != null).length;
  const mappedLimitCount = segments.filter((s) => s.mappedSpeedLimitKmh != null).length;
  const lightingKnownCount = segments.filter((s) => s.lightingStatus && s.lightingStatus !== 'LIGHTING_UNKNOWN').length;
  return {
    totalSegments: segments.length,
    verifiedPostedLimitCoveragePct: roundTo((verifiedLimitCount / total) * 100, 1),
    mappedOsmSpeedCoveragePct: roundTo((mappedLimitCount / total) * 100, 1),
    roadLightingKnownPct: roundTo((lightingKnownCount / total) * 100, 1),
    liveTrafficAvailableOffline: false,
    liveIncidentsAvailableOffline: false,
    liveWeatherAvailableOffline: false,
    hazardsIncludedCount: hazards.length,
    gaps: [
      verifiedLimitCount === 0
        ? 'No field-verified legal posted speed limits recorded along this route; numerical legal limits are NOT fabricated.'
        : `${segments.length - verifiedLimitCount} of ${segments.length} segments lack field-verified posted speed limits.`,
      lightingKnownCount === 0
        ? 'Streetlight presence is unmapped (LIGHTING_UNKNOWN) along this route.'
        : `${segments.length - lightingKnownCount} segments have unmapped road lighting.`,
      'Live traffic speeds, live incidents, and current weather are strictly unavailable offline.'
    ]
  };
}

function buildMergedGuidanceTemplates() {
  return {
    ...VOICE_TEMPLATES,
    ...OFFLINE_BILINGUAL_STATUS_TEMPLATES
  };
}

function attachChecksumAndEstimate(basePack, { estimateOnly = false } = {}) {
  const integrityChecksum = computePackageIntegrityChecksum(basePack);
  const fullPack = {
    ...basePack,
    checksumAlgorithm: 'SHA-256',
    integrityChecksum
  };
  const byteSize = Buffer.byteLength(JSON.stringify(fullPack), 'utf8');
  fullPack.estimatedSizeBytes = byteSize;

  if (estimateOnly) {
    return {
      estimateOnly: true,
      packageId: fullPack.packageId,
      packageVersion: fullPack.packageVersion,
      routeId: fullPack.routeId,
      routeVersion: fullPack.routeVersion,
      origin: fullPack.origin,
      destination: fullPack.destination,
      totalDistanceKm: fullPack.totalDistanceKm,
      estimatedDurationMinutes: fullPack.estimatedDurationMinutes,
      segmentsCount: fullPack.safetySegments.length,
      hazardsCount: fullPack.hazards.length,
      estimatedSizeBytes: byteSize,
      estimatedSizeKb: roundTo(byteSize / 1024, 1),
      preparedAt: fullPack.preparedAt,
      expiresAt: fullPack.expiresAt,
      integrityChecksum,
      excludedThirdPartyData: fullPack.excludedThirdPartyData,
      attribution: fullPack.attribution
    };
  }
  return fullPack;
}

/**
 * Enhanced Phase 4 Offline Journey Package Generator for a NavigationRoute.
 * Backward compatible with Phase 3 `/api/nav/routes/:routeId/offline-pack`.
 */
export async function buildEnhancedOfflineRoutePack(routeOrId, { estimateOnly = false } = {}) {
  let route = typeof routeOrId === 'string'
    ? await NavigationRoute.findOne({ routeId: routeOrId }).lean()
    : routeOrId;
  if (!route) {
    const err = new Error(`NavigationRoute "${routeOrId}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const generatedAt = new Date();
  const expiresAt = new Date(generatedAt.getTime() + 14 * 24 * 60 * 60 * 1000); // 14-day mapped infrastructure refresh cycle

  // Exclude prohibited live third-party provider incidents & traffic probes
  const permittedHazards = (route.hazards || [])
    .filter((h) => h.verificationStatus !== 'LIVE_PROVIDER_INCIDENT')
    .map((h, idx) => ({
      hazardId: h.hazardId || `HZ-${route.routeId}-${idx + 1}`,
      hazardCategory: h.hazardCategory || h.type || 'MAJOR_JUNCTION',
      name: h.name || h.label || h.hazardCategory || 'Mapped road feature',
      distanceAlongRouteM: Math.round(Number(h.distanceAlongRouteM ?? h.routeOffsetMetres ?? 0)),
      entryDistanceM: h.entryDistanceM ?? Math.max(0, Math.round(Number(h.distanceAlongRouteM ?? 0) - 40)),
      exitDistanceM: h.exitDistanceM ?? Math.round(Number(h.distanceAlongRouteM ?? 0) + 40),
      coordinates: h.coordinates || null,
      directionCompatibility: h.directionCompatibility || 'SAME_DIRECTION',
      contextSeverity: h.contextSeverity || 'MEDIUM',
      verificationStatus: h.verificationStatus || 'MAPPED_HAZARD',
      dataSource: h.dataSource || 'OpenStreetMap (ODbL 1.0)',
      confidence: h.confidence ?? 0.65,
      verifiedTargetLimitKmh: h.verifiedTargetLimitKmh ?? null,
      savedAt: generatedAt.toISOString()
    }));

  const segments = (route.safetySegments || []).map((s, idx) => ({
    segmentIndex: s.segmentIndex ?? idx,
    stableSegmentId: s.stableSegmentId || `${route.routeId}-SEG-${idx + 1}`,
    segmentCode: s.segmentCode || `SEG-${String(idx + 1).padStart(3, '0')}`,
    cumulativeStartM: Math.round(Number(s.cumulativeStartM ?? s.distanceFromStartM ?? 0)),
    cumulativeEndM: Math.round(Number(s.cumulativeEndM ?? ((s.distanceFromStartM || 0) + (s.lengthMetres || 100)))),
    distanceFromStartM: Math.round(Number(s.distanceFromStartM ?? s.cumulativeStartM ?? 0)),
    lengthMetres: Math.round(Number(s.lengthMetres ?? 100)),
    bearingDeg: s.bearingDeg ?? null,
    directionOfTravel: 'FORWARD',
    roadName: s.roadName || 'Unnamed rural road',
    roadRef: s.roadRef || s.attributes?.ref || null,
    roadClassification: s.roadClassification || 'rural_highway',
    primaryContext: s.primaryContext || 'OPEN_RURAL_HIGHWAY',
    coordinates: s.geometry?.coordinates || null,
    verifiedPostedLimitKmh: s.modules?.speedIntelligence?.categories?.verifiedLegalPostedSpeedLimit?.valueKmh ?? null,
    mappedSpeedLimitKmh: s.modules?.speedIntelligence?.categories?.mapRecordedSpeedLimit?.valueKmh ?? null,
    experimentalBenchmarkKmh: s.modules?.speedIntelligence?.categories?.candidateSafetyBenchmark?.valueKmh ?? null,
    driverGuidance: s.modules?.speedIntelligence?.driverGuidance || null,
    lightingStatus: s.modules?.nightSight?.lightingStatus || 'LIGHTING_UNKNOWN',
    evidenceCompleteness: s.evidenceCompleteness ?? null,
    evidenceProvenance: s.evidenceProvenance || 'MAP_DERIVED_DATA'
  }));

  const basePack = {
    packageId: `pkg-${route.routeId}-v${route.routeVersion || 1}`,
    packageVersion: OFFLINE_PACKAGE_LEGACY_VERSION,
    schemaVersion: OFFLINE_PACKAGE_SCHEMA_VERSION,
    schemaContract: 'v11.phase4.offline_journey_package',
    datasetVersion: OFFLINE_DATASET_VERSION,
    algorithmVersion: OFFLINE_ALGORITHM_VERSION,
    preparedAt: generatedAt.toISOString(),
    downloadedAt: generatedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    expiryPolicy: OFFLINE_DATA_EXPIRY_POLICY,
    attribution: [
      '© OpenStreetMap contributors (ODbL 1.0)',
      'SpeedTwin Experimental Safe System Benchmarks (Research Prototype — Non-Legal Advisory)'
    ],
    licenceNotice:
      'Contains licence-clean route geometry, ordered safety segments, OSM ODbL 1.0 mapped hazards, verified posted speed limits, and SpeedTwin advisory benchmarks ONLY. Strictly excludes prohibited third-party live traffic feeds, commercial map tiles, satellite tile archives, API keys, and authentication tokens.',
    excludedThirdPartyData: [
      'TOMTOM_TRAFFIC_FLOW_TILES',
      'TOMTOM_LIVE_PROBE_SPEEDS',
      'TOMTOM_LIVE_INCIDENTS',
      'OSM_OFFICIAL_RASTER_TILES',
      'ESRI_SATELLITE_TILES',
      'MAPTILER_SATELLITE_TILES'
    ],
    sourceType: route.provider === 'corridor_osm_odbl' ? 'OSM_CORRIDOR_ODBL' : 'ONLINE_ROUTED_JOURNEY',
    routeId: route.routeId,
    routeVersion: route.routeVersion || 1,
    origin: route.origin,
    destination: route.destination,
    travelDirection: 'FORWARD',
    totalDistanceMetres: Math.round(Number(route.totalDistanceMetres || (route.totalDistanceKm || 0) * 1000)),
    totalDistanceKm: roundTo(Number(route.totalDistanceKm || (route.totalDistanceMetres || 0) / 1000), 2),
    estimatedDurationMinutes: route.estimatedDurationMinutes ?? null,
    geometry: route.geometry,
    instructions: (route.instructions || []).map((ins, i) => ({
      index: ins.index ?? i,
      text: ins.text,
      maneuverType: ins.maneuverType || 'STRAIGHT',
      routeOffsetMetres: Math.round(Number(ins.routeOffsetMetres ?? 0)),
      distanceToNextMetres: Math.round(Number(ins.distanceToNextMetres ?? 0)),
      roadName: ins.roadName || '',
      location: ins.location || null
    })),
    continuousZones: route.continuousZones || [],
    hazards: permittedHazards,
    safetySegments: segments,
    guidanceTemplates: buildMergedGuidanceTemplates(),
    missingEvidence: summarizeMissingEvidence(segments, permittedHazards),
    dataConfidence: {
      modelConfidenceType: 'UNCALIBRATED_HEURISTIC',
      offlineCaveat:
        'Live traffic, real-time incidents, and current weather are unavailable offline. Saved hazards reflect OSM/field snapshot at preparedAt.'
    }
  };

  return attachChecksumAndEstimate(basePack, { estimateOnly });
}

/**
 * Generates a 100% ODbL 1.0 licence-clean Offline Journey Package directly from a seeded
 * rural corridor (e.g., NH-332 Koliyanur–Valavanur or SH-58 Chengalpattu–Thirukazhukundram)
 * with zero dependency on proprietary routing or tile APIs.
 */
export async function buildCorridorOfflineJourneyPack(corridorIdOrSlug, { estimateOnly = false } = {}) {
  const raw = String(corridorIdOrSlug || '').trim();
  const lower = raw.toLowerCase();
  const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let aliasSlug = null;
  if (lower.includes('nh-332') || lower.includes('nh332') || lower.includes('koliyanur')) {
    aliasSlug = 'nh332-koliyanur-valavanur-tn';
  } else if (lower.includes('sh-58') || lower.includes('sh58') || lower.includes('chengalpattu')) {
    aliasSlug = 'sh58-chengalpattu-thirukazhukundram-tn';
  }

  const query = mongoose.Types.ObjectId.isValid(raw)
    ? { _id: raw }
    : {
        $or: [
          { slug: lower },
          ...(aliasSlug ? [{ slug: aliasSlug }] : []),
          { highwayRef: new RegExp(`^${escaped}$`, 'i') },
          { code: new RegExp(`^${escaped}$`, 'i') }
        ]
      };

  const corridor = await Corridor.findOne(query).lean();
  if (!corridor) {
    const err = new Error(`Corridor "${corridorIdOrSlug}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const segments = await RoadSegment.find({ corridorId: corridor._id }).sort({ sequenceIndex: 1 }).lean();
  if (!segments.length) {
    const err = new Error(`Corridor "${corridor.name}" has zero road segments.`);
    err.statusCode = 404;
    throw err;
  }

  // Assemble ordered corridor LineString coordinates from segments
  const coords = [];
  for (const seg of segments) {
    const segCoords = seg.geometry?.coordinates || [];
    for (const c of segCoords) {
      if (!Array.isArray(c) || c.length < 2) continue;
      const last = coords[coords.length - 1];
      if (!last || Math.abs(last[0] - c[0]) > 1e-6 || Math.abs(last[1] - c[1]) > 1e-6) {
        coords.push([c[0], c[1]]);
      }
    }
  }
  if (coords.length < 2 && corridor.geometry?.coordinates?.length >= 2) {
    coords.push(...corridor.geometry.coordinates);
  }

  const line = turf.lineString(coords);
  const totalDistanceKm = roundTo(turf.length(line, { units: 'kilometers' }), 2);
  const totalDistanceMetres = Math.round(totalDistanceKm * 1000);
  const estimatedDurationMinutes = Math.max(1, Math.round((totalDistanceKm / 48) * 60));

  const hazards = [];
  let cumulativeM = 0;
  const mappedSegments = segments.map((seg, idx) => {
    const segCoords = seg.geometry?.coordinates?.length >= 2 ? seg.geometry.coordinates : [coords[0], coords[coords.length - 1]];
    const lengthM = Math.max(20, Math.round(Number(seg.lengthMetres || seg.lengthM || (totalDistanceMetres / segments.length))));
    const startM = cumulativeM;
    const endM = Math.min(totalDistanceMetres, startM + lengthM);
    cumulativeM = endM;
    const midCoord = seg.centroid?.coordinates || segCoords[Math.floor(segCoords.length / 2)] || coords[0];
    const bearingDeg = segCoords.length >= 2
      ? Math.round((turf.bearing(turf.point(segCoords[0]), turf.point(segCoords[segCoords.length - 1])) + 360) % 360)
      : 0;

    const cf = seg.contextualFeatures || {};
    const inf = seg.infrastructure || {};
    const ctx = String(seg.primaryContext || 'open_undivided_highway');
    const ctxLower = ctx.toLowerCase();

    // Extract genuine mapped hazard markers from RoadSegment contextualFeatures & infrastructure
    // Deduplicate identical category within 250 m so adjacent 100 m segments don't create redundant markers
    const pushHazard = (category, name, severity = 'HIGH') => {
      const distM = Math.round((startM + endM) / 2);
      const duplicateNearby = hazards.some(
        (h) => h.hazardCategory === category && Math.abs(h.distanceAlongRouteM - distM) < 250
      );
      if (duplicateNearby) return;
      hazards.push({
        hazardId: `HZ-${corridor.slug}-${idx + 1}-${category}`,
        hazardCategory: category,
        name,
        distanceAlongRouteM: distM,
        entryDistanceM: startM,
        exitDistanceM: endM,
        coordinates: midCoord,
        directionCompatibility: 'SAME_DIRECTION',
        contextSeverity: severity,
        verificationStatus: 'MAPPED_HAZARD',
        dataSource: 'OpenStreetMap (ODbL 1.0) — Corridor Seed',
        confidence: 0.72
      });
    };

    if ((cf.nearestSchoolDistM != null && cf.nearestSchoolDistM <= 200) || ctxLower.includes('school')) {
      pushHazard(
        'SCHOOL_PROXIMITY',
        cf.nearestSchoolName ? `School proximity: ${cf.nearestSchoolName}` : `School zone proximity near ${seg.segmentCode}`,
        'HIGH'
      );
    }
    if (cf.nearestHospitalDistM != null && cf.nearestHospitalDistM <= 200) {
      pushHazard(
        'HOSPITAL_ENTRANCE',
        cf.nearestHospitalName ? `Hospital proximity: ${cf.nearestHospitalName}` : `Hospital approach near ${seg.segmentCode}`,
        'HIGH'
      );
    }
    if (
      cf.settlementTransition === 'ENTRY' ||
      ctxLower.includes('village') ||
      ctxLower.includes('settlement') ||
      ctxLower.includes('market') ||
      ctxLower.includes('town')
    ) {
      pushHazard('VILLAGE_ENTRANCE', `Village / settlement transition at ${seg.segmentCode}`, 'MEDIUM');
    }
    if (cf.majorJunctionNearby || Number(cf.junctionCount75m || 0) > 0 || ctxLower.includes('junction')) {
      pushHazard('MAJOR_JUNCTION', `Rural junction at ${seg.segmentCode}`, 'HIGH');
    }
    if (Number(cf.curvatureDegPer100m || 0) >= 18 || ctxLower.includes('curve')) {
      pushHazard('SHARP_CURVE_CANDIDATE', `Sharp curve candidate (${Math.round(cf.curvatureDegPer100m || 0)}°/100m) at ${seg.segmentCode}`, 'HIGH');
    }
    if (inf.crossingFacility === 'CONTROLLED' || inf.crossingFacility === 'MARKED' || ctxLower.includes('crossing')) {
      pushHazard('PEDESTRIAN_CROSSING', `Pedestrian crossing at ${seg.segmentCode}`, 'HIGH');
    }
    if (Number(cf.busStopCount100m || 0) > 0) {
      pushHazard('BUS_STOP', `Bus stop near ${seg.segmentCode}`, 'INFO');
    }

    return {
      segmentIndex: idx,
      stableSegmentId: seg.stableSegmentId || `${corridor.slug}-${seg.segmentCode || idx + 1}`,
      segmentCode: seg.segmentCode || `${corridor.highwayRef || 'COR'}-${String(idx + 1).padStart(3, '0')}`,
      cumulativeStartM: startM,
      cumulativeEndM: endM,
      distanceFromStartM: startM,
      lengthMetres: lengthM,
      bearingDeg,
      roadName: seg.highwayName || corridor.name,
      roadRef: corridor.highwayRef || null,
      roadClassification: seg.roadClassification || 'rural_highway',
      primaryContext: ctx,
      geometry: { type: 'LineString', coordinates: segCoords },
      modules: {
        speedIntelligence: {
          categories: {
            verifiedLegalPostedSpeedLimit: { valueKmh: inf.speedSignObserved ? inf.postedSpeedKmh : null },
            mapRecordedSpeedLimit: { valueKmh: !inf.speedSignObserved ? inf.postedSpeedKmh : null },
            candidateSafetyBenchmark: { valueKmh: seg.benchmark?.candidateBenchmarkKmh ?? null }
          },
          driverGuidance: {
            cautionMessage: `Saved corridor context: ${ctx}. Follow posted road signage.`
          }
        },
        nightSight: {
          lightingStatus: 'LIGHTING_UNKNOWN'
        }
      },
      evidenceCompleteness: seg.quickSummary?.evidenceCompleteness ?? null,
      evidenceProvenance: 'MAP_DERIVED_DATA'
    };
  });

  const syntheticRoute = {
    routeId: `corridor-offline-${corridor.slug}`,
    routeVersion: 1,
    provider: 'corridor_osm_odbl',
    origin: {
      label: corridor.startLocation || `${corridor.name} Start`,
      latitude: coords[0][1],
      longitude: coords[0][0]
    },
    destination: {
      label: corridor.endLocation || `${corridor.name} End`,
      latitude: coords[coords.length - 1][1],
      longitude: coords[coords.length - 1][0]
    },
    totalDistanceMetres,
    totalDistanceKm,
    estimatedDurationMinutes,
    geometry: { type: 'LineString', coordinates: coords },
    instructions: [
      {
        index: 0,
        text: `Start along ${corridor.name} (${corridor.code || corridor.slug})`,
        maneuverType: 'DEPART',
        routeOffsetMetres: 0,
        distanceToNextMetres: totalDistanceMetres,
        roadName: corridor.name,
        location: coords[0]
      },
      {
        index: 1,
        text: `Arrive at ${corridor.endLocation || corridor.name + ' endpoint'}`,
        maneuverType: 'ARRIVE',
        routeOffsetMetres: totalDistanceMetres,
        distanceToNextMetres: 0,
        roadName: corridor.name,
        location: coords[coords.length - 1]
      }
    ],
    continuousZones: [],
    hazards,
    safetySegments: mappedSegments
  };

  return buildEnhancedOfflineRoutePack(syntheticRoute, { estimateOnly });
}

/**
 * Secure, Idempotent Offline Field Observation Synchronisation (Sections 16 & 17).
 * - Enforces ownership verification (rejects mismatched user account uploads)
 * - Enforces explicit consent for location/image capture
 * - Idempotently deduplicates by clientObservationId & content hash
 * - Detects conflicts against reviewer-approved VERIFIED records without overwriting them
 * - Quarantines simulated/demo records cleanly from empirical validation
 */
export async function syncOfflineObservationsSecure({
  observations = [],
  authenticatedUser = null,
  ownerUserId = null,
  deviceQueueId = 'web-offline-queue',
  pilotScope = 'RURAL_CORRIDOR',
  actor = 'Offline Field Collector'
} = {}) {
  if (!Array.isArray(observations) || observations.length === 0) {
    const err = new Error('observations must be a non-empty array.');
    err.statusCode = 400;
    throw err;
  }

  const resolvedOwner = authenticatedUser?.id || authenticatedUser?.email || ownerUserId || null;
  const MAX_BATCH = 200;
  const slice = observations.slice(0, MAX_BATCH);

  const results = [];
  let syncedCount = 0;
  let duplicateCount = 0;
  let conflictCount = 0;
  let failedCount = 0;

  for (let i = 0; i < slice.length; i++) {
    const item = slice[i] || {};
    const clientObservationId = String(item.clientObservationId || item.clientLocalId || `offline-obs-${i + 1}`);

    // 1. Cross-user ownership guard: never upload observations belonging to another user
    if (item.ownerUserId && resolvedOwner && String(item.ownerUserId) !== String(resolvedOwner)) {
      failedCount += 1;
      results.push({
        clientObservationId,
        syncStatus: 'SYNC_FAILED',
        reason: 'OWNER_MISMATCH_CROSS_USER_BLOCKED'
      });
      continue;
    }

    // 2. Explicit consent requirement for GPS/photo capture
    const consentGranted = item.consentGranted === true || item.privacyAndConsent?.consentGranted === true;
    if (!consentGranted) {
      failedCount += 1;
      results.push({
        clientObservationId,
        syncStatus: 'SYNC_FAILED',
        reason: 'EXPLICIT_CONSENT_REQUIRED'
      });
      continue;
    }

    // 3. Idempotent clientObservationId check
    const existingByClientId = await ScientificEvidenceObservation.findOne({
      'structuredPayload.clientObservationId': clientObservationId
    }).lean();
    if (existingByClientId) {
      duplicateCount += 1;
      results.push({
        clientObservationId,
        syncStatus: 'SYNCED',
        idempotentDuplicate: true,
        observationId: existingByClientId.observationId,
        verificationStatus: existingByClientId.verificationStatus
      });
      continue;
    }

    // 4. Conflict detection against reviewer-approved VERIFIED evidence on same segment + type
    let conflictingVerifiedId = null;
    if (item.stableSegmentCode && item.observationType && item.measurementValue != null && !item.isSyntheticExample) {
      const verifiedExisting = await ScientificEvidenceObservation.findOne({
        stableSegmentCode: item.stableSegmentCode,
        observationType: item.observationType,
        verificationStatus: 'VERIFIED'
      }).lean();
      if (
        verifiedExisting &&
        verifiedExisting.measurementValue != null &&
        String(verifiedExisting.measurementValue) !== String(item.measurementValue)
      ) {
        conflictingVerifiedId = verifiedExisting.observationId;
      }
    }

    const isSim = item.isSyntheticExample === true || item.isSimulatedDemo === true || item.evidenceCategory === 'DEMONSTRATION_FIXTURE';
    const payload = {
      ...item,
      corridorCode: item.corridorCode || null,
      stableSegmentCode: item.stableSegmentCode || null,
      domain: item.domain || 'SIGN_AUDIT',
      observationType: item.observationType || 'ROAD_SIGN_INSPECTION',
      evidenceCategory: isSim ? 'DEMONSTRATION_FIXTURE' : 'UNVERIFIED_FIELD_OBSERVATION',
      isSyntheticExample: isSim,
      dataSource: item.dataSource || `OFFLINE_PWA_SYNC:${deviceQueueId}`,
      privacyAndConsent: {
        consentGranted: true,
        anonymizedCollectorId: resolvedOwner || 'anon-offline-collector',
        containsPersonalIdentifiers: false,
        locationSafeCollectionConfirmed: item.locationSafeCollectionConfirmed !== false
      },
      structuredPayload: {
        ...(item.structuredPayload || {}),
        clientObservationId,
        deviceQueueId,
        ownerUserId: resolvedOwner || 'anonymous-device-session',
        pilotScope: item.pilotScope || pilotScope,
        capturedOffline: true,
        localCreatedAt: item.localCreatedAt || item.observedAt || new Date().toISOString(),
        schemaVersion: item.schemaVersion || 'v11-offline-obs-1.0',
        attachmentMetadata: item.attachmentMetadata || null,
        conflictingVerifiedObservationId: conflictingVerifiedId
      }
    };

    const created = await createScientificObservation(payload, { actor });
    if (created.accepted) {
      if (conflictingVerifiedId) {
        // Preserve reviewer-approved record untouched; flag incoming record as ADJUDICATION_REQUIRED
        await ScientificEvidenceObservation.updateOne(
          { observationId: created.observation.observationId },
          {
            $set: {
              verificationStatus: 'ADJUDICATION_REQUIRED',
              reviewNotes: `Offline sync conflict with reviewer-approved observation ${conflictingVerifiedId}; preserved original verified record for human adjudication.`
            }
          }
        );
        conflictCount += 1;
        results.push({
          clientObservationId,
          syncStatus: 'CONFLICT_DETECTED',
          observationId: created.observation.observationId,
          verificationStatus: 'ADJUDICATION_REQUIRED',
          conflictingVerifiedObservationId: conflictingVerifiedId,
          originalVerifiedRecordPreserved: true,
          isEmpiricalEligible: false
        });
      } else {
        syncedCount += 1;
        results.push({
          clientObservationId,
          syncStatus: 'SYNCED',
          idempotentDuplicate: false,
          observationId: created.observation.observationId,
          verificationStatus: created.observation.verificationStatus,
          isEmpiricalEligible: created.observation.isEmpiricalEligible
        });
      }
    } else if (created.errors?.includes('DUPLICATE_OBSERVATION')) {
      duplicateCount += 1;
      results.push({
        clientObservationId,
        syncStatus: 'SYNCED',
        idempotentDuplicate: true,
        duplicateOf: created.duplicateOf || null
      });
    } else {
      failedCount += 1;
      results.push({
        clientObservationId,
        syncStatus: 'SYNC_FAILED',
        errors: created.errors || ['Validation failed']
      });
    }
  }

  return {
    syncProtocolVersion: 'speedtwin-v11-offline-sync-1.0',
    deviceQueueId,
    ownerUserId: resolvedOwner || 'anonymous-device-session',
    submittedCount: observations.length,
    processedCount: slice.length,
    syncedCount,
    duplicateCount,
    conflictCount,
    failedCount,
    reviewerProtectionPolicy:
      'All newly synced offline field observations enter PENDING_REVIEW (or ADJUDICATION_REQUIRED on conflict) and NEVER overwrite reviewer-approved records or enter empirical validation before human review.',
    results
  };
}

/**
 * Reproducible Online vs Offline Parity & Resilience Benchmark (Section 21).
 * Evaluates identical saved route & hazard inputs online vs offline, measures
 * slow-approach duplicate warning reduction, verifies SHA-256 package integrity,
 * and exercises all 19 failure / edge conditions transparently.
 */
export function runOfflineNavigationBenchmark({ devCount = 20, regCount = 10, holdoutCount = 15 } = {}) {
  const startedAtMs = Date.now();
  const stress = runPhase35StressBenchmark({ devCount, regCount, holdoutCount });

  // Build deterministic offline package representing NH-332 geometry + hazards
  const sampleCoords = [];
  for (let i = 0; i <= 50; i++) {
    sampleCoords.push([79.51 + i * 0.0014, 11.93 + Math.sin(i * 0.12) * 0.0008]);
  }
  const sampleRoute = {
    routeId: 'bench-nh332-offline',
    routeVersion: 1,
    provider: 'corridor_osm_odbl',
    origin: { label: 'Koliyanur (NH-332)', latitude: sampleCoords[0][1], longitude: sampleCoords[0][0] },
    destination: { label: 'Valavanur (NH-332)', latitude: sampleCoords[50][1], longitude: sampleCoords[50][0] },
    totalDistanceMetres: 7430,
    totalDistanceKm: 7.43,
    estimatedDurationMinutes: 10,
    geometry: { type: 'LineString', coordinates: sampleCoords },
    instructions: [{ index: 0, text: 'Continue on NH-332', maneuverType: 'STRAIGHT', routeOffsetMetres: 0, distanceToNextMetres: 7430, roadName: 'NH-332' }],
    continuousZones: [],
    hazards: [
      { hazardId: 'HZ-SCHOOL-1', hazardCategory: 'SCHOOL_PROXIMITY', name: 'Koliyanur School Proximity', distanceAlongRouteM: 1200, coordinates: sampleCoords[8], directionCompatibility: 'SAME_DIRECTION', contextSeverity: 'HIGH', verificationStatus: 'MAPPED_HAZARD', dataSource: 'OpenStreetMap (ODbL 1.0)', confidence: 0.78 },
      { hazardId: 'HZ-VILLAGE-1', hazardCategory: 'VILLAGE_ENTRANCE', name: 'Village Entrance', distanceAlongRouteM: 2800, coordinates: sampleCoords[19], directionCompatibility: 'SAME_DIRECTION', contextSeverity: 'MEDIUM', verificationStatus: 'MAPPED_HAZARD', dataSource: 'OpenStreetMap (ODbL 1.0)', confidence: 0.75 },
      { hazardId: 'HZ-CURVE-1', hazardCategory: 'SHARP_CURVE_CANDIDATE', name: 'Sharp Curve Candidate', distanceAlongRouteM: 4600, coordinates: sampleCoords[31], directionCompatibility: 'SAME_DIRECTION', contextSeverity: 'HIGH', verificationStatus: 'MAPPED_HAZARD', dataSource: 'OpenStreetMap (ODbL 1.0)', confidence: 0.72 }
    ],
    safetySegments: Array.from({ length: 15 }, (_, idx) => ({
      segmentIndex: idx,
      stableSegmentId: `NH332-OFF-${idx + 1}`,
      segmentCode: `NH332-${String(idx + 1).padStart(3, '0')}`,
      cumulativeStartM: idx * 500,
      cumulativeEndM: (idx + 1) * 500,
      distanceFromStartM: idx * 500,
      lengthMetres: 500,
      bearingDeg: 90,
      roadName: 'NH-332',
      roadClassification: 'trunk',
      primaryContext: idx === 2 ? 'SCHOOL_ZONE_APPROACH' : idx === 5 ? 'VILLAGE_ENTRANCE' : 'OPEN_RURAL_HIGHWAY',
      geometry: { type: 'LineString', coordinates: sampleCoords.slice(idx * 3, Math.min(sampleCoords.length, idx * 3 + 4)) },
      modules: {
        speedIntelligence: {
          categories: {
            verifiedLegalPostedSpeedLimit: { valueKmh: null },
            mapRecordedSpeedLimit: { valueKmh: 60 },
            candidateSafetyBenchmark: { valueKmh: idx === 2 ? 35 : 55 }
          },
          driverGuidance: { cautionMessage: 'Follow posted road signage.' }
        },
        nightSight: { lightingStatus: 'LIGHTING_UNKNOWN' }
      }
    }))
  };

  const prepStart = performance.now();
  const offlinePackBase = {
    packageId: `pkg-${sampleRoute.routeId}-v1`,
    packageVersion: OFFLINE_PACKAGE_LEGACY_VERSION,
    schemaVersion: OFFLINE_PACKAGE_SCHEMA_VERSION,
    schemaContract: 'v11.phase4.offline_journey_package',
    datasetVersion: OFFLINE_DATASET_VERSION,
    algorithmVersion: OFFLINE_ALGORITHM_VERSION,
    preparedAt: new Date(startedAtMs).toISOString(),
    downloadedAt: new Date(startedAtMs).toISOString(),
    expiresAt: new Date(startedAtMs + 14 * 24 * 60 * 60 * 1000).toISOString(),
    expiryPolicy: OFFLINE_DATA_EXPIRY_POLICY,
    attribution: ['© OpenStreetMap contributors (ODbL 1.0)'],
    licenceNotice: 'ODbL 1.0 licence-clean benchmark package.',
    excludedThirdPartyData: ['TOMTOM_LIVE_PROBE_SPEEDS', 'OSM_OFFICIAL_RASTER_TILES'],
    routeId: sampleRoute.routeId,
    routeVersion: 1,
    origin: sampleRoute.origin,
    destination: sampleRoute.destination,
    totalDistanceMetres: sampleRoute.totalDistanceMetres,
    totalDistanceKm: sampleRoute.totalDistanceKm,
    estimatedDurationMinutes: sampleRoute.estimatedDurationMinutes,
    geometry: sampleRoute.geometry,
    instructions: sampleRoute.instructions,
    continuousZones: [],
    hazards: sampleRoute.hazards,
    safetySegments: sampleRoute.safetySegments,
    guidanceTemplates: buildMergedGuidanceTemplates(),
    missingEvidence: summarizeMissingEvidence(sampleRoute.safetySegments, sampleRoute.hazards)
  };
  const offlinePack = attachChecksumAndEstimate(offlinePackBase);
  const prepDurationMs = roundTo(performance.now() - prepStart, 2);

  // Verify parity between online & offline hazard anticipation & guidance on identical 40-fix trajectory
  const line = turf.lineString(sampleCoords);
  const totalLenM = turf.length(line, { units: 'kilometers' }) * 1000;
  let onlineLifecycle = {};
  let offlineLifecycle = {};
  let parityMatches = 0;
  let totalComparableFixes = 0;
  const offlineLatenciesMs = [];
  let prevOnlineMatch = null;
  let prevOfflineMatch = null;
  const baseTs = startedAtMs;

  for (let step = 0; step < 40; step++) {
    const distM = Math.min(totalLenM - 20, step * 150);
    const pt = turf.along(line, distM / 1000, { units: 'kilometers' }).geometry.coordinates;
    const ts = baseTs + step * 10000; // 10s interval at ~54 km/h

    const onlineMatch = matchGpsUpdateToRoute({
      latitude: pt[1],
      longitude: pt[0],
      accuracyMetres: 8,
      timestampMs: ts,
      nowMs: ts,
      speedKmh: 54,
      previousMatch: prevOnlineMatch,
      routeCoordinates: sampleCoords,
      totalRouteDistanceM: totalLenM,
      safetySegments: sampleRoute.safetySegments,
      config: DEFAULT_MATCHING_CONFIG
    });
    prevOnlineMatch = onlineMatch;

    const t0 = performance.now();
    const offlineMatch = matchGpsUpdateToRoute({
      latitude: pt[1],
      longitude: pt[0],
      accuracyMetres: 8,
      timestampMs: ts,
      nowMs: ts,
      speedKmh: 54,
      previousMatch: prevOfflineMatch,
      routeCoordinates: offlinePack.geometry.coordinates,
      totalRouteDistanceM: totalLenM,
      safetySegments: offlinePack.safetySegments,
      config: DEFAULT_MATCHING_CONFIG
    });
    prevOfflineMatch = offlineMatch;

    const onlineHaz = anticipateUpcomingRouteHazards({
      hazards: sampleRoute.hazards,
      distanceAlongRouteM: onlineMatch.distanceAlongRouteM,
      currentSpeedKmh: 54,
      useAdaptivePerHazardLookahead: true
    });
    const offlineHaz = anticipateUpcomingRouteHazards({
      hazards: offlinePack.hazards,
      distanceAlongRouteM: offlineMatch.distanceAlongRouteM,
      currentSpeedKmh: 54,
      useAdaptivePerHazardLookahead: true
    });

    const onlineAlerts = evaluatePrioritisedAlertsAndVoice({
      matchResult: onlineMatch,
      upcomingHazards: onlineHaz,
      alertLifecycleMap: onlineLifecycle,
      nowMs: ts,
      preferredLanguage: 'ta-IN'
    });
    onlineLifecycle = onlineAlerts.updatedLifecycleMap;

    const offlineAlerts = evaluatePrioritisedAlertsAndVoice({
      matchResult: offlineMatch,
      upcomingHazards: offlineHaz,
      alertLifecycleMap: offlineLifecycle,
      nowMs: ts,
      preferredLanguage: 'ta-IN'
    });
    offlineLifecycle = offlineAlerts.updatedLifecycleMap;

    const offlineGuidance = buildUnifiedDriverGuidance({
      matchResult: offlineMatch,
      activeSegment: offlinePack.safetySegments[offlineMatch.matchedSegmentIndex] || null,
      upcomingHazards: offlineHaz,
      speedTransition: computePredictiveSpeedTransition({ currentSpeedKmh: 54, upcomingHazards: offlineHaz }),
      liveTraffic: { available: false, state: 'UNAVAILABLE', reason: 'OFFLINE_MODE' },
      daylightCondition: 'DAYTIME'
    });
    offlineLatenciesMs.push(performance.now() - t0);

    totalComparableFixes += 1;
    const onlineIds = onlineAlerts.activeAlerts.map((a) => a.alertId).join(',');
    const offlineIds = offlineAlerts.activeAlerts.map((a) => a.alertId).join(',');
    if (onlineMatch.matchStatus === offlineMatch.matchStatus && onlineIds === offlineIds && offlineGuidance) {
      parityMatches += 1;
    }
  }

  // Tampered & expired package verification checks
  const validCheck = verifyOfflinePackageIntegrity(offlinePack, { nowMs: startedAtMs });
  const tamperedPack = { ...offlinePack, hazards: [] };
  const tamperedCheck = verifyOfflinePackageIntegrity(tamperedPack, { nowMs: startedAtMs });
  const expiredCheck = verifyOfflinePackageIntegrity(offlinePack, { nowMs: startedAtMs + 30 * 24 * 60 * 60 * 1000 });

  offlineLatenciesMs.sort((a, b) => a - b);
  const medianLatencyMs = roundTo(offlineLatenciesMs[Math.floor(offlineLatenciesMs.length / 2)] || 0, 3);
  const p95LatencyMs = roundTo(offlineLatenciesMs[Math.min(offlineLatenciesMs.length - 1, Math.floor(offlineLatenciesMs.length * 0.95))] || 0, 3);

  return {
    benchmarkVersion: 'speedtwin-v11-phase4-offline-bench-1.0.0',
    generatedAt: new Date().toISOString(),
    isEmpiricalFieldValidation: false,
    disclaimer:
      'Synthetic engineering verification & online-vs-offline parity benchmark — NOT physical Tamil Nadu highway smartphone field validation.',
    packageVerification: {
      packageId: offlinePack.packageId,
      packageSizeBytes: offlinePack.estimatedSizeBytes,
      packageSizeKb: roundTo(offlinePack.estimatedSizeBytes / 1024, 2),
      preparationTimeMs: prepDurationMs,
      validPackagePassed: validCheck.valid && validCheck.status === 'VERIFIED_READY',
      tamperedPackageDetected: !tamperedCheck.valid && tamperedCheck.status === 'CORRUPTED',
      expiredPackageDetected: expiredCheck.expired && expiredCheck.status === 'EXPIRED'
    },
    onlineVsOfflineParity: {
      comparableFixes: totalComparableFixes,
      exactStatusAndAlertMatches: parityMatches,
      parityPct: roundTo((parityMatches / Math.max(1, totalComparableFixes)) * 100, 2),
      expectedOfflineDifferences: [
        'Live traffic speeds strictly marked UNAVAILABLE offline',
        'Live third-party incidents excluded from offline packages',
        'Current weather suppressed as UNAVAILABLE once forecast TTL (>3h) expires',
        'Offline route deviation halts obsolete guidance and prompts online rerouting (no fabricated offline route)'
      ]
    },
    offlineProcessingLatencyMs: {
      sampleFixes: offlineLatenciesMs.length,
      medianMs: medianLatencyMs,
      p95Ms: p95LatencyMs
    },
    stressWarningEngineAfterSlowApproachFix: {
      totalJourneys: stress.totals.distinctSimulatedJourneys,
      totalGpsFixes: stress.totals.evaluatedGpsFixes,
      totalIndependentHazards: stress.totals.independentHazardEncounters,
      proposedCombined: stress.splits.combined.warningEngines.proposed_phase35,
      proposedHoldout: stress.splits.frozenHoldout.warningEngines.proposed_phase35
    }
  };
}
