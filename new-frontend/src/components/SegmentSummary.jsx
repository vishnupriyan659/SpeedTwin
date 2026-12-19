import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUpRight,
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  X,
  GraduationCap,
  Cross,
  GitFork,
  Bus,
  Footprints,
  Layers,
  Box,
  Gauge,
  ShieldAlert,
  Wrench,
  MapPin,
  RotateCcw,
  BarChart3,
} from 'lucide-react';
import { DECISION_META } from '../adapters/previewDataAdapter.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import { MOTION_EASE } from '../motion/motionTokens.js';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  InspectorSkeleton,
  useReducedMotionPref,
} from './MotionPrimitives.jsx';
import DataProvenanceBadge from './DataProvenanceBadge.jsx';
import { isBackendConfigured } from '../services/speedtwinApiClient.js';
import { useAppStore } from '../store/useAppStore.js';

function formatSpeedValue(value, missingLabel) {
  if (value === null || value === undefined) return missingLabel;
  return `${value} km/h`;
}

function getRoadClassification(corridor) {
  if (!corridor) return 'Rural Highway Corridor';
  if (corridor.code?.startsWith('NH')) {
    return 'National Highway · 2-Lane Undivided';
  }
  if (corridor.code?.startsWith('SH')) {
    return 'State Highway · 2-Lane Rural';
  }
  return 'Regional Highway Corridor';
}

function SmallPoiIcon({ type }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  if (type === 'school') return <GraduationCap className={`${cls} text-[#FFB547]`} />;
  if (type === 'hospital') return <Cross className={`${cls} text-[#FF4757]`} />;
  if (type === 'junction') return <GitFork className={`${cls} text-[#35DFC0]`} />;
  if (type === 'bus_stop') return <Bus className={`${cls} text-[#3478F6]`} />;
  return <Footprints className={`${cls} text-[#A3B9BE]`} />;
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
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span className="text-[#A3B9BE]">
          {label}
          {subLabel && <span className="ml-1 text-[10px] text-[#7D989F]">{subLabel}</span>}
        </span>
        <span
          className={`font-display font-bold tabular-nums ${
            hasNum ? 'text-[#F4F8FA]' : 'text-[#8FA8AE]'
          }`}
        >
          {hasNum ? <AnimatedNumber value={value} suffix=" km/h" duration={300} /> : missingText}
        </span>
      </div>
      {hasNum ? (
        <AnimatedProgressBar percent={pct} color={barColor} delay={delay} />
      ) : (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
          <div className="h-full w-full bg-[repeating-linear-gradient(90deg,rgba(148,163,184,0.22)_0px,rgba(148,163,184,0.22)_4px,transparent_4px,transparent_8px)]" />
        </div>
      )}
    </div>
  );
}

const RISK_CATEGORIES = ['MONITOR', 'VERIFY_FIRST', 'PRIORITY_REVIEW', 'CANNOT_ASSESS'];

