/**
 * SpeedTwin Strategy & Intervention Intelligence Adapter
 *
 * Isolated dual-mode frontend integration layer supporting:
 * 1. PREVIEW MODE (default in this AI Studio workspace):
 *    Consumes existing preliminary corridor and segment assessment records
 *    (authentic OSM geometries + preview screening metrics from analyticsAdapter)
 *    for geographical inspection, manual intervention drafting, indicative
 *    manual budget arithmetic, and hypothetical scenario configuration.
 *    NEVER makes network requests to an unconfigured backend.
 *    NEVER fabricates calculated improvements, treatment costs, optimisation
 *    results, predicted crash reductions, or simulation outputs.
 *
 * 2. BACKEND MODE (opt-in only when VITE_SPEEDTWIN_API_BASE_URL is configured):
 *    Implements verified external MERN backend API contracts:
 *    - GET /api/corridors, /api/corridors/:id/map-bundle, /segments, /zones
 *    - GET /api/segments/:id
 *    - GET /api/interventions
 *    - GET /api/scenarios, POST /api/scenarios/evaluate (persistScenario: false)
 *    - GET /api/budget?corridorId={id}, POST /api/budget/optimise (persistPlan: false)
 *    - Additional route references: roadaudit/simulate, speedguard/enforcement-optimise,
 *      signaudit/gap-audit/:corridorId, nightsight/context, v9/command-centre
 *    NEVER silently falls back to preview data when a live request fails.
 *    NEVER sends highway codes (e.g. "NH-332") where MongoDB ObjectIds are required.
 */

import {
  buildCorridorAnalytics,
  getConfiguredBackendBaseUrl,
  isBackendConfigured,
  isValidMongoObjectId,
} from './analyticsAdapter.js';
import { getAuthToken, getAnonymousSessionId } from '../services/speedtwinApiClient.js';
import { mapConceptIdsToBackendTreatments } from '../services/treatmentIdMapper.js';

export const STRATEGY_DATA_MODES = {
  PREVIEW: 'preview',
  BACKEND: 'backend',
};

export const STRATEGY_TABS = [
  { id: 'planner', label: 'Intervention Planner', shortLabel: 'Planner' },
  { id: 'simulator', label: 'Scenario Simulator', shortLabel: 'Simulator' },
  { id: 'budget', label: 'Budget Optimiser', shortLabel: 'Budget' },
  { id: 'comparison', label: 'Strategy Comparison', shortLabel: 'Comparison' },
  { id: 'plan', label: 'Implementation Tracker', shortLabel: 'Tracker' },
  { id: 'digital-twin', label: 'Self-Learning Twin', shortLabel: 'Digital Twin' },
];

export const STRATEGY_BACKEND_CONTRACTS = {
  corridors: 'GET /api/corridors',
  corridorMapBundle: 'GET /api/corridors/:id/map-bundle',
  corridorSegments: 'GET /api/corridors/:id/segments',
  corridorZones: 'GET /api/corridors/:id/zones',
  segmentDetail: 'GET /api/segments/:id',
  interventions: 'GET /api/interventions',
  scenarios: 'GET /api/scenarios',
  evaluateScenario: 'POST /api/scenarios/evaluate',
  budget: 'GET /api/budget?corridorId={id}',
  optimiseBudget: 'POST /api/budget/optimise',
  roadAuditSimulate: 'POST /api/v9/roadaudit/simulate',
  enforcementOptimise: 'POST /api/v9/speedguard/enforcement-optimise',
  signGapAudit: 'GET /api/v9/signaudit/gap-audit/:corridorId',
  nightSightContext: 'GET /api/v9/nightsight/context',
  commandCentre: 'GET /api/v9/command-centre?corridorId={id}',
};

export const OPTIMISATION_ALGORITHM_ID = 'DYNAMIC_PROGRAMMING_MCKP';

export const MAX_BUDGET_INR = 5_000_000_000; // ₹500 crore upper bound enforced by backend

export const BUDGET_PRESETS_INR = [
  { label: '₹5 lakh', amount: 500_000 },
  { label: '₹10 lakh', amount: 1_000_000 },
  { label: '₹25 lakh', amount: 2_500_000 },
  { label: '₹40 lakh', amount: 4_000_000 },
  { label: '₹50 lakh', amount: 5_000_000 },
  { label: '₹1 crore', amount: 10_000_000 },
];

