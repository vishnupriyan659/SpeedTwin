import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FileDown,
  FileSpreadsheet,
  MapPin,
  RotateCcw,
  ChevronUp,
  ChevronDown,
  CheckCircle2,
  AlertTriangle,
  Info,
  Printer,
  Server,
  Lock,
  Search,
  X,
} from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  REPORT_TEMPLATES,
  REPORTS_DATA_MODES,
  PRELIMINARY_BANNER_TEXT,
  buildExportFilename,
  generateSegmentsCsv,
  generateCorridorGeoJson,
  triggerBlobDownload,
  backendReportsClient,
} from '../../../adapters/reportsAdapter.js';
import { generateReportPdf } from '../../../adapters/reportPdfGenerator.js';
import { MOTION_DURATION, MOTION_EASE } from '../../../motion/motionTokens.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import ReportA4Preview from '../ReportA4Preview.jsx';

const RISK_CATEGORIES = [
  'PRIORITY_REVIEW',
  'VERIFY_FIRST',
  'MONITOR',
  'CANNOT_ASSESS',
];

function openCleanPrintFallback(reportContext, config) {
  if (typeof window === 'undefined') return;
  const { corridor, includedSegments, scopedSummary, template, mode } = reportContext;
  const title = (config.title || '').trim() || `${corridor.code} ${template.label}`;
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title.replace(/</g, '&lt;')}</title>
  <style>
    @page { size: A4 portrait; margin: 16mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0B2230; margin: 0; font-size: 11px; line-height: 1.45; }
    .banner { background: #FEF3C7; color: #92400E; border: 1px solid #F59E0B; padding: 6px 10px; font-weight: 700; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 14px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #0B2230; }
    h2 { font-size: 13px; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #CBD5E1; color: #0F766E; }
    .meta { color: #475569; font-size: 10.5px; margin-bottom: 14px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0 14px; }
    .kpi { border: 1px solid #CBD5E1; background: #F8FAFC; padding: 8px; border-radius: 4px; }
    .kpi-label { font-size: 9px; text-transform: uppercase; color: #64748B; font-weight: 700; }
    .kpi-val { font-size: 14px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 9.5px; }
    th { background: #0B2230; color: #fff; text-align: left; padding: 5px 6px; }
    td { border-bottom: 1px solid #E2E8F0; padding: 4px 6px; }
    tr:nth-child(even) td { background: #F8FAFC; }
    .footer { margin-top: 20px; padding-top: 8px; border-top: 1px solid #CBD5E1; font-size: 9px; color: #64748B; }
  </style>
</head>
<body>
  ${mode === REPORTS_DATA_MODES.PREVIEW ? `<div class="banner">${PRELIMINARY_BANNER_TEXT}</div>` : ''}
  <h1>${title.replace(/</g, '&lt;')}</h1>
  <div class="meta">
    ${corridor.code} (${corridor.name}) · ${corridor.district || 'Tamil Nadu'} · ${corridor.lengthKm} km<br/>
    Prepared by: ${(config.preparedBy || 'Safety Review Team').replace(/</g, '&lt;')}
    ${config.organisation ? ` · ${config.organisation.replace(/</g, '&lt;')}` : ''} · Generated ${new Date().toLocaleDateString('en-IN')}
  </div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Included Segments</div><div class="kpi-val">${scopedSummary.includedCount} / ${scopedSummary.totalCorridorSegments}</div></div>
    <div class="kpi"><div class="kpi-label">Priority Review</div><div class="kpi-val">${scopedSummary.decisionCounts.PRIORITY_REVIEW}</div></div>
    <div class="kpi"><div class="kpi-label">Mean V85</div><div class="kpi-val">${scopedSummary.avgOperatingSpeedKmh ?? 'Unavailable'} km/h</div></div>
    <div class="kpi"><div class="kpi-label">Mean Evidence</div><div class="kpi-val">${scopedSummary.avgEvidencePct ?? '—'}%</div></div>
  </div>
  <h2>Segment Summary (${includedSegments.length} included segments)</h2>
  <table>
    <thead>
      <tr><th>Seg</th><th>Chainage (km)</th><th>Road Context</th><th>V85</th><th>Bench</th><th>Posted</th><th>Evid.</th><th>Classification</th></tr>
    </thead>
    <tbody>
      ${includedSegments
        .map(
          (s) =>
            `<tr><td>#${s.segmentNumber}</td><td>${s.startKm.toFixed(2)}–${s.endKm.toFixed(2)}</td><td>${(s.roadContext || '').replace(/</g, '&lt;')}</td><td>${s.operatingSpeedKmh ?? '—'}</td><td>${s.preliminaryBenchmarkKmh ?? '—'}</td><td>${s.recordedPostedLimitKmh ?? 'Unknown'}</td><td>${s.evidenceCompletenessPct}%</td><td>${DECISION_META[s.decision]?.label || s.decision}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
  <div class="footer">SpeedTwin Engineering Documentation · Print / Save as PDF fallback · Field verification required prior to engineering design or enforcement.</div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => iframe.remove(), 2500);
      }
    }, 150);
  }
}

function ConfigAccordion({ title, badge, expanded, onToggle, children, reducedMotion }) {
  return (
    <div className="border-b border-[#393A3D] last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[#323336] cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display text-[13px] font-bold tracking-tight text-[#F5F5F3]">
            {title}
          </span>
          {badge && (
            <span className="rounded-md bg-[#2B2C2F] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#B8BBC0]">
              {badge}
            </span>
          )}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#A1A5AC] transition-transform duration-200 ${
            expanded ? 'rotate-180 text-[#C2F75B]' : ''
          }`}
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={reducedMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: MOTION_DURATION.popover, ease: MOTION_EASE.gentle }
            }
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-1">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function ReportStudioSection({ reportContext }) {
  const reducedMotion = useReducedMotionPref();
  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const reports = useAppStore((s) => s.reports);
  const setReportType = useAppStore((s) => s.setReportType);
  const updateReportConfig = useAppStore((s) => s.updateReportConfig);
  const toggleReportSection = useAppStore((s) => s.toggleReportSection);
  const moveReportSection = useAppStore((s) => s.moveReportSection);
  const toggleReportRiskCategory = useAppStore((s) => s.toggleReportRiskCategory);
  const toggleReportSelectedSegment = useAppStore((s) => s.toggleReportSelectedSegment);
  const clearReportSelectedSegments = useAppStore((s) => s.clearReportSelectedSegments);
  const resetReportConfiguration = useAppStore((s) => s.resetReportConfiguration);
  const addReportHistoryEntry = useAppStore((s) => s.addReportHistoryEntry);

  // Only essential configuration sections expanded initially
  const [openGroups, setOpenGroups] = useState({
    template: true,
    corridor: true,
    details: false,
    sections: false,
    filters: false,
    exportSettings: false,
  });

  const [mobileConfigOpen, setMobileConfigOpen] = useState(false);
  const [segmentQuery, setSegmentQuery] = useState('');
  const [exportStatus, setExportStatus] = useState(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [backendError, setBackendError] = useState('');

  const { corridor, analytics, includedSegments, verificationSegments, scopedSummary, template } =
    reportContext;
  const isSpecialised = template.id === 'specialised';

  // Unique key that ONLY changes on template switch, corridor change, or history reopen
  const previewResetKey = `${corridor.id}::${template.id}::${reports.previewResetSeq || 0}`;

  // Dismiss Inspector drawer or mobile config sheet via Escape
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (reports.inspectorOpen) {
        updateReportConfig({ inspectorOpen: false });
      } else if (mobileConfigOpen) {
        setMobileConfigOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reports.inspectorOpen, mobileConfigOpen, updateReportConfig]);

  const toggleGroup = useCallback((groupKey) => {
    setOpenGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  }, []);

  const filteredSegmentOptions = useMemo(() => {
    const q = segmentQuery.trim().toLowerCase();
    const all = analytics.segments || [];
    if (!q) return all;
    return all.filter(
      (seg) =>
        String(seg.segmentNumber).includes(q) ||
        seg.id.toLowerCase().includes(q) ||
        (seg.roadContext || '').toLowerCase().includes(q)
    );
  }, [analytics.segments, segmentQuery]);

  const recordHistory = useCallback(
    (format, filename) => {
      addReportHistoryEntry({
        id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: (reports.title || '').trim() || `${corridor.code} ${template.label}`,
        corridorId: corridor.id,
        corridorCode: corridor.code,
        corridorName: corridor.name,
        reportType: template.id,
        reportTypeLabel: template.label,
        format,
        filename,
        mode: reportContext.mode,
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
    [addReportHistoryEntry, corridor, includedSegments.length, reportContext.mode, reports, template]
  );

  const handleDownloadPdf = useCallback(async () => {
    if (isSpecialised || includedSegments.length === 0) return;
    setGeneratingPdf(true);
    setExportStatus({ tone: 'info', text: 'Generating selectable-text A4 PDF…' });
    try {
      await new Promise((r) => setTimeout(r, 25));
      const { blob, filename, pageCount } = generateReportPdf({
        reportContext,
        config: reports,
      });
      if (blob) {
        triggerBlobDownload(blob, filename);
      }
      recordHistory('PDF', filename);
      setExportStatus({
        tone: 'success',
        text: `Downloaded ${filename} (${pageCount} pages).`,
      });
    } catch (err) {
      setExportStatus({
        tone: 'error',
        text: err?.message || 'PDF generation failed. Try Print / Save as PDF.',
      });
    } finally {
      setGeneratingPdf(false);
    }
  }, [isSpecialised, includedSegments.length, reportContext, reports, recordHistory]);

  const handleDownloadCsv = useCallback(() => {
    if (includedSegments.length === 0) return;
    const csv = generateSegmentsCsv({
      corridor,
      segments: includedSegments,
      columnIds: reports.csvColumns,
      mode: reportContext.mode,
    });
    const filename = buildExportFilename({
      corridorCode: corridor.code,
      reportType: template.id,
      mode: reportContext.mode,
      ext: 'csv',
    });
    triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
    recordHistory('CSV', filename);
    setExportStatus({
      tone: 'success',
      text: `Downloaded ${filename} (${includedSegments.length} rows).`,
    });
  }, [corridor, includedSegments, reports.csvColumns, reportContext.mode, template.id, recordHistory]);

  const handleDownloadGeoJson = useCallback(() => {
    if (includedSegments.length === 0) return;
    const fc = generateCorridorGeoJson({
      corridor,
      segments: includedSegments,
      mode: reportContext.mode,
    });
    const filename = buildExportFilename({
      corridorCode: corridor.code,
      reportType: template.id,
      mode: reportContext.mode,
      ext: 'geojson',
    });
    triggerBlobDownload(
      new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json;charset=utf-8' }),
      filename
    );
    recordHistory('GeoJSON', filename);
    setExportStatus({
      tone: 'success',
      text: `Downloaded ${filename} (${fc.features.length} features).`,
    });
  }, [corridor, includedSegments, reportContext.mode, template.id, recordHistory]);

  const handlePrintFallback = useCallback(() => {
    if (isSpecialised) return;
    openCleanPrintFallback(reportContext, reports);
    setExportStatus({
      tone: 'info',
      text: 'Opened browser Print / Save as PDF layout.',
    });
  }, [isSpecialised, reportContext, reports]);

  const handleBackendExportCheck = useCallback(async () => {
    setBackendError('');
    const result = await backendReportsClient.downloadStandardCorridorExport({
      corridorObjectId: corridor.id,
      format: 'pdf',
    });
    if (!result.ok) {
      setBackendError(result.error);
    }
  }, [corridor.id]);

  const activeSectionsCount = reports.sections.filter((s) => s.enabled).length;
  const activeFilterBadge =
    reports.selectedSegmentIds.length > 0
      ? `${reports.selectedSegmentIds.length} segs`
      : reports.riskCategories.length < 4
        ? `${reports.riskCategories.length}/4 risk`
        : 'All';

  // Shared Configuration Panel Body (used in desktop left rail & tablet/mobile drawer/sheet)
  const renderConfigContent = (onCloseSheet = null) => (
    <div className="flex h-full flex-col bg-[#232426] overflow-hidden">
      {/* Clean Header */}
      <div className="flex items-center justify-between border-b border-[#393A3D] px-4 py-3 shrink-0">
        <span className="font-display text-sm font-bold text-[#F5F5F3]">
          Report Setup
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={resetReportConfiguration}
            title="Reset configuration to template defaults"
            className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#B8BBC0] hover:bg-[#323336] hover:text-[#F5F5F3] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
          {onCloseSheet && (
            <button
              type="button"
              onClick={onCloseSheet}
              aria-label="Close configuration"
              className="rounded-lg p-1.5 text-[#B8BBC0] hover:bg-[#323336] hover:text-[#F5F5F3] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Independent Scrollable Accordion Sections */}
      <div className="flex-1 overflow-y-auto">
        {reports.reopenedNotice && (
          <div className="mx-4 mt-3 rounded-xl bg-[#2B2C2F] px-3 py-2.5 text-xs leading-relaxed text-[#CFFDF0] flex items-start justify-between gap-2">
            <span>{reports.reopenedNotice}</span>
            <button
              type="button"
              onClick={() => updateReportConfig({ reopenedNotice: null })}
              aria-label="Dismiss notice"
              className="text-[#32D296] hover:text-[#F5F5F3] cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 1. Report Template */}
        <ConfigAccordion
          title="Report Template"
          expanded={openGroups.template}
          onToggle={() => toggleGroup('template')}
          reducedMotion={reducedMotion}
        >
          <div className="space-y-1">
            {REPORT_TEMPLATES.map((t) => {
              const active = reports.reportType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setReportType(t.id)}
                  className={`st-interactive st-focus-ring w-full rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#303925] text-[#F5F5F3] border-l-[3px] border-[#C2F75B]'
                      : 'text-[#E3E4E5] hover:bg-[#2B2C2F] hover:text-[#F5F5F3]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold leading-snug">{t.label}</span>
                    {!t.availableInPreview && (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-[#FFB547]" title="Additional survey data required" />
                    )}
                  </div>
                  {active && (
                    <p className="mt-1 text-xs leading-relaxed text-[#B8BBC0]">
                      {t.description}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </ConfigAccordion>

        {/* 2. Corridor and Scope */}
        <ConfigAccordion
          title="Corridor and Scope"
          badge={corridor.code}
          expanded={openGroups.corridor}
          onToggle={() => toggleGroup('corridor')}
          reducedMotion={reducedMotion}
        >
          <div className="space-y-3">
            <div>
              <label
                htmlFor="studio-corridor-select"
                className="block text-xs font-medium text-[#B8BBC0] mb-1.5"
              >
                Active Highway Corridor
              </label>
              <select
                id="studio-corridor-select"
                value={activeCorridorId || corridor.id}
                onChange={(e) => selectCorridor(e.target.value)}
                className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2.5 text-[13.5px] font-semibold text-[#F5F5F3] focus:border-[#C2F75B] focus:outline-none"
              >
                {corridors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-[#B9D0D5]">
              <span>Included segments</span>
              <span className="font-mono font-bold text-[#C2F75B]">
                {scopedSummary.includedCount} / {scopedSummary.totalCorridorSegments} ({corridor.lengthKm} km)
              </span>
            </div>
          </div>
        </ConfigAccordion>

        {/* 3. Document Details */}
        {!isSpecialised && (
          <ConfigAccordion
            title="Document Details"
            expanded={openGroups.details}
            onToggle={() => toggleGroup('details')}
            reducedMotion={reducedMotion}
          >
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="report-title-input"
                  className="block text-xs font-medium text-[#B8BBC0] mb-1"
                >
                  Report Title
                </label>
                <input
                  id="report-title-input"
                  type="text"
                  value={reports.title}
                  onChange={(e) => updateReportConfig({ title: e.target.value })}
                  placeholder={`${corridor.code} ${template.label}`}
                  className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-[13.5px] text-[#F5F5F3] placeholder-[#797D84] focus:border-[#C2F75B] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="report-preparedby-input"
                  className="block text-xs font-medium text-[#B8BBC0] mb-1"
                >
                  Prepared By
                </label>
                <input
                  id="report-preparedby-input"
                  type="text"
                  value={reports.preparedBy}
                  onChange={(e) => updateReportConfig({ preparedBy: e.target.value })}
                  placeholder="Engineer / Reviewer name"
                  className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-[13.5px] text-[#F5F5F3] placeholder-[#797D84] focus:border-[#C2F75B] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="report-org-input"
                  className="block text-xs font-medium text-[#B8BBC0] mb-1"
                >
                  Organisation / Authority
                </label>
                <input
                  id="report-org-input"
                  type="text"
                  value={reports.organisation}
                  onChange={(e) => updateReportConfig({ organisation: e.target.value })}
                  placeholder="Optional authority name"
                  className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-[13.5px] text-[#F5F5F3] placeholder-[#797D84] focus:border-[#C2F75B] focus:outline-none"
                />
              </div>
            </div>
          </ConfigAccordion>
        )}

        {/* 4. Included Sections */}
        {!isSpecialised && reports.sections.length > 0 && (
          <ConfigAccordion
            title="Included Sections"
            badge={`${activeSectionsCount}/${reports.sections.length}`}
            expanded={openGroups.sections}
            onToggle={() => toggleGroup('sections')}
            reducedMotion={reducedMotion}
          >
            <div className="space-y-1.5">
              {reports.sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-2"
                >
                  <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={sec.enabled}
                      onChange={() => toggleReportSection(sec.id)}
                      className="h-4 w-4 rounded accent-[#C2F75B] cursor-pointer shrink-0"
                    />
                    <span
                      className={`truncate text-[13px] font-medium ${
                        sec.enabled ? 'text-[#F5F5F3]' : 'text-[#797D84] line-through'
                      }`}
                      title={sec.label}
                    >
                      {sec.label}
                    </span>
                  </label>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveReportSection(sec.id, 'up')}
                      aria-label={`Move ${sec.label} up`}
                      className="rounded p-1 text-[#A1A5AC] hover:bg-[#393A3D] hover:text-[#F5F5F3] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === reports.sections.length - 1}
                      onClick={() => moveReportSection(sec.id, 'down')}
                      aria-label={`Move ${sec.label} down`}
                      className="rounded p-1 text-[#A1A5AC] hover:bg-[#393A3D] hover:text-[#F5F5F3] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </ConfigAccordion>
        )}

        {/* 5. Filters */}
        {!isSpecialised && (
          <ConfigAccordion
            title="Filters"
            badge={activeFilterBadge}
            expanded={openGroups.filters}
            onToggle={() => toggleGroup('filters')}
            reducedMotion={reducedMotion}
          >
            <div className="space-y-3.5">
              <div>
                <div className="text-xs font-medium text-[#B8BBC0] mb-2">Risk Categories</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RISK_CATEGORIES.map((cat) => {
                    const checked = reports.riskCategories.includes(cat);
                    const meta = DECISION_META[cat];
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleReportRiskCategory(cat)}
                        className={`st-interactive flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold cursor-pointer ${
                          checked
                            ? 'border-[#484A4E] bg-[#323336] text-[#F5F5F3]'
                            : 'border-[#393A3D] bg-[#2B2C2F] text-[#797D84] hover:text-[#B8BBC0]'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: meta?.color || '#32D296',
                            opacity: checked ? 1 : 0.35,
                          }}
                        />
                        <span className="truncate">{meta?.label || cat}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-[#B8BBC0]">Specific Segments</span>
                  {reports.selectedSegmentIds.length > 0 && (
                    <button
                      type="button"
                      onClick={clearReportSelectedSegments}
                      className="text-xs font-semibold text-[#C2F75B] hover:underline cursor-pointer"
                    >
                      Clear ({reports.selectedSegmentIds.length})
                    </button>
                  )}
                </div>
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#797D84]" />
                  <input
                    type="text"
                    value={segmentQuery}
                    onChange={(e) => setSegmentQuery(e.target.value)}
                    placeholder="Search segment # or context…"
                    className="w-full rounded-lg border border-[#484A4E] bg-[#27282B] pl-8 pr-3 py-1.5 text-[13px] text-[#F5F5F3] placeholder-[#797D84] focus:border-[#C2F75B] focus:outline-none"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto rounded-xl bg-[#232426] p-1.5 space-y-0.5">
                  {filteredSegmentOptions.slice(0, 40).map((seg) => {
                    const selected = reports.selectedSegmentIds.includes(seg.id);
                    return (
                      <label
                        key={seg.id}
                        className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs cursor-pointer ${
                          selected ? 'bg-[#303925] text-[#F5F5F3]' : 'text-[#B8BBC0] hover:bg-[#2B2C2F]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleReportSelectedSegment(seg.id)}
                            className="h-3.5 w-3.5 accent-[#C2F75B] cursor-pointer"
                          />
                          <span className="font-mono font-bold text-[#C2F75B]">
                            #{seg.segmentNumber}
                          </span>
                          <span className="truncate">{seg.roadContext}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#A1A5AC] shrink-0">
                          {seg.startKm.toFixed(1)} km
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </ConfigAccordion>
        )}

        {/* 6. Export Settings */}
        {!isSpecialised && (
          <ConfigAccordion
            title="Export Settings"
            expanded={openGroups.exportSettings}
            onToggle={() => toggleGroup('exportSettings')}
            reducedMotion={reducedMotion}
          >
            <div className="space-y-3">
              {[
                { key: 'includeGeoIllustrations', label: 'Vector route map' },
                { key: 'includeCharts', label: 'Speed & risk charts' },
                { key: 'includeSegmentTables', label: 'Segment inventory tables' },
                { key: 'landscapeWideTables', label: 'Landscape orientation (wide PDFs)' },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center justify-between gap-3 text-[13px] text-[#E3E4E5] cursor-pointer"
                >
                  <span>{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(reports[opt.key])}
                    onChange={(e) => updateReportConfig({ [opt.key]: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#C2F75B] cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </ConfigAccordion>
        )}
      </div>

      {/* Accessible Sticky Bottom Export Dock */}
      <div className="border-t border-[#393A3D] bg-[#1C1D1F] px-4 py-3.5 space-y-2.5 shrink-0">
        <AnimatePresence>
          {exportStatus && (
            <motion.div
              key={exportStatus.text}
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.24, ease: MOTION_EASE.gentle }
              }
              className={`rounded-xl px-3 py-2 text-xs flex items-start gap-2 ${
                exportStatus.tone === 'success'
                  ? 'border-[#32D296]/40 bg-[#1C2D27] text-[#E3E4E5]'
                  : exportStatus.tone === 'error'
                    ? 'border-[#FF5267]/40 bg-[#2F1D21] text-[#FFA3AE]'
                    : 'border-[#393A3D] bg-[#2B2C2F] text-[#E3E4E5]'
              }`}
            >
              {exportStatus.tone === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#32D296]" />
              ) : (
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span>{exportStatus.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          disabled={isSpecialised || generatingPdf || includedSegments.length === 0}
          onClick={handleDownloadPdf}
          className="st-interactive st-focus-ring flex w-full items-center justify-center gap-2 rounded-xl bg-[#C2F75B] px-4 py-2.5 font-display text-[13.5px] font-extrabold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <FileDown className="h-4 w-4" />
          <span>
            {isSpecialised
              ? 'Additional survey data required'
              : generatingPdf
                ? 'Generating PDF…'
                : 'Generate Report'}
          </span>
        </button>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={isSpecialised}
            onClick={handlePrintFallback}
            title="Open browser Print / Save as PDF fallback"
            className="st-interactive st-focus-ring inline-flex items-center justify-center gap-1 rounded-lg bg-white/[0.05] px-2 py-2 text-xs font-semibold text-[#E3E4E5] hover:bg-[#393A3D] disabled:opacity-35 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            disabled={includedSegments.length === 0}
            onClick={handleDownloadCsv}
            title="Download spreadsheet-safe CSV"
            className="st-interactive st-focus-ring inline-flex items-center justify-center gap-1 rounded-lg bg-white/[0.05] px-2 py-2 text-xs font-semibold text-[#E3E4E5] hover:bg-[#393A3D] disabled:opacity-35 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            disabled={includedSegments.length === 0}
            onClick={handleDownloadGeoJson}
            title="Download RFC 7946 WGS-84 GeoJSON"
            className="st-interactive st-focus-ring inline-flex items-center justify-center gap-1 rounded-lg bg-white/[0.05] px-2 py-2 text-xs font-semibold text-[#E3E4E5] hover:bg-[#393A3D] disabled:opacity-35 cursor-pointer"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>GeoJSON</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex h-full w-full overflow-hidden">
      {/* 1. LEFT PANEL — Spacious, Smoothly Collapsible Desktop Configuration Sidebar (296px) */}
      {!reports.fullscreenPreview && (
        <motion.aside
          initial={false}
          animate={{
            width: reports.configSidebarCollapsed ? 0 : 296,
            opacity: reports.configSidebarCollapsed ? 0 : 1,
          }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { duration: 0.36, ease: MOTION_EASE.gentle }
          }
          aria-hidden={reports.configSidebarCollapsed}
          className="hidden lg:block shrink-0 h-full overflow-hidden border-r border-[#393A3D] will-change-[width,opacity]"
        >
          <div className="h-full w-[296px]">{renderConfigContent(null)}</div>
        </motion.aside>
      )}

      {/* 2. CENTRE WORKSPACE — Dominant Centered A4 Document Preview */}
      <div className="flex-1 min-w-0 h-full">
        <ReportA4Preview
          reportContext={reportContext}
          config={reports}
          previewResetKey={previewResetKey}
          zoomPct={reports.zoomPct}
          fitWidth={reports.fitWidth}
          fullscreenPreview={reports.fullscreenPreview}
          sidebarCollapsed={Boolean(reports.configSidebarCollapsed)}
          inspectorOpen={Boolean(reports.inspectorOpen)}
          generatingPdf={generatingPdf}
          lastHighlightedSectionId={reports.lastHighlightedSectionId}
          onZoomChange={(val) => updateReportConfig({ zoomPct: val, fitWidth: false })}
          onToggleFitWidth={() => updateReportConfig({ fitWidth: !reports.fitWidth })}
          onToggleFullscreen={() =>
            updateReportConfig({ fullscreenPreview: !reports.fullscreenPreview })
          }
          onToggleSidebar={() =>
            updateReportConfig({ configSidebarCollapsed: !reports.configSidebarCollapsed })
          }
          onOpenMobileConfig={() => setMobileConfigOpen(true)}
          onToggleInspector={() =>
            updateReportConfig({ inspectorOpen: !reports.inspectorOpen })
          }
          onDownloadPdf={handleDownloadPdf}
        />
      </div>

      {/* 3. TABLET DRAWER & MOBILE BOTTOM SHEET FOR CONFIGURATION (<lg) */}
      <AnimatePresence>
        {mobileConfigOpen && !reports.fullscreenPreview && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.2 }}
            className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end md:flex-row md:justify-start bg-[#232426]/70 backdrop-blur-[2px]"
            onClick={() => setMobileConfigOpen(false)}
          >
            <motion.div
              initial={reducedMotion ? false : { y: 36, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { y: 36, opacity: 0 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.24, ease: MOTION_EASE.out }
              }
              onClick={(e) => e.stopPropagation()}
              className="h-[82dvh] w-full rounded-t-3xl md:h-full md:w-[330px] md:rounded-none overflow-hidden border-t md:border-t-0 md:border-r border-[#393A3D] shadow-2xl"
            >
              {renderConfigContent(() => setMobileConfigOpen(false))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4. TEMPORARY SLIDE-IN RIGHT INSPECTOR DRAWER (Collapsed by default; Escape / Backdrop dismissible) */}
      <AnimatePresence>
        {reports.inspectorOpen && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.2 }}
            className="absolute inset-0 z-40 flex justify-end bg-[#232426]/45 backdrop-blur-[1.5px]"
            onClick={() => updateReportConfig({ inspectorOpen: false })}
          >
            <motion.aside
              role="dialog"
              aria-label="Report Inspector"
              initial={reducedMotion ? false : { x: 340 }}
              animate={{ x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { x: 340 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: MOTION_DURATION.panel, ease: MOTION_EASE.gentle }
              }
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-[348px] flex-col border-l border-[#393A3D] bg-[#232426] shadow-[0_0_48px_rgba(0,0,0,0.6)]"
            >
              <div className="flex items-center justify-between border-b border-[#393A3D] px-5 py-3.5 shrink-0">
                <div>
                  <h2 className="font-display text-sm font-bold text-[#F5F5F3]">
                    Report Inspector
                  </h2>
                  <p className="text-xs text-[#A1A5AC]">Evidence, scope &amp; provenance</p>
                </div>
                <button
                  type="button"
                  onClick={() => updateReportConfig({ inspectorOpen: false })}
                  aria-label="Close Report Inspector"
                  title="Close Inspector (Esc)"
                  className="st-interactive rounded-lg p-1.5 text-[#B8BBC0] hover:bg-[#323336] hover:text-[#F5F5F3] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-[13px]">
                {/* Preliminary Warning */}
                <div className="rounded-xl bg-[#2E281C] border border-[#FFB547]/40 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 font-bold text-[#FFE2B3]">
                    <AlertTriangle className="h-4 w-4 text-[#FFB547] shrink-0" />
                    <span>Demonstration Mode · Preliminary</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#E3E4E5]">
                    Every exported PDF, CSV, and GeoJSON is labelled{' '}
                    <strong>{PRELIMINARY_BANNER_TEXT}</strong> until verified through field surveys.
                  </p>
                </div>

                {/* Scope Summary */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#A1A5AC]">
                    Document Scope
                  </div>
                  <dl className="space-y-2 text-[13px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#B8BBC0]">Template</dt>
                      <dd className="font-semibold text-[#F5F5F3] text-right">{template.shortLabel}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#B8BBC0]">Included Segments</dt>
                      <dd className="font-mono font-bold text-[#C2F75B]">
                        {scopedSummary.includedCount} / {scopedSummary.totalCorridorSegments}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#B8BBC0]">Active Sections</dt>
                      <dd className="font-mono font-semibold text-[#F5F5F3]">{activeSectionsCount}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#B8BBC0]">Mean Evidence</dt>
                      <dd className="font-mono font-semibold text-[#F5F5F3]">
                        {scopedSummary.avgEvidencePct !== null
                          ? `${scopedSummary.avgEvidencePct}%`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#B8BBC0]">Field Verify Queue</dt>
                      <dd className="font-mono font-semibold text-[#FFB547]">
                        {verificationSegments.length} segments
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Missing Information Disclosure */}
                <div className="border-t border-[#393A3D] pt-4 space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#A1A5AC]">
                    Evidence &amp; Limitations
                  </div>
                  <ul className="space-y-2 text-[13px]">
                    <li className="flex items-center justify-between gap-2">
                      <span className="text-[#B8BBC0]">Unverified posted limits</span>
                      <span className="font-mono font-bold text-[#FFB547]">
                        {scopedSummary.missingPostedCount}
                      </span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span className="text-[#B8BBC0]">SignAudit / Lighting</span>
                      <span className="text-xs font-semibold text-[#797D84]">Unavailable</span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span className="text-[#B8BBC0]">Historical Crash DB</span>
                      <span className="text-xs font-semibold text-[#797D84]">Not connected</span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span className="text-[#B8BBC0]">Strategy Drafts Read</span>
                      <span className="font-mono font-semibold text-[#C2F75B]">
                        {reportContext.strategySnapshot.corridorDrafts.length} items
                      </span>
                    </li>
                  </ul>
                </div>

                {/* Automated Corridor Export */}
                <div className="border-t border-[#393A3D] pt-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#A1A5AC]">
                    <Server className="h-3.5 w-3.5 text-[#C2F75B]" />
                    <span>Automated Corridor Export</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#B8BBC0]">
                    Studio PDF, CSV, and GeoJSON exports reflect your active corridor configuration.
                    Automated organisation-wide archive exports are currently unavailable in
                    demonstration mode.
                  </p>
                  <button
                    type="button"
                    onClick={handleBackendExportCheck}
                    className="st-interactive w-full rounded-xl bg-white/[0.06] px-3 py-2 text-xs font-semibold text-[#E2F1F4] hover:bg-[#393A3D] cursor-pointer"
                  >
                    {reportContext.backendConfigured
                      ? 'Download Archive PDF'
                      : 'Check Export Service Status'}
                  </button>
                  {backendError && (
                    <div className="rounded-xl border border-[#FFB547]/40 bg-[#2E281C] p-2.5 text-xs leading-snug text-[#FFE2B3]">
                      Service currently unavailable in demonstration mode. Use Generate Report to
                      export your active configuration immediately.
                    </div>
                  )}
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
