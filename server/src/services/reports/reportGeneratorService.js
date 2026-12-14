import PDFDocument from 'pdfkit';
import { roundTo } from '../../utils/stats.js';

/**
 * Report & Export Engine (Section 39)
 * Generates professional multi-section PDFKit engineering assessment reports,
 * plus exact CSV and GeoJSON exports matching backend database records.
 */
export function generateCorridorPdfBuffer({
  corridor,
  segments = [],
  verificationTasks = [],
  zones = [],
  latestBudgetPlan = null
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 45, size: 'A4', bufferPages: true });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header Banner
    doc.rect(0, 0, doc.page.width, 86).fill('#0B1220');
    doc.fillColor('#10B981').fontSize(18).font('Helvetica-Bold').text('SPEEDTWIN v7', 45, 24);
    doc
      .fillColor('#F8FAFC')
      .fontSize(10)
      .font('Helvetica')
      .text('Safer Speeds Through Evidence, Intelligence and Action — Preliminary Engineering Screening Report', 45, 48);
    doc
      .fillColor('#94A3B8')
      .fontSize(8.5)
      .text(`Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC | Provenance Mode: ${corridor.provenanceMode}`, 45, 64);

    doc.moveDown(3.2);
    doc.fillColor('#0F172A');

    // Section 1: Corridor Overview
    sectionHeading(doc, '1. Corridor & Evidence Tier Overview');
    const counts = corridor.summaryCounts || {};
    const cov = corridor.coverageSummary || {};
    keyValueRow(doc, 'Corridor Name', corridor.name);
    keyValueRow(doc, 'Highway Reference / Region', `${corridor.highwayRef || 'N/A'} — ${corridor.stateRegion || 'Tamil Nadu, India'}`);
    keyValueRow(doc, 'Total Assessed Length', `${corridor.totalLengthKm} km (${segments.length} segments @ ~100m nominal)`);
    keyValueRow(doc, 'Active Evidence Tier', `Tier ${corridor.evidenceTier} (${tierName(corridor.evidenceTier)})`);
    keyValueRow(doc, 'Overall Coverage Index', `${Math.round((cov.overallCompleteness || 0) * 100)}%`);
    keyValueRow(
      doc,
      'Selective Decision Breakdown',
      `Priority Review: ${counts.PRIORITY_REVIEW || 0} | Verify First: ${counts.VERIFY_FIRST || 0} | Monitor: ${counts.MONITOR || 0} | Cannot Assess: ${counts.CANNOT_ASSESS || 0}`
    );

    doc.moveDown(0.7);
    sectionHeading(doc, '2. Data Availability & Provenance Gate');
    const covRows = [
      ['Road Network (OSM)', cov.roadNetwork],
      ['Building Footprints', cov.buildingFootprints],
      ['Schools & Hospitals', cov.institutions],
      ['Street-Level Imagery (Mapillary)', cov.streetImagery],
      ['Official Posted Speed Limits', cov.postedSpeedLimits],
      ['Traffic-Volume Anchors', cov.trafficVolume],
      ['Observed Vehicle Operating Speeds', cov.operatingSpeeds],
      ['Independent Reference Validation', cov.independentValidation]
    ];
    for (const [label, status] of covRows) {
      keyValueRow(doc, label, status || 'UNAVAILABLE');
    }

    if (Array.isArray(cov.feasibilityNotes) && cov.feasibilityNotes.length > 0) {
      doc.moveDown(0.3);
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#334155');
      for (const note of cov.feasibilityNotes) {
        doc.text(`• ${note}`);
      }
      doc.fillColor('#0F172A').font('Helvetica');
    }

    // Section 3: Top Priority & Verify-First Segments
    doc.moveDown(0.8);
    sectionHeading(doc, '3. Highest-Priority Highway Segments Requiring Engineering Review');
    const topSegments = [...segments]
      .sort((a, b) => (b.quickSummary?.safetyPriorityScore ?? -1) - (a.quickSummary?.safetyPriorityScore ?? -1))
      .slice(0, 12);

    doc.fontSize(8).font('Helvetica-Bold');
    doc.text('Segment | Chainage | Context | Bench | Op.Speed | VRU / Hwy Risk | Score (P10-P90) | Classification');
    doc.moveTo(45, doc.y + 2).lineTo(550, doc.y + 2).stroke('#CBD5E1');
    doc.moveDown(0.4);
    doc.font('Helvetica').fontSize(7.8);

    for (const s of topSegments) {
      const qs = s.quickSummary || {};
      const spdStr =
        s.speedEstimate?.centralEstimateKmh != null
          ? `${s.speedEstimate.centralEstimateKmh} km/h (${s.speedEstimate.provenanceStatus.slice(0, 3)})`
          : 'Unobserved';
      const uncStr =
        qs.uncertaintyLower != null ? `(${qs.uncertaintyLower}-${qs.uncertaintyUpper})` : '';
      doc.text(
        `${s.segmentCode} | km ${s.chainageStartKm}-${s.chainageEndKm} | ${s.primaryContext} | ${
          s.benchmark?.candidateBenchmarkKmh ?? '-'
        } km/h | ${spdStr} | ${qs.vruRisk}/${qs.openHighwayRisk} | ${
          qs.safetyPriorityScore ?? 'N/A'
        } ${uncStr} | ${qs.decisionClass}`
      );
    }

    // Section 4: Intelligent Verification Queue
    doc.moveDown(0.8);
    sectionHeading(doc, '4. Prioritised Field Verification Tasks (Value-of-Information Queue)');
    const topTasks = verificationTasks.slice(0, 8);
    if (topTasks.length === 0) {
      doc.fontSize(8.5).text('No pending verification tasks.');
    } else {
      for (const t of topTasks) {
        doc
          .fontSize(8.2)
          .font('Helvetica-Bold')
          .text(
            `[${t.status}] ${t.segmentCode} — Missing/Uncertain: ${t.missingAttribute} (Priority: ${t.verificationPriorityScore}, P(Change): ${Math.round(
              t.probDecisionChange * 100
            )}%)`
          );
        doc
          .font('Helvetica')
          .fontSize(7.8)
          .fillColor('#334155')
          .text(`   Method: ${t.suggestedMethod}`)
          .fillColor('#0F172A');
      }
    }

    // Section 5: Candidate Safety Zones
    doc.moveDown(0.8);
    sectionHeading(doc, '5. Candidate IRC Safety-Review Zones');
    if (zones.length === 0) {
      doc.fontSize(8.5).text('No candidate safety zones generated yet.');
    } else {
      for (const z of zones.slice(0, 6)) {
        doc
          .fontSize(8.3)
          .font('Helvetica-Bold')
          .text(
            `${z.zoneCode}: ${z.name} — ${z.totalLengthMetres}m | Candidate Benchmark: ${z.candidateBenchmarkKmh} km/h`
          );
        doc
          .font('Helvetica')
          .fontSize(7.8)
          .text(`   Suggested Categories: ${(z.recommendedTreatmentCategories || []).join(', ')}`);
      }
    }

    // Section 6: Budget Plan Summary
    if (latestBudgetPlan) {
      doc.moveDown(0.8);
      sectionHeading(doc, '6. Illustrative Budget Allocation Summary');
      keyValueRow(doc, 'Available Budget', `INR ${latestBudgetPlan.budgetINR.toLocaleString('en-IN')}`);
      keyValueRow(doc, 'Allocated Cost', `INR ${latestBudgetPlan.totalCostINR.toLocaleString('en-IN')}`);
      keyValueRow(doc, 'Remaining Budget', `INR ${latestBudgetPlan.remainingBudgetINR.toLocaleString('en-IN')}`);
      keyValueRow(
        doc,
        'Estimated Relative Benefit Index',
        `${latestBudgetPlan.estimatedRelativeBenefit} (Uncertainty range: ${(latestBudgetPlan.benefitUncertaintyRange || []).join(' – ')})`
      );
      keyValueRow(doc, 'Selected Countermeasures', `${(latestBudgetPlan.selectedAllocations || []).length} segment treatments`);
    }

    // Section 7: Methodology, Attribution & Mandatory Engineering Disclaimer
    doc.moveDown(0.9);
    sectionHeading(doc, '7. Methodology References, Licences & Engineering Disclaimer');
    doc.fontSize(7.8).fillColor('#334155');
    doc.text(
      'References: WHO Managing Speed (2017) Safe System biomechanical thresholds; MoRTH Notification S.O. 1522(E) (2018) statutory speed framework; IRC:99-2018 Guidelines for Traffic Calming Measures; IRC:67-2022 Road Signs; IRC:103-2022 Pedestrian Facilities; Nilsson (2004) / Elvik (2019) kinetic severity scaling.'
    );
    doc.moveDown(0.3);
    doc.text('Geospatial Data Attribution: Map & network geometry © OpenStreetMap contributors under ODbL 1.0.');
    doc.moveDown(0.4);
    doc
      .font('Helvetica-Bold')
      .fillColor('#991B1B')
      .text(
        'MANDATORY ENGINEERING DISCLAIMER: SpeedTwin v7 is a preliminary road-safety screening and decision-support tool. Candidate safety benchmarks, relative risk scores, Monte Carlo quantiles, and illustrative treatment cost/effectiveness ranges do NOT constitute crash-probability predictions, legally enforceable speed limits, or approved construction drawings. All findings require field verification and formal sign-off by qualified NHAI / State PWD highway safety engineers.'
      );

    doc.end();
  });
}

