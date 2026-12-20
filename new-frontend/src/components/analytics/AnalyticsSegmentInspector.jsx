import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  MapPin,
  ArrowUpRight,
  GitCompare,
  FileSearch,
  ShieldAlert,
  Gauge,
  Activity,
} from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { MOTION_DURATION, MOTION_EASE } from '../../motion/motionTokens.js';
import { AnimatedNumber, useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';

export default function AnalyticsSegmentInspector({ analytics }) {
  const reducedMotion = useReducedMotionPref();
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const comparedSegmentIds = useAppStore((s) => s.analytics.comparedSegmentIds);
  const clearAnalyticsSelection = useAppStore((s) => s.clearAnalyticsSelection);
  const focusAnalyticsMapSegment = useAppStore((s) => s.focusAnalyticsMapSegment);
  const toggleAnalyticsCompareSegment = useAppStore((s) => s.toggleAnalyticsCompareSegment);
  const openAnalyticsEvidenceDrawer = useAppStore((s) => s.openAnalyticsEvidenceDrawer);
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);

  const segment = analytics?.segments?.find((s) => s.id === selectedSegmentId) || null;
  const isCompared = Boolean(segment && comparedSegmentIds.includes(segment.id));

  return (
    <AnimatePresence>
      {segment && (
        <motion.aside
          key={segment.id}
          initial={reducedMotion ? false : { opacity: 0, x: 32 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 28 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { duration: MOTION_DURATION.panel, ease: MOTION_EASE.gentle }
          }
          aria-label={`Analytical inspector for Segment ${segment.segmentNumber}`}
          className="fixed inset-y-[58px] right-0 z-30 flex w-full max-w-[360px] flex-col border-l border-[#484A4E] bg-[#232426] text-[#F5F5F3] shadow-[-12px_0_36px_rgba(2,14,20,0.55)]"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-[#393A3D] px-4 py-3.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10.5px] font-semibold tracking-wider text-[#C2F75B] uppercase">
                <span>{analytics.corridor.code}</span>
                <span className="text-[#484A4E]">·</span>
                <span className="tabular-nums text-[#B8BBC0] normal-case tracking-normal">
                  {segment.startKm.toFixed(2)}–{segment.endKm.toFixed(2)} km
                </span>
              </div>
              <h2 className="mt-0.5 font-display text-xl font-extrabold tabular-nums">
                Segment {segment.segmentNumber}
              </h2>
              <p className="text-xs text-[#B8BBC0]">{segment.roadContext}</p>
            </div>
            <button
              type="button"
              onClick={clearAnalyticsSelection}
              aria-label="Close segment inspector"
              className="st-interactive st-focus-ring flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#A1A5AC] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto st-scroll p-4 space-y-4 text-xs">
            {/* Classification & Evidence */}
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#393A3D] bg-[#2B2C2F] p-3 tabular-nums">
              <div>
                <div className="text-[10px] text-[#A1A5AC]">Screening decision</div>
                <div
                  className="mt-0.5 font-display text-xs font-bold"
                  style={{ color: DECISION_META[segment.decision]?.color }}
                >
                  {DECISION_META[segment.decision]?.label}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#A1A5AC]">Evidence completeness</div>
                <div className="mt-0.5 font-display text-xs font-bold text-[#F5F5F3]">
                  <AnimatedNumber value={segment.evidenceCompletenessPct} suffix="%" animateOnMount duration={420} />
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#A1A5AC]">Screening risk score</div>
                <div className="mt-0.5 font-display text-xs font-bold text-[#F5F5F3]">
                  {segment.priorityScore !== null ? (
                    <AnimatedNumber value={segment.priorityScore} suffix=" / 100" animateOnMount duration={420} />
                  ) : (
                    'Unavailable'
                  )}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#A1A5AC]">Horizontal curvature</div>
                <div className="mt-0.5 font-display text-xs font-bold text-[#F5F5F3]">
                  {segment.curvatureDeg}°{segment.isSharpCurve ? ' (Sharp)' : ''}
                </div>
              </div>
            </div>

            {/* Speed Intelligence Block */}
            <div className="space-y-2 border-t border-[#393A3D] pt-3.5">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wider text-[#A1A5AC] uppercase">
                <Gauge className="h-3.5 w-3.5 text-[#38BDF8]" />
                <span>Speed Alignment</span>
              </div>

              <div className="space-y-1.5 rounded-xl border border-[#393A3D] bg-[#2B2C2F] p-3 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#B8BBC0]">Operating speed (85th pct)</span>
                  <span className="font-display font-bold text-[#38BDF8]">
                    {segment.operatingSpeedKmh !== null
                      ? `${segment.operatingSpeedKmh} km/h`
                      : 'Unavailable'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#B8BBC0]">Preliminary benchmark</span>
                  <span className="font-display font-bold text-[#32D296]">
                    {segment.preliminaryBenchmarkKmh !== null
                      ? `${segment.preliminaryBenchmarkKmh} km/h`
                      : 'Unavailable'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#B8BBC0]">Verified posted limit</span>
                  <span className="font-display font-bold text-[#E3E4E5]">
                    {segment.recordedPostedLimitKmh !== null
                      ? `${segment.recordedPostedLimitKmh} km/h`
                      : 'Unknown'}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#393A3D] pt-1.5">
                  <span className="text-[#B8BBC0]">Benchmark differential</span>
                  <span
                    className={`font-display font-bold ${
                      segment.benchmarkDifferentialKmh === null
                        ? 'text-[#A1A5AC]'
                        : segment.benchmarkDifferentialKmh > 0
                          ? 'text-[#FF5267]'
                          : 'text-[#32D296]'
                    }`}
                  >
                    {segment.benchmarkDifferentialKmh !== null
                      ? `${segment.benchmarkDifferentialKmh > 0 ? '+' : ''}${segment.benchmarkDifferentialKmh} km/h`
                      : 'Unavailable'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#B8BBC0]">Confirmed legal limit status</span>
                  <span className="font-semibold text-[#E3E4E5]">
                    {segment.recordedPostedLimitKmh === null
                      ? 'Unverified signage'
                      : segment.legalLimitDifferentialKmh === null
                        ? 'Speed unavailable'
                        : segment.exceedsConfirmedPostedLimit
                          ? `+${segment.legalLimitDifferentialKmh} km/h above posted`
                          : 'Within posted limit'}
                  </span>
                </div>
              </div>
            </div>

            {/* Uncertainty & Risk Sub-Scores */}
            <div className="space-y-2 border-t border-[#393A3D] pt-3.5">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wider text-[#A1A5AC] uppercase">
                <Activity className="h-3.5 w-3.5 text-[#C2F75B]" />
                <span>Exposure & Uncertainty</span>
              </div>
              <div className="grid grid-cols-3 gap-2 tabular-nums">
                <div className="rounded-lg border border-[#393A3D] bg-[#2B2C2F] p-2.5">
                  <div className="text-[10px] text-[#A1A5AC]">VRU Risk</div>
                  <div className="mt-0.5 font-display text-sm font-bold text-[#F5F5F3]">
                    {segment.vruRisk !== null ? (
                      <AnimatedNumber value={segment.vruRisk} animateOnMount duration={420} />
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
                <div className="rounded-lg border border-[#393A3D] bg-[#2B2C2F] p-2.5">
                  <div className="text-[10px] text-[#A1A5AC]">Highway Risk</div>
                  <div className="mt-0.5 font-display text-sm font-bold text-[#F5F5F3]">
                    {segment.openHighwayRisk !== null ? (
                      <AnimatedNumber value={segment.openHighwayRisk} animateOnMount duration={420} />
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
                <div className="rounded-lg border border-[#393A3D] bg-[#2B2C2F] p-2.5">
                  <div className="text-[10px] text-[#A1A5AC]">Spread</div>
                  <div className="mt-0.5 font-display text-sm font-bold text-[#FFB547]">
                    {segment.uncertaintySpreadKmh !== null
                      ? `±${segment.uncertaintySpreadKmh}`
                      : '—'}
                  </div>
                </div>
              </div>
              {segment.confidenceIntervalKmh && (
                <div className="text-[11px] text-[#B8BBC0] tabular-nums">
                  Screening benchmark interval: {segment.confidenceIntervalKmh[0]}–
                  {segment.confidenceIntervalKmh[1]} km/h (preliminary preview spread)
                </div>
              )}
            </div>

            {/* Primary Risk Contributors */}
            {segment.riskContributors?.length > 0 && (
              <div className="space-y-2 border-t border-[#393A3D] pt-3.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wider text-[#A1A5AC] uppercase">
                  <ShieldAlert className="h-3.5 w-3.5 text-[#FFB547]" />
                  <span>Primary Risk Contributors</span>
                </div>
                <div className="space-y-1.5">
                  {segment.riskContributors.map((rc, i) => (
                    <div
                      key={`${segment.id}-rc-${i}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#393A3D] bg-[#2B2C2F] px-2.5 py-1.5"
                    >
                      <span className="text-[#E3E4E5]">{rc.factor}</span>
                      <span className="shrink-0 font-display text-[11px] font-bold text-[#B8BBC0] tabular-nums">
                        {Math.round((rc.weight || 0) * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Nearby Landmarks */}
            {segment.nearbyLandmarks?.length > 0 && (
              <div className="space-y-1.5 border-t border-[#393A3D] pt-3.5">
                <div className="text-[10.5px] font-semibold tracking-wider text-[#A1A5AC] uppercase">
                  Nearby Geographical Features
                </div>
                <div className="space-y-1">
                  {segment.nearbyLandmarks.map((lm) => (
                    <div
                      key={lm.id}
                      className="flex items-center justify-between text-[11px] text-[#E3E4E5]"
                    >
                      <span>{lm.label}</span>
                      <span className="text-[#A1A5AC] tabular-nums">Seg {lm.segmentNumber}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sticky Action Footer */}
          <div className="shrink-0 space-y-2 border-t border-[#393A3D] bg-[#1C1D1F] p-3.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => focusAnalyticsMapSegment(segment.id)}
                className="st-interactive st-focus-ring inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#484A4E] bg-[#2B2C2F] px-2.5 py-2 text-[11px] font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/55 hover:text-[#C2F75B] cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>Locate on Map</span>
              </button>
              <button
                type="button"
                onClick={() => toggleAnalyticsCompareSegment(segment.id)}
                className={`st-interactive st-focus-ring inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold cursor-pointer ${
                  isCompared
                    ? 'border-[#C2F75B]/55 bg-[#303925] text-[#C2F75B]'
                    : 'border-[#484A4E] bg-[#2B2C2F] text-[#E3E4E5] hover:border-[#C2F75B]/55'
                }`}
              >
                <GitCompare className="h-3.5 w-3.5" />
                <span>{isCompared ? 'In Compare' : 'Compare'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => openAnalyticsEvidenceDrawer(segment.id, 'evidence')}
                className="st-interactive st-focus-ring inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#484A4E] bg-[#2B2C2F] px-2.5 py-2 text-[11px] font-semibold text-[#E3E4E5] hover:bg-[#393A3D] cursor-pointer"
              >
                <FileSearch className="h-3.5 w-3.5" />
                <span>Review Evidence</span>
              </button>
              <button
                type="button"
                onClick={() => openCorridorInOverview(analytics.corridor.id, segment.id)}
                className="st-interactive st-focus-ring inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C2F75B] px-2.5 py-2 font-display text-[11px] font-bold text-[#151A0E] hover:bg-[#D0FF79] cursor-pointer"
              >
                <span>Inspect in Overview</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
