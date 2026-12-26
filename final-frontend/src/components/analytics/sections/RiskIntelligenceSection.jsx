import React, { useState } from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
  Cell,
} from 'recharts';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import { useAnalyticsStudio } from '../AnalyticsContext.jsx';
import {
  CompareLanesButton,
  InspectLensButton,
  LocateMapButton,
} from '../AnalyticsControls.jsx';

const NULL_TOOLTIP_RENDERER = () => null;

export default function RiskIntelligenceSection({ analytics, filteredSegments }) {
  const reducedMotion = useReducedMotionPref();
  const { locateOnMap, openDetailPanel, detailPanel } = useAnalyticsStudio();

  const { summary, scatterPoints, riskFactorSummary, priorityQueue } = analytics;
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const comparedSegmentIds = useAppStore((s) => s.analytics.comparedSegmentIds);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);
  const toggleAnalyticsCompareSegment = useAppStore((s) => s.toggleAnalyticsCompareSegment);

  const [pinnedPointId, setPinnedPointId] = useState(null);

  const filteredSet = new Set(filteredSegments.map((s) => s.id));
  const visibleScatter = scatterPoints.filter((p) => filteredSet.has(p.id));
  const unassessedCount = summary.decisionCounts.CANNOT_ASSESS;

  const inspectedPoint =
    visibleScatter.find((p) => p.id === hoveredSegmentId) ||
    visibleScatter.find((p) => p.id === pinnedPointId) ||
    visibleScatter.find((p) => p.id === selectedSegmentId) ||
    visibleScatter[0] ||
    null;

  const vruVal = summary.avgVruRisk ?? 0;
  const hwyVal = summary.avgOpenHighwayRisk ?? 0;
  const totalExp = Math.max(1, vruVal + hwyVal);
  const vruSharePct = Math.round((vruVal / totalExp) * 100);
  const hwySharePct = 100 - vruSharePct;

  const openRiskSegmentPanel = (seg) => {
    if (!seg) return;
    const meta = DECISION_META[seg.decision];
    openDetailPanel({
      id: `risk-seg-${seg.id}`,
      eyebrow: `${analytics.corridor.code} · Risk Diagnosis`,
      title: `Segment ${seg.segmentNumber}`,
      subtitle: `${seg.startKm.toFixed(2)}–${seg.endKm.toFixed(2)} km · ${seg.roadContext}`,
      tone: 'rose',
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-3 divide-x divide-[#E3A7AF]/55 border-y border-[#E3A7AF]/55 py-3 font-mono tabular-nums">
            <div className="pr-3">
              <div className="font-sans text-[11px] text-[#8F6074]">Screening Risk</div>
              <div className="mt-1 text-[19px] font-bold" style={{ color: meta?.color }}>
                {seg.priorityScore ?? '—'}
              </div>
            </div>
            <div className="px-3">
              <div className="font-sans text-[11px] text-[#8F6074]">VRU / Hwy</div>
              <div className="mt-1 text-[17px] font-bold text-[#452637]">
                {seg.vruRisk ?? '—'} / {seg.openHighwayRisk ?? '—'}
              </div>
            </div>
            <div className="pl-3">
              <div className="font-sans text-[11px] text-[#8F6074]">Evidence</div>
              <div className="mt-1 text-[19px] font-bold text-[#B83F59]">
                {seg.evidenceCompletenessPct}%
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074] mb-2">
              Why This Segment Is Flagged
            </div>
            {seg.riskContributors?.length ? (
              <div className="divide-y divide-[#E3A7AF]/40">
                {seg.riskContributors.map((rc, i) => (
                  <div
                    key={`${seg.id}-f-${i}`}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <span className="font-semibold text-[#452637] text-[13.5px]">{rc.factor}</span>
                    <span className="font-mono text-[12px] font-bold text-[#B83F59] tabular-nums">
                      {Math.round((rc.weight || 0) * 100)}%
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-[#6E4458]">
                No individual contributing factor breakdown logged for this stretch.
              </p>
            )}
          </div>

          {seg.nearbyLandmarks?.length > 0 && (
            <div className="border-t border-[#E3A7AF]/50 pt-3">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074] mb-1">
                Nearby Landmarks
              </div>
              <div className="text-[13px] text-[#452637]">
                {seg.nearbyLandmarks.map((lm) => lm.label).join(' · ')}
              </div>
            </div>
          )}
        </div>
      ),
      footer: (
        <LocateMapButton
          active
          label={`Locate Segment ${seg.segmentNumber} on Map`}
          className="w-full justify-center"
          onClick={() =>
            locateOnMap({
              segmentId: seg.id,
              visualMode: 'decision',
              title: `Segment ${seg.segmentNumber} · ${meta?.shortLabel || 'Risk'}`,
              contextNote: `${seg.startKm.toFixed(2)}–${seg.endKm.toFixed(2)} km · Risk ${seg.priorityScore ?? '—'}/100`,
            })
          }
        />
      ),
    });
  };

  return (
    <div className="space-y-8">
      {/* 1. Open Asymmetric Investigation Desk: Quadrant Plot (7 cols) + Balance Scale & Calibrated Factors (5 cols) */}
      <section className="grid grid-cols-1 gap-8 xl:grid-cols-12 items-start">
        <div className="xl:col-span-7 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-editorial text-[22px] font-semibold text-[#452637]">
              Evidence Completeness vs Screening Risk
            </h2>
            <span className="font-mono text-[12px] text-[#8F6074] tabular-nums">
              n = {visibleScatter.length} assessed
              {unassessedCount > 0 ? ` · ${unassessedCount} unassessed excluded` : ''}
            </span>
          </div>

          {/* Dedicated External Telemetry Bar */}
          <div
            aria-live="polite"
            className="flex min-h-[44px] flex-wrap items-center justify-between gap-3 border-y border-[#E3A7AF]/55 py-2 text-[13px] tabular-nums"
          >
            {inspectedPoint ? (
              <>
                <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                  <span className="font-mono text-[14.5px] font-bold text-[#452637]">
                    Seg {inspectedPoint.segmentNumber}
                  </span>
                  <span className="truncate max-w-[165px] text-[13px] text-[#6E4458]">
                    {inspectedPoint.roadContext}
                  </span>
                  <span className="text-[12px] font-semibold" style={{ color: inspectedPoint.color }}>
                    · {inspectedPoint.decisionLabel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-[12.5px]">
                    <span className="font-sans text-[#8F6074]">Evid </span>
                    <strong className="text-[#452637]">{inspectedPoint.evidenceCompletenessPct}%</strong>
                  </span>
                  <span className="font-mono text-[12.5px]">
                    <span className="font-sans text-[#8F6074]">Risk </span>
                    <strong className="text-[#B83F59]">{inspectedPoint.priorityScore}/100</strong>
                  </span>
                  <LocateMapButton
                    compact
                    label="Locate"
                    onClick={() =>
                      locateOnMap({
                        segmentId: inspectedPoint.id,
                        visualMode: 'decision',
                        title: `Segment ${inspectedPoint.segmentNumber} · ${inspectedPoint.decisionLabel}`,
                        contextNote: `Risk ${inspectedPoint.priorityScore}/100 · Evidence ${inspectedPoint.evidenceCompletenessPct}%`,
                      })
                    }
                  />
                  <InspectLensButton
                    compact
                    label="Diagnose"
                    onClick={() => {
                      const seg = analytics.segments.find((s) => s.id === inspectedPoint.id);
                      if (seg) openRiskSegmentPanel(seg);
                    }}
                  />
                </div>
              </>
            ) : (
              <span className="text-[12.5px] text-[#8F6074]">
                No assessed segments in current filter.
              </span>
            )}
          </div>

          {/* Crisp Drafting Quadrant Surface (Zero Hover Rectangles: cursor={false}) */}
          <div className="rounded-[16px] bg-[#FFFDFB] px-3 pt-3 pb-2 ring-1 ring-[#E3A7AF]/55">
            <div className="relative h-[305px] w-full">
              <span className="pointer-events-none absolute left-[56px] top-[12px] z-10 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#B45309]/90">
                Verify First
              </span>
              <span className="pointer-events-none absolute right-[20px] top-[12px] z-10 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#D12E47]/95">
                Priority Review
              </span>
              <span className="pointer-events-none absolute left-[56px] bottom-[52px] z-10 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#64748B]/90">
                Low Evidence
              </span>
              <span className="pointer-events-none absolute right-[20px] bottom-[52px] z-10 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#0E7A56]/95">
                Monitor
              </span>

              <ResponsiveContainer width="100%" height="100%" debounce={50}>
                <ScatterChart
                  key={analytics.corridor.id}
                  margin={{ top: 12, right: 16, bottom: 24, left: 4 }}
                >
                  <ReferenceArea x1={25} x2={65} y1={60} y2={100} fill="#FFB547" fillOpacity={0.06} />
                  <ReferenceArea x1={65} x2={100} y1={60} y2={100} fill="#FF4D61" fillOpacity={0.06} />
                  <ReferenceArea x1={25} x2={65} y1={0} y2={60} fill="#94A3B8" fillOpacity={0.05} />
                  <ReferenceArea x1={65} x2={100} y1={0} y2={60} fill="#35E5AA" fillOpacity={0.06} />

                  <CartesianGrid stroke="rgba(184,63,89,0.12)" strokeDasharray="3 4" />
                  <XAxis
                    type="number"
                    dataKey="evidenceCompletenessPct"
                    domain={[25, 100]}
                    unit="%"
                    tick={{ fill: '#6E4458', fontSize: 11.5 }}
                    axisLine={{ stroke: 'rgba(227, 167, 175, 0.75)' }}
                    tickLine={false}
                    label={{
                      value: 'Evidence Completeness (%)',
                      position: 'insideBottom',
                      offset: -12,
                      style: { fill: '#6E4458', fontSize: 11 },
                    }}
                  />
                  <YAxis
                    type="number"
                    dataKey="priorityScore"
                    domain={[0, 100]}
                    width={44}
                    tick={{ fill: '#6E4458', fontSize: 11.5 }}
                    axisLine={false}
                    tickLine={false}
                    label={{
                      value: 'Risk Score',
                      angle: -90,
                      position: 'insideLeft',
                      offset: 10,
                      style: { fill: '#6E4458', fontSize: 11 },
                    }}
                  />
                  <ReferenceLine x={65} stroke="rgba(184,63,89,0.34)" strokeDasharray="4 4" />
                  <ReferenceLine y={60} stroke="rgba(184,63,89,0.34)" strokeDasharray="4 4" />
                  <Tooltip content={NULL_TOOLTIP_RENDERER} cursor={false} isAnimationActive={false} />
                  <Scatter
                    data={visibleScatter}
                    onMouseEnter={(pt) => pt?.id && setAnalyticsHoveredSegment(pt.id)}
                    onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                    onClick={(pt) => {
                      if (!pt?.id) return;
                      setPinnedPointId(pt.id);
                      const seg = analytics.segments.find((s) => s.id === pt.id);
                      if (seg) openRiskSegmentPanel(seg);
                    }}
                    isAnimationActive={!reducedMotion}
                    animationDuration={540}
                  >
                    {visibleScatter.map((pt) => {
                      const isFocused =
                        pinnedPointId === pt.id ||
                        selectedSegmentId === pt.id ||
                        hoveredSegmentId === pt.id;
                      return (
                        <Cell
                          key={pt.id}
                          fill={pt.color}
                          fillOpacity={isFocused ? 1 : 0.86}
                          stroke={isFocused ? '#452637' : '#FFFDFB'}
                          strokeWidth={isFocused ? 2.6 : 1.2}
                          className="cursor-pointer"
                        />
                      );
                    })}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right Desk Column: Opposing VRU vs Open Highway Balance Scale + Calibrated Contributing Factors */}
        <div className="xl:col-span-5 xl:border-l xl:border-[#E3A7AF]/55 xl:pl-7 space-y-6 tabular-nums">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-editorial text-[19px] font-semibold text-[#452637]">
                Exposure Balance
              </h3>
              <span className="font-mono text-[11.5px] text-[#8F6074]">VRU vs Open Highway</span>
            </div>

            <div className="flex items-baseline justify-between gap-4">
              <div>
                <div className="text-[11.5px] font-semibold text-[#B83F59]">
                  Vulnerable Road Users
                </div>
                <div className="font-mono text-[22px] font-semibold text-[#452637] leading-tight">
                  {summary.avgVruRisk !== null ? summary.avgVruRisk : '—'}
                  <span className="ml-1 text-[12px] font-normal text-[#8F6074]">/100</span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11.5px] font-semibold text-[#B45309]">
                  Open Highway Geometry
                </div>
                <div className="font-mono text-[22px] font-semibold text-[#452637] leading-tight">
                  {summary.avgOpenHighwayRisk !== null ? summary.avgOpenHighwayRisk : '—'}
                  <span className="ml-1 text-[12px] font-normal text-[#8F6074]">/100</span>
                </div>
              </div>
            </div>

            {/* Opposing Calibrated Balance Meter */}
            <div className="relative h-3 w-full overflow-hidden rounded-full bg-[#F1E2E5] flex">
              <div
                style={{ width: `${vruSharePct}%` }}
                className="h-full bg-[#B83F59] transition-all duration-300"
              />
              <div className="w-[2px] shrink-0 bg-[#FFFDFB]" />
              <div
                style={{ width: `${hwySharePct}%` }}
                className="h-full bg-[#D9822B] transition-all duration-300"
              />
            </div>
            <div className="flex items-center justify-between font-mono text-[11px] text-[#8F6074]">
              <span>VRU share {vruSharePct}%</span>
              <span>Highway share {hwySharePct}%</span>
            </div>
          </div>

          <div className="border-t border-[#E3A7AF]/55 pt-5 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-editorial text-[19px] font-semibold text-[#452637]">
                Contributing Factors
              </h3>
              <span className="text-[12px] text-[#8F6074]">Click factor to locate</span>
            </div>

            <div className="space-y-3.5">
              {riskFactorSummary.map((item) => {
                const widthPct = Math.round(
                  (item.occurrences / Math.max(1, summary.segmentCount)) * 100
                );
                const matchingSegIds = analytics.segments
                  .filter((s) =>
                    (s.riskContributors || []).some((rc) => rc.factor === item.factor)
                  )
                  .map((s) => s.id);
                const accent = item.highSeverityCount > 0 ? '#B83F59' : '#D9822B';
                return (
                  <button
                    key={item.factor}
                    type="button"
                    onClick={() =>
                      matchingSegIds.length > 0 &&
                      locateOnMap({
                        segmentIds: matchingSegIds,
                        visualMode: 'decision',
                        title: item.factor,
                        contextNote: `${matchingSegIds.length} segments affected · Mean weight ${item.avgWeightPct}%`,
                      })
                    }
                    className="group st-focus-ring block w-full text-left cursor-pointer"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="font-medium text-[#452637] group-hover:text-[#B83F59] truncate transition-colors">
                        {item.factor}
                      </span>
                      <span className="shrink-0 font-mono text-[12px] font-semibold text-[#452637]">
                        {item.occurrences}{' '}
                        <span className="font-sans font-normal text-[#8F6074]">
                          segs ({item.avgWeightPct}%)
                        </span>
                      </span>
                    </div>
                    {/* Calibrated Engineering Scale Track with Fine Tick Marks */}
                    <div className="relative mt-1.5 h-2.5 w-full rounded-[3px] bg-[#F3E5E8] overflow-hidden">
                      <div
                        className="h-full rounded-[3px] transition-all duration-200 group-hover:brightness-90"
                        style={{
                          width: `${Math.max(6, widthPct)}%`,
                          backgroundColor: accent,
                        }}
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-1/4 w-[1px] bg-[#FFFDFB]/65"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-1/2 w-[1px] bg-[#FFFDFB]/65"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-3/4 w-[1px] bg-[#FFFDFB]/65"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Unboxed Prioritised Investigation Queue */}
      <section className="border-t border-[#E3A7AF]/60 pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
          <div>
            <h3 className="font-editorial text-[21px] font-semibold text-[#452637]">
              Prioritised Investigation Queue
            </h3>
            <p className="mt-0.5 text-[13px] text-[#6E4458]">
              Select any stretch to unfold its specific risk contributors and landmarks
            </p>
          </div>
          <span className="font-mono text-[12px] text-[#8F6074] tabular-nums">
            {priorityQueue.length} queued segments
          </span>
        </div>

        <div className="divide-y divide-[#E3A7AF]/45 tabular-nums">
          {priorityQueue.slice(0, 14).map((seg) => {
            const meta = DECISION_META[seg.decision];
            const isPanelOpen = detailPanel?.id === `risk-seg-${seg.id}`;
            const isCompared = comparedSegmentIds.includes(seg.id);
            return (
              <div
                key={seg.id}
                onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                className={`flex flex-wrap items-center justify-between gap-3 py-3 px-3 -mx-3 rounded-[11px] transition-colors ${
                  isPanelOpen || hoveredSegmentId === seg.id
                    ? 'bg-[#FFEBE8]/70'
                    : 'hover:bg-[#FFF3F0]/75'
                }`}
              >
                <button
                  type="button"
                  onClick={() => openRiskSegmentPanel(seg)}
                  className="st-focus-ring flex-1 min-w-[230px] text-left cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta?.color }}
                    />
                    <span className="font-mono text-[14px] font-semibold text-[#452637]">
                      Seg {seg.segmentNumber}
                    </span>
                    <span className="text-[12.5px] font-semibold" style={{ color: meta?.color }}>
                      {meta?.label}
                    </span>
                    <span className="font-mono text-[12px] text-[#8F6074]">
                      {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                    </span>
                  </div>
                  <div className="mt-0.5 pl-5 text-[13px] text-[#6E4458]">
                    {seg.roadContext}
                    {seg.riskContributors?.[0]?.factor ? ` · ${seg.riskContributors[0].factor}` : ''}
                  </div>
                </button>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="hidden sm:flex items-center gap-4 font-mono text-[12.5px]">
                    <span>
                      <span className="font-sans text-[11px] text-[#8F6074]">Risk </span>
                      <strong className="text-[#452637]">{seg.priorityScore ?? '—'}</strong>
                    </span>
                    <span>
                      <span className="font-sans text-[11px] text-[#8F6074]">Evid </span>
                      <strong className="text-[#B83F59]">{seg.evidenceCompletenessPct}%</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <CompareLanesButton
                      compact
                      label=""
                      active={isCompared}
                      ariaLabel={`Compare Segment ${seg.segmentNumber}`}
                      onClick={() => toggleAnalyticsCompareSegment(seg.id)}
                    />
                    <LocateMapButton
                      compact
                      label="Locate"
                      onClick={() =>
                        locateOnMap({
                          segmentId: seg.id,
                          visualMode: 'decision',
                          title: `Segment ${seg.segmentNumber} · ${meta?.shortLabel || 'Risk'}`,
                          contextNote: `${seg.startKm.toFixed(2)}–${seg.endKm.toFixed(2)} km · ${seg.roadContext}`,
                        })
                      }
                    />
                    <InspectLensButton
                      compact
                      label="Diagnose"
                      active={isPanelOpen}
                      onClick={() => openRiskSegmentPanel(seg)}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
