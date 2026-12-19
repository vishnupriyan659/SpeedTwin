import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  GitCompareArrows,
  X,
  ArrowUpRight,
  Info,
  Scale,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { AnimatedProgressBar, useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';

const COMPARISON_METRIC_ROWS = [
  {
    key: 'lengthKm',
    label: 'Total corridor length',
    format: (c) => `${c.lengthKm.toFixed(2)} km`,
    barValue: (c, max) => (max > 0 ? (c.lengthKm / max) * 100 : 0),
    rawValue: (c) => c.lengthKm,
    color: '#5DF2BC',
  },
  {
    key: 'segmentCount',
    label: 'Assessed segments',
    format: (c) => `${c.segmentCount}`,
    rawValue: (c) => c.segmentCount,
  },
  {
    key: 'priorityCount',
    label: 'Priority review segments',
    format: (c) => `${c.metrics.priorityCount}`,
    rawValue: (c) => c.metrics.priorityCount,
    accent: 'text-[#FF8A98]',
  },
  {
    key: 'priorityPct',
    label: 'Priority segment share (normalised)',
    format: (c) => `${c.metrics.priorityPct}%`,
    barValue: (c) => Math.min(100, c.metrics.priorityPct * 4),
    rawValue: (c) => c.metrics.priorityPct,
    color: '#FF4D61',
    accent: 'text-[#FF8A98]',
  },
  {
    key: 'priorityPerKm',
    label: 'Priority segments per km (normalised)',
    format: (c) => `${c.metrics.priorityPerKm.toFixed(2)} / km`,
    barValue: (c, max) => (max > 0 ? (c.metrics.priorityPerKm / max) * 100 : 0),
    rawValue: (c) => c.metrics.priorityPerKm,
    color: '#FF4D61',
    accent: 'text-[#FF8A98]',
  },
  {
    key: 'verifyPct',
    label: 'Verification-required share',
    format: (c) => `${c.metrics.verifyPct}%`,
    barValue: (c) => Math.min(100, c.metrics.verifyPct * 2.5),
    rawValue: (c) => c.metrics.verifyPct,
    color: '#FFB547',
    accent: 'text-[#FFD085]',
  },
  {
    key: 'avgEvidencePct',
    label: 'Average evidence completeness',
    format: (c) => `${c.metrics.avgEvidencePct}%`,
    barValue: (c) => c.metrics.avgEvidencePct,
    rawValue: (c) => c.metrics.avgEvidencePct,
    color: '#35DFC0',
    accent: 'text-[#5DF2BC]',
  },
  {
    key: 'avgOperatingSpeedKmh',
    label: 'Available operating speed (85th pct.)',
    format: (c) =>
      c.metrics.avgOperatingSpeedKmh !== null
        ? `${c.metrics.avgOperatingSpeedKmh} km/h (${c.metrics.operatingSpeedCoveragePct}% cov.)`
        : 'Unavailable',
    rawValue: (c) => c.metrics.avgOperatingSpeedKmh ?? 0,
  },
  {
    key: 'avgBenchmarkSpeedKmh',
    label: 'Preliminary benchmark speed',
    format: (c) =>
      c.metrics.avgBenchmarkSpeedKmh !== null
        ? `${c.metrics.avgBenchmarkSpeedKmh} km/h (${c.metrics.benchmarkCoveragePct}% cov.)`
        : 'Pending verification',
    rawValue: (c) => c.metrics.avgBenchmarkSpeedKmh ?? 0,
  },
  {
    key: 'avgSpeedDifferentialKmh',
    label: 'Mean speed differential (op. − bench.)',
    format: (c) =>
      c.metrics.avgSpeedDifferentialKmh !== null
        ? `${c.metrics.avgSpeedDifferentialKmh > 0 ? '+' : ''}${c.metrics.avgSpeedDifferentialKmh} km/h`
        : 'Insufficient paired data',
    rawValue: (c) => c.metrics.avgSpeedDifferentialKmh ?? 0,
    accent: 'text-[#FFD085]',
  },
  {
    key: 'schools',
    label: 'School frontage zones (preview POIs)',
    format: (c) => `${c.infraCounts.schools}`,
    rawValue: (c) => c.infraCounts.schools,
  },
  {
    key: 'pedestrianCrossings',
    label: 'Pedestrian crossings (preview POIs)',
    format: (c) => `${c.infraCounts.pedestrianCrossings}`,
    rawValue: (c) => c.infraCounts.pedestrianCrossings,
  },
];

export default function ExploreComparisonWorkspace({ corridors }) {
  const reducedMotion = useReducedMotionPref();
  const comparisonIds = useAppStore((s) => s.explore.comparisonIds);
  const comparisonOpen = useAppStore((s) => s.explore.comparisonOpen);
  const toggleComparison = useAppStore((s) => s.toggleExploreComparison);
  const clearComparison = useAppStore((s) => s.clearExploreComparison);
  const setComparisonOpen = useAppStore((s) => s.setExploreComparisonOpen);
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);

  const selectedCorridors = useMemo(
    () =>
      comparisonIds
        .map((id) => corridors.find((c) => c.id === id))
        .filter(Boolean),
    [comparisonIds, corridors]
  );

  const chartData = useMemo(
    () =>
      selectedCorridors.map((c) => ({
        name: c.code,
        'Priority %': c.metrics.priorityPct,
        'Verify First %': c.metrics.verifyPct,
        'Evidence %': c.metrics.avgEvidencePct,
      })),
    [selectedCorridors]
  );

  return (
    <>
      {/* 1. Compact Floating Comparison Tray (Appears ONLY when >= 1 corridor is selected) */}
      <AnimatePresence>
        {selectedCorridors.length > 0 && !comparisonOpen && (
          <motion.div
            key="explore-compare-tray"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: 0.24, ease: MOTION_EASE.out }
            }
            className="pointer-events-auto fixed bottom-4 left-1/2 z-30 -translate-x-1/2 flex max-w-[calc(100vw-24px)] flex-wrap items-center gap-2 rounded-2xl border border-[#5DF2BC]/40 bg-[#041E27]/96 px-3.5 py-2 text-[#F4F8FA] shadow-[0_18px_48px_rgba(2,12,18,0.65)] backdrop-blur-md"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5DF2BC] whitespace-nowrap">
              <GitCompareArrows className="h-3.5 w-3.5" />
              <span>Compare ({selectedCorridors.length}/4)</span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              <AnimatePresence mode="popLayout" initial={false}>
                {selectedCorridors.map((c) => (
                  <motion.span
                    key={c.id}
                    layout={!reducedMotion}
                    initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.86 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.86 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: MOTION_EASE.gentle }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/14 bg-[#082C38] px-2 py-1 text-[11px] font-semibold text-white whitespace-nowrap"
                  >
                    <span>{c.code}</span>
                    <button
                      type="button"
                      onClick={() => toggleComparison(c.id)}
                      aria-label={`Remove ${c.code} from comparison`}
                      className="text-[#8FA8AE] hover:text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </motion.span>
                ))}
              </AnimatePresence>
            </div>

            {selectedCorridors.length >= 2 ? (
              <button
                type="button"
                onClick={() => setComparisonOpen(true)}
                className="st-interactive st-focus-ring rounded-xl bg-[#35DFC0] px-3 py-1.5 font-display text-xs font-bold text-[#031B23] hover:bg-[#5DF2BC] cursor-pointer whitespace-nowrap"
              >
                Open Comparison
              </button>
            ) : (
              <span className="text-[11px] text-[#9BB3B9] whitespace-nowrap">
                Select 1 more corridor
              </span>
            )}

            <button
              type="button"
              onClick={clearComparison}
              aria-label="Clear comparison selection"
              className="text-[11px] font-medium text-[#8FA8AE] hover:text-white cursor-pointer whitespace-nowrap"
            >
              Clear
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Side-by-Side Comparison Workspace Modal */}
      <AnimatePresence>
        {comparisonOpen && selectedCorridors.length >= 2 && (
          <motion.div
            key="explore-compare-modal"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setComparisonOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#021218]/80 p-3 sm:p-6 backdrop-blur-sm"
          >
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.28, ease: MOTION_EASE.out }
              }
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Side-by-side corridor comparison"
              className="flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/16 bg-[#06222C]/98 text-[#F4F8FA] shadow-[0_24px_64px_rgba(2,10,16,0.75)]"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#5DF2BC]">
                    <Scale className="h-4 w-4" />
                    <span>Normalised Corridor Comparison</span>
                  </div>
                  <h2 className="mt-0.5 font-display text-lg font-bold text-white">
                    {selectedCorridors.map((c) => c.code).join(' vs ')}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearComparison}
                    className="rounded-lg border border-white/12 px-2.5 py-1.5 text-xs font-medium text-[#B6CAD0] hover:border-white/25 hover:text-white cursor-pointer"
                  >
                    Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => setComparisonOpen(false)}
                    aria-label="Close comparison workspace"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-[#031921] text-[#9BB3B9] hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto st-scroll p-5 space-y-6">
                {/* Recharts Normalised Distribution Bar Chart */}
                <div className="rounded-xl border border-white/10 bg-[#041B23]/90 p-4">
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-xs font-bold text-[#F4F8FA]">
                      Normalised Risk &amp; Evidence Profile (%)
                    </h3>
                    <span className="text-[11px] text-[#8FA8AE]">
                      Percentage &amp; per-km normalisation avoids length bias
                    </span>
                  </div>
                  <div className="h-[200px] w-full">
                    <ResponsiveContainer width="100%" height="100%" debounce={50}>
                      <BarChart data={chartData} barGap={6}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                        <XAxis
                          dataKey="name"
                          stroke="#9BB3B9"
                          tick={{ fill: '#DCE9ED', fontSize: 12, fontWeight: 600 }}
                        />
                        <YAxis
                          stroke="#9BB3B9"
                          domain={[0, 100]}
                          tick={{ fill: '#9BB3B9', fontSize: 11 }}
                          unit="%"
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#031B23',
                            border: '1px solid rgba(255,255,255,0.16)',
                            borderRadius: '12px',
                            fontSize: '12px',
                            color: '#F4F8FA',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar
                          dataKey="Priority %"
                          fill="#FF4D61"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={!reducedMotion}
                          animationDuration={780}
                          animationEasing="ease-out"
                        />
                        <Bar
                          dataKey="Verify First %"
                          fill="#FFB547"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={!reducedMotion}
                          animationDuration={820}
                          animationEasing="ease-out"
                        />
                        <Bar
                          dataKey="Evidence %"
                          fill="#35DFC0"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={!reducedMotion}
                          animationDuration={860}
                          animationEasing="ease-out"
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Side-by-Side Metric Table with Animated Proportion Bars */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/12">
                        <th className="py-2.5 pr-4 font-semibold text-[#95AEB5]">Metric</th>
                        {selectedCorridors.map((c) => (
                          <th key={c.id} className="px-3 py-2.5 align-top">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="font-display text-sm font-extrabold text-white">
                                  {c.code}
                                </div>
                                <div className="text-[11px] font-normal text-[#95AEB5]">
                                  {c.startLabel} → {c.endLabel} · {c.district}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setComparisonOpen(false);
                                  openCorridorInOverview(c.id);
                                }}
                                title={`Open ${c.code} in Overview`}
                                className="inline-flex items-center gap-0.5 rounded-lg border border-white/12 px-2 py-1 text-[10px] font-semibold text-[#5DF2BC] hover:border-[#5DF2BC]/50 cursor-pointer whitespace-nowrap"
                              >
                                <span>Overview</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.08] tabular-nums">
                      {COMPARISON_METRIC_ROWS.map((row) => {
                        const maxVal = Math.max(
                          ...selectedCorridors.map((c) => Number(row.rawValue?.(c) || 0)),
                          0.001
                        );
                        return (
                          <tr key={row.key} className="hover:bg-white/[0.02]">
                            <td className="py-2.5 pr-4 font-medium text-[#C5D8DD]">
                              {row.label}
                            </td>
                            {selectedCorridors.map((c) => (
                              <td key={c.id} className="px-3 py-2.5">
                                <div
                                  className={`font-semibold ${row.accent || 'text-white'}`}
                                >
                                  {row.format(c)}
                                </div>
                                {row.barValue && (
                                  <div className="mt-1.5 max-w-[180px]">
                                    <AnimatedProgressBar
                                      percent={row.barValue(c, maxVal)}
                                      color={row.color || '#35DFC0'}
                                      heightClass="h-1"
                                    />
                                  </div>
                                )}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Honest Missing-Evidence Disclosure */}
                <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-[#041B23]/80 p-3.5 text-[11px] leading-relaxed text-[#A3B9BE]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5DF2BC]" />
                  <div>
                    <span className="font-semibold text-[#F4F8FA]">
                      Evidence &amp; Interpretation Note:
                    </span>{' '}
                    Missing evidence differs across corridors (
                    {selectedCorridors
                      .map(
                        (c) =>
                          `${c.code}: ${c.metrics.unassessedCount} unassessed, ${c.metrics.unverifiedLimitCount} unverified limits`
                      )
                      .join('; ')}
                    ). Unassessed segments reflect incomplete field evidence rather than zero risk,
                    and no synthetic composite ranking is fabricated.
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