function sectionHeading(doc, title) {
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0B1220').text(title);
  doc.moveTo(45, doc.y + 2).lineTo(550, doc.y + 2).stroke('#10B981');
  doc.moveDown(0.45);
}

function keyValueRow(doc, key, value) {
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1E293B').text(`${key}: `, { continued: true });
  doc.font('Helvetica').fillColor('#0F172A').text(String(value));
}

function tierName(tier) {
  if (tier === 2) return 'Observed Mobility Data';
  if (tier === 1) return 'Enhanced Evidence';
  return 'Open Geospatial Data';
}

export function generateCorridorCsv({ corridor, segments = [] }) {
  const headers = [
    'segmentCode',
    'corridorName',
    'sequenceIndex',
    'chainageStartKm',
    'chainageEndKm',
    'lengthMetres',
    'roadClassification',
    'primaryContext',
    'coexistingContexts',
    'postedSpeedKmh',
    'candidateBenchmarkKmh',
    'operatingSpeedKmh',
    'speedProvenance',
    'operatingSpeedGapKmh',
    'postedLimitGapKmh',
    'vruRisk',
    'openHighwayRisk',
    'personalRisk',
    'collectiveHarm',
    'relativeExposureIndex',
    'safetyPriorityScore',
    'scoreType',
    'evidenceCompleteness',
    'uncertaintyP10',
    'uncertaintyP90',
    'robustnessLabel',
    'decisionClass',
    'actionCategories'
  ];

  const escapeCsv = (val) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [headers.join(',')];
  for (const s of segments) {
    const qs = s.quickSummary || {};
    const row = [
      s.segmentCode,
      corridor?.name || '',
      s.sequenceIndex,
      s.chainageStartKm,
      s.chainageEndKm,
      s.lengthMetres,
      s.roadClassification,
      s.primaryContext,
      (s.contexts || []).join('|'),
      s.infrastructure?.postedSpeedKmh ?? '',
      s.benchmark?.candidateBenchmarkKmh ?? '',
      s.speedEstimate?.centralEstimateKmh ?? '',
      s.speedEstimate?.provenanceStatus ?? 'MISSING',
      s.mismatch?.operatingSpeedGapKmh ?? '',
      s.mismatch?.postedLimitGapKmh ?? '',
      qs.vruRisk ?? '',
      qs.openHighwayRisk ?? '',
      qs.personalRisk ?? '',
      qs.collectiveHarm ?? '',
      s.exposure?.relativeExposureIndex ?? '',
      qs.safetyPriorityScore ?? '',
      qs.scoreType ?? '',
      roundTo(qs.evidenceCompleteness, 2) ?? '',
      qs.uncertaintyLower ?? '',
      qs.uncertaintyUpper ?? '',
      qs.robustnessLabel ?? '',
      qs.decisionClass ?? '',
      (qs.actionCategories || []).join('|')
    ];
    lines.push(row.map(escapeCsv).join(','));
  }

  return lines.join('\n');
}

