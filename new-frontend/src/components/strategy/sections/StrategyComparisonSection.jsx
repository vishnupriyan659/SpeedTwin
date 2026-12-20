import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Scale, Info, AlertTriangle, Lock } from 'lucide-react';
import {
  ALLOCATION_STRATEGIES,
  formatINR,
  formatINRCompact,
} from '../../../adapters/strategyAdapter.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';

export default function StrategyComparisonSection({ strategyData }) {
  const reducedMotion = useReducedMotionPref();
  const budget = useAppStore((s) => s.strategy.budget);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);

  const hasValidComparisons = Boolean(
    budget.backendOptimisation &&
      !budget.resultStale &&
      budget.backendOptimisation.baselineComparisons
  );

  const comparisonRows = ALLOCATION_STRATEGIES.map((st) => {
    const raw = hasValidComparisons
      ? budget.backendOptimisation.baselineComparisons?.[st.id] || null
      : null;
    const totalCostINR = typeof raw?.totalCostINR === 'number' ? raw.totalCostINR : null;
    const remainingBudgetINR =
      typeof raw?.remainingBudgetINR === 'number' ? raw.remainingBudgetINR : null;
    const benefit =
      typeof raw?.estimatedRelativeBenefit === 'number' ? raw.estimatedRelativeBenefit : null;
    const benefitPerTenLakh =
      benefit !== null && totalCostINR !== null && totalCostINR > 0
        ? Number(((benefit / totalCostINR) * 1_000_000).toFixed(2))
        : null;
    return {
      ...st,
      totalCostINR,
      remainingBudgetINR,
      interventionCount:
        typeof raw?.interventionCount === 'number' ? raw.interventionCount : null,
      coveredSegments: typeof raw?.coveredSegments === 'number' ? raw.coveredSegments : null,
      estimatedRelativeBenefit: benefit,
      benefitUncertaintyRange: raw?.benefitUncertaintyRange || null,
      benefitPerTenLakh,
    };
  });

  return (
    <div className="space-y-5">
      {/* Header & Methodological Guardrail */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#C2F75B]">
              <Scale className="h-4 w-4" />
              <span>Allocation Strategy Comparison</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5F5F3]">
              Comparing Four Resource Allocation Methodologies · {strategyData.corridor.code}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B8BBC0]">
              Evaluates how different allocation heuristics distribute limited rural highway funds (
              <strong className="text-[#F5F5F3] tabular-nums">
                {formatINRCompact(budget.budgetINR)}
              </strong>
              ) compared with the multiple-choice knapsack optimisation model.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setStrategyTab('budget')}
            className="st-interactive st-focus-ring rounded-xl border border-[#484A4E] bg-[#232426] px-3.5 py-2 text-xs font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/50 hover:text-[#C2F75B] cursor-pointer"
          >
            Adjust Budget ({formatINRCompact(budget.budgetINR)})
          </button>
        </div>

        {/* Strict Interpretation Guardrail */}
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FFB547]/40 bg-[#2E281C] px-3.5 py-2.5 text-xs text-[#F5F5F3]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
          <div className="text-[#E3E4E5]">
            <strong className="font-semibold text-[#FFE2B3]">
              Interpretation Discipline:
            </strong>{' '}
            Estimated relative benefit is a dimensionless comparative screening index—never
            interpret relative benefit units as lives saved, crash reductions, or monetary savings.
            No single allocation algorithm is automatically superior across all policy objectives
            (equity, immediate hotspot triage, or maximum coverage).
          </div>
        </div>
      </section>

      {/* Conditional Output: Live Backend Comparison Charts vs Honest Preview Mode State */}
      {hasValidComparisons ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 lg:col-span-6">
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Estimated Relative Benefit by Strategy
            </h3>
            <p className="mt-0.5 text-[11px] text-[#A1A5AC]">
              Model-computed comparative relative benefit units (dimensionless)
            </p>
            <div className="mt-3 h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%" debounce={50}>
                <BarChart data={comparisonRows} margin={{ top: 10, right: 12, left: -10, bottom: 4 }}>
                  <CartesianGrid
                    stroke="#393A3D"
                    strokeDasharray="3 4"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fill: '#A1A5AC', fontSize: 11 }}
                    axisLine={{ stroke: '#393A3D' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#A1A5AC', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#232426',
                      borderColor: '#484A4E',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#F5F5F3',
                    }}
                  />
                  <Bar
                    dataKey="estimatedRelativeBenefit"
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={!reducedMotion}
                    animationDuration={800}
                    animationEasing="ease-out"
                  >
                    {comparisonRows.map((entry) => (
                      <Cell key={entry.id} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 lg:col-span-6">
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              Budget Utilisation Comparison (₹ INR)
            </h3>
            <p className="mt-0.5 text-[11px] text-[#A1A5AC]">
              Allocated capital against {formatINR(budget.budgetINR)} ceiling
            </p>
            <div className="mt-3 h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%" debounce={50}>
                <BarChart data={comparisonRows} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid
                    stroke="#393A3D"
                    strokeDasharray="3 4"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fill: '#A1A5AC', fontSize: 11 }}
                    axisLine={{ stroke: '#393A3D' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatINRCompact(v)}
                    width={62}
                    tick={{ fill: '#A1A5AC', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(v) => [formatINR(Number(v)), 'Total Cost']}
                    contentStyle={{
                      backgroundColor: '#232426',
                      borderColor: '#484A4E',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#F5F5F3',
                    }}
                  />
                  <Bar
                    dataKey="totalCostINR"
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={!reducedMotion}
                    animationDuration={800}
                    animationEasing="ease-out"
                  >
                    {comparisonRows.map((entry) => (
                      <Cell key={entry.id} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#484A4E] bg-[#232426] text-[#FFB547]">
              <Lock className="h-5 w-5" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
                Automated budget optimisation is currently unavailable
              </h3>
              <p className="max-w-2xl text-xs leading-relaxed text-[#B8BBC0]">
                In demonstration mode, SpeedTwin documents the four allocation methods below without
                generating synthetic benefit bars, simulated costs, or artificial strategy winners.
                Comparative metrics and uncertainty ranges populate once the optimisation service is
                available.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Four Allocation Methodologies Side-by-Side Table & Explanation */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4">
        <div className="border-b border-[#393A3D] pb-3">
          <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
            Strategy Comparison Matrix
          </h3>
          <p className="text-[11px] text-[#A1A5AC]">
            Metrics display <span className="text-[#E3E4E5]">Unavailable</span> when automated
            optimisation results are absent (never defaulted to zero)
          </p>
        </div>

        <div className="mt-3 overflow-x-auto st-scroll">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[#393A3D] text-[11px] text-[#A1A5AC]">
                <th className="py-2 pr-3 font-semibold">Allocation Method</th>
                <th className="px-3 py-2 font-semibold text-right">Total Cost</th>
                <th className="px-3 py-2 font-semibold text-right">Remaining Funds</th>
                <th className="px-3 py-2 font-semibold text-right">Interventions</th>
                <th className="px-3 py-2 font-semibold text-right">Covered Segs</th>
                <th className="px-3 py-2 font-semibold text-right">Est. Relative Benefit</th>
                <th className="px-3 py-2 font-semibold text-right">Uncertainty Range</th>
                <th className="pl-3 py-2 font-semibold text-right">Benefit / ₹10L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#393A3D]">
              {comparisonRows.map((row) => (
                <tr key={row.id} className="hover:bg-[#323336]">
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <div>
                        <div className="font-display font-bold text-[#F5F5F3]">{row.label}</div>
                        <div className="text-[10px] text-[#A1A5AC]">{row.algorithmTag}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-[#E3E4E5]">
                    {formatINR(row.totalCostINR)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[#B8BBC0]">
                    {formatINR(row.remainingBudgetINR)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[#E3E4E5]">
                    {row.interventionCount ?? 'Unavailable'}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[#E3E4E5]">
                    {row.coveredSegments ?? 'Unavailable'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-display font-bold text-[#C2F75B]">
                    {row.estimatedRelativeBenefit ?? 'Unavailable'}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[#FFB547]">
                    {row.benefitUncertaintyRange
                      ? `${row.benefitUncertaintyRange[0]}–${row.benefitUncertaintyRange[1]}`
                      : 'Unavailable'}
                  </td>
                  <td className="pl-3 py-2.5 text-right text-[#B8BBC0]">
                    {row.benefitPerTenLakh ?? 'Unavailable'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Compact Methodological Reference Cards */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {ALLOCATION_STRATEGIES.map((st) => (
          <div
            key={st.id}
            className="st-interactive-card rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: st.color }}
                />
                <h4 className="font-display text-sm font-bold text-[#F5F5F3]">{st.label}</h4>
              </div>
              <span className="text-[10px] font-medium text-[#A1A5AC]">{st.algorithmTag}</span>
            </div>
            <p className="text-xs leading-relaxed text-[#E3E4E5]">{st.summary}</p>
            <p className="text-[11px] leading-relaxed text-[#A1A5AC]">
              <strong className="text-[#B8BBC0]">Planning trade-off:</strong> {st.tradeoff}
            </p>
          </div>
        ))}
      </section>

      <div className="flex items-start gap-2.5 rounded-xl border border-[#393A3D] bg-[#232426] px-4 py-3 text-[11px] text-[#B8BBC0]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2F75B]" />
        <span>
          A strategy is recommended only when a verified optimisation assessment matches an
          explicitly stated authority objective (such as total relative benefit, maximum segment
          reach, or immediate priority-segment triage).
        </span>
      </div>
    </div>
  );
}
