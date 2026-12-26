import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Lock } from 'lucide-react';
import {
  ALLOCATION_STRATEGIES,
  formatINR,
  formatINRCompact,
} from '../../../adapters/strategyAdapter.js';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useStrategyStudio } from '../StrategyContext.jsx';
import { OptimiseBudgetButton, HangingDetailTab } from '../StrategyControls.jsx';

const OBJECTIVE_LENSES = [
  { id: 'benefit', label: 'Total Relative Benefit' },
  { id: 'coverage', label: 'Broadest Segment Coverage' },
  { id: 'cost', label: 'Lowest Expenditure' },
  { id: 'hotspots', label: 'Priority Hotspot Triage' },
];

/**
 * Miniature highway footprint glyph illustrating how each strategy distributes funds along a corridor
 */
function StrategyFootprintSvg({ strategyId, color }) {
  // Purely conceptual pattern distinguishing allocation philosophy (concentrated vs spread vs balanced)
  const bars =
    strategyId === 'highestRiskFirst'
      ? [0.95, 0.85, 0.15, 0.1, 0.1, 0.1, 0.1]
      : strategyId === 'lowestCostFirst'
        ? [0.38, 0.36, 0.4, 0.35, 0.38, 0.36, 0.35]
        : strategyId === 'greedyBenefitPerCost'
          ? [0.75, 0.6, 0.55, 0.45, 0.25, 0.12, 0.1]
          : [0.85, 0.65, 0.55, 0.5, 0.45, 0.35, 0.2];

  return (
    <svg width="86" height="22" viewBox="0 0 86 22" fill="none" aria-hidden="true" className="shrink-0">
      <line x1="2" y1="19" x2="84" y2="19" stroke="#E3A7AF" strokeWidth="1.2" />
      {bars.map((h, i) => {
        const bh = Math.max(2.5, h * 15);
        return (
          <rect
            key={i}
            x={4 + i * 11.5}
            y={18 - bh}
            width="8"
            height={bh}
            rx="1.5"
            fill={h > 0.2 ? color : '#F2DADD'}
          />
        );
      })}
    </svg>
  );
}

