import React, { useMemo, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FileDown,
  FileSpreadsheet,
  MapPin,
  Server,
  CheckCircle2,
  AlertTriangle,
  Database,
  Layers,
} from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  EXPORT_SCOPE_OPTIONS,
  CSV_COLUMN_DEFINITIONS,
  buildReportDataContext,
  buildExportFilename,
  generateSegmentsCsv,
  generateCorridorGeoJson,
  triggerBlobDownload,
  backendReportsClient,
} from '../../../adapters/reportsAdapter.js';
import { generateReportPdf } from '../../../adapters/reportPdfGenerator.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { AnimatedNumber, useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { MOTION_EASE, MOTION_TRANSITION } from '../../../motion/motionTokens.js';
import AppModuleFooter from '../../AppModuleFooter.jsx';

export default function DataExportsSection({ reportContext }) {
  const reducedMotion = useReducedMotionPref();
  const reports = useAppStore((s) => s.reports);
  const strategy = useAppStore((s) => s.strategy);
  const corridorBundle = useAppStore((s) => s.mapBundle);
  const updateReportConfig = useAppStore((s) => s.updateReportConfig);
  const toggleReportCsvColumn = useAppStore((s) => s.toggleReportCsvColumn);
  const addReportHistoryEntry = useAppStore((s) => s.addReportHistoryEntry);
  const setReportsTab = useAppStore((s) => s.setReportsTab);

  const [downloadNotice, setDownloadNotice] = useState(null);
  const [serverError, setServerError] = useState('');
  const [busyFormat, setBusyFormat] = useState(null);

  // Scoped export dataset respecting user's Data Exports scope choice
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
    [reportContext.corridor.id, corridorBundle, reports.reportType, reports.selectedSegmentIds, reports.exportScope, strategy]
  );

  const { corridor, includedSegments, scopedSummary } = scopedContext;

  const logHistory = useCallback(
    (format, filename) => {
      addReportHistoryEntry({
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: `${corridor.code} Data Export (${EXPORT_SCOPE_OPTIONS.find((o) => o.id === reports.exportScope)?.label || 'Corridor'})`,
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
      setDownloadNotice(`Exported ${filename} (${pageCount} pages, ${includedSegments.length} segments).`);
    } finally {
      setBusyFormat(null);
    }
  }, [includedSegments.length, scopedContext, reports, logHistory]);

  const handleExportCsv = useCallback(() => {
    if (includedSegments.length === 0) return;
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
      `Exported ${filename} (${includedSegments.length} segment rows · ${reports.csvColumns.length} columns).`
    );
  }, [corridor, includedSegments, reports.csvColumns, scopedContext, logHistory]);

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
        setDownloadNotice(`Downloaded standard server ${fmt.toUpperCase()} (${res.filename}).`);
      }
    },
    [corridor.id]
  );

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header & Scope Controls */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-white/10 pb-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#5DF2BC]">
              Engineering &amp; GIS Data Exports
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              Structured Exports for {corridor.code}
            </h2>
            <p className="mt-1 text-xs text-[#9AB8C0]">
              Download spreadsheet-safe CSV, RFC 7946 WGS-84 GeoJSON, or A4 PDF dossiers strictly
              from verified corridor geometry and active screening records. No raw personal GPS or
              private credentials are ever included.
            </p>
          </div>

          <div className="w-full md:w-72 shrink-0">
            <label
              htmlFor="export-scope-select"
              className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#8EB0B8] mb-1"
            >
              Export Record Scope
            </label>
            <select
              id="export-scope-select"
              value={reports.exportScope}
              onChange={(e) => updateReportConfig({ exportScope: e.target.value })}
              className="w-full rounded-xl border border-white/14 bg-[#072631] px-3 py-2 text-xs font-semibold text-white focus:border-[#35DFC0] focus:outline-none"
            >
              {EXPORT_SCOPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Download Confirmation Notice */}
        <AnimatePresence>
          {downloadNotice && (
            <motion.div
              key="export-download-notice"
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.99 }}
              transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.popover}
              className="rounded-xl border border-[#35DFC0]/35 bg-[#35DFC0]/10 px-4 py-2.5 text-xs text-[#C7FAF0] flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4 text-[#35DFC0] shrink-0" />
              <span>{downloadNotice}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Record & Missing Data Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              label: 'Records in Scope',
              num: scopedSummary.includedCount,
              suffix: ` / ${scopedSummary.totalCorridorSegments}`,
              sub: `${corridor.lengthKm} km corridor`,
            },
            {
              label: 'Priority Review',
              num: scopedSummary.decisionCounts.PRIORITY_REVIEW,
              suffix: '',
              sub: `${scopedSummary.decisionCounts.VERIFY_FIRST} verify first`,
            },
            {
              label: 'Missing Posted Limits',
              num: scopedSummary.missingPostedCount,
              suffix: '',
              sub: 'Preserved blank / null',
            },
            {
              label: 'Mean Evidence',
              num: scopedSummary.avgEvidencePct,
              suffix: '%',
              sub: 'Preliminary screening mode',
            },
          ].map((stat, idx) => (
            <motion.div
              key={stat.label}
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.34, delay: idx * 0.045, ease: MOTION_EASE.gentle }
              }
              className="rounded-2xl border border-white/10 bg-[#06222C]/90 px-4 py-3"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8EB0B8]">
                {stat.label}
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                {stat.num !== null && stat.num !== undefined ? (
                  <>
                    <AnimatedNumber value={stat.num} duration={560} animateOnMount />
                    {stat.suffix}
                  </>
                ) : (
                  '—'
                )}
              </div>
              <div className="text-[10.5px] text-[#7FA2AB]">{stat.sub}</div>
            </motion.div>
          ))}
        </div>

        {/* Local Custom Format Download Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* PDF Card */}
          <div className="st-interactive-card rounded-2xl border border-white/12 bg-[#06222C]/90 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#35DFC0]/14 text-[#35DFC0]">
                  <FileDown className="h-5 w-5" />
                </span>
                <span className="rounded-md border border-white/12 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-[#9AB8C0]">
                  A4 Vector PDF
                </span>
              </div>
              <h3 className="mt-3 font-display text-base font-bold text-white">
                Engineering PDF Dossier
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#9AB8C0]">
                Selectable-text multipage A4 PDF with OSM route geometry, speed profile chart,
                repeated table headers, and preliminary screening disclosures.
              </p>
            </div>
            <button
              type="button"
              disabled={includedSegments.length === 0 || busyFormat === 'pdf'}
              onClick={handleExportPdf}
              className="st-interactive st-focus-ring w-full rounded-xl bg-[#35DFC0] px-4 py-2.5 font-display text-xs font-extrabold text-[#031C24] hover:bg-[#5EF0D3] disabled:opacity-40 cursor-pointer"
            >
              {busyFormat === 'pdf'
                ? 'Generating PDF...'
                : `Download PDF (${includedSegments.length} segments)`}
            </button>
          </div>

          {/* CSV Card */}
          <div className="st-interactive-card rounded-2xl border border-white/12 bg-[#06222C]/90 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-400/14 text-sky-300">
                  <FileSpreadsheet className="h-5 w-5" />
                </span>
                <span className="rounded-md border border-white/12 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-[#9AB8C0]">
                  RFC 4180 CSV
                </span>
              </div>
              <h3 className="mt-3 font-display text-base font-bold text-white">
                Spreadsheet CSV Dataset
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#9AB8C0]">
                Excel &amp; Python ready UTF-8 CSV with formula-injection protection, exact segment
                chainage, and blank cells where posted limits are unverified.
              </p>
            </div>
            <button
              type="button"
              disabled={includedSegments.length === 0}
              onClick={handleExportCsv}
              className="st-interactive st-focus-ring w-full rounded-xl border border-[#35DFC0]/40 bg-[#0A313E] px-4 py-2.5 font-display text-xs font-bold text-[#5DF2BC] hover:bg-[#0E3F4F] disabled:opacity-40 cursor-pointer"
            >
              Download CSV ({reports.csvColumns.length} columns)
            </button>
          </div>

          {/* GeoJSON Card */}
          <div className="st-interactive-card rounded-2xl border border-white/12 bg-[#06222C]/90 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/14 text-emerald-300">
                  <MapPin className="h-5 w-5" />
                </span>
                <span className="rounded-md border border-white/12 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-[#9AB8C0]">
                  RFC 7946 GeoJSON
                </span>
              </div>
              <h3 className="mt-3 font-display text-base font-bold text-white">
                QGIS / ArcGIS GeoJSON
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#9AB8C0]">
                Authentic OpenStreetMap LineString geometries in WGS-84 [longitude, latitude] order
                with segment risk, speed, and provenance attributes.
              </p>
            </div>
            <button
              type="button"
              disabled={includedSegments.length === 0}
              onClick={handleExportGeoJson}
              className="st-interactive st-focus-ring w-full rounded-xl border border-white/16 bg-white/6 px-4 py-2.5 font-display text-xs font-bold text-white hover:bg-white/12 disabled:opacity-40 cursor-pointer"
            >
              Download GeoJSON ({includedSegments.length} features)
            </button>
          </div>
        </div>

        {/* Selectable CSV Columns */}
        <div className="rounded-2xl border border-white/10 bg-[#06222C]/85 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#35DFC0]" />
              <h3 className="font-display text-sm font-bold text-white">
                CSV Column Selection ({reports.csvColumns.length} selected)
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateReportConfig({
                    csvColumns: CSV_COLUMN_DEFINITIONS.map((c) => c.id),
                  })
                }
                className="text-[11px] font-semibold text-[#5DF2BC] hover:underline cursor-pointer"
              >
                Select all
              </button>
              <span className="text-white/20">·</span>
              <button
                type="button"
                onClick={() =>
                  updateReportConfig({
                    csvColumns: CSV_COLUMN_DEFINITIONS.filter((c) => c.defaultEnabled).map(
                      (c) => c.id
                    ),
                  })
                }
                className="text-[11px] font-semibold text-[#9AB8C0] hover:text-white cursor-pointer"
              >
                Reset defaults
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {CSV_COLUMN_DEFINITIONS.map((col) => {
              const active = reports.csvColumns.includes(col.id);
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => toggleReportCsvColumn(col.id)}
                  className={`st-interactive rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    active
                      ? 'border-[#35DFC0]/45 bg-[#0C3542] text-[#E6FCF6]'
                      : 'border-white/10 bg-white/[0.03] text-[#7FA2AB] hover:text-white'
                  }`}
                >
                  {col.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact Data Preview Table */}
        <div className="rounded-2xl border border-white/10 bg-[#06222C]/85 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#35DFC0]" />
              <h3 className="font-display text-sm font-bold text-white">
                Export Record Preview (First {Math.min(10, includedSegments.length)} of{' '}
                {includedSegments.length} rows)
              </h3>
            </div>
            <span className="text-[11px] text-[#8EB0B8]">
              Null / unverified values remain explicitly blank in CSV &amp; null in GeoJSON
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-[#041820] text-[10.5px] uppercase tracking-wider text-[#8EB0B8]">
                  <th className="px-4 py-2.5">Segment</th>
                  <th className="px-4 py-2.5">Chainage</th>
                  <th className="px-4 py-2.5">Road Context</th>
                  <th className="px-4 py-2.5 text-right">V85</th>
                  <th className="px-4 py-2.5 text-right">Benchmark</th>
                  <th className="px-4 py-2.5 text-right">Posted Limit</th>
                  <th className="px-4 py-2.5 text-right">Evidence</th>
                  <th className="px-4 py-2.5">Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {includedSegments.slice(0, 10).map((seg) => (
                  <tr key={seg.id} className="hover:bg-white/[0.03]">
                    <td className="px-4 py-2 font-mono font-bold text-[#5DF2BC]">
                      #{seg.segmentNumber}
                    </td>
                    <td className="px-4 py-2 font-mono text-[#C8DCE1]">
                      {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                    </td>
                    <td className="px-4 py-2 text-[#E5F2F5]">{seg.roadContext}</td>
                    <td className="px-4 py-2 text-right font-mono text-white">
                      {seg.operatingSpeedKmh ?? '—'}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-[#5DF2BC]">
                      {seg.preliminaryBenchmarkKmh ?? '—'}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-amber-200/90">
                      {seg.recordedPostedLimitKmh ?? 'Unverified'}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-[#C8DCE1]">
                      {seg.evidenceCompletenessPct}%
                    </td>
                    <td className="px-4 py-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: DECISION_META[seg.decision]?.color || '#64748B' }}
                        />
                        {DECISION_META[seg.decision]?.label || seg.decision}
                      </span>
                    </td>
                  </tr>
                ))}
                {includedSegments.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[#8EB0B8]">
                      No segments match the selected export scope. Select a broader scope above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Automated Archive Export (Explicitly Separated) */}
        <div className="rounded-2xl border border-white/10 bg-[#041820]/90 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#35DFC0]" />
              <h3 className="font-display text-sm font-bold text-white">
                Automated Corridor Archive Export
              </h3>
            </div>
            <span className="rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              {scopedContext.backendConfigured ? 'Service Ready' : 'Service Currently Unavailable'}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[#9AB8C0]">
            Organisation-wide archived corridor exports require a live authority corridor record and
            never silently substitute preliminary demonstration files on failure.
          </p>
          <div className="flex flex-wrap gap-2">
            {['pdf', 'csv', 'geojson'].map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => handleServerExport(fmt)}
                className="st-interactive rounded-xl border border-white/14 bg-white/5 px-3 py-1.5 text-xs font-semibold text-[#D8EAEE] hover:bg-white/10 cursor-pointer"
              >
                Request Archive {fmt.toUpperCase()}
              </button>
            ))}
          </div>
          <AnimatePresence>
            {serverError && (
              <motion.div
                key="export-server-error"
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.popover}
                className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200 flex items-start gap-2"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{serverError}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* V10 7-Domain Reporting Coverage Directory */}
        <div className="rounded-2xl border border-white/10 bg-[#06222C]/85 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-white">
                V10 7-Domain Safety &amp; Validation Export Coverage
              </h3>
              <p className="text-[11px] text-[#8EB0B8]">
                Every SpeedTwin V10 domain has a dedicated report export or field-validation CSV
                template.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReportsTab('validation')}
              className="st-interactive rounded-xl border border-[#35DFC0]/40 bg-[#0A313E] px-3 py-1.5 font-display text-xs font-bold text-[#5DF2BC] hover:bg-[#0E3F4F] cursor-pointer"
            >
              Open 7 Scientific Validation Templates
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 text-[11px]">
            {[
              { title: '1. Segment Safety Screening', note: 'Available in PDF / CSV / GeoJSON above' },
              { title: '2. Speed Observations', note: 'Speed taxonomy + V85 validation CSV template' },
              { title: '3. Infrastructure Audits', note: 'RoadAudit geometry & DEM proxy CSV template' },
              { title: '4. Signage Inspections', note: 'SignAudit AI inventory & IRC:67 CSV template' },
              { title: '5. Night Visibility', note: 'NightSight lux & SSD validation CSV template' },
              { title: '6. Budget & Interventions', note: 'Strategy draft register in Report Studio PDF' },
              { title: '7. Intervention Effectiveness', note: 'Digital Twin before/after outcome template' },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-white/8 bg-[#03161D]/75 px-3 py-2"
              >
                <div className="font-semibold text-[#F5FAFA]">{item.title}</div>
                <div className="mt-0.5 text-[10.5px] text-[#8FA8AE]">{item.note}</div>
              </div>
            ))}
          </div>
        </div>

        <AppModuleFooter moduleContext="Reports · Structured Corridor Exports" />
      </div>
    </div>
  );
}
