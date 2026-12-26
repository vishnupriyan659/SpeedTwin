import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Trash2, ArrowUpRight, ChevronDown, AlertTriangle } from 'lucide-react';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import { LandmarkMapSymbol } from '../MapLandmarkIcons.jsx';
import {
  AtlasCompareRoadsIcon,
  CorridorRouteSilhouette,
  HighwayShieldMini,
  SAFETY_TIER_COLORS,
  SafetyDistributionRibbon,
} from './ExploreAtlasGraphics.jsx';

function SharedScaleBarRow({ code, highwayClass, value, maxValue, unit = '', barColor = '#B83F59', subtext = null }) {
  const pct = maxValue > 0 && value !== null && value !== undefined ? Math.min(100, (value / maxValue) * 100) : 0;
  return (
    <div className="grid grid-cols-[88px_1fr_auto] items-center gap-3">
      <HighwayShieldMini highwayClass={highwayClass} code={code} compact />
      <div className="h-2.5 w-full overflow-hidden rounded-[3px] bg-[#EED5D9]">
        <div
          style={{ width: `${pct}%`, backgroundColor: barColor }}
          className="h-full rounded-[3px] transition-all duration-300"
        />
      </div>
      <div className="text-right font-mono text-[11.5px] font-semibold text-[#452637] tabular-nums whitespace-nowrap min-w-[74px]">
        {value !== null && value !== undefined ? `${value}${unit}` : '—'}
        {subtext && <span className="ml-1 font-sans text-[10.5px] font-normal text-[#6E4458]">{subtext}</span>}
      </div>
    </div>
  );
}

/**
 * Reimagined Corridor Comparison Tray & Visual Comparison Workspace
 *
 * - Floating compact tray appears ONLY when >= 1 corridor is added, showing miniature
 *   highway sign + authentic SVG route silhouette (zero extra MapLibre canvases)
 * - Dedicated spacious modal uses shared-scale horizontal comparative visuals, honest
 *   missing-evidence caveats, and a secondary expandable numerical record table
 * - Closing returns cleanly to the exact map view underneath
 */
