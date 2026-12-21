import PDFDocument from 'pdfkit';
import {
  getV11ValidationOverview,
  runAllBaselinesBundle,
  getReproducibilityManifest
} from './v11ScientificValidationService.js';
import { runExtendedUncertaintySensitivityAnalysis } from './baselineAndUncertaintyService.js';

/**
 * SpeedTwin V11 — Scientific Validation Report Generator (JSON, CSV, PDF)
 *
 * Strictly segregates:
 *  1. SOFTWARE TEST RESULTS
 *  2. SIMULATION RESULTS
 *  3. EMPIRICAL FIELD RESULTS
 *  4. PROPOSED FUTURE EVALUATION
 * Never merges them into an overall accuracy percentage.
 */

export async function buildV11ScientificReportPayload({ corridorId = null, seed = 2027 } = {}) {
  const [overview, baselines, uncertainty, reproducibility] = await Promise.all([
    getV11ValidationOverview({ corridorId, seed }),
    runAllBaselinesBundle({ corridorId, seed }),
    runExtendedUncertaintySensitivityAnalysis({ corridorId, seed }),
    getReproducibilityManifest()
  ]);

  return {
    projectInformation: {
      name: 'SpeedTwin V11 — Rural Road & Highway Safety Digital Twin',
      track: 'Track 1 — Safer Speeds on Rural Roads and Highways',
      primaryCorridors: ['NH-332 Koliyanur to Valavanur', 'SH-58 Chengalpattu to Thirukazhukundram'],
      evaluationDate: new Date().toISOString(),
      certificationStatus: 'RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED'
    },
    reproducibility,
    strictCategorySections: {
      SOFTWARE_TEST_RESULTS: {
        description: 'Algorithmic & physics formula verification checks (NOT empirical road safety accuracy).',
        nightSightSsdFormulaChecks: overview.domains.nightsight.softwareEngineeringFormulaVerification,
        budgetExhaustiveSyntheticCheck: baselines.budgetAllocation?.syntheticExactVerification || null
      },
      SIMULATION_RESULTS: {
        description: 'Model sensitivity, Monte Carlo uncertainty, and budget solver comparison under planning assumptions.',
        budgetOptimiserComparison: baselines.budgetAllocation,
        uncertaintySensitivitySummary: {
          segmentsEvaluated: uncertainty.segmentsEvaluated,
          randomSeed: uncertainty.randomSeed,
          mostInfluentialVariables: uncertainty.mostInfluentialVariables || []
        }
      },
      EMPIRICAL_FIELD_RESULTS: {
        description: 'Metrics computed strictly from verified field observations and authoritative external records (excluding all simulated/demo records).',
        summary: overview.summary,
        evidenceQuality: overview.evidenceQuality,
        domainEvaluations: Object.fromEntries(
          Object.entries(overview.domains).map(([key, d]) => [
            key,
            {
              evaluationStatus: d.evaluationStatus,
              sampleSize: d.sampleSize,
              eligibleObservations: d.eligibleObservations,
              excludedObservations: d.excludedObservations,
              confidenceIntervals: d.confidenceIntervals,
              limitations: d.limitations,
              recommendedNextAction: d.recommendedNextAction
            }
          ])
        ),
        operatingSpeedBaselineComparison: baselines.operatingSpeed,
        hazardScreeningBaselineComparison: baselines.roadHazardScreening,
        hazardWarningBaselineComparison: baselines.hazardWarnings
      },
      PROPOSED_FUTURE_EVALUATION: {
        description: 'Required independent field campaigns before making empirical effectiveness or certification claims.',
        actions: Object.values(overview.domains).map((d) => ({
          domain: d.domain,
          currentStatus: d.evaluationStatus,
          recommendedNextAction: d.recommendedNextAction
        }))
      }
    }
  };
}

