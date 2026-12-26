import * as turf from '@turf/turf';
import { Corridor, RoadSegment } from '../../models/index.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V11 Phase 2 — Automated Field Inspection Prioritisation Planner (Section 12)
 *
 * Helps road authorities allocate limited field inspection teams efficiently by ranking
 * segments using documented, explainable evidence-gap & exposure criteria.
 *
 * STRICT EPISTEMIC RULE: Never confuses evidence uncertainty with confirmed crash risk.
 * All efficiency comparisons against baselines are explicitly labelled MODELLED_INSPECTION_SIMULATION.
 */

const EQUIPMENT_CATALOG = {
  postedSpeedKmh: { equipment: 'GPS Camera + IRC:67 Sign Audit Checklist', minutes: 6 },
  operatingSpeedKmh: { equipment: 'Handheld Radar Gun / Mounted GNSS Probe', minutes: 15 },
  pedestrianSeparation: { equipment: 'Laser Distometer / Tape Measure + Footpath Audit Form', minutes: 8 },
  crossingFacility: { equipment: 'Crossing Audit Sheet + Tape Measure', minutes: 6 },
  pavedShoulder: { equipment: 'Laser Distometer / Measuring Wheel', minutes: 6 },
  roadLighting: { equipment: 'Calibrated Lux Meter (Night Visit) + Pole Counter', minutes: 10 },
  medianAvailable: { equipment: 'Visual Cross-Section Check + GPS Camera', minutes: 4 },
  schoolZoneVerification: { equipment: 'School Gate Orientation & Timing Audit Sheet', minutes: 10 },
  tagConflictResolution: { equipment: 'Field Geometry & Signage Verification Log', minutes: 8 }
};

function distanceKmBetweenSegments(a, b) {
  const cA = a?.coordinates || a?.centroid?.coordinates;
  const cB = b?.coordinates || b?.centroid?.coordinates;
  if (!cA || !cB) return 0.1;
  return turf.distance(turf.point(cA), turf.point(cB), {
    units: 'kilometers'
  });
}

function buildSegmentInspectionProfile(seg, corridor) {
  const inf = seg.infrastructure || {};
  const cf = seg.contextualFeatures || {};
  const qs = seg.quickSummary || {};
  const ctxs = seg.contexts || [];

  const missingGaps = [];
  const tasks = [];
  const equipmentSet = new Set();
  let estimatedMinutes = 5; // base site setup/safety vest time

  const addGap = (key, label, weight) => {
    missingGaps.push({ key, label, weight });
    tasks.push(label);
    const meta = EQUIPMENT_CATALOG[key];
    if (meta) {
      equipmentSet.add(meta.equipment);
      estimatedMinutes += meta.minutes;
    }
  };

  if (inf.postedSpeedKmh == null) addGap('postedSpeedKmh', 'Verify posted legal speed limit signage', 18);
  if (seg.speedEstimate?.centralEstimateKmh == null) addGap('operatingSpeedKmh', 'Collect independent operating speed sample', 16);
  if (inf.pedestrianSeparation === 'UNKNOWN' && (ctxs.includes('school_zone') || ctxs.includes('village_core') || cf.buildingCount60m > 0 || cf.busStopCount100m > 0)) {
    addGap('pedestrianSeparation', 'Audit physical pedestrian footpath / separation', 20);
  }
  if (inf.crossingFacility === 'UNKNOWN' && (ctxs.includes('school_zone') || cf.busStopCount100m > 0 || cf.buildingCount60m >= 3)) {
    addGap('crossingFacility', 'Inspect pedestrian crossing markings & visibility', 14);
  }
  if (ctxs.includes('school_zone')) {
    addGap('schoolZoneVerification', 'Verify school gate location, crossing guards & active hours', 18);
  }
  if (inf.pavedShoulder === 'UNKNOWN') addGap('pavedShoulder', 'Measure paved/unpaved shoulder width & edge drop', 10);
  if (inf.medianAvailable === 'UNKNOWN') addGap('medianAvailable', 'Confirm physical median / divider continuity', 10);
  addGap('roadLighting', 'Confirm working streetlighting presence (nighttime check)', 12);
  if (seg.hasTagConflict) addGap('tagConflictResolution', 'Resolve conflicting OSM road tags on site', 15);

  const hazardSeverityProxy = roundTo(
    Math.max(qs.vruRisk ?? 0, qs.openHighwayRisk ?? 0, qs.safetyPriorityScore ?? 0),
    1
  );
  const vruExposureScore = roundTo(
    Math.min(
      100,
      (ctxs.includes('school_zone') ? 40 : 0) +
        (ctxs.includes('hospital_zone') ? 25 : 0) +
        Math.min(30, (cf.buildingCount60m || 0) * 4) +
        Math.min(20, (cf.busStopCount100m || 0) * 12) +
        (cf.junctionCount75m > 0 ? 15 : 0)
    ),
    1
  );
  const completeness = qs.evidenceCompleteness ?? 0.35;
  const mcSpread =
    qs.uncertaintyUpper != null && qs.uncertaintyLower != null ? qs.uncertaintyUpper - qs.uncertaintyLower : 18;
  const evidenceUncertaintyScore = roundTo(Math.min(100, (1 - completeness) * 75 + Math.min(25, mcSpread * 0.8)), 1);

  // Value-of-Information priority score normalized by inspection effort (higher gap + VRU + uncertainty per minute)
  const rawGapSum = missingGaps.reduce((s, g) => s + g.weight, 0);
  const priorityScore = roundTo(
    0.34 * evidenceUncertaintyScore +
      0.30 * vruExposureScore +
      0.22 * hazardSeverityProxy +
      0.14 * Math.min(100, rawGapSum),
    2
  );

  const reasons = [];
  if (completeness < 0.42) reasons.push(`Low evidence completeness (${Math.round(completeness * 100)}% < 42% decision gate)`);
  if (ctxs.includes('school_zone')) reasons.push('Mapped school zone proximity requires urgent VRU audit');
  if (inf.postedSpeedKmh == null) reasons.push('Unverified posted legal speed limit');
  if (seg.speedEstimate?.centralEstimateKmh == null) reasons.push('Missing independent operating speed observation');
  if (cf.junctionCount75m >= 2) reasons.push(`Multiple rural junction conflicts (${cf.junctionCount75m})`);

  return {
    corridorId: String(corridor._id),
    corridorCode: corridor.highwayRef,
    corridorName: corridor.name,
    segmentId: String(seg._id),
    segmentCode: seg.segmentCode,
    sequenceIndex: seg.sequenceIndex,
    chainageKm: `${seg.chainageStartKm}-${seg.chainageEndKm}`,
    coordinates: seg.centroid?.coordinates || null,
    decisionClass: qs.decisionClass || 'VERIFY_FIRST',
    inspectionPriorityScore: priorityScore,
    criteriaBreakdown: {
      evidenceUncertaintyScore,
      vruExposureScore,
      hazardSeverityProxy,
      missingGapWeightSum: rawGapSum
    },
    missingEvidenceCount: missingGaps.length,
    missingEvidenceKeys: missingGaps.map((g) => g.key),
    recommendedTasks: tasks,
    requiredEquipment: Array.from(equipmentSet),
    estimatedEffortMinutes: estimatedMinutes,
    reasonsForPrioritisation: reasons,
    nearbyBundledSegments: []
  };
}

