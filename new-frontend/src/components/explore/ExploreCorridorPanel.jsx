import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ArrowUpRight,
  Navigation,
  GitCompareArrows,
  BarChart3,
  Check,
  MapPin,
  ChevronUp,
  ChevronDown,
  GraduationCap,
  Cross,
  GitFork,
  Footprints,
  Bus,
  CornerUpRight,
} from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { MOTION_DURATION, MOTION_EASE } from '../../motion/motionTokens.js';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  useReducedMotionPref,
} from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';

export default function ExploreCorridorPanel({
  corridor,
  onClose,
  onFocusZone,
}) {
  const reducedMotion = useReducedMotionPref();
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const comparisonIds = useAppStore((s) => s.explore.comparisonIds);
  const toggleComparison = useAppStore((s) => s.toggleExploreComparison);
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);
  const openCorridorInLiveDrive = useAppStore((s) => s.openCorridorInLiveDrive);
  const openCorridorInAnalytics = useAppStore((s) => s.openCorridorInAnalytics);

  const isCompared = corridor ? comparisonIds.includes(corridor.id) : false;

  const panelBody = corridor ? (
    <div className="flex h-full flex-col overflow-hidden text-[#F4F8FA]">
      {/* Header */}
      <div className="shrink-0 border-b border-white/10 px-4 py-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#8FA8AE]">
              <span className="text-[#5DF2BC] font-semibold">{corridor.highwayClassLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{corridor.district}</span>
              <span aria-hidden="true">·</span>
              <span>{corridor.contextLabel}</span>
            </div>
            <h2 className="mt-0.5 font-display text-lg font-extrabold tracking-tight text-white">
              {corridor.code} — {corridor.name}
            </h2>
            <div className="mt-0.5 text-xs text-[#B6CAD0] truncate">{corridor.roadName}</div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close corridor information panel"
            className="st-interactive flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#031921] text-[#9BB3B9] hover:border-white/25 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Route Endpoints & Assessment Provenance */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#B8CDD2]">
          <span className="font-medium text-white">{corridor.startLabel}</span>
          <span className="text-[#5DF2BC]">→</span>
          <span className="font-medium text-white">{corridor.endLabel}</span>
          <span aria-hidden="true" className="text-white/25">
            ·
          </span>
          <span className="text-[#8FA8AE]">{corridor.assessmentStatusLabel}</span>
        </div>
      </div>

      {/* Scrollable Intelligence Body */}
      <div className="flex-1 overflow-y-auto st-scroll px-4 py-3.5 space-y-4">
        {/* Core Numerical Metrics */}
        <div className="grid grid-cols-3 gap-3 border-b border-white/10 pb-3.5">
          <div>
            <div className="text-[10px] font-medium text-[#8BA5AC]">Length</div>
            <div className="mt-0.5 font-display text-base font-bold text-white tabular-nums">
              <AnimatedNumber value={corridor.lengthKm} decimals={2} suffix=" km" duration={560} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#8BA5AC]">Segments</div>
            <div className="mt-0.5 font-display text-base font-bold text-white tabular-nums">
              <AnimatedNumber value={corridor.segmentCount} duration={560} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#8BA5AC]">Priority / km</div>
            <div className="mt-0.5 font-display text-base font-bold text-[#FF8A98] tabular-nums">
              <AnimatedNumber value={corridor.metrics.priorityPerKm} decimals={2} duration={560} animateOnMount />
            </div>
          </div>
        </div>

        {/* Risk Distribution */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#DCE9ED]">Risk Distribution</span>
            <span className="text-[11px] text-[#95AEB5] tabular-nums">
              {corridor.metrics.priorityCount} priority ({corridor.metrics.priorityPct}%)
            </span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
            {[
              { pct: corridor.metrics.priorityPct, color: '#FF4D61' },
              { pct: corridor.metrics.verifyPct, color: '#FFB547' },
              { pct: corridor.metrics.monitorPct, color: '#35E5AA' },
              { pct: corridor.metrics.unassessedPct, color: '#A3AAB8' },
            ].map((bar, i) =>
              bar.pct > 0 ? (
                <span
                  key={i}
                  style={{ width: `${bar.pct}%`, backgroundColor: bar.color }}
                  className="h-full"
                />
              ) : null
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] tabular-nums">
            {[
              { label: 'Priority review', count: corridor.metrics.priorityCount, pct: corridor.metrics.priorityPct, color: '#FF4D61' },
              { label: 'Verify first', count: corridor.metrics.verifyCount, pct: corridor.metrics.verifyPct, color: '#FFB547' },
              { label: 'Monitor', count: corridor.metrics.monitorCount, pct: corridor.metrics.monitorPct, color: '#35E5AA' },
              { label: 'Unassessed', count: corridor.metrics.unassessedCount, pct: corridor.metrics.unassessedPct, color: '#A3AAB8' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[#B6CAD0]">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: row.color }}
                  />
                  <span>{row.label}</span>
                </span>
                <span className="font-semibold text-white">
                  {row.count} <span className="font-normal text-[#8BA5AC]">({row.pct}%)</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Evidence Completeness & Speed Profile */}
        <div className="border-t border-white/10 pt-3.5 space-y-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs tabular-nums">
              <span className="font-semibold text-[#DCE9ED]">Evidence Completeness</span>
              <span className="font-bold text-[#5DF2BC]">
                <AnimatedNumber value={corridor.metrics.avgEvidencePct} suffix="%" />
              </span>
            </div>
            <AnimatedProgressBar
              percent={corridor.metrics.avgEvidencePct}
              color="#35DFC0"
              heightClass="h-1.5"
            />
            <div className="mt-1 text-[10px] text-[#8FA8AE] tabular-nums">
              {corridor.metrics.unverifiedLimitCount} segments lack confirmed posted speed signage
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 border-t border-white/8 pt-2.5 text-[11px] tabular-nums">
            <div>
              <div className="text-[10px] text-[#8BA5AC]">Operating (85th)</div>
              <div className="mt-0.5 font-semibold text-white">
                {corridor.metrics.avgOperatingSpeedKmh !== null
                  ? `${corridor.metrics.avgOperatingSpeedKmh} km/h`
                  : 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#8BA5AC]">Prelim. Bench.</div>
              <div className="mt-0.5 font-semibold text-[#5DF2BC]">
                {corridor.metrics.avgBenchmarkSpeedKmh !== null
                  ? `${corridor.metrics.avgBenchmarkSpeedKmh} km/h`
                  : 'Pending'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#8BA5AC]">Differential</div>
              <div
                className={`mt-0.5 font-semibold ${
                  (corridor.metrics.avgSpeedDifferentialKmh || 0) > 0
                    ? 'text-[#FF8A98]'
                    : 'text-[#DCE9ED]'
                }`}
              >
                {corridor.metrics.avgSpeedDifferentialKmh !== null
                  ? `${corridor.metrics.avgSpeedDifferentialKmh > 0 ? '+' : ''}${corridor.metrics.avgSpeedDifferentialKmh} km/h`
                  : '--'}
              </div>
            </div>
          </div>
        </div>

        {/* Available Infrastructure Summary */}
        <div className="border-t border-white/10 pt-3.5">
          <div className="mb-2 text-xs font-semibold text-[#DCE9ED]">
            Available Corridor Infrastructure
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px] tabular-nums">
            {[
              { label: 'Schools', count: corridor.infraCounts.schools, icon: GraduationCap, color: '#FFB547' },
              { label: 'Hospitals', count: corridor.infraCounts.hospitals, icon: Cross, color: '#FF4D61' },
              { label: 'Junctions', count: corridor.infraCounts.junctions, icon: GitFork, color: '#35DFC0' },
              { label: 'Crossings', count: corridor.infraCounts.pedestrianCrossings, icon: Footprints, color: '#CFE0E4' },
              { label: 'Bus stops', count: corridor.infraCounts.busStops, icon: Bus, color: '#5294FF' },
              { label: 'Sharp bends', count: corridor.infraCounts.sharpCurves, icon: CornerUpRight, color: '#FFB547' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[#B6CAD0]">
                    <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: item.color }} />
                    <span>{item.label}</span>
                  </span>
                  <span className="font-semibold text-white">{item.count}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Safety Review Zones (Clickable -> Focus Map) */}
        {corridor.safetyZones.length > 0 && (
          <div className="border-t border-white/10 pt-3.5">
            <div className="mb-1.5 text-xs font-semibold text-[#DCE9ED]">
              Safety Review Zones ({corridor.safetyZones.length})
            </div>
            <div className="divide-y divide-white/[0.07]">
              {corridor.safetyZones.map((zone) => {
                const meta = DECISION_META[zone.severity] || DECISION_META.VERIFY_FIRST;
                return (
                  <button
                    key={zone.id}
                    type="button"
                    onClick={() => onFocusZone(zone)}
                    className="flex w-full items-start gap-2 py-2 text-left transition-colors hover:bg-white/[0.04] rounded-lg px-1 cursor-pointer"
                  >
                    <MapPin
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      style={{ color: meta.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-[#F4F8FA]">
                          {zone.name}
                        </span>
                        <span className="shrink-0 text-[10px] text-[#95AEB5] tabular-nums">
                          Seg {zone.startSeg}–{zone.endSeg}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-[#8FA8AE]">
                        {zone.note}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Functional Corridor Actions Footer */}
      <div className="shrink-0 border-t border-white/10 bg-[#041B23]/95 p-3 space-y-2">
        <button
          type="button"
          onClick={() => openCorridorInOverview(corridor.id)}
          className="st-interactive st-focus-ring flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#35DFC0] px-4 py-2 font-display text-xs font-bold text-[#031B23] hover:bg-[#5DF2BC] cursor-pointer whitespace-nowrap"
        >
          <span>Open in Overview</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => openCorridorInLiveDrive(corridor.id)}
            className="st-interactive st-focus-ring flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-[#072630] px-2 py-2 text-[11px] font-semibold text-[#DCE9ED] hover:border-[#35DFC0]/55 hover:text-[#5DF2BC] cursor-pointer whitespace-nowrap"
          >
            <Navigation className="h-3 w-3 shrink-0" />
            <span>Demo Drive</span>
          </button>

          <button
            type="button"
            onClick={() => toggleComparison(corridor.id)}
            aria-pressed={isCompared}
            className={`st-interactive st-focus-ring flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
              isCompared
                ? 'border-[#5DF2BC]/60 bg-[#35DFC0]/16 text-[#5DF2BC]'
                : 'border-white/12 bg-[#072630] text-[#DCE9ED] hover:border-[#35DFC0]/55 hover:text-[#5DF2BC]'
            }`}
          >
            {isCompared ? (
              <>
                <Check className="h-3 w-3 shrink-0" />
                <span>Added</span>
              </>
            ) : (
              <>
                <GitCompareArrows className="h-3 w-3 shrink-0" />
                <span>Compare</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => openCorridorInAnalytics(corridor.id)}
            className="st-interactive st-focus-ring flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-[#072630] px-2 py-2 text-[11px] font-semibold text-[#DCE9ED] hover:border-[#35DFC0]/55 hover:text-[#5DF2BC] cursor-pointer whitespace-nowrap"
          >
            <BarChart3 className="h-3 w-3 shrink-0" />
            <span>Analytics</span>
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <AnimatePresence>
      {corridor && (
        <>
          {/* Desktop / Laptop Slide-In Contextual Right Panel */}
          <motion.aside
            key="explore-corridor-desktop"
            aria-label={`Corridor details for ${corridor.code}`}
            initial={reducedMotion ? false : { opacity: 0, x: 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: MOTION_DURATION.panel, ease: MOTION_EASE.gentle }
            }
            className="hidden md:flex h-full w-[336px] lg:w-[364px] shrink-0 flex-col border-l border-white/12 bg-[#06222C]/96 shadow-[0_16px_48px_rgba(2,12,18,0.5)] backdrop-blur-md"
          >
            {panelBody}
          </motion.aside>

          {/* Mobile Expandable / Swipe-Friendly Bottom Sheet */}
          <motion.section
            key="explore-corridor-mobile"
            aria-label={`Corridor details for ${corridor.code}`}
            initial={reducedMotion ? false : { y: '100%' }}
            animate={{ y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { y: '100%' }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: MOTION_DURATION.panel, ease: MOTION_EASE.gentle }
            }
            className={`fixed inset-x-0 bottom-[56px] z-30 flex flex-col md:hidden rounded-t-2xl border-t border-white/16 bg-[#06222C]/98 shadow-2xl backdrop-blur-md transition-[max-height] duration-250 ${
              mobileExpanded ? 'h-[74dvh]' : 'max-h-[210px]'
            }`}
          >
            <button
              type="button"
              onClick={() => setMobileExpanded((v) => !v)}
              className="flex w-full items-center justify-center gap-1.5 border-b border-white/8 py-1.5 text-[10px] font-semibold text-[#8FA8AE] cursor-pointer"
            >
              <span className="h-1 w-8 rounded-full bg-white/25" />
              {mobileExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </button>
            <div className="min-h-0 flex-1 overflow-hidden">{panelBody}</div>
          </motion.section>
        </>
      )}
    </AnimatePresence>
  );
}