export default function SegmentSummary({
  bundle,
  segment,
  compactFloating = false,
  loading = false,
}) {
  const reducedMotion = useReducedMotionPref();
  const mapMode = useAppStore((s) => s.mapMode);
  const hoveredSegmentId = useAppStore((s) => s.hoveredSegmentId);
  const setHoveredSegment = useAppStore((s) => s.setHoveredSegment);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const setDecisionFilter = useAppStore((s) => s.setDecisionFilter);
  const toggleDecisionFilter = useAppStore((s) => s.toggleDecisionFilter);
  const hoveredDecisionCategory = useAppStore((s) => s.hoveredDecisionCategory);
  const setHoveredDecisionCategory = useAppStore((s) => s.setHoveredDecisionCategory);
  const openInspectorDrawer = useAppStore((s) => s.openInspectorDrawer);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const mobileSheetExpanded = useAppStore((s) => s.mobileSheetExpanded);
  const setMobileSheetExpanded = useAppStore((s) => s.setMobileSheetExpanded);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const inspectSegmentIn3D = useAppStore((s) => s.inspectSegmentIn3D);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const openCorridorInAnalytics = useAppStore((s) => s.openCorridorInAnalytics);

  if (!bundle) {
    if (loading && !compactFloating) {
      return <InspectorSkeleton />;
    }
    return null;
  }

  const roadClass = getRoadClassification(bundle.corridor);

  // Compact Floating Dark Card (Distraction-Free Fullscreen Mode)
  if (compactFloating) {
    if (!segment) return null;
    const meta = DECISION_META[segment.decision] || DECISION_META.CANNOT_ASSESS;
    const postedDisplay = formatSpeedValue(segment.recordedPostedLimitKmh, 'Unknown');
    const benchmarkDisplay =
      segment.preliminaryBenchmarkKmh !== null && segment.preliminaryBenchmarkKmh !== undefined
        ? `${segment.preliminaryBenchmarkKmh} km/h`
        : segment.decision === 'CANNOT_ASSESS'
          ? 'Unavailable'
          : 'Pending';

    return (
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 6, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.out }}
        className="w-[276px] rounded-2xl border border-white/14 bg-[#082C35]/95 p-3.5 text-[#F4F8FA] shadow-2xl backdrop-blur-md"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-extrabold tabular-nums">
                Segment <AnimatedNumber value={segment.segmentNumber} duration={220} />
              </h2>
              <span
                style={{
                  backgroundColor: meta.softBg,
                  color: meta.softText,
                  borderColor: meta.borderColor,
                }}
                className="rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap transition-colors duration-200"
              >
                {meta.shortLabel}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[#B7CCD1]">{segment.roadContext}</p>
          </div>
          <button
            type="button"
            onClick={deselectSegment}
            aria-label="Close segment selection"
            className="st-interactive st-focus-ring flex h-6 w-6 items-center justify-center rounded-lg text-[#A3B9BE] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl bg-[#031C24]/90 px-2.5 py-2 text-[11px] tabular-nums">
          <div>
            <div className="text-[10px] text-[#8FA8AE]">Posted limit</div>
            <div className="font-display font-bold text-[#F4F8FA]">{postedDisplay}</div>
          </div>
          <div>
            <div className="text-[10px] text-[#8FA8AE]">Benchmark</div>
            <div className="font-display font-bold text-[#35DFC0]">{benchmarkDisplay}</div>
          </div>
        </div>

        <div className="mt-2.5 flex items-center gap-1.5">
          {FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && mapMode !== '3d' && (
            <button
              type="button"
              onClick={() => inspectSegmentIn3D(segment.id)}
              className="st-interactive st-focus-ring flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#35DFC0]/40 bg-[#35DFC0]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[#35DFC0] hover:bg-[#35DFC0]/20 cursor-pointer"
            >
              <Box className="h-3.5 w-3.5" />
              <span>3D Lift</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openInspectorDrawer('risk')}
            className="st-interactive st-focus-ring flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#35DFC0] px-2.5 py-1.5 text-[11px] font-bold text-[#031C24] hover:bg-[#5ef0d3] cursor-pointer"
          >
            <span>Evidence</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </motion.div>
    );
  }

  // Overview computations
  const counts = bundle.summary.decisionCounts;
  const totalSegments = Math.max(1, bundle.corridor.segmentCount || bundle.segments.length || 1);
  const filteredSegments =
    decisionFilter !== 'ALL'
      ? bundle.segments.filter((s) => s.decision === decisionFilter).slice(0, 8)
      : bundle.segments
          .filter((s) => s.decision === 'PRIORITY_REVIEW' || s.decision === 'VERIFY_FIRST')
          .slice(0, 6);
  const activeFilterMeta = decisionFilter !== 'ALL' ? DECISION_META[decisionFilter] : null;

  // Selected Segment computations
  const meta = segment ? DECISION_META[segment.decision] || DECISION_META.CANNOT_ASSESS : null;
  const postedDisplay = segment
    ? formatSpeedValue(segment.recordedPostedLimitKmh, 'Unknown')
    : 'Unknown';
  const benchmarkMissing = segment?.decision === 'CANNOT_ASSESS' ? 'Unavailable' : 'Pending';
  const benchmarkDisplay =
    segment && segment.preliminaryBenchmarkKmh !== null && segment.preliminaryBenchmarkKmh !== undefined
      ? `${segment.preliminaryBenchmarkKmh} km/h`
      : benchmarkMissing;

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
      ? '#35DFC0'
      : segment.evidenceCompletenessPct >= 50
        ? '#FFB547'
        : '#FF4757'
    : '#35DFC0';

  return (
    <>
      {/* Desktop Persistent Layered Analytical Instrument Shell */}
      <aside
        aria-label={segment ? 'Selected segment inspector' : 'Corridor screening overview'}
        className="hidden md:flex relative h-full w-full flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#072630]/95 text-[#F4F8FA] shadow-[0_14px_38px_rgba(2,14,20,0.52)] ring-1 ring-inset ring-white/[0.06]"
      >
        {/* Subtle top instrument hairline accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-[#5DF2BC]/45 to-transparent"
        />

        <AnimatePresence mode="wait" initial={false}>
          {!segment ? (
            /* ================= OVERVIEW INTELLIGENCE MODE ================= */
            <motion.div
              key="overview-mode"
              initial={reducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.38, ease: MOTION_EASE.gentle }}
              className="flex h-full w-full flex-col justify-between overflow-y-auto st-scroll p-4"
            >
              <div className="space-y-4">
                {/* Corridor Header */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#5DF2BC]">
                      Corridor screening
                    </span>
                    <span className="rounded-md bg-[#031B23]/80 border border-white/[0.08] px-2 py-0.5 text-[11px] font-semibold text-[#B7CCD1] tabular-nums">
                      <AnimatedNumber
                        value={bundle.corridor.segmentCount}
                        suffix=" segments"
                        duration={520}
                        animateOnMount
                      />
                    </span>
                  </div>
                  <h2 className="mt-1 font-display text-[22px] font-extrabold leading-tight tracking-[-0.025em] text-[#F5FAFA]">
                    {bundle.corridor.code} Overview
                  </h2>
                  <p className="mt-0.5 text-xs font-medium text-[#9BB3B9]">{roadClass}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <DataProvenanceBadge
                      state={isBackendConfigured() ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                      compact
                    />
                    <span className="text-[10px] text-[#8FA8AE]">
                      Field observations &amp; interventions: pending live sync
                    </span>
                  </div>
                </div>

                {/* Interactive Risk Summary Categories (Hover highlights map + Click filters) */}
                <div className="border-t border-white/8 pt-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#A3B9BE]">
                      Risk categories
                    </span>
                    <AnimatePresence>
                      {decisionFilter !== 'ALL' && (
                        <motion.button
                          type="button"
                          initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
                          transition={{ duration: 0.16 }}
                          onClick={() => setDecisionFilter('ALL')}
                          className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-md border border-[#5DF2BC]/35 bg-[#5DF2BC]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#5DF2BC] hover:bg-[#5DF2BC]/22 cursor-pointer"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>Reset</span>
                        </motion.button>
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                    {RISK_CATEGORIES.map((key) => {
                      const count = counts[key] || 0;
                      const m = DECISION_META[key];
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
                          onFocus={() => setHoveredDecisionCategory(key)}
                          onBlur={() => setHoveredDecisionCategory(null)}
                          style={{
                            borderColor: isActive
                              ? m.color
                              : isCatHovered
                                ? `${m.color}88`
                                : 'rgba(255,255,255,0.07)',
                            backgroundColor: isActive
                              ? m.softBg
                              : isCatHovered
                                ? 'rgba(13, 55, 67, 0.9)'
                                : 'rgba(3, 27, 35, 0.78)',
                            boxShadow: isActive
                              ? `0 6px 18px rgba(2,14,20,0.45), inset 0 1px 0 rgba(255,255,255,0.08)`
                              : undefined,
                          }}
                          className={`group st-interactive-card st-focus-ring relative flex flex-col gap-1.5 overflow-hidden rounded-xl border px-2.5 py-2.5 text-left cursor-pointer ${
                            isDimmed ? 'opacity-55 hover:opacity-95' : 'opacity-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#D6E6EA] truncate">
                              <span
                                className="h-2 w-2 rounded-full shrink-0 transition-transform duration-200 group-hover:scale-125"
                                style={{
                                  backgroundColor: m.color,
                                  boxShadow: isActive || isCatHovered ? `0 0 8px ${m.color}` : 'none',
                                }}
                              />
                              <span className="truncate">{m.shortLabel}</span>
                            </span>
                            <span className="font-display text-sm font-extrabold text-[#F5FAFA]">
                              <AnimatedNumber value={count} duration={540} animateOnMount />
                            </span>
                          </div>

                          {/* Proportional share micro-bar */}
                          <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                            <motion.div
                              initial={reducedMotion ? false : { scaleX: 0 }}
                              animate={{ scaleX: Math.max(count > 0 ? 0.06 : 0, sharePct / 100) }}
                              transition={
                                reducedMotion
                                  ? { duration: 0 }
                                  : { duration: 0.68, ease: MOTION_EASE.gentle }
                              }
                              style={{
                                transformOrigin: 'left center',
                                backgroundColor: m.color,
                              }}
                              className="h-full w-full rounded-full"
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Progressive Segment Queue (Filtered by category when active) */}
                <div className="border-t border-white/8 pt-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#A3B9BE]">
                      {activeFilterMeta
                        ? `${activeFilterMeta.shortLabel} segments`
                        : 'Priority & verification queue'}
                    </span>
                    <span className="text-[11px] font-medium text-[#7D989F] tabular-nums">
                      {filteredSegments.length} shown
                    </span>
                  </div>

                  {filteredSegments.length === 0 ? (
                    <div className="rounded-xl border border-white/8 bg-[#031B23]/65 px-3 py-4 text-center text-[11px] text-[#9BB3B9]">
                      <div>No segments in this category on {bundle.corridor.code}.</div>
                      <button
                        type="button"
                        onClick={() => setDecisionFilter('ALL')}
                        className="mt-2 font-semibold text-[#5DF2BC] hover:underline cursor-pointer"
                      >
                        Show all segments
                      </button>
                    </div>
                  ) : (
                    <div key={`${bundle.corridor.id}-${decisionFilter}`} className="space-y-1.5">
                      {filteredSegments.map((s, idx) => {
                        const m = DECISION_META[s.decision];
                        const isHovered = hoveredSegmentId === s.id;
                        return (
                          <motion.button
                            key={s.id}
                            type="button"
                            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={
                              reducedMotion
                                ? { duration: 0 }
                                : {
                                    duration: 0.26,
                                    delay: Math.min(idx * 0.036, 0.24),
                                    ease: MOTION_EASE.out,
                                  }
                            }
                            onClick={() => selectSegment(s.id, { focusCamera: true })}
                            onMouseEnter={() => setHoveredSegment(s.id)}
                            onMouseLeave={() => setHoveredSegment(null)}
                            onFocus={() => setHoveredSegment(s.id)}
                            onBlur={() => setHoveredSegment(null)}
                            className={`group st-focus-ring relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-xl border px-3 py-2 text-left transition-all duration-160 ease-out hover:-translate-y-[1.5px] active:scale-[0.985] cursor-pointer ${
                              isHovered
                                ? 'border-[#5DF2BC]/75 bg-[#0F4352] shadow-[0_8px_20px_rgba(2,14,20,0.42)]'
                                : 'border-white/[0.06] bg-[#031B23]/72 hover:border-[#5DF2BC]/42 hover:bg-[#0B3642]/88 hover:shadow-[0_6px_16px_rgba(2,14,20,0.35)]'
                            }`}
                          >
                            {/* Subtle left risk accent bar */}
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: m.color }}
                              className={`absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full transition-opacity duration-150 ${
                                isHovered ? 'opacity-100' : 'opacity-65 group-hover:opacity-100'
                              }`}
                            />
                            <div className="min-w-0 pl-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-display text-xs font-bold text-[#F5FAFA] tabular-nums">
                                  Segment {s.segmentNumber}
                                </span>
                                <span className="text-[10px] text-[#8FA8AE] tabular-nums">
                                  {s.startKm.toFixed(2)} km
                                </span>
                              </div>
                              <div className="truncate text-[10.5px] text-[#A3B9BE] group-hover:text-[#CFE0E4] transition-colors">
                                {s.roadContext}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                style={{
                                  backgroundColor: m.softBg,
                                  color: m.softText,
                                  borderColor: m.borderColor,
                                }}
                                className="rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold"
                              >
                                {m.shortLabel}
                              </span>
                              <ChevronRight className="h-3.5 w-3.5 text-[#7F9CA3] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#5DF2BC]" />
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Evidence Completeness & Primary CTA */}
              <div className="mt-4 border-t border-white/10 pt-3.5 space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs tabular-nums mb-1.5">
                    <span className="text-[#9BB3B9]">Avg evidence completeness</span>
                    <span className="font-display font-bold text-[#5DF2BC]">
                      <AnimatedNumber
                        value={bundle.summary.avgEvidenceCompletenessPct}
                        suffix="%"
                        duration={560}
                        animateOnMount
                      />
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={bundle.summary.avgEvidenceCompletenessPct}
                    color="#5DF2BC"
                    delay={0.08}
                    trackClass="bg-white/10"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const target =
                      bundle.segments.find((s) => s.decision === 'PRIORITY_REVIEW') ||
                      bundle.segments.find((s) => s.decision === 'VERIFY_FIRST') ||
                      bundle.segments[0];
                    if (target) {
                      selectSegment(target.id, { focusCamera: true });
                    }
                  }}
                  className="st-interactive st-focus-ring flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#35DFC0] px-3.5 py-2.5 font-display text-xs font-bold text-[#031B23] hover:bg-[#5DF2BC] cursor-pointer shadow-[0_6px_18px_rgba(53,223,192,0.22)]"
                >
                  <span>Inspect Priority Segments</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          ) : (
            /* ================= SEGMENT INSPECTOR MODE ================= */
            <motion.div
              key="selected-mode"
              initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.992 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.38, ease: MOTION_EASE.gentle }}
              className="flex h-full w-full flex-col justify-between overflow-hidden"
            >
              {/* Top Breadcrumb Return Bar */}
              <div className="flex shrink-0 items-center justify-between border-b border-white/8 bg-[#051F27]/75 px-3.5 py-2">
                <button
                  type="button"
                  onClick={deselectSegment}
                  className="group st-focus-ring inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-[11px] font-medium text-[#A3B9BE] transition-colors hover:bg-white/6 hover:text-[#5DF2BC] cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" />
                  <span>Corridor Overview</span>
                </button>
                <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9.5px] font-medium text-[#8FA8AE]">
                  Esc
                </span>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto st-scroll p-4 space-y-4">
                {/* Segment Header & Road Classification */}
                <div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#9BB3B9]">
                      <span className="font-semibold text-[#5DF2BC]">{bundle.corridor.code}</span>
                      <span className="text-white/25">·</span>
                      <span className="truncate">{roadClass}</span>
                    </div>
                    <h2 className="mt-1 font-display text-[22px] font-extrabold leading-tight tracking-[-0.025em] text-[#F5FAFA] tabular-nums">
                      Segment <AnimatedNumber value={segment.segmentNumber} duration={220} />
                    </h2>
                    <motion.p
                      key={`${segment.id}-ctx`}
                      initial={reducedMotion ? false : { opacity: 0.4, y: 2 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reducedMotion ? { duration: 0 } : { duration: 0.2, ease: MOTION_EASE.out }
                      }
                      className="mt-0.5 text-[13px] font-medium text-[#D6E6EA]"
                    >
                      {segment.roadContext}
                    </motion.p>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span
                      style={{
                        backgroundColor: meta.softBg,
                        color: meta.softText,
                        borderColor: meta.borderColor,
                      }}
                      className="rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors duration-200"
                    >
                      {meta.label}
                    </span>
                    <span className="text-[11px] font-medium text-[#9BB3B9] tabular-nums">
                      <AnimatedNumber value={segment.startKm} decimals={2} duration={240} />–
                      <AnimatedNumber value={segment.endKm} decimals={2} duration={240} /> km
                    </span>
                  </div>
                </div>

                {/* Visual Speed Comparison Bars */}
                <div className="border-t border-white/8 pt-3.5 space-y-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#8FA8AE] uppercase">
                    <Gauge className="h-3.5 w-3.5 text-[#5DF2BC]" />
                    <span>Speed Profile Comparison</span>
                  </div>

                  <SpeedMetricRow
                    label="Recorded posted limit"
                    value={segment.recordedPostedLimitKmh}
                    missingText="Unknown"
                    barColor="#3478F6"
                    delay={0.03}
                  />

                  <SpeedMetricRow
                    label="Preliminary benchmark"
                    subLabel="(prelim.)"
                    value={segment.preliminaryBenchmarkKmh}
                    missingText={benchmarkMissing}
                    barColor="#35DFC0"
                    delay={0.09}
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
                        ? '#FF4757'
                        : '#FFB547'
                    }
                    delay={0.15}
                  />
                </div>

                {/* Evidence Completeness */}
                <div className="border-t border-white/8 pt-3.5">
                  <div className="flex items-center justify-between text-xs tabular-nums mb-2">
                    <span className="text-[10px] font-semibold tracking-wider text-[#8FA8AE] uppercase">
                      Evidence Completeness
                    </span>
                    <span className="font-display text-xs font-bold text-[#F4F8FA]">
                      <AnimatedNumber
                        value={segment.evidenceCompletenessPct}
                        suffix="%"
                        duration={320}
                      />
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={segment.evidenceCompletenessPct}
                    color={evidenceColor}
                    heightClass="h-2"
                    delay={0.12}
                    trackClass="bg-white/10"
                  />
                  <div className="mt-1.5 text-[11px] text-[#9BB3B9]">
                    {segment.verificationStatus}
                  </div>
                </div>

                {/* Primary Risk Contributors */}
                {contributors.length > 0 && (
                  <div className="border-t border-white/8 pt-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#8FA8AE] uppercase">
                      <ShieldAlert className="h-3.5 w-3.5 text-[#FFB547]" />
                      <span>Primary Risk Contributors</span>
                    </div>
                    <div className="space-y-1.5">
                      {contributors.slice(0, 3).map((rc, idx) => {
                        const pct = Math.round((rc.weight || 0) * 100);
                        const barColor =
                          rc.severity === 'high'
                            ? '#FF4757'
                            : rc.severity === 'medium'
                              ? '#FFB547'
                              : '#35DFC0';
                        return (
                          <motion.div
                            key={`${segment.id}-rc-${idx}`}
                            initial={reducedMotion ? false : { opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={
                              reducedMotion
                                ? { duration: 0 }
                                : {
                                    duration: 0.24,
                                    delay: 0.06 + idx * 0.055,
                                    ease: MOTION_EASE.out,
                                  }
                            }
                            className="space-y-1.5 rounded-lg px-2 py-1.5 -mx-2 transition-colors duration-150 hover:bg-white/[0.045]"
                          >
                            <div className="flex items-baseline justify-between gap-2 text-[11px]">
                              <span className="text-[#DCEAEF] leading-snug">{rc.factor}</span>
                              <span className="shrink-0 font-display text-[10px] font-bold text-[#9BB3B9] tabular-nums">
                                <AnimatedNumber value={pct} suffix="%" duration={280} />
                              </span>
                            </div>
                            <AnimatedProgressBar
                              percent={pct}
                              color={barColor}
                              delay={0.08 + idx * 0.055}
                            />
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Nearby Geographical Locations */}
                {nearbyPois.length > 0 && (
                  <div className="border-t border-white/8 pt-3.5">
                    <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#8FA8AE] uppercase">
                      <MapPin className="h-3.5 w-3.5 text-[#5DF2BC]" />
                      <span>Nearby Geographical Locations</span>
                    </div>
                    <div className="space-y-1">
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
                            onMouseEnter={() => targetSeg && setHoveredSegment(targetSeg.id)}
                            onMouseLeave={() => setHoveredSegment(null)}
                            onFocus={() => targetSeg && setHoveredSegment(targetSeg.id)}
                            onBlur={() => setHoveredSegment(null)}
                            className={`st-interactive st-focus-ring flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] text-[#D6E6EA] cursor-pointer ${
                              isHovered
                                ? 'border-[#5DF2BC]/75 bg-[#0F4352]'
                                : 'border-white/[0.05] bg-[#031B23]/65 hover:border-[#5DF2BC]/40 hover:bg-[#0B3642]/80'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <SmallPoiIcon type={poi.type} />
                              <span className="truncate font-medium">{poi.label}</span>
                            </span>
                            <span className="shrink-0 text-[10px] text-[#8FA8AE] tabular-nums">
                              Seg {poi.segmentNumber}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Recommended Interventions */}
                {recommendations.length > 0 && (
                  <div className="border-t border-white/8 pt-3.5">
                    <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#8FA8AE] uppercase">
                      <Wrench className="h-3.5 w-3.5 text-[#3478F6]" />
                      <span>Recommended Interventions</span>
                    </div>
                    <div className="space-y-2">
                      {recommendations.map((rec, idx) => (
                        <motion.div
                          key={`${segment.id}-rec-${idx}`}
                          initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={
                            reducedMotion
                              ? { duration: 0 }
                              : {
                                  duration: 0.22,
                                  delay: 0.08 + idx * 0.05,
                                  ease: MOTION_EASE.out,
                                }
                          }
                          className="rounded-xl bg-[#031B23]/68 border border-white/[0.06] px-2.5 py-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#F4F8FA] leading-snug">
                              {rec.title}
                            </span>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                rec.priority === 'Immediate'
                                  ? 'bg-[#FF4757]/18 text-[#FF8C97]'
                                  : rec.priority === 'Short-term'
                                    ? 'bg-[#FFB547]/18 text-[#FFD085]'
                                    : 'bg-[#3478F6]/18 text-[#8BB4FF]'
                              }`}
                            >
                              {rec.priority}
                            </span>
                          </div>
                          <p className="mt-1 text-[10px] leading-relaxed text-[#9BB3B9]">
                            {rec.detail}
                          </p>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Sticky Bottom Action Bar */}
              <div className="shrink-0 border-t border-white/10 bg-[#051F27]/95 p-3 space-y-1.5">
                {FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && mapMode !== '3d' && (
                  <button
                    type="button"
                    onClick={() => inspectSegmentIn3D(segment.id)}
                    className="st-interactive st-focus-ring flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#35DFC0]/40 bg-[#35DFC0]/12 px-3 py-2 font-display text-xs font-semibold text-[#35DFC0] hover:bg-[#35DFC0]/22 cursor-pointer"
                  >
                    <Box className="h-3.5 w-3.5" />
                    <span>Inspect in 3D Digital Twin</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openCorridorInAnalytics(bundle.corridor.id, segment.id)}
                  className="st-interactive st-focus-ring flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/14 bg-white/[0.04] px-3 py-2 font-display text-xs font-semibold text-[#D6E6EA] hover:border-[#5DF2BC]/45 hover:text-[#5DF2BC] cursor-pointer"
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  <span>Inspect in Analytics</span>
                </button>
                <button
                  type="button"
                  onClick={() => openInspectorDrawer('risk')}
                  className="st-interactive st-focus-ring flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#5DF2BC] px-3 py-2 font-display text-xs font-bold text-[#031B23] hover:bg-[#7af7ca] cursor-pointer shadow-[0_6px_18px_rgba(93,242,188,0.22)]"
                >
                  <span>Review Full Evidence</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </aside>

      {/* Mobile Collapsible / Expandable Bottom Sheet (Zero Map Occlusion) */}
      {!segment ? (
        <div className="md:hidden flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-[#072630] px-3 py-2 text-xs text-[#F4F8FA] shadow-lg">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="h-3.5 w-3.5 text-[#5DF2BC] shrink-0" />
            <span className="truncate font-medium text-[#D6E6EA]">
              Tap any road segment to inspect
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const def = bundle.segments.find(
                (s) => s.segmentNumber === bundle.corridor.defaultSegmentNumber
              );
              if (def) selectSegment(def.id, { focusCamera: true });
            }}
            className="st-interactive st-focus-ring shrink-0 rounded-lg bg-[#5DF2BC] px-2.5 py-1 text-[11px] font-bold text-[#031B23] cursor-pointer"
          >
            Seg {bundle.corridor.defaultSegmentNumber}
          </button>
        </div>
      ) : (
        <div className="md:hidden w-full rounded-xl border border-white/12 bg-[#072630] px-3.5 pt-2 pb-2.5 text-[#F4F8FA] shadow-xl">
          <button
            type="button"
            onClick={() => setMobileSheetExpanded(!mobileSheetExpanded)}
            aria-expanded={mobileSheetExpanded}
            className="flex w-full flex-col items-center cursor-pointer"
          >
            <span className="h-1 w-9 rounded-full bg-white/25" />
            <div className="mt-1.5 flex w-full items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="font-display text-sm font-extrabold text-[#F4F8FA] tabular-nums whitespace-nowrap">
                  Seg {segment.segmentNumber}
                </h2>
                <span className="truncate text-xs font-medium text-[#B7CCD1]">
                  {segment.roadContext}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  style={{
                    backgroundColor: meta.softBg,
                    color: meta.softText,
                    borderColor: meta.borderColor,
                  }}
                  className="rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                >
                  {meta.shortLabel}
                </span>
                {mobileSheetExpanded ? (
                  <ChevronDown className="h-4 w-4 text-[#A3B9BE]" />
                ) : (
                  <ChevronUp className="h-4 w-4 text-[#A3B9BE]" />
                )}
              </div>
            </div>
          </button>

          <AnimatePresence initial={false}>
            {mobileSheetExpanded && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={
                  reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.out }
                }
                className="overflow-hidden"
              >
                <div className="mt-2.5 space-y-2.5 border-t border-white/10 pt-2.5 text-xs">
                  <div className="flex items-center justify-between text-[10px] text-[#9BB3B9]">
                    <span>{roadClass}</span>
                    <span className="tabular-nums">
                      {segment.startKm.toFixed(2)}–{segment.endKm.toFixed(2)} km
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#031B23] p-2.5 tabular-nums">
                    <div>
                      <div className="text-[10px] text-[#8FA8AE]">Posted limit</div>
                      <div className="font-display font-bold text-[#F4F8FA]">{postedDisplay}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#8FA8AE]">Benchmark</div>
                      <div className="font-display font-bold text-[#5DF2BC]">
                        {benchmarkDisplay}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#8FA8AE]">Evidence</div>
                      <div className="font-display font-bold text-[#F4F8FA]">
                        {segment.evidenceCompletenessPct}%
                      </div>
                    </div>
                  </div>

                  {contributors[0] && (
                    <div className="text-[11px] text-[#CFE0E4]">
                      <span className="text-[#8FA8AE]">Primary risk: </span>
                      <span className="font-medium">{contributors[0].factor}</span>
                    </div>
                  )}

                  <div className="flex gap-1.5">
                    {FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && mapMode !== '3d' && (
                      <button
                        type="button"
                        onClick={() => inspectSegmentIn3D(segment.id)}
                        className="st-interactive flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-[#35DFC0]/40 bg-[#35DFC0]/12 px-2.5 text-xs font-semibold text-[#35DFC0] cursor-pointer"
                      >
                        <Box className="h-3.5 w-3.5" />
                        <span>3D</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openInspectorDrawer('risk')}
                      className="st-interactive flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#5DF2BC] px-3 py-1.5 font-display text-xs font-bold text-[#031B23] cursor-pointer"
                    >
                      <span>Review evidence</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={deselectSegment}
                      className="st-interactive flex min-h-[38px] items-center justify-center rounded-xl border border-white/15 px-3 text-xs font-medium text-[#CFE0E4] cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </>
  );
}
