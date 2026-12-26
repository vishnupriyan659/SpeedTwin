/**
 * SpeedTwin Corridor Geospatial & Screening Data Adapter
 *
 * Uses authentic OpenStreetMap highway centerline curves (fetched via OSRM
 * from real OSM road ways for NH-332 Villupuram-Puducherry Saalai and
 * SH-58 Sadras-Chengalpattu-Kancheepuram Road) sliced precisely with Turf.js
 * into 76 segments (NH-332, 7.43 km) and 106 segments (SH-58, 10.454 km).
 *
 * Every map mode (Street Map, Satellite, 3D Inspection) consumes this exact
 * shared GeoJSON dataset.
 *
 * Honesty note:
 * - Highway centerline coordinates are authentic OpenStreetMap road geometry.
 * - Risk scores, triage categories, evidence completeness, and corridor POI
 *   annotations are illustrative preview screening records pending live MERN
 *   backend & field survey ingestion.
 */

import * as turf from '@turf/turf';
import corridorGeometries from '../data/corridorGeometries.json';
import { isBackendConfigured, isValidMongoObjectId, speedtwinApi } from '../services/speedtwinApiClient.js';

export const DECISION_META = {
  MONITOR: {
    code: 'MONITOR',
    label: 'Monitor',
    shortLabel: 'Monitor',
    color: '#35E5AA',
    softBg: 'rgba(53, 229, 170, 0.16)',
    softText: '#6BF2C2',
    borderColor: 'rgba(53, 229, 170, 0.38)',
    description:
      'Routine corridor monitoring recommended. Not a certification of zero risk; continue periodic speed and roadside observation.',
  },
  VERIFY_FIRST: {
    code: 'VERIFY_FIRST',
    label: 'Verify first',
    shortLabel: 'Verify first',
    color: '#FFB547',
    softBg: 'rgba(255, 181, 71, 0.18)',
    softText: '#FFD085',
    borderColor: 'rgba(255, 181, 71, 0.42)',
    description:
      'Field verification required before setting a preliminary benchmark. Incomplete signage, junction geometry, or speed sample evidence.',
  },
  PRIORITY_REVIEW: {
    code: 'PRIORITY_REVIEW',
    label: 'Priority review',
    shortLabel: 'Priority',
    color: '#FF4D61',
    softBg: 'rgba(255, 77, 97, 0.18)',
    softText: '#FF94A1',
    borderColor: 'rgba(255, 77, 97, 0.42)',
    description:
      'Elevated multi-factor risk screening signal. Prioritise engineering safety audit and speed management intervention review.',
  },
  CANNOT_ASSESS: {
    code: 'CANNOT_ASSESS',
    label: 'Cannot assess',
    shortLabel: 'Unassessed',
    color: '#A3AAB8',
    softBg: 'rgba(163, 170, 184, 0.18)',
    softText: '#CDD3DD',
    borderColor: 'rgba(163, 170, 184, 0.36)',
    description:
      'Insufficient verified evidence to classify segment risk. Field imagery, posted limit confirmation, or speed telemetry missing.',
  },
};

export const COLOUR_MODES = [
  {
    id: 'decision',
    label: 'Selective Decision',
    shortLabel: 'Decision',
    description: 'Screening triage categories (Monitor, Verify first, Priority review, Cannot assess)',
  },
  {
    id: 'priorityScore',
    label: 'Safety Priority Score',
    shortLabel: 'Priority Score',
    description: 'Composite screening urgency index (0–100)',
  },
  {
    id: 'vruRisk',
    label: 'Vulnerable Road User Risk',
    shortLabel: 'VRU Risk',
    description: 'Pedestrian, cyclist, school & two-wheeler exposure index',
  },
  {
    id: 'openHighwayRisk',
    label: 'Open Highway Risk',
    shortLabel: 'Highway Risk',
    description: 'Roadside hazard, curve geometry & run-off exposure',
  },
  {
    id: 'operatingSpeed',
    label: 'Operating Speed',
    shortLabel: 'Operating Speed',
    description: 'Observed 85th-percentile operating speed (km/h)',
  },
  {
    id: 'uncertaintySpread',
    label: 'Uncertainty Spread',
    shortLabel: 'Uncertainty',
    description: 'Model & evidence confidence interval width (± km/h)',
  },
];

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildRiskContributors(decision, roadContext, segNum) {
  if (decision === 'CANNOT_ASSESS') {
    return [
      { factor: 'Missing roadside inventory', weight: 0.48, severity: 'high' },
      { factor: 'No operating speed sample', weight: 0.36, severity: 'high' },
      { factor: 'Canopy occlusion on imagery', weight: 0.16, severity: 'medium' },
    ];
  }
  if (roadContext.toLowerCase().includes('junction')) {
    return [
      { factor: 'Uncontrolled rural cross-access conflicts', weight: 0.42, severity: 'high' },
      { factor: 'Roadside dwelling & frontage encroachment', weight: 0.31, severity: 'high' },
      { factor: 'Absent advance speed transition signage', weight: 0.27, severity: 'medium' },
    ];
  }
  if (roadContext.toLowerCase().includes('school') || roadContext.toLowerCase().includes('market')) {
    return [
      { factor: 'Peak vulnerable road user crossing density', weight: 0.46, severity: 'high' },
      { factor: 'Operating speed differential (>15 km/h)', weight: 0.33, severity: 'high' },
      { factor: 'Narrow discontinuous paved shoulder', weight: 0.21, severity: 'medium' },
    ];
  }
  return [
    {
      factor:
        segNum % 2 === 0
          ? 'Unprotected roadside drainage / trees'
          : 'Mixed slow-moving agricultural vehicles',
      weight: 0.44,
      severity: 'low',
    },
    { factor: 'Two-lane undivided overtaking exposure', weight: 0.34, severity: 'low' },
    { factor: 'Night-time edge delineation wear', weight: 0.22, severity: 'low' },
  ];
}

function buildEvidenceItems(decision, postedLimit, opSpeed, isRef) {
  return [
    {
      id: 'posted-signage',
      label: 'Recorded posted speed limit sign',
      status: postedLimit ? 'available' : 'missing',
      value: postedLimit
        ? `${postedLimit} km/h verified`
        : 'Unknown — not confirmed in field inventory',
    },
    {
      id: 'operating-speed',
      label: 'Floating-car / probe operating speed',
      status: opSpeed ? 'available' : 'pending',
      value: opSpeed ? `${opSpeed} km/h (85th percentile)` : 'Pending field speed sample',
    },
    {
      id: 'roadside-imagery',
      label: 'Roadside frontage & junction imagery',
      status: decision === 'CANNOT_ASSESS' ? 'missing' : isRef ? 'partial' : 'available',
      value:
        decision === 'CANNOT_ASSESS'
          ? 'Unavailable — occluded segment'
          : isRef
            ? 'Partial — requires side-road sightline check'
            : 'Captured in screening pass',
    },
    {
      id: 'vru-exposure',
      label: 'Pedestrian & two-wheeler exposure audit',
      status: decision === 'VERIFY_FIRST' || decision === 'CANNOT_ASSESS' ? 'pending' : 'available',
      value:
        decision === 'VERIFY_FIRST'
          ? 'Scheduled for junction peak-hour count'
          : decision === 'CANNOT_ASSESS'
            ? 'Unavailable'
            : 'Baseline screening complete',
    },
  ];
}

