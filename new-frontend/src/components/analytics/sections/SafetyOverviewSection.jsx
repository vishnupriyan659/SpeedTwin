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
      accent: 'text-[#F5FAFA]',
    },
    {
      label: 'Priority Review',
      numeric: summary.decisionCounts.PRIORITY_REVIEW,
      decimals: 0,
      suffix: '',
      fallback: String(summary.decisionCounts.PRIORITY_REVIEW),
      sub: `${Math.round((summary.decisionCounts.PRIORITY_REVIEW / totalSegs) * 100)}% of corridor`,
      accent: 'text-[#FF6B7A]',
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
      accent: 'text-[#5DF2BC]',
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
      accent: 'text-[#35E5AA]',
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
          ? 'text-[#FF6B7A]'
          : 'text-[#35E5AA]',
    },
  ];

  const riskOrder = ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'];

  return (
    <div className="space-y-5">
      {/* 1. Compact Horizontal Analytical Summary Strip */}
      <section
        aria-label="Corridor analytical summary metrics"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4 lg:grid-cols-7"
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
            className="flex flex-col justify-between bg-[#05202A] px-3.5 py-3 tabular-nums"
          >
            <div className="text-[10.5px] font-medium text-[#8FA8AE]">{item.label}</div>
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
            <div className="mt-0.5 text-[10px] text-[#7D989F]">{item.sub}</div>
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
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Risk Classification Distribution
            </h3>
            <span className="text-[11px] text-[#8FA8AE] tabular-nums">
              {summary.segmentCount} segments
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
            Click any category to filter Risk Intelligence
          </p>

          {/* Proportional stacked bar */}
          <div className="mt-3.5 flex h-2.5 w-full overflow-hidden rounded-full bg-white/8">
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
                  className="st-interactive st-focus-ring flex w-full items-center justify-between rounded-xl border border-white/6 bg-[#03161D]/70 px-3 py-2 text-left text-xs hover:border-white/18 cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-[#D6E6EA]">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="font-medium">{meta.label}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-display font-bold text-[#F5FAFA]">{count}</span>
                    <span className="w-9 text-right text-[11px] text-[#8FA8AE]">{pct}%</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Evidence Completeness Visualisation */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Evidence Completeness
            </h3>
            <span className="font-display text-xs font-bold text-[#5DF2BC] tabular-nums">
              Avg {summary.avgEvidenceCompletenessPct ?? '—'}%
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
            Availability of signage, geometry, and speed screening inputs
          </p>

          <div className="mt-4 space-y-3.5 tabular-nums">
            {evidenceBuckets.map((b, idx) => {
              const pct = Math.round((b.count / totalSegs) * 100);
              return (
                <div key={b.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs">
                    <div>
                      <span className="font-semibold text-[#F5FAFA]">{b.label}</span>
                      <span className="ml-2 text-[11px] text-[#8FA8AE]">{b.subtitle}</span>
                    </div>
                    <span className="font-display font-bold text-[#E2EEF0]">
                      {b.count} <span className="font-sans text-[10.5px] font-normal text-[#8FA8AE]">({pct}%)</span>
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

          <div className="mt-4 border-t border-white/8 pt-3 text-[11px] text-[#9BB3B9]">
            Posted speed limit verified on{' '}
            <strong className="text-[#F5FAFA] tabular-nums">
              {summary.verifiedPostedLimitCount} / {summary.segmentCount}
            </strong>{' '}
            segments ({summary.postedLimitCoveragePct}%). Missing inputs are never interpreted as low risk.
          </div>
        </div>

        {/* Dynamically Derived Engineering Insights */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Derived Corridor Findings
            </h3>
            <span className="text-[10.5px] text-[#8FA8AE]">Computed from active dataset</span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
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
                  ? 'text-[#FF6B7A]'
                  : ins.tone === 'elevated'
                    ? 'text-[#FF8A3D]'
                    : ins.tone === 'caution'
                      ? 'text-[#FFB547]'
                      : 'text-[#9BB3B9]';

              return (
                <button
                  key={ins.id}
                  type="button"
                  onClick={() => {
                    if (ins.riskFilter) setAnalyticsRiskFilter(ins.riskFilter);
                    if (ins.targetTab) setAnalyticsTab(ins.targetTab);
                    if (ins.segmentId) setAnalyticsSelectedSegment(ins.segmentId, { focusMap: true });
                  }}
                  className="group st-interactive-card st-focus-ring flex w-full items-start gap-2.5 rounded-xl border border-white/8 bg-[#03161D]/72 p-3 text-left hover:border-[#5DF2BC]/45 cursor-pointer"
                >
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#F5FAFA] leading-snug">
                      {ins.statement}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-[#9BB3B9]">
                      {ins.detail}
                    </div>
                    <div className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#5DF2BC]">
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
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/8">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Highest-Priority Corridor Locations
            </h3>
            <p className="text-[11px] text-[#8FA8AE]">
              Ranked by screening decision, priority risk score, and benchmark differential · Hover to locate on map
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAnalyticsTab('risk')}
            className="st-interactive st-focus-ring inline-flex items-center gap-1 text-xs font-semibold text-[#5DF2BC] hover:underline cursor-pointer"
          >
            <span>Open full Risk Intelligence</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-3 overflow-x-auto st-scroll">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-white/8 text-[11px] text-[#8FA8AE]">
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
            <tbody className="divide-y divide-white/6">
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
                      isActive ? 'bg-[#0E3946]/80' : 'hover:bg-white/[0.035]'
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-display font-bold text-[#F5FAFA]">
                      Seg {seg.segmentNumber}
                    </td>
                    <td className="px-3 py-2.5 text-[#D6E6EA]">{seg.roadContext}</td>
                    <td className="px-3 py-2.5 text-[#9BB3B9]">
                      {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                    </td>
                    <td className="px-3 py-2.5 font-semibold" style={{ color: meta?.color }}>
                      {meta?.label}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-[#38BDF8]">
                      {seg.operatingSpeedKmh !== null ? `${seg.operatingSpeedKmh} km/h` : 'Unavail.'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-[#35E5AA]">
                      {seg.preliminaryBenchmarkKmh !== null
                        ? `${seg.preliminaryBenchmarkKmh} km/h`
                        : 'Unavail.'}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-display font-bold ${
                        seg.benchmarkDifferentialKmh === null
                          ? 'text-[#8FA8AE]'
                          : seg.benchmarkDifferentialKmh > 0
                            ? 'text-[#FF6B7A]'
                            : 'text-[#35E5AA]'
                      }`}
                    >
                      {formatDiff(seg.benchmarkDifferentialKmh)}
                    </td>
                    <td className="pl-3 py-2.5 text-right text-[#E2EEF0]">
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
