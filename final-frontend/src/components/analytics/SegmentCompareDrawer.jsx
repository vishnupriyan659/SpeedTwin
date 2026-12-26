import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Trash2, MapPin, ArrowUpRight } from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import { useAnalyticsStudio } from './AnalyticsContext.jsx';

export default function SegmentCompareDrawer({ analytics }) {
  const reducedMotion = useReducedMotionPref();
  const { locateOnMap } = useAnalyticsStudio();

  const compareOpen = useAppStore((s) => s.analytics.compareOpen);
  const comparedSegmentIds = useAppStore((s) => s.analytics.comparedSegmentIds);
  const setAnalyticsCompareOpen = useAppStore((s) => s.setAnalyticsCompareOpen);
  const toggleAnalyticsCompareSegment = useAppStore((s) => s.toggleAnalyticsCompareSegment);
  const clearAnalyticsCompare = useAppStore((s) => s.clearAnalyticsCompare);
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);

  const comparedSegments = (comparedSegmentIds || [])
    .map((id) => analytics?.segments?.find((s) => s.id === id))
    .filter(Boolean);

  const isVisible = compareOpen && comparedSegments.length >= 2;

  useEffect(() => {
    if (!isVisible) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setAnalyticsCompareOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible, setAnalyticsCompareOpen]);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#452637]/38 p-4 backdrop-blur-[2px]"
          onClick={() => setAnalyticsCompareOpen(false)}
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: MOTION_EASE.out }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Segment comparison for ${analytics.corridor.code}`}
            className="flex max-h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-[22px] border border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] shadow-[0_28px_72px_rgba(69,38,55,0.24)]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E3A7AF]/70 bg-[#FFF5F2] px-6 py-4">
              <div>
                <h2 className="font-editorial text-[21px] font-semibold text-[#452637]">
                  Segment Comparison ·{' '}
                  <span className="font-sign tracking-wide text-[#B83F59]">
                    {analytics.corridor.code}
                  </span>
                </h2>
                <p className="mt-0.5 text-[13px] text-[#6E4458]">
                  Side-by-side preliminary screening comparison ({comparedSegments.length} segments)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAnalyticsCompareOpen(false);
                    locateOnMap({
                      segmentIds: comparedSegments.map((s) => s.id),
                      title: `Compared Segments (${comparedSegments.length})`,
                      contextNote: comparedSegments.map((s) => `Seg ${s.segmentNumber}`).join(' · '),
                    });
                  }}
                  className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-[10px] border border-[#B83F59]/45 bg-[#FFFDFB] px-3 py-1.5 text-[12.5px] font-semibold text-[#B83F59] hover:bg-[#FFE5E5] cursor-pointer"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Locate all on map</span>
                </button>
                <button
                  type="button"
                  onClick={clearAnalyticsCompare}
                  className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-[10px] border border-[#E3A7AF] bg-[#FFFDFB] px-3 py-1.5 text-[12.5px] font-semibold text-[#6E4458] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear all</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAnalyticsCompareOpen(false)}
                  aria-label="Close comparison"
                  className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#E3A7AF] bg-[#FFFDFB] text-[#6E4458] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-auto st-scroll-blossom p-6">
              <table className="w-full min-w-[600px] border-collapse text-left text-[13.5px] font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-[#E3A7AF]/80 font-sans text-[#6E4458]">
                    <th className="py-3 pr-4 text-[12px] font-semibold uppercase tracking-wide text-[#8F6074]">
                      Metric
                    </th>
                    {comparedSegments.map((seg) => (
                      <th
                        key={seg.id}
                        className="px-3.5 py-3 font-editorial text-[16px] font-semibold text-[#452637]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>Segment {seg.segmentNumber}</span>
                          <button
                            type="button"
                            onClick={() => toggleAnalyticsCompareSegment(seg.id)}
                            aria-label={`Remove Segment ${seg.segmentNumber}`}
                            className="text-[#8F6074] hover:text-[#B83F59] cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="mt-0.5 font-mono text-[11.5px] font-normal text-[#8F6074]">
                          {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3A7AF]/45">
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Road context</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 font-sans text-[#452637]">{s.roadContext}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Screening decision</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 font-sans font-semibold" style={{ color: DECISION_META[s.decision]?.color }}>
                        {DECISION_META[s.decision]?.label}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Operating speed (85th)</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 font-bold text-[#0284C7]">
                        {s.operatingSpeedKmh !== null ? `${s.operatingSpeedKmh} km/h` : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Preliminary benchmark</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 font-bold text-[#0E7A56]">
                        {s.preliminaryBenchmarkKmh !== null ? `${s.preliminaryBenchmarkKmh} km/h` : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Verified posted limit</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 text-[#452637]">
                        {s.recordedPostedLimitKmh !== null ? `${s.recordedPostedLimitKmh} km/h` : 'Unverified'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Benchmark differential</td>
                    {comparedSegments.map((s) => (
                      <td
                        key={s.id}
                        className={`px-3.5 py-3 font-bold ${
                          s.benchmarkDifferentialKmh === null
                            ? 'text-[#8F6074]'
                            : s.benchmarkDifferentialKmh > 0
                              ? 'text-[#D12E47]'
                              : 'text-[#0E7A56]'
                        }`}
                      >
                        {s.benchmarkDifferentialKmh !== null
                          ? `${s.benchmarkDifferentialKmh > 0 ? '+' : ''}${s.benchmarkDifferentialKmh} km/h`
                          : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Screening risk score</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 text-[#452637]">
                        {s.priorityScore !== null ? `${s.priorityScore} / 100` : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">VRU / Highway risk</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 text-[#452637]">
                        {s.vruRisk ?? '—'} / {s.openHighwayRisk ?? '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Evidence completeness</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 font-semibold text-[#452637]">
                        {s.evidenceCompletenessPct}%
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Uncertainty spread</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 font-semibold text-[#B45309]">
                        {s.uncertaintySpreadKmh !== null ? `±${s.uncertaintySpreadKmh} km/h` : 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-sans text-[#6E4458]">Primary contributor</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3 font-sans text-[#452637]">
                        {s.riskContributors?.[0]?.factor || 'Unavailable'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3.5 pr-4 font-sans text-[#6E4458]">Actions</td>
                    {comparedSegments.map((s) => (
                      <td key={s.id} className="px-3.5 py-3.5 font-sans">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAnalyticsCompareOpen(false);
                              locateOnMap({
                                segmentId: s.id,
                                title: `Segment ${s.segmentNumber} Location`,
                                contextNote: `${s.startKm.toFixed(2)}–${s.endKm.toFixed(2)} km · ${s.roadContext}`,
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-[9px] border border-[#E3A7AF] bg-[#FFF5F2] px-2.5 py-1.5 text-[12px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer"
                          >
                            <MapPin className="h-3 w-3" />
                            <span>Locate on Map</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAnalyticsCompareOpen(false);
                              openCorridorInOverview(analytics.corridor.id, s.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-[9px] bg-[#B83F59] px-2.5 py-1.5 text-[12px] font-semibold text-[#FFFDFB] hover:bg-[#9E334B] cursor-pointer"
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