function buildRecommendations(decision, roadContext, postedLimit) {
  if (decision === 'VERIFY_FIRST') {
    return [
      {
        priority: 'Immediate',
        title: 'Confirm legal posted limit and side-road signage',
        detail: `Conduct targeted field verification across ${roadContext.toLowerCase()} before publishing any preliminary safe-speed benchmark.`,
      },
      {
        priority: 'Short-term',
        title: 'Capture peak-hour speed & turning conflict sample',
        detail:
          'Record 48-hour directional probe/radar speeds and verify sight triangles at rural side-road entries.',
      },
      {
        priority: 'Engineering',
        title: 'Evaluate junction gateway markings and transverse bars',
        detail:
          'Where verified speeds exceed village context thresholds, pair visual narrowing with rumble strips.',
      },
    ];
  }
  if (decision === 'PRIORITY_REVIEW') {
    return [
      {
        priority: 'Immediate',
        title: 'Initiate multidisciplinary road safety audit',
        detail: `High combined VRU and speed-differential risk flagged at ${roadContext.toLowerCase()}.`,
      },
      {
        priority: 'Short-term',
        title: 'Install raised pedestrian refuge and speed calming gateway',
        detail:
          'Reduce approach velocities prior to frontage conflict zone and separate waiting commuters from live lanes.',
      },
      {
        priority: 'Governance',
        title: postedLimit
          ? `Review alignment of legal ${postedLimit} km/h limit with preliminary benchmark`
          : 'Establish formal notified speed limit with district road authority',
        detail:
          'Preliminary engineering benchmarks are advisory only and require statutory notification to become legal limits.',
      },
    ];
  }
  if (decision === 'CANNOT_ASSESS') {
    return [
      {
        priority: 'Immediate',
        title: 'Dispatch mobile dashcam / imagery capture pass',
        detail: 'Resolve roadside inventory gap and confirm carriageway width and shoulder condition.',
      },
      {
        priority: 'Data',
        title: 'Ingest missing probe telemetry window',
        detail: 'Minimum sample threshold not met for statistically reliable operating speed estimation.',
      },
    ];
  }
  return [
    {
      priority: 'Routine',
      title: 'Maintain periodic screening cadence',
      detail:
        'No immediate escalation flag triggered; continue quarterly probe speed drift and roadside development monitoring.',
    },
    {
      priority: 'Preventive',
      title: 'Preserve edge-line retroreflectivity and shoulder clearance',
      detail:
        'Routine maintenance helps prevent emerging run-off-road exposure on undivided rural stretches.',
    },
  ];
}

// Contextual POI definitions anchored precisely along authentic OSM road chainage (illustrative preview POIs)
const NH332_POI_SPECS = [
  { id: 'nh332-poi-1', segmentNumber: 6, offsetMeters: -28, type: 'bus_stop', label: 'Koliyanur Bus Bay', detail: 'Commuter bus shelter & layby (preview POI)' },
  { id: 'nh332-poi-2', segmentNumber: 17, offsetMeters: -34, type: 'school', label: 'Panchayat Union School', detail: 'School crossing zone frontage (preview POI)' },
  { id: 'nh332-poi-3', segmentNumber: 18, offsetMeters: 28, type: 'pedestrian', label: 'School Gate Crossing', detail: 'Peak student crossing area (preview POI)' },
  { id: 'nh332-poi-4', segmentNumber: 29, offsetMeters: 30, type: 'pedestrian', label: 'Canal Footpath Crossing', detail: 'Unmarked rural footway crossing (preview POI)' },
  { id: 'nh332-poi-5', segmentNumber: 42, offsetMeters: 24, type: 'junction', label: 'Village Junction', detail: 'Four-arm rural crossroads (preview POI)' },
  { id: 'nh332-poi-6', segmentNumber: 43, offsetMeters: -34, type: 'school', label: 'Govt. Primary School', detail: 'Village frontage school access (preview POI)' },
  { id: 'nh332-poi-7', segmentNumber: 55, offsetMeters: -32, type: 'hospital', label: 'Primary Health Centre', detail: 'Local clinic roadside access (preview POI)' },
  { id: 'nh332-poi-8', segmentNumber: 66, offsetMeters: 28, type: 'junction', label: 'Valavanur Market Entry', detail: 'Commercial frontage & mixed traffic (preview POI)' },
];

const SH58_POI_SPECS = [
  { id: 'sh58-poi-1', segmentNumber: 9, offsetMeters: -32, type: 'junction', label: 'Chengalpattu Bypass Link', detail: 'Arterial merge onto SH-58 (preview POI)' },
  { id: 'sh58-poi-2', segmentNumber: 24, offsetMeters: 34, type: 'school', label: 'Govt. Higher Sec. School', detail: 'Active school frontage (preview POI)' },
  { id: 'sh58-poi-3', segmentNumber: 41, offsetMeters: -30, type: 'bus_stop', label: 'Puliyur Village Stop', detail: 'Rural commuter bus stop (preview POI)' },
  { id: 'sh58-poi-4', segmentNumber: 58, offsetMeters: 28, type: 'junction', label: 'Oragadam Link Junction', detail: 'Freight & two-wheeler conflicts (preview POI)' },
  { id: 'sh58-poi-5', segmentNumber: 60, offsetMeters: -32, type: 'hospital', label: 'Rural Health Sub-Centre', detail: 'Village clinic roadside bay (preview POI)' },
  { id: 'sh58-poi-6', segmentNumber: 76, offsetMeters: 30, type: 'pedestrian', label: 'Temple Footpath Crossing', detail: 'Pedestrian crossing area (preview POI)' },
  { id: 'sh58-poi-7', segmentNumber: 94, offsetMeters: -32, type: 'hospital', label: 'Taluk Clinic Access', detail: 'Town approach into Thirukazhukundram (preview POI)' },
];

const NH332_SAFETY_ZONES = [
  { id: 'nh332-zone-1', name: 'Koliyanur School Cluster', severity: 'PRIORITY_REVIEW', startSeg: 16, endSeg: 19, bufferMeters: 75, note: 'Mixed pedestrian and bus-bay conflicts near school gate' },
  { id: 'nh332-zone-2', name: 'Village Junction Review Zone', severity: 'VERIFY_FIRST', startSeg: 40, endSeg: 44, bufferMeters: 85, note: 'Primary village crossroads; posted speed signage unverified in field log' },
  { id: 'nh332-zone-3', name: 'Valavanur Town Transition', severity: 'VERIFY_FIRST', startSeg: 64, endSeg: 68, bufferMeters: 75, note: 'Abrupt speed transition from open rural corridor into market frontage' },
];

