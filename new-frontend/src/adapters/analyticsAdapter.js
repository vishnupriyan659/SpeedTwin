/**
 * SpeedTwin Analytics Data & Integration Adapter
 *
 * Dual-mode frontend integration layer supporting:
 * 1. PREVIEW MODE (default in this workspace):
 *    Consumes verified local corridor bundles from previewDataAdapter.js
 *    (authentic OpenStreetMap centerlines + preliminary preview screening records).
 *    Clearly labels all outputs as Preliminary Preview Screening data.
 *
 * 2. BACKEND MODE (opt-in only when explicitly configured via VITE_SPEEDTWIN_API_BASE_URL):
 *    Prepared typed fetch helpers for the separate SpeedTwin MERN backend.
 *    NEVER automatically called from this workspace.
 *    NEVER silently falls back to preview data when a live request fails.
 *    NEVER sends highway names (e.g. "NH-332") where MongoDB ObjectIds are required.
 *
 * Data Integrity Commitments:
 * - Never fabricates missing values or converts null/unavailable metrics into 0.
 * - Never uses syntheticDemoSpeedKmh as observed operating speed or SpeedGuard evidence.
 * - Strictly separates benchmark exceedance from confirmed legal posted speed limit violation.
 * - Enforces SpeedGuard minimum 3 independent valid journeys before displaying V85 / compliance.
 * - Never assigns system-wide validation to an individual corridor; keeps Chennai validation separate.
 */

import * as turf from '@turf/turf';
import {
  CORRIDORS_CATALOG,
  DECISION_META,
  buildCorridorBundle,
  hasCachedBundle,
} from './previewDataAdapter.js';

export const ANALYTICS_DATA_MODES = {
  PREVIEW: 'preview',
  BACKEND: 'backend',
};

export const ANALYTICS_TABS = [
  { id: 'overview', label: 'Overview', shortLabel: 'Overview' },
  { id: 'speed', label: 'Speed Intelligence', shortLabel: 'Speed' },
  { id: 'risk', label: 'Risk Intelligence', shortLabel: 'Risk' },
  { id: 'roadaudit', label: 'RoadAudit', shortLabel: 'RoadAudit' },
  { id: 'speedguard', label: 'SpeedGuard', shortLabel: 'SpeedGuard' },
  { id: 'signaudit', label: 'SignAudit AI', shortLabel: 'SignAudit' },
  { id: 'nightsight', label: 'NightSight', shortLabel: 'NightSight' },
  { id: 'crashes', label: 'Crash Intelligence', shortLabel: 'Crashes' },
  { id: 'validation', label: 'Validation', shortLabel: 'Validation' },
];

export const SPEED_CONTEXT_FILTERS = [
  { id: 'all', label: 'All contexts' },
  { id: 'rural-highways', label: 'Rural highways' },
  { id: 'school-frontages', label: 'School frontages' },
  { id: 'village-approaches', label: 'Village approaches' },
  { id: 'junctions', label: 'Junctions' },
  { id: 'sharp-bends', label: 'Sharp bends' },
  { id: 'pedestrian-activity', label: 'Pedestrian activity zones' },
];

export const RISK_FILTER_OPTIONS = [
  { id: 'ALL', label: 'All categories' },
  { id: 'PRIORITY_REVIEW', label: 'Priority review' },
  { id: 'VERIFY_FIRST', label: 'Verify first' },
  { id: 'MONITOR', label: 'Monitor' },
  { id: 'CANNOT_ASSESS', label: 'Cannot assess' },
];

export const EXACT_EMPTY_MESSAGES = {
  CRASHES_UNAVAILABLE: 'No authorised historical crash records available for this corridor.',
  VALIDATION_UNAVAILABLE: 'Not evaluated — independent validation data required.',
  LIGHTING_DISCLAIMER: 'Missing lighting data does not indicate absence of lighting.',
};

/**
 * Verified external MERN backend endpoint contracts.
 * Prepared for future live connection; never auto-invoked in Preview Mode.
 */
export const BACKEND_ENDPOINT_CONTRACTS = {
  corridors: 'GET /api/corridors',
  corridorMapBundle: 'GET /api/corridors/:id/map-bundle',
  corridorSegments: 'GET /api/corridors/:id/segments',
  corridorZones: 'GET /api/corridors/:id/zones',
  segmentDetail: 'GET /api/segments/:id',
  commandCentre: 'GET /api/v9/command-centre?corridorId={id}',
  speedZones: 'GET /api/v9/speed/zones/:corridorId',
  ruralTrafficCoverage: 'GET /api/v9/speed/rural-traffic-coverage',
  speedGuardAnalytics: 'GET /api/v9/speedguard/analytics/:corridorId',
  nightSightContext: 'GET /api/v9/nightsight/context?lat=&lng=&timestamp=&corridorId=',
  crashes: 'GET /api/v9/crashes?corridorId={id}',
  systemValidation: 'GET /api/validation',
  chennaiSpeedValidation: 'GET /api/chennai/speed-validation',
};

const MONGO_OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

export function isValidMongoObjectId(id) {
  return typeof id === 'string' && MONGO_OBJECT_ID_RE.test(id.trim());
}

export function getConfiguredBackendBaseUrl() {
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SPEEDTWIN_API_BASE_URL) {
    return String(import.meta.env.VITE_SPEEDTWIN_API_BASE_URL).replace(/\/+$/, '');
  }
  return '';
}

export function isBackendConfigured() {
  return Boolean(getConfiguredBackendBaseUrl());
}