export const DRAFT_PLANNING_STATUSES = [
  { id: 'PROPOSED', label: 'Proposed (Draft)', shortLabel: 'Proposed', color: '#38BDF8' },
  {
    id: 'REQUIRES_FIELD_VERIFICATION',
    label: 'Requires field verification',
    shortLabel: 'Verify in field',
    color: '#D4A373',
  },
  {
    id: 'READY_FOR_REVIEW',
    label: 'Ready for engineering review',
    shortLabel: 'Ready for review',
    color: '#5DF2BC',
  },
];

/**
 * Five rural road safety intervention themes.
 * Uses restrained hues strictly distinct from SpeedTwin risk classification colours
 * (Monitor #35E5AA, Verify first #FFB547, Priority review #FF4D61, Unassessed #A3AAB8).
 */
export const INTERVENTION_CATEGORIES = [
  {
    id: 'SPEED_MANAGEMENT',
    code: 'SPEED',
    label: 'Speed Management',
    shortLabel: 'Speed Mgmt',
    color: '#38BDF8',
    softBg: 'rgba(56, 189, 248, 0.14)',
    borderColor: 'rgba(56, 189, 248, 0.36)',
    description:
      'Managing operating speed transitions into rural settlements, schools, and high-friction curves.',
    concepts: [
      {
        id: 'concept-speed-zones',
        title: 'Speed management zones',
        summary: 'Coordinated rural speed zone transitions aligned to frontage activity.',
        verificationHint: 'Confirm corridor speed profile and transition lengths in field survey.',
      },
      {
        id: 'concept-speed-feedback',
        title: 'Speed feedback displays',
        summary: 'Solar radar driver-feedback displays on village and school approaches.',
        verificationHint: 'Verify sightlines, solar exposure, and approach V85 before placement.',
      },
      {
        id: 'concept-gateway-treatments',
        title: 'Gateway treatments',
        summary: 'Visual and surface narrowing cues marking transition from open highway to village.',
        verificationHint: 'Confirm carriageway width, drainage, and land availability.',
      },
      {
        id: 'concept-traffic-calming',
        title: 'Traffic calming',
        summary: 'Transverse bar markings, rumble strips, or raised tables at active frontages.',
        verificationHint: 'Check heavy-vehicle share, ambulance route impact, and drainage.',
      },
      {
        id: 'concept-speed-transitions',
        title: 'Speed transition measures',
        summary: 'Stepped speed reduction zones preventing abrupt deceleration hazards.',
        verificationHint: 'Review adjacent segment benchmark steps and stopping sight distance.',
      },
    ],
  },
  {
    id: 'ROAD_DESIGN',
    code: 'DESIGN',
    label: 'Road Design',
    shortLabel: 'Road Design',
    color: '#60A5FA',
    softBg: 'rgba(96, 165, 250, 0.14)',
    borderColor: 'rgba(96, 165, 250, 0.36)',
    description:
      'Physical infrastructure treatments reducing pedestrian exposure, run-off-road, and junction conflicts.',
    concepts: [
      {
        id: 'concept-ped-separation',
        title: 'Pedestrian separation',
        summary: 'Segregated footpaths or paved walkways along school and village ribbons.',
        verificationHint: 'Inspect right-of-way width, roadside encroachment, and pedestrian volume.',
      },
      {
        id: 'concept-crossing-facilities',
        title: 'Crossing facilities',
        summary: 'Raised or marked crossings with refuge islands at schools and bus stops.',
        verificationHint: 'Verify crossing demand, sight distance, and approach operating speed.',
      },
      {
        id: 'concept-shoulder-improvements',
        title: 'Shoulder improvements',
        summary: 'Paved, flush shoulders providing recovery space and two-wheeler refuge.',
        verificationHint: 'Survey existing edge drop-offs, verge condition, and culvert widths.',
      },
      {
        id: 'concept-median-provision',
        title: 'Median provision',
        summary: 'Flush painted or physical centreline separation on high-speed overtaking stretches.',
        verificationHint: 'Confirm available cross-section width and local access turning radii.',
      },
      {
        id: 'concept-junction-improvements',
        title: 'Junction improvements',
        summary: 'Channelisation, sight-triangle clearance, and minor-road stop control.',
        verificationHint: 'Verify side-road approach angles, turning conflicts, and sight triangles.',
      },
    ],
  },
  {
    id: 'LOW_COST_ENFORCEMENT',
    code: 'ENFORCE',
    label: 'Low-Cost Enforcement',
    shortLabel: 'Enforcement',
    color: '#A78BFA',
    softBg: 'rgba(167, 139, 250, 0.14)',
    borderColor: 'rgba(167, 139, 250, 0.36)',
    description:
      'Targeted, resource-efficient compliance deployment anchored to recurring speed exceedance stretches.',
    concepts: [
      {
        id: 'concept-virtual-checkpoints',
        title: 'Virtual checkpoints',
        summary: 'Geo-referenced SpeedGuard compliance audit zones for periodic speed verification.',
        verificationHint: 'Requires verified posted limit signage and ≥3 independent journeys.',
      },
      {
        id: 'concept-targeted-monitoring',
        title: 'Targeted monitoring locations',
        summary: 'Scheduled mobile radar and police deployment bays on high-differential stretches.',
        verificationHint: 'Confirm safe pull-off bay geometry and legally gazetted speed limits.',
      },
      {
        id: 'concept-enforcement-planning',
        title: 'Enforcement planning',
        summary: 'Time-of-day enforcement scheduling focused on school peaks and market hours.',
        verificationHint: 'Connect backend SpeedGuard enforcement optimiser for verified deployment windows.',
      },
      {
        id: 'concept-compliance-assessment',
        title: 'Speed compliance assessment',
        summary: 'Baseline and post-treatment V85 monitoring to confirm intervention durability.',
        verificationHint: 'Collect independent sample journeys before and after implementation.',
      },
    ],
  },
  {
    id: 'SIGNAGE',
    code: 'SIGNAGE',
    label: 'Signage',
    shortLabel: 'Signage',
    color: '#D4A373',
    softBg: 'rgba(212, 163, 115, 0.16)',
    borderColor: 'rgba(212, 163, 115, 0.38)',
    description:
      'Closing verified signage gaps to establish legally enforceable speed limits and hazard warning clarity.',
    concepts: [
      {
        id: 'concept-missing-sign-verification',
        title: 'Missing sign verification',
        summary: 'Field audit to record unverified posted speed limits and absent regulatory plates.',
        verificationHint: 'Priority on segments where recordedPostedLimitKmh is Unknown.',
      },
      {
        id: 'concept-school-warning-signs',
        title: 'School warning signs',
        summary: 'IRC-compliant advance school-ahead and pedestrian warning assemblies.',
        verificationHint: 'Confirm school gate chainage, peak crossing hours, and visibility.',
      },
      {
        id: 'concept-curve-warnings',
        title: 'Curve warnings',
        summary: 'Advance bend warnings and chevron alignment boards on sharp horizontal curves.',
        verificationHint: 'Survey curve radius, superelevation, and approach speed differential.',
      },
      {
        id: 'concept-speed-limit-review',
        title: 'Speed limit signage review',
        summary: 'Consistent repeater signage and statutory alignment with local authorities.',
        verificationHint: 'Verify statutory notification before enforcement or repeater installation.',
      },
      {
        id: 'concept-directional-signage',
        title: 'Directional signage assessment',
        summary: 'Clear advance junction direction signs reducing sudden lane-change braking.',
        verificationHint: 'Inspect rural junction approaches for occluded or faded boards.',
      },
    ],
  },
  {
    id: 'NIGHT_VISIBILITY',
    code: 'NIGHT',
    label: 'Night Visibility',
    shortLabel: 'Night Vis.',
    color: '#818CF8',
    softBg: 'rgba(129, 140, 248, 0.16)',
    borderColor: 'rgba(129, 140, 248, 0.38)',
    description:
      'Improving after-dusk delineation, road marking retroreflectivity, and frontage visibility.',
    concepts: [
      {
        id: 'concept-lighting-assessments',
        title: 'Lighting assessments',
        summary: 'Field survey of existing street lighting at rural junctions and village frontages.',
        verificationHint: 'Missing lighting data does not indicate absence of lighting; verify on site.',
      },
      {
        id: 'concept-reflective-delineators',
        title: 'Reflective delineators',
        summary: 'Retroreflective guide posts, cat-eye road studs, and bridge parapet hazard markers.',
        verificationHint: 'Prioritise sharp bends (≥18°), culvert approaches, and unlit transitions.',
      },
      {
        id: 'concept-road-markings',
        title: 'Road marking improvements',
        summary: 'Thermoplastic edge lines, centreline barrier markings, and pedestrian zebra renewal.',
        verificationHint: 'Verify pavement surface condition before thermoplastic application.',
      },
      {
        id: 'concept-visibility-verification',
        title: 'Visibility verification',
        summary: 'Dusk/night stopping sight distance and vegetation clearance inspection.',
        verificationHint: 'Document foliage obstruction and oncoming headlight glare points.',
      },
      {
        id: 'concept-night-inspection-priorities',
        title: 'Night inspection priorities',
        summary: 'Structured night-time audit schedule for high-VRU and unverified frontage stretches.',
        verificationHint: 'Integrate with NightSight backend telemetry once field logs are available.',
      },
    ],
  },
];

