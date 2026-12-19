import React from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from 'recharts';
import { ShieldAlert, Info } from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import { AnimatedProgressBar, useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import AnalyticsCorridorMap from '../AnalyticsCorridorMap.jsx';

function ScatterTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;
  return (
    <div className="w-[240px] rounded-xl border border-white/15 bg-[#031A22]/96 p-3 text-xs text-[#F5FAFA] shadow-2xl">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display font-bold tabular-nums">Segment {pt.segmentNumber}</span>
        <span className="text-[10.5px] font-semibold" style={{ color: pt.color }}>
          {pt.decisionLabel}
        </span>
      </div>
      <div className="mt-0.5 text-[11px] text-[#9BB3B9]">{pt.roadContext}</div>
      <div className="mt-2 space-y-1 border-t border-white/8 pt-1.5 tabular-nums">
        <div className="flex justify-between">
          <span className="text-[#9BB3B9]">Evidence completeness</span>
          <span className="font-bold">{pt.evidenceCompletenessPct}%</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9BB3B9]">Screening risk score</span>
          <span className="font-bold">{pt.priorityScore} / 100</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9BB3B9]">VRU / Highway risk</span>
          <span>
            {pt.vruRisk ?? '—'} / {pt.openHighwayRisk ?? '—'}
          </span>
        </div>
      </div>
      <div className="mt-1.5 text-[10px] text-[#7D989F]">Click point to focus segment on map</div>
    </div>
  );
}

