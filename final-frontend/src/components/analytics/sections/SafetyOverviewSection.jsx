import React from 'react';
import { motion } from 'motion/react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import { MOTION_DURATION, MOTION_EASE } from '../../../motion/motionTokens.js';
import { AnimatedProgressBar, useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import { useAnalyticsStudio } from '../AnalyticsContext.jsx';
import { CorridorHighwayRibbon } from '../AnalyticsGraphics.jsx';
import {
  HangingDetailTab,
  InspectLensButton,
  LocateMapButton,
} from '../AnalyticsControls.jsx';

function formatDiff(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 'Unavail.';
  return `${val > 0 ? '+' : ''}${val} km/h`;
}

export default function SafetyOverviewSection({ analytics, filteredSegments }) {
  const reducedMotion = useReducedMotionPref();
  const { locateOnMap, openSegmentInspector, openDetailPanel, closeDetailPanel, detailPanel } =
    useAnalyticsStudio();
  const { summary, evidenceBuckets, priorityQueue, insights, corridor } = analytics;

  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const setAnalyticsTab = useAppStore((s) => s.setAnalyticsTab);
  const setAnalyticsRiskFilter = useAppStore((s) => s.setAnalyticsRiskFilter);

  const filteredIds = filteredSegments.map((s) => s.id);
  const totalSegs = Math.max(1, summary.segmentCount);
  const primaryFinding = insights?.[0] || null;
  const secondaryFindings = (insights || []).slice(1, 4);
  const topCandidate =
    priorityQueue?.[0] || filteredSegments[0] || analytics.segments?.[0] || null;
  const hasPriorityReview = summary.decisionCounts.PRIORITY_REVIEW > 0;
  const riskOrder = ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'];

  const handleLocateSegment = (seg) => {
    if (!seg) return;
    locateOnMap({
      segmentId: seg.id,
      visualMode: 'decision',
      title: `Segment ${seg.segmentNumber} · ${DECISION_META[seg.decision]?.shortLabel || 'Location'}`,
      contextNote: `${seg.startKm.toFixed(2)}–${seg.endKm.toFixed(2)} km · ${seg.roadContext}`,
    });
  };

  const openClassificationSheet = () => {
    openDetailPanel({
      id: 'overview-classification',
      eyebrow: `${corridor.code} · Safety Classification`,
      title: 'Corridor Screening Tier Breakdown',
      subtitle: `${summary.segmentCount} segments classified across ${summary.totalDistanceKm} km`,
      tone: 'rose',
      content: (
        <div className="space-y-4">
          <div className="flex h-3 w-full overflow-hidden rounded-[6px] bg-[#F5E6E8]">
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
                          delay: 0.04 + idx * 0.04,
                          ease: MOTION_EASE.gentle,
                        }
                  }
                  style={{
                    width: `${pct}%`,
                    backgroundColor: DECISION_META[key].color,
                    transformOrigin: 'left center',
                  }}
                />
              );
            })}
          </div>

          <div className="divide-y divide-[#E3A7AF]/45 tabular-nums">
            {riskOrder.map((key) => {
              const meta = DECISION_META[key];
              const count = summary.decisionCounts[key] || 0;
              const pct = Math.round((count / totalSegs) * 100);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    closeDetailPanel();
                    setAnalyticsRiskFilter(key);
                    setAnalyticsTab('risk');
                  }}
                  className="group st-focus-ring flex w-full items-center justify-between py-3 text-left hover:text-[#B83F59] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-[14px] text-[#452637] group-hover:text-[#B83F59]">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="font-semibold">{meta.label}</span>
                  </span>
                  <span className="flex items-center gap-3 font-mono text-[13px]">
                    <span className="font-semibold text-[#452637]">{count}</span>
                    <span className="w-10 text-right text-[#8F6074]">{pct}%</span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#C79AA5] group-hover:text-[#B83F59]" />
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[12.5px] text-[#8F6074]">
            Selecting any tier opens Risk Intelligence filtered directly to those stretches.
          </p>
        </div>
      ),
    });
  };

  const openEvidenceSheet = () => {
    openDetailPanel({
      id: 'overview-evidence',
      eyebrow: `${corridor.code} · Evidence Coverage`,
      title: 'Corridor Evidence Completeness',
      subtitle: `Mean coverage ${summary.avgEvidenceCompletenessPct ?? '—'}% · ${summary.verifiedPostedLimitCount}/${summary.segmentCount} posted signs verified`,
      tone: 'rose',
      content: (
        <div className="space-y-4 tabular-nums">
          <div className="space-y-3.5">
            {evidenceBuckets.map((b, idx) => {
              const pct = Math.round((b.count / totalSegs) * 100);
              return (
                <div key={b.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-[13px]">
                    <span className="font-semibold text-[#452637]">
                      {b.label}{' '}
                      <span className="font-normal text-[#8F6074]">· {b.subtitle}</span>
                    </span>
                    <span className="font-mono font-semibold text-[#452637]">
                      {b.count}{' '}
                      <span className="text-[11.5px] font-normal text-[#8F6074]">({pct}%)</span>
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={Math.max(b.count > 0 ? 3 : 0, pct)}
                    color={b.color}
                    delay={0.04 + idx * 0.05}
                    duration={MOTION_DURATION.chartBar}
                    heightClass="h-2"
                  />
                </div>
              );
            })}
          </div>

          <div className="border-t border-[#E3A7AF]/50 pt-3 flex items-baseline justify-between text-[13px]">
            <span className="text-[#6E4458]">Field-verified posted speed signs</span>
            <span className="font-mono font-semibold text-[#B83F59]">
              {summary.verifiedPostedLimitCount} / {summary.segmentCount} ({summary.postedLimitCoveragePct}%)
            </span>
          </div>
        </div>
      ),
    });
  };

  const openCorridorSummarySheet = () => {
    openDetailPanel({
      id: 'overview-summary-notes',
      eyebrow: `${corridor.code} · Corridor Brief`,
      title: 'Corridor Summary & Secondary Findings',
      subtitle: `${corridor.name} · ${corridor.district}`,
      tone: 'rose',
      content: (
        <div className="space-y-5 tabular-nums">
          <dl className="divide-y divide-[#E3A7AF]/45 text-[13.5px]">
            <div className="flex items-baseline justify-between py-2.5">
              <dt className="text-[#6E4458]">Surveyed length &amp; geometry</dt>
              <dd className="font-mono font-semibold text-[#452637]">
                {summary.totalDistanceKm} km · {summary.segmentCount} segs · {summary.sharpCurveCount} bends
              </dd>
            </div>
            <div className="flex items-baseline justify-between py-2.5">
              <dt className="text-[#6E4458]">Operating speed vs benchmark</dt>
              <dd className="font-mono font-semibold text-[#452637]">
                <span className="text-[#0284C7]">{summary.avgOperatingSpeedKmh ?? '—'}</span>
                <span className="mx-1.5 font-sans font-normal text-[#8F6074]">vs</span>
                <span className="text-[#0E7A56]">{summary.avgPreliminaryBenchmarkKmh ?? '—'}</span>
                <span className="ml-1 text-[12px] font-normal text-[#8F6074]">km/h</span>
              </dd>
            </div>
            <div className="flex items-baseline justify-between py-2.5">
              <dt className="text-[#6E4458]">Mean benchmark differential</dt>
              <dd
                className={`font-mono font-semibold ${
                  summary.avgBenchmarkDifferentialKmh > 0 ? 'text-[#D12E47]' : 'text-[#0E7A56]'
                }`}
              >
                {formatDiff(summary.avgBenchmarkDifferentialKmh)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between py-2.5">
              <dt className="text-[#6E4458]">Priority / Verify / Monitor</dt>
              <dd className="font-mono font-semibold text-[#452637]">
                <span className="text-[#D12E47]">{summary.decisionCounts.PRIORITY_REVIEW}</span>
                {' / '}
                <span className="text-[#B45309]">{summary.decisionCounts.VERIFY_FIRST}</span>
                {' / '}
                <span className="text-[#0E7A56]">{summary.decisionCounts.MONITOR}</span>
              </dd>
            </div>
          </dl>

          {secondaryFindings.length > 0 && (
            <div className="border-t border-[#E3A7AF]/55 pt-4 space-y-2">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074]">
                Additional Corridor Observations
              </div>
              <div className="divide-y divide-[#E3A7AF]/40">
                {secondaryFindings.map((ins) => (
                  <button
                    key={ins.id}
                    type="button"
                    onClick={() => {
                      closeDetailPanel();
                      if (ins.riskFilter) setAnalyticsRiskFilter(ins.riskFilter);
                      if (ins.targetTab) setAnalyticsTab(ins.targetTab);
                    }}
                    className="group st-focus-ring flex w-full items-center justify-between gap-3 py-2.5 text-left hover:text-[#B83F59] transition-colors cursor-pointer"
                  >
                    <span className="text-[13.5px] leading-snug text-[#452637] group-hover:text-[#B83F59]">
                      {ins.statement}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#B83F59]" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ),
    });
  };

  return (
    <div className="space-y-8">
      {/* 1. Open Editorial Finding Directly on the Canvas (No Boxed KPI Grid, No Cluttered Shortcuts) */}
      <section aria-label="Primary corridor safety finding" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] font-semibold uppercase tracking-[0.09em] text-[#B83F59]">
              <span>Primary Finding</span>
              <span className="text-[#D49AA4]">·</span>
              <span className="font-sign text-[13px] tracking-[0.06em] text-[#452637]">
                {corridor.code}
              </span>
              <span className="text-[#D49AA4]">·</span>
              <span className="font-mono text-[11.5px] normal-case tracking-normal text-[#8F6074] tabular-nums">
                {summary.totalDistanceKm} km · {summary.segmentCount} segments
              </span>
            </div>

            <h2 className="font-editorial text-[26px] sm:text-[31px] font-semibold leading-[1.18] tracking-tight text-[#452637]">
              {primaryFinding
                ? primaryFinding.statement
                : `${summary.segmentCount} segments screened across ${summary.totalDistanceKm} km of ${corridor.code}.`}
            </h2>

            {primaryFinding?.detail && (
              <p className="max-w-2xl text-[14.5px] leading-relaxed text-[#6E4458]">
                {primaryFinding.detail}
              </p>
            )}
          </div>

          {topCandidate && (
            <LocateMapButton
              active
              label={
                hasPriorityReview
                  ? `Locate Top Priority (Seg ${topCandidate.segmentNumber})`
                  : `Locate Highest-Ranked (Seg ${topCandidate.segmentNumber})`
              }
              onClick={() => handleLocateSegment(topCandidate)}
            />
          )}
        </div>
      </section>

      {/* 2. Dominant Centerpiece: Museum-Grade Engineered Highway Ribbon */}
      <section aria-label="Corridor highway alignment">
        <CorridorHighwayRibbon
          analytics={analytics}
          filteredIds={filteredIds}
          hoveredSegmentId={hoveredSegmentId}
          selectedSegmentId={selectedSegmentId}
          onHoverSegment={setAnalyticsHoveredSegment}
          onSelectSegment={(id) => {
            const seg = analytics.segments.find((s) => s.id === id);
            if (seg) handleLocateSegment(seg);
          }}
          onLocateSegment={handleLocateSegment}
        />
      </section>

      {/* 3. Unboxed Prioritised Stretches Requiring Attention */}
      <section
        aria-label="Prioritised stretches requiring attention"
        className="border-t border-[#E3A7AF]/60 pt-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
          <div>
            <h3 className="font-editorial text-[21px] font-semibold text-[#452637]">
              {hasPriorityReview
                ? 'Prioritised Stretches Requiring Attention'
                : 'Highest-Ranked Screening Locations'}
            </h3>
            <p className="mt-0.5 text-[13.5px] text-[#6E4458]">
              {hasPriorityReview
                ? `${summary.decisionCounts.PRIORITY_REVIEW} Priority Review and ${summary.decisionCounts.VERIFY_FIRST} Verify First locations along ${corridor.code}`
                : 'No formal Priority Review flagged; highest-ranked Verify First locations shown.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAnalyticsTab('risk')}
            className="st-focus-ring inline-flex items-center gap-1 text-[13px] font-semibold text-[#B83F59] hover:underline cursor-pointer"
          >
            <span>Open full Risk Investigation</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-[#E3A7AF]/45 tabular-nums">
          {priorityQueue.slice(0, 6).map((seg, idx) => {
            const meta = DECISION_META[seg.decision];
            const isActive = selectedSegmentId === seg.id || hoveredSegmentId === seg.id;
            return (
              <div
                key={seg.id}
                onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                className={`flex flex-wrap items-center justify-between gap-3 py-3.5 px-3 -mx-3 rounded-[11px] transition-colors ${
                  isActive ? 'bg-[#FFEBE8]/70' : 'hover:bg-[#FFF3F0]/75'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className="font-mono text-[11.5px] text-[#9A687A] w-5">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="font-mono text-[14.5px] font-semibold text-[#452637]">
                      Seg {seg.segmentNumber}
                    </span>
                    <span
                      className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold"
                      style={{ color: meta?.color }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: meta?.color }}
                      />
                      {meta?.shortLabel}
                    </span>
                    <span className="font-mono text-[12px] text-[#8F6074]">
                      {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                    </span>
                    <span className="text-[13.5px] text-[#6E4458]">{seg.roadContext}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  <div className="hidden sm:flex items-baseline gap-4 font-mono text-[12.5px]">
                    <span
                      className={`font-semibold ${
                        seg.benchmarkDifferentialKmh > 0 ? 'text-[#D12E47]' : 'text-[#0E7A56]'
                      }`}
                    >
                      {formatDiff(seg.benchmarkDifferentialKmh)}
                    </span>
                    <span className="text-[#8F6074]">Evid. {seg.evidenceCompletenessPct}%</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <LocateMapButton
                      compact
                      label="Locate"
                      onClick={() => handleLocateSegment(seg)}
                    />
                    <InspectLensButton
                      compact
                      label="Inspect"
                      onClick={() => openSegmentInspector(seg.id)}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Secondary Breakdowns Shifted to Hanging Engineering Tabs (Opening Separately) */}
      <section
        aria-label="Corridor reference sheets"
        className="border-t border-[#E3A7AF]/60 pt-5 flex flex-wrap items-center gap-3"
      >
        <HangingDetailTab
          title="Safety Classification"
          meta={`${summary.decisionCounts.PRIORITY_REVIEW} Priority · ${summary.decisionCounts.VERIFY_FIRST} Verify`}
          active={detailPanel?.id === 'overview-classification'}
          onClick={openClassificationSheet}
        />
        <HangingDetailTab
          title="Evidence Completeness"
          meta={`${summary.avgEvidenceCompletenessPct ?? '—'}% avg`}
          active={detailPanel?.id === 'overview-evidence'}
          onClick={openEvidenceSheet}
        />
        <HangingDetailTab
          title="Corridor Summary & Notes"
          meta={`${summary.avgOperatingSpeedKmh ?? '—'} vs ${summary.avgPreliminaryBenchmarkKmh ?? '—'} km/h`}
          active={detailPanel?.id === 'overview-summary-notes'}
          onClick={openCorridorSummarySheet}
        />
      </section>
    </div>
  );
}