const SH58_SAFETY_ZONES = [
  { id: 'sh58-zone-1', name: 'School Frontage Zone', severity: 'PRIORITY_REVIEW', startSeg: 22, endSeg: 26, bufferMeters: 80, note: 'High VRU exposure with observed operating speeds above 65 km/h' },
  { id: 'sh58-zone-2', name: 'Oragadam Link Junction Zone', severity: 'VERIFY_FIRST', startSeg: 55, endSeg: 61, bufferMeters: 90, note: 'Heavy industrial commuter turning movements; signage verification pending' },
  { id: 'sh58-zone-3', name: 'Thirukazhukundram Approach', severity: 'PRIORITY_REVIEW', startSeg: 91, endSeg: 97, bufferMeters: 80, note: 'Narrow two-lane transition with pedestrian pilgrim traffic' },
];

export const CORRIDORS_CATALOG = [
  {
    id: 'nh-332',
    code: 'NH-332',
    name: 'Koliyanur to Valavanur',
    roadName: corridorGeometries.corridors['nh-332'].roadName,
    regionLabel: 'TAMIL NADU / INDIA',
    district: 'Viluppuram District',
    lengthKm: 7.43,
    segmentCount: 76,
    defaultSegmentNumber: 17,
    startLabel: 'Koliyanur',
    endLabel: 'Valavanur',
    geometrySource: corridorGeometries.source,
    executiveSummary:
      '7.43 km two-lane rural national highway segment along Villupuram–Puducherry Saalai (NH-332) linking Koliyanur and Valavanur across Viluppuram district.',
  },
  {
    id: 'sh-58',
    code: 'SH-58',
    name: 'Chengalpattu to Thirukazhukundram',
    roadName: corridorGeometries.corridors['sh-58'].roadName,
    regionLabel: 'TAMIL NADU / INDIA',
    district: 'Chengalpattu District',
    lengthKm: 10.454,
    segmentCount: 106,
    defaultSegmentNumber: 58,
    startLabel: 'Chengalpattu',
    endLabel: 'Thirukazhukundram',
    geometrySource: corridorGeometries.source,
    executiveSummary:
      '10.454 km state highway corridor along Sadras–Chengalpattu–Kancheepuram Road (SH-58) linking Chengalpattu and Thirukazhukundram past rural hamlets and irrigation tanks.',
  },
];

const BUNDLE_CACHE = new Map();

export function hasCachedBundle(corridorId) {
  return Boolean(corridorId && BUNDLE_CACHE.has(corridorId));
}

/**
 * Slices authentic OSM road geometry cleanly via Turf.js into exact segments
 * preserving every true curve and intersection along the highway.
 */
