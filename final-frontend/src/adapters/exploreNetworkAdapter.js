/**
 * SpeedTwin Explore Network Intelligence Adapter
 *
 * Clean frontend integration layer for the Corridor Explorer workspace.
 * Consumes ONLY verified existing corridor bundles from previewDataAdapter.js
 * (authentic OpenStreetMap centerlines for NH-332 & SH-58 with preview screening
 * records) and computes genuine network statistics, OSM geometric curvature,
 * categorised fuzzy search, rural safety discovery indexes, and normalised
 * corridor comparison metrics.
 *
 * Honesty & Provenance Contract:
 * - No backend API server (corridorPipelineService, safetyZoneService,
 *   verificationService, validationService, interventionService, Chennai urban
 *   pilot APIs, or MongoDB) is present in this frontend workspace.
 * - Missing/unavailable datasets (Chennai pilot, district boundary polygons,
 *   traffic signals, speed breakers, roundabouts, live traffic, reported
 *   incidents, and new corridor creation) are explicitly reported as unavailable
 *   and never fabricated or represented as zero risk.
 */

import * as turf from '@turf/turf';
import {
  CORRIDORS_CATALOG,
  DECISION_META,
  buildCorridorBundle,
  previewDataAdapter,
} from './previewDataAdapter.js';
import { isBackendConfigured } from '../services/speedtwinApiClient.js';

export const TAMIL_NADU_VIEW = {
  center: [78.72, 11.18],
  zoom: 6.75,
  pitch: 0,
  bearing: 0,
  bounds: [
    [76.22, 8.07],
    [80.35, 13.56],
  ],
};

export const DATA_PROVENANCE_MANIFEST = {
  backendConnected: false,
  geometry: {
    status: 'authentic',
    label: 'Authentic OSM Centerlines',
    detail: 'OpenStreetMap highway centerlines (NH-332 & SH-58) sliced via Turf.js.',
  },
  screening: {
    status: 'preliminary',
    label: 'Preliminary Preview Screening',
    detail: 'Illustrative triage metrics pending live MERN backend & field survey sync.',
  },
  imagery: {
    status: 'live',
    label: 'Live Vector & Satellite Providers',
    detail: 'OpenFreeMap daytime vector tiles & verified MapTiler / Esri satellite imagery.',
  },
  unavailableModules: [
    {
      id: 'chennai-pilot',
      label: 'Chennai Urban Pilot',
      reason: 'Chennai city pilot API & corridor dataset are not present in this workspace.',
    },
    {
      id: 'corridor-pipeline',
      label: 'New Corridor Onboarding Pipeline',
      reason: 'Requires backend corridorPipelineService, validationService & MongoDB persistence.',
    },
    {
      id: 'district-boundaries',
      label: 'Official District Boundary Polygons',
      reason: 'Administrative boundary GeoJSON service is not connected.',
    },
    {
      id: 'live-traffic-incidents',
      label: 'Live Traffic & Reported Incidents',
      reason: 'Traffic telemetry and incident feed services are not connected.',
    },
    {
      id: 'micro-furniture',
      label: 'Traffic Signals, Speed Breakers & Roundabouts',
      reason: 'Road furniture inventory requires field survey / OSM Overpass backend sync.',
    },
  ],
};

export const DEFAULT_EXPLORE_LAYERS = {
  // Safety assessment layers (supported)
  priorityReview: true,
  verifyFirst: true,
  monitor: true,
  unassessed: true,
  // Infrastructure layers (supported in dataset)
  schools: true,
  hospitals: true,
  pedestrianCrossings: true,
  busStops: true,
  junctions: true,
  // Infrastructure layers (unavailable — kept false & disclosed honestly)
  trafficSignals: false,
  speedBreakers: false,
  roundabouts: false,
  // Road intelligence layers (supported)
  postedLimits: false,
  preliminaryBenchmarks: false,
  sharpCurves: true,
  // Road intelligence layers (unavailable — kept false & disclosed honestly)
  trafficConditions: false,
  reportedIncidents: false,
};

export const SUPPORTED_LAYER_KEYS = [
  'priorityReview',
  'verifyFirst',
  'monitor',
  'unassessed',
  'schools',
  'hospitals',
  'pedestrianCrossings',
  'busStops',
  'junctions',
  'postedLimits',
  'preliminaryBenchmarks',
  'sharpCurves',
];