/**
 * Safe backend JSON fetcher.
 * Only operates when an explicit backend base URL is configured.
 * Never silently falls back to preview data on error.
 */
export async function fetchBackendJson(path, { requireObjectIdParam = null, signal } = {}) {
  const baseUrl = getConfiguredBackendBaseUrl();
  if (!baseUrl) {
    return {
      ok: false,
      mode: ANALYTICS_DATA_MODES.BACKEND,
      status: 0,
      error: 'No SpeedTwin MERN backend base URL is configured in this workspace.',
      data: null,
    };
  }
  if (requireObjectIdParam !== null && !isValidMongoObjectId(requireObjectIdParam)) {
    return {
      ok: false,
      mode: ANALYTICS_DATA_MODES.BACKEND,
      status: 400,
      error: `Invalid MongoDB corridor ObjectId "${requireObjectIdParam}". Highway codes cannot be passed as ObjectIds.`,
      data: null,
    };
  }
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        mode: ANALYTICS_DATA_MODES.BACKEND,
        status: res.status,
        error: `Backend endpoint returned HTTP ${res.status}.`,
        data: null,
      };
    }
    const data = await res.json();
    return { ok: true, mode: ANALYTICS_DATA_MODES.BACKEND, status: res.status, error: null, data };
  } catch (err) {
    return {
      ok: false,
      mode: ANALYTICS_DATA_MODES.BACKEND,
      status: 0,
      error: err?.message || 'Unable to reach configured SpeedTwin backend.',
      data: null,
    };
  }
}

/**
 * Prepared backend client stubs mirroring the verified MERN routes.
 * Never invoked automatically; available when switching to configured Backend Mode.
 */
export const backendAnalyticsClient = {
  fetchCorridors: (opts) => fetchBackendJson('/api/corridors', opts),
  fetchMapBundle: (objectId, opts) =>
    fetchBackendJson(`/api/corridors/${encodeURIComponent(objectId)}/map-bundle`, {
      ...opts,
      requireObjectIdParam: objectId,
    }),
  fetchSegments: (objectId, opts) =>
    fetchBackendJson(`/api/corridors/${encodeURIComponent(objectId)}/segments`, {
      ...opts,
      requireObjectIdParam: objectId,
    }),
  fetchZones: (objectId, opts) =>
    fetchBackendJson(`/api/corridors/${encodeURIComponent(objectId)}/zones`, {
      ...opts,
      requireObjectIdParam: objectId,
    }),
  fetchSegmentById: (segmentObjectId, opts) =>
    fetchBackendJson(`/api/segments/${encodeURIComponent(segmentObjectId)}`, {
      ...opts,
      requireObjectIdParam: segmentObjectId,
    }),
  fetchCommandCentre: (objectId, opts) =>
    fetchBackendJson(`/api/v9/command-centre?corridorId=${encodeURIComponent(objectId)}`, {
      ...opts,
      requireObjectIdParam: objectId,
    }),
  fetchSpeedZones: (objectId, opts) =>
    fetchBackendJson(`/api/v9/speed/zones/${encodeURIComponent(objectId)}`, {
      ...opts,
      requireObjectIdParam: objectId,
    }),
  fetchRuralTrafficCoverage: (opts) =>
    fetchBackendJson('/api/v9/speed/rural-traffic-coverage', opts),
  fetchSpeedGuardAnalytics: (objectId, opts) =>
    fetchBackendJson(`/api/v9/speedguard/analytics/${encodeURIComponent(objectId)}`, {
      ...opts,
      requireObjectIdParam: objectId,
    }),
  fetchNightSightContext: ({ lat, lng, timestamp, corridorId }, opts) => {
    const qs = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      timestamp: String(timestamp || new Date().toISOString()),
      corridorId: String(corridorId),
    });
    return fetchBackendJson(`/api/v9/nightsight/context?${qs.toString()}`, {
      ...opts,
      requireObjectIdParam: corridorId,
    });
  },
  fetchCrashes: (objectId, opts) =>
    fetchBackendJson(`/api/v9/crashes?corridorId=${encodeURIComponent(objectId)}`, {
      ...opts,
      requireObjectIdParam: objectId,
    }),
  fetchSystemValidation: (opts) => fetchBackendJson('/api/validation', opts),
  fetchChennaiSpeedValidation: (opts) => fetchBackendJson('/api/chennai/speed-validation', opts),
};

// ---------------- GEOMETRIC & ANALYTICAL COMPUTATIONS ----------------

function computeSegmentCurvatureDeg(coords) {
  if (!Array.isArray(coords) || coords.length < 3) return 0;
  let totalTurn = 0;
  let prevBearing = null;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const a = coords[i];
    const b = coords[i + 1];
    if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue;
    const bearing = turf.bearing(turf.point(a), turf.point(b));
    if (prevBearing !== null) {
      let diff = Math.abs(bearing - prevBearing);
      if (diff > 180) diff = 360 - diff;
      totalTurn += diff;
    }
    prevBearing = bearing;
  }
  return Number(totalTurn.toFixed(1));
}

