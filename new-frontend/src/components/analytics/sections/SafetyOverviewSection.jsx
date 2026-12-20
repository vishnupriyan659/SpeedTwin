import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
  ChevronRight,
} from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import { MOTION_DURATION, MOTION_EASE } from '../../../motion/motionTokens.js';
import {
  AnimatedNumber,
  AnimatedProgressBar,
  useReducedMotionPref,
} from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import AnalyticsCorridorMap from '../AnalyticsCorridorMap.jsx';
import SignatureSpeedProfile from '../SignatureSpeedProfile.jsx';

function formatKmh(val, fallback = 'Unavailable') {
  return typeof val === 'number' && Number.isFinite(val) ? `${val} km/h` : fallback;
}

function formatDiff(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 'Unavailable';
  return `${val > 0 ? '+' : ''}${val} km/h`;
}

export default function SafetyOverviewSection({ analytics, filteredSegments }) {
  const reducedMotion = useReducedMotionPref();
  const { summary, evidenceBuckets, priorityQueue, insights } = analytics;
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const setAnalyticsTab = useAppStore((s) => s.setAnalyticsTab);
  const setAnalyticsRiskFilter = useAppStore((s) => s.setAnalyticsRiskFilter);

  const filteredIds = filteredSegments.map((s) => s.id);
  const totalSegs = Math.max(1, summary.segmentCount);

  const summaryItems = [
    {
      label: 'Corridor Length',
      numeric: summary.totalDistanceKm,
      decimals: 1,
      suffix: ' km',
      fallback: `${summary.totalDistanceKm} km`,
      sub: `${summary.segmentCount} segments`,
      accent: 'text-[#F5F5F3]',
    },
    {
      label: 'Priority Review',
      numeric: summary.decisionCounts.PRIORITY_REVIEW,
      decimals: 0,
      suffix: '',
      fallback: String(summary.decisionCounts.PRIORITY_REVIEW),
      sub: `${Math.round((summary.decisionCounts.PRIORITY_REVIEW / totalSegs) * 100)}% of corridor`,
      accent: 'text-[#FF5267]',
    },
    {
      label: 'Verify First',
      numeric: summary.decisionCounts.VERIFY_FIRST,
      decimals: 0,
      suffix: '',
      fallback: String(summary.decisionCounts.VERIFY_FIRST),
      sub: `${summary.decisionCounts.CANNOT_ASSESS} unassessed`,
      accent: 'text-[#FFB547]',
    },
    {
      label: 'Avg Evidence',
      numeric: summary.avgEvidenceCompletenessPct,
      decimals: 0,
      suffix: '%',
      fallback: 'Unavailable',
      sub: `n = ${summary.evidenceSampleCount} segments`,
      accent: 'text-[#C2F75B]',
    },
    {
      label: 'Operating Speed',
      numeric: summary.avgOperatingSpeedKmh,
      decimals: 0,
      suffix: ' km/h',
      fallback: formatKmh(summary.avgOperatingSpeedKmh),
      sub: `n = ${summary.operatingSpeedSampleCount} sampled`,
      accent: 'text-[#38BDF8]',
    },
    {
      label: 'Prelim. Benchmark',
      numeric: summary.avgPreliminaryBenchmarkKmh,
      decimals: 0,
      suffix: ' km/h',
      fallback: formatKmh(summary.avgPreliminaryBenchmarkKmh),
      sub: `n = ${summary.benchmarkSampleCount} assigned`,
      accent: 'text-[#32D296]',
    },
    {
      label: 'Speed Differential',
      numeric: summary.avgBenchmarkDifferentialKmh,
      decimals: 0,
      signed: true,
      suffix: ' km/h',
      fallback: formatDiff(summary.avgBenchmarkDifferentialKmh),
      sub: `${summary.benchmarkExceedanceCount} / ${summary.comparableBenchmarkCount} exceed`,
      accent:
        summary.avgBenchmarkDifferentialKmh !== null && summary.avgBenchmarkDifferentialKmh > 0
          ? 'text-[#FF5267]'
          : 'text-[#32D296]',
    },
  ];

  const riskOrder = ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'];

  return (
    <div className="space-y-5">
      {/* 1. Compact Horizontal Analytical Summary Strip */}
      <section
        aria-label="Corridor analytical summary metrics"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[#393A3D] bg-[#393A3D] sm:grid-cols-4 lg:grid-cols-7"
      >
        {summaryItems.map((item, idx) => (
          <motion.div
            key={item.label}
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: 0.38, delay: idx * 0.035, ease: MOTION_EASE.gentle }
            }
            className="flex flex-col justify-between bg-[#2B2C2F] px-3.5 py-3 tabular-nums"
          >
            <div className="text-[10.5px] font-medium text-[#A1A5AC]">{item.label}</div>
            <div className={`mt-1 font-display text-lg font-extrabold tracking-tight ${item.accent}`}>
              {typeof item.numeric === 'number' && Number.isFinite(item.numeric) ? (
                <AnimatedNumber
                  value={item.numeric}
                  decimals={item.decimals}
                  suffix={item.suffix}
                  prefix={item.signed && item.numeric > 0 ? '+' : ''}
                  animateOnMount
                  duration={480}
                />
              ) : (
                item.fallback
              )}
            </div>
            <div className="mt-0.5 text-[10px] text-[#A1A5AC]">{item.sub}</div>
          </motion.div>
        ))}
      </section>

      {/* 2. Primary Synchronised Geospatial + Speed Profile Workspace */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <AnalyticsCorridorMap
            analytics={analytics}
            filteredIds={filteredIds}
            visualMode="decision"
            heightClass="h-[310px] sm:h-[360px] xl:h-[395px]"
            title="Geographical Risk Distribution"
          />
        </div>
        <div className="xl:col-span-7">
          <SignatureSpeedProfile
            analytics={analytics}
            segments={filteredSegments}
            title="Corridor Speed Profile (Operating vs Benchmark vs Posted)"
          />
        </div>
      </section>

      {/* 3. Risk Distribution, Evidence Completeness & Derived Engineering Insights */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Risk Classification Distribution */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Risk Classification Distribution
            </h3>
            <span className="text-[11px] text-[#A1A5AC] tabular-nums">
              {summary.segmentCount} segments
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#A1A5AC]">
            Click any category to filter Risk Intelligence
          </p>

          {/* Proportional stacked bar */}
          <div className="mt-3.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#1C1D1F]">
            {riskOrder.map((key, idx) => {
              const count = summary.decisionCounts[key] || 0;
              const pct = (count / totalSegs) * 100;
              if (pct <= 0) return null;
              return (
                <motion.div
                  key={key}
                  initial={reducedMotion ? false : { scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={
                    reducedMotion
                      ? { duration: 0 }
                      : {
                          duration: MOTION_DURATION.chartBar,
                          delay: 0.08 + idx * 0.055,
                          ease: MOTION_EASE.gentle,
                        }
                  }
                  style={{
                    width: `${pct}%`,
                    backgroundColor: DECISION_META[key].color,
                    transformOrigin: 'left center',
                  }}
                  title={`${DECISION_META[key].label}: ${count} segments`}
                />
              );
            })}
          </div>

          <div className="mt-4 space-y-2 tabular-nums">
            {riskOrder.map((key) => {
              const meta = DECISION_META[key];
              const count = summary.decisionCounts[key] || 0;
              const pct = Math.round((count / totalSegs) * 100);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setAnalyticsRiskFilter(key);
                    setAnalyticsTab('risk');
                  }}
                  className="st-interactive st-focus-ring flex w-full items-center justify-between rounded-xl border border-[#393A3D] bg-[#232426] px-3 py-2 text-left text-xs hover:border-[#484A4E] hover:bg-[#323336] cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-[#E3E4E5]">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="font-medium">{meta.label}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-display font-bold text-[#F5F5F3]">{count}</span>
                    <span className="w-9 text-right text-[11px] text-[#A1A5AC]">{pct}%</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Evidence Completeness Visualisation */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Evidence Completeness
            </h3>
            <span className="font-display text-xs font-bold text-[#C2F75B] tabular-nums">
              Avg {summary.avgEvidenceCompletenessPct ?? '—'}%
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#A1A5AC]">
            Availability of signage, geometry, and speed screening inputs
          </p>

          <div className="mt-4 space-y-3.5 tabular-nums">
            {evidenceBuckets.map((b, idx) => {
              const pct = Math.round((b.count / totalSegs) * 100);
              return (
                <div key={b.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs">
                    <div>
                      <span className="font-semibold text-[#F5F5F3]">{b.label}</span>
                      <span className="ml-2 text-[11px] text-[#A1A5AC]">{b.subtitle}</span>
                    </div>
                    <span className="font-display font-bold text-[#E3E4E5]">
                      {b.count} <span className="font-sans text-[10.5px] font-normal text-[#A1A5AC]">({pct}%)</span>
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={Math.max(b.count > 0 ? 3 : 0, pct)}
                    color={b.color}
                    delay={0.08 + idx * 0.08}
                    duration={MOTION_DURATION.chartBar}
                    heightClass="h-2"
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-4 border-t border-[#393A3D] pt-3 text-[11px] text-[#B8BBC0]">
            Posted speed limit verified on{' '}
            <strong className="text-[#F5F5F3] tabular-nums">
              {summary.verifiedPostedLimitCount} / {summary.segmentCount}
            </strong>{' '}
            segments ({summary.postedLimitCoveragePct}%). Missing inputs are never interpreted as low risk.
          </div>
        </div>

        {/* Dynamically Derived Engineering Insights */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Derived Corridor Findings
            </h3>
            <span className="text-[10.5px] text-[#A1A5AC]">Computed from active dataset</span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#A1A5AC]">
            Select any finding to jump directly to supporting analysis
          </p>

          <div className="mt-3.5 space-y-2">
            {insights.map((ins) => {
              const Icon =
                ins.tone === 'high'
                  ? ShieldAlert
                  : ins.tone === 'elevated' || ins.tone === 'caution'
                    ? AlertTriangle
                    : ins.tone === 'muted'
                      ? HelpCircle
                      : CheckCircle2;
              const iconColor =
                ins.tone === 'high'
                  ? 'text-[#FF5267]'
                  : ins.tone === 'elevated'
                    ? 'text-[#FF8A3D]'
                    : ins.tone === 'caution'
                      ? 'text-[#FFB547]'
                      : 'text-[#A1A5AC]';

              return (
                <button
                  key={ins.id}
                  type="button"
                  onClick={() => {
                    if (ins.riskFilter) setAnalyticsRiskFilter(ins.riskFilter);
                    if (ins.targetTab) setAnalyticsTab(ins.targetTab);
                    if (ins.segmentId) setAnalyticsSelectedSegment(ins.segmentId, { focusMap: true });
                  }}
                  className="group st-interactive-card st-focus-ring flex w-full items-start gap-2.5 rounded-xl border border-[#393A3D] bg-[#232426] p-3 text-left hover:border-[#C2F75B]/50 hover:bg-[#323336] cursor-pointer"
                >
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#F5F5F3] leading-snug">
                      {ins.statement}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-[#B8BBC0]">
                      {ins.detail}
                    </div>
                    <div className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#C2F75B]">
                      <span>{ins.actionLabel}</span>
                      <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Highest-Priority Engineering Review Locations */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#393A3D]">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Highest-Priority Corridor Locations
            </h3>
            <p className="text-[11px] text-[#A1A5AC]">
              Ranked by screening decision, priority risk score, and benchmark differential · Hover to locate on map
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAnalyticsTab('risk')}
            className="st-interactive st-focus-ring inline-flex items-center gap-1 text-xs font-semibold text-[#C2F75B] hover:underline cursor-pointer"
          >
            <span>Open full Risk Intelligence</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-3 overflow-x-auto st-scroll">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[#393A3D] text-[11px] text-[#A1A5AC]">
                <th className="py-2 pr-3 font-semibold">Segment</th>
                <th className="px-3 py-2 font-semibold">Road Context</th>
                <th className="px-3 py-2 font-semibold">Chainage</th>
                <th className="px-3 py-2 font-semibold">Decision</th>
                <th className="px-3 py-2 font-semibold text-right">Operating</th>
                <th className="px-3 py-2 font-semibold text-right">Benchmark</th>
                <th className="px-3 py-2 font-semibold text-right">Differential</th>
                <th className="pl-3 py-2 font-semibold text-right">Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#393A3D]">
              {priorityQueue.slice(0, 8).map((seg) => {
                const meta = DECISION_META[seg.decision];
                const isActive = selectedSegmentId === seg.id || hoveredSegmentId === seg.id;
                return (
                  <tr
                    key={seg.id}
                    onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                    onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                    onClick={() => setAnalyticsSelectedSegment(seg.id, { focusMap: true })}
                    className={`cursor-pointer transition-colors ${
                      isActive ? 'bg-[#393A3D]' : 'hover:bg-[#323336]'
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-display font-bold text-[#F5F5F3]">
                      Seg {seg.segmentNumber}
                    </td>
                    <td className="px-3 py-2.5 text-[#E3E4E5]">{seg.roadContext}</td>
                    <td className="px-3 py-2.5 text-[#B8BBC0]">
                      {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                    </td>
                    <td className="px-3 py-2.5 font-semibold" style={{ color: meta?.color }}>
                      {meta?.label}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-[#38BDF8]">
                      {seg.operatingSpeedKmh !== null ? `${seg.operatingSpeedKmh} km/h` : 'Unavail.'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-[#32D296]">
                      {seg.preliminaryBenchmarkKmh !== null
                        ? `${seg.preliminaryBenchmarkKmh} km/h`
                        : 'Unavail.'}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-display font-bold ${
                        seg.benchmarkDifferentialKmh === null
                          ? 'text-[#A1A5AC]'
                          : seg.benchmarkDifferentialKmh > 0
                            ? 'text-[#FF5267]'
                            : 'text-[#32D296]'
                      }`}
                    >
                      {formatDiff(seg.benchmarkDifferentialKmh)}
                    </td>
                    <td className="pl-3 py-2.5 text-right text-[#E3E4E5]">
                      {seg.evidenceCompletenessPct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