export const RURAL_DISCOVERY_PRESETS = [
  {
    id: 'all',
    label: 'All rural signals',
    shortLabel: 'All rural',
    description: 'Overview of all assessed rural Tamil Nadu highway segments',
  },
  {
    id: 'school_frontages',
    label: 'Rural school frontages',
    shortLabel: 'School frontages',
    description: 'School crossing zones and roadside student access stretches',
  },
  {
    id: 'village_approaches',
    label: 'Village approaches',
    shortLabel: 'Village approaches',
    description: 'Rural hamlet ribbon settlements and town transition zones',
  },
  {
    id: 'uncontrolled_junctions',
    label: 'Uncontrolled junctions',
    shortLabel: 'Junctions',
    description: 'Rural cross-access intersections and arterial link merges',
  },
  {
    id: 'pedestrian_zones',
    label: 'Pedestrian activity zones',
    shortLabel: 'Pedestrian zones',
    description: 'Rural footpath crossings, market frontages, and bus bays',
  },
  {
    id: 'sharp_bends',
    label: 'Sharp bends (OSM geometry)',
    shortLabel: 'Sharp bends',
    description: 'Segments with >= 18° centerline heading deflection derived from authentic OSM geometry',
  },
  {
    id: 'benchmark_exceedances',
    label: 'Speed benchmark exceedances',
    shortLabel: 'Speed exceedances',
    description: 'Segments where observed operating speed exceeds the preliminary safe-speed benchmark by > 10 km/h',
  },
  {
    id: 'field_verification',
    label: 'Field verification needed',
    shortLabel: 'Verify in field',
    description: 'Segments flagged Verify First or Cannot Assess due to missing signage or speed evidence',
  },
];

/**
 * Computes real heading deflection (degrees) across an authentic OSM LineString segment.
 */
function computeSegmentCurvatureDeg(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length < 3) return 0;
  let totalTurn = 0;
  let prevBearing = null;
  for (let i = 0; i < coordinates.length - 1; i++) {
    const a = coordinates[i];
    const b = coordinates[i + 1];
    if (a[0] === b[0] && a[1] === b[1]) continue;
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

function classifyHighway(code = '') {
  if (code.toUpperCase().startsWith('NH')) return 'NH';
  if (code.toUpperCase().startsWith('SH')) return 'SH';
  return 'OTHER';
}

function meanOfValid(values) {
  const valid = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!valid.length) return { avg: null, count: 0 };
  const sum = valid.reduce((a, b) => a + b, 0);
  return { avg: Number((sum / valid.length).toFixed(1)), count: valid.length };
}

let cachedExploreNetwork = null;

/**
 * Enriches an existing SpeedTwin corridor bundle with Explore-specific
 * normalised metrics, OSM curvature analysis, infrastructure breakdowns,
 * and rural safety discovery tags.
 */
