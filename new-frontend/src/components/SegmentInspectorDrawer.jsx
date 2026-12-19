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
  if (status === 'available') return <CheckCircle2 className="h-4 w-4 text-[#35E5AA] shrink-0" />;
  if (status === 'partial') return <AlertTriangle className="h-4 w-4 text-[#FFB547] shrink-0" />;
  if (status === 'pending') return <Clock className="h-4 w-4 text-[#A3AAB8] shrink-0" />;
  return <HelpCircle className="h-4 w-4 text-[#FF4D61] shrink-0" />;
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
            className="absolute inset-0 bg-[#021219]/70"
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
            className="relative z-10 flex h-full w-full max-w-[480px] flex-col border-l border-white/12 bg-[#041921] text-[#F5FAFA] shadow-2xl"
          >
            {/* Header */}
            <div className="border-b border-white/10 px-5 pt-4 pb-3.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-medium text-[#9BB3B9] tabular-nums">
                    <span className="text-[#35E5AA] font-semibold">{bundle.corridor.code}</span>
                    <span>·</span>
                    <span>
                      {segment.startKm.toFixed(2)}–{segment.endKm.toFixed(2)} km
                    </span>
                    <span>·</span>
                    <span>{(segment.lengthKm * 1000).toFixed(0)} m</span>
                  </div>
                  <h2 className="mt-0.5 font-display text-2xl font-extrabold text-[#F5FAFA] tabular-nums">
                    Segment {segment.segmentNumber}
                  </h2>
                  <p className="text-xs font-medium text-[#CFE0E4]">{segment.roadContext}</p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!prevSeg}
                    onClick={() => prevSeg && selectSegment(prevSeg.id, { focusCamera: true })}
                    aria-label="Previous segment"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/12 text-[#CFE0E4] transition-colors hover:bg-white/8 hover:text-white disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={!nextSeg}
                    onClick={() => nextSeg && selectSegment(nextSeg.id, { focusCamera: true })}
                    aria-label="Next segment"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/12 text-[#CFE0E4] transition-colors hover:bg-white/8 hover:text-white disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={closeInspectorDrawer}
                    aria-label="Close inspection drawer"
                    className="ml-1 flex h-8 w-8 items-center justify-center rounded-xl bg-white/8 text-[#F5FAFA] transition-colors hover:bg-white/16 cursor-pointer"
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
                  <span className="text-xs text-[#9BB3B9]">{segment.verificationStatus}</span>
                </div>

                {FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && mapMode !== '3d' && (
                  <button
                    type="button"
                    onClick={() => {
                      inspectSegmentIn3D(segment.id);
                      closeInspectorDrawer();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#35E5AA]/35 bg-[#35E5AA]/12 px-2 py-1 text-[11px] font-semibold text-[#35E5AA] hover:bg-[#35E5AA]/20 cursor-pointer"
                  >
                    <Box className="h-3 w-3" />
                    <span>3D Cutout</span>
                  </button>
                )}
              </div>

              {/* Section Tabs */}
              <div className="mt-3.5 flex gap-1 overflow-x-auto rounded-xl bg-[#021117] p-1">
                {DRAWER_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-[#0C333F] text-[#35E5AA] shadow-sm'
                        : 'text-[#9BB3B9] hover:text-[#F5FAFA]'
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
                  <div className="rounded-2xl border border-white/10 bg-[#07222C] p-4">
                    <div className="mb-3 text-xs font-semibold text-[#A3B9BE]">
                      Speed & Benchmark Comparison
                    </div>
                    <div className="grid grid-cols-3 gap-3 tabular-nums">
                      <div>
                        <div className="text-[11px] text-[#8FA8AE]">Posted Limit</div>
                        <div className="mt-1 font-display text-base font-extrabold text-[#F5FAFA]">
                          {segment.recordedPostedLimitKmh !== null
                            ? `${segment.recordedPostedLimitKmh} km/h`
                            : 'Unknown'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#8FA8AE]">Prelim. Benchmark</div>
                        <div className="mt-1 font-display text-base font-extrabold text-[#35E5AA]">
                          {segment.preliminaryBenchmarkKmh !== null
                            ? `${segment.preliminaryBenchmarkKmh} km/h`
                            : segment.decision === 'CANNOT_ASSESS'
                              ? 'Unavailable'
                              : 'Pending'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#8FA8AE]">Operating Speed</div>
                        <div className="mt-1 font-display text-base font-extrabold text-[#E4F2F5]">
                          {opSpeed !== null ? `${opSpeed} km/h` : 'Unavailable'}
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 border-t border-white/10 pt-2.5 text-[11px] leading-relaxed text-[#9BB3B9]">
                      Preliminary engineering safe-speed benchmarks are screening advisories and do
                      not replace legally notified posted speed limits.
                    </p>
                  </div>

                  {/* Risk Index Bars */}
                  <div className="space-y-3 rounded-2xl border border-white/10 bg-[#07222C]/70 p-4">
                    <div className="text-xs font-semibold text-[#A3B9BE]">
                      Screening Risk Components
                    </div>
                    {[
                      { label: 'Safety Priority Score', val: segment.priorityScore, color: '#35E5AA' },
                      { label: 'Vulnerable Road User Risk', val: segment.vruRisk, color: '#FFB547' },
                      { label: 'Open Highway Risk', val: segment.openHighwayRisk, color: '#38D9E6' },
                    ].map((metric) => (
                      <div key={metric.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-medium text-[#D6E6EA]">{metric.label}</span>
                          <span className="font-bold text-[#F5FAFA]">
                            {metric.val !== null ? `${metric.val} / 100` : 'Unavailable'}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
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
                    <div className="mb-2 text-xs font-semibold text-[#A3B9BE]">
                      Primary Risk Contributors
                    </div>
                    <div className="divide-y divide-white/8 rounded-2xl border border-white/10 bg-[#07222C]/70">
                      {segment.riskContributors.map((rc) => (
                        <div
                          key={rc.factor}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                        >
                          <span className="font-medium text-[#E4F2F5]">{rc.factor}</span>
                          <span className="shrink-0 font-display font-bold text-[#35E5AA] tabular-nums">
                            {Math.round(rc.weight * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Decision interpretation note */}
                  <div className="rounded-xl border border-white/10 bg-[#03141B] p-3.5 text-xs leading-relaxed text-[#CFE0E4]">
                    <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#F5FAFA]">
                      <ShieldAlert className="h-3.5 w-3.5 text-[#35E5AA]" />
                      <span>Screening interpretation ({meta.label})</span>
                    </div>
                    {meta.description}
                  </div>
                </>
              )}

              {/* TAB 2: UNCERTAINTY */}
              {activeTab === 'uncertainty' && (
                <>
                  <div className="rounded-2xl border border-white/10 bg-[#07222C] p-4">
                    <div className="text-xs font-semibold text-[#A3B9BE]">
                      Benchmark Uncertainty Spread
                    </div>
                    <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                      <span className="font-display text-3xl font-extrabold text-[#F5FAFA]">
                        ±{segment.uncertaintySpreadKmh}
                      </span>
                      <span className="text-sm font-medium text-[#9BB3B9]">km/h</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#9BB3B9]">
                      Reflects combined variance from missing signage verification, operating speed
                      probe density, and aerial frontage interpretation.
                    </p>
                  </div>

                  <dl className="divide-y divide-white/8 rounded-2xl border border-white/10 bg-[#07222C]/70 text-xs">
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="text-[#9BB3B9]">Signage Verification</dt>
                      <dd className="font-semibold text-[#F5FAFA]">
                        {segment.uncertaintyBreakdown.signageConfidence}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="text-[#9BB3B9]">Speed Telemetry Samples</dt>
                      <dd className="font-semibold text-[#F5FAFA] tabular-nums">
                        {segment.uncertaintyBreakdown.speedSampleSize > 0
                          ? `${segment.uncertaintyBreakdown.speedSampleSize} passes`
                          : 'None recorded'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="text-[#9BB3B9]">Confidence Band (Prelim.)</dt>
                      <dd className="font-semibold text-[#35E5AA] tabular-nums">
                        {segment.uncertaintyBreakdown.confidenceIntervalKmh
                          ? `${segment.uncertaintyBreakdown.confidenceIntervalKmh[0]}–${segment.uncertaintyBreakdown.confidenceIntervalKmh[1]} km/h`
                          : 'Pending verification'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="text-[#9BB3B9]">Geometry Basis</dt>
                      <dd className="font-semibold text-[#F5FAFA]">
                        {segment.uncertaintyBreakdown.geometrySource}
                      </dd>
                    </div>
                  </dl>
                </>
              )}

              {/* TAB 3: EVIDENCE */}
              {activeTab === 'evidence' && (
                <>
                  <div className="rounded-2xl border border-white/10 bg-[#07222C] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#A3B9BE]">
                        Evidence Completeness
                      </span>
                      <span className="font-display text-lg font-extrabold text-[#35E5AA] tabular-nums">
                        {segment.evidenceCompletenessPct}%
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#35E5AA]"
                        style={{ width: `${segment.evidenceCompletenessPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    {segment.evidenceItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#07222C]/75 p-3.5"
                      >
                        <StatusIcon status={item.status} />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#F5FAFA]">{item.label}</div>
                          <div className="mt-0.5 text-xs text-[#9BB3B9]">{item.value}</div>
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
                      className="rounded-2xl border border-white/10 bg-[#07222C] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#F5FAFA]">
                          {rec.title}
                        </span>
                        <span className="shrink-0 rounded-md border border-[#35E5AA]/30 bg-[#35E5AA]/12 px-2 py-0.5 text-[11px] font-semibold text-[#35E5AA]">
                          {rec.priority}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#A3B9BE]">{rec.detail}</p>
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
