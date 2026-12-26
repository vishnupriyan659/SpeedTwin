import React, { useMemo, useState } from 'react';
import { AlertTriangle, Lock, X } from 'lucide-react';
import {
  BUDGET_PRESETS_INR,
  INTERVENTION_CATEGORY_MAP,
  OPTIMISATION_ALGORITHM_ID,
  computeManualDraftBudgetSummary,
  formatINR,
  formatINRCompact,
  validateBudgetINR,
  validateIndicativeCostINR,
  backendStrategyClient,
} from '../../../adapters/strategyAdapter.js';
import { AnimatedNumber } from '../../MotionPrimitives.jsx';
import { useAppStore } from '../../../store/useAppStore.js';
import { useStrategyStudio } from '../StrategyContext.jsx';
import {
  OptimiseBudgetButton,
  CompareAlignmentsButton,
  LocateMapButton,
  RemoveInterventionButton,
  HangingDetailTab,
  TreatmentObjectGlyph,
} from '../StrategyControls.jsx';

export default function BudgetOptimiserSection({ strategyData, corridorDrafts }) {
  const { locateOnMap, openDetailPanel, detailPanel } = useStrategyStudio();

  const budget = useAppStore((s) => s.strategy.budget);
  const highlightedCategoryId = useAppStore((s) => s.strategy.highlightedCategoryId);
  const setStrategyBudgetINR = useAppStore((s) => s.setStrategyBudgetINR);
  const setStrategyBudgetOptimisationState = useAppStore(
    (s) => s.setStrategyBudgetOptimisationState
  );
  const setStrategyHighlightedCategory = useAppStore((s) => s.setStrategyHighlightedCategory);
  const updateStrategyDraftItem = useAppStore((s) => s.updateStrategyDraftItem);
  const removeStrategyDraftIntervention = useAppStore((s) => s.removeStrategyDraftIntervention);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);

  const [customInput, setCustomInput] = useState(String(budget.budgetINR));
  const [inputError, setInputError] = useState('');
  const [costErrors, setCostErrors] = useState({});
  const [hoveredCatId, setHoveredCatId] = useState(null);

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
          'Automated budget optimisation is currently unavailable. Preview mode computes transparent totals from your manual draft cost assumptions only.',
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
  const maxCatINR = Math.max(
    1,
    ...manualSummary.categoryBreakdown.map((c) => c.allocatedINR || 0)
  );
  const hoveredCat = manualSummary.categoryBreakdown.find((c) => c.categoryId === hoveredCatId);

  const openCategorySheet = () => {
    openDetailPanel({
      id: 'budget-categories',
      wide: true,
      kicker: `${strategyData.corridor.code} · Capital Distribution`,
      title: 'Category Allocation Breakdown',
      subtitle: 'Click any category to highlight matching drafted corridor segments on the map',
      render: () => (
        <div className="space-y-4 tabular-nums">
          <div className="space-y-3">
            {manualSummary.categoryBreakdown.map((cat) => {
              const active = highlightedCategoryId === cat.categoryId;
              const widthPct = cat.allocatedINR > 0 ? Math.max(4, (cat.allocatedINR / maxCatINR) * 100) : 0;
              return (
                <button
                  key={cat.categoryId}
                  type="button"
                  onClick={() => {
                    setStrategyHighlightedCategory(active ? null : cat.categoryId);
                    locateOnMap(null, {
                      title: `Budget Map · ${cat.label}`,
                      note: `Highlighting ${cat.label} drafts on ${strategyData.corridor.code}`,
                    });
                  }}
                  className={`block w-full rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#452637] bg-[#FFF5F2]'
                      : 'border-[#E3A7AF]/75 bg-[#FFFDFB] hover:border-[#B83F59]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#452637]">
                      {cat.label}{' '}
                      <span className="font-normal text-[#9A687A]">({cat.count} drafts)</span>
                    </span>
                    <span className="font-mono font-bold text-[#B83F59]">
                      {cat.pricedCount > 0 ? formatINR(cat.allocatedINR) : 'Unpriced'}
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#F6E2E4]">
                    {widthPct > 0 && (
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${widthPct}%`, backgroundColor: cat.color }}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          {highlightedCategoryId && (
            <button
              type="button"
              onClick={() => setStrategyHighlightedCategory(null)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#B83F59] hover:underline cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Clear category map highlight</span>
            </button>
          )}
        </div>
      ),
    });
  };

  const openMethodSheet = () => {
    openDetailPanel({
      id: 'budget-method',
      kicker: `Model Contract · ${OPTIMISATION_ALGORITHM_ID}`,
      title: 'Optimisation Constraints & Scope',
      subtitle: 'Non-persistent capital evaluation (persistPlan: false)',
      render: () => (
        <div className="space-y-3 text-xs text-[#6E4458]">
          <p>
            <strong className="text-[#452637]">Multiple-Choice Knapsack (MCKP):</strong> Evaluates at
            most one compatible intervention package per corridor segment so total expenditure stays
            strictly within your configured INR envelope.
          </p>
          <p>
            <strong className="text-[#452637]">Non-Persistent Evaluation:</strong> Running
            optimisation never saves or approves a binding expenditure plan (`persistPlan: false`).
          </p>
          <p>
            <strong className="text-[#452637]">Preview Arithmetic Discipline:</strong> Without a
            connected backend, sums reflect only your explicitly entered ₹ INR draft assumptions—never
            fabricated costs or relative benefit scores.
          </p>
        </div>
      ),
    });
  };

  const utilRatio =
    budget.budgetINR > 0 && (hasValidBackendResult || manualSummary.hasAnyPricedItem)
      ? Math.min(100, (activeAllocatedINR / budget.budgetINR) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* 1. Unboxed Indian Rupee Budget Allocation Instrument */}
      <section className="space-y-5 border-b border-[#E3A7AF]/65 pb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#B83F59]">
              INDIAN RUPEE CAPITAL ALLOCATION · {strategyData.corridor.code}
            </div>
            <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#452637]">
              Budget Allocation Studio
            </h2>
            <p className="mt-0.5 text-xs text-[#6E4458]">
              Calibrate available corridor funds in ₹ INR. Adjusting the envelope updates manual
              totals immediately; automated knapsack optimisation runs only on explicit request.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CompareAlignmentsButton
              onClick={() => setStrategyTab('comparison')}
              label="Compare Strategies"
            />
            <OptimiseBudgetButton
              disabled={Boolean(inputError)}
              busy={budget.optimising}
              onClick={handleRunOptimisation}
              label="Run Optimisation"
            />
          </div>
        </div>

        {/* Calibrated Capital Allocation Ruler (Pure SVG/CSS — zero Recharts hover rectangles) */}
        <div className="rounded-2xl border border-[#E3A7AF] bg-[#FFFDFB] p-4 space-y-3 shadow-[0_8px_24px_rgba(69,38,55,0.05)]">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs tabular-nums">
            <div className="flex items-baseline gap-2">
              <span className="font-semibold text-[#452637]">Capital Allocation Ruler</span>
              {hoveredCat && (
                <span className="font-mono text-[11px] text-[#B83F59]">
                  {hoveredCat.label}: {formatINR(hoveredCat.allocatedINR)} ({hoveredCat.count})
                </span>
              )}
            </div>
            <span className="font-mono text-[11.5px] font-semibold text-[#452637]">
              {hasValidBackendResult || manualSummary.hasAnyPricedItem
                ? `${formatINRCompact(activeAllocatedINR)} / ${formatINRCompact(budget.budgetINR)}`
                : `No priced items · ${formatINRCompact(budget.budgetINR)} ceiling`}
            </span>
          </div>

          {/* Segmented Proportional Ruler Bar */}
          <div className="space-y-1">
            <div className="flex h-4 w-full overflow-hidden rounded-full border border-[#452637]/25 bg-[#F8E7E9]">
              {hasValidBackendResult ? (
                <div
                  className="h-full bg-[#B83F59] transition-all duration-300"
                  style={{ width: `${Math.max(2, utilRatio)}%` }}
                />
              ) : manualSummary.hasAnyPricedItem && budget.budgetINR > 0 ? (
                manualSummary.categoryBreakdown.map((cat) => {
                  if (!cat.allocatedINR || cat.allocatedINR <= 0) return null;
                  const denom = Math.max(budget.budgetINR, manualSummary.allocatedINR);
                  const w = Math.max(2.5, (cat.allocatedINR / denom) * 100);
                  const active = hoveredCatId === cat.categoryId || highlightedCategoryId === cat.categoryId;
                  return (
                    <button
                      key={cat.categoryId}
                      type="button"
                      onMouseEnter={() => setHoveredCatId(cat.categoryId)}
                      onMouseLeave={() => setHoveredCatId(null)}
                      onClick={() => {
                        setStrategyHighlightedCategory(
                          highlightedCategoryId === cat.categoryId ? null : cat.categoryId
                        );
                        locateOnMap(null, {
                          title: `Budget Map · ${cat.label}`,
                          note: `Showing ${cat.label} drafts on ${strategyData.corridor.code}`,
                        });
                      }}
                      aria-label={`${cat.label}: ${formatINR(cat.allocatedINR)}`}
                      style={{
                        width: `${w}%`,
                        backgroundColor: cat.color,
                        boxShadow: active ? 'inset 0 0 0 2px #F5D9A6' : 'none',
                      }}
                      className="h-full transition-all cursor-pointer"
                    />
                  );
                })
              ) : null}
            </div>
            {/* Calibrated ruler ticks */}
            <div className="flex justify-between font-mono text-[10px] text-[#9A687A] tabular-nums">
              <span>₹0</span>
              <span>{formatINRCompact(budget.budgetINR * 0.25)}</span>
              <span>{formatINRCompact(budget.budgetINR * 0.5)}</span>
              <span>{formatINRCompact(budget.budgetINR * 0.75)}</span>
              <span>{formatINRCompact(budget.budgetINR)}</span>
            </div>
          </div>

          {/* Presets + Slider + Exact Rupee Input */}
          <div className="grid grid-cols-1 gap-4 border-t border-[#E3A7AF]/55 pt-3.5 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {BUDGET_PRESETS_INR.map((p) => {
                  const active = budget.budgetINR === p.amount && !inputError;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => handlePresetClick(p.amount)}
                      className={`st-focus-ring rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        active
                          ? 'border-[#452637] bg-[#452637] text-[#FFFDFB]'
                          : 'border-[#E3A7AF] bg-[#FFF9F6] text-[#452637] hover:border-[#B83F59]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                min={0}
                max={sliderMax}
                step={100_000}
                value={Math.min(budget.budgetINR, sliderMax)}
                onChange={(e) => handleSliderChange(Number(e.target.value))}
                aria-label="Available corridor budget slider in INR"
                className="w-full accent-[#B83F59]"
              />
            </div>

            <div className="lg:col-span-5">
              <label className="block text-[11px] font-medium text-[#6E4458]">
                Exact Budget Envelope (₹0 – ₹500 crore)
              </label>
              <div className="mt-1 flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-[#6E4458]">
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
                    className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF9F6] py-2 pl-7 pr-3 font-mono text-xs font-bold text-[#452637] tabular-nums focus:border-[#B83F59] focus:outline-none"
                  />
                </div>
                <span className="shrink-0 font-mono text-xs font-bold text-[#B83F59] tabular-nums">
                  {!inputError ? formatINRCompact(budget.budgetINR) : 'Invalid'}
                </span>
              </div>
              {inputError && (
                <div className="mt-1 text-[11px] text-[#D12E47] flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  <span>{inputError}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Alerts */}
        {budget.resultStale && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#E8C47C] bg-[#FFF7E6] px-4 py-2.5 text-xs text-[#92400E]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Envelope updated:</strong> Click <strong>Run Optimisation</strong> to
              recalculate for {formatINRCompact(budget.budgetINR)}.
            </span>
          </div>
        )}

        {budget.error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#E8C47C] bg-[#FFF7E6] px-4 py-2.5 text-xs text-[#92400E]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{budget.error}</span>
          </div>
        )}

        {!hasValidBackendResult && manualSummary.isOverBudget && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#FF4D61]/45 bg-[#FFF0F2] px-4 py-2.5 text-xs text-[#D12E47]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Manual draft cost assumptions exceed available envelope by{' '}
              <strong className="font-mono tabular-nums">
                {formatINR(Math.abs(manualSummary.remainingBudgetINR))}
              </strong>
              .
            </span>
          </div>
        )}

        {/* Clean 4-Column Unboxed Financial Summary Strip */}
        <div className="grid grid-cols-2 gap-6 pt-1 sm:grid-cols-4 tabular-nums">
          <div>
            <div className="text-[11px] font-medium text-[#9A687A]">Available Envelope</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-[#452637]">
              <AnimatedNumber
                value={budget.budgetINR}
                formatter={(v) => formatINRCompact(Math.round(v))}
                duration={360}
              />
            </div>
            <div className="font-mono text-[10.5px] text-[#6E4458]">
              {formatINR(budget.budgetINR)}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-[#9A687A]">
              {hasValidBackendResult ? 'Optimised Spend' : 'Manual Draft Sum'}
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-[#B83F59]">
              {hasValidBackendResult || manualSummary.hasAnyPricedItem
                ? formatINRCompact(activeAllocatedINR)
                : 'Unpriced'}
            </div>
            <div className="text-[10.5px] text-[#6E4458]">
              {hasValidBackendResult
                ? `${activeInterventionCount} selected treatments`
                : `${manualSummary.pricedCount} priced · ${manualSummary.unpricedCount} unpriced`}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-[#9A687A]">Remaining Headroom</div>
            <div
              className={`mt-0.5 font-mono text-lg font-bold ${
                activeRemainingINR !== null && activeRemainingINR < 0
                  ? 'text-[#D12E47]'
                  : 'text-[#0E7A56]'
              }`}
            >
              {formatINRCompact(activeRemainingINR)}
            </div>
            <div className="text-[10.5px] text-[#6E4458]">
              {activeCoveredSegments} of {strategyData.segments.length} corridor segments
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-[#9A687A]">Modelled Relative Benefit</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-[#452637]">
              {hasValidBackendResult &&
              typeof budget.backendOptimisation.estimatedRelativeBenefit === 'number'
                ? `${budget.backendOptimisation.estimatedRelativeBenefit} pts`
                : 'Unavailable'}
            </div>
            <div className="text-[10.5px] text-[#6E4458]">
              {hasValidBackendResult && budget.backendOptimisation.benefitUncertaintyRange
                ? `Range ${budget.backendOptimisation.benefitUncertaintyRange[0]}–${budget.backendOptimisation.benefitUncertaintyRange[1]}`
                : 'Requires connected engine'}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Prioritised Allocation Ledger (Live Backend OR Transparent Manual Drafts) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-semibold text-[#452637]">
              {hasValidBackendResult
                ? 'Optimised Corridor Allocations'
                : 'Manual Draft Cost Assumptions (Not Optimised)'}
            </h3>
            <p className="text-xs text-[#6E4458]">
              {hasValidBackendResult
                ? 'Selected by Multiple-Choice Knapsack optimisation within your INR ceiling'
                : 'Enter indicative rupee costs for drafted measures. Totals are transparent sums only.'}
            </p>
          </div>
          {corridorDrafts.length === 0 && !hasValidBackendResult && (
            <button
              type="button"
              onClick={() => setStrategyTab('planner')}
              className="st-focus-ring rounded-xl border border-[#452637] bg-[#452637] px-3.5 py-1.5 text-xs font-semibold text-[#FFFDFB] hover:bg-[#5B3249] cursor-pointer"
            >
              Draft Treatments in Planner
            </button>
          )}
        </div>

        {hasValidBackendResult && Array.isArray(budget.backendOptimisation?.selectedAllocations) ? (
          budget.backendOptimisation.selectedAllocations.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6E4458]">
              No eligible interventions fit within {formatINRCompact(budget.budgetINR)} on{' '}
              {strategyData.corridor.code}. Increase the envelope to evaluate allocations.
            </div>
          ) : (
            <div className="overflow-x-auto st-scroll">
              <table className="w-full min-w-[700px] border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-[#E3A7AF]/75 text-[11px] text-[#9A687A]">
                    <th className="py-2 pr-3 font-semibold">Segment</th>
                    <th className="px-3 py-2 font-semibold">Treatment</th>
                    <th className="px-3 py-2 font-semibold">Category</th>
                    <th className="px-3 py-2 font-semibold text-right">Est. Cost (₹)</th>
                    <th className="pl-3 py-2 font-semibold text-right">Marginal Benefit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3A7AF]/50">
                  {budget.backendOptimisation.selectedAllocations.map((alloc, idx) => (
                    <tr key={`${alloc.segmentCode}-${alloc.treatmentId}-${idx}`}>
                      <td className="py-2.5 pr-3 font-sign font-bold text-[#452637]">
                        {alloc.segmentCode}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#452637]">
                        {alloc.treatmentName || alloc.treatmentId}
                      </td>
                      <td className="px-3 py-2.5 capitalize text-[#6E4458]">
                        {String(alloc.category || 'engineering').replace(/_/g, ' ')}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-[#B83F59]">
                        {formatINR(alloc.costINR ?? alloc.estimatedCostINR ?? 0)}
                      </td>
                      <td className="pl-3 py-2.5 text-right font-mono text-[#0E7A56]">
                        {alloc.marginalRelativeBenefit != null
                          ? `+${alloc.marginalRelativeBenefit}`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : corridorDrafts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E3A7AF] bg-[#FFFDFB] py-8 text-center text-xs text-[#6E4458]">
            No manual drafts added for {strategyData.corridor.code} yet. Install treatments in the
            Intervention Planner to test indicative rupee allocations here.
          </div>
        ) : (
          <div className="divide-y divide-[#E3A7AF]/55 border-y border-[#E3A7AF]/65 tabular-nums">
            {corridorDrafts.map((item) => {
              const cat = INTERVENTION_CATEGORY_MAP[item.categoryId];
              const rowErr = costErrors[item.draftId];
              return (
                <div
                  key={item.draftId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <TreatmentObjectGlyph
                      conceptId={item.conceptId}
                      categoryId={item.categoryId}
                      size={28}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-sign text-xs font-bold text-[#B83F59]">
                          SEG {item.segmentNumber}
                        </span>
                        <span className="font-semibold text-[#452637] truncate">{item.title}</span>
                      </div>
                      <div className="text-[11px] text-[#6E4458]">
                        {cat?.label} · {item.startKm.toFixed(2)}–{item.endKm.toFixed(2)} km
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <div>
                      <div className="flex items-center gap-1">
                        <span className="font-mono text-[#6E4458]">₹</span>
                        <input
                          type="number"
                          min={0}
                          step={50_000}
                          value={item.indicativeCostINR ?? ''}
                          onChange={(e) => {
                            const check = validateIndicativeCostINR(e.target.value);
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
                          aria-label={`Indicative cost for ${item.title} on Segment ${item.segmentNumber}`}
                          className="w-32 rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] px-2.5 py-1 font-mono text-xs font-semibold text-[#452637] placeholder:text-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                        />
                      </div>
                      {rowErr && <div className="mt-0.5 text-[10px] text-[#D12E47]">{rowErr}</div>}
                    </div>

                    <LocateMapButton
                      compact
                      label="Locate"
                      onClick={() => locateOnMap(item.segmentId)}
                    />
                    <RemoveInterventionButton
                      onClick={() => removeStrategyDraftIntervention(item.draftId)}
                      ariaLabel={`Remove ${item.title}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Bottom Hanging Engineering Rail */}
      <section className="border-t border-[#E3A7AF]/65 pt-0">
        <div className="flex flex-wrap items-start gap-2.5">
          <HangingDetailTab
            label="Category Breakdown"
            value={`${manualSummary.pricedCount} priced`}
            active={detailPanel?.id === 'budget-categories'}
            onClick={openCategorySheet}
          />
          <HangingDetailTab
            label="Optimisation Constraints"
            value="MCKP"
            active={detailPanel?.id === 'budget-method'}
            onClick={openMethodSheet}
          />
        </div>
      </section>
    </div>
  );
}