function enrichCorridorRecord(bundle) {
  const { corridor, segments, landmarks, safetyZones, summary } = bundle;
  const highwayClass = classifyHighway(corridor.code);
  const highwayClassLabel =
    highwayClass === 'NH'
      ? 'National Highway'
      : highwayClass === 'SH'
        ? 'State Highway'
        : 'District Road';

  const enrichedSegments = segments.map((seg) => {
    const curvatureDeg = computeSegmentCurvatureDeg(seg.coordinates);
    const isSharpCurve = curvatureDeg >= 18;
    const speedDifferentialKmh =
      typeof seg.operatingSpeedKmh === 'number' && typeof seg.preliminaryBenchmarkKmh === 'number'
        ? Number((seg.operatingSpeedKmh - seg.preliminaryBenchmarkKmh).toFixed(1))
        : null;
    const isBenchmarkExceedance = speedDifferentialKmh !== null && speedDifferentialKmh > 10;
    const ctxLow = (seg.roadContext || '').toLowerCase();

    return {
      ...seg,
      corridorCode: corridor.code,
      corridorName: corridor.name,
      district: corridor.district,
      curvatureDeg,
      isSharpCurve,
      speedDifferentialKmh,
      isBenchmarkExceedance,
      ruralTags: {
        schoolFrontage: ctxLow.includes('school'),
        villageApproach:
          ctxLow.includes('village') ||
          ctxLow.includes('hamlet') ||
          ctxLow.includes('town') ||
          ctxLow.includes('urban') ||
          ctxLow.includes('market'),
        uncontrolledJunction: ctxLow.includes('junction') || ctxLow.includes('intersection'),
        pedestrianZone:
          ctxLow.includes('crossing') ||
          ctxLow.includes('school') ||
          ctxLow.includes('market') ||
          ctxLow.includes('bus'),
        sharpBend: isSharpCurve,
        benchmarkExceedance: isBenchmarkExceedance,
        fieldVerification: seg.decision === 'VERIFY_FIRST' || seg.decision === 'CANNOT_ASSESS',
      },
    };
  });

  const segCount = enrichedSegments.length;
  const lenKm = Number(corridor.lengthKm || 0);
  const dc = summary.decisionCounts;

  const priorityCount = dc.PRIORITY_REVIEW || 0;
  const verifyCount = dc.VERIFY_FIRST || 0;
  const monitorCount = dc.MONITOR || 0;
  const unassessedCount = dc.CANNOT_ASSESS || 0;

  const priorityPct = segCount ? Number(((priorityCount / segCount) * 100).toFixed(1)) : 0;
  const verifyPct = segCount ? Number(((verifyCount / segCount) * 100).toFixed(1)) : 0;
  const monitorPct = segCount ? Number(((monitorCount / segCount) * 100).toFixed(1)) : 0;
  const unassessedPct = segCount ? Number(((unassessedCount / segCount) * 100).toFixed(1)) : 0;
  const priorityPerKm = lenKm > 0 ? Number((priorityCount / lenKm).toFixed(2)) : 0;

  const opSpeedStats = meanOfValid(enrichedSegments.map((s) => s.operatingSpeedKmh));
  const benchSpeedStats = meanOfValid(enrichedSegments.map((s) => s.preliminaryBenchmarkKmh));
  const diffStats = meanOfValid(enrichedSegments.map((s) => s.speedDifferentialKmh));
  const postedLimitCount = enrichedSegments.filter((s) => s.recordedPostedLimitKmh !== null).length;

  const infraCounts = {
    schools: landmarks.filter((l) => l.type === 'school').length,
    hospitals: landmarks.filter((l) => l.type === 'hospital').length,
    junctions: landmarks.filter((l) => l.type === 'junction').length,
    pedestrianCrossings: landmarks.filter((l) => l.type === 'pedestrian').length,
    busStops: landmarks.filter((l) => l.type === 'bus_stop').length,
    sharpCurves: enrichedSegments.filter((s) => s.isSharpCurve).length,
  };

  const ruralCounts = {
    school_frontages: enrichedSegments.filter((s) => s.ruralTags.schoolFrontage).length,
    village_approaches: enrichedSegments.filter((s) => s.ruralTags.villageApproach).length,
    uncontrolled_junctions: enrichedSegments.filter((s) => s.ruralTags.uncontrolledJunction).length,
    pedestrian_zones: enrichedSegments.filter((s) => s.ruralTags.pedestrianZone).length,
    sharp_bends: infraCounts.sharpCurves,
    benchmark_exceedances: enrichedSegments.filter((s) => s.isBenchmarkExceedance).length,
    field_verification: verifyCount + unassessedCount,
  };

  return {
    id: corridor.id,
    code: corridor.code,
    name: corridor.name,
    roadName: corridor.roadName,
    district: corridor.district,
    regionLabel: corridor.regionLabel,
    highwayClass,
    highwayClassLabel,
    contextType: 'rural',
    contextLabel: 'Rural Highway',
    assessmentStatus: 'preliminary',
    assessmentStatusLabel: 'Preliminary screening',
    startLabel: corridor.startLabel,
    endLabel: corridor.endLabel,
    startCoord: corridor.startCoord,
    endCoord: corridor.endCoord,
    centerGps: corridor.centerGps,
    bbox: corridor.bbox,
    lengthKm: lenKm,
    segmentCount: segCount,
    executiveSummary: corridor.executiveSummary,
    geometrySource: corridor.geometrySource,
    corridorLine: bundle.corridorLine,
    segments: enrichedSegments,
    landmarks: landmarks.map((l) => ({
      ...l,
      corridorId: corridor.id,
      corridorCode: corridor.code,
      district: corridor.district,
    })),
    safetyZones: safetyZones.map((z) => ({
      ...z,
      corridorId: corridor.id,
      corridorCode: corridor.code,
    })),
    metrics: {
      decisionCounts: dc,
      priorityCount,
      verifyCount,
      monitorCount,
      unassessedCount,
      priorityPct,
      verifyPct,
      monitorPct,
      unassessedPct,
      priorityPerKm,
      avgEvidencePct: summary.avgEvidenceCompletenessPct,
      avgPriorityScore: summary.avgPriorityScore,
      avgOperatingSpeedKmh: opSpeedStats.avg,
      operatingSpeedCoveragePct: segCount
        ? Math.round((opSpeedStats.count / segCount) * 100)
        : 0,
      avgBenchmarkSpeedKmh: benchSpeedStats.avg,
      benchmarkCoveragePct: segCount
        ? Math.round((benchSpeedStats.count / segCount) * 100)
        : 0,
      avgSpeedDifferentialKmh: diffStats.avg,
      postedLimitCount,
      unverifiedLimitCount: summary.unverifiedLimitCount,
      speedExceedanceCount: ruralCounts.benchmark_exceedances,
      missingEvidenceSegments: verifyCount + unassessedCount,
    },
    infraCounts,
    ruralCounts,
    isPreviewScreeningData: Boolean(bundle.isPreviewScreeningData),
  };
}