function evaluateInspectionSequence(orderedSites = [], maxBudgetMinutes = 240) {
  let elapsedMin = 0;
  let travelKm = 0;
  let gapsClosed = 0;
  let vruSitesCovered = 0;
  let prev = null;
  const visited = [];

  for (const site of orderedSites) {
    const legKm = prev ? distanceKmBetweenSegments(prev, site) : 0;
    const travelMin = (legKm / 30) * 60; // assumes 30 km/h rural inspection vehicle transit
    if (elapsedMin + travelMin + site.estimatedEffortMinutes > maxBudgetMinutes) continue;
    elapsedMin += travelMin + site.estimatedEffortMinutes;
    travelKm += legKm;
    gapsClosed += site.missingEvidenceCount;
    if (site.criteriaBreakdown.vruExposureScore >= 25) vruSitesCovered += 1;
    visited.push(site.segmentCode);
    prev = site;
  }

  const totalPrioritySum = orderedSites
    .filter((s) => visited.includes(s.segmentCode))
    .reduce((sum, s) => sum + s.inspectionPriorityScore, 0);

  return {
    sitesCovered: visited.length,
    evidenceGapsTargeted: gapsClosed,
    highVruSitesCovered: vruSitesCovered,
    cumulativePriorityValue: roundTo(totalPrioritySum, 1),
    estimatedTravelDistanceKm: roundTo(travelKm, 2),
    estimatedTotalMinutes: roundTo(elapsedMin, 1),
    gapsTargetedPerHour: elapsedMin > 0 ? roundTo((gapsClosed / elapsedMin) * 60, 2) : 0,
    visitedSegmentCodes: visited
  };
}

/**
 * Generates ranked field inspection itinerary + baseline efficiency comparison.
 */
