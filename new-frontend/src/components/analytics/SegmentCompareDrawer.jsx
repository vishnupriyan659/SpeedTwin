import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Trash2, MapPin, ArrowUpRight } from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';

export default function SegmentCompareDrawer({ analytics }) {
  const reducedMotion = useReducedMotionPref();
  const compareOpen = useAppStore((s) => s.analytics.compareOpen);
  const comparedSegmentIds = useAppStore((s) => s.analytics.comparedSegmentIds);
  const setAnalyticsCompareOpen = useAppStore((s) => s.setAnalyticsCompareOpen);
  const toggleAnalyticsCompareSegment = useAppStore((s) => s.toggleAnalyticsCompareSegment);
  const clearAnalyticsCompare = useAppStore((s) => s.clearAnalyticsCompare);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);

  const comparedSegments = (comparedSegmentIds || [])
    .map((id) => analytics?.segments?.find((s) => s.id === id))
    .filter(Boolean);

  return (
    <AnimatePresence>
      {compareOpen && comparedSegments.length >= 2 && (
        <motion.div
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#232426]/80 p-4"
          onClick={() => setAnalyticsCompareOpen(false)}
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: MOTION_EASE.out }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#484A4E] bg-[#232426] text-[#F5F5F3] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#393A3D] px-5 py-3.5">
              <div>
                <h2 className="font-display text-base font-bold">
                  Segment Comparison · {analytics.corridor.code}
                </h2>
                <p className="text-[11px] text-[#A1A5AC]">
                  Side-by-side preliminary screening comparison ({comparedSegments.length} segments)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearAnalyticsCompare}
                  className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-2.5 py-1 text-[11px] font-medium text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Clear all</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAnalyticsCompareOpen(false)}
                  aria-label="Close comparison"
                  className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A5AC] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-auto st-scroll p-5">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-[#393A3D] text-[#A1A5AC]">
                    <th className="py-2.5 pr-4 font-semibold">Metric</th>
                    {comparedSegments.map((seg) => (
                      <th key={seg.id} className="px-3 py-2.5 font-display text-[#F5F5F3]">
                        <div className="flex items-center justify-between gap-2">
                          <span>Segment {seg.segmentNumber}</span>
                          <button
                            type="button"
                            onClick={() => toggleAnalyticsCompareSegment(seg.id)}
                            aria-label={`Remove Segment ${seg.segmentNumber}`}
                            className="text-[#A1A5AC] hover:text-[#F5F5F3] cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="mt-0.5 font-sans text-[10.5px] font-normal text-[#A1A5AC]">
                          {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#393A3D]">
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Road context</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-2.5 text-[#E3E4E5]">
                        {s.roadContext}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Screening decision</td>
                    {comparedSegments.map((s) => (
                      <td
                        key={s.id}
                        className="px-3 py-2.5 font-semibold"
                        style={{ color: DECISION_META[s.decision]?.color }}
                      >
                        {DECISION_META[s.decision]?.label}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Operating speed (85th)</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-2.5 font-display font-bold text-[#38BDF8]">
                        {s.operatingSpeedKmh !== null ? `${s.operatingSpeedKmh} km/h` : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Preliminary benchmark</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-2.5 font-display font-bold text-[#32D296]">
                        {s.preliminaryBenchmarkKmh !== null
                          ? `${s.preliminaryBenchmarkKmh} km/h`
                          : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Verified posted limit</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-2.5 text-[#E3E4E5]">
                        {s.recordedPostedLimitKmh !== null
                          ? `${s.recordedPostedLimitKmh} km/h`
                          : 'Unknown'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Benchmark differential</td>
                    {comparedSegments.map((s) => (
                      <td
                        key={s.id}
                        className={`px-3 py-2.5 font-display font-bold ${
                          s.benchmarkDifferentialKmh === null
                            ? 'text-[#A1A5AC]'
                            : s.benchmarkDifferentialKmh > 0
                              ? 'text-[#FF5267]'
                              : 'text-[#32D296]'
                        }`}
                      >
                        {s.benchmarkDifferentialKmh !== null
                          ? `${s.benchmarkDifferentialKmh > 0 ? '+' : ''}${s.benchmarkDifferentialKmh} km/h`
                          : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Screening risk score</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-2.5">
                        {s.priorityScore !== null ? `${s.priorityScore} / 100` : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">VRU / Highway risk</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-2.5">
                        {s.vruRisk !== null ? s.vruRisk : '—'} /{' '}
                        {s.openHighwayRisk !== null ? s.openHighwayRisk : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Evidence completeness</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-2.5 font-semibold">
                        {s.evidenceCompletenessPct}%
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Uncertainty spread</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-2.5 text-[#FFB547]">
                        {s.uncertaintySpreadKmh !== null ? `±${s.uncertaintySpreadKmh} km/h` : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#B8BBC0]">Primary contributor</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-2.5 text-[#E3E4E5]">
                        {s.riskContributors?.[0]?.factor || 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 text-[#B8BBC0]">Actions</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAnalyticsCompareOpen(false);
                              setAnalyticsSelectedSegment(s.id, { focusMap: true });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-2 py-1 text-[10.5px] font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/55 hover:text-[#C2F75B] cursor-pointer"
                          >
                            <MapPin className="h-3 w-3" />
                            <span>Locate</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAnalyticsCompareOpen(false);
                              openCorridorInOverview(analytics.corridor.id, s.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#303925] px-2 py-1 text-[10.5px] font-semibold text-[#C2F75B] hover:bg-[#C2F75B]/24 cursor-pointer"
                          >
                            <span>Overview</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
