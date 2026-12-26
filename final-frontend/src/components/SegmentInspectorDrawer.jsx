import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Clock,
  HelpCircle,
} from 'lucide-react';
import { DECISION_META } from '../adapters/previewDataAdapter.js';
import { MOTION_EASE, MOTION_TRANSITION } from '../motion/motionTokens.js';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { SurfaceModeGlyph } from './HandcraftedControls.jsx';
import { DECISION_TEXT_ON_BLOSSOM, SafetyStatusGlyph } from './SegmentSummary.jsx';
import { useAppStore } from '../store/useAppStore.js';

const DRAWER_TABS = [
  { id: 'risk', label: 'Risk & benchmark' },
  { id: 'uncertainty', label: 'Uncertainty' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'recommendations', label: 'Actions' },
];

function StatusIcon({ status }) {
  if (status === 'available') return <CheckCircle2 className="h-4 w-4 text-[#0B6B50] shrink-0" />;
  if (status === 'partial') return <AlertTriangle className="h-4 w-4 text-[#8C4900] shrink-0" />;
  if (status === 'pending') return <Clock className="h-4 w-4 text-[#6E4458] shrink-0" />;
  return <HelpCircle className="h-4 w-4 text-[#B81429] shrink-0" />;
}

/**
 * Pastel Editorial Detailed Segment Evidence Drawer
 *
 * - Blossom Pink (#FFD5D5) reading surface with Strawberry (#FFB3B8) header & Deep Berry (#452637) ink
 * - Light subtle backdrop scrim (bg-[#452637]/16) so the map stays bright and legible
 * - Direct one-click "Inspect in 3D" trigger into MapLibre 3D geographical view
 */