/**
 * Computes combined geographic bounding box covering all provided corridors.
 */
export function computeCombinedBounds(corridorRecords) {
  if (!corridorRecords || !corridorRecords.length) {
    return TAMIL_NADU_VIEW.bounds;
  }
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  corridorRecords.forEach((c) => {
    if (!c.bbox) return;
    minLon = Math.min(minLon, c.bbox[0]);
    minLat = Math.min(minLat, c.bbox[1]);
    maxLon = Math.max(maxLon, c.bbox[2]);
    maxLat = Math.max(maxLat, c.bbox[3]);
  });
  if (!Number.isFinite(minLon)) return TAMIL_NADU_VIEW.bounds;
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ];
}

/**
 * Dynamically aggregates real network-wide KPIs for the currently visible/filtered corridors.
 */
export function computeNetworkSummary(corridorRecords) {
  const count = corridorRecords.length;
  const totalKm = Number(
    corridorRecords.reduce((sum, c) => sum + c.lengthKm, 0).toFixed(2)
  );
  const totalSegments = corridorRecords.reduce((sum, c) => sum + c.segmentCount, 0);
  const prioritySegments = corridorRecords.reduce((sum, c) => sum + c.metrics.priorityCount, 0);
  const verifySegments = corridorRecords.reduce((sum, c) => sum + c.metrics.verifyCount, 0);
  const monitorSegments = corridorRecords.reduce((sum, c) => sum + c.metrics.monitorCount, 0);
  const unassessedSegments = corridorRecords.reduce((sum, c) => sum + c.metrics.unassessedCount, 0);

  const weightedEvidence =
    totalSegments > 0
      ? Math.round(
          corridorRecords.reduce(
            (sum, c) => sum + c.metrics.avgEvidencePct * c.segmentCount,
            0
          ) / totalSegments
        )
      : null;

  const schoolCount = corridorRecords.reduce((sum, c) => sum + c.infraCounts.schools, 0);
  const hospitalCount = corridorRecords.reduce((sum, c) => sum + c.infraCounts.hospitals, 0);
  const junctionCount = corridorRecords.reduce((sum, c) => sum + c.infraCounts.junctions, 0);
  const crossingCount = corridorRecords.reduce(
    (sum, c) => sum + c.infraCounts.pedestrianCrossings,
    0
  );
  const sharpCurveCount = corridorRecords.reduce((sum, c) => sum + c.infraCounts.sharpCurves, 0);
  const speedExceedanceCount = corridorRecords.reduce(
    (sum, c) => sum + c.metrics.speedExceedanceCount,
    0
  );

  return {
    corridorCount: count,
    totalKm,
    totalSegments,
    prioritySegments,
    verifySegments,
    monitorSegments,
    unassessedSegments,
    avgEvidencePct: weightedEvidence,
    schoolCount,
    hospitalCount,
    junctionCount,
    crossingCount,
    sharpCurveCount,
    speedExceedanceCount,
  };
}

