/**
 * SpeedTwin Reports & Engineering Documentation Adapter
 *
 * Dual-mode frontend reporting integration layer:
 * - PREVIEW MODE (default): Builds genuine local PDF, CSV, and GeoJSON engineering
 *   documents strictly from existing preliminary preview screening records, authentic
 *   OSM highway geometries, and read-only Strategy drafts. Every Preview document
 *   visibly displays "PRELIMINARY SCREENING — DEMONSTRATION DATA" and appropriate
 *   engineering limitations.
 * - BACKEND MODE (opt-in only when VITE_SPEEDTWIN_API_BASE_URL is configured):
 *   Supports verified server-generated corridor exports (/api/corridors/:id/export/pdf,
 *   csv, geojson) with strict MongoDB ObjectId checks, Content-Type validation,
 *   Content-Disposition filename extraction, and zero silent fallback to preview data.
 */

import {
  buildCorridorAnalytics,
  getConfiguredBackendBaseUrl,
  isBackendConfigured,
  isValidMongoObjectId,
  EXACT_EMPTY_MESSAGES,
} from './analyticsAdapter.js';
import {
  computeManualDraftBudgetSummary,
  formatINR,
  formatINRCompact,
  INTERVENTION_CATEGORY_MAP,
  OPTIMISATION_ALGORITHM_ID,
} from './strategyAdapter.js';
import { DECISION_META } from './previewDataAdapter.js';
import { getAuthToken, getAnonymousSessionId } from '../services/speedtwinApiClient.js';

export const REPORTS_DATA_MODES = {
  PREVIEW: 'preview',
  BACKEND: 'backend',
};

export const PRELIMINARY_BANNER_TEXT = 'PRELIMINARY SCREENING — DEMONSTRATION DATA';

export const REPORTS_TABS = [
  { id: 'studio', label: 'Report Studio', shortLabel: 'Studio' },
  { id: 'exports', label: 'Data Exports', shortLabel: 'Exports' },
  { id: 'evidence', label: 'Evidence & Verification', shortLabel: 'Evidence' },
  { id: 'validation', label: 'Scientific Validation', shortLabel: 'Validation' },
  { id: 'history', label: 'Report History', shortLabel: 'History' },
];

export const REPORTS_BACKEND_CONTRACTS = {
  corridors: 'GET /api/corridors',
  corridorMapBundle: 'GET /api/corridors/:id/map-bundle',
  corridorSegments: 'GET /api/corridors/:id/segments',
  corridorZones: 'GET /api/corridors/:id/zones',
  segmentDetail: 'GET /api/segments/:id',
  exportPdf: 'GET /api/corridors/:id/export/pdf',
  exportCsv: 'GET /api/corridors/:id/export/csv',
  exportGeoJson: 'GET /api/corridors/:id/export/geojson',
  verification: 'GET /api/verification',
  budget: 'GET /api/budget',
  scenarios: 'GET /api/scenarios',
  validation: 'GET /api/validation',
  audit: 'GET /api/audit',
  commandCentre: 'GET /api/v9/command-centre?corridorId={id}',
  roadAuditReport: 'GET /api/v9/roadaudit/report/:corridorId',
  signAuditInventory: 'GET /api/v9/signaudit/inventory',
  signAuditGapAudit: 'GET /api/v9/signaudit/gap-audit/:corridorId',
  signAuditExport: 'GET /api/v9/signaudit/export/:corridorId/:format',
  crashes: 'GET /api/v9/crashes?corridorId={id}',
};

