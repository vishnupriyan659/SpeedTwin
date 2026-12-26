import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUpRight,
  FileSearch,
  ShieldAlert,
  Gauge,
  Activity,
} from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { MOTION_DURATION, MOTION_EASE } from '../../motion/motionTokens.js';
import { AnimatedNumber, useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import { useAnalyticsStudio } from './AnalyticsContext.jsx';
import {
  CloseInstrumentButton,
  CompareLanesButton,
  LocateMapButton,
} from './AnalyticsControls.jsx';

export default function AnalyticsSegmentInspector({ analytics }) {
  const reducedMotion = useReducedMotionPref();
  const {
    inspectorOpen,
    closeSegmentInspector,
    locateOnMap,
    mapOpen,
  } = useAnalyticsStudio();

  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const comparedSegmentIds = useAppStore((s) => s.analytics.comparedSegmentIds);
  const toggleAnalyticsCompareSegment = useAppStore((s) => s.toggleAnalyticsCompareSegment);
  const openAnalyticsEvidenceDrawer = useAppStore((s) => s.openAnalyticsEvidenceDrawer);
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);

  const segment =
    inspectorOpen && selectedSegmentId
      ? analytics?.segments?.find((s) => s.id === selectedSegmentId) || null
      : null;
  const isCompared = Boolean(segment && comparedSegmentIds.includes(segment.id));

  useEffect(() => {
    if (!segment) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeSegmentInspector();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [segment, closeSegmentInspector]);

  return (
    <AnimatePresence>
      {segment && (
        <>
          <div
            aria-hidden="true"
            onClick={closeSegmentInspector}
            className="fixed inset-0 z-30 bg-[#452637]/10"
          />

          <motion.aside
            key={segment.id}
            initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: MOTION_DURATION.panel, ease: MOTION_EASE.gentle }
            }
            role="dialog"
            aria-label={`Analytical inspector for Segment ${segment.segmentNumber}`}
            className={`fixed z-40 flex flex-col overflow-hidden rounded-[20px] border border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] shadow-[0_24px_60px_rgba(69,38,55,0.2)]
              inset-x-3 bottom-3 max-h-[80vh]
              md:inset-x-auto md:top-[128px] md:bottom-5 md:max-h-none md:w-[392px] ${
                mapOpen ? 'md:left-[86px]' : 'md:right-5'
              }`}
          >
            {/* Subtle Strawberry-Champagne Top Accent */}
            <div className="h-[4px] w-full shrink-0 bg-gradient-to-r from-[#B83F59] via-[#F5D9A6] to-[#E3A7AF]" />

            {/* Editorial Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#E3A7AF]/65 bg-[#FFF5F2] px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11.5px] font-semibold tracking-wide text-[#B83F59] uppercase">
                  <span className="font-sign text-[13px] font-bold">{analytics.corridor.code}</span>
                  <span className="text-[#D49AA4]">·</span>
                  <span className="font-mono tabular-nums text-[#6E4458] normal-case tracking-normal">
                    {segment.startKm.toFixed(2)}–{segment.endKm.toFixed(2)} km
                  </span>
                </div>
                <h2 className="mt-0.5 font-editorial text-[22px] font-semibold leading-tight tabular-nums text-[#452637]">
                  Segment {segment.segmentNumber}
                </h2>
                <p className="mt-0.5 text-[13px] text-[#6E4458]">{segment.roadContext}</p>
              </div>
              <CloseInstrumentButton
                onClick={closeSegmentInspector}
                ariaLabel="Close segment inspector"
              />
            </div>

            {/* Scrollable Measurements Body */}
            <div className="flex-1 overflow-y-auto st-scroll-blossom p-5 space-y-5 text-[13.5px]">
              <div className="grid grid-cols-2 divide-y divide-[#E3A7AF]/55 rounded-[14px] border border-[#E3A7AF]/75 bg-[#FFF9F6] overflow-hidden font-mono tabular-nums">
                <div className="p-3.5 border-r border-[#E3A7AF]/55">
                  <div className="font-sans text-[11.5px] text-[#8F6074]">Screening decision</div>
                  <div
                    className="mt-1 font-sans text-[13.5px] font-bold"
                    style={{ color: DECISION_META[segment.decision]?.color }}
                  >
                    {DECISION_META[segment.decision]?.label}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="font-sans text-[11.5px] text-[#8F6074]">Evidence coverage</div>
                  <div className="mt-1 text-[15px] font-bold text-[#452637]">
                    <AnimatedNumber value={segment.evidenceCompletenessPct} suffix="%" animateOnMount duration={400} />
                  </div>
                </div>
                <div className="p-3.5 border-r border-[#E3A7AF]/55">
                  <div className="font-sans text-[11.5px] text-[#8F6074]">Screening risk score</div>
                  <div className="mt-1 text-[15px] font-bold text-[#452637]">
                    {segment.priorityScore !== null ? (
                      <AnimatedNumber value={segment.priorityScore} suffix=" / 100" animateOnMount duration={400} />
                    ) : (
                      'Unavailable'
                    )}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="font-sans text-[11.5px] text-[#8F6074]">Horizontal curvature</div>
                  <div className="mt-1 text-[15px] font-bold text-[#452637]">
                    {segment.curvatureDeg}°{segment.isSharpCurve ? ' · Sharp' : ''}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[#E3A7AF]/50 pt-4">
                <div className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-[#8F6074] uppercase">
                  <Gauge className="h-3.5 w-3.5 text-[#0284C7]" />
                  <span>Speed Alignment</span>
                </div>

                <div className="space-y-2 rounded-[14px] border border-[#E3A7AF]/65 bg-[#FFF9F6] p-3.5 font-mono tabular-nums text-[13px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-sans text-[#6E4458]">Operating speed (85th)</span>
                    <span className="font-bold text-[#0284C7]">
                      {segment.operatingSpeedKmh !== null ? `${segment.operatingSpeedKmh} km/h` : 'Unavailable'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-sans text-[#6E4458]">Preliminary benchmark</span>
                    <span className="font-bold text-[#0E7A56]">
                      {segment.preliminaryBenchmarkKmh !== null
                        ? `${segment.preliminaryBenchmarkKmh} km/h`
                        : 'Unavailable'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-sans text-[#6E4458]">Verified posted limit</span>
                    <span className="font-bold text-[#452637]">
                      {segment.recordedPostedLimitKmh !== null
                        ? `${segment.recordedPostedLimitKmh} km/h`
                        : 'Unverified'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 border-t border-[#E3A7AF]/55 pt-2">
                    <span className="font-sans font-medium text-[#452637]">Benchmark differential</span>
                    <span
                      className={`font-bold ${
                        segment.benchmarkDifferentialKmh === null
                          ? 'text-[#8F6074]'
                          : segment.benchmarkDifferentialKmh > 0
                            ? 'text-[#D12E47]'
                            : 'text-[#0E7A56]'
                      }`}
                    >
                      {segment.benchmarkDifferentialKmh !== null
                        ? `${segment.benchmarkDifferentialKmh > 0 ? '+' : ''}${segment.benchmarkDifferentialKmh} km/h`
                        : 'Unavailable'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[#E3A7AF]/50 pt-4">
                <div className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-[#8F6074] uppercase">
                  <Activity className="h-3.5 w-3.5 text-[#B83F59]" />
                  <span>Exposure &amp; Uncertainty</span>
                </div>
                <div className="grid grid-cols-3 divide-x divide-[#E3A7AF]/55 rounded-[14px] border border-[#E3A7AF]/65 bg-[#FFF9F6] font-mono tabular-nums">
                  <div className="p-3">
                    <div className="font-sans text-[11px] text-[#8F6074]">VRU Risk</div>
                    <div className="mt-1 text-[16px] font-bold text-[#452637]">
                      {segment.vruRisk ?? '—'}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="font-sans text-[11px] text-[#8F6074]">Highway</div>
                    <div className="mt-1 text-[16px] font-bold text-[#452637]">
                      {segment.openHighwayRisk ?? '—'}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="font-sans text-[11px] text-[#8F6074]">Spread</div>
                    <div className="mt-1 text-[16px] font-bold text-[#B45309]">
                      {segment.uncertaintySpreadKmh !== null ? `±${segment.uncertaintySpreadKmh}` : '—'}
                    </div>
                  </div>
                </div>
                {segment.confidenceIntervalKmh && (
                  <p className="text-[12px] text-[#6E4458] tabular-nums">
                    Screening interval:{' '}
                    <strong className="font-mono text-[#452637]">
                      {segment.confidenceIntervalKmh[0]}–{segment.confidenceIntervalKmh[1]} km/h
                    </strong>
                  </p>
                )}
              </div>

              {segment.riskContributors?.length > 0 && (
                <div className="space-y-2 border-t border-[#E3A7AF]/50 pt-4">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-[#8F6074] uppercase">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#D97706]" />
                    <span>Primary Risk Contributors</span>
                  </div>
                  <div className="space-y-1.5">
                    {segment.riskContributors.map((rc, i) => (
                      <div
                        key={`${segment.id}-rc-${i}`}
                        className="flex items-center justify-between gap-2 rounded-[10px] border border-[#E3A7AF]/60 bg-[#FFF9F6] px-3 py-2 text-[13px]"
                      >
                        <span className="text-[#452637]">{rc.factor}</span>
                        <span className="shrink-0 font-mono text-[12px] font-bold text-[#B83F59] tabular-nums">
                          {Math.round((rc.weight || 0) * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {segment.nearbyLandmarks?.length > 0 && (
                <div className="space-y-2 border-t border-[#E3A7AF]/50 pt-4">
                  <div className="text-[11.5px] font-semibold tracking-wide text-[#8F6074] uppercase">
                    Nearby Corridor Landmarks
                  </div>
                  <div className="space-y-1.5">
                    {segment.nearbyLandmarks.map((lm) => (
                      <div
                        key={lm.id}
                        className="flex items-center justify-between text-[13px] text-[#452637]"
                      >
                        <span>{lm.label}</span>
                        <span className="font-mono text-[12px] text-[#8F6074] tabular-nums">
                          Seg {lm.segmentNumber}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Action Footer */}
            <div className="shrink-0 space-y-2 border-t border-[#E3A7AF]/75 bg-[#FFF5F2] p-4">
              <div className="grid grid-cols-2 gap-2">
                <LocateMapButton
                  label="Locate on Map"
                  active
                  onClick={() =>
                    locateOnMap({
                      segmentId: segment.id,
                      title: `Segment ${segment.segmentNumber} Location`,
                      contextNote: `${segment.startKm.toFixed(2)}–${segment.endKm.toFixed(2)} km · ${segment.roadContext}`,
                    })
                  }
                  className="w-full justify-center"
                />
                <CompareLanesButton
                  label={isCompared ? 'In Compare' : 'Compare'}
                  active={isCompared}
                  onClick={() => toggleAnalyticsCompareSegment(segment.id)}
                  className="w-full justify-center"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openAnalyticsEvidenceDrawer(segment.id, 'evidence')}
                  className="st-interactive st-focus-ring inline-flex items-center justify-center gap-1.5 rounded-[11px] border border-[#E3A7AF] bg-[#FFFDFB] px-3 py-2 text-[12.5px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer"
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  <span>Review Evidence</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCorridorInOverview(analytics.corridor.id, segment.id)}
                  className="st-interactive st-focus-ring inline-flex items-center justify-center gap-1.5 rounded-[11px] border border-[#E3A7AF] bg-[#FFFDFB] px-3 py-2 text-[12.5px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer"
                >
                  <span>Open in Overview</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