export const INTERVENTION_CATEGORY_MAP = Object.fromEntries(
  INTERVENTION_CATEGORIES.map((c) => [c.id, c])
);

export const ALL_INTERVENTION_CONCEPTS = INTERVENTION_CATEGORIES.flatMap((cat) =>
  cat.concepts.map((concept) => ({
    ...concept,
    categoryId: cat.id,
    categoryLabel: cat.label,
    categoryColor: cat.color,
    sourceType: 'concept',
    assumptionStatus: 'General concept (not yet verified against backend treatment catalogue)',
  }))
);

export const CONCEPT_BY_ID = Object.fromEntries(
  ALL_INTERVENTION_CONCEPTS.map((item) => [item.id, item])
);

// ---------------- SCENARIO ENUM OPTIONS (VERIFIED BACKEND CONTRACT) ----------------

export const SCENARIO_ENUMS = {
  pedestrianSeparation: [
    { value: 'UNKNOWN', label: 'Unknown' },
    { value: 'CONFIRMED_ABSENT', label: 'Confirmed absent' },
    { value: 'CONFIRMED_PRESENT', label: 'Confirmed present' },
  ],
  crossingFacility: [
    { value: 'UNKNOWN', label: 'Unknown' },
    { value: 'NONE_OBSERVED', label: 'None observed' },
    { value: 'MARKED', label: 'Marked' },
    { value: 'CONTROLLED', label: 'Controlled' },
  ],
  medianAvailable: [
    { value: 'UNKNOWN', label: 'Unknown' },
    { value: 'NO', label: 'No' },
    { value: 'YES', label: 'Yes' },
  ],
  pavedShoulder: [
    { value: 'UNKNOWN', label: 'Unknown' },
    { value: 'NO', label: 'No' },
    { value: 'YES', label: 'Yes' },
  ],
};