export default function RiskIntelligenceSection({ analytics, filteredSegments }) {
  const reducedMotion = useReducedMotionPref();
  const { summary, scatterPoints, riskFactorSummary, priorityQueue } = analytics;
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);

  const filteredIds = filteredSegments.map((s) => s.id);
  const filteredSet = new Set(filteredIds);
  const visibleScatter = scatterPoints.filter((p) => filteredSet.has(p.id));
  const unassessedCount = summary.decisionCounts.CANNOT_ASSESS;

  return (
    <div className="space-y-5">
      {/* Segment-Level Corridor Risk Heatmap Strip */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Corridor Segment Risk Strip
            </h3>
            <p className="text-[11px] text-[#8FA8AE]">
              Continuous spatial risk classification from 0.0 km to {analytics.corridor.lengthKm} km · Hover or click any block
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#B7CCD1] tabular-nums">
            <span>
              VRU Mean:{' '}
              <strong className="text-[#F5FAFA]">
                {summary.avgVruRisk !== null ? `${summary.avgVruRisk}/100` : 'Unavail.'}
              </strong>
            </span>
            <span>
              Open Highway Mean:{' '}
              <strong className="text-[#F5FAFA]">
                {summary.avgOpenHighwayRisk !== null ? `${summary.avgOpenHighwayRisk}/100` : 'Unavail.'}
              </strong>
            </span>
          </div>
        </div>

        <div className="mt-3 flex h-8 w-full items-stretch gap-[2px] overflow-hidden rounded-lg bg-[#03161D] p-1">
          {analytics.segments.map((seg) => {
            const isIncluded = filteredSet.has(seg.id);
            const isActive = selectedSegmentId === seg.id || hoveredSegmentId === seg.id;
            const color = DECISION_META[seg.decision]?.color || '#A3AAB8';
            return (
              <button
                key={seg.id}
                type="button"
                aria-label={`Segment ${seg.segmentNumber}, ${DECISION_META[seg.decision]?.label}`}
                title={`Seg ${seg.segmentNumber} (${seg.startKm.toFixed(2)} km) · ${DECISION_META[seg.decision]?.label}`}
                onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                onClick={() => setAnalyticsSelectedSegment(seg.id, { focusMap: true })}
                style={{
                  backgroundColor: color,
                  opacity: isIncluded ? (isActive ? 1 : 0.85) : 0.16,
                }}
                className={`flex-1 rounded-[2px] transition-transform cursor-pointer ${
                  isActive ? 'scale-y-115 ring-1 ring-white' : ''
                }`}
              />
            );
          })}
        </div>
      </section>

      {/* Main Grid: Evidence vs Screening Risk Scatter Plot + Synchronised Map */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Evidence Completeness vs Risk Score Scatter Plot */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 xl:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                Evidence Completeness vs Screening Risk Score
              </h3>
              <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
                Assessed segments only (n = {visibleScatter.length}) · Coloured by triage decision · Click any dot to inspect
              </p>
            </div>
            {unassessedCount > 0 && (
              <span className="rounded-lg border border-white/10 bg-[#03161D] px-2.5 py-1 text-[10.5px] text-[#B7CCD1] tabular-nums">
                {unassessedCount} unassessed excluded (not plotted as zero)
              </span>
            )}
          </div>

          <div className="mt-3 h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%" debounce={50}>
              <ScatterChart
                key={analytics.corridor.id}
                margin={{ top: 14, right: 18, bottom: 20, left: 0 }}
              >
                <CartesianGrid stroke="rgba(214,230,234,0.08)" strokeDasharray="3 4" />
                <XAxis
                  type="number"
                  dataKey="evidenceCompletenessPct"
                  name="Evidence Completeness"
                  domain={[25, 100]}
                  unit="%"
                  tick={{ fill: '#9BB3B9', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                  tickLine={false}
                  label={{
                    value: 'Evidence Completeness (%)',
                    position: 'insideBottom',
                    offset: -10,
                    style: { fill: '#8FA8AE', fontSize: 11 },
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="priorityScore"
                  name="Screening Risk Score"
                  domain={[0, 100]}
                  width={42}
                  tick={{ fill: '#9BB3B9', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  label={{
                    value: 'Risk Score',
                    angle: -90,
                    position: 'insideLeft',
                    offset: 12,
                    style: { fill: '#8FA8AE', fontSize: 11 },
                  }}
                />
                {/* 4-Quadrant Reference Axes */}
                <ReferenceLine x={65} stroke="rgba(214,230,234,0.22)" strokeDasharray="4 4" />
                <ReferenceLine y={60} stroke="rgba(214,230,234,0.22)" strokeDasharray="4 4" />
                <Tooltip content={<ScatterTooltip />} cursor={{ strokeDasharray: '3 3', stroke: '#5DF2BC' }} />
                <Scatter
                  data={visibleScatter}
                  onMouseEnter={(pt) => pt?.id && setAnalyticsHoveredSegment(pt.id)}
                  onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                  onClick={(pt) => pt?.id && setAnalyticsSelectedSegment(pt.id, { focusMap: true })}
                  isAnimationActive={!reducedMotion}
                  animationDuration={740}
                  animationEasing="ease-out"
                >
                  {visibleScatter.map((pt) => {
                    const isFocused = selectedSegmentId === pt.id || hoveredSegmentId === pt.id;
                    return (
                      <Cell
                        key={pt.id}
                        fill={pt.color}
                        fillOpacity={isFocused ? 1 : 0.82}
                        stroke={isFocused ? '#FFFFFF' : '#031B23'}
                        strokeWidth={isFocused ? 2 : 1}
                        className="cursor-pointer"
                      />
                    );
                  })}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>

          {/* 4-Quadrant Engineering Interpretation Guide */}
          <div className="mt-3 grid grid-cols-1 gap-2 border-t border-white/8 pt-3 sm:grid-cols-2 text-[11px]">
            <div className="rounded-lg bg-[#03161D]/70 px-2.5 py-1.5">
              <span className="font-semibold text-[#FFB547]">Top-Left · High risk, verify first:</span>{' '}
              <span className="text-[#9BB3B9]">Elevated score with incomplete field evidence</span>
            </div>
            <div className="rounded-lg bg-[#03161D]/70 px-2.5 py-1.5">
              <span className="font-semibold text-[#FF6B7A]">Top-Right · High risk, strong evidence:</span>{' '}
              <span className="text-[#9BB3B9]">Immediate engineering safety review priority</span>
            </div>
            <div className="rounded-lg bg-[#03161D]/70 px-2.5 py-1.5">
              <span className="font-semibold text-[#A3AAB8]">Bottom-Left · Insufficient evidence:</span>{' '}
              <span className="text-[#9BB3B9]">Never interpret low evidence as low risk</span>
            </div>
            <div className="rounded-lg bg-[#03161D]/70 px-2.5 py-1.5">
              <span className="font-semibold text-[#35E5AA]">Bottom-Right · Lower risk, strong base:</span>{' '}
              <span className="text-[#9BB3B9]">Routine monitoring (not zero-risk certification)</span>
            </div>
          </div>
        </div>

        {/* Synchronised Map */}
        <div className="xl:col-span-5">
          <AnalyticsCorridorMap
            analytics={analytics}
            filteredIds={filteredIds}
            visualMode="decision"
            heightClass="h-[340px] xl:h-[430px]"
            title="Spatial Risk Alignment"
          />
        </div>
      </section>

      {/* Primary Contributing Factors + Priority Review Queue */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Primary Contributing Factors */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-5">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#FFB547]" />
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Primary Contributing Risk Factors
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
            Most frequent screening contributors across {analytics.corridor.code} segments
          </p>

          <div className="mt-4 space-y-3 tabular-nums">
            {riskFactorSummary.map((item, idx) => {
              const widthPct = Math.round(
                (item.occurrences / Math.max(1, summary.segmentCount)) * 100
              );
              return (
                <button
                  key={item.factor}
                  type="button"
                  onClick={() =>
                    item.sampleSegmentId &&
                    setAnalyticsSelectedSegment(item.sampleSegmentId, { focusMap: true })
                  }
                  className="st-interactive block w-full text-left hover:opacity-95 cursor-pointer"
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[#E2EEF0] truncate">{item.factor}</span>
                    <span className="shrink-0 font-display text-[11px] font-bold text-[#F5FAFA]">
                      {item.occurrences} segs{' '}
                      <span className="font-sans font-normal text-[#8FA8AE]">
                        (avg wt {item.avgWeightPct}%)
                      </span>
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <AnimatedProgressBar
                      percent={Math.max(5, widthPct)}
                      color="#FFB547"
                      delay={0.06 + idx * 0.055}
                      duration={0.68}
                      heightClass="h-1.5"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Priority Engineering Review Queue */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/8">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                Priority Engineering Review Queue
              </h3>
              <p className="text-[11px] text-[#8FA8AE]">
                {priorityQueue.length} segments requiring priority review or field verification
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] text-[#9BB3B9]">
              <Info className="h-3.5 w-3.5 text-[#5DF2BC]" />
              <span>VRU vs Open Highway exposure</span>
            </div>
          </div>

          <div className="mt-3 max-h-[340px] overflow-y-auto st-scroll space-y-2 pr-1">
            {priorityQueue.slice(0, 14).map((seg) => {
              const meta = DECISION_META[seg.decision];
              const isActive = selectedSegmentId === seg.id || hoveredSegmentId === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                  onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                  onClick={() => setAnalyticsSelectedSegment(seg.id, { focusMap: true })}
                  className={`st-interactive flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-xs cursor-pointer tabular-nums ${
                    isActive
                      ? 'border-[#5DF2BC]/60 bg-[#0D3A48]'
                      : 'border-white/8 bg-[#03161D]/72 hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-[#F5FAFA]">
                        Segment {seg.segmentNumber}
                      </span>
                      <span className="text-[11px] font-semibold" style={{ color: meta?.color }}>
                        {meta?.label}
                      </span>
                      <span className="text-[10.5px] text-[#8FA8AE]">
                        {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#B7CCD1]">{seg.roadContext}</div>
                  </div>

                  <div className="flex items-center gap-4 text-[11px]">
                    <div className="text-right">
                      <div className="text-[10px] text-[#8FA8AE]">Risk / VRU / Hwy</div>
                      <div className="font-display font-bold text-[#F5FAFA]">
                        {seg.priorityScore ?? '—'} / {seg.vruRisk ?? '—'} /{' '}
                        {seg.openHighwayRisk ?? '—'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-[#8FA8AE]">Evidence</div>
                      <div className="font-display font-bold text-[#5DF2BC]">
                        {seg.evidenceCompletenessPct}%
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