export const REPORT_TEMPLATES = [
  {
    id: 'executive',
    label: 'Executive Safety Summary',
    shortLabel: 'Executive Summary',
    fileSlug: 'ExecutiveSafetySummary',
    coverStyle: 'compact',
    availableInPreview: true,
    description:
      'Concise decision-maker brief covering corridor identity, risk distribution, top priority locations, key evidence gaps, speed comparisons, and next review steps.',
    defaultSections: [
      { id: 'corridor_overview', label: 'Corridor Overview & Scope', enabled: true },
      { id: 'geographical_route', label: 'Geographical Route Map', enabled: true },
      { id: 'risk_summary', label: 'Risk Distribution & Priority Locations', enabled: true },
      { id: 'speed_summary', label: 'Speed Benchmark Summary', enabled: true },
      { id: 'evidence_gaps', label: 'Key Evidence Gaps & Next Steps', enabled: true },
      { id: 'limitations', label: 'Data Provenance & Limitations', enabled: true },
    ],
  },
  {
    id: 'detailed',
    label: 'Detailed Corridor Assessment',
    shortLabel: 'Detailed Assessment',
    fileSlug: 'SafetyAssessment',
    coverStyle: 'full',
    availableInPreview: true,
    description:
      'Comprehensive engineering assessment document with full cover page, table of contents, route geometry, risk & speed diagnostics, safety zones, contributors, and segment inventory.',
    defaultSections: [
      { id: 'corridor_overview', label: 'Corridor Description & Assessment Scope', enabled: true },
      { id: 'geographical_route', label: 'Geographical Route & Risk Classification', enabled: true },
      { id: 'risk_summary', label: 'Risk Distribution & Primary Contributors', enabled: true },
      { id: 'speed_summary', label: 'Chainage-Based Speed Profile & Differentials', enabled: true },
      { id: 'safety_zones', label: 'Safety Review Zones & Infrastructure', enabled: true },
      { id: 'segment_inventory', label: 'Segment-by-Segment Assessment Inventory', enabled: true },
      { id: 'evidence_gaps', label: 'Evidence Completeness & Gaps', enabled: true },
      { id: 'limitations', label: 'Methodology, Provenance & Limitations', enabled: true },
    ],
  },
  {
    id: 'speed',
    label: 'Speed Intelligence Report',
    shortLabel: 'Speed Intelligence',
    fileSlug: 'SpeedIntelligence',
    coverStyle: 'full',
    availableInPreview: true,
    description:
      'Technical speed alignment dossier separating preliminary engineering benchmarks from legally verified posted limits, with chainage profile, differential histogram, and transition zones.',
    defaultSections: [
      { id: 'corridor_overview', label: 'Speed Assessment Overview', enabled: true },
      { id: 'speed_summary', label: 'Chainage-Based Speed Profile', enabled: true },
      { id: 'speed_differentials', label: 'Benchmark Exceedances & Differential Bands', enabled: true },
      { id: 'speed_transitions', label: 'Transition Zones & Posted Limit Coverage', enabled: true },
      { id: 'segment_inventory', label: 'Segment Speed Audit Table', enabled: true },
      { id: 'limitations', label: 'Compliance & Methodological Limitations', enabled: true },
    ],
  },
  {
    id: 'field_verification',
    label: 'Field Verification Report',
    shortLabel: 'Field Verification',
    fileSlug: 'FieldVerificationChecklist',
    coverStyle: 'compact',
    availableInPreview: true,
    description:
      'Actionable field survey packet listing priority verification locations, coordinates, unverified posted speed limits, missing infrastructure evidence, and printable blank inspection forms.',
    defaultSections: [
      { id: 'corridor_overview', label: 'Verification Scope & Priorities', enabled: true },
      { id: 'geographical_route', label: 'Verification Priority Route Map', enabled: true },
      { id: 'evidence_gaps', label: 'Missing Evidence & Unverified Signage Register', enabled: true },
      { id: 'field_checklist', label: 'Printable Field Inspection Checklist (Blank)', enabled: true },
      { id: 'limitations', label: 'Field Verification Protocol Notes', enabled: true },
    ],
  },
  {
    id: 'intervention_budget',
    label: 'Intervention & Budget Report',
    shortLabel: 'Intervention & Budget',
    fileSlug: 'InterventionBudgetPlan',
    coverStyle: 'full',
    availableInPreview: true,
    description:
      'Planning brief reading current Strategy drafts read-only, detailing proposed interventions, manual Indian-rupee budget assumptions, unpriced items, and backend optimisation readiness.',
    defaultSections: [
      { id: 'corridor_overview', label: 'Planning Envelope & Scope', enabled: true },
      { id: 'geographical_route', label: 'Corridor Context & Proposed Segments', enabled: true },
      { id: 'budget_summary', label: 'Budget Allocation & Category Distribution', enabled: true },
      { id: 'intervention_register', label: 'Proposed Interventions Register (Draft)', enabled: true },
      { id: 'evidence_gaps', label: 'Pre-Implementation Verification Requirements', enabled: true },
      { id: 'limitations', label: 'Planning Assumptions & Limitations', enabled: true },
    ],
  },
  {
    id: 'validation_research',
    label: 'Validation & Research Report',
    shortLabel: 'Validation & Research',
    fileSlug: 'ValidationResearch',
    coverStyle: 'full',
    availableInPreview: true,
    description:
      'Research-grade documentation of methodology, data provenance, evidence completeness, segment uncertainty intervals, and honest status of independent validation studies.',
    defaultSections: [
      { id: 'corridor_overview', label: 'Research Scope & Data Provenance', enabled: true },
      { id: 'uncertainty_analysis', label: 'Segment Uncertainty Spread & Intervals', enabled: true },
      { id: 'validation_status', label: 'System-Wide & Chennai Validation Governance', enabled: true },
      { id: 'evidence_gaps', label: 'Evidence Completeness vs Accuracy Distinction', enabled: true },
      { id: 'limitations', label: 'Methodological Limitations & Research Needs', enabled: true },
    ],
  },
  {
    id: 'specialised',
    label: 'Specialised Safety Reports',
    shortLabel: 'Specialised',
    fileSlug: 'SpecialisedSafety',
    coverStyle: 'compact',
    availableInPreview: false,
    description:
      'Backend-driven RoadAudit, SignAudit, SpeedGuard, NightSight, and Historical Crash Intelligence reports. Generation activates only once verified backend evidence is present.',
    defaultSections: [],
  },
];