/**
 * Filters corridors using verified attributes only.
 */
export function filterCorridors(corridors, filters) {
  if (!corridors?.length) return [];
  const f = filters || {};
  return corridors.filter((c) => {
    // Urban context selector — Chennai urban pilot is not available in workspace
    if (f.context === 'urban') return false;
    if (f.district && f.district !== 'ALL' && c.district !== f.district) return false;
    if (f.highwayClass && f.highwayClass !== 'ALL' && c.highwayClass !== f.highwayClass) {
      return false;
    }
    if (f.assessmentStatus && f.assessmentStatus !== 'ALL' && c.assessmentStatus !== f.assessmentStatus) {
      return false;
    }
    if (f.riskCategory && f.riskCategory !== 'ALL') {
      const cnt = c.metrics.decisionCounts[f.riskCategory] || 0;
      if (cnt === 0) return false;
    }
    if (f.evidenceBand === 'high' && c.metrics.avgEvidencePct < 70) return false;
    if (f.evidenceBand === 'needs_work' && c.metrics.avgEvidencePct >= 70) return false;

    if (f.infrastructure && f.infrastructure !== 'ALL') {
      if ((c.infraCounts[f.infrastructure] || 0) === 0) return false;
    }
    if (f.speedSignal === 'exceedance' && c.metrics.speedExceedanceCount === 0) return false;
    if (f.speedSignal === 'unverified_limits' && c.metrics.unverifiedLimitCount === 0) {
      return false;
    }
    if (f.ruralPreset && f.ruralPreset !== 'all') {
      if ((c.ruralCounts[f.ruralPreset] || 0) === 0) return false;
    }
    return true;
  });
}

/**
 * Extracts rural safety discovery hotspots for the active rural preset.
 */