export function buildCorridorBundle(corridorId) {
  if (BUNDLE_CACHE.has(corridorId)) {
    return BUNDLE_CACHE.get(corridorId);
  }

  const corridor = CORRIDORS_CATALOG.find((c) => c.id === corridorId) || CORRIDORS_CATALOG[0];
  const rawGeom = corridorGeometries.corridors[corridor.id];
  const rawLine = turf.lineString(rawGeom.coordinates);
  const rawLenKm = turf.length(rawLine, { units: 'kilometers' });

  // Trim authentically along the real OSM centerline to match the corridor's target length
  const effectiveLenKm = Math.min(corridor.lengthKm, rawLenKm - 0.01);
  const corridorLine = turf.lineSliceAlong(rawLine, 0, effectiveLenKm, { units: 'kilometers' });
  const corridorBbox = turf.bbox(corridorLine);

  // Regional cutout boundary polygon (1.35 km smooth regional corridor envelope for 3D Inspection)
  const regionalCutoutPolygon = turf.buffer(corridorLine, 1.35, {
    units: 'kilometers',
    steps: 24,
  });

  const safetyZoneSpecs = corridor.id === 'nh-332' ? NH332_SAFETY_ZONES : SH58_SAFETY_ZONES;
  const poiSpecs = corridor.id === 'nh-332' ? NH332_POI_SPECS : SH58_POI_SPECS;

  const rng = createRng(corridor.id === 'nh-332' ? 33201 : 58009);
  const count = corridor.segmentCount;
  const rawWeights = Array.from({ length: count }, () => 0.9 + rng() * 0.2);
  const weightSum = rawWeights.reduce((a, b) => a + b, 0);
  const lengths = rawWeights.map((w) => (w / weightSum) * effectiveLenKm);

  let cumulativeKm = 0;
  const segments = [];

  for (let i = 0; i < count; i++) {
    const segNum = i + 1;
    const lenKm = lengths[i];
    const startKm = cumulativeKm;
    const endKm = Math.min(effectiveLenKm, cumulativeKm + lenKm);
    cumulativeKm = endKm;

    // Exact Turf.js slice along the real curved OSM LineString
    const sliced = turf.lineSliceAlong(corridorLine, startKm, Math.max(startKm + 0.01, endKm), {
      units: 'kilometers',
    });
    const coords = sliced.geometry.coordinates;
    const midPt = turf.along(corridorLine, (startKm + endKm) * 0.5, { units: 'kilometers' });
    const segBbox = turf.bbox(sliced);

    const activeZone = safetyZoneSpecs.find((z) => segNum >= z.startSeg && segNum <= z.endSeg);

    let decision = 'MONITOR';
    let roadContext = 'Open rural highway';

    if (corridor.id === 'nh-332') {
      if (segNum === 42) {
        decision = 'VERIFY_FIRST';
        roadContext = 'Village junction';
      } else if (segNum >= 40 && segNum <= 44) {
        decision = 'VERIFY_FIRST';
        roadContext =
          segNum === 41 || segNum === 43 ? 'Village junction approach' : 'Village ribbon settlement';
      } else if (segNum === 17 || segNum === 18) {
        decision = 'PRIORITY_REVIEW';
        roadContext = 'School crossing zone';
      } else if (segNum === 16 || segNum === 19) {
        decision = 'VERIFY_FIRST';
        roadContext = 'School zone transition';
      } else if (segNum === 65 || segNum === 66) {
        decision = 'VERIFY_FIRST';
        roadContext = 'Valavanur market approach';
      } else if (segNum === 67) {
        decision = 'PRIORITY_REVIEW';
        roadContext = 'Town commercial frontage';
      } else if (segNum === 31 || segNum === 54) {
        decision = 'CANNOT_ASSESS';
        roadContext = 'Culvert & vegetated verge';
      } else if (segNum === 14 || segNum === 59) {
        decision = 'VERIFY_FIRST';
        roadContext = 'Minor rural intersection';
      } else if (segNum <= 6) {
        roadContext = 'Koliyanur semi-urban exit';
      } else if (segNum >= 70) {
        roadContext = 'Valavanur urban fringe';
      }
    } else {
      if (segNum === 58) {
        decision = 'VERIFY_FIRST';
        roadContext = 'Oragadam link village junction';
      } else if (segNum >= 56 && segNum <= 60) {
        decision = 'VERIFY_FIRST';
        roadContext = 'Village junction approach';
      } else if (segNum >= 23 && segNum <= 25) {
        decision = 'PRIORITY_REVIEW';
        roadContext = 'School frontage & bus stop';
      } else if (segNum >= 93 && segNum <= 96) {
        decision = 'PRIORITY_REVIEW';
        roadContext = 'Thirukazhukundram town approach';
      } else if (segNum === 41 || segNum === 42 || segNum === 76 || segNum === 77) {
        decision = 'VERIFY_FIRST';
        roadContext = segNum < 50 ? 'Puliyur hamlet frontage' : 'Temple footpath crossing';
      } else if (segNum === 15 || segNum === 49 || segNum === 83) {
        decision = 'CANNOT_ASSESS';
        roadContext = 'Occluded canopy stretch';
      } else if (segNum <= 10) {
        roadContext = 'Chengalpattu outer corridor';
      } else if (segNum >= 98) {
        roadContext = 'Thirukazhukundram town edge';
      }
    }

    // Adaptive contextual geographical buffer radius (30m–60m on each side)
    const bufferRadiusMeters =
      roadContext.toLowerCase().includes('junction') ||
      roadContext.toLowerCase().includes('school') ||
      roadContext.toLowerCase().includes('market')
        ? 55
        : decision === 'PRIORITY_REVIEW' || decision === 'VERIFY_FIRST'
          ? 48
          : 38;

    const isRefVerify =
      (corridor.id === 'nh-332' && segNum === 42) || (corridor.id === 'sh-58' && segNum === 58);

    let postedSpeedLimitKmh = null;
    if (decision === 'MONITOR' && rng() > 0.35) {
      postedSpeedLimitKmh = corridor.id === 'nh-332' ? 80 : 60;
    } else if (decision === 'PRIORITY_REVIEW' && rng() > 0.5) {
      postedSpeedLimitKmh = 50;
    }
    if (isRefVerify || decision === 'CANNOT_ASSESS') {
      postedSpeedLimitKmh = null;
    }

    let preliminaryBenchmarkKmh = null;
    if (decision === 'MONITOR') {
      preliminaryBenchmarkKmh = corridor.id === 'nh-332' ? 65 : 55;
    } else if (decision === 'PRIORITY_REVIEW') {
      preliminaryBenchmarkKmh = 40;
    } else if (decision === 'VERIFY_FIRST' && !isRefVerify && rng() > 0.55) {
      preliminaryBenchmarkKmh = 50;
    }

    let operatingSpeedKmh = null;
    if (decision !== 'CANNOT_ASSESS') {
      const baseOp =
        decision === 'PRIORITY_REVIEW'
          ? 64 + Math.round(rng() * 11)
          : decision === 'VERIFY_FIRST'
            ? 56 + Math.round(rng() * 12)
            : 60 + Math.round(rng() * 14);
      operatingSpeedKmh = isRefVerify ? null : baseOp;
    }

    const evidenceCompletenessPct =
      decision === 'CANNOT_ASSESS'
        ? 18 + Math.round(rng() * 16)
        : isRefVerify
          ? 46
          : decision === 'VERIFY_FIRST'
            ? 44 + Math.round(rng() * 18)
            : decision === 'PRIORITY_REVIEW'
              ? 76 + Math.round(rng() * 16)
              : 78 + Math.round(rng() * 18);

    const priorityScore =
      decision === 'PRIORITY_REVIEW'
        ? 78 + Math.round(rng() * 18)
        : decision === 'VERIFY_FIRST'
          ? 56 + Math.round(rng() * 19)
          : decision === 'CANNOT_ASSESS'
            ? null
            : 22 + Math.round(rng() * 24);

    const vruRisk =
      decision === 'PRIORITY_REVIEW'
        ? 74 + Math.round(rng() * 22)
        : decision === 'VERIFY_FIRST'
          ? 54 + Math.round(rng() * 24)
          : decision === 'CANNOT_ASSESS'
            ? null
            : 18 + Math.round(rng() * 26);

    const openHighwayRisk =
      decision === 'CANNOT_ASSESS'
        ? null
        : decision === 'MONITOR'
          ? 34 + Math.round(rng() * 24)
          : 48 + Math.round(rng() * 30);

    const uncertaintySpreadKmh =
      decision === 'CANNOT_ASSESS'
        ? 18 + Math.round(rng() * 6)
        : isRefVerify
          ? 12.5
          : decision === 'VERIFY_FIRST'
            ? Number((9.5 + rng() * 5.0).toFixed(1))
            : Number((3.8 + rng() * 3.6).toFixed(1));

    const verificationStatus =
      decision === 'VERIFY_FIRST'
        ? 'Field verification pending'
        : decision === 'PRIORITY_REVIEW'
          ? 'Escalated for safety audit'
          : decision === 'CANNOT_ASSESS'
            ? 'Blocked — evidence missing'
            : 'Screened — routine monitoring';

    segments.push({
      id: `${corridor.id}-seg-${segNum}`,
      segmentNumber: segNum,
      corridorId: corridor.id,
      roadContext,
      decision,
      startKm: Number(startKm.toFixed(3)),
      endKm: Number(endKm.toFixed(3)),
      lengthKm: Number(lenKm.toFixed(3)),
      bufferRadiusMeters,
      coordinates: coords, // Authentic curved OSM LineString coordinates
      gpsStart: coords[0],
      gpsMid: midPt.geometry.coordinates,
      gpsEnd: coords[coords.length - 1],
      bbox: segBbox,
      lineFeature: sliced,
      recordedPostedLimitKmh: postedSpeedLimitKmh,
      preliminaryBenchmarkKmh,
      operatingSpeedKmh,
      syntheticDemoSpeedKmh: Math.round(52 + rng() * 26),
      evidenceCompletenessPct,
      priorityScore,
      vruRisk,
      openHighwayRisk,
      uncertaintySpreadKmh,
      verificationStatus,
      safetyZoneId: activeZone ? activeZone.id : null,
      safetyZoneName: activeZone ? activeZone.name : null,
      riskContributors: buildRiskContributors(decision, roadContext, segNum),
      evidenceItems: buildEvidenceItems(decision, postedSpeedLimitKmh, operatingSpeedKmh, isRefVerify),
      recommendations: buildRecommendations(decision, roadContext, postedSpeedLimitKmh),
      uncertaintyBreakdown: {
        signageConfidence: postedSpeedLimitKmh ? 'Verified record' : 'Unverified / Missing',
        speedSampleSize: operatingSpeedKmh ? 140 + Math.round(rng() * 320) : 0,
        geometrySource: 'Authentic OSM highway centerline via Turf.js',
        confidenceIntervalKmh:
          preliminaryBenchmarkKmh !== null
            ? [
                Math.max(30, Math.round(preliminaryBenchmarkKmh - uncertaintySpreadKmh * 0.5)),
                Math.round(preliminaryBenchmarkKmh + uncertaintySpreadKmh * 0.5),
              ]
            : null,
      },
    });
  }

  // Build real curved GeoJSON polygons for Safety Review Zones using Turf.js buffer
  const safetyZones = safetyZoneSpecs.map((zone) => {
    const startSegObj = segments.find((s) => s.segmentNumber === zone.startSeg) || segments[0];
    const endSegObj = segments.find((s) => s.segmentNumber === zone.endSeg) || segments[segments.length - 1];
    const zoneLine = turf.lineSliceAlong(corridorLine, startSegObj.startKm, endSegObj.endKm, {
      units: 'kilometers',
    });
    const polygon = turf.buffer(zoneLine, zone.bufferMeters / 1000, {
      units: 'kilometers',
      steps: 18,
    });
    const center = turf.centroid(polygon).geometry.coordinates;
    return {
      ...zone,
      polygon,
      gpsCenter: center,
    };
  });

  // Anchor POIs laterally perpendicular to the actual highway curve using Turf.js bearing/destination
  const landmarks = poiSpecs.map((poi) => {
    const seg = segments.find((s) => s.segmentNumber === poi.segmentNumber) || segments[0];
    const bearing = turf.bearing(turf.point(seg.gpsStart), turf.point(seg.gpsEnd));
    const perpBearing = bearing + (poi.offsetMeters >= 0 ? 90 : -90);
    const offsetPt = turf.destination(
      turf.point(seg.gpsMid),
      Math.abs(poi.offsetMeters) / 1000,
      perpBearing,
      { units: 'kilometers' }
    );
    return {
      ...poi,
      gpsPos: offsetPt.geometry.coordinates,
      isIllustrativePoi: true,
    };
  });

  const decisionCounts = segments.reduce(
    (acc, seg) => {
      acc[seg.decision] = (acc[seg.decision] || 0) + 1;
      return acc;
    },
    { MONITOR: 0, VERIFY_FIRST: 0, PRIORITY_REVIEW: 0, CANNOT_ASSESS: 0 }
  );

  const avgEvidence = Math.round(
    segments.reduce((sum, s) => sum + s.evidenceCompletenessPct, 0) / segments.length
  );
  const scoredSegments = segments.filter((s) => s.priorityScore !== null);
  const avgPriorityScore = Math.round(
    scoredSegments.reduce((sum, s) => sum + s.priorityScore, 0) / Math.max(1, scoredSegments.length)
  );
  const rankedSegments = [...segments]
    .filter((s) => s.priorityScore !== null)
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 12);

  const bundle = {
    corridor: {
      ...corridor,
      bbox: corridorBbox,
      centerGps: [
        (corridorBbox[0] + corridorBbox[2]) * 0.5,
        (corridorBbox[1] + corridorBbox[3]) * 0.5,
      ],
      startCoord: corridorLine.geometry.coordinates[0],
      endCoord: corridorLine.geometry.coordinates[corridorLine.geometry.coordinates.length - 1],
    },
    corridorLine,
    regionalCutoutPolygon,
    segments,
    landmarks,
    safetyZones,
    summary: {
      decisionCounts,
      avgEvidenceCompletenessPct: avgEvidence,
      avgPriorityScore,
      totalLengthKm: corridor.lengthKm,
      segmentCount: corridor.segmentCount,
      unverifiedLimitCount: segments.filter((s) => s.recordedPostedLimitKmh === null).length,
      pipelineStatus: 'Authentic OSM geometry · Preview screening metrics',
    },
    rankedSegments,
    isPreviewScreeningData: true,
  };

  BUNDLE_CACHE.set(corridor.id, bundle);
  return bundle;
}