// ---------------- FOUR VERIFIED BACKEND ALLOCATION STRATEGIES ----------------

export const ALLOCATION_STRATEGIES = [
  {
    id: 'highestRiskFirst',
    label: 'Highest Risk First',
    shortLabel: 'Highest Risk',
    algorithmTag: 'Risk-Ranked Heuristic',
    color: '#FF6B7A',
    summary:
      'Ranks eligible road segments from highest screening priority score downward and funds the highest-risk feasible treatment until the budget is exhausted.',
    tradeoff:
      'Concentrates funds on the most severe individual hotspots, which can consume a large budget share on fewer costly locations.',
  },
  {
    id: 'lowestCostFirst',
    label: 'Lowest Cost First',
    shortLabel: 'Lowest Cost',
    algorithmTag: 'Cost-Minimising Heuristic',
    color: '#38BDF8',
    summary:
      'Selects the lowest-cost eligible treatments first to maximise the count of treated segments within the available rupee ceiling.',
    tradeoff:
      'Achieves broad corridor coverage quickly, though lower-cost measures may yield smaller marginal risk reduction on severe stretches.',
  },
  {
    id: 'greedyBenefitPerCost',
    label: 'Greedy Benefit per Cost',
    shortLabel: 'Greedy Ratio',
    algorithmTag: 'Benefit-Cost Ratio Heuristic',
    color: '#D4A373',
    summary:
      'Iteratively selects treatments with the highest estimated marginal relative benefit per rupee spent.',
    tradeoff:
      'Usually strong efficiency, but greedy selection can leave unspent budget fragments or miss better multi-segment combinations.',
  },
  {
    id: 'dynamicProgrammingOptimal',
    label: 'Dynamic Programming',
    shortLabel: 'DP (MCKP)',
    algorithmTag: OPTIMISATION_ALGORITHM_ID,
    color: '#5DF2BC',
    summary:
      'Solves the Multiple-Choice Knapsack Problem across corridor segments (at most one compatible treatment package per segment) to maximise total estimated relative benefit within budgetINR.',
    tradeoff:
      'Optimal specifically for total estimated relative benefit under current cost and effectiveness assumptions; other objectives (e.g., maximum equity coverage or immediate severe-hotspot triage) may still favour different strategies.',
  },
];