export function getRuralDiscoveryHotspots(corridors, presetId) {
  if (!corridors?.length || !presetId || presetId === 'all') return [];
  const spots = [];

  corridors.forEach((c) => {
    if (presetId === 'school_frontages') {
      c.landmarks
        .filter((l) => l.type === 'school')
        .forEach((lm) => {
          spots.push({
            id: `spot-${lm.id}`,
            title: lm.label,
            subtitle: `${c.code} · Seg ${lm.segmentNumber} · ${c.district}`,
            detail: lm.detail,
            corridorId: c.id,
            segmentNumber: lm.segmentNumber,
            coords: lm.gpsPos,
            severity: 'PRIORITY_REVIEW',
          });
        });
    } else if (presetId === 'uncontrolled_junctions') {
      c.landmarks
        .filter((l) => l.type === 'junction')
        .forEach((lm) => {
          spots.push({
            id: `spot-${lm.id}`,
            title: lm.label,
            subtitle: `${c.code} · Seg ${lm.segmentNumber} · ${c.district}`,
            detail: lm.detail,
            corridorId: c.id,
            segmentNumber: lm.segmentNumber,
            coords: lm.gpsPos,
            severity: 'VERIFY_FIRST',
          });
        });
    } else if (presetId === 'pedestrian_zones') {
      c.landmarks
        .filter((l) => l.type === 'pedestrian' || l.type === 'bus_stop')
        .forEach((lm) => {
          spots.push({
            id: `spot-${lm.id}`,
            title: lm.label,
            subtitle: `${c.code} · Seg ${lm.segmentNumber} · ${c.district}`,
            detail: lm.detail,
            corridorId: c.id,
            segmentNumber: lm.segmentNumber,
            coords: lm.gpsPos,
            severity: lm.type === 'pedestrian' ? 'PRIORITY_REVIEW' : 'VERIFY_FIRST',
          });
        });
    } else if (presetId === 'sharp_bends') {
      c.segments
        .filter((s) => s.isSharpCurve)
        .sort((a, b) => b.curvatureDeg - a.curvatureDeg)
        .slice(0, 6)
        .forEach((seg) => {
          spots.push({
            id: `spot-curve-${seg.id}`,
            title: `${c.code} Segment ${seg.segmentNumber} (${seg.curvatureDeg}° deflection)`,
            subtitle: `${seg.roadContext} · ${seg.startKm.toFixed(2)} km`,
            detail: `Derived from authentic OSM centerline geometry`,
            corridorId: c.id,
            segmentId: seg.id,
            segmentNumber: seg.segmentNumber,
            coords: seg.gpsMid,
            severity: seg.decision,
          });
        });
    } else if (presetId === 'benchmark_exceedances') {
      c.segments
        .filter((s) => s.isBenchmarkExceedance)
        .sort((a, b) => (b.speedDifferentialKmh || 0) - (a.speedDifferentialKmh || 0))
        .slice(0, 6)
        .forEach((seg) => {
          spots.push({
            id: `spot-speed-${seg.id}`,
            title: `${c.code} Seg ${seg.segmentNumber} · +${seg.speedDifferentialKmh} km/h`,
            subtitle: `${seg.operatingSpeedKmh} vs ${seg.preliminaryBenchmarkKmh} km/h benchmark`,
            detail: seg.roadContext,
            corridorId: c.id,
            segmentId: seg.id,
            segmentNumber: seg.segmentNumber,
            coords: seg.gpsMid,
            severity: seg.decision,
          });
        });
    } else if (presetId === 'village_approaches') {
      c.safetyZones.forEach((z) => {
        spots.push({
          id: `spot-zone-${z.id}`,
          title: z.name,
          subtitle: `${c.code} · Seg ${z.startSeg}–${z.endSeg}`,
          detail: z.note,
          corridorId: c.id,
          coords: z.gpsCenter,
          severity: z.severity,
        });
      });
    } else if (presetId === 'field_verification') {
      c.segments
        .filter((s) => s.decision === 'VERIFY_FIRST' || s.decision === 'CANNOT_ASSESS')
        .sort((a, b) => a.evidenceCompletenessPct - b.evidenceCompletenessPct)
        .slice(0, 6)
        .forEach((seg) => {
          spots.push({
            id: `spot-verify-${seg.id}`,
            title: `${c.code} Seg ${seg.segmentNumber} · ${seg.evidenceCompletenessPct}% evidence`,
            subtitle: `${DECISION_META[seg.decision]?.label} · ${seg.roadContext}`,
            detail: seg.verificationStatus,
            corridorId: c.id,
            segmentId: seg.id,
            segmentNumber: seg.segmentNumber,
            coords: seg.gpsMid,
            severity: seg.decision,
          });
        });
    }
  });

  return spots.slice(0, 10);
}