export default function SegmentInspectorDrawer({ bundle, segment }) {
  const reducedMotion = useReducedMotionPref();
  const isOpen = useAppStore((s) => s.inspectorDrawerOpen);
  const closeInspectorDrawer = useAppStore((s) => s.closeInspectorDrawer);
  const activeTab = useAppStore((s) => s.inspectorActiveTab);
  const setActiveTab = useAppStore((s) => s.setInspectorActiveTab);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const inspectSegmentIn3D = useAppStore((s) => s.inspectSegmentIn3D);
  const mapMode = useAppStore((s) => s.mapMode);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeInspectorDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, closeInspectorDrawer]);

  if (!bundle || !segment) return null;

  const meta = DECISION_META[segment.decision] || DECISION_META.CANNOT_ASSESS;
  const labelColor = DECISION_TEXT_ON_BLOSSOM[segment.decision] || '#452637';
  const segIdx = bundle.segments.findIndex((s) => s.id === segment.id);
  const prevSeg = segIdx > 0 ? bundle.segments[segIdx - 1] : null;
  const nextSeg = segIdx < bundle.segments.length - 1 ? bundle.segments[segIdx + 1] : null;

  const opSpeed = useSyntheticSpeedDemo
    ? segment.syntheticDemoSpeedKmh
    : segment.operatingSpeedKmh;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="st-overview-drawer fixed inset-0 z-50 flex justify-end">
          {/* Light, subtle scrim — keeps map visible without dark dimming */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeInspectorDrawer}
            className="absolute inset-0 bg-[#452637]/16"
          />

          <motion.div
            initial={reducedMotion ? false : { x: '100%' }}
            animate={{ x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { x: '100%' }}
            transition={
              reducedMotion ? { duration: 0 } : { duration: 0.32, ease: MOTION_EASE.expo }
            }
            role="dialog"
            aria-modal="true"
            aria-label={`Detailed evidence for Segment ${segment.segmentNumber}`}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className="relative z-10 flex h-full w-full max-w-[492px] flex-col border-l border-[#E3A7AF] bg-[#FFD5D5] text-[#452637] shadow-[0_0_48px_rgba(69,38,55,0.22)]"
          >
            {/* Header */}
            <div className="shrink-0 border-b border-[#E3A7AF] bg-[#FFB3B8] px-5 pt-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 st-type-num text-[11.5px] text-[#6E4458]">
                    <span className="font-sign text-[13px] tracking-[0.04em] text-[#B83F59]">
                      {bundle.corridor.code}
                    </span>
                    <span className="text-[#E3A7AF]">·</span>
                    <span>
                      {segment.startKm.toFixed(2)}–{segment.endKm.toFixed(2)} km
                    </span>
                    <span className="text-[#E3A7AF]">·</span>
                    <span>{(segment.lengthKm * 1000).toFixed(0)} m</span>
                  </div>
                  <h2 className="mt-0.5 font-editorial text-[26px] font-medium leading-[1.15] text-[#452637] tabular-nums">
                    Segment {segment.segmentNumber}
                  </h2>
                  <p className="mt-0.5 text-[12.5px] text-[#6E4458]">{segment.roadContext}</p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-sparkle-variant="step-prev"
                    disabled={!prevSeg}
                    onClick={() => prevSeg && selectSegment(prevSeg.id, { focusCamera: true })}
                    aria-label="Previous segment"
                    className="group st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFD5D5] disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4 transition-transform duration-150 group-hover:-translate-x-0.5" />
                  </button>
                  <button
                    type="button"
                    data-sparkle-variant="step-next"
                    disabled={!nextSeg}
                    onClick={() => nextSeg && selectSegment(nextSeg.id, { focusCamera: true })}
                    aria-label="Next segment"
                    className="group st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFD5D5] disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>
                  <button
                    type="button"
                    onClick={closeInspectorDrawer}
                    aria-label="Close evidence drawer"
                    className="st-interactive st-focus-ring ml-1 flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#9E324A] bg-[#B83F59] text-[#FFF7F7] hover:bg-[#9E324A] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[12px]">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <SafetyStatusGlyph decision={segment.decision} size={13} />
                    <span style={{ color: labelColor }}>{meta.label}</span>
                  </span>
                  <span className="text-[#E3A7AF]">·</span>
                  <span className="text-[#6E4458]">{segment.verificationStatus}</span>
                </div>

                {mapMode !== '3d' && (
                  <button
                    type="button"
                    onClick={() => {
                      inspectSegmentIn3D(segment.id);
                      closeInspectorDrawer();
                    }}
                    className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] px-2.5 py-1 text-[11.5px] font-semibold text-[#452637] hover:border-[#B83F59] hover:bg-[#FFD5D5] cursor-pointer"
                  >
                    <SurfaceModeGlyph mode="3d" active={false} />
                    <span>3D view</span>
                  </button>
                )}
              </div>

              <div className="mt-4 flex items-center gap-5 overflow-x-auto">
                {DRAWER_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative pb-2.5 text-[12.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        active ? 'text-[#452637]' : 'text-[#6E4458] hover:text-[#452637]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {active && (
                        <motion.span
                          layoutId={reducedMotion ? undefined : 'drawer-active-tab'}
                          transition={
                            reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide
                          }
                          className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-t bg-[#B83F59]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto st-scroll-blossom divide-y divide-[#E3A7AF]/80">
              {activeTab === 'risk' && (
                <>
                  <div className="px-5 py-4">
                    <h3 className="font-display text-[13px] font-semibold text-[#452637]">
                      Speed &amp; benchmark comparison
                    </h3>
                    <div className="mt-3 grid grid-cols-3 gap-3 rounded-[10px] border border-[#E3A7AF] bg-[#FFE5E5] p-3">
                      <div>
                        <div className="text-[11px] text-[#6E4458]">Posted limit</div>
                        <div className="mt-1 st-type-num text-[15px] font-bold text-[#452637]">
                          {segment.recordedPostedLimitKmh !== null
                            ? `${segment.recordedPostedLimitKmh} km/h`
                            : 'Not recorded'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#6E4458]">Prelim. benchmark</div>
                        <div className="mt-1 st-type-num text-[15px] font-bold text-[#B83F59]">
                          {segment.preliminaryBenchmarkKmh !== null
                            ? `${segment.preliminaryBenchmarkKmh} km/h`
                            : segment.decision === 'CANNOT_ASSESS'
                              ? 'Unavailable'
                              : 'Pending'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#6E4458]">Operating speed</div>
                        <div className="mt-1 st-type-num text-[15px] font-bold text-[#452637]">
                          {opSpeed !== null ? `${opSpeed} km/h` : 'Unavailable'}
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 text-[11.5px] leading-relaxed text-[#6E4458]">
                      Preliminary engineering safe-speed benchmarks are screening advisories and do
                      not replace legally notified posted speed limits.
                    </p>
                  </div>

                  <div className="px-5 py-4 space-y-3.5">
                    <h3 className="font-display text-[13px] font-semibold text-[#452637]">
                      Screening risk components
                    </h3>
                    {[
                      { label: 'Safety priority score', val: segment.priorityScore, color: '#B83F59' },
                      { label: 'Vulnerable road user risk', val: segment.vruRisk, color: '#D97B0C' },
                      { label: 'Open highway risk', val: segment.openHighwayRisk, color: '#6E4458' },
                    ].map((metric) => (
                      <div key={metric.label} className="space-y-1.5">
                        <div className="flex items-baseline justify-between text-[12px]">
                          <span className="text-[#6E4458]">{metric.label}</span>
                          <span className="st-type-num font-semibold text-[#452637]">
                            {metric.val !== null ? `${metric.val} / 100` : 'Unavailable'}
                          </span>
                        </div>
                        <div className="h-[4px] w-full overflow-hidden rounded-full bg-[#F2BDC5]">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${metric.val ?? 0}%`,
                              backgroundColor: metric.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="px-5 py-4">
                    <h3 className="mb-2.5 font-display text-[13px] font-semibold text-[#452637]">
                      Primary risk contributors
                    </h3>
                    <div className="divide-y divide-[#E3A7AF]/65">
                      {segment.riskContributors.map((rc) => (
                        <div
                          key={rc.factor}
                          className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-[12.5px]"
                        >
                          <span className="text-[#452637]">{rc.factor}</span>
                          <span className="shrink-0 st-type-num text-[12.5px] font-bold text-[#B83F59]">
                            {Math.round(rc.weight * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="px-5 py-4">
                    <div className="mb-1.5 flex items-center gap-2 font-display text-[13px] font-semibold text-[#452637]">
                      <SafetyStatusGlyph decision={segment.decision} size={13} />
                      <span>Classification guidance ({meta.label})</span>
                    </div>
                    <p className="text-[12px] leading-relaxed text-[#6E4458]">
                      {meta.description}
                    </p>
                  </div>
                </>
              )}

              {activeTab === 'uncertainty' && (
                <>
                  <div className="px-5 py-4">
                    <h3 className="font-display text-[13px] font-semibold text-[#452637]">
                      Benchmark uncertainty spread
                    </h3>
                    <div className="mt-2 flex items-baseline gap-2 st-type-num">
                      <span className="font-editorial text-[32px] font-medium leading-none text-[#B83F59]">
                        ±{segment.uncertaintySpreadKmh}
                      </span>
                      <span className="text-[13px] text-[#6E4458]">km/h</span>
                    </div>
                    <p className="mt-2 text-[12px] leading-relaxed text-[#6E4458]">
                      Reflects combined variance from signage verification status, operating speed
                      sample density, and aerial frontage interpretation.
                    </p>
                  </div>

                  <dl className="divide-y divide-[#E3A7AF]/65 px-5 text-[12.5px]">
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-[#6E4458]">Signage verification</dt>
                      <dd className="font-semibold text-[#452637]">
                        {segment.uncertaintyBreakdown.signageConfidence}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-[#6E4458]">Speed probe samples</dt>
                      <dd className="st-type-num font-semibold text-[#452637]">
                        {segment.uncertaintyBreakdown.speedSampleSize > 0
                          ? `${segment.uncertaintyBreakdown.speedSampleSize} passes`
                          : 'None recorded'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-[#6E4458]">Confidence band (prelim.)</dt>
                      <dd className="st-type-num font-bold text-[#B83F59]">
                        {segment.uncertaintyBreakdown.confidenceIntervalKmh
                          ? `${segment.uncertaintyBreakdown.confidenceIntervalKmh[0]}–${segment.uncertaintyBreakdown.confidenceIntervalKmh[1]} km/h`
                          : 'Pending verification'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-[#6E4458]">Geometry basis</dt>
                      <dd className="font-semibold text-[#452637]">
                        {segment.uncertaintyBreakdown.geometrySource}
                      </dd>
                    </div>
                  </dl>
                </>
              )}

              {activeTab === 'evidence' && (
                <>
                  <div className="px-5 py-4">
                    <div className="flex items-baseline justify-between">
                      <h3 className="font-display text-[13px] font-semibold text-[#452637]">
                        Evidence completeness
                      </h3>
                      <span className="st-type-num text-[15px] font-bold text-[#B83F59]">
                        {segment.evidenceCompletenessPct}%
                      </span>
                    </div>
                    <div className="mt-2.5 h-[4px] w-full overflow-hidden rounded-full bg-[#F2BDC5]">
                      <div
                        className="h-full rounded-full bg-[#B83F59]"
                        style={{ width: `${segment.evidenceCompletenessPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-[#E3A7AF]/65 px-5">
                    {segment.evidenceItems.map((item) => (
                      <div key={item.id} className="flex items-start gap-3 py-3.5">
                        <StatusIcon status={item.status} />
                        <div className="min-w-0 flex-1">
                          <div className="text-[12.5px] font-semibold text-[#452637]">
                            {item.label}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[#6E4458]">{item.value}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {activeTab === 'recommendations' && (
                <div className="divide-y divide-[#E3A7AF]/65 px-5">
                  {segment.recommendations.map((rec, idx) => (
                    <div key={idx} className="py-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[#452637]">
                          {rec.title}
                        </span>
                        <span
                          className={`shrink-0 text-[11.5px] font-bold ${
                            rec.priority === 'Immediate'
                              ? 'text-[#B81429]'
                              : rec.priority === 'Short-term'
                                ? 'text-[#8C4900]'
                                : 'text-[#B83F59]'
                          }`}
                        >
                          {rec.priority}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[12px] leading-relaxed text-[#6E4458]">
                        {rec.detail}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