export function generateCorridorGeoJson({ corridor, segments = [], zones = [] }) {
  const features = segments.map((s) => ({
    type: 'Feature',
    id: s.segmentCode,
    properties: {
      segmentId: String(s._id),
      segmentCode: s.segmentCode,
      corridorId: String(corridor._id),
      corridorName: corridor.name,
      provenanceMode: corridor.provenanceMode,
      evidenceTier: corridor.evidenceTier,
      chainageStartKm: s.chainageStartKm,
      chainageEndKm: s.chainageEndKm,
      lengthMetres: s.lengthMetres,
      roadClassification: s.roadClassification,
      primaryContext: s.primaryContext,
      contexts: s.contexts,
      postedSpeedKmh: s.infrastructure?.postedSpeedKmh ?? null,
      pedestrianSeparation: s.infrastructure?.pedestrianSeparation ?? 'UNKNOWN',
      medianAvailable: s.infrastructure?.medianAvailable ?? 'UNKNOWN',
      candidateBenchmarkKmh: s.benchmark?.candidateBenchmarkKmh ?? null,
      operatingSpeedKmh: s.speedEstimate?.centralEstimateKmh ?? null,
      speedProvenance: s.speedEstimate?.provenanceStatus ?? 'MISSING',
      operatingSpeedGapKmh: s.mismatch?.operatingSpeedGapKmh ?? null,
      postedLimitGapKmh: s.mismatch?.postedLimitGapKmh ?? null,
      relativeExposureIndex: s.exposure?.relativeExposureIndex ?? null,
      ...s.quickSummary
    },
    geometry: s.geometry
  }));

  return {
    type: 'FeatureCollection',
    metadata: {
      generator: 'SpeedTwin v7',
      exportedAt: new Date().toISOString(),
      corridorName: corridor.name,
      provenanceMode: corridor.provenanceMode,
      evidenceTier: corridor.evidenceTier,
      attribution: '© OpenStreetMap contributors (ODbL 1.0)',
       candidateZoneCount: zones.length
    },
    features
  };
}
