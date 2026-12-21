import { createSeededRng, roundTo } from '../../utils/stats.js';
import {
  EMPIRICAL_ELIGIBLE_CATEGORIES,
  NON_EMPIRICAL_CATEGORIES
} from '../../models/v11/ScientificEvidenceObservation.js';

/**
 * SpeedTwin V11 — Reproducible Validation Methodology & Governance Service
 *
 * Implements:
 *  - Domain-specific, statistically justified minimum evidence thresholds (NO arbitrary universal n=10!)
 *  - Official 5-state V11 evaluation status classifier
 *  - Strict separation of empirical evidence vs simulated/demo/predicted records
 *  - Leakage-free holdout splitting (spatial segment, spatial corridor, temporal, grouped journey, independent)
 *  - Duplicate / overlapping observation & source-leakage auditing
 *  - Authoritative engineering & statistical reference registry
 */

export const VALIDATION_METHODOLOGY_VERSION = 'speedtwin-v11-methodology-1.0.0';

export const V11_EVALUATION_STATUSES = [
  'NOT_EVALUATED',
  'INSUFFICIENT_EVIDENCE',
  'PRELIMINARY_EVALUATION',
  'EVALUATED',
  'REQUIRES_INDEPENDENT_REVIEW'
];

/**
 * Configurable domain-specific minimum evidence requirements with documented statistical rationale.
 * Never uses an arbitrary universal minimum (e.g. n=10) across heterogeneous road safety tasks.
 */
export const DOMAIN_EVIDENCE_REQUIREMENTS = {
  SPEED_INTELLIGENCE: {
    domain: 'SPEED_INTELLIGENCE',
    preliminaryMinObservations: 15,
    preliminaryMinIndependentGroups: 5,
    evaluatedMinObservations: 60,
    evaluatedMinIndependentGroups: 15,
    evaluatedMinSegments: 10,
    justification:
      'Grouped operating-speed errors exhibit intra-journey correlation (ICC ~0.2-0.4). At least 15 independent journeys across >=10 distinct segments (n>=60 journey-segment pairs) are needed to bound MAE 95% CI width within ~±2-3 km/h without journey leakage (FHWA Travel Time / Spot Speed Study Handbook).'
  },
  ROAD_AUDIT: {
    domain: 'ROAD_AUDIT',
    preliminaryMinObservations: 15,
    preliminaryMinIndependentGroups: 10,
    evaluatedMinObservations: 40,
    evaluatedMinIndependentGroups: 30,
    evaluatedMinSegments: 30,
    justification:
      'Evaluating multi-class geometry and roadside hazard screening (curves, junctions, shoulders, school zones) requires >=30 independently surveyed 100m segments so rare hazard classes (sharp curves, school zones) have non-zero support for Precision/Recall/F1 (IRC:SP:88 Road Safety Audit Manual).'
  },
  SPEED_GUARD: {
    domain: 'SPEED_GUARD',
    preliminaryMinObservations: 25,
    preliminaryMinIndependentGroups: 5,
    evaluatedMinObservations: 100,
    evaluatedMinIndependentGroups: 15,
    evaluatedMinSegments: 5,
    justification:
      'Estimating 85th-percentile speed (V85) and speeding exceedance rates with ±5-8% binomial CI and k>=3 privacy aggregation per checkpoint requires >=100 valid speed readings across >=15 independent vehicles/journeys against verified posted legal limits (FHWA Spot Speed Sample Size Guidelines).'
  },
  SIGN_AUDIT: {
    domain: 'SIGN_AUDIT',
    preliminaryMinObservations: 30,
    preliminaryMinIndependentGroups: 15,
    evaluatedMinObservations: 150,
    evaluatedMinIndependentGroups: 50,
    evaluatedMinSegments: 15,
    justification:
      'Evaluating traffic sign classification, OCR CER, and bounding-box detection AP across daytime/nighttime/occlusion strata requires >=150 independently labelled real road images spanning multiple IRC:67 sign classes.'
  },
  NIGHT_SIGHT: {
    domain: 'NIGHT_SIGHT',
    preliminaryMinObservations: 15,
    preliminaryMinIndependentGroups: 10,
    evaluatedMinObservations: 40,
    evaluatedMinIndependentGroups: 20,
    evaluatedMinSegments: 20,
    justification:
      'Comparing daytime, twilight, and nighttime visibility and validating Stopping Sight Distance (SSD) against physical sight-distance or calibrated lux measurements requires >=20 paired day/night segment audits across dry and adverse conditions.'
  },
  BUDGET_OPTIMISER: {
    domain: 'BUDGET_OPTIMISER',
    preliminaryMinObservations: 5,
    preliminaryMinIndependentGroups: 3,
    evaluatedMinObservations: 10,
    evaluatedMinIndependentGroups: 5,
    evaluatedMinSegments: 5,
    justification:
      'Mathematical solver optimality is verified exhaustively on synthetic test cases (software correctness), while empirical benefit-cost calibration requires >=10 real implemented sites with verified PWD/NHAI actual expenditure and post-implementation outcomes.'
  },
  INTERVENTION_EFFECTIVENESS: {
    domain: 'INTERVENTION_EFFECTIVENESS',
    preliminaryMinObservations: 30,
    preliminaryMinIndependentGroups: 2,
    evaluatedMinObservations: 150,
    evaluatedMinIndependentGroups: 5,
    evaluatedMinSegments: 3,
    justification:
      'Observational before-after evaluation with untreated control sites (Difference-in-Differences / Empirical Bayes) requires >=3 treated sites, comparable untreated control sites, >=30-day post windows, and >=150 total verified speed/compliance measurements to mitigate regression-to-the-mean and seasonality (FHWA Highway Safety Manual, Part C/D).'
  }
};