export const SPECIALISED_REPORT_TEMPLATES = [
  {
    id: 'roadaudit',
    label: 'RoadAudit Engineering Inspection Report',
    endpoint: REPORTS_BACKEND_CONTRACTS.roadAuditReport,
    requiredEvidence: 'Completed backend road audit inspection logs and geometry defect inventory.',
    availableInPreview: false,
  },
  {
    id: 'signaudit',
    label: 'SignAudit Signage Gap & Inventory Report',
    endpoint: REPORTS_BACKEND_CONTRACTS.signAuditGapAudit,
    requiredEvidence: 'Field-surveyed regulatory and warning signage inventory (/api/v9/signaudit/inventory).',
    availableInPreview: false,
  },
  {
    id: 'speedguard',
    label: 'SpeedGuard Observed Compliance Report',
    endpoint: 'GET /api/v9/speedguard/analytics/:corridorId',
    requiredEvidence: 'Minimum 3 independent valid volunteer GPS journeys (sufficientCoverage: true).',
    availableInPreview: false,
  },
  {
    id: 'nightsight',
    label: 'NightSight Illumination & Visibility Report',
    endpoint: 'GET /api/v9/nightsight/context',
    requiredEvidence: 'Verified street-lighting survey, retroreflectivity measurements, and solar/weather telemetry.',
    availableInPreview: false,
  },
  {
    id: 'crashes',
    label: 'Authorised Historical Crash Intelligence Report',
    endpoint: REPORTS_BACKEND_CONTRACTS.crashes,
    requiredEvidence: EXACT_EMPTY_MESSAGES.CRASHES_UNAVAILABLE,
    availableInPreview: false,
  },
];

export const REPORT_TEMPLATE_MAP = Object.fromEntries(
  REPORT_TEMPLATES.map((t) => [t.id, t])
);

export const EXPORT_SCOPE_OPTIONS = [
  { id: 'entire_corridor', label: 'Entire corridor' },
  { id: 'priority_review', label: 'Priority review locations' },
  { id: 'verify_first', label: 'Verification-required locations' },
  { id: 'unassessed', label: 'Unassessed / missing evidence' },
  { id: 'selected_segments', label: 'Selected segments only' },
  { id: 'safety_zones', label: 'Safety review zone segments' },
];

