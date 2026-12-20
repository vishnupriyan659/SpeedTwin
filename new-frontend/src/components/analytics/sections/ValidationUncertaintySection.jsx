import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { FlaskConical, Info, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { EXACT_EMPTY_MESSAGES } from '../../../adapters/analyticsAdapter.js';
import { useAppStore } from '../../../store/useAppStore.js';

export default function ValidationUncertaintySection({ analytics }) {
  const { validation, summary, corridor, segments } = analytics;
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);

  // Highest uncertainty segments from existing preview uncertaintySpreadKmh
  const widestUncertaintySegments = [...segments]
    .filter((s) => typeof s.uncertaintySpreadKmh === 'number' && Number.isFinite(s.uncertaintySpreadKmh))
    .sort((a, b) => b.uncertaintySpreadKmh - a.uncertaintySpreadKmh)
    .slice(0, 10);

  return (
    <div className="space-y-5">
      {/* Scope & Epistemic Governance Header */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#C2F75B]">
          <FlaskConical className="h-4 w-4" />
          <span>Model validation &amp; uncertainty intervals</span>
        </div>
        <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5F5F3]">
          Validation Governance &amp; Segment Uncertainty Intervals
        </h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[#B8BBC0]">
          {validation.corridorScopeNote}
        </p>

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FFB547]/35 bg-[#2E281C] px-3.5 py-2.5 text-xs text-[#F5F5F3]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
          <div className="text-[#E3E4E5]">
            <strong className="font-semibold text-[#FFE0A6]">Important Distinction:</strong>{' '}
            {validation.completenessDisclaimer} SpeedTwin never fabricates accuracy percentages or
            unverified Monte Carlo simulation outputs (probabilistic error modelling).
          </div>
        </div>
      </section>

      {/* Two Strictly Separated Validation Scopes: System-Wide vs Chennai Speed Validation */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. System-Wide Validation */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#C2F75B]">
                System-wide scope (not corridor-specific)
              </span>
              <span className="text-[11px] text-[#A1A5AC]">Additional data required</span>
            </div>
            <h3 className="mt-1.5 font-display text-base font-bold text-[#F5F5F3]">
              Independent Model Validation
            </h3>
            <div className="mt-3 rounded-xl border border-[#393A3D] bg-[#232426] p-4">
              <div className="font-display text-sm font-bold text-[#FFB547]">
                {EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#B8BBC0]">
                System-wide validation evaluates SpeedTwin screening benchmarks against independent
                field measurements across multiple highways (reporting MAE — mean absolute error —
                and RMSE — root-mean-square error) and is never assigned to {corridor.code}{' '}
                individually.
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 tabular-nums">
              {[
                { label: 'Latest Date', value: 'Unavailable' },
                { label: 'Sample Count', value: 'Unavailable' },
                { label: 'MAE (km/h)', value: 'Unavailable' },
                { label: 'RMSE (km/h)', value: 'Unavailable' },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-lg border border-[#393A3D] bg-[#232426] p-2.5"
                >
                  <div className="text-[11px] text-[#A1A5AC]">{m.label}</div>
                  <div className="mt-0.5 font-display text-xs font-bold text-[#B8BBC0]">
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 2. Separate Chennai Urban Speed Validation */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#38BDF8]">
                Separate urban pilot scope
              </span>
              <span className="text-[11px] text-[#A1A5AC]">Service currently unavailable</span>
            </div>
            <h3 className="mt-1.5 font-display text-base font-bold text-[#F5F5F3]">
              Chennai Speed Validation Study
            </h3>
            <div className="mt-3 rounded-xl border border-[#393A3D] bg-[#232426] p-4">
              <div className="font-display text-sm font-bold text-[#FFB547]">
                {EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#B8BBC0]">
                Maintained strictly separate from rural national and state highway corridors (
                {corridor.code}). Urban speed validation metrics require dedicated urban field study
                records and are never blended into rural corridor screening scores.
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 tabular-nums">
              {[
                { label: 'Model Comparison', value: 'Unavailable' },
                { label: 'Urban Sample n', value: 'Unavailable' },
                { label: 'Residual Error', value: 'Unavailable' },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-lg border border-[#393A3D] bg-[#232426] p-2.5"
                >
                  <div className="text-[10px] text-[#A1A5AC]">{m.label}</div>
                  <div className="mt-0.5 font-display text-xs font-bold text-[#B8BBC0]">
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Corridor-Level Preview Segment Uncertainty Spreads (Real fields from previewDataAdapter) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Segment Uncertainty Spread · {corridor.code}
            </h3>
            <span className="text-[11px] font-semibold text-[#FFB547] tabular-nums">
              Mean ±{summary.avgUncertaintySpreadKmh ?? '—'} km/h
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#A1A5AC]">
            Preliminary screening confidence interval widths from existing segment records (n ={' '}
            {summary.uncertaintySampleCount})
          </p>

          <div className="mt-3 h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%" debounce={50}>
              <BarChart
                data={validation.uncertaintyBuckets}
                margin={{ top: 10, right: 8, left: -16, bottom: 4 }}
              >
                <CartesianGrid
                  stroke="#393A3D"
                  strokeDasharray="3 4"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#A1A5AC', fontSize: 11 }}
                  axisLine={{ stroke: '#393A3D' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#A1A5AC', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                  contentStyle={{
                    backgroundColor: '#232426',
                    borderColor: '#484A4E',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#F5F5F3',
                  }}
                />
                <Bar dataKey="count" fill="#FFB547" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 border-t border-[#393A3D] pt-2.5 text-[11px] text-[#B8BBC0] tabular-nums">
            Range across corridor:{' '}
            <strong className="text-[#F5F5F3]">
              {summary.uncertaintyRangeKmh
                ? `±${summary.uncertaintyRangeKmh[0]} to ±${summary.uncertaintyRangeKmh[1]} km/h`
                : 'Unavailable'}
            </strong>
          </div>
        </div>

        {/* Widest Uncertainty Intervals Requiring Verification */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#393A3D]">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
                Widest Benchmark Uncertainty Intervals
              </h3>
              <p className="text-[11px] text-[#A1A5AC]">
                Segments where incomplete input evidence produces the widest preliminary confidence
                intervals
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-[#C2F75B]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Preliminary screening fields</span>
            </span>
          </div>

          <div className="mt-3 overflow-x-auto st-scroll">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[#393A3D] text-[11px] text-[#A1A5AC]">
                  <th className="py-2 pr-3 font-semibold">Segment</th>
                  <th className="px-3 py-2 font-semibold">Road Context</th>
                  <th className="px-3 py-2 font-semibold text-right">Spread</th>
                  <th className="px-3 py-2 font-semibold text-right">Interval</th>
                  <th className="pl-3 py-2 font-semibold text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#393A3D]">
                {widestUncertaintySegments.map((seg) => (
                  <tr
                    key={seg.id}
                    onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                    onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                    onClick={() => setAnalyticsSelectedSegment(seg.id, { focusMap: true })}
                    className="cursor-pointer hover:bg-[#323336]"
                  >
                    <td className="py-2 pr-3 font-display font-bold text-[#F5F5F3]">
                      Seg {seg.segmentNumber}
                    </td>
                    <td className="px-3 py-2 text-[#E3E4E5]">{seg.roadContext}</td>
                    <td className="px-3 py-2 text-right font-display font-bold text-[#FFB547]">
                      ±{seg.uncertaintySpreadKmh} km/h
                    </td>
                    <td className="px-3 py-2 text-right text-[#B8BBC0]">
                      {seg.confidenceIntervalKmh
                        ? `${seg.confidenceIntervalKmh[0]}–${seg.confidenceIntervalKmh[1]} km/h`
                        : 'Unavailable'}
                    </td>
                    <td className="pl-3 py-2 text-right text-[#E3E4E5]">
                      {seg.evidenceCompletenessPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="flex items-start gap-2.5 rounded-xl border border-[#393A3D] bg-[#232426] px-4 py-3 text-xs text-[#B8BBC0]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2F75B]" />
        <span>
          Uncertainties shown above reflect preliminary screening spread intervals from the
          demonstration corridor dataset and do not constitute formal empirical model validation.
        </span>
      </div>
    </div>
  );
}