export function getSegmentColour(segment, colourMode, useSyntheticDemo = false) {
  if (!segment) return '#A3AAB8';

  if (colourMode === 'decision') {
    return DECISION_META[segment.decision]?.color || '#A3AAB8';
  }
  if (colourMode === 'priorityScore') {
    const v = segment.priorityScore;
    if (v === null || v === undefined) return '#A3AAB8';
    if (v >= 75) return '#FF4D61';
    if (v >= 52) return '#FFB547';
    return '#35E5AA';
  }
  if (colourMode === 'vruRisk') {
    const v = segment.vruRisk;
    if (v === null || v === undefined) return '#A3AAB8';
    if (v >= 70) return '#FF4D61';
    if (v >= 48) return '#FFB547';
    return '#38D9E6';
  }
  if (colourMode === 'openHighwayRisk') {
    const v = segment.openHighwayRisk;
    if (v === null || v === undefined) return '#A3AAB8';
    if (v >= 68) return '#FF4D61';
    if (v >= 48) return '#FFB547';
    return '#35E5AA';
  }
  if (colourMode === 'operatingSpeed') {
    const v = useSyntheticDemo ? segment.syntheticDemoSpeedKmh : segment.operatingSpeedKmh;
    if (v === null || v === undefined) return '#A3AAB8';
    if (v >= 72) return '#FF4D61';
    if (v >= 60) return '#FFB547';
    return '#38D9E6';
  }
  if (colourMode === 'uncertaintySpread') {
    const v = segment.uncertaintySpreadKmh;
    if (v === null || v === undefined) return '#A3AAB8';
    if (v >= 14) return '#FF4D61';
    if (v >= 9) return '#FFB547';
    return '#35E5AA';
  }
  return '#35E5AA';
}

const LIVE_CORRIDOR_LIST_CACHE = { corridors: null };