export const CSV_COLUMN_DEFINITIONS = [
  { id: 'corridorCode', label: 'Corridor', defaultEnabled: true },
  { id: 'segmentId', label: 'Segment ID', defaultEnabled: true },
  { id: 'segmentNumber', label: 'Segment Number', defaultEnabled: true },
  { id: 'startKm', label: 'Start Chainage (km)', defaultEnabled: true },
  { id: 'endKm', label: 'End Chainage (km)', defaultEnabled: true },
  { id: 'roadContext', label: 'Road Context', defaultEnabled: true },
  { id: 'riskClassification', label: 'Risk Classification', defaultEnabled: true },
  { id: 'operatingSpeedKmh', label: 'Operating Speed (km/h)', defaultEnabled: true },
  { id: 'preliminaryBenchmarkKmh', label: 'Preliminary Benchmark (km/h)', defaultEnabled: true },
  { id: 'recordedPostedLimitKmh', label: 'Verified Posted Limit (km/h)', defaultEnabled: true },
  { id: 'benchmarkDifferentialKmh', label: 'Speed Differential vs Benchmark (km/h)', defaultEnabled: true },
  { id: 'evidenceCompletenessPct', label: 'Evidence Completeness (%)', defaultEnabled: true },
  { id: 'assessmentStatus', label: 'Assessment Status', defaultEnabled: true },
  { id: 'priorityScore', label: 'Screening Risk Score', defaultEnabled: false },
  { id: 'vruRisk', label: 'VRU Risk Score', defaultEnabled: false },
  { id: 'openHighwayRisk', label: 'Open Highway Risk Score', defaultEnabled: false },
  { id: 'uncertaintySpreadKmh', label: 'Uncertainty Spread (± km/h)', defaultEnabled: false },
  { id: 'midLat', label: 'Midpoint Latitude (WGS-84)', defaultEnabled: false },
  { id: 'midLng', label: 'Midpoint Longitude (WGS-84)', defaultEnabled: false },
  { id: 'dataProvenance', label: 'Data Provenance', defaultEnabled: true },
];

// ---------------- FILENAME & INDIAN CURRENCY HELPERS FOR PDF ----------------

export function formatDateStamp(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildExportFilename({ corridorCode, reportType, mode = REPORTS_DATA_MODES.PREVIEW, ext = 'pdf', date = new Date() }) {
  const cleanCode = String(corridorCode || 'Corridor').replace(/[^A-Za-z0-9]/g, '');
  const slug = REPORT_TEMPLATE_MAP[reportType]?.fileSlug || 'CorridorReport';
  const modeTag = mode === REPORTS_DATA_MODES.BACKEND ? 'LIVE' : 'PREVIEW';
  return `SpeedTwin_${cleanCode}_${slug}_${modeTag}_${formatDateStamp(date)}.${ext}`;
}

/**
 * Formats Indian Rupee currency cleanly for built-in PDF Type-1 fonts (Helvetica),
 * preserving exact Indian lakh/crore grouping without glyph corruption.
 */
export function formatINRPdf(amount, unavailableLabel = 'Unavailable') {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return unavailableLabel;
  }
  const formatted = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(
    Math.round(amount)
  );
  return `INR ${formatted}`;
}

export function formatINRCompactPdf(amount, unavailableLabel = 'Unavailable') {
  const compact = formatINRCompact(amount, unavailableLabel);
  if (compact === unavailableLabel) return unavailableLabel;
  return compact.replace(/₹/g, 'INR ');
}

// ---------------- SEGMENT FILTERING & REPORT DATA ASSEMBLY ----------------

export function selectReportSegments(analytics, { riskCategories = [], selectedSegmentIds = [], scope = 'entire_corridor' } = {}) {
  const all = analytics?.segments || [];
  let list = all;

  if (scope === 'priority_review') {
    list = all.filter((s) => s.decision === 'PRIORITY_REVIEW');
  } else if (scope === 'verify_first') {
    list = all.filter((s) => s.decision === 'VERIFY_FIRST' || s.recordedPostedLimitKmh === null);
  } else if (scope === 'unassessed') {
    list = all.filter((s) => s.decision === 'CANNOT_ASSESS' || s.evidenceCompletenessPct < 60);
  } else if (scope === 'safety_zones') {
    list = all.filter((s) => Boolean(s.safetyZoneId));
  } else if (scope === 'selected_segments' && selectedSegmentIds.length > 0) {
    const idSet = new Set(selectedSegmentIds);
    list = all.filter((s) => idSet.has(s.id));
  }

  if (Array.isArray(riskCategories) && riskCategories.length > 0 && riskCategories.length < 4) {
    const catSet = new Set(riskCategories);
    list = list.filter((s) => catSet.has(s.decision));
  }

  if (scope === 'entire_corridor' && Array.isArray(selectedSegmentIds) && selectedSegmentIds.length > 0) {
    const idSet = new Set(selectedSegmentIds);
    list = list.filter((s) => idSet.has(s.id));
  }

  return list;
}

/**
 * Builds the complete, read-only Report Context combining Analytics & Strategy snapshots
 * without mutating either slice.
 */
