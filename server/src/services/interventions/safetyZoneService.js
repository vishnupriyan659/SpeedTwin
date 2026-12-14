import * as turf from '@turf/turf';
import { roundTo } from '../../utils/stats.js';

/**
 * IRC-Based Candidate Safety-Zone Designer (Section 27)
 * Clusters adjacent flagged segments sharing functional safety contexts into candidate
 * engineering review zones with transition buffers and IRC:99 / IRC:67 / IRC:103 checklists.
 */
export function generateCandidateSafetyZones(corridorId, segments = [], countryPack = {}) {
  const ordered = [...segments].sort((a, b) => a.sequenceIndex - b.sequenceIndex);
  const zones = [];
  let currentGroup = [];
  let currentZoneType = null;

  const flushGroup = () => {
    if (currentGroup.length === 0 || !currentZoneType) {
      currentGroup = [];
      currentZoneType = null;
      return;
    }

    const first = currentGroup[0];
    const last = currentGroup[currentGroup.length - 1];
    const mergedCoords = [];
    for (const seg of currentGroup) {
      for (const c of seg.geometry.coordinates) {
        const prev = mergedCoords[mergedCoords.length - 1];
        if (!prev || prev[0] !== c[0] || prev[1] !== c[1]) {
          mergedCoords.push(c);
        }
      }
    }

    // Create buffered polygon envelope (45m corridor buffer) for map visualization
    let zoneGeometry = {
      type: 'LineString',
      coordinates: mergedCoords
    };
    try {
      const buffered = turf.buffer(turf.lineString(mergedCoords), 0.045, { units: 'kilometers' });
      if (buffered && buffered.geometry) {
        zoneGeometry = buffered.geometry;
      }
    } catch {
      // keep LineString fallback
    }

    const totalLen = roundTo(
      currentGroup.reduce((acc, s) => acc + (s.lengthMetres || 100), 0),
      1
    );
    const minBench = Math.min(
      ...currentGroup.map((s) => s.benchmark?.candidateBenchmarkKmh || 50)
    );

    const meta = buildZoneMetadata(currentZoneType, currentGroup, zones.length + 1);

    zones.push({
      corridorId,
      zoneCode: `SZ-${String(zones.length + 1).padStart(2, '0')}`,
      name: meta.name,
      zoneType: currentZoneType,
      segmentIds: currentGroup.map((s) => s._id),
      segmentCodes: currentGroup.map((s) => s.segmentCode),
      chainageStartKm: first.chainageStartKm,
      chainageEndKm: last.chainageEndKm,
      totalLengthMetres: totalLen,
      geometry: zoneGeometry,
      entryCoordinate: first.startCoordinate,
      exitCoordinate: last.endCoordinate,
      speedTransitionReviewAreas: [
        {
          role: 'UPSTREAM_GATEWAY_TRANSITION',
          recommendedAdvanceReviewChainageKm: roundTo(Math.max(0, first.chainageStartKm - 0.15), 3),
          coordinate: first.startCoordinate,
          note: 'Review sight distance and advance speed-transition perception cues upstream of zone entry (IRC:99-2018 concept).'
        },
        {
          role: 'DOWNSTREAM_RELEASE_TRANSITION',
          recommendedAdvanceReviewChainageKm: roundTo(last.chainageEndKm + 0.10, 3),
          coordinate: last.endCoordinate,
          note: 'Review terminal signage and opposing-direction gateway entry symmetry.'
        }
      ],
      candidateBenchmarkKmh: minBench,
      safetyConcerns: meta.safetyConcerns,
      recommendedTreatmentCategories: meta.treatmentCategories,
      candidateTreatmentIds: meta.candidateTreatmentIds,
      engineeringChecklist: meta.checklist,
      guidelineReferences: meta.guidelines
    });

    currentGroup = [];
    currentZoneType = null;
  };

  for (const seg of ordered) {
    const zType = determineCandidateZoneType(seg);
    const isFlagged =
      ['PRIORITY_REVIEW', 'VERIFY_FIRST'].includes(seg.quickSummary?.decisionClass) ||
      (seg.quickSummary?.safetyPriorityScore ?? 0) >= 38;

    if (!zType || !isFlagged) {
      flushGroup();
      continue;
    }

    if (
      currentZoneType === zType &&
      currentGroup.length > 0 &&
      seg.sequenceIndex - currentGroup[currentGroup.length - 1].sequenceIndex <= 2
    ) {
      currentGroup.push(seg);
    } else {
      flushGroup();
      currentZoneType = zType;
      currentGroup = [seg];
    }
  }
  flushGroup();

  return zones;
}

function determineCandidateZoneType(seg) {
  const ctx = seg.contexts || [];
  if (ctx.includes('school_zone')) return 'SCHOOL_SAFETY_ZONE';
  if (ctx.includes('hospital_zone')) return 'HOSPITAL_FRONTAGE_ZONE';
  if (ctx.includes('market_zone')) return 'MARKET_FRONTAGE_ZONE';
  if (
    ctx.includes('village_core') ||
    ctx.includes('village_entrance') ||
    ctx.includes('commercial_frontage') ||
    ctx.includes('residential_frontage')
  ) {
    return 'VILLAGE_TRAFFIC_CALMING_ZONE';
  }
  if (ctx.includes('junction')) return 'JUNCTION_IMPROVEMENT_ZONE';
  return null;
}