/**
 * Bounded Levenshtein distance for lightweight typo-tolerant search matching.
 */
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 3;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function buildSearchIndex(corridors) {
  const items = [];
  const districtsSeen = new Set();

  corridors.forEach((c) => {
    // 1. Corridor / Highway
    items.push({
      id: `corridor:${c.id}`,
      category: 'Corridors & Highways',
      kind: 'corridor',
      title: `${c.code} — ${c.name}`,
      subtitle: `${c.highwayClassLabel} · ${c.district} · ${c.lengthKm} km`,
      searchText: `${c.code} ${c.code.replace('-', '')} ${c.name} ${c.roadName} ${c.district} ${c.highwayClassLabel}`,
      corridorId: c.id,
      coords: c.centerGps,
      bbox: c.bbox,
      zoom: 12.6,
    });

    // 2. District
    if (!districtsSeen.has(c.district)) {
      districtsSeen.add(c.district);
      items.push({
        id: `district:${c.district}`,
        category: 'Districts',
        kind: 'district',
        title: c.district,
        subtitle: `Tamil Nadu · Assessed corridor: ${c.code}`,
        searchText: `${c.district} tamil nadu ${c.code}`,
        district: c.district,
        corridorId: c.id,
        coords: c.centerGps,
        bbox: c.bbox,
        zoom: 11.4,
      });
    }

    // 3. Origin & Destination Towns / Villages
    items.push({
      id: `place:${c.id}:start`,
      category: 'Villages & Towns',
      kind: 'place',
      title: c.startLabel,
      subtitle: `Origin of ${c.code} · ${c.district}`,
      searchText: `${c.startLabel} ${c.code} ${c.district} origin town village`,
      corridorId: c.id,
      coords: c.startCoord,
      zoom: 14.4,
    });
    items.push({
      id: `place:${c.id}:end`,
      category: 'Villages & Towns',
      kind: 'place',
      title: c.endLabel,
      subtitle: `Destination of ${c.code} · ${c.district}`,
      searchText: `${c.endLabel} ${c.code} ${c.district} destination town village`,
      corridorId: c.id,
      coords: c.endCoord,
      zoom: 14.4,
    });

    // 4. Safety Review Zones
    c.safetyZones.forEach((z) => {
      items.push({
        id: `zone:${z.id}`,
        category: 'Safety Zones',
        kind: 'zone',
        title: z.name,
        subtitle: `${c.code} · Seg ${z.startSeg}–${z.endSeg} · ${DECISION_META[z.severity]?.label}`,
        searchText: `${z.name} ${z.note} ${c.code} ${c.district} safety zone`,
        corridorId: c.id,
        coords: z.gpsCenter,
        zoom: 14.8,
        severity: z.severity,
      });
    });

    // 5. Infrastructure POIs (Schools, Hospitals, Junctions, Crossings, Bus Stops)
    c.landmarks.forEach((lm) => {
      const catMap = {
        school: 'Schools',
        hospital: 'Hospitals',
        junction: 'Junctions',
        pedestrian: 'Pedestrian Crossings',
        bus_stop: 'Bus Stops',
      };
      items.push({
        id: `poi:${lm.id}`,
        category: catMap[lm.type] || 'Infrastructure',
        kind: 'poi',
        poiType: lm.type,
        title: lm.label,
        subtitle: `${c.code} · Seg ${lm.segmentNumber} · ${c.district}`,
        searchText: `${lm.label} ${lm.detail} ${lm.type} ${c.code} seg ${lm.segmentNumber} ${c.district}`,
        corridorId: c.id,
        segmentNumber: lm.segmentNumber,
        coords: lm.gpsPos,
        zoom: 15.6,
      });
    });

    // 6. All Segments (searchable by number, ID, or road context)
    c.segments.forEach((seg) => {
      const meta = DECISION_META[seg.decision] || DECISION_META.CANNOT_ASSESS;
      items.push({
        id: `segment:${seg.id}`,
        category: 'Segments',
        kind: 'segment',
        title: `${c.code} Segment ${seg.segmentNumber}`,
        subtitle: `${seg.roadContext} · ${meta.label} · ${seg.startKm.toFixed(2)} km`,
        searchText: `${c.code} ${c.code.replace('-', '')} seg ${seg.segmentNumber} segment ${seg.segmentNumber} s${seg.segmentNumber} ${seg.id} ${seg.roadContext} ${meta.label}`,
        corridorId: c.id,
        segmentId: seg.id,
        segmentNumber: seg.segmentNumber,
        coords: seg.gpsMid,
        bbox: seg.bbox,
        zoom: 16.0,
        severity: seg.decision,
      });
    });
  });

  return items;
}

/**
 * Performs instant, typo-tolerant categorised search across the Explore network index.
 */