/**
 * Authoritative Engineering & Statistical Reference Registry
 * Strictly real, verifiable public references — zero fabricated papers.
 */
export const AUTHORITATIVE_REFERENCES = {
  IRC_73_SSD: {
    id: 'IRC_73_SSD',
    sourceTitle: 'Geometric Design Standards for Rural (Non-Urban) Highways (IRC:73)',
    publishingOrganisation: 'Indian Roads Congress (IRC)',
    publicationYear: 1980,
    sectionOrPage: 'Sight Distance / Stopping Sight Distance (standard kinematic braking formula; updated in IRC:73-2023 revision — full text of 2023 edition not locally archived)',
    sourceUrl: 'https://irc.nic.in/',
    formula: 'SSD = 0.278 * V * t + V^2 / (254 * (f +/- G))',
    assumptions: 'Perception-reaction time t = 2.5 s; longitudinal friction coefficient f ~ 0.35 (dry asphalt) to 0.28 (wet); grade G as decimal (+/- upgrade/downgrade).',
    units: { V: 'km/h', t: 'seconds', f: 'dimensionless', G: 'decimal (m/m)', SSD: 'metres' },
    applicability: 'Two-lane and multi-lane rural highways for passenger cars on paved surfaces.',
    limitations: 'Heavy vehicles require longer braking distances; atmospheric meteorological visibility is NOT geometric roadway SSD; full IRC:73-2023 local verification required before statutory design sign-off.'
  },
  AASHTO_GREEN_BOOK_SSD: {
    id: 'AASHTO_GREEN_BOOK_SSD',
    sourceTitle: 'A Policy on Geometric Design of Highways and Streets (7th Edition)',
    publishingOrganisation: 'American Association of State Highway and Transportation Officials (AASHTO)',
    publicationYear: 2018,
    sectionOrPage: 'Chapter 3, Section 3.2.2 — Stopping Sight Distance (Eq. 3-2 & 3-3)',
    sourceUrl: 'https://store.transportation.org/',
    formula: 'SSD = 0.278 * V * t + V^2 / (254 * ((a / 9.81) +/- G))',
    assumptions: 'Brake reaction time t = 2.5 s; deceleration rate a = 3.4 m/s^2 (equivalent f ~ 0.347 on level dry pavement).',
    units: { V: 'km/h', t: 'seconds', a: 'm/s^2', G: 'decimal', SSD: 'metres' },
    applicability: 'Baseline kinematic stopping sight distance verification.',
    limitations: 'Wet/worn rural Indian pavement friction may be lower than 0.347; local field skid-resistance testing is advised.'
  },
  MORTH_SO_1522E: {
    id: 'MORTH_SO_1522E',
    sourceTitle: 'Ministry of Road Transport and Highways Notification S.O. 1522(E) — Maximum Speed Limits',
    publishingOrganisation: 'Ministry of Road Transport and Highways (MoRTH), Government of India',
    publicationYear: 2018,
    sectionOrPage: 'Table of maximum speed limits by vehicle category and road class (April 6, 2018)',
    sourceUrl: 'https://morth.nic.in/',
    assumptions: 'National upper speed ceilings by vehicle class; State Governments / NHAI / local district authorities may notify lower local limits.',
    units: { speedLimit: 'km/h' },
    applicability: 'Statutory upper-bound reference only — never overrides locally gazetted/signed speed limits.',
    limitations: 'Does not replace site-specific posted speed limit signs; unposted sections cannot be used for automated enforcement claims.'
  },
  WHO_MANAGING_SPEED: {
    id: 'WHO_MANAGING_SPEED',
    sourceTitle: 'Managing Speed',
    publishingOrganisation: 'World Health Organization (WHO)',
    publicationYear: 2017,
    sectionOrPage: 'Safe System Biomechanical Impact Speed Thresholds (pp. 4-12)',
    sourceUrl: 'https://www.who.int/publications/i/item/managing-speed',
    assumptions: 'Biomechanical survivability benchmarks: ~30 km/h where vulnerable road users mix with motor traffic, ~50 km/h at at-grade side-impact junctions, ~70 km/h on undivided roads with head-on conflict risk.',
    units: { speed: 'km/h' },
    applicability: 'Experimental Safe System safety-benchmark screening reference.',
    limitations: 'International Safe System engineering guidance; NOT a legally enforceable speed limit in India.'
  },
  IRC_67_SIGNS: {
    id: 'IRC_67_SIGNS',
    sourceTitle: 'Code of Practice for Road Signs (IRC:67-2022, Fourth Revision)',
    publishingOrganisation: 'Indian Roads Congress (IRC)',
    publicationYear: 2022,
    sectionOrPage: 'Mandatory/Regulatory, Cautionary/Warning, and Informatory Sign Standards & Retroreflective Sheeting',
    sourceUrl: 'https://irc.nic.in/',
    assumptions: 'Standardized Indian sign shapes, colours, placement distances, and Type IV/XI retroreflective sheeting.',
    units: { distance: 'metres', retroreflectivity: 'cd/lx/m^2' },
    applicability: 'Reference taxonomy for SignAudit AI manual verification and signage gap screening.',
    limitations: 'Generic COCO-SSD does NOT implement full IRC:67 classes; physical retroreflectometer measurements are required for compliance.'
  },
  IRC_99_TRAFFIC_CALMING: {
    id: 'IRC_99_TRAFFIC_CALMING',
    sourceTitle: 'Guidelines for Traffic Calming Measures in Urban and Rural Areas (IRC:99-2018)',
    publishingOrganisation: 'Indian Roads Congress (IRC)',
    publicationYear: 2018,
    sectionOrPage: 'Rural Settlement Gateways, Transverse Bar Markings, School Zones & Rumble Strips',
    sourceUrl: 'https://irc.nic.in/',
    assumptions: 'Physical and perceptual speed transition countermeasures for highways entering habitations.',
    units: { speed: 'km/h', spacing: 'metres' },
    applicability: 'Candidate engineering intervention catalogue for rural settlement transitions.',
    limitations: 'Site-specific drainage, visibility, and NHAI/PWD approval required prior to installation.'
  },
  FHWA_HSM_EVALUATION: {
    id: 'FHWA_HSM_EVALUATION',
    sourceTitle: 'Highway Safety Manual (1st Edition) & FHWA Guide for Developing Quality Crash Modification Factors',
    publishingOrganisation: 'AASHTO / Federal Highway Administration (FHWA)',
    publicationYear: 2010,
    sectionOrPage: 'Part C & D — Observational Before-After Evaluation (Empirical Bayes & Comparison-Group / DiD Methods)',
    sourceUrl: 'https://safety.fhwa.dot.gov/',
    assumptions: 'Controlling for regression-to-the-mean (RTM), traffic volume exposure changes, and secular/seasonal trends using untreated comparison sites.',
    units: { speed: 'km/h', crashes: 'count/year' },
    applicability: 'Methodological foundation for SpeedTwin intervention before-after evaluation and confounding caveats.',
    limitations: 'Simple before-after without comparison groups or Empirical Bayes shrinkage cannot establish causal crash reduction.'
  }
};