export function buildReportDataContext({
  corridorId,
  corridorBundle = null,
  reportType = 'detailed',
  riskCategories = ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'],
  selectedSegmentIds = [],
  scope = 'entire_corridor',
  strategyDrafts = [],
  strategyBudgetINR = 2_500_000,
  strategyBackendOptimisation = null,
  strategyResultStale = false,
}) {
  const analytics = buildCorridorAnalytics(corridorId, corridorBundle);
  const includedSegments = selectReportSegments(analytics, {
    riskCategories,
    selectedSegmentIds,
    scope,
  });

  const corridorDrafts = (strategyDrafts || []).filter(
    (d) => d.corridorId === analytics.corridor.id
  );
  const manualBudgetSummary = computeManualDraftBudgetSummary(corridorDrafts, strategyBudgetINR);

  const verificationSegments = includedSegments.filter(
    (s) =>
      s.decision === 'VERIFY_FIRST' ||
      s.decision === 'CANNOT_ASSESS' ||
      s.recordedPostedLimitKmh === null ||
      s.evidenceCompletenessPct < 65
  );

  // Compute exact scoped summary counts & denominators for included segments
  const scopedCounts = {
    PRIORITY_REVIEW: 0,
    VERIFY_FIRST: 0,
    MONITOR: 0,
    CANNOT_ASSESS: 0,
  };
  let evSum = 0;
  let opSum = 0;
  let opN = 0;
  let benchSum = 0;
  let benchN = 0;
  let postedN = 0;
  let exceedanceN = 0;
  let comparableN = 0;

  includedSegments.forEach((s) => {
    if (scopedCounts[s.decision] !== undefined) scopedCounts[s.decision] += 1;
    evSum += s.evidenceCompletenessPct || 0;
    if (typeof s.operatingSpeedKmh === 'number') {
      opSum += s.operatingSpeedKmh;
      opN += 1;
    }
    if (typeof s.preliminaryBenchmarkKmh === 'number') {
      benchSum += s.preliminaryBenchmarkKmh;
      benchN += 1;
    }
    if (typeof s.recordedPostedLimitKmh === 'number') {
      postedN += 1;
    }
    if (typeof s.benchmarkDifferentialKmh === 'number') {
      comparableN += 1;
      if (s.exceedsBenchmark) exceedanceN += 1;
    }
  });

  const scopedSummary = {
    includedCount: includedSegments.length,
    totalCorridorSegments: analytics.segments.length,
    decisionCounts: scopedCounts,
    avgEvidencePct:
      includedSegments.length > 0 ? Math.round(evSum / includedSegments.length) : null,
    avgOperatingSpeedKmh: opN > 0 ? Number((opSum / opN).toFixed(1)) : null,
    operatingSampleCount: opN,
    avgBenchmarkKmh: benchN > 0 ? Number((benchSum / benchN).toFixed(1)) : null,
    benchmarkSampleCount: benchN,
    verifiedPostedCount: postedN,
    missingPostedCount: includedSegments.length - postedN,
    benchmarkExceedanceCount: exceedanceN,
    comparableBenchmarkCount: comparableN,
  };

  const isLive = analytics.isPreviewScreeningData === false;
  return {
    mode: isLive ? REPORTS_DATA_MODES.BACKEND : REPORTS_DATA_MODES.PREVIEW,
    backendConfigured: isBackendConfigured(),
    dataProvenanceLabel: isLive
      ? 'CONNECTED BACKEND — REAL OSM CORRIDOR ASSESSMENT'
      : PRELIMINARY_BANNER_TEXT,
    template: REPORT_TEMPLATE_MAP[reportType] || REPORT_TEMPLATE_MAP.detailed,
    corridor: analytics.corridor,
    analytics,
    includedSegments,
    verificationSegments,
    scopedSummary,
    strategySnapshot: {
      corridorDrafts,
      budgetINR: strategyBudgetINR,
      manualBudgetSummary,
      backendOptimisation:
        strategyBackendOptimisation && !strategyResultStale ? strategyBackendOptimisation : null,
      algorithmId: OPTIMISATION_ALGORITHM_ID,
    },
  };
}

// ---------------- CSV EXPORT ENGINE (SPREADSHEET-SAFE & RFC 4180) ----------------