function humanizeContextLabel(raw = '') {
  return String(raw || 'rural_highway')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function mapBackendCorridorSummary(c) {
  const ref = String(c.highwayRef || c.name || '').toUpperCase();
  const isNh332 = ref.includes('332') || String(c.name || '').toLowerCase().includes('koliyanur');
  const isSh58 = ref.includes('58') || String(c.name || '').toLowerCase().includes('chengalpattu');
  const slug = isNh332 ? 'nh-332' : isSh58 ? 'sh-58' : String(c._id);
  const metaMatch = CORRIDORS_CATALOG.find((x) => x.id === slug);
  return {
    id: String(c._id),
    slug,
    code: c.highwayRef || metaMatch?.code || 'CORRIDOR',
    name: c.name || metaMatch?.name || 'Tamil Nadu Rural Corridor',
    roadName: metaMatch?.roadName || c.name || 'Tamil Nadu Rural Highway',
    district: c.stateRegion || metaMatch?.district || 'Tamil Nadu',
    regionLabel: metaMatch?.regionLabel || c.stateRegion || 'Tamil Nadu, India',
    roadClass: metaMatch?.roadClass || (isNh332 ? 'National Highway' : 'State Highway'),
    startLabel: metaMatch?.startLabel || 'Corridor Start',
    endLabel: metaMatch?.endLabel || 'Corridor End',
    executiveSummary:
      c.description ||
      metaMatch?.executiveSummary ||
      'Real OpenStreetMap rural corridor assessed by SpeedTwin MERN backend.',
    geometrySource: metaMatch?.geometrySource || 'Real cached OpenStreetMap highway centerline (MongoDB)',
    lengthKm: Number(c.totalLengthKm || metaMatch?.lengthKm || 0),
    segmentCount: Number(c.segmentCount || metaMatch?.segmentCount || 0),
    bbox: Array.isArray(c.bbox) && c.bbox.length === 4 ? c.bbox : metaMatch?.bbox || null,
    summaryTag: c.description || metaMatch?.summaryTag || 'Real OpenStreetMap rural corridor from MongoDB',
    dataTier: c.dataTier ?? 0,
    provenance: 'CONNECTED_BACKEND',
  };
}

function transformLiveBackendBundle(corridorMeta, raw) {
  const backendCorridor = raw.corridor || {};
  const rawSegments = Array.isArray(raw.segments) ? raw.segments : [];
  const rawZones = Array.isArray(raw.zones) ? raw.zones : [];
  const corridorId = String(backendCorridor._id || corridorMeta.id);

  // Build connected corridor centerline from real MongoDB segment geometries
  const allCoords = [];
  rawSegments.forEach((seg, idx) => {
    const pts = seg.geometry?.coordinates || [];
    pts.forEach((pt, pIdx) => {
      if (idx > 0 && pIdx === 0 && allCoords.length > 0) {
        const last = allCoords[allCoords.length - 1];
        if (last[0] === pt[0] && last[1] === pt[1]) return;
      }
      allCoords.push(pt);
    });
  });

  const corridorLine =
    allCoords.length >= 2
      ? turf.lineString(allCoords)
      : turf.lineString([
          [79.51, 11.93],
          [79.58, 11.92],
        ]);
  const corridorBbox =
    Array.isArray(backendCorridor.bbox) && backendCorridor.bbox.length === 4
      ? backendCorridor.bbox
      : turf.bbox(corridorLine);
  const regionalCutoutPolygon = turf.bboxPolygon([
    corridorBbox[0] - 0.014,
    corridorBbox[1] - 0.012,
    corridorBbox[2] + 0.014,
    corridorBbox[3] + 0.012,
  ]);

  const segments = rawSegments.map((seg, idx) => {
    const segNum = (seg.sequenceIndex ?? idx) + 1;
    const coords =
      Array.isArray(seg.geometry?.coordinates) && seg.geometry.coordinates.length >= 2
        ? seg.geometry.coordinates
        : [
            seg.startCoordinate || [79.54, 11.92],
            seg.endCoordinate || [79.541, 11.921],
          ];
    const lineFeature = turf.lineString(coords);
    const segBbox = turf.bbox(lineFeature);
    const gpsMid =
      Array.isArray(seg.centroid?.coordinates) && seg.centroid.coordinates.length === 2
        ? seg.centroid.coordinates
        : turf.along(lineFeature, turf.length(lineFeature, { units: 'kilometers' }) * 0.5, {
            units: 'kilometers',
          }).geometry.coordinates;

    const qs = seg.quickSummary || {};
    const inf = seg.infrastructure || {};
    const cf = seg.contextualFeatures || {};
    const bm = seg.benchmark || {};
    const sp = seg.speedEstimate || {};
    const decision = qs.decisionClass || 'CANNOT_ASSESS';
    const roadContext = humanizeContextLabel(seg.primaryContext || 'open_undivided_highway');

    const postedLimit = inf.postedSpeedKmh ?? null;
    const preliminaryBench = bm.candidateBenchmarkKmh ?? null;
    const opSpeed =
      sp.provenanceStatus === 'OBSERVED' || sp.provenanceStatus === 'INFERRED'
        ? sp.v85SpeedKmh ?? sp.centralEstimateKmh ?? sp.meanSpeedKmh ?? null
        : null;
    const spreadKmh =
      Array.isArray(sp.uncertaintyIntervalKmh) && sp.uncertaintyIntervalKmh.length === 2
        ? Number(Math.abs(sp.uncertaintyIntervalKmh[1] - sp.uncertaintyIntervalKmh[0]).toFixed(1))
        : qs.uncertaintyLower != null && qs.uncertaintyUpper != null
          ? Number(Math.abs(qs.uncertaintyUpper - qs.uncertaintyLower).toFixed(1))
          : 12.0;
    const evidencePct = Math.round((qs.evidenceCompleteness ?? 0.35) * 100);

    const riskContributors = [];
    if ((cf.junctionCount75m || 0) > 0) {
      riskContributors.push({
        factor: `At-grade junction activity (${cf.junctionCount75m} leg(s) within 75 m)`,
        weight: 0.38,
        severity: cf.junctionCount75m >= 3 ? 'high' : 'medium',
      });
    }
    if ((cf.curvatureDegPer100m || 0) >= 12) {
      riskContributors.push({
        factor: `Horizontal curvature (${Number(cf.curvatureDegPer100m).toFixed(1)}°/100m)`,
        weight: 0.32,
        severity: cf.curvatureDegPer100m >= 20 ? 'high' : 'medium',
      });
    }
    if (cf.nearestSchoolDistM != null && cf.nearestSchoolDistM <= 250) {
      riskContributors.push({
        factor: `Mapped school proximity (${Math.round(cf.nearestSchoolDistM)} m — ${cf.nearestSchoolName || 'OSM school'})`,
        weight: 0.42,
        severity: 'high',
      });
    }
    if ((cf.buildingCount60m || 0) >= 4) {
      riskContributors.push({
        factor: `Roadside settlement frontage (${cf.buildingCount60m} buildings within 60 m)`,
        weight: 0.3,
        severity: cf.buildingCount60m >= 10 ? 'high' : 'medium',
      });
    }
    if (riskContributors.length === 0) {
      riskContributors.push({
        factor: qs.explanation || 'Baseline highway screening profile (missing field attributes remain UNKNOWN)',
        weight: 0.4,
        severity: decision === 'PRIORITY_REVIEW' ? 'high' : decision === 'VERIFY_FIRST' ? 'medium' : 'low',
      });
    }

    const evidenceItems = [
      {
        id: 'posted-signage',
        label: 'OSM / Verified Posted Speed Limit',
        status: postedLimit != null ? 'available' : 'missing',
        value: postedLimit != null ? `${postedLimit} km/h (OSM tag — verify physically)` : 'Unknown — not confirmed',
      },
      {
        id: 'operating-speed',
        label: 'Operating Speed Observations',
        status: opSpeed != null ? 'available' : 'pending',
        value:
          opSpeed != null
            ? `${Math.round(opSpeed)} km/h (${sp.provenanceStatus})`
            : 'Missing — field speed survey required',
      },
      {
        id: 'road-geometry',
        label: 'OpenStreetMap Geometry & Curvature',
        status: 'available',
        value: `${Math.round(seg.lengthMetres || 100)} m · ${Number(cf.curvatureDegPer100m || 0).toFixed(1)}°/100m`,
      },
      {
        id: 'infrastructure',
        label: 'Cross-Section & Pedestrian Separation',
        status: inf.pedestrianSeparation && inf.pedestrianSeparation !== 'UNKNOWN' ? 'available' : 'missing',
        value: `Median: ${inf.medianAvailable || 'UNKNOWN'} · Shoulder: ${inf.pavedShoulder || 'UNKNOWN'} · Ped: ${inf.pedestrianSeparation || 'UNKNOWN'}`,
      },
    ];

    const recommendations = (bm.applicableRules || []).slice(0, 3).map((r, rIdx) => ({
      id: `rule-${seg._id}-${rIdx}`,
      title: r,
      priority: decision === 'PRIORITY_REVIEW' ? 'High' : 'Medium',
      detail: 'Derived from SpeedTwin Safe System contextual screening rules (engineering review required).',
    }));

    return {
      id: String(seg._id),
      segmentCode: seg.segmentCode,
      segmentNumber: segNum,
      corridorId,
      roadContext,
      primaryContext: seg.primaryContext,
      roadClassification: seg.roadClassification || 'primary',
      decision,
      startKm: Number((seg.chainageStartKm ?? (segNum - 1) * 0.1).toFixed(3)),
      endKm: Number((seg.chainageEndKm ?? segNum * 0.1).toFixed(3)),
      lengthKm: Number(((seg.lengthMetres || 100) / 1000).toFixed(3)),
      bufferRadiusMeters: 60,
      coordinates: coords,
      gpsStart: coords[0],
      gpsMid,
      gpsEnd: coords[coords.length - 1],
      bbox: segBbox,
      lineFeature,
      recordedPostedLimitKmh: postedLimit,
      preliminaryBenchmarkKmh: preliminaryBench,
      operatingSpeedKmh: opSpeed != null ? Math.round(opSpeed) : null,
      syntheticDemoSpeedKmh: null,
      evidenceCompletenessPct: evidencePct,
      priorityScore: qs.safetyPriorityScore != null ? Math.round(qs.safetyPriorityScore) : null,
      vruRisk: qs.vruRisk != null ? Math.round(qs.vruRisk) : null,
      openHighwayRisk: qs.openHighwayRisk != null ? Math.round(qs.openHighwayRisk) : null,
      uncertaintySpreadKmh: spreadKmh,
      curvatureDeg: Number(cf.curvatureDegPer100m || 0),
      junctionDensity: Number(cf.junctionCount75m || 0),
      buildingCount60m: Number(cf.buildingCount60m || 0),
      nearestSchoolDistM: cf.nearestSchoolDistM ?? null,
      nearestHospitalDistM: cf.nearestHospitalDistM ?? null,
      infrastructure: inf,
      contextualFeatures: cf,
      verificationStatus:
        decision === 'VERIFY_FIRST'
          ? 'Field verification pending'
          : decision === 'PRIORITY_REVIEW'
            ? 'Escalated for safety audit'
            : decision === 'CANNOT_ASSESS'
              ? 'Blocked — evidence missing'
              : 'Screened — routine monitoring',
      safetyZoneId: null,
      safetyZoneName: null,
      riskContributors,
      evidenceItems,
      recommendations,
      uncertaintyBreakdown: {
        signageConfidence: postedLimit != null ? 'OSM recorded (unverified)' : 'Unverified / Missing',
        speedSampleSize: sp.sampleSize || 0,
        geometrySource: 'Real cached OpenStreetMap highway centerline (MongoDB)',
        confidenceIntervalKmh:
          Array.isArray(bm.benchmarkRangeKmh) && bm.benchmarkRangeKmh.length === 2
            ? bm.benchmarkRangeKmh
            : null,
      },
      provenance: 'CONNECTED_BACKEND',
    };
  });

  // Map real backend SafetyZones onto Turf polygons
  const safetyZones = rawZones.map((z, idx) => {
    const startIdx = Math.max(0, Math.min(segments.length - 1, Number(z.startSegmentIndex ?? 0)));
    const endIdx = Math.max(startIdx, Math.min(segments.length - 1, Number(z.endSegmentIndex ?? startIdx)));
    const startSegObj = segments[startIdx];
    const endSegObj = segments[endIdx];
    let polygon = null;
    let gpsCenter = startSegObj?.gpsMid || [corridorBbox[0], corridorBbox[1]];
    try {
      const zoneLine = turf.lineSliceAlong(
        corridorLine,
        Math.max(0, startSegObj.startKm),
        Math.max(startSegObj.startKm + 0.05, endSegObj.endKm),
        { units: 'kilometers' }
      );
      polygon = turf.buffer(zoneLine, 0.075, { units: 'kilometers', steps: 14 });
      gpsCenter = turf.centroid(polygon).geometry.coordinates;
    } catch {
      polygon = null;
    }
    const zoneId = String(z._id || `zone-${idx}`);
    for (let k = startIdx; k <= endIdx; k += 1) {
      if (segments[k]) {
        segments[k].safetyZoneId = zoneId;
        segments[k].safetyZoneName = z.zoneName || z.name || `Safety Zone ${idx + 1}`;
      }
    }
    const zoneSeverity =
      z.dominantDecision ||
      (z.proposedZoneBenchmarkKmh != null && z.proposedZoneBenchmarkKmh <= 50
        ? 'PRIORITY_REVIEW'
        : 'VERIFY_FIRST');
    return {
      id: zoneId,
      name: z.zoneName || z.name || `Safety Zone ${idx + 1}`,
      startSeg: startIdx + 1,
      endSeg: endIdx + 1,
      bufferMeters: 75,
      severity: zoneSeverity,
      note:
        z.rationale ||
        `Continuous rural speed zone (${humanizeContextLabel(z.dominantContext || 'rural_highway')})`,
      proposedBenchmarkKmh: z.proposedZoneBenchmarkKmh ?? null,
      dominantContext: z.dominantContext || 'rural_highway',
      polygon,
      gpsCenter,
    };
  });

  // Extract genuine OSM-mapped landmarks directly from RoadSegment contextualFeatures (zero fabricated POIs)
  const landmarks = [];
  const seenPoiNames = new Set();
  for (const seg of segments) {
    const cf = seg.contextualFeatures || {};
    if (cf.nearestSchoolDistM != null && cf.nearestSchoolDistM <= 180) {
      const key = `school-${cf.nearestSchoolName || seg.segmentNumber}`;
      if (!seenPoiNames.has(key)) {
        seenPoiNames.add(key);
        const label = cf.nearestSchoolName || `Mapped School (Seg ${seg.segmentNumber})`;
        landmarks.push({
          id: `osm-school-${seg.id}`,
          type: 'school',
          name: label,
          label,
          detail: `OpenStreetMap school within ${Math.round(cf.nearestSchoolDistM)} m of centerline`,
          segmentNumber: seg.segmentNumber,
          gpsPos: seg.gpsMid,
          isIllustrativePoi: false,
        });
      }
    }
    if (cf.nearestHospitalDistM != null && cf.nearestHospitalDistM <= 250) {
      const key = `hosp-${cf.nearestHospitalName || seg.segmentNumber}`;
      if (!seenPoiNames.has(key)) {
        seenPoiNames.add(key);
        const label = cf.nearestHospitalName || `Mapped Clinic/Hospital (Seg ${seg.segmentNumber})`;
        landmarks.push({
          id: `osm-hosp-${seg.id}`,
          type: 'hospital',
          name: label,
          label,
          detail: `OpenStreetMap healthcare facility within ${Math.round(cf.nearestHospitalDistM)} m`,
          segmentNumber: seg.segmentNumber,
          gpsPos: seg.gpsMid,
          isIllustrativePoi: false,
        });
      }
    }
    if ((cf.busStopCount100m || 0) > 0) {
      const label = `Mapped Bus Stop (Seg ${seg.segmentNumber})`;
      landmarks.push({
        id: `osm-bus-${seg.id}`,
        type: 'bus_stop',
        name: label,
        label,
        detail: `${cf.busStopCount100m} OpenStreetMap bus stop(s) within 100 m`,
        segmentNumber: seg.segmentNumber,
        gpsPos: seg.gpsMid,
        isIllustrativePoi: false,
      });
    }
    if (cf.majorJunctionNearby || (cf.junctionCount75m || 0) >= 3) {
      const label = `Mapped Junction (${cf.junctionCount75m} legs · Seg ${seg.segmentNumber})`;
      landmarks.push({
        id: `osm-jct-${seg.id}`,
        type: 'junction',
        name: label,
        label,
        detail: `${cf.junctionCount75m || 0} intersecting road leg(s) within 75 m (OSM)`,
        segmentNumber: seg.segmentNumber,
        gpsPos: seg.gpsMid,
        isIllustrativePoi: false,
      });
    }
    if ((cf.crossingCount100m || cf.pedestrianCrossingCount || 0) > 0) {
      const count = cf.crossingCount100m || cf.pedestrianCrossingCount;
      landmarks.push({
        id: `osm-crossing-${seg.id}`,
        type: 'pedestrian',
        name: `Pedestrian Crossing (Seg ${seg.segmentNumber})`,
        label: `Pedestrian Crossing (Seg ${seg.segmentNumber})`,
        detail: `${count} mapped pedestrian crossing(s) near segment (OSM)`,
        segmentNumber: seg.segmentNumber,
        gpsPos: seg.gpsMid,
        isIllustrativePoi: false,
      });
    }
    if ((cf.speedBreakerCount || cf.trafficCalmingCount || 0) > 0) {
      const count = cf.speedBreakerCount || cf.trafficCalmingCount;
      landmarks.push({
        id: `osm-breaker-${seg.id}`,
        type: 'speed_breaker',
        name: `Speed Breaker (Seg ${seg.segmentNumber})`,
        label: `Speed Breaker (Seg ${seg.segmentNumber})`,
        detail: `${count} mapped traffic calming / speed breaker feature(s) (OSM)`,
        segmentNumber: seg.segmentNumber,
        gpsPos: seg.gpsMid,
        isIllustrativePoi: false,
      });
    }
    if ((cf.trafficSignalCount || cf.signalCount100m || 0) > 0) {
      const count = cf.trafficSignalCount || cf.signalCount100m;
      landmarks.push({
        id: `osm-signal-${seg.id}`,
        type: 'traffic_signal',
        name: `Traffic Signal (Seg ${seg.segmentNumber})`,
        label: `Traffic Signal (Seg ${seg.segmentNumber})`,
        detail: `${count} mapped traffic signal(s) near segment (OSM)`,
        segmentNumber: seg.segmentNumber,
        gpsPos: seg.gpsMid,
        isIllustrativePoi: false,
      });
    }
    if (cf.roundaboutNearby || (cf.roundaboutCount || 0) > 0) {
      landmarks.push({
        id: `osm-roundabout-${seg.id}`,
        type: 'roundabout',
        name: `Roundabout (Seg ${seg.segmentNumber})`,
        label: `Roundabout (Seg ${seg.segmentNumber})`,
        detail: 'Mapped highway roundabout geometry (OSM)',
        segmentNumber: seg.segmentNumber,
        gpsPos: seg.gpsMid,
        isIllustrativePoi: false,
      });
    }
  }

  const decisionCounts = segments.reduce(
    (acc, seg) => {
      acc[seg.decision] = (acc[seg.decision] || 0) + 1;
      return acc;
    },
    { MONITOR: 0, VERIFY_FIRST: 0, PRIORITY_REVIEW: 0, CANNOT_ASSESS: 0 }
  );
  const avgEvidence = segments.length
    ? Math.round(segments.reduce((sum, s) => sum + s.evidenceCompletenessPct, 0) / segments.length)
    : 0;
  const scoredSegments = segments.filter((s) => s.priorityScore !== null);
  const avgPriorityScore = scoredSegments.length
    ? Math.round(scoredSegments.reduce((sum, s) => sum + s.priorityScore, 0) / scoredSegments.length)
    : 0;
  const rankedSegments = [...segments]
    .filter((s) => s.priorityScore !== null)
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 12);

  return {
    corridor: {
      ...corridorMeta,
      id: corridorId,
      bbox: corridorBbox,
      centerGps: [
        (corridorBbox[0] + corridorBbox[2]) * 0.5,
        (corridorBbox[1] + corridorBbox[3]) * 0.5,
      ],
      startCoord: corridorLine.geometry.coordinates[0],
      endCoord: corridorLine.geometry.coordinates[corridorLine.geometry.coordinates.length - 1],
      lengthKm: Number(backendCorridor.totalLengthKm || corridorMeta.lengthKm || 0),
      segmentCount: segments.length,
    },
    corridorLine,
    regionalCutoutPolygon,
    segments,
    landmarks,
    safetyZones,
    summary: {
      decisionCounts,
      avgEvidenceCompletenessPct: avgEvidence,
      avgPriorityScore,
      totalLengthKm: Number(backendCorridor.totalLengthKm || corridorMeta.lengthKm || 0),
      segmentCount: segments.length,
      unverifiedLimitCount: segments.filter((s) => s.recordedPostedLimitKmh === null).length,
      pipelineStatus: 'Connected SpeedTwin MERN Backend · Authentic OSM Corridor Data',
    },
    rankedSegments,
    isPreviewScreeningData: false,
    provenance: 'CONNECTED_BACKEND',
  };
}

