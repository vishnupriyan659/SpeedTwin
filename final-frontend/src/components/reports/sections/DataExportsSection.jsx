import React, { useMemo, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Server,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ArrowRight,
} from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  EXPORT_SCOPE_OPTIONS,
  CSV_COLUMN_DEFINITIONS,
  REPORT_TEMPLATES,
  buildReportDataContext,
  buildExportFilename,
  generateSegmentsCsv,
  generateCorridorGeoJson,
  triggerBlobDownload,
  backendReportsClient,
} from '../../../adapters/reportsAdapter.js';
import { generateReportPdf } from '../../../adapters/reportPdfGenerator.js';
import { speedtwinApi } from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { MOTION_TRANSITION } from '../../../motion/motionTokens.js';
import { FileFormatIllustration, DownloadTrayGlyph } from '../ReportsIllustrations.jsx';
import AppModuleFooter from '../../AppModuleFooter.jsx';

const FORMAT_CARDS = [
  {
    id: 'pdf',
    title: 'Engineering PDF',
    subtitle: 'Selectable-text multipage A4 dossier with vector maps, charts, and disclosures.',
    spec: 'A4 Vector PDF',
  },
  {
    id: 'csv',
    title: 'Spreadsheet CSV',
    subtitle: 'RFC 4180 UTF-8 table with formula-injection protection and explicit blank cells.',
    spec: 'RFC 4180 CSV',
  },
  {
    id: 'geojson',
    title: 'Geographic GeoJSON',
    subtitle: 'QGIS & ArcGIS ready WGS-84 LineString geometry with corridor screening attributes.',
    spec: 'RFC 7946 WGS-84',
  },
];

const CSV_COLUMN_GROUPS = [
  {
    title: 'Segment Identity',
    ids: ['corridorCode', 'segmentId', 'segmentNumber'],
  },
  {
    title: 'Location & Chainage',
    ids: ['startKm', 'endKm', 'roadContext'],
  },
  {
    title: 'Speed Measurements',
    ids: [
      'operatingSpeedKmh',
      'preliminaryBenchmarkKmh',
      'recordedPostedLimitKmh',
      'benchmarkDifferentialKmh',
    ],
  },
  {
    title: 'Risk Classification',
    ids: ['riskClassification', 'priorityScore', 'vruRisk', 'openHighwayRisk'],
  },
  {
    title: 'Evidence & Confidence',
    ids: ['evidenceCompletenessPct', 'assessmentStatus', 'uncertaintySpreadKmh', 'dataProvenance'],
  },
  {
    title: 'Geographic Information',
    ids: ['midLat', 'midLng'],
  },
];

const CSV_COL_MAP = Object.fromEntries(CSV_COLUMN_DEFINITIONS.map((c) => [c.id, c]));

function formatPreviewCell(colId, seg, corridor, provenanceLabel) {
  switch (colId) {
    case 'corridorCode':
      return corridor?.code || '—';
    case 'segmentId':
      return seg.id;
    case 'segmentNumber':
      return `#${seg.segmentNumber}`;
    case 'startKm':
      return seg.startKm.toFixed(2);
    case 'endKm':
      return seg.endKm.toFixed(2);
    case 'roadContext':
      return seg.roadContext || '—';
    case 'riskClassification':
      return DECISION_META[seg.decision]?.label || seg.decision;
    case 'operatingSpeedKmh':
      return seg.operatingSpeedKmh !== null ? `${seg.operatingSpeedKmh} km/h` : '—';
    case 'preliminaryBenchmarkKmh':
      return seg.preliminaryBenchmarkKmh !== null ? `${seg.preliminaryBenchmarkKmh} km/h` : '—';
    case 'recordedPostedLimitKmh':
      return seg.recordedPostedLimitKmh !== null ? `${seg.recordedPostedLimitKmh} km/h` : 'Unverified';
    case 'benchmarkDifferentialKmh':
      return seg.benchmarkDifferentialKmh !== null
        ? `${seg.benchmarkDifferentialKmh > 0 ? '+' : ''}${seg.benchmarkDifferentialKmh} km/h`
        : '—';
    case 'evidenceCompletenessPct':
      return `${seg.evidenceCompletenessPct}%`;
    case 'assessmentStatus':
      return seg.verificationStatus || 'Preliminary';
    case 'priorityScore':
      return seg.priorityScore !== null ? String(seg.priorityScore) : '—';
    case 'vruRisk':
      return seg.vruRisk !== null ? String(seg.vruRisk) : '—';
    case 'openHighwayRisk':
      return seg.openHighwayRisk !== null ? String(seg.openHighwayRisk) : '—';
    case 'uncertaintySpreadKmh':
      return seg.uncertaintySpreadKmh !== null ? `±${seg.uncertaintySpreadKmh}` : '—';
    case 'midLat':
      return Array.isArray(seg.gpsMid) ? Number(seg.gpsMid[1]).toFixed(5) : '—';
    case 'midLng':
      return Array.isArray(seg.gpsMid) ? Number(seg.gpsMid[0]).toFixed(5) : '—';
    case 'dataProvenance':
      return provenanceLabel;
    default:
      return '—';
  }
}

