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
    color: '#C2F75B',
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
    accent: 'text-[#FF5267]',
  },
  {
    key: 'priorityPct',
    label: 'Priority segment share (normalised)',
    format: (c) => `${c.metrics.priorityPct}%`,
    barValue: (c) => Math.min(100, c.metrics.priorityPct * 4),
    rawValue: (c) => c.metrics.priorityPct,
    color: '#FF5267',
    accent: 'text-[#FF5267]',
  },
  {
    key: 'priorityPerKm',
    label: 'Priority segments per km (normalised)',
    format: (c) => `${c.metrics.priorityPerKm.toFixed(2)} / km`,
    barValue: (c, max) => (max > 0 ? (c.metrics.priorityPerKm / max) * 100 : 0),
    rawValue: (c) => c.metrics.priorityPerKm,
    color: '#FF5267',
    accent: 'text-[#FF5267]',
  },
  {
    key: 'verifyPct',
    label: 'Verification-required share',
    format: (c) => `${c.metrics.verifyPct}%`,
    barValue: (c) => Math.min(100, c.metrics.verifyPct * 2.5),
    rawValue: (c) => c.metrics.verifyPct,
    color: '#FFB547',
    accent: 'text-[#FFB547]',
  },
  {
    key: 'avgEvidencePct',
    label: 'Average evidence completeness',
    format: (c) => `${c.metrics.avgEvidencePct}%`,
    barValue: (c) => c.metrics.avgEvidencePct,
    rawValue: (c) => c.metrics.avgEvidencePct,
    color: '#32D296',
    accent: 'text-[#32D296]',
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
    accent: 'text-[#FFB547]',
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
            className="pointer-events-auto fixed bottom-4 left-1/2 z-30 -translate-x-1/2 flex max-w-[calc(100vw-24px)] flex-wrap items-center gap-2 rounded-2xl border border-[#484A4E] bg-[#232426] px-3.5 py-2 text-[#F5F5F3] shadow-[0_18px_48px_rgba(0,0,0,0.62)]"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C2F75B] whitespace-nowrap">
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
                    className="inline-flex items-center gap-1 rounded-lg border border-[#484A4E] bg-[#323336] px-2 py-1 text-[11px] font-semibold text-[#F5F5F3] whitespace-nowrap"
                  >
                    <span>{c.code}</span>
                    <button
                      type="button"
                      onClick={() => toggleComparison(c.id)}
                      aria-label={`Remove ${c.code} from comparison`}
                      className="text-[#A1A5AC] hover:text-[#F5F5F3] cursor-pointer"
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
                className="st-interactive st-focus-ring rounded-xl bg-[#C2F75B] px-3 py-1.5 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] cursor-pointer whitespace-nowrap"
              >
                Open Comparison
              </button>
            ) : (
              <span className="text-[11px] text-[#A1A5AC] whitespace-nowrap">
                Select 1 more corridor
              </span>
            )}

            <button
              type="button"
              onClick={clearComparison}
              aria-label="Clear comparison selection"
              className="text-[11px] font-medium text-[#A1A5AC] hover:text-[#F5F5F3] cursor-pointer whitespace-nowrap"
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#232426]/80 p-3 sm:p-6"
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
              className="flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#484A4E] bg-[#2B2C2F] text-[#F5F5F3] shadow-[0_24px_64px_rgba(0,0,0,0.72)]"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between gap-3 border-b border-[#393A3D] bg-[#232426] px-5 py-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#C2F75B]">
                    <Scale className="h-4 w-4" />
                    <span>Normalised Corridor Comparison</span>
                  </div>
                  <h2 className="mt-0.5 font-display text-lg font-bold text-[#F5F5F3]">
                    {selectedCorridors.map((c) => c.code).join(' vs ')}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearComparison}
                    className="rounded-lg border border-[#484A4E] px-2.5 py-1.5 text-xs font-medium text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
                  >
                    Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => setComparisonOpen(false)}
                    aria-label="Close comparison workspace"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#484A4E] bg-[#2B2C2F] text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto st-scroll p-5 space-y-6">
                {/* Recharts Normalised Distribution Bar Chart */}
                <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-4">
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-xs font-bold text-[#F5F5F3]">
                      Normalised Risk &amp; Evidence Profile (%)
                    </h3>
                    <span className="text-[11px] text-[#A1A5AC]">
                      Percentage &amp; per-km normalisation avoids length bias
                    </span>
                  </div>
                  <div className="h-[200px] w-full">
                    <ResponsiveContainer width="100%" height="100%" debounce={50}>
                      <BarChart data={chartData} barGap={6}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#393A3D" />
                        <XAxis
                          dataKey="name"
                          stroke="#797D84"
                          tick={{ fill: '#E3E4E5', fontSize: 12, fontWeight: 600 }}
                        />
                        <YAxis
                          stroke="#797D84"
                          domain={[0, 100]}
                          tick={{ fill: '#A1A5AC', fontSize: 11 }}
                          unit="%"
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#2B2C2F',
                            border: '1px solid #484A4E',
                            borderRadius: '12px',
                            fontSize: '12px',
                            color: '#F5F5F3',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar
                          dataKey="Priority %"
                          fill="#FF5267"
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
                          fill="#32D296"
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
                      <tr className="border-b border-[#393A3D]">
                        <th className="py-2.5 pr-4 font-semibold text-[#A1A5AC]">Metric</th>
                        {selectedCorridors.map((c) => (
                          <th key={c.id} className="px-3 py-2.5 align-top">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="font-display text-sm font-extrabold text-[#F5F5F3]">
                                  {c.code}
                                </div>
                                <div className="text-[11px] font-normal text-[#A1A5AC]">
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
                                className="inline-flex items-center gap-0.5 rounded-lg border border-[#484A4E] bg-[#323336] px-2 py-1 text-[10px] font-semibold text-[#C2F75B] hover:border-[#C2F75B] cursor-pointer whitespace-nowrap"
                              >
                                <span>Overview</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#393A3D] tabular-nums">
                      {COMPARISON_METRIC_ROWS.map((row) => {
                        const maxVal = Math.max(
                          ...selectedCorridors.map((c) => Number(row.rawValue?.(c) || 0)),
                          0.001
                        );
                        return (
                          <tr key={row.key} className="hover:bg-[#323336]">
                            <td className="py-2.5 pr-4 font-medium text-[#B8BBC0]">
                              {row.label}
                            </td>
                            {selectedCorridors.map((c) => (
                              <td key={c.id} className="px-3 py-2.5">
                                <div
                                  className={`font-semibold ${row.accent || 'text-[#F5F5F3]'}`}
                                >
                                  {row.format(c)}
                                </div>
                                {row.barValue && (
                                  <div className="mt-1.5 max-w-[180px]">
                                    <AnimatedProgressBar
                                      percent={row.barValue(c, maxVal)}
                                      color={row.color || '#C2F75B'}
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
                <div className="flex items-start gap-2.5 rounded-xl border border-[#393A3D] bg-[#232426] p-3.5 text-[11px] leading-relaxed text-[#B8BBC0]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#C2F75B]" />
                  <div>
                    <span className="font-semibold text-[#F5F5F3]">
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