function escapeCsvCell(rawValue) {
  if (rawValue === null || rawValue === undefined) return '';
  let str = String(rawValue);
  // Neutralize spreadsheet formula injection characters cleanly
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateSegmentsCsv({
  corridor,
  segments,
  columnIds = CSV_COLUMN_DEFINITIONS.filter((c) => c.defaultEnabled).map((c) => c.id),
  mode = REPORTS_DATA_MODES.PREVIEW,
}) {
  const activeCols = CSV_COLUMN_DEFINITIONS.filter((c) => columnIds.includes(c.id));
  const provenance =
    mode === REPORTS_DATA_MODES.BACKEND
      ? 'Connected MERN Backend Assessment'
      : PRELIMINARY_BANNER_TEXT;

  const headerRow = activeCols.map((c) => escapeCsvCell(c.label)).join(',');
  const dataRows = (segments || []).map((seg) => {
    const rowMap = {
      corridorCode: corridor?.code || '',
      segmentId: seg.id,
      segmentNumber: seg.segmentNumber,
      startKm: seg.startKm.toFixed(3),
      endKm: seg.endKm.toFixed(3),
      roadContext: seg.roadContext || '',
      riskClassification: DECISION_META[seg.decision]?.label || seg.decision,
      operatingSpeedKmh: seg.operatingSpeedKmh !== null ? seg.operatingSpeedKmh : '',
      preliminaryBenchmarkKmh:
        seg.preliminaryBenchmarkKmh !== null ? seg.preliminaryBenchmarkKmh : '',
      recordedPostedLimitKmh:
        seg.recordedPostedLimitKmh !== null ? seg.recordedPostedLimitKmh : '',
      benchmarkDifferentialKmh:
        seg.benchmarkDifferentialKmh !== null ? seg.benchmarkDifferentialKmh : '',
      evidenceCompletenessPct:
        seg.evidenceCompletenessPct !== null ? seg.evidenceCompletenessPct : '',
      assessmentStatus: seg.verificationStatus || '',
      priorityScore: seg.priorityScore !== null ? seg.priorityScore : '',
      vruRisk: seg.vruRisk !== null ? seg.vruRisk : '',
      openHighwayRisk: seg.openHighwayRisk !== null ? seg.openHighwayRisk : '',
      uncertaintySpreadKmh:
        seg.uncertaintySpreadKmh !== null ? seg.uncertaintySpreadKmh : '',
      midLat: Array.isArray(seg.gpsMid) ? Number(seg.gpsMid[1]).toFixed(6) : '',
      midLng: Array.isArray(seg.gpsMid) ? Number(seg.gpsMid[0]).toFixed(6) : '',
      dataProvenance: provenance,
    };
    return activeCols.map((c) => escapeCsvCell(rowMap[c.id])).join(',');
  });

  // UTF-8 BOM ensures Excel handles UTF-8 punctuation cleanly
  return `\uFEFF${[headerRow, ...dataRows].join('\r\n')}\r\n`;
}

// ---------------- GEOJSON EXPORT ENGINE (RFC 7946 COMPLIANT) ----------------

export function generateCorridorGeoJson({
  corridor,
  segments,
  mode = REPORTS_DATA_MODES.PREVIEW,
}) {
  const provenance =
    mode === REPORTS_DATA_MODES.BACKEND
      ? 'Connected MERN Backend Assessment'
      : PRELIMINARY_BANNER_TEXT;

  const features = (segments || []).map((seg) => ({
    type: 'Feature',
    id: seg.id,
    properties: {
      corridorId: corridor?.id || seg.corridorId,
      corridorCode: corridor?.code || '',
      corridorName: corridor?.name || '',
      district: corridor?.district || '',
      segmentId: seg.id,
      segmentNumber: seg.segmentNumber,
      startKm: seg.startKm,
      endKm: seg.endKm,
      lengthKm: seg.lengthKm,
      roadContext: seg.roadContext,
      decision: seg.decision,
      riskClassification: DECISION_META[seg.decision]?.label || seg.decision,
      operatingSpeedKmh: seg.operatingSpeedKmh,
      preliminaryBenchmarkKmh: seg.preliminaryBenchmarkKmh,
      recordedPostedLimitKmh: seg.recordedPostedLimitKmh,
      benchmarkDifferentialKmh: seg.benchmarkDifferentialKmh,
      evidenceCompletenessPct: seg.evidenceCompletenessPct,
      priorityScore: seg.priorityScore,
      vruRisk: seg.vruRisk,
      openHighwayRisk: seg.openHighwayRisk,
      uncertaintySpreadKmh: seg.uncertaintySpreadKmh,
      verificationStatus: seg.verificationStatus,
      safetyZoneId: seg.safetyZoneId || null,
      safetyZoneName: seg.safetyZoneName || null,
      dataProvenance: provenance,
      geometrySource: 'OpenStreetMap highway centerline (WGS-84 lon/lat)',
    },
    geometry: {
      type: 'LineString',
      // Exact existing OSM [longitude, latitude] coordinates — never fabricated
      coordinates: (seg.coordinates || []).map((pt) => [Number(pt[0]), Number(pt[1])]),
    },
  }));

  return {
    type: 'FeatureCollection',
    name: `SpeedTwin_${corridor?.code || 'Corridor'}`,
    metadata: {
      generatedAt: new Date().toISOString(),
      corridorCode: corridor?.code || '',
      corridorName: corridor?.name || '',
      district: corridor?.district || '',
      featureCount: features.length,
      crs: 'EPSG:4326 (WGS-84 longitude, latitude)',
      dataProvenance: provenance,
      disclaimer:
        'Preliminary preview screening records pending field verification and engineering review.',
    },
    features,
  };
}

// ---------------- BROWSER DOWNLOAD HELPER ----------------

export function triggerBlobDownload(blob, filename) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}