/**
 * Filters raw observations strictly for empirical validation, counting & explaining every excluded record.
 */
export function filterEmpiricalObservations(observations = [], { allowUnverifiedField = false } = {}) {
  const eligible = [];
  const excluded = [];
  const exclusionReasons = {};

  const recordExclusion = (obs, reason) => {
    excluded.push({ observationId: obs?.observationId || String(obs?._id || 'unknown'), reason });
    exclusionReasons[reason] = (exclusionReasons[reason] || 0) + 1;
  };

  for (const obs of observations || []) {
    if (!obs) continue;
    if (obs.isSyntheticExample) {
      recordExclusion(obs, 'SYNTHETIC_EXAMPLE_EXCLUDED');
      continue;
    }
    if (NON_EMPIRICAL_CATEGORIES.includes(obs.evidenceCategory)) {
      recordExclusion(obs, `NON_EMPIRICAL_CATEGORY_${obs.evidenceCategory}`);
      continue;
    }
    if (obs.verificationStatus === 'REJECTED' || obs.verificationStatus === 'SUPERSEDED') {
      recordExclusion(obs, `VERIFICATION_STATUS_${obs.verificationStatus}`);
      continue;
    }
    if (obs.usedAsModelInput) {
      recordExclusion(obs, 'LEAKAGE_PREVENTION_USED_AS_MODEL_INPUT');
      continue;
    }
    if (obs.evidenceCategory === 'UNVERIFIED_FIELD_OBSERVATION' && !allowUnverifiedField) {
      recordExclusion(obs, 'UNVERIFIED_FIELD_OBSERVATION_PENDING_REVIEW');
      continue;
    }
    if (
      !EMPIRICAL_ELIGIBLE_CATEGORIES.includes(obs.evidenceCategory) &&
      !(allowUnverifiedField && obs.evidenceCategory === 'UNVERIFIED_FIELD_OBSERVATION')
    ) {
      recordExclusion(obs, `NOT_INDEPENDENT_GROUND_TRUTH_${obs.evidenceCategory || 'UNKNOWN'}`);
      continue;
    }
    eligible.push(obs);
  }

  return {
    totalInput: (observations || []).length,
    eligible,
    eligibleCount: eligible.length,
    excludedCount: excluded.length,
    exclusionReasons,
    excludedSample: excluded.slice(0, 25)
  };
}

