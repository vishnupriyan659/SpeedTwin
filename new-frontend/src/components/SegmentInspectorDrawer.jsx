import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Clock,
  HelpCircle,
  ShieldAlert,
  Box,
} from 'lucide-react';
import { DECISION_META } from '../adapters/previewDataAdapter.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import { useAppStore } from '../store/useAppStore.js';

const DRAWER_TABS = [
  { id: 'risk', label: 'Risk & Benchmark' },
  { id: 'uncertainty', label: 'Uncertainty' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'recommendations', label: 'Recommendations' },
];

function StatusIcon({ status }) {
  if (status === 'available') return <CheckCircle2 className="h-4 w-4 text-[#32D296] shrink-0" />;
  if (status === 'partial') return <AlertTriangle className="h-4 w-4 text-[#FFB547] shrink-0" />;
  if (status === 'pending') return <Clock className="h-4 w-4 text-[#98A2B3] shrink-0" />;
  return <HelpCircle className="h-4 w-4 text-[#FF5267] shrink-0" />;
}

export default function SegmentInspectorDrawer({ bundle, segment }) {
  const isOpen = useAppStore((s) => s.inspectorDrawerOpen);
  const closeInspectorDrawer = useAppStore((s) => s.closeInspectorDrawer);
  const activeTab = useAppStore((s) => s.inspectorActiveTab);
  const setActiveTab = useAppStore((s) => s.setInspectorActiveTab);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const inspectSegmentIn3D = useAppStore((s) => s.inspectSegmentIn3D);
  const mapMode = useAppStore((s) => s.mapMode);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);

  if (!bundle || !segment) return null;

  const meta = DECISION_META[segment.decision] || DECISION_META.CANNOT_ASSESS;
  const segIdx = bundle.segments.findIndex((s) => s.id === segment.id);
  const prevSeg = segIdx > 0 ? bundle.segments[segIdx - 1] : null;
  const nextSeg = segIdx < bundle.segments.length - 1 ? bundle.segments[segIdx + 1] : null;

  const opSpeed = useSyntheticSpeedDemo
    ? segment.syntheticDemoSpeedKmh
    : segment.operatingSpeedKmh;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeInspectorDrawer}
            className="absolute inset-0 bg-black/70"
          />

          {/* Sliding Dark Petrol Evidence Drawer */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label={`Detailed inspection for Segment ${segment.segmentNumber}`}
            className="relative z-10 flex h-full w-full max-w-[480px] flex-col border-l border-[#393A3D] bg-[#232426] text-[#E3E4E5] shadow-2xl"
          >
            {/* Header */}
            <div className="border-b border-[#393A3D] bg-[#1C1D1F] px-5 pt-4 pb-3.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-medium text-[#A1A5AC] tabular-nums">
                    <span className="text-[#C2F75B] font-semibold">{bundle.corridor.code}</span>
                    <span>·</span>
                    <span>
                      {segment.startKm.toFixed(2)}–{segment.endKm.toFixed(2)} km
                    </span>
                    <span>·</span>
                    <span>{(segment.lengthKm * 1000).toFixed(0)} m</span>
                  </div>
                  <h2 className="mt-0.5 font-display text-2xl font-extrabold text-[#F5F5F3] tabular-nums">
                    Segment {segment.segmentNumber}
                  </h2>
                  <p className="text-xs font-medium text-[#B8BBC0]">{segment.roadContext}</p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!prevSeg}
                    onClick={() => prevSeg && selectSegment(prevSeg.id, { focusCamera: true })}
                    aria-label="Previous segment"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#484A4E] bg-[#2B2C2F] text-[#E3E4E5] transition-colors hover:bg-[#393A3D] hover:text-[#F5F5F3] disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={!nextSeg}
                    onClick={() => nextSeg && selectSegment(nextSeg.id, { focusCamera: true })}
                    aria-label="Next segment"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#484A4E] bg-[#2B2C2F] text-[#E3E4E5] transition-colors hover:bg-[#393A3D] hover:text-[#F5F5F3] disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={closeInspectorDrawer}
                    aria-label="Close inspection drawer"
                    className="ml-1 flex h-8 w-8 items-center justify-center rounded-xl bg-[#2B2C2F] text-[#F5F5F3] transition-colors hover:bg-[#393A3D] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    style={{
                      backgroundColor: meta.softBg,
                      color: meta.softText,
                      borderColor: meta.borderColor,
                    }}
                    className="rounded-md border px-2 py-0.5 text-xs font-semibold"
                  >
                    {meta.label}
                  </span>
                  <span className="text-xs text-[#A1A5AC]">{segment.verificationStatus}</span>
                </div>

                {FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && mapMode !== '3d' && (
                  <button
                    type="button"
                    onClick={() => {
                      inspectSegmentIn3D(segment.id);
                      closeInspectorDrawer();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#C2F75B]/45 bg-[#303925] px-2 py-1 text-[11px] font-semibold text-[#C2F75B] hover:bg-[#393A3D] cursor-pointer"
                  >
                    <Box className="h-3 w-3" />
                    <span>3D Cutout</span>
                  </button>
                )}
              </div>

              {/* Section Tabs */}
              <div className="mt-3.5 flex gap-1 overflow-x-auto rounded-xl bg-[#232426] p-1">
                {DRAWER_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-[#C2F75B] text-[#151A0E] shadow-sm'
                        : 'text-[#A1A5AC] hover:text-[#F5F5F3]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto st-scroll px-5 py-4 space-y-4">
              {/* TAB 1: RISK AND BENCHMARK */}
              {activeTab === 'risk' && (
                <>
                  <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4">
                    <div className="mb-3 text-xs font-semibold text-[#B8BBC0]">
                      Speed & Benchmark Comparison
                    </div>
                    <div className="grid grid-cols-3 gap-3 tabular-nums">
                      <div>
                        <div className="text-[11px] text-[#A1A5AC]">Posted Limit</div>
                        <div className="mt-1 font-display text-base font-extrabold text-[#F5F5F3]">
                          {segment.recordedPostedLimitKmh !== null
                            ? `${segment.recordedPostedLimitKmh} km/h`
                            : 'Unknown'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#A1A5AC]">Prelim. Benchmark</div>
                        <div className="mt-1 font-display text-base font-extrabold text-[#C2F75B]">
                          {segment.preliminaryBenchmarkKmh !== null
                            ? `${segment.preliminaryBenchmarkKmh} km/h`
                            : segment.decision === 'CANNOT_ASSESS'
                              ? 'Unavailable'
                              : 'Pending'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#A1A5AC]">Operating Speed</div>
                        <div className="mt-1 font-display text-base font-extrabold text-[#E3E4E5]">
                          {opSpeed !== null ? `${opSpeed} km/h` : 'Unavailable'}
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 border-t border-[#393A3D] pt-2.5 text-[11px] leading-relaxed text-[#A1A5AC]">
                      Preliminary engineering safe-speed benchmarks are screening advisories and do
                      not replace legally notified posted speed limits.
                    </p>
                  </div>

                  {/* Risk Index Bars */}
                  <div className="space-y-3 rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4">
                    <div className="text-xs font-semibold text-[#B8BBC0]">
                      Screening Risk Components
                    </div>
                    {[
                      { label: 'Safety Priority Score', val: segment.priorityScore, color: '#32D296' },
                      { label: 'Vulnerable Road User Risk', val: segment.vruRisk, color: '#FFB547' },
                      { label: 'Open Highway Risk', val: segment.openHighwayRisk, color: '#38BDF8' },
                    ].map((metric) => (
                      <div key={metric.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-medium text-[#E3E4E5]">{metric.label}</span>
                          <span className="font-bold text-[#F5F5F3]">
                            {metric.val !== null ? `${metric.val} / 100` : 'Unavailable'}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#393A3D]">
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

                  {/* Risk Contributors */}
                  <div>
                    <div className="mb-2 text-xs font-semibold text-[#B8BBC0]">
                      Primary Risk Contributors
                    </div>
                    <div className="divide-y divide-[#393A3D] rounded-2xl border border-[#393A3D] bg-[#2B2C2F]">
                      {segment.riskContributors.map((rc) => (
                        <div
                          key={rc.factor}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                        >
                          <span className="font-medium text-[#E3E4E5]">{rc.factor}</span>
                          <span className="shrink-0 font-display font-bold text-[#C2F75B] tabular-nums">
                            {Math.round(rc.weight * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Decision interpretation note */}
                  <div className="rounded-xl border border-[#393A3D] bg-[#212224] p-3.5 text-xs leading-relaxed text-[#B8BBC0]">
                    <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#F5F5F3]">
                      <ShieldAlert className="h-3.5 w-3.5 text-[#C2F75B]" />
                      <span>Screening interpretation ({meta.label})</span>
                    </div>
                    {meta.description}
                  </div>
                </>
              )}

              {/* TAB 2: UNCERTAINTY */}
              {activeTab === 'uncertainty' && (
                <>
                  <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4">
                    <div className="text-xs font-semibold text-[#B8BBC0]">
                      Benchmark Uncertainty Spread
                    </div>
                    <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                      <span className="font-display text-3xl font-extrabold text-[#F5F5F3]">
                        ±{segment.uncertaintySpreadKmh}
                      </span>
                      <span className="text-sm font-medium text-[#A1A5AC]">km/h</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#A1A5AC]">
                      Reflects combined variance from missing signage verification, operating speed
                      probe density, and aerial frontage interpretation.
                    </p>
                  </div>

                  <dl className="divide-y divide-[#393A3D] rounded-2xl border border-[#393A3D] bg-[#2B2C2F] text-xs">
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="text-[#A1A5AC]">Signage Verification</dt>
                      <dd className="font-semibold text-[#F5F5F3]">
                        {segment.uncertaintyBreakdown.signageConfidence}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="text-[#A1A5AC]">Speed Telemetry Samples</dt>
                      <dd className="font-semibold text-[#F5F5F3] tabular-nums">
                        {segment.uncertaintyBreakdown.speedSampleSize > 0
                          ? `${segment.uncertaintyBreakdown.speedSampleSize} passes`
                          : 'None recorded'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="text-[#A1A5AC]">Confidence Band (Prelim.)</dt>
                      <dd className="font-semibold text-[#C2F75B] tabular-nums">
                        {segment.uncertaintyBreakdown.confidenceIntervalKmh
                          ? `${segment.uncertaintyBreakdown.confidenceIntervalKmh[0]}–${segment.uncertaintyBreakdown.confidenceIntervalKmh[1]} km/h`
                          : 'Pending verification'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="text-[#A1A5AC]">Geometry Basis</dt>
                      <dd className="font-semibold text-[#F5F5F3]">
                        {segment.uncertaintyBreakdown.geometrySource}
                      </dd>
                    </div>
                  </dl>
                </>
              )}

              {/* TAB 3: EVIDENCE */}
              {activeTab === 'evidence' && (
                <>
                  <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#B8BBC0]">
                        Evidence Completeness
                      </span>
                      <span className="font-display text-lg font-extrabold text-[#32D296] tabular-nums">
                        {segment.evidenceCompletenessPct}%
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#393A3D]">
                      <div
                        className="h-full rounded-full bg-[#32D296]"
                        style={{ width: `${segment.evidenceCompletenessPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    {segment.evidenceItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start gap-3 rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-3.5"
                      >
                        <StatusIcon status={item.status} />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#F5F5F3]">{item.label}</div>
                          <div className="mt-0.5 text-xs text-[#A1A5AC]">{item.value}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* TAB 4: RECOMMENDATIONS */}
              {activeTab === 'recommendations' && (
                <div className="space-y-2.5">
                  {segment.recommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#F5F5F3]">
                          {rec.title}
                        </span>
                        <span className="shrink-0 rounded-md border border-[#C2F75B]/35 bg-[#303925] px-2 py-0.5 text-[11px] font-semibold text-[#C2F75B]">
                          {rec.priority}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#B8BBC0]">{rec.detail}</p>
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