export default function DataExportsSection({ reportContext }) {
  const reducedMotion = useReducedMotionPref();
  const reports = useAppStore((s) => s.reports);
  const strategy = useAppStore((s) => s.strategy);
  const corridorBundle = useAppStore((s) => s.mapBundle);
  const updateReportConfig = useAppStore((s) => s.updateReportConfig);
  const setReportType = useAppStore((s) => s.setReportType);
  const toggleReportCsvColumn = useAppStore((s) => s.toggleReportCsvColumn);
  const addReportHistoryEntry = useAppStore((s) => s.addReportHistoryEntry);
  const setReportsTab = useAppStore((s) => s.setReportsTab);

  const [selectedFormat, setSelectedFormat] = useState('csv'); // 'pdf' | 'csv' | 'geojson'
  const [downloadNotice, setDownloadNotice] = useState(null);
  const [serverError, setServerError] = useState('');
  const [busyFormat, setBusyFormat] = useState(null);

  const scopedContext = useMemo(
    () =>
      buildReportDataContext({
        corridorId: reportContext.corridor.id,
        corridorBundle,
        reportType: reports.reportType === 'specialised' ? 'detailed' : reports.reportType,
        riskCategories: ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'],
        selectedSegmentIds: reports.selectedSegmentIds,
        scope: reports.exportScope || 'entire_corridor',
        strategyDrafts: strategy.draftInterventions,
        strategyBudgetINR: strategy.budget.budgetINR,
        strategyBackendOptimisation: strategy.budget.backendOptimisation,
        strategyResultStale: strategy.budget.resultStale,
      }),
    [
      reportContext.corridor.id,
      corridorBundle,
      reports.reportType,
      reports.selectedSegmentIds,
      reports.exportScope,
      strategy,
    ]
  );

  const { corridor, includedSegments, scopedSummary } = scopedContext;

  const activeCsvColumns = useMemo(
    () => CSV_COLUMN_DEFINITIONS.filter((c) => reports.csvColumns.includes(c.id)),
    [reports.csvColumns]
  );

  const previewColumns = useMemo(() => {
    if (selectedFormat === 'csv' && activeCsvColumns.length > 0) {
      return activeCsvColumns;
    }
    return [
      CSV_COL_MAP.segmentNumber,
      CSV_COL_MAP.startKm,
      CSV_COL_MAP.endKm,
      CSV_COL_MAP.roadContext,
      CSV_COL_MAP.operatingSpeedKmh,
      CSV_COL_MAP.preliminaryBenchmarkKmh,
      CSV_COL_MAP.recordedPostedLimitKmh,
      CSV_COL_MAP.evidenceCompletenessPct,
      CSV_COL_MAP.riskClassification,
    ].filter(Boolean);
  }, [selectedFormat, activeCsvColumns]);

  const logHistory = useCallback(
    (format, filename) => {
      addReportHistoryEntry({
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: `${corridor.code} Data Export (${
          EXPORT_SCOPE_OPTIONS.find((o) => o.id === reports.exportScope)?.label || 'Corridor'
        })`,
        corridorId: corridor.id,
        corridorCode: corridor.code,
        corridorName: corridor.name,
        reportType: scopedContext.template.id,
        reportTypeLabel: `Data Export · ${format}`,
        format,
        filename,
        mode: scopedContext.mode,
        recordCount: includedSegments.length,
        generatedAt: new Date().toISOString(),
        configSnapshot: {
          organisation: reports.organisation,
          sections: reports.sections.map((s) => ({ ...s })),
          includeCharts: reports.includeCharts,
          includeGeoIllustrations: reports.includeGeoIllustrations,
          includeSegmentTables: reports.includeSegmentTables,
          riskCategories: [...reports.riskCategories],
          selectedSegmentIds: [...reports.selectedSegmentIds],
        },
      });
    },
    [addReportHistoryEntry, corridor, includedSegments.length, reports, scopedContext]
  );

  const handleExportPdf = useCallback(async () => {
    if (includedSegments.length === 0) return;
    setBusyFormat('pdf');
    try {
      await new Promise((r) => setTimeout(r, 20));
      const { blob, filename, pageCount } = generateReportPdf({
        reportContext: scopedContext,
        config: reports,
      });
      if (blob) triggerBlobDownload(blob, filename);
      logHistory('PDF', filename);
      setDownloadNotice(
        `Exported ${filename} (${pageCount} pages, ${includedSegments.length} segments).`
      );
    } finally {
      setBusyFormat(null);
    }
  }, [includedSegments.length, scopedContext, reports, logHistory]);

  const handleExportCsv = useCallback(() => {
    if (includedSegments.length === 0 || activeCsvColumns.length === 0) return;
    const csv = generateSegmentsCsv({
      corridor,
      segments: includedSegments,
      columnIds: reports.csvColumns,
      mode: scopedContext.mode,
    });
    const filename = buildExportFilename({
      corridorCode: corridor.code,
      reportType: scopedContext.template.id,
      mode: scopedContext.mode,
      ext: 'csv',
    });
    triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
    logHistory('CSV', filename);
    setDownloadNotice(
      `Exported ${filename} (${includedSegments.length} rows · ${activeCsvColumns.length} columns).`
    );
  }, [corridor, includedSegments, activeCsvColumns.length, reports.csvColumns, scopedContext, logHistory]);

  const handleExportGeoJson = useCallback(() => {
    if (includedSegments.length === 0) return;
    const fc = generateCorridorGeoJson({
      corridor,
      segments: includedSegments,
      mode: scopedContext.mode,
    });
    const filename = buildExportFilename({
      corridorCode: corridor.code,
      reportType: scopedContext.template.id,
      mode: scopedContext.mode,
      ext: 'geojson',
    });
    triggerBlobDownload(
      new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json;charset=utf-8' }),
      filename
    );
    logHistory('GeoJSON', filename);
    setDownloadNotice(`Exported ${filename} (${fc.features.length} RFC 7946 LineString features).`);
  }, [corridor, includedSegments, scopedContext, logHistory]);

  const handlePrimaryDownload = () => {
    if (selectedFormat === 'pdf') return handleExportPdf();
    if (selectedFormat === 'csv') return handleExportCsv();
    return handleExportGeoJson();
  };

  const handleServerExport = useCallback(
    async (fmt) => {
      setServerError('');
      const res = await backendReportsClient.downloadStandardCorridorExport({
        corridorObjectId: corridor.id,
        format: fmt,
      });
      if (!res.ok) {
        setServerError(res.error);
      } else {
        setDownloadNotice(`Downloaded archived server ${fmt.toUpperCase()} (${res.filename}).`);
      }
    },
    [corridor.id]
  );

  const previewFilename = buildExportFilename({
    corridorCode: corridor.code,
    reportType: scopedContext.template.id,
    mode: scopedContext.mode,
    ext: selectedFormat,
  });

  const primaryDisabled =
    includedSegments.length === 0 ||
    busyFormat === 'pdf' ||
    (selectedFormat === 'csv' && activeCsvColumns.length === 0);

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1160px] space-y-6">
        {/* Clean Editorial Header + Single Scope Control */}
        <div className="flex flex-col gap-4 border-b border-[#E3A7AF]/65 pb-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-serif text-[26px] font-semibold tracking-tight text-[#452637]">
              Structured Data Exports — {corridor.code}
            </h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#6E4458]">
              Prepare spreadsheet-safe CSV tables, RFC 7946 WGS-84 GIS layers, or selectable-text
              A4 PDF dossiers directly from authentic highway geometry and active screening records.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6E4458] tabular-nums">
              <span>
                <strong className="font-mono text-[#452637]">{scopedSummary.includedCount}</strong> of{' '}
                {scopedSummary.totalCorridorSegments} segments in scope
              </span>
              <span className="text-[#D4A373]">·</span>
              <span>
                <strong className="font-mono text-[#452637]">
                  {scopedSummary.decisionCounts.PRIORITY_REVIEW}
                </strong>{' '}
                priority review
              </span>
              <span className="text-[#D4A373]">·</span>
              <span>
                <strong className="font-mono text-[#9A5209]">
                  {scopedSummary.missingPostedCount}
                </strong>{' '}
                unverified posted limits (preserved blank / null)
              </span>
              <span className="text-[#D4A373]">·</span>
              <span>
                Mean evidence{' '}
                <strong className="font-mono text-[#452637]">
                  {scopedSummary.avgEvidencePct ?? '—'}%
                </strong>
              </span>
            </div>
          </div>

          <div className="w-full md:w-64 shrink-0">
            <label
              htmlFor="export-scope-select"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#6E4458] mb-1.5"
            >
              Export Record Scope
            </label>
            <div className="relative">
              <select
                id="export-scope-select"
                value={reports.exportScope}
                onChange={(e) => updateReportConfig({ exportScope: e.target.value })}
                className="w-full appearance-none rounded-xl border border-[#E3A7AF]/80 bg-[#FFFEFD] py-2 pl-3 pr-8 text-[12.5px] font-semibold text-[#452637] focus:border-[#B83F59] focus:outline-none cursor-pointer"
              >
                {EXPORT_SCOPE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E4458]" />
            </div>
          </div>
        </div>

        {/* Download Acknowledgement Toast */}
        <AnimatePresence>
          {downloadNotice && (
            <motion.div
              key={downloadNotice}
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.popover}
              className="flex items-center gap-2.5 rounded-2xl border border-[#D4A373]/60 bg-[#FFF9EC] px-4 py-3 text-[12.5px] font-medium text-[#452637]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0D9488]" />
              <span>{downloadNotice}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Step 1: Three Handcrafted Miniature File Format Selectors */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {FORMAT_CARDS.map((card) => {
            const selected = selectedFormat === card.id;
            return (
              <button
                key={card.id}
                type="button"
                data-export-format={card.id}
                data-sparkle-variant="subtle"
                onClick={() => setSelectedFormat(card.id)}
                className={`group flex items-center gap-4 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                  selected
                    ? 'st-reports-file-selected border-[#B83F59]/70 bg-[#FFFEFD] shadow-[0_12px_28px_rgba(184,63,89,0.11)]'
                    : 'border-[#E3A7AF]/65 bg-[#FFFBF9] hover:border-[#B83F59]/45 hover:bg-[#FFFEFD]'
                }`}
              >
                <FileFormatIllustration format={card.id} selected={selected} />
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#B83F59]">
                    {card.spec}
                  </div>
                  <h2 className="mt-0.5 font-serif text-[16.5px] font-semibold text-[#452637]">
                    {card.title}
                  </h2>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#6E4458]">
                    {card.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Step 2: Contextual Format Configuration Panel + Single Primary Download CTA */}
        <section className="rounded-2xl border border-[#E3A7AF]/75 bg-[#FFFEFD] p-5 shadow-[0_10px_28px_rgba(69,38,55,0.06)] space-y-5">
          <div className="flex flex-col gap-3 border-b border-[#E3A7AF]/45 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-serif text-[17px] font-semibold text-[#452637]">
                {selectedFormat === 'pdf'
                  ? 'Engineering PDF Preparation'
                  : selectedFormat === 'csv'
                    ? `Spreadsheet CSV Columns (${activeCsvColumns.length} selected)`
                    : 'Geographic GeoJSON Specification'}
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-[#7A5365] break-all">
                Output file: {previewFilename}
              </p>
            </div>

            <button
              type="button"
              data-export-primary-cta="true"
              data-sparkle-variant="reports"
              disabled={primaryDisabled}
              onClick={handlePrimaryDownload}
              className="group inline-flex items-center justify-center gap-2 rounded-xl bg-[#B83F59] px-5 py-2.5 text-[13px] font-bold text-[#FFFDF9] shadow-[0_8px_20px_rgba(184,63,89,0.22)] transition-all hover:bg-[#9E324A] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <DownloadTrayGlyph className="h-4 w-4" />
              <span>
                {busyFormat === 'pdf'
                  ? 'Generating PDF…'
                  : selectedFormat === 'pdf'
                    ? `Download PDF (${includedSegments.length} segments)`
                    : selectedFormat === 'csv'
                      ? `Download CSV (${includedSegments.length} rows)`
                      : `Download GeoJSON (${includedSegments.length} features)`}
              </span>
            </button>
          </div>

          {/* PDF-Specific Controls */}
          {selectedFormat === 'pdf' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <label
                  htmlFor="export-pdf-template"
                  className="block text-[11.5px] font-semibold text-[#6E4458] mb-1.5"
                >
                  Dossier Template
                </label>
                <select
                  id="export-pdf-template"
                  value={reports.reportType === 'specialised' ? 'detailed' : reports.reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full rounded-xl border border-[#E3A7AF]/80 bg-[#FFF9F7] px-3 py-2.5 text-[13px] font-semibold text-[#452637] focus:border-[#B83F59] focus:outline-none"
                >
                  {REPORT_TEMPLATES.filter((t) => t.availableInPreview).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-[12px] leading-relaxed text-[#6E4458]">
                  Uses your active Report Studio section order and document metadata. Every preview
                  PDF includes selectable text, repeated table headers, and preliminary screening
                  disclosures.
                </p>
              </div>
              <div className="space-y-2">
                <div className="text-[11.5px] font-semibold text-[#6E4458]">
                  Included Visuals &amp; Tables
                </div>
                {[
                  { key: 'includeGeoIllustrations', label: 'Vector OpenStreetMap corridor alignment' },
                  { key: 'includeCharts', label: 'Speed profile & risk classification charts' },
                  { key: 'includeSegmentTables', label: 'Complete segment assessment inventory' },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E3A7AF]/50 bg-[#FFFBF9] px-3.5 py-2.5 text-[12.5px] text-[#452637] cursor-pointer"
                  >
                    <span>{opt.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(reports[opt.key])}
                      onChange={(e) => updateReportConfig({ [opt.key]: e.target.checked })}
                      className="h-4 w-4 rounded accent-[#B83F59] cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* CSV-Specific Controls: Spacious Grouped Checkboxes Across 6 Clear Categories */}
          {selectedFormat === 'csv' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12.5px] text-[#6E4458]">
                  Select the fields to include in your CSV export. The record preview table below updates immediately.
                </p>
                <div className="flex items-center gap-3 text-[12px] font-semibold">
                  <button
                    type="button"
                    onClick={() =>
                      updateReportConfig({
                        csvColumns: CSV_COLUMN_DEFINITIONS.map((c) => c.id),
                      })
                    }
                    className="text-[#B83F59] hover:underline cursor-pointer"
                  >
                    Select all ({CSV_COLUMN_DEFINITIONS.length})
                  </button>
                  <span className="text-[#E3A7AF]">·</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateReportConfig({
                        csvColumns: CSV_COLUMN_DEFINITIONS.filter((c) => c.defaultEnabled).map(
                          (c) => c.id
                        ),
                      })
                    }
                    className="text-[#6E4458] hover:text-[#452637] cursor-pointer"
                  >
                    Reset defaults
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {CSV_COLUMN_GROUPS.map((group) => (
                  <div
                    key={group.title}
                    className="rounded-xl border border-[#E3A7AF]/55 bg-[#FFFBF9] p-3.5 space-y-2"
                  >
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#B83F59]">
                      {group.title}
                    </h3>
                    <div className="space-y-1.5">
                      {group.ids.map((id) => {
                        const col = CSV_COL_MAP[id];
                        if (!col) return null;
                        const checked = reports.csvColumns.includes(col.id);
                        return (
                          <label
                            key={col.id}
                            className="flex items-center gap-2.5 text-[12.5px] text-[#452637] cursor-pointer select-none"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleReportCsvColumn(col.id)}
                              className="h-4 w-4 rounded accent-[#B83F59] cursor-pointer shrink-0"
                            />
                            <span className={checked ? 'font-medium text-[#452637]' : 'text-[#7A5365]'}>
                              {col.label}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* GeoJSON-Specific Controls */}
          {selectedFormat === 'geojson' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-[#E3A7AF]/55 bg-[#FFFBF9] p-4 space-y-1">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#7A5365]">
                  Coordinate Reference
                </div>
                <div className="font-mono text-[13.5px] font-bold text-[#452637]">
                  EPSG:4326 (WGS-84)
                </div>
                <p className="text-[11.5px] text-[#6E4458]">
                  Standard [longitude, latitude] LineString vertex order derived from OpenStreetMap.
                </p>
              </div>
              <div className="rounded-xl border border-[#E3A7AF]/55 bg-[#FFFBF9] p-4 space-y-1">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#7A5365]">
                  Included Features
                </div>
                <div className="font-mono text-[13.5px] font-bold text-[#0D9488] tabular-nums">
                  {includedSegments.length} LineString segments
                </div>
                <p className="text-[11.5px] text-[#6E4458]">
                  Directly importable into QGIS, ArcGIS Pro, Mapbox, or Python GeoPandas.
                </p>
              </div>
              <div className="rounded-xl border border-[#E3A7AF]/55 bg-[#FFFBF9] p-4 space-y-1">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#7A5365]">
                  Attribute Integrity
                </div>
                <div className="text-[13.5px] font-bold text-[#452637]">Explicit Null Values</div>
                <p className="text-[11.5px] text-[#6E4458]">
                  Unverified posted limits and missing metrics remain explicit JSON nulls with full provenance metadata.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Step 3: Interactive Record Preview Table (Sticky Header + Horizontal Scroll) */}
        <section className="overflow-hidden rounded-2xl border border-[#E3A7AF]/75 bg-[#FFFEFD] shadow-[0_8px_24px_rgba(69,38,55,0.05)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3A7AF]/55 px-5 py-3.5">
            <div>
              <h2 className="font-serif text-[15.5px] font-semibold text-[#452637]">
                Record Preview ({Math.min(12, includedSegments.length)} of {includedSegments.length} rows)
              </h2>
              <p className="text-[11.5px] text-[#6E4458]">
                {selectedFormat === 'csv'
                  ? `Showing your ${previewColumns.length} selected CSV columns in export order.`
                  : 'Showing core corridor segment attributes included in this export.'}
              </p>
            </div>
            <span className="text-[11px] font-medium text-[#7A5365]">
              Unverified posted limits remain blank in CSV &amp; null in GeoJSON
            </span>
          </div>

          <div className="max-h-[380px] overflow-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-[12px]">
              <thead className="sticky top-0 z-10 bg-[#FFF5F2]">
                <tr className="border-b border-[#E3A7AF]/70 text-[10.5px] font-bold uppercase tracking-wider text-[#6E4458]">
                  {previewColumns.map((col) => (
                    <th key={col.id} className="whitespace-nowrap px-4 py-2.5">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE3E6]">
                {includedSegments.slice(0, 12).map((seg) => (
                  <tr key={seg.id} className="hover:bg-[#FFF9F7]">
                    {previewColumns.map((col) => {
                      const val = formatPreviewCell(
                        col.id,
                        seg,
                        corridor,
                        scopedContext.dataProvenanceLabel
                      );
                      const isUnverified = col.id === 'recordedPostedLimitKmh' && val === 'Unverified';
                      return (
                        <td
                          key={col.id}
                          className={`whitespace-nowrap px-4 py-2.5 tabular-nums ${
                            col.id === 'segmentNumber'
                              ? 'font-mono font-bold text-[#B83F59]'
                              : isUnverified
                                ? 'font-medium text-[#9A5209]'
                                : 'text-[#452637]'
                          }`}
                        >
                          {col.id === 'riskClassification' ? (
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{
                                  backgroundColor: DECISION_META[seg.decision]?.color || '#64748B',
                                }}
                              />
                              {val}
                            </span>
                          ) : (
                            val
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {includedSegments.length === 0 && (
                  <tr>
                    <td
                      colSpan={Math.max(1, previewColumns.length)}
                      className="px-4 py-10 text-center text-[#6E4458]"
                    >
                      No segments match the selected export scope. Choose a broader scope above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Quiet Separated Footer Controls: Backend Archive + Link to Validation CSV Templates */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
          <section className="rounded-2xl border border-[#E3A7AF]/65 bg-[#FFFBF9] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-[#6E4458]" />
                <h3 className="text-[13px] font-bold text-[#452637]">
                  Organisation Server Archive Export
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-[#9A5209]">
                {scopedContext.backendConfigured ? 'Connected' : 'Service currently unavailable'}
              </span>
            </div>
            <p className="text-[12px] leading-relaxed text-[#6E4458]">
              Archived server-side exports require a live authority corridor record and never
              silently substitute preliminary demonstration files.
            </p>
            <div className="flex flex-wrap gap-2 pt-0.5">
              {['pdf', 'csv', 'geojson'].map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleServerExport(fmt)}
                  className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFFEFD] px-3 py-1.5 text-[11.5px] font-semibold text-[#452637] hover:border-[#B83F59]/55 cursor-pointer"
                >
                  Request Archive {fmt.toUpperCase()}
                </button>
              ))}
              {scopedContext.backendConfigured && (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      setServerError('');
                      const res = await speedtwinApi.v11Phase2.inspectionPlanner(corridor.id, 'csv');
                      if (!res.ok) {
                        setServerError(res.error || 'Failed to download Field Inspection Itinerary CSV.');
                        return;
                      }
                      const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data, null, 2);
                      triggerBlobDownload(
                        new Blob([text], { type: 'text/csv;charset=utf-8' }),
                        `${corridor.code}_v11_field_inspection_itinerary.csv`
                      );
                      setDownloadNotice(`Downloaded V11 Field Inspection Itinerary CSV for ${corridor.code}.`);
                    }}
                    className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFF7F4] px-3 py-1.5 text-[11.5px] font-semibold text-[#B83F59] hover:border-[#B83F59] cursor-pointer"
                  >
                    Inspection Plan CSV
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setServerError('');
                      const res = await speedtwinApi.v11Validation.exportReport('json');
                      if (!res.ok) {
                        setServerError(res.error || 'Failed to export V11 Scientific Validation JSON.');
                        return;
                      }
                      triggerBlobDownload(
                        new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' }),
                        `speedtwin_v11_validation_export.json`
                      );
                      setDownloadNotice('Downloaded V11 Scientific Validation JSON report.');
                    }}
                    className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFF7F4] px-3 py-1.5 text-[11.5px] font-semibold text-[#B83F59] hover:border-[#B83F59] cursor-pointer"
                  >
                    V11 Validation JSON
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setServerError('');
                      const res = await speedtwinApi.digitalTwinPhase6.exportReport('json');
                      if (!res.ok) {
                        setServerError(res.error || 'Failed to export Phase 6 Digital Twin report.');
                        return;
                      }
                      triggerBlobDownload(
                        new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' }),
                        `speedtwin_v11_phase6_digital_twin.json`
                      );
                      setDownloadNotice('Downloaded Phase 6 Digital Twin scientific report (JSON).');
                    }}
                    className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFF7F4] px-3 py-1.5 text-[11.5px] font-semibold text-[#B83F59] hover:border-[#B83F59] cursor-pointer"
                  >
                    Digital Twin JSON
                  </button>
                </>
              )}
            </div>
            {serverError && (
              <div className="flex items-start gap-2 rounded-xl border border-[#D4A373]/60 bg-[#FFF9EC] px-3 py-2 text-[11.5px] text-[#9A5209]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{serverError}</span>
              </div>
            )}
          </section>

          <section className="flex flex-col justify-between rounded-2xl border border-[#E3A7AF]/65 bg-[#FFFBF9] p-4 space-y-3">
            <div>
              <h3 className="text-[13px] font-bold text-[#452637]">
                Field-Validation CSV Templates
              </h3>
              <p className="mt-1 text-[12px] leading-relaxed text-[#6E4458]">
                Need blank ingestion sheets for radar spot speeds, calibrated GPS drives, sign
                audits, or night lighting surveys?
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReportsTab('validation')}
              className="inline-flex w-fit items-center gap-1.5 text-[12.5px] font-bold text-[#B83F59] hover:underline cursor-pointer"
            >
              <span>Open 7 Scientific Validation Templates</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>
        </div>

        <AppModuleFooter moduleContext="Reports · Structured Corridor Exports" />
      </div>
    </div>
  );
}