export function searchExploreNetwork(index, rawQuery, limit = 16) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return [];

  const queryTokens = q.split(/\s+/).filter(Boolean);
  const scored = [];

  for (const item of index) {
    const titleLow = item.title.toLowerCase();
    const textLow = item.searchText.toLowerCase();
    const words = textLow.split(/[\s\-/,·()]+/).filter(Boolean);

    let score = 0;

    if (titleLow === q) {
      score = 120;
    } else if (titleLow.startsWith(q)) {
      score = 96;
    } else if (titleLow.includes(q)) {
      score = 82;
    } else if (textLow.includes(q)) {
      score = 68;
    } else {
      let matchedTokens = 0;
      let tokenScoreSum = 0;
      for (const tok of queryTokens) {
        if (textLow.includes(tok)) {
          matchedTokens += 1;
          tokenScoreSum += titleLow.includes(tok) ? 28 : 18;
        } else if (tok.length >= 4) {
          // Typo-tolerant fallback via bounded Levenshtein
          const bestDist = words.reduce((min, w) => {
            if (Math.abs(w.length - tok.length) > 2) return min;
            return Math.min(min, levenshtein(tok, w));
          }, 3);
          if (bestDist === 1) {
            matchedTokens += 1;
            tokenScoreSum += 14;
          } else if (bestDist === 2 && tok.length >= 6) {
            matchedTokens += 1;
            tokenScoreSum += 8;
          }
        }
      }
      if (matchedTokens === queryTokens.length) {
        score = tokenScoreSum;
      }
    }

    if (score > 0) {
      // Slightly prefer higher-level entities over raw segments on tie
      const kindBoost =
        item.kind === 'corridor'
          ? 14
          : item.kind === 'district'
            ? 10
            : item.kind === 'place'
              ? 8
              : item.kind === 'poi' || item.kind === 'zone'
                ? 6
                : 0;
      scored.push({ item, score: score + kindBoost });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}

/**
 * Clears cached Explore network so newly onboarded or re-analysed corridors load fresh.
 */
export function invalidateExploreNetworkCache() {
  cachedExploreNetwork = null;
}

/**
 * Loads and caches the full Explore network dataset built on verified existing bundles.
 */
export async function loadExploreNetwork({ forceRefresh = false } = {}) {
  if (cachedExploreNetwork && !forceRefresh) {
    return cachedExploreNetwork;
  }

  const catalog = await previewDataAdapter.fetchCorridors();
  const bundles = await Promise.all(
    (catalog?.length ? catalog : CORRIDORS_CATALOG).map((c) =>
      previewDataAdapter.fetchCorridorBundle(c.id)
    )
  );

  const corridors = bundles.map((bundle) => enrichCorridorRecord(bundle));
  const districts = Array.from(new Set(corridors.map((c) => c.district)));
  const searchIndex = buildSearchIndex(corridors);
  const combinedBounds = computeCombinedBounds(corridors);

  const isLiveConnected = bundles.some((b) => b.isPreviewScreeningData === false);
  cachedExploreNetwork = {
    corridors,
    districts,
    searchIndex,
    combinedBounds,
    provenance: {
      ...DATA_PROVENANCE_MANIFEST,
      backendConnected: isLiveConnected,
      unavailableModules: isLiveConnected
        ? DATA_PROVENANCE_MANIFEST.unavailableModules.filter((m) => m.id !== 'corridor-pipeline')
        : DATA_PROVENANCE_MANIFEST.unavailableModules,
      screening: isLiveConnected
        ? {
            status: 'live',
            label: 'Connected SpeedTwin MERN Backend',
            detail: 'Live MongoDB corridor screening metrics synced via /api/corridors.',
          }
        : DATA_PROVENANCE_MANIFEST.screening,
    },
    loadedAt: new Date().toISOString(),
  };

  return cachedExploreNetwork;
}

/**
 * Synchronous getter when bundles are already built (useful for unit checks & fast hydration).
 * Never poisons cachedExploreNetwork with preview bundles when a live backend is configured.
 */
export function buildExploreNetworkSync() {
  if (cachedExploreNetwork) return cachedExploreNetwork;
  const bundles = CORRIDORS_CATALOG.map((c) => buildCorridorBundle(c.id));
  const corridors = bundles.map((bundle) => enrichCorridorRecord(bundle));
  const districts = Array.from(new Set(corridors.map((c) => c.district)));
  const searchIndex = buildSearchIndex(corridors);
  const combinedBounds = computeCombinedBounds(corridors);
  const isLiveConnected = bundles.some((b) => b.isPreviewScreeningData === false);
  const built = {
    corridors,
    districts,
    searchIndex,
    combinedBounds,
    provenance: {
      ...DATA_PROVENANCE_MANIFEST,
      backendConnected: isLiveConnected,
      screening: isLiveConnected
        ? {
            status: 'live',
            label: 'Connected SpeedTwin MERN Backend',
            detail: 'Live MongoDB corridor screening metrics synced via /api/corridors.',
          }
        : DATA_PROVENANCE_MANIFEST.screening,
    },
    loadedAt: new Date().toISOString(),
  };
  if (!isBackendConfigured()) {
    cachedExploreNetwork = built;
  }
  return built;
}