// ---------------- LOCAL REPORT HISTORY (LIGHTWEIGHT METADATA ONLY) ----------------

const LOCAL_HISTORY_KEY = 'speedtwin_report_history_v1';

export function loadLocalReportHistory() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 30) : [];
  } catch {
    return [];
  }
}

export function saveLocalReportHistory(entries) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify((entries || []).slice(0, 30)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

// ---------------- BACKEND SERVER-GENERATED EXPORTS (OPT-IN ONLY) ----------------

const EXPECTED_CONTENT_TYPES = {
  pdf: 'application/pdf',
  csv: 'text/csv',
  geojson: 'application/geo+json',
};

function parseContentDispositionFilename(headerValue) {
  if (!headerValue) return null;
  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const basicMatch = headerValue.match(/filename="?([^";]+)"?/i);
  return basicMatch?.[1]?.trim() || null;
}

export const backendReportsClient = {
  /**
   * Downloads a standard server-generated corridor export (PDF / CSV / GeoJSON).
   * Strictly validates MongoDB ObjectId, HTTP status, and Content-Type.
   * NEVER silently substitutes a local preview export if the backend fails.
   */
  downloadStandardCorridorExport: async ({ corridorObjectId, format = 'pdf', fallbackFilename }) => {
    const baseUrl = getConfiguredBackendBaseUrl();
    if (!baseUrl) {
      return {
        ok: false,
        error:
          'External SpeedTwin MERN backend is not configured. Use Local Preview Export or configure VITE_SPEEDTWIN_API_BASE_URL.',
      };
    }
    if (!isValidMongoObjectId(corridorObjectId)) {
      return {
        ok: false,
        error: `Invalid MongoDB corridor ObjectId "${corridorObjectId}". Highway codes cannot be used on backend export routes.`,
      };
    }
    const safeFmt = ['pdf', 'csv', 'geojson'].includes(format) ? format : 'pdf';
    try {
      const token = getAuthToken();
      const res = await fetch(
        `${baseUrl}/api/corridors/${encodeURIComponent(corridorObjectId)}/export/${safeFmt}`,
        {
          headers: {
            Accept: EXPECTED_CONTENT_TYPES[safeFmt],
            'x-speedtwin-session': getAnonymousSessionId(),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );
      if (!res.ok) {
        return {
          ok: false,
          error: `Backend export failed with HTTP ${res.status}. No preview fallback was substituted.`,
        };
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const expected = EXPECTED_CONTENT_TYPES[safeFmt];
      if (
        !contentType.includes(expected) &&
        !(safeFmt === 'geojson' && contentType.includes('application/json'))
      ) {
        return {
          ok: false,
          error: `Unexpected Content-Type "${contentType}" (expected ${expected}). Export aborted.`,
        };
      }
      const blob = await res.blob();
      const filename =
        parseContentDispositionFilename(res.headers.get('content-disposition')) ||
        fallbackFilename ||
        `SpeedTwin_ServerExport.${safeFmt}`;
      triggerBlobDownload(blob, filename);
      return { ok: true, filename, error: null };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Network error while downloading server-generated report.',
      };
    }
  },
};

export { formatINR, formatINRCompact, INTERVENTION_CATEGORY_MAP };
