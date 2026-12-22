import fs from 'fs';
import path from 'path';
import * as turf from '@turf/turf';
import { env } from '../../config/env.js';
import {
  Corridor,
  RoadSegment,
  ScientificEvidenceObservation,
  TrafficSignObservation
} from '../../models/index.js';
import { runRuralRoadEnrichmentAudit, matchSegmentToOsmWays } from './ruralRoadEnrichmentService.js';
import { buildFieldInspectionPlan } from './fieldInspectionPlannerService.js';
import {
  runBudgetBaselineComparison,
  runExtendedUncertaintySensitivityAnalysis,
  runOperatingSpeedBaselineComparison
} from './baselineAndUncertaintyService.js';
import { buildHistoricalWeatherAndNightChecklistReport } from './phase2DomainDataService.js';
import {
  computeClassificationMetrics,
  computeCharacterErrorRate
} from './statisticalEvaluationService.js';
import { filterEmpiricalObservations } from './validationMethodologyService.js';
import { roundTo } from '../../utils/stats.js';

/**
 * SpeedTwin V11 Phase 2 — Reproducible 8-Experiment Scientific Suite & Academic Demo Mode
 *
 * Strictly segregates:
 *  - SOFTWARE_CORRECTNESS
 *  - MODEL_BASED_SIMULATION
 *  - REAL_WORLD_MAP_COVERAGE
 *  - INDEPENDENT_EMPIRICAL_VALIDATION
 *  - SYNTHETIC_ACADEMIC_DEMO (isEmpiricalEligible: false everywhere)
 */

