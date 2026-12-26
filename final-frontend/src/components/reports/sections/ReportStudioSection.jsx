import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FileSpreadsheet,
  MapPin,
  RotateCcw,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Info,
  Printer,
  Server,
  Lock,
  Search,
  X,
  GripHorizontal,
  SlidersHorizontal,
  FileText,
  Compass,
  Type,
  ListChecks,
  Settings2,
  Minimize2,
  Maximize2,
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
import { MOTION_EASE } from '../../../motion/motionTokens.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import { TemplateThumbnailSvg, DownloadTrayGlyph } from '../ReportsIllustrations.jsx';
import ReportA4Preview from '../ReportA4Preview.jsx';

const RISK_CATEGORIES = [
  'PRIORITY_REVIEW',
  'VERIFY_FIRST',
  'MONITOR',
  'CANNOT_ASSESS',
];

const TOOLKIT_CATEGORIES = [
  { id: 'template', label: 'Report template', icon: FileText },
  { id: 'scope', label: 'Corridor & scope', icon: Compass },
  { id: 'details', label: 'Document details', icon: Type },
  { id: 'sections', label: 'Included sections', icon: ListChecks },
  { id: 'export', label: 'Export options', icon: Settings2 },
];

const TOOLKIT_WIDTH = 252;
const SHEET_WIDTH = 396;
const SHEET_GAP = 12;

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
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #452637; margin: 0; font-size: 11px; line-height: 1.45; }
    .banner { background: #FFF7E8; color: #92400E; border: 1px solid #D4A373; padding: 6px 10px; font-weight: 700; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 14px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #452637; }
    h2 { font-size: 13px; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #E3A7AF; color: #B83F59; }
    .meta { color: #6E4458; font-size: 10.5px; margin-bottom: 14px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0 14px; }
    .kpi { border: 1px solid #E8D5D8; background: #FFFAF8; padding: 8px; border-radius: 4px; }
    .kpi-label { font-size: 9px; text-transform: uppercase; color: #6E4458; font-weight: 700; }
    .kpi-val { font-size: 14px; font-weight: 700; margin-top: 2px; color: #452637; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 9.5px; }
    th { background: #452637; color: #fff; text-align: left; padding: 5px 6px; }
    td { border-bottom: 1px solid #EADCE0; padding: 4px 6px; }
    tr:nth-child(even) td { background: #FFFBF9; }
    .footer { margin-top: 20px; padding-top: 8px; border-top: 1px solid #E8D5D8; font-size: 9px; color: #6E4458; }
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

export default function ReportStudioSection({ reportContext }) {
  const reducedMotion = useReducedMotionPref();
  const containerRef = useRef(null);
  const toolkitRef = useRef(null);
  const sheetRef = useRef(null);
  const dragStateRef = useRef(null);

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

  // Floating Document Toolkit state
  const [toolkitPos, setToolkitPos] = useState({ x: 18, y: 14 });
  const [isDraggingToolkit, setIsDraggingToolkit] = useState(false);
  const [toolkitCollapsed, setToolkitCollapsed] = useState(false);
  const [activeSheet, setActiveSheet] = useState(null); // 'template' | 'scope' | 'details' | 'sections' | 'export' | null
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileCategory, setMobileCategory] = useState('template');
  const [containerBounds, setContainerBounds] = useState({ width: 1280, height: 760 });

  const [segmentQuery, setSegmentQuery] = useState('');
  const [exportStatus, setExportStatus] = useState(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [backendError, setBackendError] = useState('');

  const { corridor, analytics, includedSegments, verificationSegments, scopedSummary, template } =
    reportContext;
  const isSpecialised = template.id === 'specialised';

  // Unique key that ONLY changes on template switch, corridor change, or history reopen
  const previewResetKey = `${corridor.id}::${template.id}::${reports.previewResetSeq || 0}`;

  // Observe container dimensions to keep draggable toolkit & contextual sheet neatly clamped
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      setContainerBounds({ width: rect.width, height: rect.height });
      setToolkitPos((prev) => ({
        x: Math.max(12, Math.min(prev.x, Math.max(12, rect.width - TOOLKIT_WIDTH - 16))),
        y: Math.max(10, Math.min(prev.y, Math.max(10, rect.height - 140))),
      }));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Dismiss contextual sheet on Escape or outside click
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (activeSheet) setActiveSheet(null);
        else if (mobileSheetOpen) setMobileSheetOpen(false);
        else if (reports.fullscreenPreview) updateReportConfig({ fullscreenPreview: false });
      }
    };
    const onPointerDown = (e) => {
      if (!activeSheet) return;
      const inToolkit = toolkitRef.current?.contains(e.target);
      const inSheet = sheetRef.current?.contains(e.target);
      if (!inToolkit && !inSheet) {
        setActiveSheet(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [activeSheet, mobileSheetOpen, reports.fullscreenPreview, updateReportConfig]);

  // Smooth clamped dragging for floating Document Toolkit
  const handleToolkitDragStart = useCallback(
    (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('button')) return;
      e.preventDefault();
      dragStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: toolkitPos.x,
        origY: toolkitPos.y,
      };
      setIsDraggingToolkit(true);
    },
    [toolkitPos.x, toolkitPos.y]
  );

  useEffect(() => {
    if (!isDraggingToolkit) return undefined;
    const onMove = (e) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const nextX = ds.origX + (e.clientX - ds.startX);
      const nextY = ds.origY + (e.clientY - ds.startY);
      const maxX = Math.max(12, containerBounds.width - TOOLKIT_WIDTH - 14);
      const maxY = Math.max(10, containerBounds.height - 120);
      setToolkitPos({
        x: Math.max(12, Math.min(maxX, nextX)),
        y: Math.max(10, Math.min(maxY, nextY)),
      });
    };
    const onUp = () => {
      dragStateRef.current = null;
      setIsDraggingToolkit(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDraggingToolkit, containerBounds.width, containerBounds.height]);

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
    setExportStatus({ tone: 'info', text: 'Assembling selectable-text A4 PDF…' });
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
        text: `Saved ${filename} (${pageCount} pages).`,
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
    try {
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
        text: `Saved ${filename} (${includedSegments.length} rows).`,
      });
    } catch (err) {
      setExportStatus({
        tone: 'error',
        text: err?.message || 'CSV export failed.',
      });
    }
  }, [corridor, includedSegments, reports.csvColumns, reportContext.mode, template.id, recordHistory]);

  const handleDownloadGeoJson = useCallback(() => {
    if (includedSegments.length === 0) return;
    try {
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
        text: `Saved ${filename} (${fc.features.length} features).`,
      });
    } catch (err) {
      setExportStatus({
        tone: 'error',
        text: err?.message || 'GeoJSON export failed.',
      });
    }
  }, [corridor, includedSegments, reportContext.mode, template.id, recordHistory]);

  const handlePrintFallback = useCallback(() => {
    if (isSpecialised) return;
    openCleanPrintFallback(reportContext, reports);
    setExportStatus({
      tone: 'info',
      text: 'Opened print-ready A4 layout.',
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

  const categorySummaries = useMemo(() => {
    const scopeLabel =
      reports.selectedSegmentIds.length > 0
        ? `${corridor.code} · ${reports.selectedSegmentIds.length} chosen`
        : `${corridor.code} · ${scopedSummary.includedCount}/${scopedSummary.totalCorridorSegments}`;
    const detailsLabel = (reports.title || '').trim()
      ? 'Custom title'
      : (reports.organisation || '').trim() || 'Default cover';
    return {
      template: template.shortLabel,
      scope: scopeLabel,
      details: detailsLabel,
      sections: isSpecialised ? 'Locked' : `${activeSectionsCount}/${reports.sections.length} active`,
      export: reports.landscapeWideTables ? 'A4 · Landscape' : 'A4 · Portrait',
    };
  }, [
    template.shortLabel,
    corridor.code,
    scopedSummary.includedCount,
    scopedSummary.totalCorridorSegments,
    reports.selectedSegmentIds.length,
    reports.title,
    reports.organisation,
    reports.sections.length,
    reports.landscapeWideTables,
    activeSectionsCount,
    isSpecialised,
  ]);

  // Auto-position the desktop contextual sheet cleanly beside the floating toolkit
  const sheetPosition = useMemo(() => {
    const rightSpace = containerBounds.width - (toolkitPos.x + TOOLKIT_WIDTH + SHEET_GAP);
    const leftSpace = toolkitPos.x - SHEET_GAP;
    const effectiveWidth = Math.min(SHEET_WIDTH, Math.max(320, containerBounds.width - 36));
    let x;
    if (rightSpace >= effectiveWidth + 10 || rightSpace >= leftSpace) {
      x = Math.min(
        toolkitPos.x + TOOLKIT_WIDTH + SHEET_GAP,
        Math.max(12, containerBounds.width - effectiveWidth - 14)
      );
    } else {
      x = Math.max(12, toolkitPos.x - effectiveWidth - SHEET_GAP);
    }
    const maxH = Math.max(300, containerBounds.height - 28);
    const y = Math.max(12, Math.min(toolkitPos.y, Math.max(12, containerBounds.height - 360)));
    return { x, y, width: effectiveWidth, maxHeight: maxH - (y - 12) };
  }, [toolkitPos.x, toolkitPos.y, containerBounds.width, containerBounds.height]);

  // Shared Contextual Sheet Body for Desktop & Mobile
  const renderSheetBody = (categoryId) => {
    if (categoryId === 'template') {
      return (
        <div className="space-y-3">
          <p className="text-[12px] leading-relaxed text-[#6E4458]">
            Choose an engineering publication layout. Each template updates the live A4 dossier and PDF structure.
          </p>
          <div className="space-y-2">
            {REPORT_TEMPLATES.map((t) => {
              const active = reports.reportType === t.id;
              const locked = !t.availableInPreview;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-template-option={t.id}
                  data-sparkle-variant="subtle"
                  onClick={() => setReportType(t.id)}
                  className={`st-reports-template-card group flex w-full items-center gap-3.5 rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[#B83F59]/65 bg-[#FFF4F1] shadow-[0_6px_18px_rgba(184,63,89,0.1)]'
                      : 'border-[#E3A7AF]/55 bg-[#FFFEFD] hover:border-[#B83F59]/40 hover:bg-[#FFF9F7]'
                  }`}
                >
                  <TemplateThumbnailSvg templateId={t.id} active={active} locked={locked} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif text-[14px] font-semibold leading-snug text-[#452637]">
                        {t.label}
                      </span>
                      {locked && (
                        <Lock
                          className="h-3.5 w-3.5 shrink-0 text-[#B45309]"
                          title="Additional field survey required"
                        />
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[#6E4458]">
                      {t.description}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2 text-[10.5px] font-medium text-[#9A687A]">
                      <span>{t.coverStyle === 'full' ? 'Full cover + contents' : 'Compact brief'}</span>
                      <span>·</span>
                      <span>
                        {locked ? 'Survey data required' : `${t.defaultSections.length} sections`}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (categoryId === 'scope') {
      return (
        <div className="space-y-5">
          <div>
            <label
              htmlFor="studio-corridor-select"
              className="block text-[11.5px] font-semibold text-[#6E4458] mb-1.5"
            >
              Active Highway Corridor
            </label>
            <select
              id="studio-corridor-select"
              value={activeCorridorId || corridor.id}
              onChange={(e) => selectCorridor(e.target.value)}
              className="w-full rounded-xl border border-[#E3A7AF]/80 bg-[#FFF9F7] px-3 py-2.5 text-[13px] font-semibold text-[#452637] focus:border-[#B83F59] focus:outline-none"
            >
              {corridors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[#6E4458]">
              <span>
                <strong className="font-mono text-[#452637]">{scopedSummary.includedCount}</strong> /{' '}
                {scopedSummary.totalCorridorSegments} segments
              </span>
              <span>·</span>
              <span className="font-mono">{corridor.lengthKm} km</span>
              <span>·</span>
              <span>{corridor.district || 'Tamil Nadu'}</span>
            </div>
          </div>

          {!isSpecialised && (
            <>
              <div className="border-t border-[#E3A7AF]/45 pt-4">
                <div className="text-[11.5px] font-semibold text-[#6E4458] mb-2">
                  Risk Classifications Included
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {RISK_CATEGORIES.map((cat) => {
                    const checked = reports.riskCategories.includes(cat);
                    const meta = DECISION_META[cat];
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleReportRiskCategory(cat)}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[12px] font-semibold transition-colors cursor-pointer ${
                          checked
                            ? 'border-[#B83F59]/50 bg-[#FFF2EE] text-[#452637]'
                            : 'border-[#E3A7AF]/50 bg-[#FFFEFD] text-[#9A687A] hover:text-[#452637]'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: meta?.color || '#0D9488',
                            opacity: checked ? 1 : 0.3,
                          }}
                        />
                        <span className="truncate">{meta?.label || cat}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[#E3A7AF]/45 pt-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11.5px] font-semibold text-[#6E4458]">
                    Filter Specific Segments
                  </span>
                  {reports.selectedSegmentIds.length > 0 && (
                    <button
                      type="button"
                      onClick={clearReportSelectedSegments}
                      className="text-[11.5px] font-semibold text-[#B83F59] hover:underline cursor-pointer"
                    >
                      Clear ({reports.selectedSegmentIds.length})
                    </button>
                  )}
                </div>
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A687A]" />
                  <input
                    type="text"
                    value={segmentQuery}
                    onChange={(e) => setSegmentQuery(e.target.value)}
                    placeholder="Search segment # or road context…"
                    className="w-full rounded-xl border border-[#E3A7AF]/75 bg-[#FFF9F7] pl-8.5 pr-3 py-2 text-[12.5px] text-[#452637] placeholder-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto rounded-xl border border-[#E3A7AF]/55 bg-[#FFFBF9] p-1.5 space-y-0.5">
                  {filteredSegmentOptions.slice(0, 50).map((seg) => {
                    const selected = reports.selectedSegmentIds.includes(seg.id);
                    return (
                      <label
                        key={seg.id}
                        className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12px] cursor-pointer ${
                          selected
                            ? 'bg-[#FFE8E5] text-[#452637]'
                            : 'text-[#6E4458] hover:bg-[#FFF3EF]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleReportSelectedSegment(seg.id)}
                            className="h-3.5 w-3.5 accent-[#B83F59] cursor-pointer"
                          />
                          <span className="font-mono font-bold text-[#B83F59]">
                            #{seg.segmentNumber}
                          </span>
                          <span className="truncate">{seg.roadContext}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#9A687A] shrink-0">
                          {seg.startKm.toFixed(1)} km
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      );
    }

    if (categoryId === 'details') {
      return (
        <div className="space-y-4">
          {reports.reopenedNotice && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-[#B83F59]/30 bg-[#FFF2EE] px-3 py-2.5 text-[12px] text-[#B83F59]">
              <span>{reports.reopenedNotice}</span>
              <button
                type="button"
                onClick={() => updateReportConfig({ reopenedNotice: null })}
                aria-label="Dismiss reopened notice"
                className="shrink-0 text-[#B83F59] hover:text-[#452637] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isSpecialised ? (
            <div className="rounded-xl border border-[#D4A373]/55 bg-[#FFF9EC] p-3.5 text-[12px] leading-relaxed text-[#6E4458]">
              Document details become editable once a standard template is selected or verified backend survey datasets are connected.
            </div>
          ) : (
            <>
              <div>
                <label
                  htmlFor="report-title-input"
                  className="block text-[11.5px] font-semibold text-[#6E4458] mb-1.5"
                >
                  Document Title
                </label>
                <input
                  id="report-title-input"
                  type="text"
                  value={reports.title}
                  onChange={(e) => updateReportConfig({ title: e.target.value })}
                  placeholder={`${corridor.code} ${template.label}`}
                  className="w-full rounded-xl border border-[#E3A7AF]/80 bg-[#FFF9F7] px-3 py-2.5 text-[13px] text-[#452637] placeholder-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="report-preparedby-input"
                  className="block text-[11.5px] font-semibold text-[#6E4458] mb-1.5"
                >
                  Prepared By
                </label>
                <input
                  id="report-preparedby-input"
                  type="text"
                  value={reports.preparedBy}
                  onChange={(e) => updateReportConfig({ preparedBy: e.target.value })}
                  placeholder="Engineer / Safety Reviewer name"
                  className="w-full rounded-xl border border-[#E3A7AF]/80 bg-[#FFF9F7] px-3 py-2.5 text-[13px] text-[#452637] placeholder-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="report-org-input"
                  className="block text-[11.5px] font-semibold text-[#6E4458] mb-1.5"
                >
                  Organisation / Authority
                </label>
                <input
                  id="report-org-input"
                  type="text"
                  value={reports.organisation}
                  onChange={(e) => updateReportConfig({ organisation: e.target.value })}
                  placeholder="Optional highway authority or firm"
                  className="w-full rounded-xl border border-[#E3A7AF]/80 bg-[#FFF9F7] px-3 py-2.5 text-[13px] text-[#452637] placeholder-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                />
              </div>
              <div className="pt-2 border-t border-[#E3A7AF]/45 flex items-center justify-between">
                <span className="text-[11.5px] text-[#9A687A]">
                  Updates apply live without resetting your page position.
                </span>
                <button
                  type="button"
                  onClick={resetReportConfiguration}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-[#B83F59] hover:bg-[#FFF2EE] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset defaults</span>
                </button>
              </div>
            </>
          )}
        </div>
      );
    }

    if (categoryId === 'sections') {
      if (isSpecialised || reports.sections.length === 0) {
        return (
          <div className="rounded-xl border border-[#D4A373]/55 bg-[#FFF9EC] p-3.5 text-[12px] leading-relaxed text-[#6E4458]">
            Section ordering is unavailable for locked Specialised reports until backend survey modules are populated.
          </div>
        );
      }
      return (
        <div className="space-y-3">
          <p className="text-[12px] leading-relaxed text-[#6E4458]">
            Toggle or reorder dossier chapters. Numbering and the Table of Contents recalculate automatically.
          </p>
          <div className="space-y-1.5">
            {reports.sections.map((sec, idx) => (
              <div
                key={sec.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E3A7AF]/50 bg-[#FFFBF9] px-3 py-2.5"
              >
                <label className="flex min-w-0 flex-1 items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sec.enabled}
                    onChange={() => toggleReportSection(sec.id)}
                    className="h-4 w-4 shrink-0 rounded accent-[#B83F59] cursor-pointer"
                  />
                  <span className="font-mono text-[11px] font-semibold text-[#B83F59] tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span
                    className={`truncate text-[12.5px] font-medium ${
                      sec.enabled ? 'text-[#452637]' : 'text-[#9A687A] line-through'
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
                    className="rounded-lg p-1 text-[#6E4458] hover:bg-[#FFE8E5] hover:text-[#452637] disabled:opacity-25 cursor-pointer"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === reports.sections.length - 1}
                    onClick={() => moveReportSection(sec.id, 'down')}
                    aria-label={`Move ${sec.label} down`}
                    className="rounded-lg p-1 text-[#6E4458] hover:bg-[#FFE8E5] hover:text-[#452637] disabled:opacity-25 cursor-pointer"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    // 'export' options & provenance
    return (
      <div className="space-y-5">
        {!isSpecialised && (
          <div className="space-y-2.5">
            <div className="text-[11.5px] font-semibold text-[#6E4458]">
              Visuals &amp; Page Layout
            </div>
            {[
              { key: 'includeGeoIllustrations', label: 'Vector highway route map' },
              { key: 'includeCharts', label: 'Speed & risk profile charts' },
              { key: 'includeSegmentTables', label: 'Segment inventory tables' },
              { key: 'landscapeWideTables', label: 'Landscape orientation (wide PDFs)' },
            ].map((opt) => (
              <label
                key={opt.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#E3A7AF]/45 bg-[#FFFBF9] px-3 py-2 text-[12.5px] text-[#452637] cursor-pointer"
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
        )}

        <div className="border-t border-[#E3A7AF]/45 pt-4 space-y-2.5">
          <div className="text-[11.5px] font-semibold text-[#6E4458]">
            Alternative Formats
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={isSpecialised}
              onClick={handlePrintFallback}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E3A7AF]/75 bg-[#FFFEFD] px-2.5 py-2 text-[12px] font-semibold text-[#452637] hover:border-[#B83F59]/60 hover:bg-[#FFF5F2] disabled:opacity-35 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 text-[#6E4458]" />
              <span>Print</span>
            </button>
            <button
              type="button"
              disabled={includedSegments.length === 0}
              onClick={handleDownloadCsv}
              data-sparkle-variant="reports"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E3A7AF]/75 bg-[#FFFEFD] px-2.5 py-2 text-[12px] font-semibold text-[#452637] hover:border-[#B83F59]/60 hover:bg-[#FFF5F2] disabled:opacity-35 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#6E4458]" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              disabled={includedSegments.length === 0}
              onClick={handleDownloadGeoJson}
              data-sparkle-variant="reports"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E3A7AF]/75 bg-[#FFFEFD] px-2.5 py-2 text-[12px] font-semibold text-[#452637] hover:border-[#B83F59]/60 hover:bg-[#FFF5F2] disabled:opacity-35 cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5 text-[#6E4458]" />
              <span>GeoJSON</span>
            </button>
          </div>
        </div>

        {/* Honest Provenance & Evidence Summary */}
        <div className="border-t border-[#E3A7AF]/45 pt-4 space-y-2.5">
          <div className="rounded-xl border border-[#D4A373]/55 bg-[#FFF9EC] p-3 text-[11.5px] leading-relaxed text-[#6E4458]">
            <div className="flex items-center gap-1.5 font-semibold text-[#9A5209] mb-1">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{PRELIMINARY_BANNER_TEXT}</span>
            </div>
            <p>
              {verificationSegments.length} segments currently require field verification ({scopedSummary.missingPostedCount} unverified posted limits). SignAudit, lighting, and crash records remain disconnected in demonstration mode.
            </p>
          </div>

          <button
            type="button"
            onClick={handleBackendExportCheck}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#E3A7AF]/70 bg-[#FFF9F7] px-3 py-2 text-[12px] font-semibold text-[#6E4458] hover:border-[#B83F59]/50 hover:text-[#452637] cursor-pointer"
          >
            <Server className="h-3.5 w-3.5" />
            <span>Check Server Archive Export</span>
          </button>

          {backendError && (
            <div className="rounded-xl border border-[#D4A373]/60 bg-[#FFF9EC] px-3 py-2 text-[11.5px] text-[#9A5209]">
              {backendError}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      className="st-reports-drafting-surface relative flex h-full w-full overflow-hidden"
    >
      {/* 1. DOMINANT CENTERED A4 DOSSIER PREVIEW CANVAS */}
      <div className="flex-1 min-w-0 h-full">
        <ReportA4Preview
          reportContext={reportContext}
          config={reports}
          previewResetKey={previewResetKey}
          zoomPct={reports.zoomPct}
          fitWidth={reports.fitWidth}
          fullscreenPreview={reports.fullscreenPreview}
          generatingPdf={generatingPdf}
          lastHighlightedSectionId={reports.lastHighlightedSectionId}
          onZoomChange={(val) => updateReportConfig({ zoomPct: val, fitWidth: false })}
          onSetFitWidth={(next) => updateReportConfig({ fitWidth: next })}
          onToggleFullscreen={() =>
            updateReportConfig({ fullscreenPreview: !reports.fullscreenPreview })
          }
          onOpenMobileConfig={() => setMobileSheetOpen(true)}
          onDownloadPdf={handleDownloadPdf}
        />
      </div>

      {/* 2. COMPACT DRAGGABLE FLOATING DOCUMENT TOOLKIT (Desktop >= lg) */}
      {!reports.fullscreenPreview && (
        <aside
          ref={toolkitRef}
          aria-label="Document Toolkit"
          style={{
            left: `${toolkitPos.x}px`,
            top: `${toolkitPos.y}px`,
            width: toolkitCollapsed ? '216px' : `${TOOLKIT_WIDTH}px`,
          }}
          className="hidden lg:flex fixed-within absolute z-30 flex-col rounded-2xl border border-[#E3A7AF]/80 bg-[#FFFEFD]/95 shadow-[0_14px_34px_rgba(69,38,55,0.12)] backdrop-blur-md transition-[width] duration-200"
        >
          {/* Draggable Toolkit Header */}
          <div
            data-panel-drag-handle="true"
            onPointerDown={handleToolkitDragStart}
            className={`flex items-center justify-between gap-2 border-b border-[#E3A7AF]/50 px-3.5 py-2.5 select-none ${
              isDraggingToolkit ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#9A687A]" />
              <span className="font-serif text-[13.5px] font-semibold text-[#452637] truncate">
                Document Toolkit
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setToolkitCollapsed((c) => {
                  if (!c) setActiveSheet(null);
                  return !c;
                });
              }}
              aria-label={toolkitCollapsed ? 'Expand Document Toolkit' : 'Collapse Document Toolkit'}
              title={toolkitCollapsed ? 'Expand Toolkit' : 'Collapse Toolkit'}
              className="rounded-lg p-1 text-[#6E4458] hover:bg-[#FFF2EE] hover:text-[#452637] cursor-pointer"
            >
              {toolkitCollapsed ? (
                <Maximize2 className="h-3.5 w-3.5" />
              ) : (
                <Minimize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* 5 Clean Category Rows */}
          {!toolkitCollapsed && (
            <div className="p-2 space-y-0.5">
              {TOOLKIT_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const isOpen = activeSheet === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-toolkit-category={cat.id}
                    data-sparkle-variant="subtle"
                    onClick={() => setActiveSheet((prev) => (prev === cat.id ? null : cat.id))}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 text-left transition-colors cursor-pointer ${
                      isOpen
                        ? 'bg-[#FFE8E5] text-[#452637]'
                        : 'text-[#452637] hover:bg-[#FFF6F4]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                          isOpen
                            ? 'border-[#B83F59]/45 bg-[#FFFEFD] text-[#B83F59]'
                            : 'border-[#E3A7AF]/55 bg-[#FFF9F7] text-[#6E4458]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold leading-tight text-[#452637]">
                          {cat.label}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[#6E4458]">
                          {categorySummaries[cat.id]}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                        isOpen ? 'translate-x-0.5 text-[#B83F59]' : 'text-[#9A687A]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Single Primary Export CTA + Brief Status Feedback */}
          <div className="border-t border-[#E3A7AF]/50 p-2.5 space-y-2">
            <AnimatePresence>
              {exportStatus && !toolkitCollapsed && (
                <motion.div
                  key={exportStatus.text}
                  initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.2 }}
                  className={`flex items-start gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] leading-snug ${
                    exportStatus.tone === 'success'
                      ? 'border-[#D4A373]/60 bg-[#FFF9EC] text-[#452637]'
                      : exportStatus.tone === 'error'
                        ? 'border-[#E11D48]/35 bg-[#FFF1F3] text-[#B83F59]'
                        : 'border-[#E3A7AF]/55 bg-[#FFF9F7] text-[#6E4458]'
                  }`}
                >
                  {exportStatus.tone === 'success' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#0D9488]" />
                  ) : (
                    <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#B83F59]" />
                  )}
                  <span className="min-w-0 break-words">{exportStatus.text}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="button"
              data-studio-export-pdf="true"
              data-sparkle-variant="reports"
              disabled={isSpecialised || generatingPdf || includedSegments.length === 0}
              onClick={handleDownloadPdf}
              className="group flex w-full items-center justify-center gap-2 rounded-xl bg-[#B83F59] px-3.5 py-2.5 text-[12.5px] font-bold text-[#FFFDF9] shadow-[0_8px_18px_rgba(184,63,89,0.22)] transition-all hover:bg-[#9E324A] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <DownloadTrayGlyph className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {isSpecialised
                  ? 'Survey data required'
                  : generatingPdf
                    ? 'Generating PDF…'
                    : 'Export A4 PDF'}
              </span>
            </button>
          </div>
        </aside>
      )}

      {/* 3. SPACIOUS SEPARATE CONTEXTUAL DETAIL SHEET (Desktop >= lg, ONE open at a time) */}
      <AnimatePresence>
        {activeSheet && !reports.fullscreenPreview && !toolkitCollapsed && (
          <motion.section
            ref={sheetRef}
            key={activeSheet}
            role="dialog"
            aria-label={TOOLKIT_CATEGORIES.find((c) => c.id === activeSheet)?.label || 'Document Setting'}
            initial={reducedMotion ? false : { opacity: 0, x: -10, scale: 0.985 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -8, scale: 0.985 }}
            transition={{ duration: reducedMotion ? 0 : 0.2, ease: MOTION_EASE.gentle }}
            style={{
              left: `${sheetPosition.x}px`,
              top: `${sheetPosition.y}px`,
              width: `${sheetPosition.width}px`,
              maxHeight: `${sheetPosition.maxHeight}px`,
            }}
            className="hidden lg:flex absolute z-30 flex-col overflow-hidden rounded-2xl border border-[#E3A7AF]/85 bg-[#FFFEFD]/98 shadow-[0_18px_48px_rgba(69,38,55,0.16)] backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-b border-[#E3A7AF]/55 px-4 py-3 shrink-0">
              <h2 className="font-serif text-[15px] font-semibold text-[#452637]">
                {TOOLKIT_CATEGORIES.find((c) => c.id === activeSheet)?.label}
              </h2>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="Close panel"
                className="rounded-lg p-1 text-[#6E4458] hover:bg-[#FFF2EE] hover:text-[#452637] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4">
              {renderSheetBody(activeSheet)}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* 4. MOBILE & TABLET FLOATING TOOLKIT TRIGGER + BOTTOM SHEET (<lg) */}
      {!reports.fullscreenPreview && (
        <button
          type="button"
          onClick={() => setMobileSheetOpen(true)}
          className="lg:hidden fixed bottom-[70px] left-4 z-30 inline-flex items-center gap-2 rounded-full border border-[#E3A7AF]/85 bg-[#FFFEFD]/96 px-4 py-2.5 text-[12.5px] font-semibold text-[#452637] shadow-[0_10px_24px_rgba(69,38,55,0.16)] backdrop-blur-md cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#B83F59]" />
          <span>Toolkit</span>
        </button>
      )}

      <AnimatePresence>
        {mobileSheetOpen && !reports.fullscreenPreview && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
            onClick={() => setMobileSheetOpen(false)}
            className="fixed inset-0 z-50 flex flex-col justify-end bg-[#452637]/30 backdrop-blur-[2px] lg:hidden"
          >
            <motion.div
              initial={reducedMotion ? false : { y: 40, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { y: 40, opacity: 0 }}
              transition={{ duration: reducedMotion ? 0 : 0.24, ease: MOTION_EASE.gentle }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-[80dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[#E3A7AF]/80 bg-[#FFFEFD] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#E3A7AF]/55 px-4 py-3 shrink-0">
                <span className="font-serif text-[15px] font-semibold text-[#452637]">
                  Document Toolkit
                </span>
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="Close toolkit"
                  className="rounded-lg p-1.5 text-[#6E4458] hover:bg-[#FFF2EE] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex gap-1 overflow-x-auto border-b border-[#E3A7AF]/45 px-3 py-2 no-scrollbar shrink-0">
                {TOOLKIT_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setMobileCategory(cat.id)}
                    className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-[12px] font-semibold cursor-pointer ${
                      mobileCategory === cat.id
                        ? 'bg-[#FFE8E5] text-[#B83F59]'
                        : 'text-[#6E4458]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-4">
                {renderSheetBody(mobileCategory)}
              </div>
              <div className="border-t border-[#E3A7AF]/55 bg-[#FFF9F7] px-4 py-3 shrink-0">
                <button
                  type="button"
                  disabled={isSpecialised || generatingPdf || includedSegments.length === 0}
                  onClick={handleDownloadPdf}
                  data-sparkle-variant="reports"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#B83F59] px-4 py-2.5 text-[13px] font-bold text-[#FFFDF9] disabled:opacity-45 cursor-pointer"
                >
                  <DownloadTrayGlyph className="h-4 w-4" />
                  <span>{generatingPdf ? 'Generating PDF…' : 'Export A4 PDF'}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