export function formatV11ReportCsv(payload) {
  const emp = payload.strictCategorySections.EMPIRICAL_FIELD_RESULTS;
  const headers = [
    'resultCategory',
    'domain',
    'evaluationStatus',
    'sampleSize',
    'eligibleObservations',
    'excludedObservations',
    'algorithmVersion',
    'datasetVersion',
    'recommendedNextAction'
  ];
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const [domainKey, d] of Object.entries(emp.domainEvaluations || {})) {
    lines.push(
      [
        'EMPIRICAL_FIELD_RESULTS',
        domainKey,
        d.evaluationStatus,
        d.sampleSize,
        d.eligibleObservations,
        d.excludedObservations,
        payload.reproducibility.algorithmVersion,
        payload.reproducibility.datasetVersion,
        d.recommendedNextAction
      ]
        .map(esc)
        .join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

export function generateV11ScientificReportPdfBuffer(payload) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 45, size: 'A4', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.rect(0, 0, doc.page.width, 82).fill('#0B1220');
    doc.fillColor('#10B981').fontSize(16).font('Helvetica-Bold').text('SPEEDTWIN V11 — SCIENTIFIC VALIDATION REPORT', 45, 22);
    doc
      .fillColor('#E2E8F0')
      .fontSize(9)
      .font('Helvetica')
      .text(
        `Track 1: Safer Speeds on Rural Roads & Highways | Evaluated: ${payload.projectInformation.evaluationDate.slice(0, 19).replace('T', ' ')} UTC`,
        45,
        44
      );
    doc
      .fillColor('#94A3B8')
      .fontSize(8)
      .text(
        `Git: ${payload.reproducibility.gitCommit} | Algorithm: ${payload.reproducibility.algorithmVersion} | Dataset: ${payload.reproducibility.datasetVersion}`,
        45,
        60
      );

    doc.moveDown(3);
    doc.fillColor('#0F172A');

    const heading = (title) => {
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0B1220').text(title);
      doc.moveTo(45, doc.y + 2).lineTo(550, doc.y + 2).stroke('#10B981');
      doc.moveDown(0.35);
      doc.font('Helvetica').fontSize(8.5).fillColor('#1E293B');
    };

    // Section 1: Empirical Field Results
    const emp = payload.strictCategorySections.EMPIRICAL_FIELD_RESULTS;
    heading('1. EMPIRICAL FIELD RESULTS (Verified Observations Only — Simulated Data Excluded)');
    doc.text(
      `Empirically Evaluated Domains: ${emp.summary.empiricallyEvaluatedDomains} / ${emp.summary.totalDomains} | Preliminary: ${emp.summary.preliminaryDomains} | Not Evaluated / Insufficient: ${emp.summary.notEvaluatedOrInsufficientDomains}`
    );
    doc.text(
      `Universal Evidence Observations Stored: ${emp.evidenceQuality.universalObservations.totalStored} (Empirical Eligible: ${emp.evidenceQuality.universalObservations.empiricalEligibleCount}, Excluded: ${emp.evidenceQuality.universalObservations.excludedNonEmpiricalOrUnverifiedCount})`
    );
    doc.moveDown(0.3);
    for (const [key, d] of Object.entries(emp.domainEvaluations || {})) {
      doc
        .font('Helvetica-Bold')
        .text(`• ${key.toUpperCase()}: ${d.evaluationStatus} (n=${d.sampleSize}, excluded=${d.excludedObservations})`);
      doc.font('Helvetica').fontSize(8).fillColor('#475569').text(`  Next: ${d.recommendedNextAction}`);
      doc.fontSize(8.5).fillColor('#1E293B');
    }

    // Section 2: Simulation Results
    const sim = payload.strictCategorySections.SIMULATION_RESULTS;
    heading('2. SIMULATION RESULTS (Uncertainty Sensitivity & Algorithmic Budget Benchmarks)');
    if (sim.budgetOptimiserComparison?.methods) {
      const m = sim.budgetOptimiserComparison.methods;
      doc.text(
        `Corridor Budget Benchmark (${sim.budgetOptimiserComparison.corridorName || 'N/A'}, INR ${sim.budgetOptimiserComparison.budgetINR?.toLocaleString('en-IN')}):`
      );
      doc.text(
        `  Lowest-Cost: ${m.lowestCostFirst.objectiveFunctionValue} | Highest-Priority: ${m.highestPriorityFirst.objectiveFunctionValue} | Greedy B/C: ${m.greedyBenefitToCost.objectiveFunctionValue} | MCKP DP: ${m.mckpDynamicProgramming.objectiveFunctionValue}`
      );
    }
    if (sim.uncertaintySensitivitySummary?.mostInfluentialVariables?.length) {
      doc.moveDown(0.25);
      doc.text(
        `Top Sensitivity Drivers (seed=${sim.uncertaintySensitivitySummary.randomSeed}, n=${sim.uncertaintySensitivitySummary.segmentsEvaluated} segs):`
      );
      for (const v of sim.uncertaintySensitivitySummary.mostInfluentialVariables) {
        doc.text(
          `  #${v.rank} ${v.variable}: mean |Δscore| = ${v.meanAbsScoreShiftPts} pts, class flip = ${v.classificationFlipRatePct}%, Spearman r = ${v.spearmanRankStability ?? 'N/A'}`
        );
      }
    }

    // Section 3: Software Test Results
    const sw = payload.strictCategorySections.SOFTWARE_TEST_RESULTS;
    heading('3. SOFTWARE TEST RESULTS (Engineering Formula & Solver Verification Only)');
    if (sw.budgetExhaustiveSyntheticCheck) {
      const s = sw.budgetExhaustiveSyntheticCheck;
      doc.text(
        `Synthetic Budget Solver Check: DP benefit=${s.dpBenefit} >= best heuristic=${s.bestHeuristicBaselineBenefit} (${s.dpMatchesOrBeatsAllBaselines ? 'PASS' : 'FAIL'}), constraint violations=${s.constraintViolations}, runtime=${s.dpRuntimeMs} ms.`
      );
    }
    if (sw.nightSightSsdFormulaChecks?.checks?.length) {
      const maxDelta = Math.max(...sw.nightSightSsdFormulaChecks.checks.map((c) => Math.abs(c.deltaM || 0)));
      doc.text(`NightSight AASHTO/IRC:73 SSD Formula Verification: max formula deviation = ${maxDelta} m across 3 kinematic test cases.`);
    }

    // Section 4: Proposed Future Evaluation & Scientific Disclaimer
    heading('4. PROPOSED FUTURE EVALUATION & SCIENTIFIC INTEGRITY DISCLAIMER');
    doc.fontSize(8).fillColor('#991B1B').font('Helvetica-Bold').text(
      'SCIENTIFIC INTEGRITY NOTICE: SpeedTwin V11 is a research prototype — NOT a certified or government-gazetted enforcement instrument. Software tests and simulations verify engineering correctness only and are strictly segregated from empirical field accuracy. No empirical fatality or crash reduction is claimed without verified longitudinal field data.'
    );

    doc.end();
  });
}
