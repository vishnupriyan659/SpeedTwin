import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  X,
  ArrowUpRight,
} from 'lucide-react';
import { DECISION_META } from '../adapters/previewDataAdapter.js';
import { MOTION_EASE } from '../motion/motionTokens.js';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  InspectorSkeleton,
  MaskedReveal,
  useReducedMotionPref,
} from './MotionPrimitives.jsx';
import { LandmarkGlyph } from './MapLandmarkIcons.jsx';
import {
  ReviewSegmentsAction,
  OpenEvidenceAction,
} from './HandcraftedControls.jsx';
import DataProvenanceBadge from './DataProvenanceBadge.jsx';
import { isBackendConfigured } from '../services/speedtwinApiClient.js';
import { useAppStore } from '../store/useAppStore.js';

/**
 * Accessible high-contrast semantic road safety label colours on Blossom Pink (#FFD5D5 / #FFE5E5).
 * Paired with distinct geometric status glyphs so road safety risk colours stay 100%
 * unambiguous alongside the Pastel Strawberry / Raspberry brand identity.
 */
export const DECISION_TEXT_ON_BLOSSOM = {
  MONITOR: '#0B6B50',
  VERIFY_FIRST: '#8C4900',
  PRIORITY_REVIEW: '#B81429',
  CANNOT_ASSESS: '#4A5264',
};

/**
 * Distinct Geometric Road Safety Status Glyph
 *
 * Ensures Priority Risk Red (#FF4D61) is immediately distinguishable from pastel brand reds
 * by combining its independent saturated colour with a clear hazard triangle silhouette.
 */
export function SafetyStatusGlyph({ decision, size = 12 }) {
  const meta = DECISION_META[decision] || DECISION_META.CANNOT_ASSESS;

  if (decision === 'PRIORITY_REVIEW') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M6 1.2L11 10.2H1L6 1.2Z"
          fill={meta.color}
          stroke="#452637"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
        <path d="M6 4.5V7.1M6 8.5V8.9" stroke="#FFF8F8" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }

  if (decision === 'VERIFY_FIRST') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M6 1L11 6L6 11L1 6L6 1Z"
          fill={meta.color}
          stroke="#452637"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
        <circle cx="6" cy="6" r="1.35" fill="#452637" />
      </svg>
    );
  }

  if (decision === 'MONITOR') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="6" cy="6" r="4.6" fill={meta.color} stroke="#452637" strokeWidth="0.9" />
        <path
          d="M4.1 6.1L5.4 7.4L8.1 4.6"
          stroke="#133A2E"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
      <circle
        cx="6"
        cy="6"
        r="4.3"
        fill={meta.color}
        stroke="#452637"
        strokeWidth="0.9"
        strokeDasharray="2 1.2"
      />
    </svg>
  );
}

function formatSpeedValue(value, missingLabel) {
  if (value === null || value === undefined) return missingLabel;
  return `${value} km/h`;
}

function getRoadClassification(corridor) {
  if (!corridor) return 'Rural highway corridor';
  if (corridor.code?.startsWith('NH')) return 'National Highway · 2-lane undivided';
  if (corridor.code?.startsWith('SH')) return 'State Highway · 2-lane rural';
  return 'Regional highway corridor';
}

function SpeedMetricRow({
  label,
  subLabel,
  value,
  missingText,
  barColor,
  maxSpeed = 100,
  delay = 0,
}) {
  const hasNum = typeof value === 'number' && Number.isFinite(value);
  const pct = hasNum ? Math.min(100, Math.max(8, Math.round((value / maxSpeed) * 100))) : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className="text-[#6E4458]">
          {label}
          {subLabel && <span className="ml-1 text-[11px] text-[#6E4458]/80">{subLabel}</span>}
        </span>
        <span
          className={`st-type-num text-[13.5px] font-semibold ${
            hasNum ? 'text-[#452637]' : 'text-[#6E4458]/85'
          }`}
        >
          {hasNum ? <AnimatedNumber value={value} suffix=" km/h" duration={240} /> : missingText}
        </span>
      </div>
      {hasNum ? (
        <AnimatedProgressBar
          percent={pct}
          color={barColor}
          delay={delay}
          heightClass="h-[4px]"
          trackClass="bg-[#F2BDC5]"
        />
      ) : (
        <div className="h-[4px] w-full overflow-hidden rounded-full bg-[#F2BDC5]">
          <div className="h-full w-full bg-[repeating-linear-gradient(90deg,rgba(110,68,88,0.28)_0px,rgba(110,68,88,0.28)_4px,transparent_4px,transparent_8px)]" />
        </div>
      )}
    </div>
  );
}