export default function ExploreComparisonWorkspace({ corridors = [] }) {
  const reducedMotion = useReducedMotionPref();
  const comparisonIds = useAppStore((s) => s.explore.comparisonIds);
  const comparisonOpen = useAppStore((s) => s.explore.comparisonOpen);
  const selectedCorridorId = useAppStore((s) => s.explore.selectedCorridorId);
  const toggleComparison = useAppStore((s) => s.toggleExploreComparison);
  const clearComparison = useAppStore((s) => s.clearExploreComparison);
  const setComparisonOpen = useAppStore((s) => s.setExploreComparisonOpen);
  const openInOverview = useAppStore((s) => s.openCorridorInOverview);

  const [showTable, setShowTable] = useState(false);

  const comparedCorridors = useMemo(
    () => comparisonIds.map((id) => corridors.find((c) => c.id === id)).filter(Boolean),
    [comparisonIds, corridors]
  );

  const scales = useMemo(() => {
    const maxLen = Math.max(1, ...comparedCorridors.map((c) => Number(c.lengthKm) || 0));
    const maxPriorityPerKm = Math.max(
      0.5,
      ...comparedCorridors.map((c) => Number(c.metrics?.priorityPerKm) || 0)
    );
    const maxInfra = Math.max(
      1,
      ...comparedCorridors.flatMap((c) => [
        c.infraCounts?.schools || 0,
        c.infraCounts?.hospitals || 0,
        c.infraCounts?.junctions || 0,
        c.infraCounts?.pedestrianCrossings || 0,
        c.infraCounts?.busStops || 0,
        c.infraCounts?.sharpCurves || 0,
      ])
    );
    return { maxLen, maxPriorityPerKm, maxInfra };
  }, [comparedCorridors]);

  if (comparedCorridors.length === 0) return null;

  const canCompare = comparedCorridors.length >= 2;
  const hasAnyMissingEvidence = comparedCorridors.some(
    (c) => (c.metrics?.unassessedCount || 0) > 0 || (c.metrics?.unverifiedLimitCount || 0) > 0
  );

  return (
    <>
      {/* 1. COMPACT FLOATING COMPARISON TRAY (Appears only when >= 1 corridor added) */}
      {!comparisonOpen && (
        <motion.div
          key="explore-comparison-tray"
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: MOTION_EASE.expo }}
          role="region"
          aria-label="Corridor comparison tray"
          className={`pointer-events-auto fixed left-3 md:left-[76px] z-34 flex max-w-[calc(100vw-24px)] md:max-w-[min(560px,calc(100vw-160px))] flex-wrap items-center gap-2 rounded-[13px] border border-[#E3A7AF] bg-[#FFF5F2]/97 px-3 py-2 shadow-[0_14px_34px_rgba(69,38,55,0.2)] transition-all duration-200 ${
            selectedCorridorId ? 'bottom-[104px] md:bottom-[92px]' : 'bottom-[64px] md:bottom-4'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {comparedCorridors.map((c) => (
              <div
                key={c.id}
                className="flex items-center gap-2 rounded-[9px] border border-[#E3A7AF]/80 bg-[#FFE5E5]/70 pl-2 pr-1 py-1"
              >
                <CorridorRouteSilhouette
                  corridor={c}
                  width={36}
                  height={18}
                  strokeWidth={2}
                  showEndpoints={false}
                />
                <HighwayShieldMini highwayClass={c.highwayClass} code={c.code} compact />
                <button
                  type="button"
                  onClick={() => toggleComparison(c.id)}
                  aria-label={`Remove ${c.code} from comparison`}
                  className="flex h-5 w-5 items-center justify-center rounded-[5px] text-[#9A687A] hover:bg-[#FFF5F2] hover:text-[#452637] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canCompare}
              data-sparkle-variant="highway"
              onClick={() => setComparisonOpen(true)}
              className="st-focus-ring inline-flex items-center gap-1.5 rounded-[8px] border border-[#9E324A] bg-[#B83F59] px-3 py-1.5 text-[11.5px] font-semibold text-[#FFF7F7] hover:bg-[#9E324A] active:scale-[0.97] disabled:border-[#E3A7AF] disabled:bg-[#FFE5E5] disabled:text-[#9A687A] cursor-pointer disabled:cursor-not-allowed whitespace-nowrap transition-all"
            >
              <AtlasCompareRoadsIcon active={canCompare} size={13} />
              <span>
                {canCompare
                  ? `Compare (${comparedCorridors.length})`
                  : 'Add 1 more route'}
              </span>
            </button>
            <button
              type="button"
              onClick={clearComparison}
              title="Clear comparison tray"
              aria-label="Clear comparison tray"
              className="st-focus-ring flex h-7 w-7 items-center justify-center rounded-[8px] text-[#9A687A] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </motion.div>
      )}

      {/* 2. DEDICATED VISUAL CORRIDOR COMPARISON SURFACE */}
      <AnimatePresence>
        {comparisonOpen && canCompare && (
          <motion.div
            key="explore-comparison-modal"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setComparisonOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#452637]/45 p-3 sm:p-5"
          >
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 14, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.985 }}
              transition={
                reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.expo }
              }
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Corridor comparison workspace"
              className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-[18px] border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] shadow-[0_28px_70px_rgba(69,38,55,0.32)]"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between gap-3 border-b border-[#E3A7AF]/75 bg-[#FFD5D5]/75 px-5 py-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AtlasCompareRoadsIcon size={18} />
                  <div>
                    <h2 className="font-editorial text-[20px] font-medium leading-tight text-[#452637]">
                      Corridor comparison
                    </h2>
                    <div className="text-[11.5px] text-[#6E4458]">
                      Aligned road-safety screening across {comparedCorridors.length} Tamil Nadu
                      corridors
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setComparisonOpen(false)}
                  aria-label="Close corridor comparison"
                  className="st-focus-ring flex h-8 w-8 items-center justify-center rounded-[9px] border border-[#E3A7AF] bg-[#FFF5F2] text-[#6E4458] hover:border-[#B83F59] hover:text-[#452637] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Visual Comparison Body */}
              <div className="flex-1 overflow-y-auto st-scroll px-5 py-4 space-y-6">
                {/* A. Balanced Corridor Headers with Pure-SVG Route Silhouettes */}
                <div
                  className={`grid gap-4 ${
                    comparedCorridors.length === 2
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : comparedCorridors.length === 3
                        ? 'grid-cols-1 sm:grid-cols-3'
                        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                  }`}
                >
                  {comparedCorridors.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-col justify-between rounded-[13px] border border-[#E3A7AF]/85 bg-[#FFE5E5]/45 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <HighwayShieldMini highwayClass={c.highwayClass} code={c.code} />
                          <div className="mt-1 font-editorial text-[16px] font-medium leading-snug text-[#452637]">
                            {c.startLabel} – {c.endLabel}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6E4458]">
                            {c.district} ·{' '}
                            <span className="font-mono tabular-nums">{c.lengthKm} km</span> ·{' '}
                            <span className="font-mono tabular-nums">{c.segmentCount} seg</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleComparison(c.id)}
                          aria-label={`Remove ${c.code}`}
                          className="rounded-[6px] p-1 text-[#9A687A] hover:bg-[#FFF5F2] hover:text-[#452637] cursor-pointer shrink-0"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Authentic SVG Corridor Silhouette (zero extra WebGL canvas) */}
                      <div className="my-3 flex items-center justify-center rounded-[9px] border border-[#E3A7AF]/55 bg-[#FFF5F2] py-2.5 px-3">
                        <CorridorRouteSilhouette
                          corridor={c}
                          width={176}
                          height={58}
                          strokeWidth={3.4}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setComparisonOpen(false);
                          openInOverview(c.id);
                        }}
                        className="st-focus-ring inline-flex items-center justify-between gap-1.5 rounded-[8px] border border-[#E3A7AF] bg-[#FFF5F2] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#B83F59] hover:border-[#B83F59] hover:bg-[#FFE5E5]/65 cursor-pointer transition-colors"
                      >
                        <span>Open in Overview</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* B. Shared-Scale Aligned Visual Comparisons */}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {/* 1. Relative Corridor Length */}
                  <section className="space-y-2.5 border-t border-[#E3A7AF]/60 pt-3">
                    <div className="flex items-baseline justify-between">
                      <h3 className="text-[12.5px] font-semibold text-[#452637]">
                        Corridor length
                      </h3>
                      <span className="text-[10.5px] text-[#9A687A]">Shared distance scale</span>
                    </div>
                    <div className="space-y-2">
                      {comparedCorridors.map((c) => (
                        <SharedScaleBarRow
                          key={`len-${c.id}`}
                          code={c.code}
                          highwayClass={c.highwayClass}
                          value={c.lengthKm}
                          maxValue={scales.maxLen}
                          unit=" km"
                          barColor="#B83F59"
                        />
                      ))}
                    </div>
                  </section>

                  {/* 2. Normalised Priority Density */}
                  <section className="space-y-2.5 border-t border-[#E3A7AF]/60 pt-3">
                    <div className="flex items-baseline justify-between">
                      <h3 className="text-[12.5px] font-semibold text-[#452637]">
                        Priority segments per km
                      </h3>
                      <span className="text-[10.5px] text-[#9A687A]">Length-normalised</span>
                    </div>
                    <div className="space-y-2">
                      {comparedCorridors.map((c) => (
                        <SharedScaleBarRow
                          key={`ppk-${c.id}`}
                          code={c.code}
                          highwayClass={c.highwayClass}
                          value={c.metrics.priorityPerKm}
                          maxValue={scales.maxPriorityPerKm}
                          unit="/km"
                          barColor="#FF4D61"
                        />
                      ))}
                    </div>
                  </section>

                  {/* 3. Proportional 4-Tier Safety Distribution */}
                  <section className="space-y-2.5 border-t border-[#E3A7AF]/60 pt-3">
                    <div className="flex items-baseline justify-between">
                      <h3 className="text-[12.5px] font-semibold text-[#452637]">
                        Safety classification share
                      </h3>
                      <span className="text-[10.5px] text-[#9A687A]">4-tier proportion</span>
                    </div>
                    <div className="space-y-3">
                      {comparedCorridors.map((c) => (
                        <div key={`dist-${c.id}`} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <HighwayShieldMini
                              highwayClass={c.highwayClass}
                              code={c.code}
                              compact
                            />
                            <div className="flex items-center gap-2 font-mono text-[10.5px] text-[#6E4458] tabular-nums">
                              <span style={{ color: '#C82841' }}>P {c.metrics.priorityCount}</span>
                              <span style={{ color: '#9A5B06' }}>V {c.metrics.verifyCount}</span>
                              <span style={{ color: '#0E7A56' }}>M {c.metrics.monitorCount}</span>
                              <span className="text-[#6E4458]">U {c.metrics.unassessedCount ?? 0}</span>
                            </div>
                          </div>
                          <SafetyDistributionRibbon metrics={c.metrics} height={7} />
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[10.5px] text-[#6E4458]">
                      {[
                        { k: 'PRIORITY_REVIEW', l: 'Priority' },
                        { k: 'VERIFY_FIRST', l: 'Verify first' },
                        { k: 'MONITOR', l: 'Monitor' },
                        { k: 'CANNOT_ASSESS', l: 'Unassessed' },
                      ].map((t) => (
                        <span key={t.k} className="inline-flex items-center gap-1">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: SAFETY_TIER_COLORS[t.k] }}
                          />
                          <span>{t.l}</span>
                        </span>
                      ))}
                    </div>
                  </section>

                  {/* 4. Aligned Speed Profile (0–100 km/h shared scale) */}
                  <section className="space-y-2.5 border-t border-[#E3A7AF]/60 pt-3">
                    <div className="flex items-baseline justify-between">
                      <h3 className="text-[12.5px] font-semibold text-[#452637]">
                        Operating 85th vs benchmark
                      </h3>
                      <span className="text-[10.5px] text-[#9A687A]">0–100 km/h scale</span>
                    </div>
                    <div className="space-y-3">
                      {comparedCorridors.map((c) => {
                        const op = c.metrics.avgOperatingSpeedKmh ?? null;
                        const bm = c.metrics.avgBenchmarkSpeedKmh ?? null;
                        const diff = c.metrics.avgSpeedDifferentialKmh ?? null;
                        return (
                          <div key={`spd-${c.id}`} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <HighwayShieldMini
                                highwayClass={c.highwayClass}
                                code={c.code}
                                compact
                              />
                              <span className="font-mono text-[11px] text-[#452637] tabular-nums">
                                {op !== null ? `${op}` : '—'} vs{' '}
                                <span className="text-[#6E4458]">
                                  {bm !== null ? `${bm}` : '—'} km/h
                                </span>
                                {diff !== null && (
                                  <span
                                    className={`ml-1.5 font-semibold ${
                                      diff > 0 ? 'text-[#C82841]' : 'text-[#0E7A56]'
                                    }`}
                                  >
                                    ({diff > 0 ? '+' : ''}
                                    {diff})
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="relative h-2.5 w-full rounded-[3px] bg-[#EED5D9]">
                              {op !== null && (
                                <div
                                  style={{ width: `${Math.min(100, op)}%` }}
                                  className="h-full rounded-[3px] bg-[#B83F59]"
                                />
                              )}
                              {bm !== null && (
                                <span
                                  style={{ left: `${Math.min(100, bm)}%` }}
                                  title={`Preliminary benchmark: ${bm} km/h`}
                                  className="absolute -top-0.5 -bottom-0.5 w-[2.5px] -translate-x-1/2 rounded-full bg-[#452637] ring-1 ring-[#F5D9A6]"
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* 5. Evidence Completeness & Verification Requirements */}
                  <section className="space-y-2.5 border-t border-[#E3A7AF]/60 pt-3">
                    <div className="flex items-baseline justify-between">
                      <h3 className="text-[12.5px] font-semibold text-[#452637]">
                        Evidence completeness
                      </h3>
                      <span className="text-[10.5px] text-[#9A687A]">0–100%</span>
                    </div>
                    <div className="space-y-2">
                      {comparedCorridors.map((c) => (
                        <SharedScaleBarRow
                          key={`ev-${c.id}`}
                          code={c.code}
                          highwayClass={c.highwayClass}
                          value={c.metrics.avgEvidencePct}
                          maxValue={100}
                          unit="%"
                          barColor="#452637"
                        />
                      ))}
                    </div>
                    <div className="pt-1 text-[11px] text-[#6E4458]">
                      Field verification needed:{' '}
                      {comparedCorridors
                        .map(
                          (c) =>
                            `${c.code} (${c.metrics.verifyCount + (c.metrics.unassessedCount ?? 0)} seg)`
                        )
                        .join(' · ')}
                    </div>
                  </section>

                  {/* 6. Roadside Infrastructure Comparison */}
                  <section className="space-y-2.5 border-t border-[#E3A7AF]/60 pt-3">
                    <div className="flex items-baseline justify-between">
                      <h3 className="text-[12.5px] font-semibold text-[#452637]">
                        Roadside infrastructure
                      </h3>
                      <span className="text-[10.5px] text-[#9A687A]">Observed counts</span>
                    </div>
                    <div className="space-y-2">
                      {[
                        { key: 'schools', label: 'Schools', type: 'school' },
                        { key: 'hospitals', label: 'Hospitals', type: 'hospital' },
                        { key: 'junctions', label: 'Junctions', type: 'junction' },
                        { key: 'pedestrianCrossings', label: 'Crossings', type: 'crossing' },
                        { key: 'sharpCurves', label: 'Sharp bends', type: 'roundabout' },
                      ].map((row) => (
                        <div key={row.key} className="grid grid-cols-[106px_1fr] items-center gap-2">
                          <span className="flex items-center gap-1.5 text-[11.5px] text-[#6E4458]">
                            <LandmarkMapSymbol type={row.type} size={14} />
                            <span>{row.label}</span>
                          </span>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            {comparedCorridors.map((c) => (
                              <span
                                key={`${row.key}-${c.id}`}
                                className="inline-flex items-center gap-1 text-[11px]"
                              >
                                <span className="font-sign font-bold text-[#6E4458]">{c.code}</span>
                                <span className="font-mono font-semibold text-[#452637] tabular-nums">
                                  {c.infraCounts?.[row.key] ?? 0}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>

                {/* C. Honest Missing-Evidence Interpretation Notice */}
                <div className="flex items-start gap-2.5 rounded-[11px] border border-[#E3A7AF] bg-[#FFE5E5]/65 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#6E4458]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                  <p>
                    <strong className="font-semibold text-[#452637]">
                      Preliminary screening interpretation:
                    </strong>{' '}
                    Corridors with fewer priority segments or lower evidence completeness are{' '}
                    <em>not</em> confirmed safer.{' '}
                    {hasAnyMissingEvidence
                      ? 'One or more compared routes contain unverified posted speed limits or unassessed segments requiring field survey.'
                      : 'Always pair preliminary screening indicators with site-level engineering inspection.'}
                  </p>
                </div>

                {/* D. Secondary Expandable Detailed Numerical Table */}
                <div className="border-t border-[#E3A7AF]/65 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowTable((v) => !v)}
                    aria-expanded={showTable}
                    className="st-focus-ring flex w-full items-center justify-between py-1 text-[12px] font-semibold text-[#6E4458] hover:text-[#452637] cursor-pointer"
                  >
                    <span>Detailed numerical record</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-150 ${
                        showTable ? 'rotate-180 text-[#B83F59]' : 'text-[#9A687A]'
                      }`}
                    />
                  </button>

                  {showTable && (
                    <div className="mt-2.5 overflow-x-auto rounded-[10px] border border-[#E3A7AF]/80 bg-[#FFF5F2]">
                      <table className="w-full min-w-[520px] border-collapse text-left text-[11.5px]">
                        <thead>
                          <tr className="border-b border-[#E3A7AF]/75 bg-[#FFE5E5]/70 text-[#6E4458]">
                            <th className="px-3 py-2 font-semibold">Indicator</th>
                            {comparedCorridors.map((c) => (
                              <th key={c.id} className="px-3 py-2 font-sign font-bold text-[#452637]">
                                {c.code}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3A7AF]/45 font-mono tabular-nums">
                          {[
                            { label: 'District', fn: (c) => c.district, sans: true },
                            { label: 'Length (km)', fn: (c) => c.lengthKm },
                            { label: 'Segments', fn: (c) => c.segmentCount },
                            { label: 'Priority review', fn: (c) => c.metrics.priorityCount },
                            { label: 'Verify first', fn: (c) => c.metrics.verifyCount },
                            { label: 'Monitor', fn: (c) => c.metrics.monitorCount },
                            { label: 'Unassessed', fn: (c) => c.metrics.unassessedCount ?? 0 },
                            { label: 'Priority / km', fn: (c) => c.metrics.priorityPerKm },
                            {
                              label: 'Mean 85th speed (km/h)',
                              fn: (c) => c.metrics.avgOperatingSpeedKmh ?? '—',
                            },
                            {
                              label: 'Preliminary benchmark (km/h)',
                              fn: (c) => c.metrics.avgBenchmarkSpeedKmh ?? '—',
                            },
                            {
                              label: 'Unverified posted limits',
                              fn: (c) => c.metrics.unverifiedLimitCount,
                            },
                            {
                              label: 'Evidence completeness',
                              fn: (c) => `${c.metrics.avgEvidencePct}%`,
                            },
                          ].map((row) => (
                            <tr key={row.label}>
                              <td className="px-3 py-1.5 font-sans font-medium text-[#6E4458]">
                                {row.label}
                              </td>
                              {comparedCorridors.map((c) => (
                                <td
                                  key={`${row.label}-${c.id}`}
                                  className={`px-3 py-1.5 text-[#452637] ${
                                    row.sans ? 'font-sans' : ''
                                  }`}
                                >
                                  {row.fn(c)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