export default function StrategyComparisonSection({ strategyData }) {
  const { openDetailPanel, detailPanel } = useStrategyStudio();
  const budget = useAppStore((s) => s.strategy.budget);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);
  const [objectiveLens, setObjectiveLens] = useState('benefit');
  const [hoveredRowId, setHoveredRowId] = useState(null);
  const [phase6BudgetComp, setPhase6BudgetComp] = useState(null);

  useEffect(() => {
    if (!isBackendConfigured() || !isValidMongoObjectId(strategyData.corridor?.id)) {
      setPhase6BudgetComp(null);
      return undefined;
    }
    let active = true;
    speedtwinApi.digitalTwinPhase6
      .budgetCompare({
        corridorId: strategyData.corridor.id,
        budgetINR: budget.budgetINR || 2_500_000,
      })
      .then((res) => {
        if (active && res.ok && res.data?.strategies) {
          setPhase6BudgetComp(res.data);
        }
      });
    return () => {
      active = false;
    };
  }, [strategyData.corridor?.id, budget.budgetINR]);

  const hasValidComparisons = Boolean(
    budget.backendOptimisation &&
      !budget.resultStale &&
      budget.backendOptimisation.baselineComparisons
  );

  const comparisonRows = useMemo(
    () =>
      ALLOCATION_STRATEGIES.map((st) => {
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
          coveredSegments:
            typeof raw?.segmentsCovered === 'number'
              ? raw.segmentsCovered
              : typeof raw?.coveredSegments === 'number'
                ? raw.coveredSegments
                : null,
          estimatedRelativeBenefit: benefit,
          benefitUncertaintyRange: raw?.benefitUncertaintyRange || null,
          benefitPerTenLakh,
        };
      }),
    [hasValidComparisons, budget.backendOptimisation]
  );

  // Subtle objective alignment marker ONLY when verified backend results exist
  const alignedStrategyId = useMemo(() => {
    if (!hasValidComparisons) return null;
    if (objectiveLens === 'hotspots') return 'highestRiskFirst';
    const valid = comparisonRows.filter((r) => r.totalCostINR !== null);
    if (valid.length === 0) return null;
    if (objectiveLens === 'benefit') {
      return [...valid].sort(
        (a, b) => (b.estimatedRelativeBenefit ?? -1) - (a.estimatedRelativeBenefit ?? -1)
      )[0]?.id;
    }
    if (objectiveLens === 'coverage') {
      return [...valid].sort((a, b) => (b.coveredSegments ?? -1) - (a.coveredSegments ?? -1))[0]?.id;
    }
    if (objectiveLens === 'cost') {
      return [...valid].sort((a, b) => (a.totalCostINR ?? Infinity) - (b.totalCostINR ?? Infinity))[0]
        ?.id;
    }
    return null;
  }, [hasValidComparisons, comparisonRows, objectiveLens]);

  const maxBenefit = Math.max(
    1,
    ...comparisonRows.map((r) => r.estimatedRelativeBenefit ?? 0)
  );
  const maxCost = Math.max(
    budget.budgetINR || 1,
    ...comparisonRows.map((r) => r.totalCostINR ?? 0)
  );

  const openTradeoffsSheet = () => {
    openDetailPanel({
      id: 'comp-tradeoffs',
      wide: true,
      kicker: 'Methodological Reference',
      title: 'Allocation Algorithm Trade-offs & Assumptions',
      subtitle: 'Four distinct corridor capital allocation philosophies',
      render: () => (
        <div className="divide-y divide-[#E3A7AF]/60">
          {phase6BudgetComp?.strategies && (
            <div className="pb-3.5 space-y-2 text-xs">
              <div className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#B83F59]">
                Phase 6 Uncertainty-Aware Strategy Comparison ({formatINRCompact(budget.budgetINR)})
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 font-mono text-[11px] tabular-nums">
                {Object.entries(phase6BudgetComp.strategies).map(([k, st]) => (
                  <div key={k} className="rounded-lg border border-[#E3A7AF]/70 bg-[#FFF9F6] p-2">
                    <div className="font-sans font-semibold text-[#452637]">{st.label || k}</div>
                    <div className="text-[#6E4458]">
                      Expected: {st.expectedMeasurableIndex ?? '—'} · Lower 95% CI: {st.conservativeLowerBoundIndex ?? '—'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {ALLOCATION_STRATEGIES.map((st) => (
            <div key={st.id} className="py-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-serif text-sm font-semibold text-[#452637]">{st.label}</span>
                <span className="font-mono text-[10.5px] text-[#9A687A]">{st.algorithmTag}</span>
              </div>
              <p className="text-xs text-[#452637]">{st.summary}</p>
              <p className="text-[11px] text-[#6E4458]">
                <strong>Trade-off:</strong> {st.tradeoff}
              </p>
            </div>
          ))}
        </div>
      ),
    });
  };

  const openDisciplineSheet = () => {
    openDetailPanel({
      id: 'comp-discipline',
      kicker: 'Scientific Guardrail',
      title: 'Interpretation Discipline & Policy Objectives',
      subtitle: 'Why no single allocation heuristic wins universally',
      render: () => (
        <div className="space-y-3 text-xs text-[#6E4458]">
          <p>
            Estimated relative benefit is a dimensionless comparative screening index—never
            interpret relative benefit units as lives saved, crash reductions, or monetary savings.
          </p>
          <p>
            Dynamic Programming (MCKP) maximises total estimated relative benefit under current cost
            and effectiveness assumptions, whereas authorities prioritising immediate worst-hotspot
            triage or maximum village reach may rationally select another strategy.
          </p>
        </div>
      ),
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Unboxed Header & Objective Lens Selector */}
      <section className="space-y-4 border-b border-[#E3A7AF]/65 pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#B83F59]">
              ALLOCATION DECISION COMPARISON · {strategyData.corridor.code}
            </div>
            <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#452637]">
              Comparing Four Corridor Funding Strategies
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-[#6E4458]">
              Evaluates how each methodology distributes{' '}
              <strong className="font-mono text-[#452637] tabular-nums">
                {formatINRCompact(budget.budgetINR)}
              </strong>{' '}
              across corridor segments along aligned scales.
            </p>
          </div>

          <OptimiseBudgetButton
            onClick={() => setStrategyTab('budget')}
            label={`Adjust Envelope (${formatINRCompact(budget.budgetINR)})`}
          />
        </div>

        {/* Policy Objective Lens Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-[#9A687A]">Policy lens:</span>
          {OBJECTIVE_LENSES.map((lens) => {
            const active = objectiveLens === lens.id;
            return (
              <button
                key={lens.id}
                type="button"
                onClick={() => setObjectiveLens(lens.id)}
                className={`st-focus-ring rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#452637] bg-[#452637] text-[#FFFDFB]'
                    : 'border-[#E3A7AF] bg-[#FFFDFB] text-[#6E4458] hover:border-[#B83F59] hover:text-[#452637]'
                }`}
              >
                {lens.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#E8C47C] bg-[#FFF7E6] px-4 py-2.5 text-xs text-[#92400E]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong className="text-[#452637]">Interpretation Discipline:</strong> Relative benefit is
            a dimensionless screening index—never crash reductions or lives saved. No strategy is
            universally superior across all policy objectives.
          </span>
        </div>
      </section>

      {/* 2. Honest Availability Banner when Backend Optimisation Has Not Run */}
      {!hasValidComparisons && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-[#E3A7AF] bg-[#FFFDFB] px-5 py-4 text-xs text-[#6E4458]">
          <div className="flex items-start gap-3 max-w-2xl">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
            <div>
              <div className="font-semibold text-[#452637]">
                Comparative optimisation outputs are currently unavailable
              </div>
              <p className="mt-0.5 leading-relaxed">
                Preview mode documents all four strategies honestly without generating synthetic
                benefit bars or artificial winners. Run optimisation with a connected backend to
                populate aligned benefit and expenditure bars below.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 3. Aligned Horizontal Decision Comparison Matrix (Zero Recharts hover rectangles, zero boxed cards) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-serif text-base font-semibold text-[#452637]">
            Aligned Strategy Matrix
          </h3>
          <span className="text-[11px] text-[#9A687A]">
            Missing automated outputs strictly display Unavailable (never zero)
          </span>
        </div>

        <div className="divide-y divide-[#E3A7AF]/65 border-y border-[#E3A7AF]/75 tabular-nums">
          {comparisonRows.map((row) => {
            const isAligned = alignedStrategyId === row.id;
            const isHovered = hoveredRowId === row.id;
            const costPct =
              row.totalCostINR !== null ? Math.min(100, (row.totalCostINR / maxCost) * 100) : 0;
            const benPct =
              row.estimatedRelativeBenefit !== null
                ? Math.min(100, (row.estimatedRelativeBenefit / maxBenefit) * 100)
                : 0;

            return (
              <div
                key={row.id}
                onMouseEnter={() => setHoveredRowId(row.id)}
                onMouseLeave={() => setHoveredRowId(null)}
                className={`grid grid-cols-1 gap-4 py-4 px-2 transition-colors lg:grid-cols-12 lg:items-center ${
                  isAligned
                    ? 'bg-[#FFF5F2]'
                    : isHovered
                      ? 'bg-[#FFFDFB]'
                      : ''
                }`}
              >
                {/* Strategy Identity & Conceptual Corridor Footprint */}
                <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
                  <StrategyFootprintSvg strategyId={row.id} color={row.color} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-sm font-semibold text-[#452637]">
                        {row.label}
                      </span>
                      {isAligned && (
                        <span className="font-sign text-[10px] font-bold tracking-[0.06em] text-[#B83F59]">
                          MATCHES LENS
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10.5px] text-[#9A687A]">{row.algorithmTag}</div>
                  </div>
                </div>

                {/* Aligned Horizontal Comparison Scales (Cost & Benefit) */}
                <div className="lg:col-span-4 space-y-2">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#6E4458]">Total Expenditure</span>
                      <span className="font-mono font-semibold text-[#452637]">
                        {formatINR(row.totalCostINR)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F6E2E4]">
                      {costPct > 0 && (
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(4, costPct)}%`,
                            backgroundColor: isHovered ? '#452637' : '#6E4458',
                            boxShadow: isHovered ? 'inset 0 0 0 1px #F5D9A6' : 'none',
                          }}
                        />
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#6E4458]">Est. Relative Benefit</span>
                      <span className="font-mono font-bold text-[#B83F59]">
                        {row.estimatedRelativeBenefit !== null
                          ? `${row.estimatedRelativeBenefit} pts`
                          : 'Unavailable'}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F6E2E4]">
                      {benPct > 0 && (
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(4, benPct)}%`,
                            backgroundColor: isHovered ? '#9E324A' : row.color,
                            boxShadow: isHovered ? 'inset 0 0 0 1px #F5D9A6' : 'none',
                          }}
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Compact Precision Telemetry Columns */}
                <div className="lg:col-span-4 grid grid-cols-3 gap-2 text-right text-[11px]">
                  <div>
                    <div className="text-[#9A687A]">Covered</div>
                    <div className="mt-0.5 font-mono font-bold text-[#452637]">
                      {row.coveredSegments ?? 'Unavailable'}
                    </div>
                    <div className="text-[10px] text-[#9A687A]">
                      {row.interventionCount != null ? `${row.interventionCount} items` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#9A687A]">Uncertainty</div>
                    <div className="mt-0.5 font-mono font-bold text-[#B45309]">
                      {row.benefitUncertaintyRange
                        ? `${row.benefitUncertaintyRange[0]}–${row.benefitUncertaintyRange[1]}`
                        : 'Unavailable'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#9A687A]">Benefit / ₹10L</div>
                    <div className="mt-0.5 font-mono font-bold text-[#452637]">
                      {row.benefitPerTenLakh ?? 'Unavailable'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Bottom Hanging Engineering Rail */}
      <section className="border-t border-[#E3A7AF]/65 pt-0">
        <div className="flex flex-wrap items-start gap-2.5">
          <HangingDetailTab
            label="Algorithm Trade-offs & Assumptions"
            value="4 methods"
            active={detailPanel?.id === 'comp-tradeoffs'}
            onClick={openTradeoffsSheet}
          />
          <HangingDetailTab
            label="Interpretation Discipline"
            value="Policy scope"
            active={detailPanel?.id === 'comp-discipline'}
            onClick={openDisciplineSheet}
          />
        </div>
      </section>
    </div>
  );
}