/**
 * Classifies evaluation status according to domain-specific minimum evidence requirements.
 */
export function determineEvaluationStatus({
  domain,
  eligibleCount = 0,
  independentGroupCount = 0,
  coveredSegmentsCount = 0,
  hasConflictingOrAnomalousResults = false,
  hasIndependentExternalReview = false,
  customThresholds = null
}) {
  const req = customThresholds || DOMAIN_EVIDENCE_REQUIREMENTS[domain] || DOMAIN_EVIDENCE_REQUIREMENTS.SPEED_INTELLIGENCE;

  if (eligibleCount === 0) {
    return {
      status: 'NOT_EVALUATED',
      certificationStatus: 'RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED',
      requirements: req,
      shortfalls: [
        `0 empirical ground-truth observations available (preliminary requires >= ${req.preliminaryMinObservations}, full evaluation requires >= ${req.evaluatedMinObservations}).`
      ]
    };
  }

  const shortfalls = [];
  if (eligibleCount < req.preliminaryMinObservations) {
    shortfalls.push(`Observed n=${eligibleCount} < preliminary minimum ${req.preliminaryMinObservations}.`);
  }
  if (independentGroupCount < req.preliminaryMinIndependentGroups) {
    shortfalls.push(
      `Independent groups/clusters=${independentGroupCount} < preliminary minimum ${req.preliminaryMinIndependentGroups}.`
    );
  }

  if (shortfalls.length > 0) {
    return {
      status: 'INSUFFICIENT_EVIDENCE',
      certificationStatus: 'RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED',
      requirements: req,
      shortfalls
    };
  }

  const fullShortfalls = [];
  if (eligibleCount < req.evaluatedMinObservations) {
    fullShortfalls.push(`Observed n=${eligibleCount} < full evaluation minimum ${req.evaluatedMinObservations}.`);
  }
  if (independentGroupCount < req.evaluatedMinIndependentGroups) {
    fullShortfalls.push(
      `Independent groups/clusters=${independentGroupCount} < full evaluation minimum ${req.evaluatedMinIndependentGroups}.`
    );
  }
  if (req.evaluatedMinSegments && coveredSegmentsCount < req.evaluatedMinSegments) {
    fullShortfalls.push(`Distinct segments=${coveredSegmentsCount} < full evaluation minimum ${req.evaluatedMinSegments}.`);
  }

  if (fullShortfalls.length > 0) {
    return {
      status: 'PRELIMINARY_EVALUATION',
      certificationStatus: 'RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED',
      requirements: req,
      shortfalls: fullShortfalls
    };
  }

  if (hasConflictingOrAnomalousResults || !hasIndependentExternalReview) {
    return {
      status: hasConflictingOrAnomalousResults ? 'REQUIRES_INDEPENDENT_REVIEW' : 'EVALUATED',
      certificationStatus: 'RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED',
      requirements: req,
      shortfalls: hasConflictingOrAnomalousResults
        ? ['Conflicting reviewer findings or high calibration drift require independent road-safety peer review.']
        : []
    };
  }

  return {
    status: 'EVALUATED',
    certificationStatus: 'RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED',
    requirements: req,
    shortfalls: []
  };
}

