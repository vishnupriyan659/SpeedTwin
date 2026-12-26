import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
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
import {
  IndianRupee,
  Play,
  AlertTriangle,
  Info,
  Lock,
  MapPin,
  Trash2,
  X,
} from 'lucide-react';
import {
  BUDGET_PRESETS_INR,
  INTERVENTION_CATEGORY_MAP,
  computeManualDraftBudgetSummary,
  formatINR,
  formatINRCompact,
  validateBudgetINR,
  validateIndicativeCostINR,
  backendStrategyClient,
} from '../../../adapters/strategyAdapter.js';
import { MOTION_EASE } from '../../../motion/motionTokens.js';
import { AnimatedNumber, useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import StrategyCorridorMap from '../StrategyCorridorMap.jsx';
import CategoryIcon from '../CategoryIcon.jsx';

export default function BudgetOptimiserSection({ strategyData, corridorDrafts }) {
  const reducedMotion = useReducedMotionPref();
  const budget = useAppStore((s) => s.strategy.budget);
  const highlightedCategoryId = useAppStore((s) => s.strategy.highlightedCategoryId);
  const setStrategyBudgetINR = useAppStore((s) => s.setStrategyBudgetINR);
  const setStrategyBudgetOptimisationState = useAppStore(
    (s) => s.setStrategyBudgetOptimisationState
  );
  const setStrategyHighlightedCategory = useAppStore((s) => s.setStrategyHighlightedCategory);
  const updateStrategyDraftItem = useAppStore((s) => s.updateStrategyDraftItem);
  const removeStrategyDraftIntervention = useAppStore((s) => s.removeStrategyDraftIntervention);
  const focusStrategyMapSegment = useAppStore((s) => s.focusStrategyMapSegment);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);

  const [customInput, setCustomInput] = useState(String(budget.budgetINR));
  const [inputError, setInputError] = useState('');
  const [costErrors, setCostErrors] = useState({});

  const manualSummary = useMemo(
    () => computeManualDraftBudgetSummary(corridorDrafts, budget.budgetINR),
    [corridorDrafts, budget.budgetINR]
  );

  const hasValidBackendResult = Boolean(budget.backendOptimisation && !budget.resultStale);
  const activeAllocatedINR = hasValidBackendResult
    ? budget.backendOptimisation.totalCostINR
    : manualSummary.allocatedINR;
  const activeRemainingINR = hasValidBackendResult
    ? budget.backendOptimisation.remainingBudgetINR
    : manualSummary.remainingBudgetINR;
  const activeInterventionCount = hasValidBackendResult
    ? (budget.backendOptimisation.selectedAllocations || []).length
    : manualSummary.interventionCount;
  const activeCoveredSegments = hasValidBackendResult
    ? new Set((budget.backendOptimisation.selectedAllocations || []).map((a) => a.segmentId)).size
    : manualSummary.coveredSegmentCount;

  const handlePresetClick = (amount) => {
    setInputError('');
    setCustomInput(String(amount));
    setStrategyBudgetINR(amount);
  };

  const handleSliderChange = (val) => {
    setInputError('');
    setCustomInput(String(val));
    // Never auto-submits optimisation while moving slider; only updates local budget & invalidates stale results
    setStrategyBudgetINR(val);
  };

  const handleCustomInputChange = (raw) => {
    setCustomInput(raw);
    const check = validateBudgetINR(raw);
    if (!check.valid) {
      setInputError(check.error);
      return;
    }
    setInputError('');
    setStrategyBudgetINR(check.value);
  };

  const handleRunOptimisation = async () => {
    const check = validateBudgetINR(customInput);
    if (!check.valid) {
      setInputError(check.error);
      return;
    }
    if (!strategyData.backendConfigured) {
      setStrategyBudgetOptimisationState({
        optimising: false,
        error:
          'Automated budget optimisation is currently unavailable. Demonstration mode calculates transparent totals from your manual draft cost assumptions only.',
      });
      return;
    }

    setStrategyBudgetOptimisationState({ optimising: true, error: null });
    const res = await backendStrategyClient.optimiseBudget({
      corridorId: strategyData.corridor.id,
      budgetINR: check.value,
    });
    if (!res.ok) {
      setStrategyBudgetOptimisationState({ optimising: false, error: res.error });
      return;
    }
    setStrategyBudgetOptimisationState({
      optimising: false,
      backendOptimisation: res.data,
      resultStale: false,
      error: null,
    });
  };

  const sliderMax = Math.max(20_000_000, Math.min(budget.budgetINR, 100_000_000));

  return (
    <div className="space-y-5">
      {/* 1. Interactive Indian Currency Budget Control Bar */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#5DF2BC]">
              <IndianRupee className="h-3.5 w-3.5" />
              <span>Rural Road Safety Financial Planning</span>
            </div>
            <h2 className="mt-0.5 font-display text-lg font-extrabold text-[#F5FAFA]">
              Budget Allocation & Optimisation · {strategyData.corridor.code}
            </h2>
            <p className="text-xs text-[#9BB3B9]">
              Adjust available capital budget in INR. Moving the slider updates local draft totals
              only; automated optimisation runs exclusively on explicit request without saving an
              approved plan.
            </p>
          </div>

          <button
            type="button"
            disabled={Boolean(inputError) || budget.optimising}
            onClick={handleRunOptimisation}
            className="st-interactive st-focus-ring inline-flex items-center gap-2 rounded-xl bg-[#5DF2BC] px-4 py-2.5 font-display text-xs font-bold text-[#031B23] hover:bg-[#7af7ca] disabled:opacity-40 cursor-pointer shadow-[0_6px_18px_rgba(93,242,188,0.2)]"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{budget.optimising ? 'Optimising…' : 'Run Optimisation'}</span>
          </button>
        </div>

        {/* Presets + Slider + Exact Custom Input */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-end">
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {BUDGET_PRESETS_INR.map((p) => {
                const active = budget.budgetINR === p.amount && !inputError;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => handlePresetClick(p.amount)}
                    className={`st-interactive st-focus-ring rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums cursor-pointer ${
                      active
                        ? 'border-[#5DF2BC]/60 bg-[#5DF2BC]/14 text-[#5DF2BC]'
                        : 'border-white/10 bg-[#03161D] text-[#CFE0E4] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] tabular-nums text-[#9BB3B9]">
                <span>Quick slider (₹0 – {formatINRCompact(sliderMax)})</span>
                <span className="font-display font-bold text-[#F5FAFA]">
                  {formatINRCompact(budget.budgetINR)} ({formatINR(budget.budgetINR)})
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={sliderMax}
                step={100_000}
                value={Math.min(budget.budgetINR, sliderMax)}
                onChange={(e) => handleSliderChange(Number(e.target.value))}
                aria-label="Available corridor budget slider in INR"
                className="w-full accent-[#5DF2BC]"
              />
            </div>
          </div>

          <div className="lg:col-span-5">
            <label className="block text-[11px] font-medium text-[#B7CCD1]">
              Custom budget in ₹ INR (0 to ₹500 crore)
            </label>
            <div className="mt-1 flex items-center gap-2">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#8FA8AE]">
                  ₹
                </span>
                <input
                  type="number"
                  min={0}
                  max={5_000_000_000}
                  step={50_000}
                  value={customInput}
                  onChange={(e) => handleCustomInputChange(e.target.value)}
                  aria-label="Custom budget amount in INR"
                  className="w-full rounded-xl border border-white/14 bg-[#03161D] py-2 pl-7 pr-3 text-xs font-bold text-[#F5FAFA] tabular-nums focus:border-[#5DF2BC] focus:outline-none"
                />
              </div>
              <span className="shrink-0 text-xs font-semibold text-[#5DF2BC] tabular-nums">
                {!inputError ? formatINRCompact(budget.budgetINR) : 'Invalid'}
              </span>
            </div>
            {inputError && (
              <div className="mt-1 text-[11px] text-[#FF8C97] flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span>{inputError}</span>
              </div>
            )}
          </div>
        </div>

        {/* Stale Result / Backend Requirement / Over-Budget Banners */}
        <AnimatePresence>
          {budget.resultStale && (
            <motion.div
              key="budget-stale"
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.gentle }}
              className="flex items-start gap-2.5 rounded-xl border border-[#FFB547]/40 bg-[#FFB547]/12 px-3.5 py-2.5 text-xs text-[#FFE0A6]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
              <span>
                <strong>Budget changed:</strong> Previous optimisation results have been invalidated.
                Click <strong>Run Optimisation</strong> to recalculate for{' '}
                {formatINRCompact(budget.budgetINR)}.
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {budget.error && (
            <motion.div
              key="budget-error"
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.gentle }}
              className="flex items-start gap-2.5 rounded-xl border border-[#FFB547]/35 bg-[#FFB547]/10 px-3.5 py-2.5 text-xs text-[#FFE0A6]"
            >
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
              <span>{budget.error}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {!hasValidBackendResult && manualSummary.isOverBudget && (
            <motion.div
              key="budget-over"
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.gentle }}
              className="flex items-start gap-2.5 rounded-xl border border-[#FF4D61]/40 bg-[#FF4D61]/12 px-3.5 py-2.5 text-xs text-[#FFB3BC]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF6B7A]" />
              <span>
                Manual planning assumptions exceed available budget by{' '}
                <strong className="tabular-nums">
                  {formatINR(Math.abs(manualSummary.remainingBudgetINR))}
                </strong>
                . Adjust indicative costs, remove drafts, or increase available budget.
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* 2. Key Financial & Allocation Metrics Strip */}
      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4 lg:grid-cols-7 tabular-nums">
        {[
          {
            label: 'Available Budget',
            numeric: budget.budgetINR,
            formatter: (v) => formatINRCompact(Math.round(v)),
            value: formatINRCompact(budget.budgetINR),
            sub: formatINR(budget.budgetINR),
            accent: 'text-[#F5FAFA]',
          },
          {
            label: hasValidBackendResult ? 'Optimised Cost' : 'Draft Sum (Manual)',
            numeric:
              hasValidBackendResult || manualSummary.hasAnyPricedItem ? activeAllocatedINR : null,
            formatter: (v) => formatINRCompact(Math.round(v)),
            value:
              hasValidBackendResult || manualSummary.hasAnyPricedItem
                ? formatINRCompact(activeAllocatedINR)
                : 'Unpriced',
            sub:
              hasValidBackendResult || manualSummary.hasAnyPricedItem
                ? formatINR(activeAllocatedINR)
                : `${manualSummary.unpricedCount} unpriced drafts`,
            accent: 'text-[#38BDF8]',
          },
          {
            label: 'Remaining Budget',
            numeric: activeRemainingINR,
            formatter: (v) => formatINRCompact(Math.round(v)),
            value: formatINRCompact(activeRemainingINR),
            sub:
              manualSummary.utilisationPct !== null && !hasValidBackendResult
                ? `${manualSummary.utilisationPct}% draft utilisation`
                : 'Budget headroom',
            accent:
              activeRemainingINR !== null && activeRemainingINR < 0
                ? 'text-[#FF6B7A]'
                : 'text-[#5DF2BC]',
          },
          {
            label: 'Interventions',
            numeric: activeInterventionCount,
            value: String(activeInterventionCount),
            sub: hasValidBackendResult
              ? 'Optimised allocation'
              : `${manualSummary.pricedCount} priced · ${manualSummary.unpricedCount} unpriced`,
            accent: 'text-[#F5FAFA]',
          },
          {
            label: 'Covered Segments',
            numeric: activeCoveredSegments,
            value: String(activeCoveredSegments),
            sub: `of ${strategyData.segments.length} corridor segs`,
            accent: 'text-[#F5FAFA]',
          },
          {
            label: 'Est. Relative Benefit',
            numeric: null,
            value:
              hasValidBackendResult &&
              typeof budget.backendOptimisation.estimatedRelativeBenefit === 'number'
                ? `${budget.backendOptimisation.estimatedRelativeBenefit} pts`
                : 'Unavailable',
            sub: hasValidBackendResult ? 'Optimisation model' : 'Automated engine unavailable',
            accent: hasValidBackendResult ? 'text-[#5DF2BC]' : 'text-[#7D989F]',
          },
          {
            label: 'Benefit Uncertainty',
            numeric: null,
            value:
              hasValidBackendResult && budget.backendOptimisation.benefitUncertaintyRange
                ? `${budget.backendOptimisation.benefitUncertaintyRange[0]}–${budget.backendOptimisation.benefitUncertaintyRange[1]}`
                : 'Unavailable',
            sub: 'Relative units only',
            accent: hasValidBackendResult ? 'text-[#FFB547]' : 'text-[#7D989F]',
          },
        ].map((kpi, idx) => (
          <motion.div
            key={kpi.label}
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: 0.36, delay: idx * 0.035, ease: MOTION_EASE.gentle }
            }
            className="flex flex-col justify-between bg-[#05202A] px-3.5 py-3"
          >
            <div className="text-[10.5px] font-medium text-[#8FA8AE]">{kpi.label}</div>
            <div className={`mt-1 font-display text-base font-extrabold ${kpi.accent}`}>
              {typeof kpi.numeric === 'number' && Number.isFinite(kpi.numeric) ? (
                <AnimatedNumber
                  value={kpi.numeric}
                  formatter={kpi.formatter}
                  animateOnMount
                  duration={420}
                />
              ) : (
                kpi.value
              )}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-[#7D989F]">{kpi.sub}</div>
          </motion.div>
        ))}
      </section>

      {/* 3. Geographically Coordinated Map + Category-Wise Budget Distribution */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <StrategyCorridorMap
            strategyData={strategyData}
            corridorDrafts={corridorDrafts}
            heightClass="h-[340px] sm:h-[380px]"
            title="Allocated & Drafted Interventions Map"
          />
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-4 xl:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                  Category-Wise Allocation Breakdown
                </h3>
                <p className="mt-0.5 text-[11px] text-[#8FA8AE]">
                  Click any category bar or row to highlight its segments on the corridor map
                </p>
              </div>
              {highlightedCategoryId && (
                <button
                  type="button"
                  onClick={() => setStrategyHighlightedCategory(null)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#5DF2BC]/40 bg-[#5DF2BC]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#5DF2BC] cursor-pointer"
                >
                  <span>Clear</span>
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="mt-3 h-[195px] w-full">
              {manualSummary.hasAnyPricedItem ? (
                <ResponsiveContainer width="100%" height="100%" debounce={50}>
                  <BarChart
                    data={manualSummary.categoryBreakdown}
                    margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid
                      stroke="rgba(214,230,234,0.08)"
                      strokeDasharray="3 4"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="shortLabel"
                      tick={{ fill: '#9BB3B9', fontSize: 10.5 }}
                      axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatINRCompact(v)}
                      width={62}
                      tick={{ fill: '#9BB3B9', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val) => [formatINR(Number(val)), 'Manual indicative sum']}
                      cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                      contentStyle={{
                        backgroundColor: '#031A22',
                        borderColor: 'rgba(255,255,255,0.14)',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#F5FAFA',
                      }}
                    />
                    <Bar
                      dataKey="allocatedINR"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={!reducedMotion}
                      animationDuration={780}
                      animationEasing="ease-out"
                      onClick={(entry) =>
                        entry?.categoryId && setStrategyHighlightedCategory(entry.categoryId)
                      }
                      className="cursor-pointer"
                    >
                      {manualSummary.categoryBreakdown.map((c) => {
                        const dimmed =
                          highlightedCategoryId && highlightedCategoryId !== c.categoryId;
                        return (
                          <Cell
                            key={c.categoryId}
                            fill={c.color}
                            fillOpacity={dimmed ? 0.28 : 0.95}
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-white/12 bg-[#03161D]/55 px-4 text-center text-xs text-[#8FA8AE]">
                  <div>Enter indicative cost assumptions below or draft interventions in Planner</div>
                  <div className="mt-1 text-[10.5px] text-[#6B868E]">
                    Category distribution reflects pure arithmetic over entered assumptions.
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Category Rows */}
            <div className="mt-3 space-y-1.5 tabular-nums">
              {manualSummary.categoryBreakdown.map((c) => {
                const active = highlightedCategoryId === c.categoryId;
                return (
                  <button
                    key={c.categoryId}
                    type="button"
                    onClick={() => setStrategyHighlightedCategory(c.categoryId)}
                    className={`st-interactive flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                      active
                        ? 'border-[#5DF2BC]/60 bg-[#0D3947]'
                        : 'border-white/6 bg-[#03161D]/70 hover:border-white/18'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-[#E2EEF0]">
                      <span style={{ color: c.color }}>
                        <CategoryIcon categoryId={c.categoryId} className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-medium">{c.label}</span>
                      <span className="text-[10.5px] text-[#8FA8AE]">({c.count})</span>
                    </span>
                    <span className="font-display font-bold text-[#F5FAFA]">
                      {c.pricedCount > 0 ? formatINRCompact(c.allocatedINR) : 'Unpriced'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Manual Planning Assumptions Table (Transparent Arithmetic — Explicitly Not Optimised) */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              {hasValidBackendResult
                ? 'Optimised Allocations'
                : 'Manual Draft Planning Assumptions (Not Optimised)'}
            </h3>
            <p className="text-[11px] text-[#8FA8AE]">
              {hasValidBackendResult
                ? 'Generated by the corridor budget optimisation model'
                : 'Enter indicative rupee assumptions for drafted interventions. Totals are simple draft sums—not automated optimisation outputs.'}
            </p>
          </div>
          {corridorDrafts.length === 0 && (
            <button
              type="button"
              onClick={() => setStrategyTab('planner')}
              className="st-interactive rounded-lg border border-[#5DF2BC]/40 bg-[#5DF2BC]/12 px-3 py-1 text-xs font-semibold text-[#5DF2BC] hover:bg-[#5DF2BC]/20 cursor-pointer"
            >
              Draft Interventions in Planner
            </button>
          )}
        </div>

        {hasValidBackendResult && Array.isArray(budget.backendOptimisation?.selectedAllocations) ? (
          budget.backendOptimisation.selectedAllocations.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#8FA8AE]">
              No eligible interventions fit within the selected budget ({formatINRCompact(budget.budgetINR)}) on{' '}
              {strategyData.corridor.code}. Increase the budget ceiling to evaluate allocations.
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto st-scroll">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/8 text-[11px] text-[#8FA8AE]">
                    <th className="py-2 pr-3 font-semibold">Segment</th>
                    <th className="px-3 py-2 font-semibold">Category</th>
                    <th className="px-3 py-2 font-semibold">Optimised Treatment</th>
                    <th className="px-3 py-2 font-semibold">Estimated Cost (₹ INR)</th>
                    <th className="px-3 py-2 font-semibold">Marginal Benefit</th>
                    <th className="pl-3 py-2 font-semibold">Assumption Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {budget.backendOptimisation.selectedAllocations.map((alloc, idx) => (
                    <tr key={`${alloc.segmentCode}-${alloc.treatmentId}-${idx}`} className="hover:bg-white/[0.025]">
                      <td className="py-2.5 pr-3 font-display font-bold text-[#F5FAFA]">
                        {alloc.segmentCode}
                      </td>
                      <td className="px-3 py-2.5 text-[#CFE0E4] capitalize">
                        {String(alloc.category || 'engineering').replace(/_/g, ' ')}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#E2EEF0]">
                        {alloc.treatmentName || alloc.treatmentId}
                      </td>
                      <td className="px-3 py-2.5 font-display font-bold text-[#5DF2BC]">
                        {formatINR(alloc.costINR ?? alloc.estimatedCostINR ?? 0)}
                      </td>
                      <td className="px-3 py-2.5 text-[#7DD3FC]">
                        {alloc.marginalRelativeBenefit != null ? `+${alloc.marginalRelativeBenefit}` : '—'}
                      </td>
                      <td className="pl-3 py-2.5 text-[11px] text-[#9BB3B9]">
                        {alloc.assumptionStatus || 'Indicative engineering estimate'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : corridorDrafts.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#8FA8AE]">
            No manual intervention drafts created for {strategyData.corridor.code} yet. Draft
            interventions on priority segments in the Intervention Planner to test indicative manual
            budget allocations.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto st-scroll">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-white/8 text-[11px] text-[#8FA8AE]">
                  <th className="py-2 pr-3 font-semibold">Segment</th>
                  <th className="px-3 py-2 font-semibold">Category</th>
                  <th className="px-3 py-2 font-semibold">Proposed Measure</th>
                  <th className="px-3 py-2 font-semibold">Indicative Cost (₹ INR Assumption)</th>
                  <th className="px-3 py-2 font-semibold">Estimated Benefit</th>
                  <th className="px-3 py-2 font-semibold">Assumption Status</th>
                  <th className="pl-3 py-2 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {corridorDrafts.map((item) => {
                  const cat = INTERVENTION_CATEGORY_MAP[item.categoryId];
                  const rowErr = costErrors[item.draftId];
                  return (
                    <tr key={item.draftId} className="hover:bg-white/[0.025]">
                      <td className="py-2.5 pr-3">
                        <div className="font-display font-bold text-[#F5FAFA]">
                          Seg {item.segmentNumber}
                        </div>
                        <div className="text-[10.5px] text-[#8FA8AE]">
                          {item.startKm.toFixed(2)}–{item.endKm.toFixed(2)} km
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: cat?.color }}>
                          <CategoryIcon categoryId={item.categoryId} className="h-3.5 w-3.5" />
                          <span>{cat?.shortLabel}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#E2EEF0]">{item.title}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[#8FA8AE]">₹</span>
                          <input
                            type="number"
                            min={0}
                            step={50_000}
                            value={item.indicativeCostINR ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const check = validateIndicativeCostINR(raw);
                              if (!check.valid) {
                                setCostErrors((prev) => ({ ...prev, [item.draftId]: check.error }));
                                return;
                              }
                              setCostErrors((prev) => {
                                const next = { ...prev };
                                delete next[item.draftId];
                                return next;
                              });
                              updateStrategyDraftItem(item.draftId, {
                                indicativeCostINR: check.value,
                              });
                            }}
                            placeholder="Unpriced"
                            aria-label={`Indicative cost in INR for ${item.title} on Segment ${item.segmentNumber}`}
                            className="w-32 rounded-lg border border-white/14 bg-[#03161D] px-2 py-1 text-xs font-semibold text-[#F5FAFA] placeholder:text-[#6B868E] focus:border-[#5DF2BC] focus:outline-none"
                          />
                        </div>
                        {rowErr && <div className="mt-0.5 text-[10px] text-[#FF8C97]">{rowErr}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-[#7D989F]">Unavailable</td>
                      <td className="px-3 py-2.5 text-[11px] text-[#9BB3B9]">
                        User planning assumption
                      </td>
                      <td className="pl-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => focusStrategyMapSegment(item.segmentId)}
                            title="Locate on map"
                            className="st-interactive rounded-lg border border-white/10 p-1.5 text-[#CFE0E4] hover:border-[#5DF2BC]/45 hover:text-[#5DF2BC] cursor-pointer"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStrategyDraftIntervention(item.draftId)}
                            title="Remove draft"
                            className="st-interactive rounded-lg border border-white/10 p-1.5 text-[#9BB3B9] hover:border-[#FF6B7A]/50 hover:text-[#FF8C97] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-[#03161D]/65 px-4 py-3 text-[11px] text-[#9BB3B9]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5DF2BC]" />
        <span>
          Evaluation runs are non-persistent drafts; formally committing an intervention plan
          requires explicit confirmation and authorised engineering review.
        </span>
      </div>
    </div>
  );
}
