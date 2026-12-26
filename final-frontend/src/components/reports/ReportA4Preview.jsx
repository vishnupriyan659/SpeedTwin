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
  X,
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
  CoverRouteVignetteSvg,
  CorridorRouteSvg,
  SpeedProfileSvg,
  MiniBarChartSvg,
} from './ReportVectorVisuals.jsx';
import {
  FitPageGlyph,
  FitWidthGlyph,
  ThumbnailsRailGlyph,
  DownloadTrayGlyph,
} from './ReportsIllustrations.jsx';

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
  generatingPdf,
  lastHighlightedSectionId,
  onZoomChange,
  onSetFitWidth,
  onToggleFullscreen,
  onDownloadPdf,
}) {
  const reducedMotion = useReducedMotionPref();
  const scrollContainerRef = useRef(null);
  const pageRefs = useRef([]);
  const [containerSize, setContainerSize] = useState({ width: 1020, height: 740 });
  const [fitMode, setFitMode] = useState(fitWidth ? 'width' : 'custom'); // 'page' | 'width' | 'custom'
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTocSectionId, setActiveTocSectionId] = useState(null);
  const [flashSectionId, setFlashSectionId] = useState(null);

  useEffect(() => {
    if (fitWidth && fitMode === 'custom') setFitMode('width');
  }, [fitWidth, fitMode]);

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

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let rafId = 0;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        setContainerSize((prev) =>
          Math.abs(prev.width - w) >= 2 || Math.abs(prev.height - h) >= 2
            ? { width: w, height: h }
            : prev
        );
      });
    });
    ro.observe(el);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Reset scroll position ONLY on template/corridor/history-reopen change (preserve scroll on ordinary edits)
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
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      resetScrollTop();
      raf2 = requestAnimationFrame(resetScrollTop);
    });
    const t1 = setTimeout(resetScrollTop, reducedMotion ? 20 : 210);
    const t2 = setTimeout(resetScrollTop, reducedMotion ? 40 : 320);

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [previewResetKey, reducedMotion]);

  useEffect(() => {
    if (!lastHighlightedSectionId) return undefined;
    setFlashSectionId(lastHighlightedSectionId);
    const t = setTimeout(() => setFlashSectionId(null), 1100);
    return () => clearTimeout(t);
  }, [lastHighlightedSectionId, config.sections]);

  const effectiveScale = useMemo(() => {
    const a4W = 794;
    const a4H = 1060;
    if (fitMode === 'page') {
      const availW = Math.max(296, containerSize.width - (containerSize.width >= 1024 ? 320 : 48));
      const availH = Math.max(360, containerSize.height - 96);
      return Math.min(1.0, Math.max(0.42, Math.min(availW / a4W, availH / a4H)));
    }
    if (fitMode === 'width') {
      const horizontalGutter =
        containerSize.width < 640 ? 24 : containerSize.width >= 1280 ? 340 : containerSize.width >= 1024 ? 290 : 72;
      const avail = Math.max(300, containerSize.width - horizontalGutter);
      return Math.min(1.06, Math.max(0.4, avail / a4W));
    }
    return Math.min(1.4, Math.max(0.45, (zoomPct || 95) / 100));
  }, [fitMode, containerSize.width, containerSize.height, zoomPct]);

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

  const pages = useMemo(() => {
    if (isSpecialised) {
      return [{ id: 'specialised_unavailable', kind: 'specialised', thumbLabel: 'Specialised Lock' }];
    }

    const list = [];
    let bodySections = enabledSections;

    if (template.coverStyle === 'full') {
      list.push({ id: 'cover_page', kind: 'cover', thumbLabel: 'Cover & Contents' });
    } else {
      const page1Sections = [];
      let w = 0.28;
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
      list.push({
        id: 'compact_first',
        kind: 'compact_first',
        sections: page1Sections,
        thumbLabel: page1Sections[0]?.label || 'Overview',
      });
      bodySections = enabledSections.slice(cut);
    }

    let bucket = [];
    let bucketWeight = 0;
    bodySections.forEach((sec) => {
      const sw = SECTION_WEIGHT[sec.id] ?? 0.45;
      if (sw >= 0.95) {
        if (bucket.length > 0) {
          list.push({
            id: `sheet-${list.length}`,
            kind: 'sections',
            sections: bucket,
            thumbLabel: bucket[0]?.label || 'Section',
          });
          bucket = [];
          bucketWeight = 0;
        }
        list.push({
          id: `sheet-${sec.id}`,
          kind: 'sections',
          sections: [sec],
          thumbLabel: sec.label,
        });
      } else if (bucket.length > 0 && bucketWeight + sw > 1.04) {
        list.push({
          id: `sheet-${list.length}`,
          kind: 'sections',
          sections: bucket,
          thumbLabel: bucket[0]?.label || 'Section',
        });
        bucket = [sec];
        bucketWeight = sw;
      } else {
        bucket.push(sec);
        bucketWeight += sw;
      }
    });
    if (bucket.length > 0) {
      list.push({
        id: `sheet-${list.length}`,
        kind: 'sections',
        sections: bucket,
        thumbLabel: bucket[0]?.label || 'Section',
      });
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
        setTimeout(() => setFlashSectionId(null), 1100);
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

  const handleFitPage = () => {
    setFitMode('page');
    onSetFitWidth?.(false);
  };

  const handleFitWidth = () => {
    setFitMode('width');
    onSetFitWidth?.(true);
  };

  const handleStepZoom = (delta) => {
    setFitMode('custom');
    onZoomChange?.(Math.min(140, Math.max(45, Math.round(effectiveScale * 100) + delta)));
  };

  const renderSectionContent = (sec, indexNumber) => {
    const numStr = String(indexNumber).padStart(2, '0');
    const isFlashed = flashSectionId === sec.id;

    return (
      <section
        key={sec.id}
        data-report-section={sec.id}
        className={`mb-6 last:mb-0 break-inside-avoid rounded-md transition-all duration-300 ${
          isFlashed ? 'ring-2 ring-[#B83F59]/60 bg-[#FFF7F5] p-2.5 -mx-2.5' : ''
        }`}
      >
        <div className="flex items-baseline gap-2.5 border-b border-[#EADCE0] pb-1.5 mb-3">
          <span className="font-mono text-xs font-bold text-[#B83F59] tabular-nums">{numStr}</span>
          <h3 className="font-serif text-[16px] font-semibold tracking-tight text-[#452637]">
            {sec.label}
          </h3>
        </div>

        {/* 1. CORRIDOR OVERVIEW */}
        {sec.id === 'corridor_overview' && (
          <div className="space-y-3">
            <p className="text-[11.5px] leading-relaxed text-[#5C3A4C]">
              This engineering dossier summarises available road safety screening records for{' '}
              <strong className="text-[#452637]">
                {corridor.code} ({corridor.name})
              </strong>{' '}
              in {corridor.district || 'Tamil Nadu'}. Assessment scope covers{' '}
              <strong className="text-[#452637]">
                {scopedSummary.includedCount} of {scopedSummary.totalCorridorSegments}
              </strong>{' '}
              highway segments across {corridor.lengthKm} km.{' '}
              {isPreview
                ? 'All metrics reflect preliminary screening records pending physical field verification.'
                : 'Metrics reflect verified corridor assessment records.'}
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
                  className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] px-3 py-2.5"
                >
                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#7A5365]">
                    {kpi.label}
                  </div>
                  <div className="mt-1 font-mono text-[15px] font-bold text-[#452637] tabular-nums">
                    {kpi.value}
                  </div>
                  <div className="mt-0.5 text-[9.5px] text-[#7A5365]">{kpi.sub}</div>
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
              <div className="rounded-md border border-dashed border-[#DFC4CA] bg-[#FFFBF9] px-3.5 py-3 text-[11px] text-[#7A5365]">
                Geographical route map disabled in Export options.
              </div>
            )}
            <p className="text-[11px] leading-relaxed text-[#6E4458]">
              Highway alignment derives from OpenStreetMap corridor geometry sliced into ~100 m
              assessment segments. Coloured segments represent active report scope (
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

            <div className="overflow-hidden rounded-md border border-[#EADCE0]">
              <table className="w-full border-collapse text-left text-[10.5px]">
                <thead>
                  <tr className="bg-[#452637] text-[#FFFDF9]">
                    <th className="px-2.5 py-1.5 font-semibold">Top Priority Locations</th>
                    <th className="px-2.5 py-1.5 font-semibold">Chainage</th>
                    <th className="px-2.5 py-1.5 font-semibold">Road Context</th>
                    <th className="px-2.5 py-1.5 font-semibold text-right">V85 / Bench</th>
                    <th className="px-2.5 py-1.5 font-semibold text-right">Evidence</th>
                    <th className="px-2.5 py-1.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE3E6]">
                  {[...includedSegments]
                    .sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0))
                    .slice(0, 6)
                    .map((seg) => (
                      <tr key={seg.id} className="even:bg-[#FFFBF9]">
                        <td className="px-2.5 py-1.5 font-mono font-bold text-[#452637] tabular-nums">
                          Seg {seg.segmentNumber}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[#6E4458] tabular-nums">
                          {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                        </td>
                        <td className="px-2.5 py-1.5 text-[#452637]">{seg.roadContext}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono text-[#452637] tabular-nums">
                          {seg.operatingSpeedKmh ?? '—'} / {seg.preliminaryBenchmarkKmh ?? '—'}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono text-[#6E4458] tabular-nums">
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
              <div className="rounded-md border border-dashed border-[#DFC4CA] bg-[#FFFBF9] px-3.5 py-3 text-[11px] text-[#7A5365]">
                Speed profile chart disabled in Export options.
              </div>
            )}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#7A5365]">
                  Exceeding Benchmark
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#452637] tabular-nums">
                  {scopedSummary.benchmarkExceedanceCount} / {scopedSummary.comparableBenchmarkCount}
                </div>
                <div className="text-[9.5px] text-[#7A5365]">Preliminary engineering screening</div>
              </div>
              <div className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#7A5365]">
                  Mean Benchmark
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0D9488] tabular-nums">
                  {scopedSummary.avgBenchmarkKmh !== null
                    ? `${scopedSummary.avgBenchmarkKmh} km/h`
                    : 'Unavailable'}
                </div>
                <div className="text-[9.5px] text-[#7A5365]">
                  n = {scopedSummary.benchmarkSampleCount} comparable segments
                </div>
              </div>
              <div className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#7A5365]">
                  Verified Posted Limit
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#452637] tabular-nums">
                  {scopedSummary.verifiedPostedCount} / {scopedSummary.includedCount}
                </div>
                <div className="text-[9.5px] text-[#7A5365]">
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
                    b.tone === 'normal' ? '#0D9488' : b.tone === 'muted' ? '#64748B' : '#B83F59',
                  displayValue: `${b.count} segs`,
                }))}
              />
            )}
            <p className="text-[11px] leading-relaxed text-[#6E4458]">
              Positive differentials indicate operating speeds above the preliminary engineering
              benchmark. Where statutory posted signs are unverified, differentials guide screening
              and field survey priority only.
            </p>
          </div>
        )}

        {/* 6. SPEED TRANSITIONS */}
        {sec.id === 'speed_transitions' && (
          <div className="space-y-2.5">
            <p className="text-[11px] leading-relaxed text-[#5C3A4C]">
              Identified speed transitions where adjacent segment benchmarks shift abruptly (e.g.,
              open highway entering settlement, market, or junction environments):
            </p>
            <div className="overflow-hidden rounded-md border border-[#EADCE0]">
              <table className="w-full border-collapse text-left text-[10.5px]">
                <thead>
                  <tr className="bg-[#452637] text-[#FFFDF9]">
                    <th className="px-2.5 py-1.5 font-semibold">Transition</th>
                    <th className="px-2.5 py-1.5 font-semibold">Chainage</th>
                    <th className="px-2.5 py-1.5 font-semibold">Bench Delta</th>
                    <th className="px-2.5 py-1.5 font-semibold">Context Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE3E6]">
                  {(analytics.speedTransitions || []).length > 0 ? (
                    analytics.speedTransitions.slice(0, 8).map((tz, idx) => (
                      <tr key={`${tz.fromSegmentNumber}-${tz.toSegmentNumber}-${idx}`} className="even:bg-[#FFFBF9]">
                        <td className="px-2.5 py-1.5 font-mono font-bold text-[#452637] tabular-nums">
                          Seg {tz.fromSegmentNumber} → {tz.toSegmentNumber}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[#6E4458] tabular-nums">
                          KM {tz.chainageKm.toFixed(2)}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[#0D9488] tabular-nums">
                          {tz.benchmarkDeltaKmh !== null
                            ? `${tz.benchmarkDeltaKmh > 0 ? '+' : ''}${tz.benchmarkDeltaKmh} km/h`
                            : 'Unavailable'}
                        </td>
                        <td className="px-2.5 py-1.5 text-[#452637]">
                          {tz.fromContext} → {tz.toContext}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="px-3 py-3 text-center text-[#7A5365]">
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
          <div className="overflow-hidden rounded-md border border-[#EADCE0]">
            <table className="w-full border-collapse text-left text-[10.5px]">
              <thead>
                <tr className="bg-[#452637] text-[#FFFDF9]">
                  <th className="px-2.5 py-1.5 font-semibold">Safety Review Zone</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">Segments</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">Mean V85</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">Mean Benchmark</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">Exceedances</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE3E6]">
                {(analytics.safetyZoneSummaries || []).length > 0 ? (
                  analytics.safetyZoneSummaries.map((z) => (
                    <tr key={z.id || z.name} className="even:bg-[#FFFBF9]">
                      <td className="px-2.5 py-1.5 font-semibold text-[#452637]">{z.name}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{z.segmentCount}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                        {z.avgOperatingSpeedKmh !== null ? `${z.avgOperatingSpeedKmh} km/h` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-[#0D9488] tabular-nums">
                        {z.avgBenchmarkKmh !== null ? `${z.avgBenchmarkKmh} km/h` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-[#5C3A4C] tabular-nums">
                        {z.exceedanceCount} / {z.segmentCount}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-3 py-3 text-center text-[#7A5365]">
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
              <div className="overflow-hidden rounded-md border border-[#EADCE0]">
                <table className="w-full border-collapse text-left text-[10px]">
                  <thead>
                    <tr className="bg-[#452637] text-[#FFFDF9]">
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
                  <tbody className="divide-y divide-[#EFE3E6]">
                    {includedSegments.slice(0, 22).map((seg) => (
                      <tr key={seg.id} className="even:bg-[#FFFBF9]">
                        <td className="px-2 py-1 font-mono font-bold text-[#452637] tabular-nums">
                          #{seg.segmentNumber}
                        </td>
                        <td className="px-2 py-1 font-mono text-[#6E4458] tabular-nums">
                          {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)}
                        </td>
                        <td className="px-2 py-1 text-[#452637] truncate max-w-[130px]">
                          {seg.roadContext}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-[#452637] tabular-nums">
                          {seg.operatingSpeedKmh ?? '—'}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-[#0D9488] tabular-nums">
                          {seg.preliminaryBenchmarkKmh ?? '—'}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-[#6E4458] tabular-nums">
                          {seg.recordedPostedLimitKmh ?? 'Unknown'}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-[#6E4458] tabular-nums">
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
                  <div className="border-t border-[#EADCE0] bg-[#FFF9F7] px-3 py-1.5 text-[10px] text-[#7A5365]">
                    Showing first 22 of {includedSegments.length} segments in preview. Exported
                    PDF, CSV, and GeoJSON include all {includedSegments.length} segments with
                    repeated page headers.
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-[#DFC4CA] bg-[#FFFBF9] px-3.5 py-3 text-[11px] text-[#7A5365]">
                Segment inventory tables disabled in Export options.
              </div>
            )}
          </div>
        )}

        {/* 9. EVIDENCE GAPS */}
        {sec.id === 'evidence_gaps' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-md border border-[#E5C596] bg-[#FFF9EC] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#9A5209]">
                  Field Verification Queue
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#452637] tabular-nums">
                  {verificationSegments.length} segments
                </div>
                <div className="text-[9.5px] text-[#9A5209]">
                  Unverified posted limit or low evidence
                </div>
              </div>
              <div className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#7A5365]">
                  Signage &amp; Lighting Survey
                </div>
                <div className="mt-1 text-xs font-bold text-[#452637]">Unavailable in Preview</div>
                <div className="text-[9.5px] text-[#7A5365]">
                  Requires SignAudit / NightSight field capture
                </div>
              </div>
              <div className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#7A5365]">
                  Authorised Crash Records
                </div>
                <div className="mt-1 text-xs font-bold text-[#452637]">Not Connected</div>
                <div className="text-[9.5px] text-[#7A5365]">
                  Absence of records does not imply safety
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-[#6E4458]">
              Evidence completeness reflects attribute coverage per segment and is strictly
              distinct from statistical prediction accuracy or statutory compliance verification.
            </p>
          </div>
        )}

        {/* 10. FIELD CHECKLIST */}
        {sec.id === 'field_checklist' && (
          <div className="space-y-2.5">
            <p className="text-[11px] text-[#6E4458]">
              Printable blank field inspection checklist for priority verification segments. Record
              physical signage, road markings, shoulders, and pedestrian frontage observations on
              site.
            </p>
            <div className="overflow-hidden rounded-md border border-[#DFC4CA]">
              <table className="w-full border-collapse text-left text-[9.8px]">
                <thead>
                  <tr className="bg-[#452637] text-[#FFFDF9]">
                    <th className="px-2 py-1.5 font-semibold">Segment &amp; KM</th>
                    <th className="px-2 py-1.5 font-semibold">Midpoint GPS</th>
                    <th className="px-2 py-1.5 font-semibold">Posted Limit Observed</th>
                    <th className="px-2 py-1.5 font-semibold">Signage / Markings</th>
                    <th className="px-2 py-1.5 font-semibold">Field Engineer Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EADCE0]">
                  {verificationSegments.slice(0, 12).map((seg) => (
                    <tr key={seg.id}>
                      <td className="px-2 py-2.5 font-mono font-bold text-[#452637] tabular-nums">
                        Seg #{seg.segmentNumber}
                        <div className="text-[8.5px] font-normal text-[#7A5365]">
                          {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                        </div>
                      </td>
                      <td className="px-2 py-2.5 font-mono text-[9px] text-[#6E4458] tabular-nums">
                        {Array.isArray(seg.gpsMid)
                          ? `${seg.gpsMid[1].toFixed(4)}, ${seg.gpsMid[0].toFixed(4)}`
                          : '—'}
                      </td>
                      <td className="px-2 py-2.5 text-[#9A687A]">
                        [ &nbsp; ] ____ km/h &nbsp; [ &nbsp; ] None
                      </td>
                      <td className="px-2 py-2.5 text-[#9A687A]">
                        [ &nbsp; ] Good &nbsp; [ &nbsp; ] Worn &nbsp; [ &nbsp; ] Missing
                      </td>
                      <td className="px-2 py-2.5 border-l border-[#EADCE0] text-[#D0B5BC]">
                        _______________________
                      </td>
                    </tr>
                  ))}
                  {verificationSegments.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-[#7A5365]">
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
              <div className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#7A5365]">
                  Planning Envelope
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#452637] tabular-nums">
                  {formatINR(strategySnapshot.budgetINR)}
                </div>
                <div className="text-[9.5px] text-[#7A5365]">
                  {formatINRCompact(strategySnapshot.budgetINR)}
                </div>
              </div>
              <div className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#7A5365]">
                  Priced Draft Total
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0D9488] tabular-nums">
                  {strategySnapshot.manualBudgetSummary.hasAnyPricedItem
                    ? formatINR(strategySnapshot.manualBudgetSummary.allocatedINR)
                    : 'Unpriced'}
                </div>
                <div className="text-[9.5px] text-[#7A5365]">
                  {strategySnapshot.manualBudgetSummary.pricedCount} priced items
                </div>
              </div>
              <div className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#7A5365]">
                  Unpriced Drafts
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[#B45309] tabular-nums">
                  {strategySnapshot.manualBudgetSummary.unpricedCount}
                </div>
                <div className="text-[9.5px] text-[#7A5365]">Excluded from subtotal</div>
              </div>
              <div className="rounded-md border border-[#EADCE0] bg-[#FFFBF9] p-2.5">
                <div className="text-[9.5px] font-semibold uppercase text-[#7A5365]">
                  Budget Optimiser
                </div>
                <div className="mt-1 text-xs font-bold text-[#452637]">
                  {strategySnapshot.backendOptimisation ? 'Available' : 'Not Executed'}
                </div>
                <div className="text-[9.5px] text-[#7A5365]">Automated allocation model</div>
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
                    color: '#B83F59',
                    displayValue: c.pricedCount > 0 ? formatINRCompact(c.allocatedINR) : 'Unpriced',
                  }))}
                />
              )}
          </div>
        )}

        {/* 12. INTERVENTION REGISTER */}
        {sec.id === 'intervention_register' && (
          <div className="overflow-hidden rounded-md border border-[#EADCE0]">
            <table className="w-full border-collapse text-left text-[10px]">
              <thead>
                <tr className="bg-[#452637] text-[#FFFDF9]">
                  <th className="px-2 py-1.5 font-semibold">Segment</th>
                  <th className="px-2 py-1.5 font-semibold">Category</th>
                  <th className="px-2 py-1.5 font-semibold">Proposed Measure (Draft)</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Indicative Cost</th>
                  <th className="px-2 py-1.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE3E6]">
                {strategySnapshot.corridorDrafts.length > 0 ? (
                  strategySnapshot.corridorDrafts.map((d) => (
                    <tr key={d.draftId} className="even:bg-[#FFFBF9]">
                      <td className="px-2 py-1.5 font-mono font-bold text-[#452637] tabular-nums">
                        Seg #{d.segmentNumber}
                      </td>
                      <td className="px-2 py-1.5 text-[#6E4458]">
                        {INTERVENTION_CATEGORY_MAP[d.categoryId]?.shortLabel || d.categoryId}
                      </td>
                      <td className="px-2 py-1.5 text-[#452637]">{d.title}</td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#452637] tabular-nums">
                        {formatINR(d.indicativeCostINR, 'Unpriced')}
                      </td>
                      <td className="px-2 py-1.5 text-[9px] font-semibold text-[#9A5209]">
                        {d.status} (Draft)
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-[#7A5365]">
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
            <p className="text-[11px] leading-relaxed text-[#6E4458]">
              Segment uncertainty spreads reflect screening interval width due to incomplete speed
              or infrastructure observations. Wider intervals identify where field surveys will yield
              the largest certainty gains.
            </p>
          </div>
        )}

        {/* 14. VALIDATION STATUS */}
        {sec.id === 'validation_status' && (
          <div className="overflow-hidden rounded-md border border-[#EADCE0]">
            <table className="w-full border-collapse text-left text-[10.5px]">
              <thead>
                <tr className="bg-[#452637] text-[#FFFDF9]">
                  <th className="px-2.5 py-1.5 font-semibold">Validation Scope</th>
                  <th className="px-2.5 py-1.5 font-semibold">Current Availability</th>
                  <th className="px-2.5 py-1.5 font-semibold">Governance Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE3E6]">
                <tr>
                  <td className="px-2.5 py-2 font-semibold text-[#452637]">
                    System-Wide Speed Validation
                  </td>
                  <td className="px-2.5 py-2 text-[#9A5209]">
                    {EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE}
                  </td>
                  <td className="px-2.5 py-2 text-[#6E4458]">
                    MAE / RMSE / sample sizes are never fabricated or assigned to a single corridor.
                  </td>
                </tr>
                <tr className="bg-[#FFFBF9]">
                  <td className="px-2.5 py-2 font-semibold text-[#452637]">
                    Urban Speed Validation (Chennai Pilot)
                  </td>
                  <td className="px-2.5 py-2 text-[#9A5209]">
                    {EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE}
                  </td>
                  <td className="px-2.5 py-2 text-[#6E4458]">
                    Urban validation datasets remain strictly separate from rural highway corridors.
                  </td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-semibold text-[#452637]">
                    Evidence Completeness vs Accuracy
                  </td>
                  <td className="px-2.5 py-2 font-mono text-[#0D9488] tabular-nums">
                    Mean {scopedSummary.avgEvidencePct ?? '—'}% completeness
                  </td>
                  <td className="px-2.5 py-2 text-[#6E4458]">
                    {analytics.validation.completenessDisclaimer}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* 15. LIMITATIONS */}
        {sec.id === 'limitations' && (
          <ul className="space-y-1.5 text-[10.8px] leading-relaxed text-[#5C3A4C] list-disc pl-4">
            <li>
              <strong className="text-[#452637]">Data Provenance:</strong>{' '}
              {isPreview ? PRELIMINARY_BANNER_TEXT : 'Verified Corridor Assessment Service'}. Highway
              geometry originates from OpenStreetMap centerlines sliced into assessment segments.
            </li>
            <li>
              <strong className="text-[#452637]">Field Verification Requirement:</strong>{' '}
              Preliminary risk classifications, unverified posted speed limits, and missing
              infrastructure records require physical site verification prior to engineering design
              or regulatory action.
            </li>
            <li>
              <strong className="text-[#452637]">Non-Certification Statement:</strong> This document
              does not constitute statutory approval, legal certification, or crash prediction.
              Unavailable crash or lighting data never indicates absence of hazard.
            </li>
            <li>
              <strong className="text-[#452637]">Proposed Interventions:</strong> Draft treatments
              and indicative rupee budgets represent unapproved planning assumptions only.
            </li>
          </ul>
        )}
      </section>
    );
  };

  return (
    <div className="relative flex h-full w-full min-w-0 overflow-hidden">
      {/* Main Centered Drafting Table Scroll Surface */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        data-testid="report-preview-scroll-container"
        className={`flex-1 overflow-auto px-4 pt-6 pb-24 sm:px-8 ${
          !fullscreenPreview ? 'lg:pl-[286px] lg:pr-10' : 'lg:px-12'
        }`}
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
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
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
                    transition: { duration: 0.16, ease: MOTION_EASE.out },
                  }
            }
            className="mx-auto flex flex-col items-center gap-8 pb-8"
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

              const baseMinHeight = isCover ? 1040 : isLastPage && pages.length > 1 ? 700 : 960;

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
                    data-a4-page={pageNum}
                    style={{ minHeight: `${baseMinHeight}px` }}
                    className="flex flex-col justify-between rounded-[4px] border border-[#DFC4CA]/80 bg-white text-[#452637] shadow-[0_24px_60px_rgba(69,38,55,0.15),0_2px_8px_rgba(69,38,55,0.05)] overflow-hidden"
                  >
                    <div>
                      {/* Preliminary Provenance Banner */}
                      {isPreview && (
                        <div className="flex items-center justify-between border-b border-[#E5C596] bg-[#FFF8E8] px-11 py-2 text-[9.5px] font-bold tracking-[0.12em] text-[#92400E] uppercase">
                          <span className="inline-flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 text-[#B45309]" />
                            <span>{PRELIMINARY_BANNER_TEXT}</span>
                          </span>
                          <span className="font-mono font-semibold text-[#92400E] tabular-nums">
                            {corridor.code} · {generatedLabel}
                          </span>
                        </div>
                      )}

                      {/* Restrained Running Header on Body Sheets (Pages 2+) */}
                      {page.kind === 'sections' && (
                        <div className="flex items-center justify-between border-b border-[#EFE3E6] px-11 py-2.5 text-[9.5px] text-[#8E6576]">
                          <span className="font-serif font-semibold text-[#452637]">
                            SpeedTwin · {reportTitle}
                          </span>
                          <span className="font-mono uppercase tracking-wider">
                            {corridor.code} · {template.shortLabel}
                          </span>
                        </div>
                      )}

                      <div className="px-11 py-8">
                        {/* SPECIALISED UNAVAILABLE STATE */}
                        {page.kind === 'specialised' && (
                          <div className="space-y-6">
                            <div className="border-b-2 border-[#B83F59] pb-4">
                              <div className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-[#B83F59]">
                                SpeedTwin Engineering Documentation
                              </div>
                              <h1 className="mt-2 font-serif text-2xl font-semibold text-[#452637]">
                                Specialised Safety Audit Reports
                              </h1>
                              <p className="mt-2 text-xs leading-relaxed text-[#6E4458]">
                                These five specialised audit templates require verified field
                                surveys, volunteer telemetry coverage, or authorised historical
                                crash records. Download remains disabled in demonstration mode to
                                prevent fabricated reports.
                              </p>
                            </div>

                            <div className="rounded-lg border border-[#E5C596] bg-[#FFF9EC] p-4 flex items-start gap-3">
                              <Lock className="h-5 w-5 text-[#B45309] shrink-0 mt-0.5" />
                              <div className="text-xs leading-relaxed text-[#5C3A4C]">
                                <strong className="text-[#452637]">Additional survey data required:</strong>{' '}
                                Select one of the six available corridor templates in the Document Toolkit to preview and export a complete A4 PDF immediately.
                              </div>
                            </div>

                            <div className="space-y-3">
                              {SPECIALISED_REPORT_TEMPLATES.map((sp) => (
                                <div
                                  key={sp.id}
                                  className="rounded-lg border border-[#EADCE0] bg-[#FFFBF9] p-4"
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                      <FileWarning className="h-4 w-4 text-[#B83F59]" />
                                      <h3 className="text-[13px] font-bold text-[#452637]">
                                        {sp.label}
                                      </h3>
                                    </div>
                                    <span className="text-[10px] font-semibold text-[#9A5209]">
                                      Survey data required
                                    </span>
                                  </div>
                                  <p className="mt-1.5 text-[11px] text-[#6E4458]">
                                    {sp.requiredEvidence}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* FULL COVER PAGE WITH ROUTE VIGNETTE & INTERACTIVE TOC */}
                        {page.kind === 'cover' && (
                          <div className="flex min-h-[880px] flex-col justify-between gap-7">
                            <div className="space-y-7">
                              {/* Editorial Masthead with Raspberry + Champagne Hairline */}
                              <div>
                                <div className="h-[3px] w-full rounded-full bg-gradient-to-r from-[#B83F59] via-[#D4A373] to-[#F5D9A6]" />
                                <div className="mt-3.5 flex items-center justify-between">
                                  <div>
                                    <div className="font-serif text-xl font-bold tracking-tight text-[#452637]">
                                      SpeedTwin
                                    </div>
                                    <div className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#B83F59]">
                                      Highway Safety &amp; Speed Engineering Dossier
                                    </div>
                                  </div>
                                  <div className="text-right font-mono text-[10.5px] text-[#6E4458]">
                                    <div>CORRIDOR DOSSIER</div>
                                    <div className="font-bold text-[#452637]">{corridor.code}</div>
                                  </div>
                                </div>
                              </div>

                              {/* Title + Miniature Real-Geometry Route Vignette */}
                              <div className="grid grid-cols-[1fr_228px] items-start gap-6">
                                <div>
                                  <div className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-[#B83F59]">
                                    {template.label}
                                  </div>
                                  <h1 className="mt-2 font-serif text-[30px] font-semibold leading-[1.15] tracking-tight text-[#452637]">
                                    {reportTitle}
                                  </h1>
                                  <p className="mt-3 text-[12.5px] leading-relaxed text-[#6E4458]">
                                    {corridor.name} — {corridor.district || 'Tamil Nadu'} (
                                    {corridor.lengthKm} km highway corridor ·{' '}
                                    {scopedSummary.includedCount} included assessment segments)
                                  </p>
                                </div>
                                <CoverRouteVignetteSvg
                                  corridor={corridor}
                                  allSegments={analytics.segments}
                                  includedSegments={includedSegments}
                                />
                              </div>

                              {/* Structured Metadata Block */}
                              <div className="grid grid-cols-2 gap-3.5 rounded-lg border border-[#EADCE0] bg-[#FFFBF9] p-4 text-xs">
                                <div>
                                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#8E6576]">
                                    Prepared By
                                  </div>
                                  <div className="mt-0.5 font-semibold text-[#452637]">
                                    {(config.preparedBy || '').trim() ||
                                      'Road Safety Assessment Team'}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#8E6576]">
                                    Organisation / Authority
                                  </div>
                                  <div className="mt-0.5 font-semibold text-[#452637]">
                                    {(config.organisation || '').trim() ||
                                      'Highway Safety Review (Draft)'}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#8E6576]">
                                    Generation Date
                                  </div>
                                  <div className="mt-0.5 font-mono font-semibold text-[#452637] tabular-nums">
                                    {generatedLabel}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#8E6576]">
                                    Data Provenance
                                  </div>
                                  <div className="mt-0.5 font-semibold text-[#9A5209]">
                                    {isPreview
                                      ? 'Demonstration Mode · Preliminary Screening'
                                      : 'Verified Corridor Assessment Service'}
                                  </div>
                                </div>
                              </div>

                              {/* Interactive Table of Contents */}
                              {enabledSections.length > 0 && (
                                <div>
                                  <div className="flex items-baseline justify-between border-b border-[#EADCE0] pb-1.5 mb-2">
                                    <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#452637]">
                                      Table of Contents
                                    </h2>
                                    <span className="text-[10px] text-[#8E6576]">
                                      Select a chapter to navigate
                                    </span>
                                  </div>
                                  <nav
                                    aria-label="Report table of contents"
                                    className="divide-y divide-[#F3E7EA]"
                                  >
                                    {enabledSections.map((sec, idx) => {
                                      const isActive = activeTocSectionId === sec.id;
                                      return (
                                        <button
                                          key={sec.id}
                                          type="button"
                                          onClick={() => scrollToSection(sec.id)}
                                          className={`flex w-full items-center justify-between py-2 px-2 text-left rounded transition-colors cursor-pointer group ${
                                            isActive ? 'bg-[#FFF3EF]' : 'hover:bg-[#FFF9F7]'
                                          }`}
                                        >
                                          <span className="flex items-baseline gap-2.5">
                                            <span className="font-mono text-[11px] font-bold text-[#B83F59] tabular-nums">
                                              {String(idx + 1).padStart(2, '0')}
                                            </span>
                                            <span
                                              className={`text-[12px] font-semibold ${
                                                isActive
                                                  ? 'text-[#B83F59]'
                                                  : 'text-[#452637] group-hover:text-[#B83F59]'
                                              }`}
                                            >
                                              {sec.label}
                                            </span>
                                          </span>
                                          <span className="text-[10px] font-mono text-[#9A687A] group-hover:text-[#B83F59]">
                                            Jump →
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </nav>
                                </div>
                              )}
                            </div>

                            <div className="rounded-lg border border-[#EADCE0] bg-[#FFFBF9] p-3.5 text-[10.5px] leading-relaxed text-[#6E4458]">
                              <strong className="text-[#452637]">
                                Engineering Governance Notice:
                              </strong>{' '}
                              {isPreview
                                ? 'Prepared from SpeedTwin preliminary preview screening datasets and OpenStreetMap road geometry. Intended strictly for screening review and field verification planning; not a statutory approval or legal speed enforcement record.'
                                : 'Prepared from connected SpeedTwin corridor assessment records. Verify field conditions prior to engineering implementation.'}
                            </div>
                          </div>
                        )}

                        {/* COMPACT HEADER + FIRST SECTIONS */}
                        {page.kind === 'compact_first' && (
                          <div>
                            <div className="mb-6 border-b-2 border-[#B83F59] pb-3.5">
                              <div className="flex items-start justify-between gap-4">
                                <div>
                                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#B83F59]">
                                    SpeedTwin · {template.label}
                                  </div>
                                  <h1 className="mt-1 font-serif text-2xl font-semibold tracking-tight text-[#452637]">
                                    {reportTitle}
                                  </h1>
                                  <div className="mt-1 text-xs text-[#6E4458]">
                                    {corridor.name} · {corridor.district || 'Tamil Nadu'} (
                                    {corridor.lengthKm} km)
                                  </div>
                                </div>
                                <div className="text-right text-[10.5px] text-[#6E4458] shrink-0">
                                  <div className="font-semibold text-[#452637]">
                                    {(config.preparedBy || '').trim() || 'Safety Team'}
                                  </div>
                                  {config.organisation && <div>{config.organisation}</div>}
                                  <div className="font-mono text-[#8E6576] tabular-nums">{generatedLabel}</div>
                                </div>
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

                    {/* Restrained Running A4 Footer */}
                    <footer className="flex items-center justify-between border-t border-[#EFE3E6] bg-[#FFFDFB] px-11 py-3 text-[9.5px] text-[#7A5365]">
                      <span>
                        SpeedTwin · {corridor.code} ·{' '}
                        {isPreview ? PRELIMINARY_BANNER_TEXT : template.label}
                      </span>
                      <span className="font-mono font-semibold text-[#452637] tabular-nums">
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

      {/* Collapsible Right Page Thumbnails Rail (Optional, toggled from Floating Toolbar) */}
      <AnimatePresence>
        {showThumbnails && totalPages > 1 && (
          <motion.aside
            aria-label="Page thumbnails"
            initial={reducedMotion ? false : { x: 180, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { x: 180, opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.22, ease: MOTION_EASE.gentle }}
            className="hidden md:flex w-[156px] shrink-0 flex-col border-l border-[#E3A7AF]/65 bg-[#FFFEFD]/92 backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-b border-[#E3A7AF]/45 px-3 py-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E4458]">
                Pages ({totalPages})
              </span>
              <button
                type="button"
                onClick={() => setShowThumbnails(false)}
                aria-label="Close page thumbnails"
                className="rounded-md p-0.5 text-[#6E4458] hover:bg-[#FFF2EE] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {pages.map((p, idx) => {
                const pNum = idx + 1;
                const active = currentPage === pNum;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => scrollToPage(pNum)}
                    className={`group flex w-full flex-col items-center gap-1.5 rounded-xl border p-2 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[#B83F59] bg-[#FFF4F1] shadow-[0_4px_12px_rgba(184,63,89,0.12)]'
                        : 'border-[#E3A7AF]/55 bg-white hover:border-[#B83F59]/45'
                    }`}
                  >
                    <div className="flex h-[74px] w-[54px] flex-col justify-between rounded-[3px] border border-[#E5D3D7] bg-white p-1.5 shadow-xs">
                      <div className="h-1 w-7 rounded-full bg-[#B83F59]/80" />
                      <div className="space-y-1">
                        <div className="h-1 w-full rounded-full bg-[#452637]/20" />
                        <div className="h-1 w-4/5 rounded-full bg-[#452637]/15" />
                        <div className="h-3.5 w-full rounded-[2px] bg-[#FFF3EF] border border-[#EADCE0]" />
                      </div>
                      <div className="h-0.5 w-5 self-end rounded-full bg-[#D4A373]" />
                    </div>
                    <div className="w-full text-center">
                      <div className="font-mono text-[10px] font-bold text-[#452637] tabular-nums">
                        Page {pNum}
                      </div>
                      <div className="truncate text-[9.5px] text-[#7A5365]">{p.thumbLabel}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Compact Floating Document Toolbar (Bottom-Center of Drafting Surface) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-3">
        <div
          role="toolbar"
          aria-label="Document viewing controls"
          className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-[#E3A7AF]/80 bg-[#FFFEFD]/95 px-2.5 py-1.5 shadow-[0_12px_32px_rgba(69,38,55,0.14)] backdrop-blur-md"
        >
          {/* Page Navigation */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => scrollToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              title="Previous page"
              aria-label="Previous page"
              className="rounded-lg p-1.5 text-[#6E4458] hover:bg-[#FFF2EE] hover:text-[#452637] disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-1.5 font-mono text-[11.5px] font-semibold text-[#452637] select-none tabular-nums">
              Page {currentPage}
              <span className="text-[#9A687A]"> / {totalPages}</span>
            </span>
            <button
              type="button"
              onClick={() => scrollToPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
              title="Next page"
              aria-label="Next page"
              className="rounded-lg p-1.5 text-[#6E4458] hover:bg-[#FFF2EE] hover:text-[#452637] disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mx-1 hidden h-4 w-px bg-[#E3A7AF]/55 sm:block" />

          {/* Zoom Controls */}
          <div className="hidden sm:flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => handleStepZoom(-10)}
              title="Zoom out"
              aria-label="Zoom out"
              className="rounded-lg p-1.5 text-[#6E4458] hover:bg-[#FFF2EE] hover:text-[#452637] cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[42px] text-center font-mono text-[11.5px] font-semibold text-[#452637] select-none tabular-nums">
              {Math.round(effectiveScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => handleStepZoom(10)}
              title="Zoom in"
              aria-label="Zoom in"
              className="rounded-lg p-1.5 text-[#6E4458] hover:bg-[#FFF2EE] hover:text-[#452637] cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mx-1 hidden h-4 w-px bg-[#E3A7AF]/55 sm:block" />

          {/* Fit Page & Fit Width */}
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={handleFitPage}
              title="Fit whole A4 page"
              aria-label="Fit page"
              className={`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                fitMode === 'page'
                  ? 'bg-[#FFE8E5] text-[#B83F59]'
                  : 'text-[#6E4458] hover:bg-[#FFF6F4] hover:text-[#452637]'
              }`}
            >
              <FitPageGlyph className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Fit Page</span>
            </button>
            <button
              type="button"
              onClick={handleFitWidth}
              title="Fit document to width"
              aria-label="Fit width"
              className={`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                fitMode === 'width'
                  ? 'bg-[#FFE8E5] text-[#B83F59]'
                  : 'text-[#6E4458] hover:bg-[#FFF6F4] hover:text-[#452637]'
              }`}
            >
              <FitWidthGlyph className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Fit Width</span>
            </button>
          </div>

          {/* Optional Page Thumbnails Toggle + Fullscreen */}
          <div className="mx-1 hidden h-4 w-px bg-[#E3A7AF]/55 md:block" />
          <div className="flex items-center gap-1">
            {totalPages > 1 && (
              <button
                type="button"
                onClick={() => setShowThumbnails((v) => !v)}
                title="Toggle page thumbnails"
                aria-label="Toggle page thumbnails"
                className={`hidden md:inline-flex items-center justify-center rounded-xl p-1.5 transition-colors cursor-pointer ${
                  showThumbnails
                    ? 'bg-[#FFE8E5] text-[#B83F59]'
                    : 'text-[#6E4458] hover:bg-[#FFF6F4] hover:text-[#452637]'
                }`}
              >
                <ThumbnailsRailGlyph className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleFullscreen}
              title={fullscreenPreview ? 'Exit fullscreen preview' : 'Fullscreen preview'}
              aria-label={fullscreenPreview ? 'Exit fullscreen preview' : 'Fullscreen preview'}
              className={`inline-flex items-center justify-center rounded-xl p-1.5 transition-colors cursor-pointer ${
                fullscreenPreview
                  ? 'bg-[#FFE8E5] text-[#B83F59]'
                  : 'text-[#6E4458] hover:bg-[#FFF6F4] hover:text-[#452637]'
              }`}
            >
              {fullscreenPreview ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>

            {/* Show direct Export PDF button in toolbar ONLY when toolkit is hidden (fullscreen) */}
            {fullscreenPreview && (
              <button
                type="button"
                disabled={isSpecialised || generatingPdf || includedSegments.length === 0}
                onClick={onDownloadPdf}
                data-sparkle-variant="reports"
                className="ml-1 inline-flex items-center gap-1.5 rounded-xl bg-[#B83F59] px-3 py-1.5 text-[11.5px] font-bold text-[#FFFDF9] hover:bg-[#9E324A] disabled:opacity-45 cursor-pointer"
              >
                <DownloadTrayGlyph className="h-3.5 w-3.5" />
                <span>{generatingPdf ? 'Exporting…' : 'Export PDF'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