/**
 * Reproducible, leakage-free train/evaluation splitter supporting:
 *  - GROUPED_JOURNEY_HOLDOUT (keeps all GPS points from the same journey in one partition)
 *  - SPATIAL_SEGMENT_HOLDOUT (keeps all observations on a road segment in one partition)
 *  - SPATIAL_CORRIDOR_HOLDOUT (holds out an entire corridor when >=2 corridors exist)
 *  - TEMPORAL_HOLDOUT (earliest trainFraction chronologically -> train, latest -> eval)
 *  - INDEPENDENT_HOLDOUT (deterministic seeded split when records are already independent)
 */
export function buildLeakageFreeHoldoutSplit(
  records = [],
  {
    strategy = 'GROUPED_JOURNEY_HOLDOUT',
    trainFraction = 0.7,
    seed = 2027,
    groupKeyFn = (r) => r.journeyId || r.observationId,
    segmentKeyFn = (r) => r.stableSegmentCode || r.segmentCode || 'UNKNOWN_SEG',
    corridorKeyFn = (r) => String(r.corridorId || r.corridorCode || 'UNKNOWN_CORR'),
    timestampFn = (r) => (r.observedAt ? new Date(r.observedAt).getTime() : 0)
  } = {}
) {
  if (!records || records.length < 2) {
    return {
      strategy,
      seed,
      feasible: false,
      reason: 'INSUFFICIENT_RECORDS_FOR_SPLIT',
      train: [],
      eval: [],
      leakageAudit: {
        journeyOverlapCount: 0,
        segmentOverlapCount: 0,
        duplicateIdOverlapCount: 0,
        sourceLeakageCount: 0,
        leakageFree: true
      }
    };
  }

  const rng = createSeededRng(seed);
  const shuffledOrder = (items) => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng.uniform(0, i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  let train = [];
  let evalSet = [];
  let appliedStrategy = strategy;

  if (strategy === 'TEMPORAL_HOLDOUT') {
    // Group by journey first so repeated pings of the same journey never straddle the timestamp cut!
    const byJourney = new Map();
    for (const r of records) {
      const g = String(groupKeyFn(r));
      if (!byJourney.has(g)) byJourney.set(g, { key: g, minTs: Infinity, rows: [] });
      const entry = byJourney.get(g);
      entry.minTs = Math.min(entry.minTs, timestampFn(r));
      entry.rows.push(r);
    }
    const orderedGroups = Array.from(byJourney.values()).sort((a, b) => a.minTs - b.minTs);
    if (orderedGroups.length < 2) {
      return {
        strategy,
        seed,
        feasible: false,
        reason: 'REQUIRES_AT_LEAST_2_DISTINCT_TIME_GROUPS',
        train: [],
        eval: [],
        leakageAudit: { journeyOverlapCount: 0, segmentOverlapCount: 0, duplicateIdOverlapCount: 0, sourceLeakageCount: 0, leakageFree: true }
      };
    }
    const cut = Math.max(1, Math.min(orderedGroups.length - 1, Math.floor(orderedGroups.length * trainFraction)));
    train = orderedGroups.slice(0, cut).flatMap((g) => g.rows);
    evalSet = orderedGroups.slice(cut).flatMap((g) => g.rows);
  } else if (strategy === 'SPATIAL_CORRIDOR_HOLDOUT') {
    const corridors = Array.from(new Set(records.map((r) => corridorKeyFn(r)))).sort();
    if (corridors.length < 2) {
      appliedStrategy = 'SPATIAL_SEGMENT_HOLDOUT_FALLBACK_SINGLE_CORRIDOR';
      const segs = shuffledOrder(Array.from(new Set(records.map((r) => segmentKeyFn(r)))));
      const cut = Math.max(1, Math.min(segs.length - 1, Math.floor(segs.length * trainFraction)));
      const trainSegs = new Set(segs.slice(0, cut));
      train = records.filter((r) => trainSegs.has(segmentKeyFn(r)));
      evalSet = records.filter((r) => !trainSegs.has(segmentKeyFn(r)));
    } else {
      const heldOut = corridors[corridors.length - 1];
      train = records.filter((r) => corridorKeyFn(r) !== heldOut);
      evalSet = records.filter((r) => corridorKeyFn(r) === heldOut);
    }
  } else if (strategy === 'SPATIAL_SEGMENT_HOLDOUT') {
    const segs = shuffledOrder(Array.from(new Set(records.map((r) => segmentKeyFn(r)))));
    if (segs.length < 2) {
      return {
        strategy,
        seed,
        feasible: false,
        reason: 'REQUIRES_AT_LEAST_2_DISTINCT_SEGMENTS',
        train: [],
        eval: [],
        leakageAudit: { journeyOverlapCount: 0, segmentOverlapCount: 0, duplicateIdOverlapCount: 0, sourceLeakageCount: 0, leakageFree: true }
      };
    }
    const cut = Math.max(1, Math.min(segs.length - 1, Math.floor(segs.length * trainFraction)));
    const trainSegs = new Set(segs.slice(0, cut));
    train = records.filter((r) => trainSegs.has(segmentKeyFn(r)));
    evalSet = records.filter((r) => !trainSegs.has(segmentKeyFn(r)));
  } else if (strategy === 'GROUPED_JOURNEY_HOLDOUT') {
    const groups = shuffledOrder(Array.from(new Set(records.map((r) => String(groupKeyFn(r))))));
    if (groups.length < 2) {
      return {
        strategy,
        seed,
        feasible: false,
        reason: 'REQUIRES_AT_LEAST_2_DISTINCT_JOURNEYS',
        train: [],
        eval: [],
        leakageAudit: { journeyOverlapCount: 0, segmentOverlapCount: 0, duplicateIdOverlapCount: 0, sourceLeakageCount: 0, leakageFree: true }
      };
    }
    const cut = Math.max(1, Math.min(groups.length - 1, Math.floor(groups.length * trainFraction)));
    const trainGroups = new Set(groups.slice(0, cut));
    train = records.filter((r) => trainGroups.has(String(groupKeyFn(r))));
    evalSet = records.filter((r) => !trainGroups.has(String(groupKeyFn(r))));
  } else {
    const ordered = shuffledOrder(records);
    const cut = Math.max(1, Math.min(ordered.length - 1, Math.floor(ordered.length * trainFraction)));
    train = ordered.slice(0, cut);
    evalSet = ordered.slice(cut);
  }

  // Verify zero leakage across journey IDs, observation IDs, and model-input flags
  const trainJourneys = new Set(train.map((r) => String(groupKeyFn(r))));
  const trainSegments = new Set(train.map((r) => segmentKeyFn(r)));
  const trainObsIds = new Set(train.map((r) => String(r.observationId || r._id || '')).filter(Boolean));

  const journeyOverlapCount = evalSet.filter((r) => trainJourneys.has(String(groupKeyFn(r)))).length;
  const segmentOverlapCount = evalSet.filter((r) => trainSegments.has(segmentKeyFn(r))).length;
  const duplicateIdOverlapCount = evalSet.filter((r) => trainObsIds.has(String(r.observationId || r._id || ''))).length;
  const sourceLeakageCount = evalSet.filter((r) => Boolean(r.usedAsModelInput)).length;

  const expectedZeroJourney = ['GROUPED_JOURNEY_HOLDOUT', 'TEMPORAL_HOLDOUT'].includes(strategy);
  const expectedZeroSegment = ['SPATIAL_SEGMENT_HOLDOUT', 'SPATIAL_CORRIDOR_HOLDOUT'].includes(strategy);

  return {
    strategy: appliedStrategy,
    requestedStrategy: strategy,
    seed,
    trainFraction: roundTo(train.length / records.length, 3),
    feasible: train.length > 0 && evalSet.length > 0,
    trainCount: train.length,
    evalCount: evalSet.length,
    train,
    eval: evalSet,
    leakageAudit: {
      journeyOverlapCount,
      segmentOverlapCount,
      duplicateIdOverlapCount,
      sourceLeakageCount,
      leakageFree:
        duplicateIdOverlapCount === 0 &&
        sourceLeakageCount === 0 &&
        (!expectedZeroJourney || journeyOverlapCount === 0) &&
        (!expectedZeroSegment || segmentOverlapCount === 0)
    }
  };
}
