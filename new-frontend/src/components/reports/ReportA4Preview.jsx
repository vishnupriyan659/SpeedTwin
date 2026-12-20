import React, { useMemo, useRef, useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Lock,
  FileWarning,
  PanelLeft,
  Info,
  FileDown,
  Scan,
  SlidersHorizontal,
} from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { EXACT_EMPTY_MESSAGES } from '../../adapters/analyticsAdapter.js';
import {
  PRELIMINARY_BANNER_TEXT,
  REPORTS_DATA_MODES,
  SPECIALISED_REPORT_TEMPLATES,
  formatINR,
  formatINRCompact,
  INTERVENTION_CATEGORY_MAP,
} from '../../adapters/reportsAdapter.js';
import { MOTION_DURATION, MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import {
  CorridorRouteSvg,
  SpeedProfileSvg,
  MiniBarChartSvg,
} from './ReportVectorVisuals.jsx';

const RISK_BADGE_STYLE = {
  PRIORITY_REVIEW: 'bg-rose-50 text-rose-800 border-rose-200',
  VERIFY_FIRST: 'bg-amber-50 text-amber-800 border-amber-200',
  MONITOR: 'bg-teal-50 text-teal-800 border-teal-200',
  CANNOT_ASSESS: 'bg-slate-100 text-slate-700 border-slate-300',
};

const RISK_COLORS = {
  PRIORITY_REVIEW: '#E11D48',
  VERIFY_FIRST: '#D97706',
  MONITOR: '#0D9488',
  CANNOT_ASSESS: '#64748B',
};

// Estimated relative visual weight of each section to produce well-balanced A4 pages
const SECTION_WEIGHT = {
  corridor_overview: 0.42,
  geographical_route: 0.52,
  risk_summary: 0.62,
  speed_summary: 0.55,
  speed_differentials: 0.42,
  speed_transitions: 0.48,
  safety_zones: 0.46,
  segment_inventory: 1.0,
  evidence_gaps: 0.44,
  field_checklist: 1.0,
  budget_summary: 0.56,
  intervention_register: 0.72,
  uncertainty_analysis: 0.46,
  validation_status: 0.44,
  limitations: 0.34,
};

function ScaledA4Sheet({ scale, minHeight, outerRef, reducedMotion, children }) {
  const innerRef = useRef(null);
  const [naturalHeight, setNaturalHeight] = useState(minHeight);

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return undefined;
    let rafId = 0;
    const sync = () => {
      const h = Math.round(el.offsetHeight);
      if (h > 0) {
        setNaturalHeight((prev) => (prev === h ? prev : h));
      }
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        sync();
      });
    });
    ro.observe(el);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [minHeight]);

  return (
    <div
      ref={outerRef}
      style={{
        width: `${Math.round(794 * scale)}px`,
        height: `${Math.ceil(naturalHeight * scale)}px`,
      }}
      className="relative shrink-0"
    >
      <div
        ref={innerRef}
        style={{
          width: '794px',
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
        className={reducedMotion ? '' : 'transition-transform duration-200 ease-out'}
      >
        {children}
      </div>
    </div>
  );
}

export default function ReportA4Preview({
  reportContext,
  config,
  previewResetKey,
  zoomPct,
  fitWidth,
  fullscreenPreview,
  sidebarCollapsed,
  inspectorOpen,
  generatingPdf,
  lastHighlightedSectionId,
  onZoomChange,
  onToggleFitWidth,
  onToggleFullscreen,
  onToggleSidebar,
  onOpenMobileConfig,
  onToggleInspector,
  onDownloadPdf,
}) {
  const reducedMotion = useReducedMotionPref();
  const scrollContainerRef = useRef(null);
  const pageRefs = useRef([]);
  const [containerWidth, setContainerWidth] = useState(920);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTocSectionId, setActiveTocSectionId] = useState(null);
  const [flashSectionId, setFlashSectionId] = useState(null);

  const {
    corridor,
    analytics,
    includedSegments,
    verificationSegments,
    scopedSummary,
    strategySnapshot,
    template,
    mode,
  } = reportContext;

  const isPreview = mode === REPORTS_DATA_MODES.PREVIEW;
  const isSpecialised = template.id === 'specialised';
  const enabledSections = useMemo(
    () => (config.sections || []).filter((s) => s.enabled),
    [config.sections]
  );

  // Measure available workspace width so the A4 document stays centered and dominant
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let rafId = 0;
    const ro = new ResizeObserver((entries) => {
      const rawW = entries[0]?.contentRect?.width;
      if (!rawW) return;
      const w = Math.round(rawW);
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        setContainerWidth((prev) => (Math.abs(prev - w) >= 1 ? w : prev));
      });
    });
    ro.observe(el);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // CRITICAL: Reset scroll position, page indicator, and TOC highlight ONLY when switching
  // templates, corridors, or reopening a different report from history — never on title/config edits.
  useLayoutEffect(() => {
    pageRefs.current = [];
    setCurrentPage(1);
    setActiveTocSectionId(null);

    const resetScrollTop = () => {
      const el = scrollContainerRef.current;
      if (el) {
        el.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        el.scrollTop = 0;
      }
    };

    resetScrollTop();
    // Perform again after new document layout & AnimatePresence exit/enter commit
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      resetScrollTop();
      raf2 = requestAnimationFrame(resetScrollTop);
    });
    const postTransitionTimer1 = setTimeout(resetScrollTop, reducedMotion ? 20 : 210);
    const postTransitionTimer2 = setTimeout(resetScrollTop, reducedMotion ? 40 : 320);

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      clearTimeout(postTransitionTimer1);
      clearTimeout(postTransitionTimer2);
    };
  }, [previewResetKey, reducedMotion]);

  // Brief mint highlight when toggling or reordering an individual section (without resetting scroll)
  useEffect(() => {
    if (!lastHighlightedSectionId) return undefined;
    setFlashSectionId(lastHighlightedSectionId);
    const t = setTimeout(() => setFlashSectionId(null), 1200);
    return () => clearTimeout(t);
  }, [lastHighlightedSectionId, config.sections]);

  const effectiveScale = useMemo(() => {
    const a4Px = 794;
    if (fitWidth) {
      // Comfortable surrounding margins on large screens, full readable width on mobile
      const horizontalGutter = containerWidth < 640 ? 24 : 72;
      const avail = Math.max(296, containerWidth - horizontalGutter);
      return Math.min(1.06, Math.max(0.38, avail / a4Px));
    }
    return Math.min(1.4, Math.max(0.5, (zoomPct || 95) / 100));
  }, [fitWidth, containerWidth, zoomPct]);

  const reportTitle = (config.title || '').trim() || `${corridor.code} ${template.label}`;
  const generatedLabel = useMemo(
    () =>
      new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    []
  );

  const draftSegmentIds = useMemo(
    () => new Set((strategySnapshot?.corridorDrafts || []).map((d) => d.segmentId)),
    [strategySnapshot]
  );

  // Smart balanced A4 pagination: integrates TOC cleanly on full cover page and packs
  // body sections by estimated weight to prevent awkward empty gaps or split visuals.
  const pages = useMemo(() => {
    if (isSpecialised) {
      return [{ id: 'specialised_unavailable', kind: 'specialised' }];
    }

    const list = [];
    let bodySections = enabledSections;

    if (template.coverStyle === 'full') {
      list.push({ id: 'cover_page', kind: 'cover' });
    } else {
      // Compact executive / field reports start content right below the header on Page 1
      const page1Sections = [];
      let w = 0.28; // compact cover header weight
      let cut = 0;
      for (let i = 0; i < enabledSections.length; i += 1) {
        const sec = enabledSections[i];
        const sw = SECTION_WEIGHT[sec.id] ?? 0.45;
        if (page1Sections.length > 0 && w + sw > 1.02) break;
        page1Sections.push(sec);
        w += sw;
        cut = i + 1;
        if (sw >= 0.9) break;
      }
      list.push({ id: 'compact_first', kind: 'compact_first', sections: page1Sections });
      bodySections = enabledSections.slice(cut);
    }

    // Pack remaining sections cleanly onto A4 sheets without unnecessary page breaks
    let bucket = [];
    let bucketWeight = 0;
    bodySections.forEach((sec) => {
      const sw = SECTION_WEIGHT[sec.id] ?? 0.45;
      if (sw >= 0.95) {
        if (bucket.length > 0) {
          list.push({ id: `sheet-${list.length}`, kind: 'sections', sections: bucket });
          bucket = [];
          bucketWeight = 0;
        }
        list.push({ id: `sheet-${sec.id}`, kind: 'sections', sections: [sec] });
      } else if (bucket.length > 0 && bucketWeight + sw > 1.04) {
        list.push({ id: `sheet-${list.length}`, kind: 'sections', sections: bucket });
        bucket = [sec];
        bucketWeight = sw;
      } else {
        bucket.push(sec);
        bucketWeight += sw;
      }
    });
    if (bucket.length > 0) {
      list.push({ id: `sheet-${list.length}`, kind: 'sections', sections: bucket });
    }

    return list;
  }, [isSpecialised, template.coverStyle, enabledSections]);

  const totalPages = pages.length;

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const scrollToPage = useCallback(
    (pageNum) => {
      const clamped = Math.max(1, Math.min(totalPages, pageNum));
      setCurrentPage(clamped);
      const target = pageRefs.current[clamped - 1];
      if (target) {
        target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      }
    },
    [totalPages, reducedMotion]
  );

  const scrollToSection = useCallback(
    (sectionId) => {
      setActiveTocSectionId(sectionId);
      const el = scrollContainerRef.current?.querySelector(`[data-report-section="${sectionId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
        setFlashSectionId(sectionId);
        setTimeout(() => setFlashSectionId(null), 1200);
      }
    },
    [reducedMotion]
  );

  const handleScroll = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    if (container.scrollTop <= 16) {
      setCurrentPage(1);
      return;
    }
    const containerTop = container.getBoundingClientRect().top;
    let bestPage = 1;
    let bestDist = Infinity;
    pageRefs.current.forEach((node, idx) => {
      if (!node) return;
      const dist = Math.abs(node.getBoundingClientRect().top - containerTop - 32);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = idx + 1;
      }
    });
    setCurrentPage(bestPage);
  }, []);

  const renderSectionContent = (sec, indexNumber) => {
    const numStr = String(indexNumber).padStart(2, '0');
    const isFlashed = flashSectionId === sec.id;

    return (
      <section
        key={sec.id}
        data-report-section={sec.id}
        className={`mb-6 last:mb-0 break-inside-avoid rounded-md transition-all duration-300 ${
          isFlashed ? 'ring-2 ring-[#14B8A6] bg-teal-50/40 p-2.5 -mx-2.5' : ''
        }`}
      >
        <div className="flex items-baseline gap-2.5 border-b border-slate-200 pb-1.5 mb-3">
          <span className="font-mono text-xs font-bold text-[#0F766E]">{numStr}</span>
          <h3 className="text-[14.5px] font-bold tracking-tight text-[#0B2230]">{sec.label}</h3>
        </div>

        {/* 1. CORRIDOR OVERVIEW */}
        {sec.id === 'corridor_overview' && (
          <div className="space-y-3">
            <p className="text-[11.5px] leading-relaxed text-slate-700">
              This document summarises available road safety screening records for{' '}
              <strong className="text-[#0B2230]">
                {corridor.code} ({corridor.name})
              </strong>{' '}
              in {corridor.district || 'Tamil Nadu'}. Scope covers{' '}
              <strong className="text-[#0B2230]">
                {scopedSummary.includedCount} of {scopedSummary.totalCorridorSegments}
              </strong>{' '}
              geographical corridor segments across {corridor.lengthKm} km.{' '}
              {isPreview
                ? 'All figures reflect preliminary screening records pending physical field verification.'
                : 'Figures reflect verified corridor assessment records.'}
            </p>

            <div className="grid grid-cols-4 gap-2.5">
              {[
                {
                  label: 'Included Segments',
                  value: `${scopedSummary.includedCount} / ${scopedSummary.totalCorridorSegments}`,
                  sub: `${corridor.lengthKm} km highway`,
                },
                {
                  label: 'Priority Review',
                  value: `${scopedSummary.decisionCounts.PRIORITY_REVIEW}`,
                  sub: `${scopedSummary.decisionCounts.VERIFY_FIRST} verify first`,
                },
                {
                  label: 'Mean Operating Speed',
                  value:
                    scopedSummary.avgOperatingSpeedKmh !== null
                      ? `${scopedSummary.avgOperatingSpeedKmh} km/h`
                      : 'Unavailable',
                  sub: `n = ${scopedSummary.operatingSampleCount} segments`,
                },
                {
                  label: 'Evidence Completeness',
                  value:
                    scopedSummary.avgEvidencePct !== null
                      ? `${scopedSummary.avgEvidencePct}%`
                      : 'Unavailable',
                  sub: `${scopedSummary.missingPostedCount} unverified limits`,
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-md border border-slate-200 bg-[#F8FAFC] px-3 py-2.5"
                >
                  <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                    {kpi.label}
                  </div>
                  <div className="mt-1 font-mono text-[15px] font-bold text-[#0B2230]">
                    {kpi.value}
                  </div>
                  <div className="mt-0.5 text-[9.5px] text-slate-500">{kpi.sub}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. GEOGRAPHICAL ROUTE */}
        {sec.id === 'geographical_route' && (
          <div className="space-y-2.5">
            {config.includeGeoIllustrations ? (
              <CorridorRouteSvg
                corridor={corridor}
                allSegments={analytics.segments}
                includedSegments={includedSegments}
                highlightedSegmentIds={
                  template.id === 'intervention_budget' && draftSegmentIds.size > 0
                    ? draftSegmentIds
                    : null
                }
              />
            ) : (
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-[11px] text-slate-500">
                Geographical route illustration disabled in Export Settings.
              </div>
            )}
            <p className="text-[11px] leading-relaxed text-slate-600">
              Highway alignment derives from OpenStreetMap corridor geometry sliced into ~100 m
              assessment segments. Coloured segments represent the active scope (
              {scopedSummary.includedCount} included); excluded segments appear in muted grey.
            </p>
          </div>
        )}

        {/* 3. RISK SUMMARY */}
        {sec.id === 'risk_summary' && (
          <div className="space-y-3">
            {config.includeCharts && (
              <MiniBarChartSvg
                title="Risk Classification Breakdown (Included Segments)"
                subtitle={`n = ${scopedSummary.includedCount} segments`}
                items={['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'].map((key) => ({
                  id: key,
                  label: DECISION_META[key]?.label || key,
                  value: scopedSummary.decisionCounts[key] || 0,
                  color: RISK_COLORS[key],
                  displayValue: `${scopedSummary.decisionCounts[key] || 0} segs`,
                }))}
              />
            )}

            <div className="overflow-hidden rounded-md border border-slate-200">
              <table className="w-full border-collapse text-left text-[10.5px]">
                <thead>
                  <tr className="bg-[#0B2230] text-white">
                    <th className="px-2.5 py-1.5 font-semibold">Top Priority Locations</th>
                    <th className="px-2.5 py-1.5 font-semibold">Chainage</th>
                    <th className="px-2.5 py-1.5 font-semibold">Road Context</th>
                    <th className="px-2.5 py-1.5 font-semibold text-right">V85 / Bench</th>
                    <th className="px-2.5 py-1.5 font-semibold text-right">Evidence</th>
                    <th className="px-2.5 py-1.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[...includedSegments]
                    .sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0))
                    .slice(0, 6)
                    .map((seg) => (
                      <tr key={seg.id} className="even:bg-slate-50/70">
                        <td className="px-2.5 py-1.5 font-mono font-bold text-[#0B2230]">
                          Seg {seg.segmentNumber}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-slate-600">
                          {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-700">{seg.roadContext}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono text-[#0B2230]">
                          {seg.operatingSpeedKmh ?? '—'} / {seg.preliminaryBenchmarkKmh ?? '—'}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono text-slate-600">
                          {seg.evidenceCompletenessPct}%
                        </td>
                        <td className="px-2.5 py-1.5">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                              RISK_BADGE_STYLE[seg.decision] || RISK_BADGE_STYLE.CANNOT_ASSESS
                            }`}
                          >
                            {DECISION_META[seg.decision]?.label || seg.decision}
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. SPEED SUMMARY */}
        {sec.id === 'speed_summary' && (
          <div className="space-y-3">
            {config.includeCharts ? (
              <SpeedProfileSvg corridor={corridor} includedSegments={includedSegments} />
            ) : (
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-[11px] text-slate-500">
                Speed profile chart disabled in Export Settings.
              </div>
            )}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                  Exceeding Benchmark
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0B2230]">
                  {scopedSummary.benchmarkExceedanceCount} / {scopedSummary.comparableBenchmarkCount}
                </div>
                <div className="text-[9.5px] text-slate-500">Preliminary engineering screening</div>
              </div>
              <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                  Mean Benchmark
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0F766E]">
                  {scopedSummary.avgBenchmarkKmh !== null
                    ? `${scopedSummary.avgBenchmarkKmh} km/h`
                    : 'Unavailable'}
                </div>
                <div className="text-[9.5px] text-slate-500">
                  n = {scopedSummary.benchmarkSampleCount} comparable segments
                </div>
              </div>
              <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                  Verified Posted Limit
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0B2230]">
                  {scopedSummary.verifiedPostedCount} / {scopedSummary.includedCount}
                </div>
                <div className="text-[9.5px] text-slate-500">
                  {scopedSummary.missingPostedCount} segments unverified
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 5. SPEED DIFFERENTIALS */}
        {sec.id === 'speed_differentials' && (
          <div className="space-y-3">
            {config.includeCharts && (
              <MiniBarChartSvg
                title="Operating Speed minus Preliminary Benchmark Distribution"
                subtitle="Corridor differential bands"
                items={(analytics.diffBuckets || []).map((b) => ({
                  id: `${b.label}-${b.range}`,
                  label: `${b.label} (${b.range})`,
                  value: b.count,
                  color:
                    b.tone === 'normal' ? '#0F766E' : b.tone === 'muted' ? '#64748B' : '#E11D48',
                  displayValue: `${b.count} segs`,
                }))}
              />
            )}
            <p className="text-[11px] leading-relaxed text-slate-600">
              Positive differentials indicate operating speeds above the preliminary engineering
              benchmark. Where statutory posted signs are unverified, differentials guide screening
              and field survey priority only.
            </p>
          </div>
        )}

        {/* 6. SPEED TRANSITIONS */}
        {sec.id === 'speed_transitions' && (
          <div className="space-y-2.5">
            <p className="text-[11px] leading-relaxed text-slate-700">
              Identified speed transitions where adjacent segment benchmarks shift abruptly (e.g.,
              open highway entering village/market or junction environments):
            </p>
            <div className="overflow-hidden rounded-md border border-slate-200">
              <table className="w-full border-collapse text-left text-[10.5px]">
                <thead>
                  <tr className="bg-[#0B2230] text-white">
                    <th className="px-2.5 py-1.5 font-semibold">Transition</th>
                    <th className="px-2.5 py-1.5 font-semibold">Chainage</th>
                    <th className="px-2.5 py-1.5 font-semibold">Bench Delta</th>
                    <th className="px-2.5 py-1.5 font-semibold">Context Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(analytics.speedTransitions || []).length > 0 ? (
                    analytics.speedTransitions.slice(0, 8).map((tz, idx) => (
                      <tr key={`${tz.fromSegmentNumber}-${tz.toSegmentNumber}-${idx}`} className="even:bg-slate-50/70">
                        <td className="px-2.5 py-1.5 font-mono font-bold text-[#0B2230]">
                          Seg {tz.fromSegmentNumber} → {tz.toSegmentNumber}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-slate-600">
                          KM {tz.chainageKm.toFixed(2)}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[#0F766E]">
                          {tz.benchmarkDeltaKmh !== null
                            ? `${tz.benchmarkDeltaKmh > 0 ? '+' : ''}${tz.benchmarkDeltaKmh} km/h`
                            : 'Unavailable'}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-700">
                          {tz.fromContext} → {tz.toContext}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="px-3 py-3 text-center text-slate-500">
                        No abrupt benchmark transition zones recorded in current corridor data.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 7. SAFETY ZONES */}
        {sec.id === 'safety_zones' && (
          <div className="overflow-hidden rounded-md border border-slate-200">
            <table className="w-full border-collapse text-left text-[10.5px]">
              <thead>
                <tr className="bg-[#0B2230] text-white">
                  <th className="px-2.5 py-1.5 font-semibold">Safety Review Zone</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">Segments</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">Mean V85</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">Mean Benchmark</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">Exceedances</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(analytics.safetyZoneSummaries || []).length > 0 ? (
                  analytics.safetyZoneSummaries.map((z) => (
                    <tr key={z.id || z.name} className="even:bg-slate-50/70">
                      <td className="px-2.5 py-1.5 font-semibold text-[#0B2230]">{z.name}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{z.segmentCount}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">
                        {z.avgOperatingSpeedKmh !== null ? `${z.avgOperatingSpeedKmh} km/h` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-[#0F766E]">
                        {z.avgBenchmarkKmh !== null ? `${z.avgBenchmarkKmh} km/h` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-slate-700">
                        {z.exceedanceCount} / {z.segmentCount}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-3 py-3 text-center text-slate-500">
                      No dedicated safety review zones defined for this corridor.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 8. SEGMENT INVENTORY */}
        {sec.id === 'segment_inventory' && (
          <div>
            {config.includeSegmentTables ? (
              <div className="overflow-hidden rounded-md border border-slate-200">
                <table className="w-full border-collapse text-left text-[10px]">
                  <thead>
                    <tr className="bg-[#0B2230] text-white">
                      <th className="px-2 py-1.5 font-semibold">Seg</th>
                      <th className="px-2 py-1.5 font-semibold">Chainage</th>
                      <th className="px-2 py-1.5 font-semibold">Context</th>
                      <th className="px-2 py-1.5 font-semibold text-right">V85</th>
                      <th className="px-2 py-1.5 font-semibold text-right">Bench</th>
                      <th className="px-2 py-1.5 font-semibold text-right">Posted</th>
                      <th className="px-2 py-1.5 font-semibold text-right">Evid.</th>
                      <th className="px-2 py-1.5 font-semibold">Classification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {includedSegments.slice(0, 22).map((seg) => (
                      <tr key={seg.id} className="even:bg-slate-50/70">
                        <td className="px-2 py-1 font-mono font-bold text-[#0B2230]">
                          #{seg.segmentNumber}
                        </td>
                        <td className="px-2 py-1 font-mono text-slate-600">
                          {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)}
                        </td>
                        <td className="px-2 py-1 text-slate-700 truncate max-w-[130px]">
                          {seg.roadContext}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-[#0B2230]">
                          {seg.operatingSpeedKmh ?? '—'}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-[#0F766E]">
                          {seg.preliminaryBenchmarkKmh ?? '—'}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-600">
                          {seg.recordedPostedLimitKmh ?? 'Unknown'}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-600">
                          {seg.evidenceCompletenessPct}%
                        </td>
                        <td className="px-2 py-1">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[8.5px] font-semibold ${
                              RISK_BADGE_STYLE[seg.decision] || RISK_BADGE_STYLE.CANNOT_ASSESS
                            }`}
                          >
                            {DECISION_META[seg.decision]?.label || seg.decision}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {includedSegments.length > 22 && (
                  <div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[10px] text-slate-500">
                    Showing first 22 of {includedSegments.length} segments in preview. Exported
                    PDF, CSV, and GeoJSON include all {includedSegments.length} segments with
                    repeated page headers.
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-[11px] text-slate-500">
                Segment inventory tables disabled in Export Settings.
              </div>
            )}
          </div>
        )}

        {/* 9. EVIDENCE GAPS */}
        {sec.id === 'evidence_gaps' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-md border border-amber-200 bg-amber-50/70 p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-amber-800">
                  Field Verification Queue
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-amber-950">
                  {verificationSegments.length} segments
                </div>
                <div className="text-[9.5px] text-amber-800">
                  Unverified posted limit or low evidence
                </div>
              </div>
              <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                  Signage &amp; Lighting Survey
                </div>
                <div className="mt-1 text-xs font-bold text-[#0B2230]">Unavailable in Preview</div>
                <div className="text-[9.5px] text-slate-500">
                  Requires SignAudit / NightSight field capture
                </div>
              </div>
              <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                  Authorised Crash Records
                </div>
                <div className="mt-1 text-xs font-bold text-[#0B2230]">Not Connected</div>
                <div className="text-[9.5px] text-slate-500">
                  Absence of records does not imply safety
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-600">
              Evidence completeness reflects attribute coverage per segment and is strictly
              distinct from statistical prediction accuracy or statutory compliance verification.
            </p>
          </div>
        )}

        {/* 10. FIELD CHECKLIST */}
        {sec.id === 'field_checklist' && (
          <div className="space-y-2.5">
            <p className="text-[11px] text-slate-600">
              Printable blank field inspection checklist for priority verification segments. Record
              physical signage, road markings, shoulders, and pedestrian frontage observations on
              site.
            </p>
            <div className="overflow-hidden rounded-md border border-slate-300">
              <table className="w-full border-collapse text-left text-[9.8px]">
                <thead>
                  <tr className="bg-[#0B2230] text-white">
                    <th className="px-2 py-1.5 font-semibold">Segment &amp; KM</th>
                    <th className="px-2 py-1.5 font-semibold">Midpoint GPS</th>
                    <th className="px-2 py-1.5 font-semibold">Posted Limit Observed</th>
                    <th className="px-2 py-1.5 font-semibold">Signage / Markings</th>
                    <th className="px-2 py-1.5 font-semibold">Field Engineer Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {verificationSegments.slice(0, 12).map((seg) => (
                    <tr key={seg.id}>
                      <td className="px-2 py-2.5 font-mono font-bold text-[#0B2230]">
                        Seg #{seg.segmentNumber}
                        <div className="text-[8.5px] font-normal text-slate-500">
                          {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                        </div>
                      </td>
                      <td className="px-2 py-2.5 font-mono text-[9px] text-slate-600">
                        {Array.isArray(seg.gpsMid)
                          ? `${seg.gpsMid[1].toFixed(4)}, ${seg.gpsMid[0].toFixed(4)}`
                          : '—'}
                      </td>
                      <td className="px-2 py-2.5 text-slate-400">
                        [ &nbsp; ] ____ km/h &nbsp; [ &nbsp; ] None
                      </td>
                      <td className="px-2 py-2.5 text-slate-400">
                        [ &nbsp; ] Good &nbsp; [ &nbsp; ] Worn &nbsp; [ &nbsp; ] Missing
                      </td>
                      <td className="px-2 py-2.5 border-l border-slate-200 text-slate-300">
                        _______________________
                      </td>
                    </tr>
                  ))}
                  {verificationSegments.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                        No verification-required segments matched the active filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 11. BUDGET SUMMARY */}
        {sec.id === 'budget_summary' && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2.5">
              <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                  Planning Envelope
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0B2230]">
                  {formatINR(strategySnapshot.budgetINR)}
                </div>
                <div className="text-[9.5px] text-slate-500">
                  {formatINRCompact(strategySnapshot.budgetINR)}
                </div>
              </div>
              <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                  Priced Draft Total
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0F766E]">
                  {strategySnapshot.manualBudgetSummary.hasAnyPricedItem
                    ? formatINR(strategySnapshot.manualBudgetSummary.allocatedINR)
                    : 'Unpriced'}
                </div>
                <div className="text-[9.5px] text-slate-500">
                  {strategySnapshot.manualBudgetSummary.pricedCount} priced items
                </div>
              </div>
              <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                  Unpriced Drafts
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-amber-700">
                  {strategySnapshot.manualBudgetSummary.unpricedCount}
                </div>
                <div className="text-[9.5px] text-slate-500">Excluded from subtotal</div>
              </div>
              <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                  Budget Optimiser
                </div>
                <div className="mt-1 text-xs font-bold text-[#0B2230]">
                  {strategySnapshot.backendOptimisation ? 'Available' : 'Not Executed'}
                </div>
                <div className="text-[9.5px] text-slate-500">Automated allocation model</div>
              </div>
            </div>
            {config.includeCharts &&
              strategySnapshot.manualBudgetSummary.hasAnyPricedItem &&
              strategySnapshot.manualBudgetSummary.categoryBreakdown.length > 0 && (
                <MiniBarChartSvg
                  title="Draft Cost Allocation by Intervention Category (Manual Planning Assumptions)"
                  items={strategySnapshot.manualBudgetSummary.categoryBreakdown.map((c) => ({
                    id: c.categoryId,
                    label: c.label || INTERVENTION_CATEGORY_MAP[c.categoryId]?.shortLabel || c.categoryId,
                    value: c.allocatedINR,
                    color: '#0F766E',
                    displayValue: c.pricedCount > 0 ? formatINRCompact(c.allocatedINR) : 'Unpriced',
                  }))}
                />
              )}
          </div>
        )}

        {/* 12. INTERVENTION REGISTER */}
        {sec.id === 'intervention_register' && (
          <div className="overflow-hidden rounded-md border border-slate-200">
            <table className="w-full border-collapse text-left text-[10px]">
              <thead>
                <tr className="bg-[#0B2230] text-white">
                  <th className="px-2 py-1.5 font-semibold">Segment</th>
                  <th className="px-2 py-1.5 font-semibold">Category</th>
                  <th className="px-2 py-1.5 font-semibold">Proposed Measure (Draft)</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Indicative Cost</th>
                  <th className="px-2 py-1.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {strategySnapshot.corridorDrafts.length > 0 ? (
                  strategySnapshot.corridorDrafts.map((d) => (
                    <tr key={d.draftId} className="even:bg-slate-50/70">
                      <td className="px-2 py-1.5 font-mono font-bold text-[#0B2230]">
                        Seg #{d.segmentNumber}
                      </td>
                      <td className="px-2 py-1.5 text-slate-600">
                        {INTERVENTION_CATEGORY_MAP[d.categoryId]?.shortLabel || d.categoryId}
                      </td>
                      <td className="px-2 py-1.5 text-slate-800">{d.title}</td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#0B2230]">
                        {formatINR(d.indicativeCostINR, 'Unpriced')}
                      </td>
                      <td className="px-2 py-1.5 text-[9px] font-semibold text-amber-800">
                        {d.status} (Draft)
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                      No manual draft interventions currently recorded in Strategy for{' '}
                      {corridor.code}. Draft treatments in Strategy to populate this register.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 13. UNCERTAINTY ANALYSIS */}
        {sec.id === 'uncertainty_analysis' && (
          <div className="space-y-3">
            {config.includeCharts && (
              <MiniBarChartSvg
                title="Segment Preliminary Uncertainty Spread Distribution"
                subtitle={`Corridor mean ±${analytics.summary.avgUncertaintySpreadKmh ?? '—'} km/h`}
                items={analytics.validation.uncertaintyBuckets.map((b) => ({
                  id: b.label,
                  label: b.label,
                  value: b.count,
                  color: '#D97706',
                  displayValue: `${b.count} segs`,
                }))}
              />
            )}
            <p className="text-[11px] leading-relaxed text-slate-600">
              Segment uncertainty spreads reflect screening interval width due to incomplete speed
              or infrastructure observations. Wider intervals identify where field surveys will yield
              the largest certainty gains.
            </p>
          </div>
        )}

        {/* 14. VALIDATION STATUS */}
        {sec.id === 'validation_status' && (
          <div className="overflow-hidden rounded-md border border-slate-200">
            <table className="w-full border-collapse text-left text-[10.5px]">
              <thead>
                <tr className="bg-[#0B2230] text-white">
                  <th className="px-2.5 py-1.5 font-semibold">Validation Scope</th>
                  <th className="px-2.5 py-1.5 font-semibold">Current Availability</th>
                  <th className="px-2.5 py-1.5 font-semibold">Governance Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-2.5 py-2 font-semibold text-[#0B2230]">
                    System-Wide Speed Validation
                  </td>
                  <td className="px-2.5 py-2 text-amber-800">
                    {EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE}
                  </td>
                  <td className="px-2.5 py-2 text-slate-600">
                    MAE / RMSE / sample sizes are never fabricated or assigned to a single corridor.
                  </td>
                </tr>
                <tr className="bg-slate-50/70">
                  <td className="px-2.5 py-2 font-semibold text-[#0B2230]">
                    Urban Speed Validation (Chennai Pilot)
                  </td>
                  <td className="px-2.5 py-2 text-amber-800">
                    {EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE}
                  </td>
                  <td className="px-2.5 py-2 text-slate-600">
                    Urban validation datasets remain strictly separate from rural highway corridors.
                  </td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-semibold text-[#0B2230]">
                    Evidence Completeness vs Accuracy
                  </td>
                  <td className="px-2.5 py-2 font-mono text-[#0F766E]">
                    Mean {scopedSummary.avgEvidencePct ?? '—'}% completeness
                  </td>
                  <td className="px-2.5 py-2 text-slate-600">
                    {analytics.validation.completenessDisclaimer}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* 15. LIMITATIONS */}
        {sec.id === 'limitations' && (
          <ul className="space-y-1.5 text-[10.8px] leading-relaxed text-slate-700 list-disc pl-4">
            <li>
              <strong className="text-[#0B2230]">Data Provenance:</strong>{' '}
              {isPreview ? PRELIMINARY_BANNER_TEXT : 'Verified Corridor Assessment Service'}. Highway
              geometry originates from OpenStreetMap centerlines sliced into assessment segments.
            </li>
            <li>
              <strong className="text-[#0B2230]">Field Verification Requirement:</strong>{' '}
              Preliminary risk classifications, unverified posted speed limits, and missing
              infrastructure records require physical site verification prior to engineering design
              or regulatory action.
            </li>
            <li>
              <strong className="text-[#0B2230]">Non-Certification Statement:</strong> This document
              does not constitute statutory approval, legal certification, or crash prediction.
              Unavailable crash or lighting data never indicates absence of hazard.
            </li>
            <li>
              <strong className="text-[#0B2230]">Proposed Interventions:</strong> Draft treatments
              and indicative rupee budgets represent unapproved planning assumptions only.
            </li>
          </ul>
        )}
      </section>
    );
  };

  return (
    <div className="flex h-full flex-col min-w-0 bg-[#171819]">
      {/* Compact, Refined Single-Row Document Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#393A3D] bg-[#212224] px-3 sm:px-4 py-2 shrink-0">
        {/* Left: Sidebar / Mobile Config Trigger + Smoothly Updating Title */}
        <div className="flex items-center gap-2 min-w-0">
          {!fullscreenPreview && (
            <>
              <button
                type="button"
                onClick={onToggleSidebar}
                title={sidebarCollapsed ? 'Show configuration panel' : 'Collapse configuration panel'}
                aria-label={sidebarCollapsed ? 'Show configuration panel' : 'Collapse configuration panel'}
                className={`hidden lg:inline-flex st-interactive st-focus-ring items-center justify-center rounded-lg border p-1.5 cursor-pointer ${
                  sidebarCollapsed
                    ? 'border-[#C2F75B]/50 bg-[#303925] text-[#C2F75B]'
                    : 'border-[#484A4E] bg-[#2B2C2F] text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
                }`}
              >
                <PanelLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenMobileConfig}
                title="Open report configuration"
                aria-label="Open report configuration"
                className="lg:hidden st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-2.5 py-1.5 text-[13px] font-semibold text-[#F5F5F3] hover:bg-[#393A3D] cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#C2F75B]" />
                <span>Configure</span>
              </button>
            </>
          )}

          <div className="hidden xl:block min-w-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${corridor.code}-${template.id}-${reportTitle}`}
                initial={reducedMotion ? false : { opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
                transition={{ duration: reducedMotion ? 0 : 0.18 }}
                className="truncate text-[13px] font-semibold text-[#E3E4E5] max-w-[260px]"
                title={reportTitle}
              >
                {reportTitle}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Centre: Page Navigation & Zoom Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="flex items-center gap-0.5 rounded-lg border border-[#393A3D] bg-[#2B2C2F] p-0.5">
            <button
              type="button"
              onClick={() => scrollToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              title="Previous page"
              aria-label="Previous page"
              className="st-interactive rounded-md p-1 text-[#E3E4E5] hover:bg-[#393A3D] disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span
              className="px-2 font-mono text-[13px] font-semibold text-[#F5F5F3] select-none"
              title={`Page ${currentPage} of ${totalPages}`}
            >
              {currentPage}
              <span className="text-[#A1A5AC]"> / {totalPages}</span>
            </span>
            <button
              type="button"
              onClick={() => scrollToPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
              title="Next page"
              aria-label="Next page"
              className="st-interactive rounded-md p-1 text-[#E3E4E5] hover:bg-[#393A3D] disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-0.5 rounded-lg border border-[#393A3D] bg-[#2B2C2F] p-0.5">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(50, Math.round(effectiveScale * 100) - 10))}
              title="Zoom out"
              aria-label="Zoom out"
              className="st-interactive rounded-md p-1 text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span
              className="min-w-[46px] text-center font-mono text-[13px] font-semibold text-[#F5F5F3] select-none"
              title="Preview zoom level"
            >
              {Math.round(effectiveScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(140, Math.round(effectiveScale * 100) + 10))}
              title="Zoom in"
              aria-label="Zoom in"
              className="st-interactive rounded-md p-1 text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <div className="mx-0.5 h-4 w-px bg-[#393A3D]" />
            <button
              type="button"
              onClick={onToggleFitWidth}
              title="Fit document to width"
              aria-label="Fit document to width"
              className={`st-interactive rounded-md px-2 py-1 text-xs font-semibold cursor-pointer inline-flex items-center gap-1 ${
                fitWidth
                  ? 'bg-[#303925] text-[#C2F75B]'
                  : 'text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
              }`}
            >
              <Scan className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Fit</span>
            </button>
          </div>
        </div>

        {/* Right: Fullscreen, Inspector Drawer, Primary Download */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={fullscreenPreview ? 'Exit fullscreen preview' : 'Fullscreen document preview'}
            aria-label={fullscreenPreview ? 'Exit fullscreen preview' : 'Fullscreen document preview'}
            className="hidden sm:inline-flex st-interactive st-focus-ring rounded-lg border border-[#484A4E] bg-[#2B2C2F] p-1.5 text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
          >
            {fullscreenPreview ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleInspector}
            title="Toggle Report Inspector drawer"
            aria-label="Toggle Report Inspector drawer"
            className={`st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold cursor-pointer ${
              inspectorOpen
                ? 'border-[#C2F75B]/50 bg-[#303925] text-[#C2F75B]'
                : 'border-[#484A4E] bg-[#2B2C2F] text-[#E3E4E5] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
            }`}
          >
            <Info className="h-4 w-4" />
            <span className="hidden md:inline">Inspector</span>
          </button>

          <button
            type="button"
            disabled={isSpecialised || generatingPdf || includedSegments.length === 0}
            onClick={onDownloadPdf}
            title={
              isSpecialised ? 'Additional survey data required' : 'Generate and download A4 PDF'
            }
            className={`st-interactive st-focus-ring items-center gap-1.5 rounded-lg bg-[#C2F75B] px-3 py-1.5 font-display text-[13px] font-extrabold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
              sidebarCollapsed || fullscreenPreview ? 'inline-flex' : 'inline-flex lg:hidden'
            }`}
          >
            <FileDown className="h-4 w-4" />
            <span className="hidden sm:inline">
              {generatingPdf ? 'Exporting…' : 'Generate Report'}
            </span>
          </button>
        </div>
      </div>

      {/* Spacious Centered Document Preview Canvas */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        data-testid="report-preview-scroll-container"
        className="flex-1 overflow-auto px-3 py-6 sm:px-8 sm:py-8"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={previewResetKey}
            onAnimationStart={() => {
              const el = scrollContainerRef.current;
              if (el && el.scrollTop !== 0) {
                el.scrollTop = 0;
              }
            }}
            initial={reducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: reducedMotion
                ? { duration: 0 }
                : { duration: MOTION_DURATION.document, ease: MOTION_EASE.gentle },
            }}
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : {
                    opacity: 0,
                    y: -8,
                    transition: { duration: 0.18, ease: MOTION_EASE.out },
                  }
            }
            className="mx-auto flex flex-col items-center gap-7 pb-6"
            style={{
              width: `${Math.round(794 * effectiveScale)}px`,
            }}
          >
            {pages.map((page, pageIdx) => {
              const pageNum = pageIdx + 1;
              const isCover = page.kind === 'cover';
              const isLastPage = pageIdx === pages.length - 1;
              const sectionStartIdx = pages
                .slice(0, pageIdx)
                .reduce((acc, p) => acc + (p.sections ? p.sections.length : 0), 0);

              // Natural A4 sheet heights avoiding massive trailing blank voids on short final pages
              const baseMinHeight = isCover ? 1020 : isLastPage && pages.length > 1 ? 680 : 940;

              return (
                <ScaledA4Sheet
                  key={page.id}
                  scale={effectiveScale}
                  minHeight={baseMinHeight}
                  reducedMotion={reducedMotion}
                  outerRef={(el) => {
                    pageRefs.current[pageIdx] = el;
                  }}
                >
                  <article
                    style={{ minHeight: `${baseMinHeight}px` }}
                    className="flex flex-col justify-between rounded-[5px] border border-slate-300/80 bg-white text-[#0B2230] shadow-[0_22px_56px_rgba(2,12,18,0.52)] overflow-hidden"
                  >
                      <div>
                        {/* Preliminary Provenance Banner */}
                        {isPreview && (
                          <div className="flex items-center justify-between border-b border-amber-300 bg-amber-50 px-11 py-2 text-[10px] font-bold tracking-[0.12em] text-amber-900 uppercase">
                            <span className="inline-flex items-center gap-1.5">
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                              <span>{PRELIMINARY_BANNER_TEXT}</span>
                            </span>
                            <span className="font-mono font-semibold text-amber-800">
                              {corridor.code} · {generatedLabel}
                            </span>
                          </div>
                        )}

                        <div className="px-11 py-8">
                          {/* SPECIALISED UNAVAILABLE STATE */}
                          {page.kind === 'specialised' && (
                            <div className="space-y-6">
                              <div className="border-b-2 border-[#0B2230] pb-4">
                                <div className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-[#0F766E]">
                                  SpeedTwin Engineering Documentation
                                </div>
                                <h1 className="mt-2 text-2xl font-extrabold text-[#0B2230]">
                                  Specialised Safety Audit Reports
                                </h1>
                                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                                  These five specialised audit templates require verified field
                                  surveys, volunteer telemetry coverage, or authorised historical
                                  crash records. Download remains disabled in demonstration mode to
                                  prevent fabricated reports.
                                </p>
                              </div>

                              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3">
                                <Lock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                                <div className="text-xs leading-relaxed text-amber-950">
                                  <strong>Additional survey data required:</strong> Select one of
                                  the six available corridor templates to preview and export a
                                  complete A4 PDF immediately.
                                </div>
                              </div>

                              <div className="space-y-3">
                                {SPECIALISED_REPORT_TEMPLATES.map((sp) => (
                                  <div
                                    key={sp.id}
                                    className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4"
                                  >
                                    <div className="flex items-center justify-between gap-3">
                                      <div className="flex items-center gap-2">
                                        <FileWarning className="h-4 w-4 text-slate-500" />
                                        <h3 className="text-[13px] font-bold text-[#0B2230]">
                                          {sp.label}
                                        </h3>
                                      </div>
                                      <span className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[9.5px] font-semibold text-slate-600">
                                        Additional survey data required
                                      </span>
                                    </div>
                                    <p className="mt-1.5 text-[11px] text-slate-600">
                                      {sp.requiredEvidence}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* FULL COVER PAGE WITH INTEGRATED INTERACTIVE TABLE OF CONTENTS */}
                          {page.kind === 'cover' && (
                            <div className="flex min-h-[860px] flex-col justify-between gap-7">
                              <div className="space-y-7">
                                <div className="flex items-center justify-between border-b-2 border-[#0F766E] pb-3.5">
                                  <div>
                                    <div className="text-lg font-extrabold tracking-tight text-[#0B2230]">
                                      SPEEDTWIN
                                    </div>
                                    <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0F766E]">
                                      Road Safety Intelligence &amp; Engineering Documentation
                                    </div>
                                  </div>
                                  <div className="text-right font-mono text-[10.5px] text-slate-500">
                                    <div>CORRIDOR DOSSIER</div>
                                    <div className="font-bold text-[#0B2230]">{corridor.code}</div>
                                  </div>
                                </div>

                                <div>
                                  <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#0F766E]">
                                    {template.label}
                                  </div>
                                  <h1 className="mt-2.5 text-[30px] font-extrabold leading-[1.16] tracking-tight text-[#0B2230]">
                                    {reportTitle}
                                  </h1>
                                  <p className="mt-3 max-w-[610px] text-[13px] leading-relaxed text-slate-600">
                                    {corridor.name} — {corridor.district || 'Tamil Nadu'} (
                                    {corridor.lengthKm} km highway corridor ·{' '}
                                    {scopedSummary.includedCount} included assessment segments)
                                  </p>
                                </div>

                                <div className="grid grid-cols-2 gap-3.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 text-xs">
                                  <div>
                                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                                      Prepared By
                                    </div>
                                    <div className="mt-0.5 font-semibold text-[#0B2230]">
                                      {(config.preparedBy || '').trim() ||
                                        'Road Safety Assessment Team'}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                                      Organisation / Authority
                                    </div>
                                    <div className="mt-0.5 font-semibold text-[#0B2230]">
                                      {(config.organisation || '').trim() ||
                                        'Highway Safety Review (Draft)'}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                                      Generation Date
                                    </div>
                                    <div className="mt-0.5 font-mono font-semibold text-[#0B2230]">
                                      {generatedLabel}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                                      Data Source Mode
                                    </div>
                                    <div className="mt-0.5 font-semibold text-amber-800">
                                      {isPreview
                                        ? 'Demonstration Mode · Preliminary Screening'
                                        : 'Verified Corridor Assessment Service'}
                                    </div>
                                  </div>
                                </div>

                                {/* Compact Interactive Table of Contents directly on Cover Page */}
                                {enabledSections.length > 0 && (
                                  <div>
                                    <div className="flex items-baseline justify-between border-b border-slate-200 pb-1.5 mb-2">
                                      <h2 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0B2230]">
                                        Contents
                                      </h2>
                                      <span className="text-[10px] text-slate-400">
                                        Select a section to jump
                                      </span>
                                    </div>
                                    <nav
                                      aria-label="Report table of contents"
                                      className="divide-y divide-slate-100"
                                    >
                                      {enabledSections.map((sec, idx) => {
                                        const isActive = activeTocSectionId === sec.id;
                                        return (
                                          <button
                                            key={sec.id}
                                            type="button"
                                            onClick={() => scrollToSection(sec.id)}
                                            className={`flex w-full items-center justify-between py-2 px-2 text-left rounded transition-colors cursor-pointer group ${
                                              isActive ? 'bg-teal-50' : 'hover:bg-slate-50'
                                            }`}
                                          >
                                            <span className="flex items-baseline gap-2.5">
                                              <span className="font-mono text-[11px] font-bold text-[#0F766E]">
                                                {String(idx + 1).padStart(2, '0')}
                                              </span>
                                              <span
                                                className={`text-[12px] font-semibold ${
                                                  isActive
                                                    ? 'text-[#0F766E]'
                                                    : 'text-[#0B2230] group-hover:text-[#0F766E]'
                                                }`}
                                              >
                                                {sec.label}
                                              </span>
                                            </span>
                                            <span className="text-[10px] font-mono text-slate-400 group-hover:text-[#0F766E]">
                                              Jump →
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </nav>
                                  </div>
                                )}
                              </div>

                              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-[10.5px] leading-relaxed text-slate-600">
                                <strong className="text-[#0B2230]">
                                  Engineering Governance Notice:
                                </strong>{' '}
                                {isPreview
                                  ? 'Prepared from SpeedTwin preliminary preview screening datasets and OpenStreetMap road geometry. Intended strictly for screening review and field verification planning; not a statutory approval or legal speed enforcement record.'
                                  : 'Prepared from connected SpeedTwin corridor assessment records. Verify field conditions prior to engineering implementation.'}
                              </div>
                            </div>
                          )}

                          {/* COMPACT HEADER + FIRST SECTIONS (Executive / Field Verification) */}
                          {page.kind === 'compact_first' && (
                            <div>
                              <div className="mb-6 flex items-start justify-between gap-4 border-b-2 border-[#0B2230] pb-3.5">
                                <div>
                                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#0F766E]">
                                    SpeedTwin · {template.label}
                                  </div>
                                  <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#0B2230]">
                                    {reportTitle}
                                  </h1>
                                  <div className="mt-1 text-xs text-slate-600">
                                    {corridor.name} · {corridor.district || 'Tamil Nadu'} (
                                    {corridor.lengthKm} km)
                                  </div>
                                </div>
                                <div className="text-right text-[10.5px] text-slate-600 shrink-0">
                                  <div className="font-semibold text-[#0B2230]">
                                    {(config.preparedBy || '').trim() || 'Safety Team'}
                                  </div>
                                  {config.organisation && <div>{config.organisation}</div>}
                                  <div className="font-mono text-slate-500">{generatedLabel}</div>
                                </div>
                              </div>

                              {page.sections.map((sec, idx) => renderSectionContent(sec, idx + 1))}
                            </div>
                          )}

                          {/* STANDARD BODY SHEETS */}
                          {page.kind === 'sections' && (
                            <div>
                              {page.sections.map((sec, idx) =>
                                renderSectionContent(sec, sectionStartIdx + idx + 1)
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Running A4 Footer */}
                      <footer className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-11 py-3 text-[9.5px] text-slate-500">
                        <span>
                          SpeedTwin · {corridor.code} ·{' '}
                          {isPreview ? PRELIMINARY_BANNER_TEXT : template.label}
                        </span>
                        <span className="font-mono font-semibold text-slate-600">
                          Page {pageNum} of {totalPages}
                        </span>
                      </footer>
                    </article>
                  </ScaledA4Sheet>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
