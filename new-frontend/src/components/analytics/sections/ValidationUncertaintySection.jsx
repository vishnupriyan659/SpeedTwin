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
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#5DF2BC]">
          <FlaskConical className="h-4 w-4" />
          <span>Model validation &amp; uncertainty intervals</span>
        </div>
        <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5FAFA]">
          Validation Governance &amp; Segment Uncertainty Intervals
        </h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[#B7CCD1]">
          {validation.corridorScopeNote}
        </p>

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FFB547]/28 bg-[#FFB547]/8 px-3.5 py-2.5 text-xs text-[#F5FAFA]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
          <div className="text-[#E2EEF0]">
            <strong className="font-semibold text-[#FFE0A6]">Important Distinction:</strong>{' '}
            {validation.completenessDisclaimer} SpeedTwin never fabricates accuracy percentages or
            unverified Monte Carlo simulation outputs (probabilistic error modelling).
          </div>
        </div>
      </section>

      {/* Two Strictly Separated Validation Scopes: System-Wide vs Chennai Speed Validation */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. System-Wide Validation */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#5DF2BC]">
                System-wide scope (not corridor-specific)
              </span>
              <span className="text-[11px] text-[#9BB3B9]">Additional data required</span>
            </div>
            <h3 className="mt-1.5 font-display text-base font-bold text-[#F5FAFA]">
              Independent Model Validation
            </h3>
            <div className="mt-3 rounded-xl border border-white/10 bg-[#03161D]/80 p-4">
              <div className="font-display text-sm font-bold text-[#FFB547]">
                {EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9BB3B9]">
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
                  className="rounded-lg border border-white/8 bg-[#03161D]/65 p-2.5"
                >
                  <div className="text-[11px] text-[#8FA8AE]">{m.label}</div>
                  <div className="mt-0.5 font-display text-xs font-bold text-[#7D989F]">
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 2. Separate Chennai Urban Speed Validation */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#38BDF8]">
                Separate urban pilot scope
              </span>
              <span className="text-[11px] text-[#9BB3B9]">Service currently unavailable</span>
            </div>
            <h3 className="mt-1.5 font-display text-base font-bold text-[#F5FAFA]">
              Chennai Speed Validation Study
            </h3>
            <div className="mt-3 rounded-xl border border-white/10 bg-[#03161D]/80 p-4">
              <div className="font-display text-sm font-bold text-[#FFB547]">
                {EXACT_EMPTY_MESSAGES.VALIDATION_UNAVAILABLE}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9BB3B9]">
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
                  className="rounded-lg border border-white/8 bg-[#03161D]/65 p-2.5"
                >
                  <div className="text-[10px] text-[#8FA8AE]">{m.label}</div>
                  <div className="mt-0.5 font-display text-xs font-bold text-[#7D989F]">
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
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              Segment Uncertainty Spread · {corridor.code}
            </h3>
            <span className="text-[11px] font-semibold text-[#FFB547] tabular-nums">
              Mean ±{summary.avgUncertaintySpreadKmh ?? '—'} km/h
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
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
                  stroke="rgba(214,230,234,0.08)"
                  strokeDasharray="3 4"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#9BB3B9', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#9BB3B9', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{
                    backgroundColor: '#031A22',
                    borderColor: 'rgba(255,255,255,0.14)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#F5FAFA',
                  }}
                />
                <Bar dataKey="count" fill="#FFB547" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 border-t border-white/8 pt-2.5 text-[11px] text-[#9BB3B9] tabular-nums">
            Range across corridor:{' '}
            <strong className="text-[#F5FAFA]">
              {summary.uncertaintyRangeKmh
                ? `±${summary.uncertaintyRangeKmh[0]} to ±${summary.uncertaintyRangeKmh[1]} km/h`
                : 'Unavailable'}
            </strong>
          </div>
        </div>

        {/* Widest Uncertainty Intervals Requiring Verification */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/8">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                Widest Benchmark Uncertainty Intervals
              </h3>
              <p className="text-[11px] text-[#8FA8AE]">
                Segments where incomplete input evidence produces the widest preliminary confidence
                intervals
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-[#5DF2BC]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Preliminary screening fields</span>
            </span>
          </div>

          <div className="mt-3 overflow-x-auto st-scroll">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-white/8 text-[11px] text-[#8FA8AE]">
                  <th className="py-2 pr-3 font-semibold">Segment</th>
                  <th className="px-3 py-2 font-semibold">Road Context</th>
                  <th className="px-3 py-2 font-semibold text-right">Spread</th>
                  <th className="px-3 py-2 font-semibold text-right">Interval</th>
                  <th className="pl-3 py-2 font-semibold text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {widestUncertaintySegments.map((seg) => (
                  <tr
                    key={seg.id}
                    onMouseEnter={() => setAnalyticsHoveredSegment(seg.id)}
                    onMouseLeave={() => setAnalyticsHoveredSegment(null)}
                    onClick={() => setAnalyticsSelectedSegment(seg.id, { focusMap: true })}
                    className="cursor-pointer hover:bg-white/[0.035]"
                  >
                    <td className="py-2 pr-3 font-display font-bold text-[#F5FAFA]">
                      Seg {seg.segmentNumber}
                    </td>
                    <td className="px-3 py-2 text-[#D6E6EA]">{seg.roadContext}</td>
                    <td className="px-3 py-2 text-right font-display font-bold text-[#FFB547]">
                      ±{seg.uncertaintySpreadKmh} km/h
                    </td>
                    <td className="px-3 py-2 text-right text-[#B7CCD1]">
                      {seg.confidenceIntervalKmh
                        ? `${seg.confidenceIntervalKmh[0]}–${seg.confidenceIntervalKmh[1]} km/h`
                        : 'Unavailable'}
                    </td>
                    <td className="pl-3 py-2 text-right text-[#E2EEF0]">
                      {seg.evidenceCompletenessPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-[#03161D]/60 px-4 py-3 text-xs text-[#9BB3B9]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5DF2BC]" />
        <span>
          Uncertainties shown above reflect preliminary screening spread intervals from the
          demonstration corridor dataset and do not constitute formal empirical model validation.
        </span>
      </div>
    </div>
  );
}