export async function buildFieldInspectionPlan({
  corridorId = null,
  budgetMinutes = 240,
  maxSites = 25
} = {}) {
  const corridors = corridorId
    ? await Corridor.find({ _id: corridorId }).lean()
    : await Corridor.find().sort({ slug: 1 }).lean();

  const allProfiles = [];
  for (const corr of corridors) {
    const segs = await RoadSegment.find({ corridorId: corr._id }).sort({ sequenceIndex: 1 }).lean();
    for (const seg of segs) {
      allProfiles.push(buildSegmentInspectionProfile(seg, corr));
    }
  }

  if (allProfiles.length === 0) {
    return {
      resultCategory: 'MODELLED_INSPECTION_SIMULATION',
      totalSegmentsEvaluated: 0,
      rankedItinerary: [],
      baselineComparison: null
    };
  }

  // Sort by inspectionPriorityScore descending
  const voiRanked = [...allProfiles].sort(
    (a, b) => b.inspectionPriorityScore - a.inspectionPriorityScore || a.estimatedEffortMinutes - b.estimatedEffortMinutes
  );

  // Bundle nearby tasks within <= 0.5 km on the same corridor for efficient single-visit stops
  const topN = voiRanked.slice(0, Math.min(Math.max(5, Number(maxSites) || 25), voiRanked.length));
  for (const site of topN) {
    const nearby = allProfiles
      .filter(
        (other) =>
          other.segmentCode !== site.segmentCode &&
          other.corridorId === site.corridorId &&
          distanceKmBetweenSegments(site, other) <= 0.5
      )
      .sort((a, b) => b.inspectionPriorityScore - a.inspectionPriorityScore)
      .slice(0, 3)
      .map((n) => ({
        segmentCode: n.segmentCode,
        distanceM: Math.round(distanceKmBetweenSegments(site, n) * 1000),
        missingEvidenceCount: n.missingEvidenceCount
      }));
    site.nearbyBundledSegments = nearby;
  }

  // Baseline 1: Sequential First-in-List (chainage order)
  const seqOrder = [...allProfiles];

  // Baseline 2: Nearest-Neighbour Geographic Traversal starting from first segment
  const geoPool = [...allProfiles];
  const geoOrder = [geoPool.shift()];
  while (geoPool.length > 0) {
    const cur = geoOrder[geoOrder.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < geoPool.length; i++) {
      const d = distanceKmBetweenSegments(cur, geoPool[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    geoOrder.push(geoPool.splice(bestIdx, 1)[0]);
  }

  // Proposed Method: Evidence-Gap Priority Clustered (greedily selects highest-priority sites, chaining nearby <=0.5 km neighbours first)
  const clusteredVoi = [];
  const used = new Set();
  for (const anchor of voiRanked) {
    if (used.has(anchor.segmentCode)) continue;
    clusteredVoi.push(anchor);
    used.add(anchor.segmentCode);
    const localNeighbours = voiRanked
      .filter(
        (n) =>
          !used.has(n.segmentCode) &&
          n.corridorId === anchor.corridorId &&
          distanceKmBetweenSegments(anchor, n) <= 0.5 &&
          n.inspectionPriorityScore >= anchor.inspectionPriorityScore * 0.75
      )
      .slice(0, 2);
    for (const ln of localNeighbours) {
      clusteredVoi.push(ln);
      used.add(ln.segmentCode);
    }
  }

  const budgetMin = Math.max(30, Number(budgetMinutes) || 240);
  const resSequential = evaluateInspectionSequence(seqOrder, budgetMin);
  const resGeographic = evaluateInspectionSequence(geoOrder, budgetMin);
  const resPureVoi = evaluateInspectionSequence(voiRanked, budgetMin);
  const resClusteredVoi = evaluateInspectionSequence(clusteredVoi, budgetMin);

  return {
    calculatedAt: new Date().toISOString(),
    resultCategory: 'MODELLED_INSPECTION_SIMULATION',
    epistemicDistinctionNotice:
      'Inspection priorities reflect evidence gaps, uncertainty, and VRU exposure proxies — NEVER confirmed crash risk. Travel distances and time savings are modelled planning estimates assuming 30 km/h rural transit.',
    totalSegmentsEvaluated: allProfiles.length,
    inspectionBudgetMinutes: budgetMin,
    assumptions: {
      transitSpeedKmh: 30,
      nearbyBundleRadiusMetres: 500,
      baseSiteSetupMinutes: 5
    },
    baselineComparison: {
      sequentialFirstInList: resSequential,
      nearestNeighbourGeographic: resGeographic,
      pureEvidenceGapPriority: resPureVoi,
      clusteredEvidenceGapPriority: resClusteredVoi
    },
    rankedItinerary: topN.map((s, idx) => ({ rank: idx + 1, ...s }))
  };
}

export function formatInspectionPlanCsv(plan) {
  const headers = [
    'rank',
    'corridorCode',
    'segmentCode',
    'chainageKm',
    'decisionClass',
    'inspectionPriorityScore',
    'evidenceUncertaintyScore',
    'vruExposureScore',
    'hazardSeverityProxy',
    'missingEvidenceCount',
    'estimatedEffortMinutes',
    'missingEvidenceKeys',
    'requiredEquipment',
    'nearbyBundledSegments'
  ];
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const row of plan.rankedItinerary || []) {
    lines.push(
      [
        row.rank,
        row.corridorCode,
        row.segmentCode,
        row.chainageKm,
        row.decisionClass,
        row.inspectionPriorityScore,
        row.criteriaBreakdown.evidenceUncertaintyScore,
        row.criteriaBreakdown.vruExposureScore,
        row.criteriaBreakdown.hazardSeverityProxy,
        row.missingEvidenceCount,
        row.estimatedEffortMinutes,
        (row.missingEvidenceKeys || []).join('|'),
        (row.requiredEquipment || []).join('|'),
        (row.nearbyBundledSegments || []).map((n) => `${n.segmentCode}(${n.distanceM}m)`).join('|')
      ]
        .map(esc)
        .join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}