const RISK_CATEGORIES = ['MONITOR', 'VERIFY_FIRST', 'PRIORITY_REVIEW', 'CANNOT_ASSESS'];

/**
 * Pastel Editorial Corridor Summary <-> Segment Inspection Workspace
 *
 * - Blossom Pink (#FFD5D5) & Soft Blush (#FFE5E5) reading surfaces with Deep Berry (#452637) ink
 * - Independent road safety colours with distinct SafetyStatusGlyph shapes & WCAG AA text labels
 * - Smooth in-place transition between Corridor Summary and Segment Inspection
 */
export default function SegmentSummary({
  bundle,
  segment,
  compactFloating = false,
  loading = false,
}) {
  const reducedMotion = useReducedMotionPref();
  const hoveredSegmentId = useAppStore((s) => s.hoveredSegmentId);
  const setHoveredSegment = useAppStore((s) => s.setHoveredSegment);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const setDecisionFilter = useAppStore((s) => s.setDecisionFilter);
  const toggleDecisionFilter = useAppStore((s) => s.toggleDecisionFilter);
  const hoveredDecisionCategory = useAppStore((s) => s.hoveredDecisionCategory);
  const setHoveredDecisionCategory = useAppStore((s) => s.setHoveredDecisionCategory);
  const openInspectorDrawer = useAppStore((s) => s.openInspectorDrawer);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const openCorridorInAnalytics = useAppStore((s) => s.openCorridorInAnalytics);

  if (!bundle) {
    if (loading && !compactFloating) {
      return <InspectorSkeleton />;
    }
    return null;
  }

  const roadClass = getRoadClassification(bundle.corridor);
  const backendLive = isBackendConfigured();

  // Compact Floating Plate (if invoked in fullscreen mode)
  if (compactFloating) {
    if (!segment) return null;
    const meta = DECISION_META[segment.decision] || DECISION_META.CANNOT_ASSESS;
    const labelColor = DECISION_TEXT_ON_BLOSSOM[segment.decision] || '#452637';
    const postedDisplay = formatSpeedValue(segment.recordedPostedLimitKmh, 'Not recorded');
    const benchmarkDisplay =
      segment.preliminaryBenchmarkKmh !== null && segment.preliminaryBenchmarkKmh !== undefined
        ? `${segment.preliminaryBenchmarkKmh} km/h`
        : segment.decision === 'CANNOT_ASSESS'
          ? 'Unavailable'
          : 'Pending';

    return (
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: MOTION_EASE.out }}
        className="w-[280px] rounded-[12px] border border-[#E3A7AF] bg-[#FFD5D5] p-3.5 text-[#452637] shadow-xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-editorial text-[16px] font-medium tabular-nums text-[#452637]">
                Segment <AnimatedNumber value={segment.segmentNumber} duration={180} />
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap">
                <SafetyStatusGlyph decision={segment.decision} size={11} />
                <span style={{ color: labelColor }}>{meta.shortLabel}</span>
              </span>
            </div>
            <p className="mt-0.5 truncate text-[12px] text-[#6E4458]">{segment.roadContext}</p>
          </div>
          <button
            type="button"
            onClick={deselectSegment}
            aria-label="Close segment selection"
            className="st-interactive st-focus-ring flex h-6 w-6 items-center justify-center rounded-md text-[#6E4458] hover:bg-[#FFB3B8] hover:text-[#452637] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#E3A7AF] pt-2.5 text-[11.5px]">
          <div>
            <div className="text-[10.5px] text-[#6E4458]">Posted limit</div>
            <div className="mt-0.5 st-type-num font-semibold text-[#452637]">
              {postedDisplay}
            </div>
          </div>
          <div>
            <div className="text-[10.5px] text-[#6E4458]">Benchmark</div>
            <div className="mt-0.5 st-type-num font-semibold text-[#B83F59]">
              {benchmarkDisplay}
            </div>
          </div>
        </div>

        <div className="mt-3">
          <OpenEvidenceAction
            onClick={() => openInspectorDrawer('risk')}
            label="Open evidence"
            reducedMotion={reducedMotion}
          />
        </div>
      </motion.div>
    );
  }

  const counts = bundle.summary.decisionCounts;
  const totalSegments = Math.max(1, bundle.corridor.segmentCount || bundle.segments.length || 1);
  const flaggedCount = (counts.PRIORITY_REVIEW || 0) + (counts.VERIFY_FIRST || 0);
  const filteredSegments =
    decisionFilter !== 'ALL'
      ? bundle.segments.filter((s) => s.decision === decisionFilter).slice(0, 12)
      : bundle.segments
          .filter((s) => s.decision === 'PRIORITY_REVIEW' || s.decision === 'VERIFY_FIRST')
          .slice(0, 8);
  const activeFilterMeta = decisionFilter !== 'ALL' ? DECISION_META[decisionFilter] : null;

  const segIndex = segment ? bundle.segments.findIndex((s) => s.id === segment.id) : -1;
  const prevSeg = segIndex > 0 ? bundle.segments[segIndex - 1] : null;
  const nextSeg =
    segIndex >= 0 && segIndex < bundle.segments.length - 1 ? bundle.segments[segIndex + 1] : null;

  const meta = segment ? DECISION_META[segment.decision] || DECISION_META.CANNOT_ASSESS : null;
  const verdictTextColor = segment
    ? DECISION_TEXT_ON_BLOSSOM[segment.decision] || '#452637'
    : '#452637';
  const benchmarkMissing = segment?.decision === 'CANNOT_ASSESS' ? 'Unavailable' : 'Pending';

  const operatingSpeedVal = segment
    ? useSyntheticSpeedDemo
      ? segment.syntheticDemoSpeedKmh
      : segment.operatingSpeedKmh
    : null;

  const nearbyPois = segment
    ? bundle.landmarks.filter((lm) => Math.abs(lm.segmentNumber - segment.segmentNumber) <= 8)
    : [];

  const contributors = segment?.riskContributors || [];
  const recommendations = (segment?.recommendations || []).slice(0, 3);
  const evidenceColor = segment
    ? segment.evidenceCompletenessPct >= 75
      ? '#149B72'
      : segment.evidenceCompletenessPct >= 50
        ? '#D97B0C'
        : '#D9263D'
    : '#B83F59';

  const handleReviewSegments = () => {
    const target =
      bundle.segments.find((s) => s.decision === 'PRIORITY_REVIEW') ||
      bundle.segments.find((s) => s.decision === 'VERIFY_FIRST') ||
      bundle.segments[0];
    if (target) {
      selectSegment(target.id, { focusCamera: true });
    }
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[#FFD5D5] text-[#452637]">
      <AnimatePresence mode="wait" initial={false}>
        {!segment ? (
          /* ================= CORRIDOR SUMMARY WORKSPACE ================= */
          <motion.div
            key={`corridor-summary-${bundle.corridor.id}`}
            initial={reducedMotion ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -8 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: MOTION_EASE.expo }}
            className="flex h-full min-h-0 w-full flex-col"
          >
            <div className="flex-1 overflow-y-auto st-scroll-blossom divide-y divide-[#E3A7AF]/80">
              {/* 1. Expressive Corridor Identity */}
              <div className="px-4 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-baseline gap-1.5 text-[#B83F59]">
                    <span className="font-sign text-[13.5px] tracking-[0.04em]">
                      {bundle.corridor.code}
                    </span>
                    <span className="text-[#E3A7AF]">·</span>
                    <span className="st-type-num text-[11.5px] font-semibold">
                      {bundle.corridor.lengthKm} km
                    </span>
                  </span>
                  <DataProvenanceBadge
                    state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                    compact
                  />
                </div>
                <h2 className="mt-1 font-editorial text-[22px] font-medium leading-[1.18] text-[#452637]">
                  <MaskedReveal revealKey={bundle.corridor.id}>
                    {bundle.corridor.startLabel} – {bundle.corridor.endLabel}
                  </MaskedReveal>
                </h2>
                <p className="mt-1 text-[12px] text-[#6E4458]">
                  {roadClass}
                  <span className="mx-1.5 text-[#E3A7AF]">·</span>
                  <span className="st-type-num font-medium">
                    <AnimatedNumber
                      value={bundle.corridor.segmentCount}
                      suffix=" segments"
                      duration={300}
                    />
                  </span>
                </p>
              </div>

              {/* 2. Evidence Completeness */}
              <div className="px-4 py-3">
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#6E4458]">
                    Evidence coverage
                  </span>
                  <span className="st-type-num text-[14px] font-bold text-[#B83F59]">
                    <AnimatedNumber
                      value={bundle.summary.avgEvidenceCompletenessPct}
                      suffix="%"
                      duration={320}
                    />
                  </span>
                </div>
                <AnimatedProgressBar
                  percent={bundle.summary.avgEvidenceCompletenessPct}
                  color="#B83F59"
                  heightClass="h-[4px]"
                  delay={0.04}
                  trackClass="bg-[#F2BDC5]"
                />
              </div>

              {/* 3. Risk Distribution */}
              <div className="px-4 py-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h3 className="font-display text-[13px] font-semibold text-[#452637]">
                    Risk distribution
                  </h3>
                  {decisionFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setDecisionFilter('ALL')}
                      className="st-focus-ring text-[11.5px] font-semibold text-[#B83F59] hover:text-[#9E324A] transition-colors cursor-pointer"
                    >
                      Show all
                    </button>
                  )}
                </div>

                {/* Proportional Risk Strip */}
                <div
                  className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-[4px] bg-[#FFE5E5] p-[1px] border border-[#E3A7AF]"
                  role="group"
                  aria-label="Filter corridor by risk classification"
                >
                  {RISK_CATEGORIES.map((key) => {
                    const count = counts[key] || 0;
                    if (count <= 0) return null;
                    const m = DECISION_META[key];
                    const widthPct = (count / totalSegments) * 100;
                    const isActive = decisionFilter === key;
                    const isCatHovered = hoveredDecisionCategory === key;
                    const isDimmed =
                      (decisionFilter !== 'ALL' && !isActive && !isCatHovered) ||
                      (hoveredDecisionCategory && !isCatHovered && !isActive);

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleDecisionFilter(key)}
                        onMouseEnter={() => setHoveredDecisionCategory(key)}
                        onMouseLeave={() => setHoveredDecisionCategory(null)}
                        aria-label={`Filter by ${m.label}: ${count} segments`}
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: m.color,
                        }}
                        className={`h-full rounded-[2px] transition-opacity duration-150 cursor-pointer ${
                          isDimmed ? 'opacity-28' : 'opacity-100'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Distinct Classification Rows with Geometric Glyphs */}
                <div className="mt-2.5 divide-y divide-[#E3A7AF]/55">
                  {RISK_CATEGORIES.map((key) => {
                    const count = counts[key] || 0;
                    const m = DECISION_META[key];
                    const textColor = DECISION_TEXT_ON_BLOSSOM[key] || '#452637';
                    const sharePct = Math.round((count / totalSegments) * 100);
                    const isActive = decisionFilter === key;
                    const isCatHovered = hoveredDecisionCategory === key;
                    const isDimmed = decisionFilter !== 'ALL' && !isActive && !isCatHovered;

                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => toggleDecisionFilter(key)}
                        onMouseEnter={() => setHoveredDecisionCategory(key)}
                        onMouseLeave={() => setHoveredDecisionCategory(null)}
                        className={`st-focus-ring -mx-2 flex w-[calc(100%+16px)] items-center justify-between gap-2 rounded-[7px] px-2 py-1.5 text-left transition-colors duration-150 cursor-pointer ${
                          isActive
                            ? 'bg-[#FFB3B8] text-[#452637]'
                            : isCatHovered
                              ? 'bg-[#FFE5E5] text-[#452637]'
                              : 'text-[#452637] hover:bg-[#FFE5E5]'
                        } ${isDimmed ? 'opacity-45 hover:opacity-100' : 'opacity-100'}`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <SafetyStatusGlyph decision={key} size={12} />
                          <span
                            className="truncate text-[12.5px] font-semibold"
                            style={{ color: textColor }}
                          >
                            {m.shortLabel}
                          </span>
                        </span>
                        <span className="flex items-baseline gap-2.5 shrink-0 st-type-num">
                          <span className="text-[13.5px] font-bold text-[#452637]">
                            <AnimatedNumber value={count} duration={280} />
                          </span>
                          <span className="w-8 text-right text-[11.5px] text-[#6E4458]">
                            {sharePct}%
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Flagged Locations List */}
              <div className="px-4 py-3.5">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-[13px] font-semibold text-[#452637]">
                    {activeFilterMeta
                      ? `${activeFilterMeta.shortLabel} segments`
                      : 'Priority locations'}
                  </h3>
                  <span className="st-type-num text-[11px] text-[#6E4458]">
                    {filteredSegments.length} shown
                  </span>
                </div>

                {filteredSegments.length === 0 ? (
                  <div className="py-4 text-center text-[12px] text-[#6E4458]">
                    <p>No segments in this classification on {bundle.corridor.code}.</p>
                    <button
                      type="button"
                      onClick={() => setDecisionFilter('ALL')}
                      className="mt-2 font-semibold text-[#B83F59] underline underline-offset-4 hover:text-[#9E324A] cursor-pointer"
                    >
                      Show all segments
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E3A7AF]/55">
                    {filteredSegments.map((s) => {
                      const isHovered = hoveredSegmentId === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => selectSegment(s.id, { focusCamera: true })}
                          onMouseEnter={() => setHoveredSegment(s.id, 'list')}
                          onMouseLeave={() => setHoveredSegment(null)}
                          className={`group st-focus-ring -mx-2 flex w-[calc(100%+16px)] items-center justify-between gap-2 rounded-[7px] px-2 py-2 text-left transition-colors duration-150 cursor-pointer ${
                            isHovered ? 'bg-[#FFB3B8]' : 'hover:bg-[#FFE5E5]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <SafetyStatusGlyph decision={s.decision} size={11} />
                              <span className="st-type-num text-[12.5px] font-semibold text-[#452637]">
                                Segment {s.segmentNumber}
                              </span>
                              <span className="st-type-num text-[11px] text-[#6E4458]">
                                {s.startKm.toFixed(2)} km
                              </span>
                            </div>
                            <div className="mt-0.5 truncate pl-[19px] text-[11.5px] text-[#6E4458]">
                              {s.roadContext}
                            </div>
                          </div>

                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#6E4458] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#B83F59]" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Handcrafted Primary Action Footer */}
            <div className="shrink-0 border-t border-[#E3A7AF] bg-[#FFB3B8]/65 px-4 py-3">
              <ReviewSegmentsAction
                onClick={handleReviewSegments}
                label="Review segments"
                count={flaggedCount}
                reducedMotion={reducedMotion}
              />
            </div>
          </motion.div>
        ) : (
          /* ================= CHOREOGRAPHED IN-PLACE SEGMENT INSPECTION ================= */
          <motion.div
            key="segment-inspection-view"
            initial={reducedMotion ? false : { opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 10 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.expo }}
            className="flex h-full min-h-0 w-full flex-col"
          >
            {/* Sub-header: Return to Corridor Summary + Prev/Next Segment Stepper */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E3A7AF] bg-[#FFB3B8]/65 px-3 py-2">
              <button
                type="button"
                onClick={deselectSegment}
                className="group st-focus-ring inline-flex items-center gap-1.5 rounded-[7px] px-2 py-1 text-[12px] font-semibold text-[#B83F59] transition-colors hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" />
                <span>Corridor summary</span>
              </button>

              <div className="flex items-center gap-1">
                <span className="mr-1 st-type-num text-[11.5px] font-medium text-[#6E4458]">
                  {segIndex + 1}/{bundle.segments.length}
                </span>
                <button
                  type="button"
                  data-sparkle-variant="step-prev"
                  disabled={!prevSeg}
                  onClick={() => prevSeg && selectSegment(prevSeg.id, { focusCamera: true })}
                  aria-label="Previous segment"
                  className="group st-interactive st-focus-ring relative flex h-7 w-7 items-center justify-center rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFD5D5] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-1 h-[1.5px] w-1.5 rounded-full bg-[#B83F59] opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-75"
                  />
                </button>
                <button
                  type="button"
                  data-sparkle-variant="step-next"
                  disabled={!nextSeg}
                  onClick={() => nextSeg && selectSegment(nextSeg.id, { focusCamera: true })}
                  aria-label="Next segment"
                  className="group st-interactive st-focus-ring relative flex h-7 w-7 items-center justify-center rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFD5D5] disabled:opacity-35 cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1 h-[1.5px] w-1.5 rounded-full bg-[#B83F59] opacity-0 transition-all duration-150 group-hover:-translate-x-0.5 group-hover:opacity-75"
                  />
                  <ChevronRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>

            {/* Structured Reading Body */}
            <div className="flex-1 overflow-y-auto st-scroll-blossom divide-y divide-[#E3A7AF]/80">
              {/* 1. Segment Identity */}
              <div className="px-4 py-3.5">
                <div className="flex items-center justify-between gap-2 st-type-num text-[11.5px] text-[#6E4458]">
                  <span className="font-sign text-[13.5px] tracking-[0.04em] text-[#B83F59]">
                    {bundle.corridor.code}
                  </span>
                  <span>
                    <AnimatedNumber value={segment.startKm} decimals={2} duration={200} />–
                    <AnimatedNumber value={segment.endKm} decimals={2} duration={200} /> km
                  </span>
                </div>

                <h2 className="mt-0.5 font-editorial text-[25px] font-medium leading-[1.14] text-[#452637] tabular-nums">
                  <MaskedReveal revealKey={segment.id}>
                    Segment {segment.segmentNumber}
                  </MaskedReveal>
                </h2>

                <p className="mt-1 text-[12.5px] text-[#6E4458]">{segment.roadContext}</p>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold">
                    <SafetyStatusGlyph decision={segment.decision} size={13} />
                    <span style={{ color: verdictTextColor }}>{meta.label}</span>
                  </span>
                  <span className="text-[11px] text-[#6E4458]">{segment.verificationStatus}</span>
                </div>
              </div>

              {/* 2. Speed Profile */}
              <div className="px-4 py-3.5 space-y-3">
                <h3 className="font-display text-[13px] font-semibold text-[#452637]">
                  Speed profile
                </h3>

                <SpeedMetricRow
                  label="Recorded posted limit"
                  value={segment.recordedPostedLimitKmh}
                  missingText="Not recorded"
                  barColor="#6E4458"
                  delay={0.02}
                />

                <SpeedMetricRow
                  label="Preliminary benchmark"
                  value={segment.preliminaryBenchmarkKmh}
                  missingText={benchmarkMissing}
                  barColor="#B83F59"
                  delay={0.05}
                />

                <SpeedMetricRow
                  label="Operating speed"
                  subLabel={useSyntheticSpeedDemo ? '(Demo)' : '(85th pct)'}
                  value={operatingSpeedVal}
                  missingText="Unavailable"
                  barColor={
                    operatingSpeedVal &&
                    segment.preliminaryBenchmarkKmh &&
                    operatingSpeedVal > segment.preliminaryBenchmarkKmh + 8
                      ? '#D9263D'
                      : '#D97B0C'
                  }
                  delay={0.08}
                />
              </div>

              {/* 3. Supporting Evidence */}
              <div className="px-4 py-3">
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-[13px] font-semibold text-[#452637]">
                    Supporting evidence
                  </h3>
                  <span className="st-type-num text-[14px] font-bold text-[#452637]">
                    <AnimatedNumber
                      value={segment.evidenceCompletenessPct}
                      suffix="%"
                      duration={240}
                    />
                  </span>
                </div>
                <AnimatedProgressBar
                  percent={segment.evidenceCompletenessPct}
                  color={evidenceColor}
                  heightClass="h-[4px]"
                  delay={0.06}
                  trackClass="bg-[#F2BDC5]"
                />
              </div>

              {/* 4. Reasons for Classification */}
              {contributors.length > 0 && (
                <div className="px-4 py-3.5 space-y-2.5">
                  <h3 className="font-display text-[13px] font-semibold text-[#452637]">
                    Reasons for classification
                  </h3>
                  <div className="space-y-2.5">
                    {contributors.slice(0, 3).map((rc, idx) => {
                      const pct = Math.round((rc.weight || 0) * 100);
                      const barColor =
                        rc.severity === 'high'
                          ? '#D9263D'
                          : rc.severity === 'medium'
                            ? '#D97B0C'
                            : '#149B72';
                      return (
                        <div key={`${segment.id}-rc-${idx}`} className="space-y-1">
                          <div className="flex items-baseline justify-between gap-2 text-[12px]">
                            <span className="text-[#6E4458] leading-snug">{rc.factor}</span>
                            <span className="shrink-0 st-type-num text-[11.5px] font-semibold text-[#452637]">
                              <AnimatedNumber value={pct} suffix="%" duration={220} />
                            </span>
                          </div>
                          <AnimatedProgressBar
                            percent={pct}
                            color={barColor}
                            heightClass="h-[3px]"
                            delay={0.03 + idx * 0.03}
                            trackClass="bg-[#F2BDC5]"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 5. Nearby Landmarks */}
              {nearbyPois.length > 0 && (
                <div className="px-4 py-3.5">
                  <h3 className="mb-2 font-display text-[13px] font-semibold text-[#452637]">
                    Nearby locations
                  </h3>
                  <div className="divide-y divide-[#E3A7AF]/55">
                    {nearbyPois.slice(0, 4).map((poi) => {
                      const targetSeg = bundle.segments.find(
                        (s) => s.segmentNumber === poi.segmentNumber
                      );
                      const isHovered = Boolean(targetSeg && hoveredSegmentId === targetSeg.id);
                      return (
                        <button
                          key={poi.id}
                          type="button"
                          onClick={() => {
                            if (targetSeg) selectSegment(targetSeg.id, { focusCamera: true });
                          }}
                          onMouseEnter={() => targetSeg && setHoveredSegment(targetSeg.id, 'list')}
                          onMouseLeave={() => setHoveredSegment(null)}
                          className={`st-focus-ring -mx-2 flex w-[calc(100%+16px)] items-center justify-between gap-2 rounded-[7px] px-2 py-2 text-left text-[12px] transition-colors cursor-pointer ${
                            isHovered
                              ? 'bg-[#FFB3B8] text-[#452637]'
                              : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <LandmarkGlyph type={poi.type} size={17} className="shrink-0" />
                            <span className="truncate font-medium text-[#452637]">{poi.label}</span>
                          </span>
                          <span className="shrink-0 st-type-num text-[11.5px] font-semibold text-[#B83F59]">
                            Seg {poi.segmentNumber}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 6. Recommended Actions */}
              {recommendations.length > 0 && (
                <div className="px-4 py-3.5">
                  <h3 className="mb-2 font-display text-[13px] font-semibold text-[#452637]">
                    Recommended actions
                  </h3>
                  <div className="divide-y divide-[#E3A7AF]/55">
                    {recommendations.map((rec, idx) => (
                      <div key={`${segment.id}-rec-${idx}`} className="py-2 first:pt-0 last:pb-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[12px] font-semibold text-[#452637] leading-snug">
                            {rec.title}
                          </span>
                          {rec.priority && (
                            <span className="shrink-0 text-[11px] font-semibold text-[#B83F59]">
                              {rec.priority}
                            </span>
                          )}
                        </div>
                        {rec.rationale && (
                          <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#6E4458]">
                            {rec.rationale}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Segment Inspection Footer */}
            <div className="shrink-0 border-t border-[#E3A7AF] bg-[#FFB3B8]/65 px-4 py-3 space-y-2">
              <OpenEvidenceAction
                onClick={() => openInspectorDrawer('risk')}
                label="Open full evidence"
                reducedMotion={reducedMotion}
              />
              <button
                type="button"
                onClick={() => openCorridorInAnalytics(bundle.corridor.id, segment.id, 'risk')}
                className="group st-focus-ring flex h-7 w-full items-center justify-center gap-1.5 rounded-[7px] text-[12px] font-semibold text-[#452637] hover:bg-[#FFE5E5] hover:text-[#B83F59] transition-colors cursor-pointer"
              >
                <span>View segment in Analytics</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#B83F59] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