function deriveContextCategories(segment, curvatureDeg, nearbyLandmarks) {
  const ctx = (segment.roadContext || '').toLowerCase();
  const tags = new Set();

  if (
    ctx.includes('open rural') ||
    ctx.includes('rural highway') ||
    ctx.includes('agricultural') ||
    ctx.includes('bridge') ||
    ctx.includes('highway')
  ) {
    tags.add('rural-highways');
  }
  if (ctx.includes('school') || nearbyLandmarks.some((lm) => lm.type === 'school')) {
    tags.add('school-frontages');
  }
  if (
    ctx.includes('village') ||
    ctx.includes('ribbon') ||
    ctx.includes('settlement') ||
    ctx.includes('bazaar')
  ) {
    tags.add('village-approaches');
  }
  if (
    ctx.includes('junction') ||
    ctx.includes('crossroad') ||
    ctx.includes('access') ||
    nearbyLandmarks.some((lm) => lm.type === 'junction')
  ) {
    tags.add('junctions');
  }
  if (ctx.includes('curve') || ctx.includes('bend') || curvatureDeg >= 18) {
    tags.add('sharp-bends');
  }
  if (
    ctx.includes('pedestrian') ||
    ctx.includes('crossing') ||
    ctx.includes('bus') ||
    ctx.includes('market') ||
    ctx.includes('school') ||
    ctx.includes('hospital') ||
    nearbyLandmarks.some((lm) => lm.type === 'crossing' || lm.type === 'bus_stop')
  ) {
    tags.add('pedestrian-activity');
  }

  return Array.from(tags);
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function round1(val) {
  return Number(val.toFixed(1));
}

/**
 * Normalises a SpeedGuard payload from either Preview Mode or live backend,
 * strictly enforcing the >= 3 independent valid journeys rule.
 */
export function normalizeSpeedGuardPayload(rawPayload, mode = ANALYTICS_DATA_MODES.PREVIEW) {
  const minRequiredJourneys = 3;
  if (!rawPayload || mode === ANALYTICS_DATA_MODES.PREVIEW) {
    return {
      mode,
      sourceLabel:
        mode === ANALYTICS_DATA_MODES.PREVIEW
          ? 'Preview Mode · No Live SpeedGuard Journeys'
          : 'Live SpeedGuard Telemetry',
      minRequiredJourneys,
      independentJourneyCount: 0,
      sufficientCoverage: false,
      participatingSampleDisclosure:
        'SpeedGuard volunteer GPS telemetry reflects participating driver journeys rather than a full-traffic census. Synthetic Demo Drive runs are strictly excluded.',
      observedSummary: null,
      recurringExceedanceLocations: [],
      segmentCompliance: [],
      beforeAfterComparison: null,
    };
  }

  const journeyCount = Number(
    rawPayload.independentJourneyCount ?? rawPayload.journeyCount ?? rawPayload.validJourneys ?? 0
  );
  const sufficient =
    Boolean(rawPayload.sufficientCoverage) && Number.isFinite(journeyCount) && journeyCount >= minRequiredJourneys;

  return {
    mode,
    sourceLabel: 'Live SpeedGuard Telemetry',
    minRequiredJourneys,
    independentJourneyCount: Number.isFinite(journeyCount) ? journeyCount : 0,
    sufficientCoverage: sufficient,
    participatingSampleDisclosure:
      'SpeedGuard volunteer GPS telemetry reflects participating driver journeys rather than a full-traffic census. Synthetic Demo Drive runs are strictly excluded.',
    // Strictly suppress observed V85 and compliance percentages when coverage < 3 journeys
    observedSummary: sufficient ? rawPayload.observedSummary || null : null,
    recurringExceedanceLocations: sufficient
      ? rawPayload.recurringExceedanceLocations || []
      : [],
    segmentCompliance: sufficient ? rawPayload.segmentCompliance || [] : [],
    beforeAfterComparison: sufficient ? rawPayload.beforeAfterComparison || null : null,
  };
}

/**
 * Builds the complete, normalised Analytics dataset for a corridor in Preview Mode.
 * Memoised per corridorId for instant switching and zero recomputation overhead.
 */
const analyticsCache = new Map();

export function buildCorridorAnalytics(corridorId, externalBundle = null) {
  let bundle = null;
  if (externalBundle && (!corridorId || externalBundle.corridor?.id === corridorId)) {
    bundle = externalBundle;
  } else if (hasCachedBundle(corridorId)) {
    bundle = buildCorridorBundle(corridorId);
  } else {
    const safeId = CORRIDORS_CATALOG.some((c) => c.id === corridorId)
      ? corridorId
      : CORRIDORS_CATALOG[0].id;
    bundle = buildCorridorBundle(safeId);
  }

  const cacheKey = `${bundle.corridor.id}:${bundle.isPreviewScreeningData ? 'preview' : 'live'}:${bundle.segments.length}`;
  if (analyticsCache.has(cacheKey)) {
    return analyticsCache.get(cacheKey);
  }

  const landmarks = bundle.landmarks || [];

  // 1. Enrich every segment strictly from existing geometry & preview screening fields
  const segments = bundle.segments.map((seg) => {
    const midKm = Number(((seg.startKm + seg.endKm) / 2).toFixed(3));
    const curvatureDeg = computeSegmentCurvatureDeg(seg.coordinates);
    const isSharpCurve = curvatureDeg >= 18;

    const nearbyLandmarks = landmarks.filter(
      (lm) => Math.abs(lm.segmentNumber - seg.segmentNumber) <= 2
    );
    const contextCategories = deriveContextCategories(seg, curvatureDeg, nearbyLandmarks);

    // Strictly use operatingSpeedKmh (NEVER syntheticDemoSpeedKmh)
    const opSpeed = isFiniteNumber(seg.operatingSpeedKmh) ? seg.operatingSpeedKmh : null;
    const benchSpeed = isFiniteNumber(seg.preliminaryBenchmarkKmh)
      ? seg.preliminaryBenchmarkKmh
      : null;
    const postedLimit = isFiniteNumber(seg.recordedPostedLimitKmh)
      ? seg.recordedPostedLimitKmh
      : null;

    const benchmarkDifferentialKmh =
      opSpeed !== null && benchSpeed !== null ? round1(opSpeed - benchSpeed) : null;
    const exceedsBenchmark =
      benchmarkDifferentialKmh !== null && benchmarkDifferentialKmh > 0;

    // Confirmed legal posted speed limit exceedance (strictly distinct from benchmark exceedance!)
    const legalLimitDifferentialKmh =
      opSpeed !== null && postedLimit !== null ? round1(opSpeed - postedLimit) : null;
    const exceedsConfirmedPostedLimit =
      legalLimitDifferentialKmh !== null && legalLimitDifferentialKmh > 0;

    // Band for Recharts Area highlight ONLY when operating speed exceeds preliminary benchmark
    const exceedanceBand = exceedsBenchmark ? [benchSpeed, opSpeed] : null;

    // Screening-based night attention indicator (NOT measured lighting or weather!)
    const hasHighVru = isFiniteNumber(seg.vruRisk) && seg.vruRisk >= 65;
    const hasUnverifiedFrontage =
      (contextCategories.includes('school-frontages') ||
        contextCategories.includes('village-approaches') ||
        contextCategories.includes('pedestrian-activity') ||
        contextCategories.includes('junctions')) &&
      postedLimit === null;
    const nightAttentionCandidate = Boolean(
      seg.decision === 'PRIORITY_REVIEW' ||
        hasHighVru ||
        hasUnverifiedFrontage ||
        (isSharpCurve && (benchSpeed === null || exceedsBenchmark))
    );
    const nightAttentionReasons = [];
    if (hasHighVru) nightAttentionReasons.push(`Elevated VRU screening exposure (${seg.vruRisk}/100)`);
    if (isSharpCurve) nightAttentionReasons.push(`Horizontal curvature ${curvatureDeg}°`);
    if (hasUnverifiedFrontage) nightAttentionReasons.push('Active frontage without confirmed posted speed limit');
    if (exceedsBenchmark) {
      nightAttentionReasons.push(
        `Operating speed +${benchmarkDifferentialKmh} km/h above preliminary benchmark`
      );
    }

    const ci = seg.uncertaintyBreakdown?.confidenceIntervalKmh || null;

    return {
      ...seg,
      midKm,
      curvatureDeg,
      isSharpCurve,
      nearbyLandmarks,
      contextCategories,
      benchmarkDifferentialKmh,
      exceedsBenchmark,
      legalLimitDifferentialKmh,
      exceedsConfirmedPostedLimit,
      exceedanceBand,
      nightAttentionCandidate,
      nightAttentionReasons,
      confidenceIntervalKmh: ci,
    };
  });

  // 2. Exact sample-based summary statistics (never converting null -> 0)
  const totalSegments = segments.length;
  const decisionCounts = {
    PRIORITY_REVIEW: 0,
    VERIFY_FIRST: 0,
    MONITOR: 0,
    CANNOT_ASSESS: 0,
  };

  let evidenceSum = 0;
  let evidenceCount = 0;

  let opSum = 0;
  let opCount = 0;
  let opMin = Infinity;
  let opMax = -Infinity;

  let benchSum = 0;
  let benchCount = 0;
  let benchMin = Infinity;
  let benchMax = -Infinity;

  let postedSum = 0;
  let postedCount = 0;

  let diffSum = 0;
  let diffCount = 0;
  let diffMax = -Infinity;
  let benchmarkExceedanceCount = 0;

  let legalComparableCount = 0;
  let legalExceedanceCount = 0;

  let vruSum = 0;
  let vruCount = 0;
  let openHwSum = 0;
  let openHwCount = 0;
  let priorityScoreSum = 0;
  let priorityScoreCount = 0;

  let uncertaintySum = 0;
  let uncertaintyCount = 0;
  let uncertaintyMin = Infinity;
  let uncertaintyMax = -Infinity;

  segments.forEach((s) => {
    if (decisionCounts[s.decision] !== undefined) {
      decisionCounts[s.decision] += 1;
    }
    if (isFiniteNumber(s.evidenceCompletenessPct)) {
      evidenceSum += s.evidenceCompletenessPct;
      evidenceCount += 1;
    }
    if (isFiniteNumber(s.operatingSpeedKmh)) {
      opSum += s.operatingSpeedKmh;
      opCount += 1;
      if (s.operatingSpeedKmh < opMin) opMin = s.operatingSpeedKmh;
      if (s.operatingSpeedKmh > opMax) opMax = s.operatingSpeedKmh;
    }
    if (isFiniteNumber(s.preliminaryBenchmarkKmh)) {
      benchSum += s.preliminaryBenchmarkKmh;
      benchCount += 1;
      if (s.preliminaryBenchmarkKmh < benchMin) benchMin = s.preliminaryBenchmarkKmh;
      if (s.preliminaryBenchmarkKmh > benchMax) benchMax = s.preliminaryBenchmarkKmh;
    }
    if (isFiniteNumber(s.recordedPostedLimitKmh)) {
      postedSum += s.recordedPostedLimitKmh;
      postedCount += 1;
    }
    if (s.benchmarkDifferentialKmh !== null) {
      diffSum += s.benchmarkDifferentialKmh;
      diffCount += 1;
      if (s.benchmarkDifferentialKmh > diffMax) diffMax = s.benchmarkDifferentialKmh;
      if (s.exceedsBenchmark) benchmarkExceedanceCount += 1;
    }
    if (s.legalLimitDifferentialKmh !== null) {
      legalComparableCount += 1;
      if (s.exceedsConfirmedPostedLimit) legalExceedanceCount += 1;
    }
    if (isFiniteNumber(s.vruRisk)) {
      vruSum += s.vruRisk;
      vruCount += 1;
    }
    if (isFiniteNumber(s.openHighwayRisk)) {
      openHwSum += s.openHighwayRisk;
      openHwCount += 1;
    }
    if (isFiniteNumber(s.priorityScore)) {
      priorityScoreSum += s.priorityScore;
      priorityScoreCount += 1;
    }
    if (isFiniteNumber(s.uncertaintySpreadKmh)) {
      uncertaintySum += s.uncertaintySpreadKmh;
      uncertaintyCount += 1;
      if (s.uncertaintySpreadKmh < uncertaintyMin) uncertaintyMin = s.uncertaintySpreadKmh;
      if (s.uncertaintySpreadKmh > uncertaintyMax) uncertaintyMax = s.uncertaintySpreadKmh;
    }
  });

  const missingPostedLimitCount = totalSegments - postedCount;
  const postedCoveragePct =
    totalSegments > 0 ? Math.round((postedCount / totalSegments) * 100) : 0;

  const summary = {
    totalDistanceKm: bundle.corridor.lengthKm,
    segmentCount: totalSegments,
    decisionCounts,
    avgEvidenceCompletenessPct:
      evidenceCount > 0 ? Math.round(evidenceSum / evidenceCount) : null,
    evidenceSampleCount: evidenceCount,
    avgOperatingSpeedKmh: opCount > 0 ? round1(opSum / opCount) : null,
    operatingSpeedRangeKmh: opCount > 0 ? [opMin, opMax] : null,
    operatingSpeedSampleCount: opCount,
    avgPreliminaryBenchmarkKmh: benchCount > 0 ? round1(benchSum / benchCount) : null,
    benchmarkRangeKmh: benchCount > 0 ? [benchMin, benchMax] : null,
    benchmarkSampleCount: benchCount,
    avgBenchmarkDifferentialKmh: diffCount > 0 ? round1(diffSum / diffCount) : null,
    maxBenchmarkDifferentialKmh: diffCount > 0 ? diffMax : null,
    comparableBenchmarkCount: diffCount,
    benchmarkExceedanceCount,
    verifiedPostedLimitCount: postedCount,
    missingPostedLimitCount,
    postedLimitCoveragePct: postedCoveragePct,
    avgPostedLimitKmh: postedCount > 0 ? round1(postedSum / postedCount) : null,
    legalComparableCount,
    confirmedLegalExceedanceCount: legalExceedanceCount,
    avgVruRisk: vruCount > 0 ? round1(vruSum / vruCount) : null,
    vruSampleCount: vruCount,
    avgOpenHighwayRisk: openHwCount > 0 ? round1(openHwSum / openHwCount) : null,
    openHighwaySampleCount: openHwCount,
    avgPriorityScore: priorityScoreCount > 0 ? round1(priorityScoreSum / priorityScoreCount) : null,
    assessedCount: priorityScoreCount,
    avgUncertaintySpreadKmh:
      uncertaintyCount > 0 ? round1(uncertaintySum / uncertaintyCount) : null,
    uncertaintyRangeKmh:
      uncertaintyCount > 0 ? [uncertaintyMin, uncertaintyMax] : null,
    uncertaintySampleCount: uncertaintyCount,
    sharpCurveCount: segments.filter((s) => s.isSharpCurve).length,
  };

  // 3. Speed Differential Histogram (strictly over comparable segments + explicit Unavailable bucket)
  const diffBuckets = [
    { id: 'below-0', label: '≤ 0 km/h', range: 'At or below benchmark', count: 0, tone: 'normal' },
    { id: '1-5', label: '+1 to +5', range: 'Mild exceedance', count: 0, tone: 'caution' },
    { id: '6-10', label: '+6 to +10', range: 'Moderate exceedance', count: 0, tone: 'elevated' },
    { id: '11-15', label: '+11 to +15', range: 'High exceedance', count: 0, tone: 'high' },
    { id: 'over-15', label: '> +15', range: 'Severe exceedance', count: 0, tone: 'severe' },
    { id: 'unavailable', label: 'Unavailable', range: 'Missing speed or benchmark', count: 0, tone: 'muted' },
  ];

  segments.forEach((s) => {
    const d = s.benchmarkDifferentialKmh;
    if (d === null) {
      diffBuckets[5].count += 1;
    } else if (d <= 0) {
      diffBuckets[0].count += 1;
    } else if (d <= 5) {
      diffBuckets[1].count += 1;
    } else if (d <= 10) {
      diffBuckets[2].count += 1;
    } else if (d <= 15) {
      diffBuckets[3].count += 1;
    } else {
      diffBuckets[4].count += 1;
    }
  });

  // 4. Evidence Completeness Distribution
  const evidenceBuckets = [
    { id: 'strong', label: '75–100%', subtitle: 'Strong screening base', count: 0, color: '#35E5AA' },
    { id: 'moderate', label: '55–74%', subtitle: 'Partial verification', count: 0, color: '#FFB547' },
    { id: 'limited', label: '< 55%', subtitle: 'Field survey required', count: 0, color: '#FF4D61' },
  ];
  segments.forEach((s) => {
    if (s.evidenceCompletenessPct >= 75) evidenceBuckets[0].count += 1;
    else if (s.evidenceCompletenessPct >= 55) evidenceBuckets[1].count += 1;
    else evidenceBuckets[2].count += 1;
  });

  // 5. Road Context Comparisons (exact sample sizes, never averaging unweighted percentages)
  const contextMap = new Map();
  segments.forEach((s) => {
    const key = s.roadContext || 'Unclassified';
    if (!contextMap.has(key)) {
      contextMap.set(key, {
        roadContext: key,
        segmentCount: 0,
        opSum: 0,
        opCount: 0,
        benchSum: 0,
        benchCount: 0,
        diffSum: 0,
        diffCount: 0,
        exceedanceCount: 0,
        postedVerifiedCount: 0,
        priorityCount: 0,
        evidenceSum: 0,
      });
    }
    const g = contextMap.get(key);
    g.segmentCount += 1;
    g.evidenceSum += s.evidenceCompletenessPct || 0;
    if (s.decision === 'PRIORITY_REVIEW') g.priorityCount += 1;
    if (isFiniteNumber(s.recordedPostedLimitKmh)) g.postedVerifiedCount += 1;
    if (isFiniteNumber(s.operatingSpeedKmh)) {
      g.opSum += s.operatingSpeedKmh;
      g.opCount += 1;
    }
    if (isFiniteNumber(s.preliminaryBenchmarkKmh)) {
      g.benchSum += s.preliminaryBenchmarkKmh;
      g.benchCount += 1;
    }
    if (s.benchmarkDifferentialKmh !== null) {
      g.diffSum += s.benchmarkDifferentialKmh;
      g.diffCount += 1;
      if (s.exceedsBenchmark) g.exceedanceCount += 1;
    }
  });

  const roadContextComparisons = Array.from(contextMap.values())
    .map((g) => ({
      roadContext: g.roadContext,
      segmentCount: g.segmentCount,
      avgOperatingSpeedKmh: g.opCount > 0 ? round1(g.opSum / g.opCount) : null,
      avgBenchmarkKmh: g.benchCount > 0 ? round1(g.benchSum / g.benchCount) : null,
      avgDifferentialKmh: g.diffCount > 0 ? round1(g.diffSum / g.diffCount) : null,
      comparableCount: g.diffCount,
      exceedanceCount: g.exceedanceCount,
      postedVerifiedCount: g.postedVerifiedCount,
      priorityCount: g.priorityCount,
      avgEvidencePct: Math.round(g.evidenceSum / Math.max(1, g.segmentCount)),
    }))
    .sort((a, b) => (b.avgDifferentialKmh ?? -999) - (a.avgDifferentialKmh ?? -999));

  // 6. Corridor Speed Consistency & Segment-to-Segment Transitions
  const speedTransitions = [];
  for (let i = 1; i < segments.length; i += 1) {
    const prev = segments[i - 1];
    const curr = segments[i];
    const opStep =
      isFiniteNumber(prev.operatingSpeedKmh) && isFiniteNumber(curr.operatingSpeedKmh)
        ? round1(curr.operatingSpeedKmh - prev.operatingSpeedKmh)
        : null;
    const benchStep =
      isFiniteNumber(prev.preliminaryBenchmarkKmh) &&
      isFiniteNumber(curr.preliminaryBenchmarkKmh)
        ? round1(curr.preliminaryBenchmarkKmh - prev.preliminaryBenchmarkKmh)
        : null;
    if (
      (benchStep !== null && Math.abs(benchStep) >= 15) ||
      (opStep !== null && Math.abs(opStep) >= 12)
    ) {
      speedTransitions.push({
        id: `${prev.id}-${curr.id}`,
        fromSegmentNumber: prev.segmentNumber,
        toSegmentNumber: curr.segmentNumber,
        segmentId: curr.id,
        chainageKm: curr.startKm,
        fromContext: prev.roadContext,
        toContext: curr.roadContext,
        benchmarkDeltaKmh: benchStep,
        operatingDeltaKmh: opStep,
      });
    }
  }

  // 7. Continuous Safety Zones summary from existing preview safetyZones
  const safetyZoneSummaries = (bundle.safetyZones || []).map((z) => {
    const zSegs = segments.filter((s) => s.safetyZoneId === z.id);
    const zOp = zSegs.filter((s) => isFiniteNumber(s.operatingSpeedKmh));
    const zBench = zSegs.filter((s) => isFiniteNumber(s.preliminaryBenchmarkKmh));
    return {
      ...z,
      segmentCount: zSegs.length,
      avgOperatingSpeedKmh:
        zOp.length > 0
          ? round1(zOp.reduce((acc, s) => acc + s.operatingSpeedKmh, 0) / zOp.length)
          : null,
      avgBenchmarkKmh:
        zBench.length > 0
          ? round1(zBench.reduce((acc, s) => acc + s.preliminaryBenchmarkKmh, 0) / zBench.length)
          : null,
      exceedanceCount: zSegs.filter((s) => s.exceedsBenchmark).length,
      firstSegmentId: zSegs[0]?.id || null,
    };
  });

  // 8. Risk Contributors Aggregation across assessed segments
  const factorMap = new Map();
  segments.forEach((s) => {
    (s.riskContributors || []).forEach((rc) => {
      if (!rc?.factor) return;
      const prev = factorMap.get(rc.factor) || {
        factor: rc.factor,
        occurrences: 0,
        highSeverityCount: 0,
        weightSum: 0,
        sampleSegmentId: s.id,
      };
      prev.occurrences += 1;
      if (rc.severity === 'high') prev.highSeverityCount += 1;
      prev.weightSum += rc.weight || 0;
      factorMap.set(rc.factor, prev);
    });
  });

  const riskFactorSummary = Array.from(factorMap.values())
    .map((f) => ({
      factor: f.factor,
      occurrences: f.occurrences,
      highSeverityCount: f.highSeverityCount,
      avgWeightPct: Math.round((f.weightSum / Math.max(1, f.occurrences)) * 100),
      sampleSegmentId: f.sampleSegmentId,
    }))
    .sort((a, b) => b.occurrences - a.occurrences)
    .slice(0, 8);

  // 9. Evidence vs Screening Risk Scatter Data (excludes CANNOT_ASSESS with null score — never plots null as 0!)
  const scatterPoints = segments
    .filter((s) => isFiniteNumber(s.priorityScore) && isFiniteNumber(s.evidenceCompletenessPct))
    .map((s) => ({
      id: s.id,
      segmentNumber: s.segmentNumber,
      chainageLabel: `${s.startKm.toFixed(2)}–${s.endKm.toFixed(2)} km`,
      roadContext: s.roadContext,
      decision: s.decision,
      decisionLabel: DECISION_META[s.decision]?.label || s.decision,
      color: DECISION_META[s.decision]?.color || '#A3AAB8',
      evidenceCompletenessPct: s.evidenceCompletenessPct,
      priorityScore: s.priorityScore,
      vruRisk: s.vruRisk,
      openHighwayRisk: s.openHighwayRisk,
      benchmarkDifferentialKmh: s.benchmarkDifferentialKmh,
    }));

  // 10. Highest-Priority Review Queue (sorted by priorityScore desc, then benchmarkDifferential desc)
  const priorityQueue = [...segments]
    .filter((s) => s.decision === 'PRIORITY_REVIEW' || s.decision === 'VERIFY_FIRST')
    .sort((a, b) => {
      const decOrder = { PRIORITY_REVIEW: 0, VERIFY_FIRST: 1 };
      const dDiff = (decOrder[a.decision] ?? 2) - (decOrder[b.decision] ?? 2);
      if (dDiff !== 0) return dDiff;
      const pDiff = (b.priorityScore ?? -1) - (a.priorityScore ?? -1);
      if (pDiff !== 0) return pDiff;
      return (b.benchmarkDifferentialKmh ?? -999) - (a.benchmarkDifferentialKmh ?? -999);
    });

  // 11. Benchmark Exceedance Locations (sorted descending by exceedance magnitude)
  const exceedanceLocations = segments
    .filter((s) => s.exceedsBenchmark)
    .sort((a, b) => (b.benchmarkDifferentialKmh ?? 0) - (a.benchmarkDifferentialKmh ?? 0));

  // 12. Dynamically Derived Factual Engineering Insights (clickable)
  const insights = [];
  if (summary.benchmarkExceedanceCount > 0) {
    insights.push({
      id: 'insight-benchmark-exceedance',
      tone: 'elevated',
      statement: `${summary.benchmarkExceedanceCount} of ${summary.comparableBenchmarkCount} comparable segments exceed their preliminary speed benchmark.`,
      detail:
        summary.maxBenchmarkDifferentialKmh !== null
          ? `Peak differential reaches +${summary.maxBenchmarkDifferentialKmh} km/h above preliminary benchmark (not a legal speed limit finding where signage is unverified).`
          : 'Inspect operating speed vs benchmark alignment in Speed Intelligence.',
      targetTab: 'speed',
      actionLabel: 'Open Speed Intelligence',
      segmentId: exceedanceLocations[0]?.id || null,
    });
  }
  if (summary.decisionCounts.PRIORITY_REVIEW > 0) {
    insights.push({
      id: 'insight-priority-review',
      tone: 'high',
      statement: `${summary.decisionCounts.PRIORITY_REVIEW} priority segments require engineering review.`,
      detail: `${summary.decisionCounts.VERIFY_FIRST} additional segments require field verification before final benchmark assignment.`,
      targetTab: 'risk',
      actionLabel: 'Inspect Risk Queue',
      riskFilter: 'PRIORITY_REVIEW',
      segmentId: priorityQueue[0]?.id || null,
    });
  }
  if (summary.missingPostedLimitCount > 0) {
    insights.push({
      id: 'insight-missing-posted',
      tone: 'caution',
      statement: `${summary.missingPostedLimitCount} of ${summary.segmentCount} segments lack confirmed posted speed limits (${100 - summary.postedLimitCoveragePct}% unverified).`,
      detail:
        summary.confirmedLegalExceedanceCount > 0
          ? `Among the ${summary.legalComparableCount} segments with confirmed signage and speed samples, ${summary.confirmedLegalExceedanceCount} exceed the verified posted limit.`
          : 'Field signage inventory is needed before legal speed limit compliance can be evaluated corridor-wide.',
      targetTab: 'speed',
      actionLabel: 'Review Posted Limit Coverage',
    });
  }
  if (summary.decisionCounts.CANNOT_ASSESS > 0) {
    insights.push({
      id: 'insight-unassessed',
      tone: 'muted',
      statement: `${summary.decisionCounts.CANNOT_ASSESS} segments cannot be assessed due to incomplete evidence.`,
      detail: 'Incomplete evidence is excluded from risk scoring and is never interpreted as low risk.',
      targetTab: 'risk',
      actionLabel: 'View Evidence Gaps',
      riskFilter: 'CANNOT_ASSESS',
    });
  }

  // 13. Uncertainty Spread Buckets (derived from genuine preview segment uncertaintySpreadKmh)
  const uncertaintyBuckets = [
    { label: '±4–6 km/h', min: 0, max: 6, count: 0 },
    { label: '±7–9 km/h', min: 7, max: 9, count: 0 },
    { label: '±10–12 km/h', min: 10, max: 12, count: 0 },
    { label: '±13+ km/h', min: 13, max: 999, count: 0 },
  ];
  segments.forEach((s) => {
    if (!isFiniteNumber(s.uncertaintySpreadKmh)) return;
    const b = uncertaintyBuckets.find(
      (u) => s.uncertaintySpreadKmh >= u.min && s.uncertaintySpreadKmh <= u.max
    );
    if (b) b.count += 1;
  });

  // 14. NightSight candidate stretches (from existing geometric & VRU screening only)
  const nightAttentionSegments = segments
    .filter((s) => s.nightAttentionCandidate)
    .sort((a, b) => (b.vruRisk ?? -1) - (a.vruRisk ?? -1));

  const isLive = bundle.isPreviewScreeningData === false;
  const analyticsBundle = {
    mode: isLive ? ANALYTICS_DATA_MODES.BACKEND : ANALYTICS_DATA_MODES.PREVIEW,
    isPreviewScreeningData: !isLive,
    dataSourceLabel: isLive
      ? 'Connected SpeedTwin MERN Backend · MongoDB'
      : 'Preview Mode · Preliminary Screening',
    corridor: bundle.corridor,
    bundle,
    segments,
    landmarks,
    summary,
    diffBuckets,
    evidenceBuckets,
    roadContextComparisons,
    speedTransitions,
    safetyZoneSummaries,
    riskFactorSummary,
    scatterPoints,
    priorityQueue,
    exceedanceLocations,
    insights,
    speedGuard: normalizeSpeedGuardPayload(null, ANALYTICS_DATA_MODES.PREVIEW),
    nightSight: {
      mode: ANALYTICS_DATA_MODES.PREVIEW,
      liveTelemetryAvailable: false,
      endpointContract: BACKEND_ENDPOINT_CONTRACTS.nightSightContext,
      candidateSegments: nightAttentionSegments,
      lightingDisclaimer: EXACT_EMPTY_MESSAGES.LIGHTING_DISCLAIMER,
      unavailableTelemetry: [
        {
          id: 'solar-context',
          label: 'Live Solar & Twilight Phase',
          status: 'Unavailable in Preview Mode',
          detail: 'Requires backend /api/v9/nightsight/context solar position calculation.',
        },
        {
          id: 'weather-visibility',
          label: 'Live Weather & Visibility',
          status: 'Unavailable in Preview Mode',
          detail: 'No real-time meteorological or fog/rain visibility feed connected.',
        },
        {
          id: 'lighting-inventory',
          label: 'Street Lighting Inventory',
          status: 'Not surveyed',
          detail: EXACT_EMPTY_MESSAGES.LIGHTING_DISCLAIMER,
        },
        {
          id: 'road-markings',
          label: 'Road Markings & Reflectivity',
          status: 'Not surveyed',
          detail: 'Retroreflectivity, cat-eye studs, and edge-line condition require field audit.',
        },
        {
          id: 'night-score',
          label: 'Measured Night Attention Score',
          status: 'Unavailable in Preview Mode',
          detail: 'Composite night score is computed server-side once lighting & night speed samples exist.',
        },
      ],
    },
    crashes: {
      mode: ANALYTICS_DATA_MODES.PREVIEW,
      endpointContract: BACKEND_ENDPOINT_CONTRACTS.crashes,
      maxRecordsCap: 200,
      records: [],
      emptyMessage: EXACT_EMPTY_MESSAGES.CRASHES_UNAVAILABLE,
      methodologicalNote:
        'Historical crash correspondence serves strictly as retrospective supporting evidence and never constitutes proof of future accident prediction. Authorised crash records are maintained separately from live traffic incidents, congestion feeds, user reports, and synthetic demos.',
    },
    validation: {
      mode: ANALYTICS_DATA_MODES.PREVIEW,
      systemValidationContract: BACKEND_ENDPOINT_CONTRACTS.systemValidation,
      chennaiValidationContract: BACKEND_ENDPOINT_CONTRACTS.chennaiSpeedValidation,
      systemWideStatusMessage: EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE,
      chennaiStatusMessage: EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE,
      corridorScopeNote:
        'System-wide validation outcomes (/api/validation) apply across the evaluated benchmark pool and are never assigned to an individual corridor. Chennai urban speed validation (/api/chennai/speed-validation) is tracked independently.',
      completenessDisclaimer:
        'Evidence completeness measures availability of corridor screening inputs and is never equivalent to statistical model prediction accuracy.',
      uncertaintyBuckets,
    },
  };

  analyticsCache.set(cacheKey, analyticsBundle);
  return analyticsBundle;
}

/**
 * Filter helper shared across Overview, Speed Intelligence, and Risk Intelligence.
 */
export function filterAnalyticsSegments(segments, { contextFilter = 'all', riskFilter = 'ALL' }) {
  return segments.filter((s) => {
    if (riskFilter !== 'ALL' && s.decision !== riskFilter) return false;
    if (contextFilter !== 'all' && !s.contextCategories.includes(contextFilter)) return false;
    return true;
  });
}