// ---------------- INDIAN CURRENCY & VALIDATION HELPERS ----------------

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const indianNumberFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

/**
 * Formats an integer rupee amount using Indian numbering (₹12,50,000).
 * Never displays null/undefined/NaN as ₹0.
 */
export function formatINR(amount, unavailableLabel = 'Unavailable') {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return unavailableLabel;
  }
  return inrFormatter.format(Math.round(amount));
}

export function formatIndianNumber(val, unavailableLabel = 'Unavailable') {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    return unavailableLabel;
  }
  return indianNumberFormatter.format(Math.round(val));
}

/**
 * Compact Indian currency formatting (₹5 lakh, ₹25 lakh, ₹1.25 crore).
 */
export function formatINRCompact(amount, unavailableLabel = 'Unavailable') {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return unavailableLabel;
  }
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 10_000_000) {
    const cr = abs / 10_000_000;
    const formatted = Number.isInteger(cr) ? String(cr) : cr.toFixed(2).replace(/\.?0+$/, '');
    return `${sign}₹${formatted} crore`;
  }
  if (abs >= 100_000) {
    const lakh = abs / 100_000;
    const formatted = Number.isInteger(lakh) ? String(lakh) : lakh.toFixed(2).replace(/\.?0+$/, '');
    return `${sign}₹${formatted} lakh`;
  }
  return `${sign}${inrFormatter.format(Math.round(abs))}`;
}

/**
 * Strictly validates budgetINR according to verified backend contract (0 to 5,000,000,000).
 */
export function validateBudgetINR(rawValue) {
  if (rawValue === '' || rawValue === null || rawValue === undefined) {
    return { valid: false, value: null, error: 'Enter a valid budget amount in INR.' };
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num)) {
    return { valid: false, value: null, error: 'Budget must be a finite numeric value.' };
  }
  if (num < 0) {
    return { valid: false, value: null, error: 'Budget cannot be negative.' };
  }
  if (num > MAX_BUDGET_INR) {
    return {
      valid: false,
      value: null,
      error: `Budget cannot exceed ${formatINRCompact(MAX_BUDGET_INR)} (₹5,00,00,00,000).`,
    };
  }
  return { valid: true, value: Math.round(num), error: null };
}

/**
 * Strictly validates optional user-entered indicative draft cost assumptions.
 */
export function validateIndicativeCostINR(rawValue) {
  if (rawValue === '' || rawValue === null || rawValue === undefined) {
    return { valid: true, value: null, error: null };
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num)) {
    return { valid: false, value: null, error: 'Indicative cost must be a valid number.' };
  }
  if (num < 0) {
    return { valid: false, value: null, error: 'Indicative cost cannot be negative.' };
  }
  if (num > MAX_BUDGET_INR) {
    return {
      valid: false,
      value: null,
      error: `Indicative cost cannot exceed ${formatINRCompact(MAX_BUDGET_INR)}.`,
    };
  }
  return { valid: true, value: Math.round(num), error: null };
}

/**
 * Strictly validates Scenario Simulator request payload against verified backend contracts.
 */