export const previewDataAdapter = {
  async fetchCorridors() {
    if (isBackendConfigured()) {
      const res = await speedtwinApi.corridors.list();
      if (!res.ok) {
        throw new Error(res.error || 'Failed to load corridors from SpeedTwin MERN backend.');
      }
      const mapped = (res.data?.corridors || []).map(mapBackendCorridorSummary);
      LIVE_CORRIDOR_LIST_CACHE.corridors = mapped;
      return mapped;
    }
    return CORRIDORS_CATALOG;
  },

  async fetchCorridorBundle(corridorId) {
    if (isBackendConfigured()) {
      let targetId = corridorId;
      let corridors = LIVE_CORRIDOR_LIST_CACHE.corridors;
      if (!corridors) {
        corridors = await this.fetchCorridors();
      }
      const match = corridors.find(
        (c) => c.id === corridorId || c.slug === corridorId || c.code.toLowerCase() === String(corridorId || '').toLowerCase()
      );
      if (match) targetId = match.id;
      if (!isValidMongoObjectId(targetId) && corridors[0]?.id) {
        targetId = corridors[0].id;
      }

      const res = await speedtwinApi.corridors.mapBundle(targetId);
      if (!res.ok || !res.data) {
        throw new Error(res.error || `Failed to load corridor map-bundle (${targetId}) from backend.`);
      }
      const meta = match || mapBackendCorridorSummary(res.data.corridor || { _id: targetId });
      const liveBundle = transformLiveBackendBundle(meta, res.data);
      BUNDLE_CACHE.set(targetId, liveBundle);
      if (meta.slug) BUNDLE_CACHE.set(meta.slug, liveBundle);
      return liveBundle;
    }
    return buildCorridorBundle(corridorId);
  },

  async runScreeningPipeline(corridorId) {
    if (isBackendConfigured()) {
      const res = await speedtwinApi.corridors.analyse(corridorId);
      if (!res.ok) {
        throw new Error(res.error || 'Corridor analysis pipeline failed on backend (sign in as Engineer if required).');
      }
      return this.fetchCorridorBundle(corridorId);
    }
    await new Promise((resolve) => setTimeout(resolve, 550));
    const bundle = buildCorridorBundle(corridorId);
    return {
      ...bundle,
      summary: {
        ...bundle.summary,
        pipelineStatus: 'Screening refreshed (Preview metrics)',
      },
    };
  },
};