function buildZoneMetadata(zoneType, group, index) {
  const schoolName = group.find((s) => s.contextualFeatures?.nearestSchoolName)?.contextualFeatures?.nearestSchoolName;
  const hospName = group.find((s) => s.contextualFeatures?.nearestHospitalName)?.contextualFeatures?.nearestHospitalName;
  const chRange = `km ${group[0].chainageStartKm}–${group[group.length - 1].chainageEndKm}`;

  const commonChecklist = [
    {
      item: 'Verify actual Right-of-Way (ROW) boundary, drainage outfalls, and utility clearances on site.',
      required: true
    },
    {
      item: 'Measure approach stopping sight distance (SSD) and 85th-percentile free-flow speed in both directions.',
      required: true
    },
    {
      item: 'Confirm administrative highway jurisdiction (NHAI / State Highways Dept / Local Body) before design preparation.',
      required: true
    }
  ];

  switch (zoneType) {
    case 'SCHOOL_SAFETY_ZONE':
      return {
        name: `Candidate School Safety Zone #${index}${schoolName ? ` (${schoolName})` : ''} [${chRange}]`,
        safetyConcerns: [
          'Child pedestrian crossing & dispersal exposure adjacent to through-highway traffic',
          'Potential mismatch between highway operating speeds and 30 km/h VRU survivability threshold'
        ],
        treatmentCategories: ['Traffic Control & Warning', 'VRU Crossing Facility', 'Pedestrian Separation'],
        candidateTreatmentIds: ['TRT_SCHOOL_SIGNAGE', 'TRT_PED_CROSSING', 'TRT_FOOTPATH'],
        guidelines: [
          'IRC:99-2018 Guidelines for Traffic Calming Measures in Rural and Urban Areas (School Zone Principles)',
          'IRC:67-2022 Code of Practice for Road Signs',
          'IRC:103-2022 Guidelines for Pedestrian Facilities'
        ],
        checklist: [
          { item: 'Locate exact school gate entrance(s), arrival/dispersal peak hours, and student crossing desire lines.', required: true },
          { item: 'Check school bus / van stopping layby adequacy off the main carriageway.', required: true },
          ...commonChecklist
        ]
      };
    case 'HOSPITAL_FRONTAGE_ZONE':
      return {
        name: `Candidate Hospital Frontage Zone #${index}${hospName ? ` (${hospName})` : ''} [${chRange}]`,
        safetyConcerns: [
          'Vulnerable patient/visitor pedestrian crossings and emergency ambulance turning movements',
          'Roadside parking / auto-rickshaw friction reducing sightlines'
        ],
        treatmentCategories: ['VRU Crossing Facility', 'Access & Friction Control', 'Pedestrian Separation'],
        candidateTreatmentIds: ['TRT_PED_CROSSING', 'TRT_FOOTPATH', 'TRT_ACCESS_MANAGEMENT'],
        guidelines: ['IRC:103-2022 Pedestrian Facilities', 'IRC:99-2018 Traffic Calming Principles', 'IRC:67-2022'],
        checklist: [
          { item: 'Ensure traffic-calming profiles do not impede emergency ambulance access or cause excessive vertical jolt.', required: true },
          ...commonChecklist
        ]
      };
    case 'MARKET_FRONTAGE_ZONE':
      return {
        name: `Candidate Market & Commercial Frontage Zone #${index} [${chRange}]`,
        safetyConcerns: [
          'High bidirectional pedestrian crossing density, vendor encroachment, and bus/2W kerbside friction',
          'Through-traffic speed differential against slow local access movements'
        ],
        treatmentCategories: ['Access & Friction Control', 'Pedestrian Separation', 'VRU Crossing Facility'],
        candidateTreatmentIds: ['TRT_ACCESS_MANAGEMENT', 'TRT_PHYSICAL_PED_SEPARATION', 'TRT_PED_CROSSING'],
        guidelines: ['IRC:SP:84 Built-up Area Service Road & Pedestrian Guardrail Concepts', 'IRC:103-2022', 'IRC:99-2018'],
        checklist: [
          { item: 'Audit bus-stop pull-out geometry, vendor spill-over, and loading/unloading conflict points.', required: true },
          ...commonChecklist
        ]
      };
    case 'JUNCTION_IMPROVEMENT_ZONE':
      return {
        name: `Candidate Junction Safety Review Zone #${index} [${chRange}]`,
        safetyConcerns: [
          'At-grade lateral side-impact conflicts between minor road turning traffic and high-speed through flow',
          'Uncontrolled conflict points exceeding 50 km/h side-impact biomechanical threshold'
        ],
        treatmentCategories: ['Intersection Safety', 'Speed Transition Management', 'Delineation & Guidance'],
        candidateTreatmentIds: ['TRT_JUNCTION_VISIBILITY', 'TRT_RUMBLE_STRIPS', 'TRT_ROAD_MARKINGS'],
        guidelines: ['IRC:SP:41 Design of At-Grade Intersections in Rural and Urban Areas', 'IRC:99-2018', 'IRC:35-2015'],
        checklist: [
          { item: 'Inspect intersection sight triangles, minor-road approach gradient, and heavy-vehicle turning radii.', required: true },
          ...commonChecklist
        ]
      };
    default:
      return {
        name: `Candidate Village Traffic-Calming Zone #${index} [${chRange}]`,
        safetyConcerns: [
          'Abrupt open-highway to rural-habitation speed transition without clear gateway cues',
          'Mixed pedestrian, cyclist, livestock, and two-wheeler frontage exposure'
        ],
        treatmentCategories: ['Speed Transition Management', 'Pedestrian Separation', 'VRU Crossing Facility'],
        candidateTreatmentIds: ['TRT_GATEWAY_TREATMENT', 'TRT_FOOTPATH', 'TRT_PED_CROSSING'],
        guidelines: ['IRC:99-2018 Rural Settlement Gateway & Traffic Calming Concepts', 'IRC:103-2022', 'IRC:35-2015'],
        checklist: [
          { item: 'Verify settlement boundary perception points in both directions for symmetric gateway placement.', required: true },
          ...commonChecklist
        ]
      };
  }
}