export function validateScenarioPayload({ modifications, effectivenessPosition }) {
  const errors = [];

  if (
    modifications.hypotheticalOperatingSpeedKmh !== null &&
    modifications.hypotheticalOperatingSpeedKmh !== undefined
  ) {
    const op = Number(modifications.hypotheticalOperatingSpeedKmh);
    if (!Number.isFinite(op) || op < 15 || op > 140) {
      errors.push('Hypothetical operating speed must be between 15 and 140 km/h (or blank).');
    }
  }

  if (modifications.postedSpeedKmh !== null && modifications.postedSpeedKmh !== undefined) {
    const ps = Number(modifications.postedSpeedKmh);
    if (!Number.isFinite(ps) || ps < 15 || ps > 130) {
      errors.push('Hypothetical posted speed limit must be between 15 and 130 km/h (or blank).');
    }
  }

  const validPed = SCENARIO_ENUMS.pedestrianSeparation.map((o) => o.value);
  if (!validPed.includes(modifications.pedestrianSeparation)) {
    errors.push('Invalid pedestrian separation value.');
  }

  const validCross = SCENARIO_ENUMS.crossingFacility.map((o) => o.value);
  if (!validCross.includes(modifications.crossingFacility)) {
    errors.push('Invalid crossing facility value.');
  }

  const validYesNo = ['YES', 'NO', 'UNKNOWN'];
  if (!validYesNo.includes(modifications.medianAvailable)) {
    errors.push('Invalid median availability value.');
  }
  if (!validYesNo.includes(modifications.pavedShoulder)) {
    errors.push('Invalid paved shoulder value.');
  }

  const eff = Number(effectivenessPosition);
  if (!Number.isFinite(eff) || eff < 0 || eff > 1) {
    errors.push('Effectiveness assumption must be between 0.0 and 1.0.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Derives honest baseline infrastructure & scenario fields for a selected preview segment.
 * Never fabricates confirmed presence where field survey is missing.
 */
export function buildSegmentBaselineScenario(segment) {
  if (!segment) {
    return {
      hypotheticalOperatingSpeedKmh: null,
      pedestrianSeparation: 'UNKNOWN',
      crossingFacility: 'UNKNOWN',
      medianAvailable: 'UNKNOWN',
      pavedShoulder: 'UNKNOWN',
      postedSpeedKmh: null,
    };
  }
  const hasCrossing = (segment.nearbyLandmarks || []).some((lm) => lm.type === 'crossing');
  return {
    hypotheticalOperatingSpeedKmh:
      typeof segment.operatingSpeedKmh === 'number' ? segment.operatingSpeedKmh : null,
    pedestrianSeparation: 'UNKNOWN',
    crossingFacility: hasCrossing ? 'MARKED' : 'UNKNOWN',
    medianAvailable: 'UNKNOWN',
    pavedShoulder: 'UNKNOWN',
    postedSpeedKmh:
      typeof segment.recordedPostedLimitKmh === 'number' ? segment.recordedPostedLimitKmh : null,
  };
}

/**
 * Generates contextual non-binding engineering screening notes when drafting a concept
 * against a segment in Preview Mode (explicitly NOT backend compatibility approval).
 */
export function getConceptScreeningNotes(segment, conceptId) {
  const notes = [];
  if (!segment) return notes;

  if (segment.decision === 'CANNOT_ASSESS') {
    notes.push(
      'Segment is currently Cannot Assess due to incomplete evidence; field survey verification is required before engineering sign-off.'
    );
  }
  if (
    segment.recordedPostedLimitKmh === null &&
    (conceptId === 'concept-virtual-checkpoints' ||
      conceptId === 'concept-targeted-monitoring' ||
      conceptId === 'concept-speed-limit-review')
  ) {
    notes.push(
      'No verified posted speed limit is recorded on this segment. Statutory speed limit confirmation is required prior to enforcement.'
    );
  }
  if (conceptId === 'concept-lighting-assessments') {
    notes.push('Missing lighting data does not indicate absence of lighting; verify on site.');
  }
  return notes;
}

/**
 * Pure transparent arithmetic over user-entered manual planning assumptions in Preview Mode.
 * NEVER fabricates benefit scores, optimisation results, or replaces missing costs with ₹0.
 */
export function computeManualDraftBudgetSummary(draftItems, budgetINR) {
  const safeBudget = validateBudgetINR(budgetINR);
  const availableBudgetINR = safeBudget.valid ? safeBudget.value : null;

  let pricedCount = 0;
  let unpricedCount = 0;
  let totalAllocatedINR = 0;
  const coveredSegmentIds = new Set();

  const categoryTotals = INTERVENTION_CATEGORIES.map((cat) => ({
    categoryId: cat.id,
    label: cat.label,
    shortLabel: cat.shortLabel,
    color: cat.color,
    count: 0,
    pricedCount: 0,
    unpricedCount: 0,
    allocatedINR: 0,
  }));
  const catIndex = Object.fromEntries(categoryTotals.map((c) => [c.categoryId, c]));

  (draftItems || []).forEach((item) => {
    coveredSegmentIds.add(item.segmentId);
    const cat = catIndex[item.categoryId];
    if (cat) cat.count += 1;

    if (typeof item.indicativeCostINR === 'number' && Number.isFinite(item.indicativeCostINR)) {
      pricedCount += 1;
      totalAllocatedINR += item.indicativeCostINR;
      if (cat) {
        cat.pricedCount += 1;
        cat.allocatedINR += item.indicativeCostINR;
      }
    } else {
      unpricedCount += 1;
      if (cat) cat.unpricedCount += 1;
    }
  });

  const remainingBudgetINR =
    availableBudgetINR !== null ? availableBudgetINR - totalAllocatedINR : null;
  const isOverBudget = remainingBudgetINR !== null && remainingBudgetINR < 0;
  const utilisationPct =
    availableBudgetINR !== null && availableBudgetINR > 0
      ? Number(((totalAllocatedINR / availableBudgetINR) * 100).toFixed(1))
      : null;

  return {
    availableBudgetINR,
    allocatedINR: pricedCount > 0 ? totalAllocatedINR : 0,
    hasAnyPricedItem: pricedCount > 0,
    remainingBudgetINR,
    isOverBudget,
    utilisationPct,
    interventionCount: (draftItems || []).length,
    pricedCount,
    unpricedCount,
    coveredSegmentCount: coveredSegmentIds.size,
    categoryBreakdown: categoryTotals,
    // Strictly null in Preview Mode — never fabricate relative benefit or uncertainty
    estimatedRelativeBenefit: null,
    benefitUncertaintyRange: null,
  };
}

/**
 * Builds the Strategy workspace bundle for a corridor using verified preview analytics.
 */
export function buildCorridorStrategyData(corridorId, externalBundle = null) {
  const analytics = buildCorridorAnalytics(corridorId, externalBundle);
  const isLive = analytics.bundle?.isPreviewScreeningData === false;
  const prioritySegments = analytics.segments.filter(
    (s) => s.decision === 'PRIORITY_REVIEW' || s.decision === 'VERIFY_FIRST'
  );
  const evidenceGapSegments = analytics.segments.filter(
    (s) =>
      s.decision === 'CANNOT_ASSESS' ||
      s.recordedPostedLimitKmh === null ||
      s.evidenceCompletenessPct < 60
  );

  return {
    mode: isLive ? STRATEGY_DATA_MODES.BACKEND : STRATEGY_DATA_MODES.PREVIEW,
    dataSourceLabel: isLive
      ? 'Connected SpeedTwin MERN Backend · MongoDB'
      : 'Preview Mode · Preliminary Screening',
    backendConfigured: isBackendConfigured(),
    corridor: analytics.corridor,
    bundle: analytics.bundle,
    segments: analytics.segments,
    landmarks: analytics.landmarks,
    summary: analytics.summary,
    prioritySegments,
    evidenceGapSegments,
  };
}

// ---------------- VERIFIED BACKEND API CLIENT (EXPLICIT OPT-IN ONLY) ----------------

async function requestBackendStrategy(path, { method = 'GET', body = null, requireObjectId = null, signal } = {}) {
  const baseUrl = getConfiguredBackendBaseUrl();
  if (!baseUrl) {
    return {
      ok: false,
      mode: STRATEGY_DATA_MODES.BACKEND,
      status: 0,
      error:
        'External SpeedTwin MERN backend is not configured in this workspace. Configure VITE_SPEEDTWIN_API_BASE_URL to execute server-side evaluations.',
      data: null,
    };
  }
  if (requireObjectId !== null && !isValidMongoObjectId(requireObjectId)) {
    return {
      ok: false,
      mode: STRATEGY_DATA_MODES.BACKEND,
      status: 400,
      error: `Invalid MongoDB identifier "${requireObjectId}". Highway codes cannot be sent where ObjectIds are required.`,
      data: null,
    };
  }
  try {
    const token = getAuthToken();
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        'x-speedtwin-session': getAnonymousSessionId(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      return {
        ok: false,
        mode: STRATEGY_DATA_MODES.BACKEND,
        status: res.status,
        error:
          errJson?.error ||
          errJson?.message ||
          `Backend responded with HTTP ${res.status}. Preview data was not substituted.`,
        data: null,
      };
    }
    const data = await res.json();
    return { ok: true, mode: STRATEGY_DATA_MODES.BACKEND, status: res.status, error: null, data };
  } catch (err) {
    return {
      ok: false,
      mode: STRATEGY_DATA_MODES.BACKEND,
      status: 0,
      error: err?.message || 'Network error reaching configured SpeedTwin backend.',
      data: null,
    };
  }
}

/**
 * Builds the exact verified POST /api/scenarios/evaluate request body.
 * Explicitly sets persistScenario: false during non-persistent evaluation.
 */
export function buildScenarioEvaluateRequest({
  segmentId,
  name,
  modifications,
  selectedTreatmentIds = [],
  effectivenessPosition = 0.5,
  persistScenario = false,
}) {
  return {
    segmentId,
    name: name || 'Draft Hypothetical Scenario',
    modifications: {
      hypotheticalOperatingSpeedKmh:
        modifications.hypotheticalOperatingSpeedKmh === '' ||
        modifications.hypotheticalOperatingSpeedKmh === undefined
          ? null
          : modifications.hypotheticalOperatingSpeedKmh,
      pedestrianSeparation: modifications.pedestrianSeparation || 'UNKNOWN',
      crossingFacility: modifications.crossingFacility || 'UNKNOWN',
      medianAvailable: modifications.medianAvailable || 'UNKNOWN',
      pavedShoulder: modifications.pavedShoulder || 'UNKNOWN',
      postedSpeedKmh:
        modifications.postedSpeedKmh === '' || modifications.postedSpeedKmh === undefined
          ? null
          : modifications.postedSpeedKmh,
    },
    selectedTreatmentIds: mapConceptIdsToBackendTreatments(
      Array.isArray(selectedTreatmentIds) ? selectedTreatmentIds : []
    ),
    effectivenessPosition: Number.isFinite(Number(effectivenessPosition))
      ? Number(effectivenessPosition)
      : 0.5,
    persistScenario: Boolean(persistScenario),
  };
}

/**
 * Builds the exact verified POST /api/budget/optimise request body.
 * ALWAYS explicitly sends persistPlan: false during non-persistent evaluation
 * (because backend defaults persistPlan to true if omitted!).
 */
export function buildBudgetOptimiseRequest({ corridorId, budgetINR, persistPlan = false }) {
  return {
    corridorId,
    budgetINR: Math.round(Number(budgetINR)),
    persistPlan: Boolean(persistPlan),
  };
}

export const backendStrategyClient = {
  fetchInterventions: (opts) => requestBackendStrategy('/api/interventions', opts),
  fetchScenarios: (opts) => requestBackendStrategy('/api/scenarios', opts),
  evaluateScenario: (params, opts) => {
    const check = validateScenarioPayload(params);
    if (!check.valid) {
      return Promise.resolve({
        ok: false,
        mode: STRATEGY_DATA_MODES.BACKEND,
        status: 400,
        error: check.errors.join(' '),
        data: null,
      });
    }
    // Always enforce persistScenario: false unless explicitly authorised in backend mode
    const payload = buildScenarioEvaluateRequest({ ...params, persistScenario: false });
    return requestBackendStrategy('/api/scenarios/evaluate', {
      ...opts,
      method: 'POST',
      body: payload,
      requireObjectId: payload.segmentId,
    });
  },
  fetchBudgetPlans: (corridorObjectId, opts) =>
    requestBackendStrategy(`/api/budget?corridorId=${encodeURIComponent(corridorObjectId)}`, {
      ...opts,
      requireObjectId: corridorObjectId,
    }),
  optimiseBudget: ({ corridorId, budgetINR }, opts) => {
    const budgetCheck = validateBudgetINR(budgetINR);
    if (!budgetCheck.valid) {
      return Promise.resolve({
        ok: false,
        mode: STRATEGY_DATA_MODES.BACKEND,
        status: 400,
        error: budgetCheck.error,
        data: null,
      });
    }
    // Explicitly send persistPlan: false to override backend default (true)
    const payload = buildBudgetOptimiseRequest({
      corridorId,
      budgetINR: budgetCheck.value,
      persistPlan: false,
    });
    return requestBackendStrategy('/api/budget/optimise', {
      ...opts,
      method: 'POST',
      body: payload,
      requireObjectId: corridorId,
    });
  },
  fetchSignGapAudit: (corridorObjectId, opts) =>
    requestBackendStrategy(`/api/v9/signaudit/gap-audit/${encodeURIComponent(corridorObjectId)}`, {
      ...opts,
      requireObjectId: corridorObjectId,
    }),
  fetchCommandCentre: (corridorObjectId, opts) =>
    requestBackendStrategy(`/api/v9/command-centre?corridorId=${encodeURIComponent(corridorObjectId)}`, {
      ...opts,
      requireObjectId: corridorObjectId,
    }),
};