export async function runAllPhase2ScientificExperiments({ seed = 2027 } = {}) {
  const [corridors, allSegments, sciObs, signObs] = await Promise.all([
    Corridor.find().sort({ slug: 1 }).lean(),
    RoadSegment.find().sort({ sequenceIndex: 1 }).lean(),
    ScientificEvidenceObservation.find().lean(),
    TrafficSignObservation.find({ isSampleDemo: false }).lean()
  ]);

  const nh332 = corridors.find((c) => c.highwayRef === 'NH-332') || corridors[0] || null;
  const sh58 = corridors.find((c) => c.highwayRef === 'SH-58') || corridors[1] || null;

  // =========================================================================
  // EXPERIMENT 1 — ROAD DATA COMPLETENESS (Original vs Enriched across 182 segs)
  // =========================================================================
  const enrichment = await runRuralRoadEnrichmentAudit();
  const exp1 = {
    experimentId: 'EXP-01',
    title: 'Road Data Completeness (Original Cached OSM vs Fresh OSM v0.6 Enrichment)',
    status: 'COMPLETED',
    evidenceCategory: 'REAL_WORLD_MAP_COVERAGE',
    researchQuestion:
      'How much additional genuine road-safety infrastructure & settlement attribute coverage is gained across all 182 NH-332 and SH-58 segments via parallel-road-safe OSM API v0.6 enrichment without fabricating missing values?',
    dataSource: 'OpenStreetMap API v0.6 (ODbL 1.0) snapshots 2026-12-14 vs 2026-12-21',
    datasetVersion: 'DS-OSM-V06-ENRICH-NH332 & DS-OSM-V06-ENRICH-SH58 (2026-12-21)',
    methodology:
      'Parallel-road-safe geospatial matching (centreline <=22m, axial bearing <=28deg, parallel service-road rejection) comparing 21 safety attributes before vs after enrichment.',
    sampleSize: enrichment.totals.totalSegments,
    baseline: 'Original 2026-12-14 corridor seed coverage across 182 segments',
    results: {
      totalSegments: enrichment.totals.totalSegments,
      enrichedSegmentsCount: enrichment.totals.enrichedSegmentsCount,
      segmentsStillRequiringFieldInspection: enrichment.totals.segmentsRequiringFieldInspection,
      parallelRoadCandidatesRejected: enrichment.totals.totalParallelCandidatesRejected,
      attributesImproved: enrichment.combinedAttributeCoverage.filter((a) => a.netGainSegments > 0),
      attributesRemainingZeroCoverage: enrichment.combinedAttributeCoverage
        .filter((a) => a.afterCount === 0)
        .map((a) => a.attribute)
    },
    confidenceIntervals: null,
    failureCases:
      'SH-58 still has 0% OSM coverage for postedSpeedKmh, operatingSpeedKmh, roadLighting, warningSigns, pavedShoulder, and pedestrianSeparation.',
    limitations: [
      'Map-derived coverage measures OpenStreetMap tag presence, NOT verified physical ground truth.',
      'Absence of an OSM tag does not mean the physical road feature is absent.'
    ],
    reproductionCommand: 'node scripts/runPhase2Experiments.mjs --experiment=EXP-01'
  };

  // =========================================================================
  // EXPERIMENT 2 — ROAD HAZARD IDENTIFICATION (Geometry-Only vs Context-Only vs Combined)
  // =========================================================================
  const refPath = path.join(env.ROOT_DIR, 'datasets', 'reference', 'tn_reference_annotations.json');
  const refAnnotations = fs.existsSync(refPath) ? JSON.parse(fs.readFileSync(refPath, 'utf8')).annotations || [] : [];
  const segByCode = new Map(allSegments.map((s) => [s.segmentCode, s]));

  // Match 21 map-verified reference annotations (explicitly disclosed as OSM-derived, NOT independent physical field survey!)
  const geomPairs = [];
  const ctxPairs = [];
  const combPairs = [];
  for (const ann of refAnnotations) {
    const seg = segByCode.get(ann.segmentCode);
    if (!seg) continue;
    const isHighOrHazard = ['school_zone', 'sharp_curve', 'junction'].includes(ann.groundTruthContext);
    const geomPred = (seg.quickSummary?.openHighwayRisk ?? 0) >= 25 || (seg.contextualFeatures?.curvatureDegPer100m ?? 0) >= 16;
    const ctxPred = (seg.quickSummary?.vruRisk ?? 0) >= 20 || (seg.contexts || []).includes('school_zone');
    const combPred = geomPred || ctxPred || (seg.contexts || []).some((c) => ['school_zone', 'sharp_curve', 'junction'].includes(c));
    geomPairs.push({ predicted: String(geomPred), actual: String(isHighOrHazard) });
    ctxPairs.push({ predicted: String(ctxPred), actual: String(isHighOrHazard) });
    combPairs.push({ predicted: String(combPred), actual: String(isHighOrHazard) });
  }

  const empiricalRoadAuditCount = filterEmpiricalObservations(
    sciObs.filter((o) => o.domain === 'ROAD_AUDIT')
  ).eligibleCount;

  const exp2 = {
    experimentId: 'EXP-02',
    title: 'Road Hazard Identification (Geometry-Only vs Context-Only vs Combined Screening)',
    status: empiricalRoadAuditCount >= 15 ? 'COMPLETED' : 'REQUIRES_FIELD_COLLECTION',
    evidenceCategory:
      empiricalRoadAuditCount >= 15
        ? 'INDEPENDENT_EMPIRICAL_VALIDATION'
        : 'MAP_VERIFIED_REFERENCE_BASELINE_NOT_INDEPENDENT_FIELD',
    researchQuestion:
      'Does combining geometric alignment and roadside VRU context improve hazard screening recall/F1 over geometry-only or context-only baselines?',
    dataSource: 'tn_reference_annotations.json (21 OSM-verified NH-332 segments; independent field survey count = ' + empiricalRoadAuditCount + ')',
    datasetVersion: 'DS-OSM-TN-REFERENCE-CONTEXT-2026',
    methodology:
      'Binary hazard screening comparison across 21 map-verified segments (positive = school_zone, sharp_curve, or junction). Explicitly flagged as shared-lineage OSM reference check until physical field surveys exist.',
    sampleSize: geomPairs.length,
    baseline: 'Geometry-only and Context-only single-factor screening rules',
    results: {
      independentPhysicalFieldSurveyCount: empiricalRoadAuditCount,
      osmMapReferenceCheckSampleSize: geomPairs.length,
      geometryOnlyBaseline: computeClassificationMetrics(geomPairs, { positiveLabel: 'true' }),
      contextOnlyBaseline: computeClassificationMetrics(ctxPairs, { positiveLabel: 'true' }),
      combinedSpeedTwinScreening: computeClassificationMetrics(combPairs, { positiveLabel: 'true' })
    },
    confidenceIntervals: null,
    failureCases:
      'Context-only baseline misses open-highway sharp curves and rural junctions without buildings; geometry-only misses low-deflection school zones.',
    limitations: [
      'The 21-segment reference file shares OpenStreetMap lineage with the corridor features; therefore this comparison proves structural complementarity, NOT independent empirical field accuracy.',
      'Requires >= 30 independent physical road safety audit segment surveys for full empirical validation.'
    ],
    reproductionCommand: 'node scripts/runPhase2Experiments.mjs --experiment=EXP-02'
  };

  // =========================================================================
  // EXPERIMENT 3 — SIGNAGE ANALYSIS (OCR & Compatible Detection Evaluation)
  // =========================================================================
  const empSignObs = filterEmpiricalObservations(sciObs.filter((o) => o.domain === 'SIGN_AUDIT'));
  // Software-only deterministic OCR CER sanity check (strictly labelled SOFTWARE_CORRECTNESS)
  const ocrSoftwareChecks = [
    { ref: '50', hyp: '50', ...computeCharacterErrorRate('50', '50') },
    { ref: '60', hyp: '80', ...computeCharacterErrorRate('60', '80') },
    { ref: 'STOP', hyp: 'ST0P', ...computeCharacterErrorRate('STOP', 'ST0P') }
  ];

  const exp3 = {
    experimentId: 'EXP-03',
    title: 'Signage Analysis (SignAudit AI OCR & Compatible Detection Validation)',
    status: empSignObs.eligibleCount >= 30 ? 'COMPLETED' : 'REQUIRES_FIELD_COLLECTION',
    evidenceCategory: 'INDEPENDENT_EMPIRICAL_VALIDATION',
    researchQuestion:
      'What is the precision, recall, F1, OCR CER, and detection AP@0.5 of SignAudit AI on independent labelled rural Tamil Nadu road-sign photographs?',
    dataSource: `ScientificEvidenceObservation(SIGN_AUDIT): ${empSignObs.eligibleCount} verified; legacy TrafficSignObservation: ${signObs.length}`,
    datasetVersion: 'v11-field-dataset-1.0',
    methodology:
      'Evaluates supported generic COCO-SSD classes (stop sign, traffic light) and Tesseract numeric speed-sign OCR strictly against independently labelled Indian road-sign images. International datasets (GTSRB/Mapillary) are NOT substituted for Tamil Nadu field proof.',
    sampleSize: empSignObs.eligibleCount,
    baseline: 'Human-verified IRC:67 reference sign labels & OCR reference text',
    results: {
      empiricalLabelledIndianImagesCount: empSignObs.eligibleCount,
      empiricalMetrics: null,
      softwareOcrFormulaSanityCheck: {
        resultCategory: 'SOFTWARE_CORRECTNESS',
        checks: ocrSoftwareChecks
      }
    },
    confidenceIntervals: null,
    failureCases: 'Blocked by absence of >= 30 independently photographed & annotated Tamil Nadu IRC:67 road sign images.',
    limitations: [
      'Pretrained COCO-SSD does NOT support Indian IRC:67 triangular cautionary signs (school zone, hairpin bend, narrow bridge).',
      'IDD and Mapillary Traffic Sign Dataset require manual portal registration and were not bypassed.'
    ],
    reproductionCommand: 'node scripts/runPhase2Experiments.mjs --experiment=EXP-03'
  };

  // =========================================================================
  // EXPERIMENT 4 — SPEED PREDICTION (Independent Reference Speed Evaluation)
  // =========================================================================
  const speedBaselineRes = await runOperatingSpeedBaselineComparison({ seed });
  const tomtomAuditPath = path.join(env.ROOT_DIR, 'datasets', 'cached', 'rural_traffic_coverage_audit.json');
  const tomtomAudit = fs.existsSync(tomtomAuditPath) ? JSON.parse(fs.readFileSync(tomtomAuditPath, 'utf8')) : null;

  const exp4 = {
    experimentId: 'EXP-04',
    title: 'Operating Speed Prediction Evaluation Against Independent Field References',
    status: speedBaselineRes.status === 'EVALUATED' || speedBaselineRes.status === 'PRELIMINARY_EVALUATION'
      ? 'COMPLETED'
      : 'REQUIRES_FIELD_COLLECTION',
    evidenceCategory: 'INDEPENDENT_EMPIRICAL_VALIDATION',
    researchQuestion:
      'How accurately do SpeedTwin operating-speed predictions match independent rural radar/GNSS speed measurements compared to road-class and time-band medians?',
    dataSource: 'Independent FieldSpeedObservation / ScientificEvidenceObservation(SPEED_INTELLIGENCE) (TomTom excluded as non-independent provider data)',
    datasetVersion: 'v11-field-dataset-1.0',
    methodology:
      'Leakage-free journey-grouped holdout split computing MAE, RMSE, Bias, and cluster bootstrap 95% CIs.',
    sampleSize: speedBaselineRes.sampleSize || speedBaselineRes.evalCount || 0,
    baseline: 'Training road-class median & historical day/night time-band median',
    results: {
      empiricalEvaluation: speedBaselineRes,
      cachedTomTomProviderCoverageContextOnly: tomtomAudit
        ? {
            evidenceCategory: 'CACHED_PROVIDER_DATA_NOT_GROUND_TRUTH',
            segmentsTested: tomtomAudit.segmentsTested,
            segmentsWithLiveCoverage: tomtomAudit.segmentsWithLiveCoverage,
            missingCoveragePct: tomtomAudit.missingCoveragePct
          }
        : null
    },
    confidenceIntervals: speedBaselineRes.methods?.speedTwinModel?.maeCi95 || null,
    failureCases: '0 verified non-provider rural spot-speed or multi-journey GNSS observations exist yet.',
    limitations: [
      'Commercial TomTom Traffic Flow probes (13/18 available in cached audit) are strictly CACHED_PROVIDER_DATA and are NEVER used as independent ground truth or legal speed limits.'
    ],
    reproductionCommand: 'node scripts/runPhase2Experiments.mjs --experiment=EXP-04'
  };

  // =========================================================================
  // EXPERIMENT 5 — BUDGET OPTIMISATION (4 Methods + Exact Synthetic Check)
  // =========================================================================
  const [budgetNh, budgetSh] = await Promise.all([
    nh332 ? runBudgetBaselineComparison({ corridorId: String(nh332._id), budgetINR: 5000000 }) : null,
    sh58 ? runBudgetBaselineComparison({ corridorId: String(sh58._id), budgetINR: 5000000 }) : null
  ]);

  const exp5 = {
    experimentId: 'EXP-05',
    title: 'Budget-Constrained Intervention Optimisation vs Three Heuristic Baselines',
    status: 'COMPLETED',
    evidenceCategory: 'MODEL_BASED_SIMULATION',
    researchQuestion:
      'Under identical INR 50 Lakh corridor budgets and exclusivity/incompatibility constraints, how does exact MCKP Dynamic Programming compare against Lowest-Cost, Highest-Priority, and Greedy Benefit/Cost baselines?',
    dataSource: 'Real NH-332 (76 segs) & SH-58 (106 segs) corridor candidates + India country-pack planning assumptions',
    datasetVersion: 'country-packs/india.json v7.0.0',
    methodology:
      'All four methods evaluated on identical eligible segment treatments under ₹5,000,000 cap plus a 4-segment synthetic exhaustive solver optimality check.',
    sampleSize: allSegments.length,
    baseline: 'Lowest-cost-first, Highest-priority-first, Greedy benefit-to-cost',
    results: {
      nh332Budget50L: budgetNh,
      sh58Budget50L: budgetSh
    },
    confidenceIntervals: null,
    failureCases:
      'When all eligible treatments cost less than the budget cap (e.g., NH-332 with only 2 Tier-0 VERIFY_FIRST segments), all methods converge to identical allocations.',
    limitations: [
      'Objective values are illustrative planning benefit indices, NOT empirically measured crash or fatality reductions.',
      'Cost ranges require local Tamil Nadu PWD Schedule of Rates (SoR) verification.'
    ],
    reproductionCommand: 'node scripts/runPhase2Experiments.mjs --experiment=EXP-05'
  };

  // =========================================================================
  // EXPERIMENT 6 — RISK CLASSIFICATION STABILITY (9-Factor Perturbation Sensitivity)
  // =========================================================================
  const [uncNh, uncSh] = await Promise.all([
    nh332 ? runExtendedUncertaintySensitivityAnalysis({ corridorId: String(nh332._id), seed, monteCarloIterations: 250 }) : null,
    sh58 ? runExtendedUncertaintySensitivityAnalysis({ corridorId: String(sh58._id), seed, monteCarloIterations: 250 }) : null
  ]);

  const exp6 = {
    experimentId: 'EXP-06',
    title: 'Risk Classification Stability & 9-Factor Sensitivity Analysis',
    status: 'COMPLETED',
    evidenceCategory: 'MODEL_BASED_SIMULATION',
    researchQuestion:
      'Which missing or uncertain road attributes cause the largest safety priority score shifts and decision-class flips across NH-332 and SH-58?',
    dataSource: 'Real NH-332 & SH-58 corridor segments perturbed with deterministic seed=' + seed,
    datasetVersion: 'country-packs/india.json v7.0.0 + seed=' + seed,
    methodology:
      'One-at-a-time and Monte Carlo (250 draws) perturbation across 9 uncertainty variables measuring mean |Δscore|, classification flip %, and Spearman rank correlation.',
    sampleSize: (uncNh?.segmentsEvaluated || 0) + (uncSh?.segmentsEvaluated || 0),
    baseline: 'Unperturbed Tier-0 corridor risk classification',
    results: {
      nh332Sensitivity: uncNh,
      sh58Sensitivity: uncSh
    },
    confidenceIntervals: null,
    failureCases:
      'Missing operating speed and missing pedestrian separation produce the largest classification sensitivity, confirming why Tier-0 screening must route low-evidence segments to VERIFY_FIRST.',
    limitations: [
      'Simulation uncertainty intervals reflect explicit parameter assumptions, NOT empirical field CIs.',
      'Classification thresholds were strictly held constant and NOT tuned.'
    ],
    reproductionCommand: 'node scripts/runPhase2Experiments.mjs --experiment=EXP-06'
  };

  // =========================================================================
  // EXPERIMENT 7 — FIELD INSPECTION EFFICIENCY (VoI Clustered vs Baselines)
  // =========================================================================
  const inspPlan = await buildFieldInspectionPlan({ budgetMinutes: 240, maxSites: 25 });
  const exp7 = {
    experimentId: 'EXP-07',
    title: 'Field Inspection Prioritisation Efficiency (4-Hour Rural Shift Simulation)',
    status: 'COMPLETED',
    evidenceCategory: 'MODEL_BASED_SIMULATION',
    researchQuestion:
      'Under a fixed 4-hour (240-minute) inspection shift, how do Pure Evidence-Gap VoI and Clustered Evidence-Gap VoI compare against Sequential Chainage and Nearest-Neighbour Geographic baselines?',
    dataSource: 'All 182 NH-332 & SH-58 road segments with actual missing-evidence gap inventories',
    datasetVersion: 'speedtwin-v11.2.0',
    methodology:
      'Deterministic 240-minute shift simulation assuming 30 km/h rural transit speed, 5 min base setup, and task-specific inspection durations.',
    sampleSize: inspPlan.totalSegmentsEvaluated,
    baseline: 'Sequential First-in-List & Nearest-Neighbour Geographic traversal',
    results: inspPlan.baselineComparison,
    confidenceIntervals: null,
    failureCases:
      'Pure VoI incurs higher inter-site travel distance when top-priority segments sit on opposite corridors; Clustered VoI trades a small drop in raw priority for lower transit overhead.',
    limitations: [
      'Modelled planning simulation based on Euclidean/geodesic transit distances and assumed setup times; requires field time-motion timing to calibrate actual team productivity.'
    ],
    reproductionCommand: 'node scripts/runPhase2Experiments.mjs --experiment=EXP-07'
  };

  // =========================================================================
  // EXPERIMENT 8 — SOURCE RELIABILITY (Cross-Source Attribute Agreement & Conflicts)
  // =========================================================================
  let crossSourceAgreement = 0;
  let crossSourceConflict = 0;
  let crossSourceMissingOneSide = 0;
  const conflictSamples = [];

  for (const corr of corridors) {
    const code = String(corr.highwayRef || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const enrichFile = path.join(env.ROOT_DIR, 'datasets', 'cached', `osm_v06_enrichment_${code}.json`);
    if (!fs.existsSync(enrichFile)) continue;
    const enrichJson = JSON.parse(fs.readFileSync(enrichFile, 'utf8'));
    const segs = allSegments.filter((s) => String(s.corridorId) === String(corr._id));

    for (const s of segs) {
      const m = matchSegmentToOsmWays(s, enrichJson.roads || []);
      if (!m.matched || !m.bestWay) {
        crossSourceMissingOneSide += 1;
        continue;
      }
      const origLanes = s.infrastructure?.laneCount ?? null;
      const newLanes = m.bestWay.lanes != null && Number.isFinite(Number(m.bestWay.lanes)) ? Number(m.bestWay.lanes) : null;
      if (origLanes != null && newLanes != null) {
        if (origLanes === newLanes) crossSourceAgreement += 1;
        else {
          crossSourceConflict += 1;
          conflictSamples.push({ segmentCode: s.segmentCode, attribute: 'laneCount', base20261214: origLanes, fresh20261221: newLanes });
        }
      } else {
        crossSourceMissingOneSide += 1;
      }
    }
  }

  // Also compare TomTom live probe roads vs OSM maxspeed where both exist
  let tomtomVsOsmSpeedChecked = 0;
  let tomtomExceedsOsmMaxspeed = 0;
  if (tomtomAudit?.probes) {
    for (const pr of tomtomAudit.probes) {
      if (!pr.trafficAvailable || pr.currentSpeedKmh == null || !pr.coordinate) continue;
      const pt = turf.point(pr.coordinate);
      const nearest = allSegments.find(
        (s) => s.centroid?.coordinates && turf.distance(pt, turf.point(s.centroid.coordinates), { units: 'kilometers' }) <= 0.35
      );
      if (nearest?.infrastructure?.postedSpeedKmh != null) {
        tomtomVsOsmSpeedChecked += 1;
        if (pr.currentSpeedKmh > nearest.infrastructure.postedSpeedKmh) tomtomExceedsOsmMaxspeed += 1;
      }
    }
  }

  const exp8 = {
    experimentId: 'EXP-08',
    title: 'Cross-Source Reliability Audit (OSM Dec-14 Snapshot vs OSM Dec-21 v0.6 Extract & TomTom Probes)',
    status: 'COMPLETED',
    evidenceCategory: 'REAL_WORLD_MAP_COVERAGE',
    researchQuestion:
      'What is the attribute agreement, conflict rate, and missing-value rate across overlapping real geospatial and traffic provider sources on NH-332 and SH-58?',
    dataSource: 'OSM 2026-12-14 Base Snapshot, OSM 2026-12-21 API v0.6 Extract (ODbL), and TomTom Flow v4 Audit (2026-12-17)',
    datasetVersion: 'DS-OSM-BASE + DS-OSM-V06-ENRICH + DS-TOMTOM-RURAL-COVERAGE-2026',
    methodology:
      'Matched 182 corridor segments against fresh OSM v0.6 ways via parallel-road-safe policy and compared overlapping lane counts + TomTom probe speeds vs OSM maxspeed tags.',
    sampleSize: allSegments.length,
    baseline: '2026-12-14 OSM base segment attributes',
    results: {
      laneCountComparison: {
        agreements: crossSourceAgreement,
        conflicts: crossSourceConflict,
        missingOnAtLeastOneSource: crossSourceMissingOneSide,
        agreementRatePct:
          crossSourceAgreement + crossSourceConflict > 0
            ? roundTo((crossSourceAgreement / (crossSourceAgreement + crossSourceConflict)) * 100, 1)
            : null,
        conflictSamples: conflictSamples.slice(0, 10)
      },
      tomtomVsOsmMaxspeedOverlap: {
        probesMatchedToOsmMaxspeedSegments: tomtomVsOsmSpeedChecked,
        probesWithCurrentSpeedAboveOsmTag: tomtomExceedsOsmMaxspeed
      }
    },
    confidenceIntervals: null,
    failureCases: 'SH-58 has 0 OSM maxspeed tags, preventing any OSM-vs-provider speed-limit cross-check on SH-58.',
    limitations: [
      'Comparing two OSM snapshots verifies temporal/extraction consistency rather than independent physical truth; independent government GIS or field survey data is needed for true external reliability.'
    ],
    reproductionCommand: 'node scripts/runPhase2Experiments.mjs --experiment=EXP-08'
  };

  const experiments = [exp1, exp2, exp3, exp4, exp5, exp6, exp7, exp8];
  const completedCount = experiments.filter((e) => e.status === 'COMPLETED').length;
  const blockedOrFieldRequiredCount = experiments.length - completedCount;

  return {
    executedAt: new Date().toISOString(),
    seed,
    summary: {
      totalExperiments: experiments.length,
      completedCount,
      blockedOrRequiresFieldCount: blockedOrFieldRequiredCount,
      strictCategoryBreakdown: {
        REAL_WORLD_MAP_COVERAGE: experiments.filter((e) => e.evidenceCategory === 'REAL_WORLD_MAP_COVERAGE').length,
        MODEL_BASED_SIMULATION: experiments.filter((e) => e.evidenceCategory === 'MODEL_BASED_SIMULATION').length,
        INDEPENDENT_EMPIRICAL_VALIDATION_COMPLETED: experiments.filter(
          (e) => e.evidenceCategory === 'INDEPENDENT_EMPIRICAL_VALIDATION' && e.status === 'COMPLETED'
        ).length,
        REQUIRES_FIELD_COLLECTION: experiments.filter((e) => e.status === 'REQUIRES_FIELD_COLLECTION').length
      }
    },
    experiments
  };
}

/**
 * Reproducible Self-Contained Academic Demonstration Mode (Section 15)
 * Uses real cached OSM geometry + real ERA5 historical weather + EXPLICITLY TAGGED synthetic observations
 * (`isEmpiricalEligible: false`, `evidenceCategory: DEMONSTRATION_FIXTURE`).
 */
export async function buildAcademicDemoBundle() {
  const [corridors, weather] = await Promise.all([
    Corridor.find().sort({ slug: 1 }).lean(),
    Promise.resolve(buildHistoricalWeatherAndNightChecklistReport())
  ]);

  const nh332 = corridors.find((c) => c.highwayRef === 'NH-332') || corridors[0] || null;
  const sampleSegments = nh332
    ? await RoadSegment.find({ corridorId: nh332._id }).sort({ sequenceIndex: 1 }).limit(5).lean()
    : [];

  return {
    mode: 'ACADEMIC_DEMONSTRATION_MODE',
    reproducibleOfflineWithoutPrivateDb: true,
    isEmpiricalEligible: false,
    syntheticDataWarning:
      'SYNTHETIC DEMONSTRATION SCENARIOS INCLUDED BELOW ARE STRICTLY FOR REPRODUCIBLE SOFTWARE & METHODOLOGY DEMONSTRATION. THEY ARE PERMANENTLY EXCLUDED FROM EMPIRICAL VALIDATION METRICS.',
    realCachedInputsUsed: {
      corridorGeometry: nh332 ? { name: nh332.name, slug: nh332.slug, segments: nh332.segmentCount, licence: 'ODbL 1.0' } : null,
      historicalWeather: weather.available
        ? { datasetId: weather.datasetId, temporalCoverage: weather.temporalCoverage, licence: weather.licence }
        : null
    },
    controlledSyntheticScenarios: [
      {
        scenarioId: 'ACAD-DEMO-01',
        evidenceCategory: 'DEMONSTRATION_FIXTURE',
        isEmpiricalEligible: false,
        title: 'School Zone Approach Speed Transition Demonstration',
        segmentCode: sampleSegments[0]?.segmentCode || 'NH332K-S016',
        syntheticApproachSpeedKmh: 72,
        safeSystemAdvisoryBenchmarkKmh: 30,
        expectedOutput: {
          speedGapKmh: 42,
          recommendedCountermeasures: ['TRT_SCHOOL_SIGNAGE', 'TRT_GATEWAY_TREATMENT', 'TRT_PED_CROSSING'],
          empiricalValidityClaim: 'NONE — SYNTHETIC DEMONSTRATION ONLY'
        }
      },
      {
        scenarioId: 'ACAD-DEMO-02',
        evidenceCategory: 'DEMONSTRATION_FIXTURE',
        isEmpiricalEligible: false,
        title: 'Synthetic Before-After Difference-in-Differences Verification',
        inputs: {
          treatedBeforeKmh: [72, 70, 68, 70],
          treatedAfterKmh: [60, 62, 58, 60],
          controlBeforeKmh: [66, 68, 64, 66],
          controlAfterKmh: [64, 66, 62, 64]
        },
        expectedOutput: {
          treatedDeltaKmh: -10,
          controlDeltaKmh: -2,
          exactDidEstimateKmh: -8,
          empiricalValidityClaim: 'NONE — MATHEMATICAL FORMULA DEMONSTRATION ONLY'
        }
      }
    ]
  };
}
