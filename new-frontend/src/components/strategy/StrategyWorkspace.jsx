import React, { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  RotateCcw,
  ArrowUpRight,
  ClipboardCheck,
  IndianRupee,
} from 'lucide-react';
import {
  STRATEGY_TABS,
  buildCorridorStrategyData,
  formatINRCompact,
} from '../../adapters/strategyAdapter.js';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_TRANSITION,
  SECTION_TRANSITION_VARIANTS,
} from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import DataProvenanceBadge from '../DataProvenanceBadge.jsx';
import { isBackendConfigured } from '../../services/speedtwinApiClient.js';
import AppModuleFooter from '../AppModuleFooter.jsx';
import InterventionPlannerSection from './sections/InterventionPlannerSection.jsx';

// Lazy-load secondary Strategy tabs so Intervention Planner opens immediately
const ScenarioSimulatorSection = lazy(() => import('./sections/ScenarioSimulatorSection.jsx'));
const BudgetOptimiserSection = lazy(() => import('./sections/BudgetOptimiserSection.jsx'));
const StrategyComparisonSection = lazy(() => import('./sections/StrategyComparisonSection.jsx'));
const ImplementationPlanSection = lazy(() => import('./sections/ImplementationPlanSection.jsx'));
const DigitalTwinSection = lazy(() => import('./sections/DigitalTwinSection.jsx'));

function StrategySectionFallback() {
  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-[#05202A]/80 p-5">
      <div className="st-skeleton h-20 rounded-xl" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="st-skeleton h-[260px] rounded-xl xl:col-span-6" />
        <div className="st-skeleton h-[260px] rounded-xl xl:col-span-6" />
      </div>
    </div>
  );
}

export default function StrategyWorkspace() {
  const reducedMotion = useReducedMotionPref();

  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const corridorBundle = useAppStore((s) => s.mapBundle);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);

  const activeTab = useAppStore((s) => s.strategy.activeTab);
  const selectedSegmentId = useAppStore((s) => s.strategy.selectedSegmentId);
  const draftInterventions = useAppStore((s) => s.strategy.draftInterventions);
  const budgetINR = useAppStore((s) => s.strategy.budget.budgetINR);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);
  const setStrategySelectedSegment = useAppStore((s) => s.setStrategySelectedSegment);
  const clearStrategySelection = useAppStore((s) => s.clearStrategySelection);
  const resetStrategyPlanningState = useAppStore((s) => s.resetStrategyPlanningState);

  const strategyData = useMemo(
    () => buildCorridorStrategyData(activeCorridorId, corridorBundle),
    [activeCorridorId, corridorBundle]
  );

  const corridorDrafts = useMemo(
    () => draftInterventions.filter((d) => d.corridorId === strategyData.corridor.id),
    [draftInterventions, strategyData.corridor.id]
  );

  // Escape clears locked segment selection inside Strategy
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (selectedSegmentId) {
        clearStrategySelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSegmentId, clearStrategySelection]);

  const hasPlanningChanges = corridorDrafts.length > 0 || budgetINR !== 2_500_000;

  const prevTabRef = useRef(activeTab);
  const tabDirectionRef = useRef(1);
  if (prevTabRef.current !== activeTab) {
    const prevIdx = STRATEGY_TABS.findIndex((t) => t.id === prevTabRef.current);
    const nextIdx = STRATEGY_TABS.findIndex((t) => t.id === activeTab);
    tabDirectionRef.current = nextIdx >= prevIdx ? 1 : -1;
    prevTabRef.current = activeTab;
  }
  const tabDirection = tabDirectionRef.current;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#03171F] text-[#F5FAFA]">
      {/* 1. Compact Contextual Planning Toolbar */}
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.28, ease: MOTION_EASE.out }}
        className="shrink-0 border-b border-white/10 bg-[#041C25]/96 px-4 py-2.5 md:px-6"
      >
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3">
          {/* Left: Corridor Selector + Assessment & Data Mode Context */}
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-1 rounded-xl border border-white/12 bg-[#03141B] p-1">
              {corridors.map((c) => {
                const active = c.id === activeCorridorId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCorridor(c.id)}
                    className={`st-interactive st-focus-ring rounded-lg px-2.5 py-1 font-display text-xs font-bold cursor-pointer ${
                      active
                        ? 'bg-[#0E3A47] text-[#5DF2BC]'
                        : 'text-[#9BB3B9] hover:text-white'
                    }`}
                  >
                    {c.code}
                  </button>
                );
              })}
            </div>

            <div className="hidden sm:block h-4 w-px bg-white/12" />

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs">
                <span className="truncate font-semibold text-[#F5FAFA]">
                  {strategyData.corridor.name}
                </span>
                <span className="hidden md:inline text-[#7D989F]">·</span>
                <span className="hidden md:inline text-[#9BB3B9] tabular-nums">
                  {strategyData.summary.decisionCounts.PRIORITY_REVIEW} priority ·{' '}
                  {strategyData.summary.decisionCounts.VERIFY_FIRST} verify first
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#8FA8AE]">
                <DataProvenanceBadge
                  state={isBackendConfigured() ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                  compact
                />
                <span className="hidden sm:inline">
                  {strategyData.backendConfigured
                    ? 'Automated optimisation & V10 Digital Twin ready'
                    : 'Manual drafting active · Automated optimisation unavailable'}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Budget Context, Reset Planning State & Primary Action */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStrategyTab('budget')}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#03141B] px-2.5 py-1 text-xs font-semibold text-[#E2EEF0] hover:border-[#5DF2BC]/45 cursor-pointer tabular-nums"
              title="Open Budget Optimiser"
            >
              <IndianRupee className="h-3 w-3 text-[#5DF2BC]" />
              <span>{formatINRCompact(budgetINR)}</span>
            </button>

            {hasPlanningChanges && (
              <button
                type="button"
                onClick={() => resetStrategyPlanningState(strategyData.corridor.id)}
                className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg border border-white/14 bg-white/[0.04] px-2.5 py-1 text-xs font-semibold text-[#CFE0E4] hover:border-[#FF6B7A]/50 hover:text-[#FF8C97] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openCorridorInOverview(activeCorridorId, selectedSegmentId)}
              className="st-interactive st-focus-ring hidden sm:inline-flex items-center gap-1 rounded-lg border border-white/14 bg-white/[0.04] px-2.5 py-1 text-xs font-semibold text-[#CFE0E4] hover:border-white/25 hover:text-white cursor-pointer"
            >
              <span>Inspect in Overview</span>
              <ArrowUpRight className="h-3 w-3 text-[#5DF2BC]" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'plan' && corridorDrafts.length > 0) {
                  setStrategyTab('plan');
                  return;
                }
                setStrategyTab('planner');
                if (!selectedSegmentId) {
                  const firstTarget =
                    strategyData.prioritySegments[0] || strategyData.segments[0];
                  if (firstTarget) setStrategySelectedSegment(firstTarget.id);
                }
              }}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg bg-[#35DFC0] px-3 py-1 font-display text-xs font-bold text-[#031B23] hover:bg-[#5DF2BC] cursor-pointer shadow-[0_6px_18px_rgba(53,223,192,0.2)]"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>
                {activeTab !== 'plan' && corridorDrafts.length > 0
                  ? `Review Plan (${corridorDrafts.length})`
                  : 'Create Intervention Plan'}
              </span>
            </button>
          </div>
        </div>
      </motion.div>

      {/* 2. Travelling Mint Secondary Navigation (5 Internal Sections) */}
      <nav
        aria-label="Strategy planning sections"
        className="shrink-0 border-b border-white/10 bg-[#031921]/95 px-4 md:px-6"
      >
        <div className="mx-auto flex max-w-[1520px] items-center gap-1 overflow-x-auto st-scroll">
          {STRATEGY_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const showDraftCount =
              (tab.id === 'plan' || tab.id === 'planner') && corridorDrafts.length > 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStrategyTab(tab.id)}
                className={`st-focus-ring relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isActive ? 'text-[#F5FAFA]' : 'text-[#8FA8AE] hover:text-[#E2EEF0]'
                }`}
              >
                <span>{tab.label}</span>
                {showDraftCount && (
                  <motion.span
                    key={corridorDrafts.length}
                    initial={reducedMotion ? false : { scale: 0.78, opacity: 0.5 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                    className="rounded bg-[#5DF2BC]/18 px-1.5 py-0.5 text-[10px] font-bold text-[#5DF2BC] tabular-nums"
                  >
                    {corridorDrafts.length}
                  </motion.span>
                )}
                {isActive && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'strategy-subnav-underline'}
                    transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                    className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full bg-[#5DF2BC] shadow-[0_0_10px_rgba(93,242,188,0.65)]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* 3. Main Scrollable Workspace Content */}
      <div className="flex-1 overflow-y-auto st-scroll px-4 py-4 md:px-6">
        <div className="mx-auto max-w-[1520px] pb-10">
          <AnimatePresence mode="wait" custom={tabDirection} initial={false}>
            <motion.div
              key={`${activeCorridorId}-${activeTab}`}
              custom={tabDirection}
              variants={reducedMotion ? undefined : SECTION_TRANSITION_VARIANTS}
              initial={reducedMotion ? false : 'initial'}
              animate="animate"
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: MOTION_DURATION.section, ease: MOTION_EASE.gentle }
              }
            >
              {activeTab === 'planner' && (
                <InterventionPlannerSection
                  strategyData={strategyData}
                  corridorDrafts={corridorDrafts}
                />
              )}

              {activeTab !== 'planner' && (
                <Suspense fallback={<StrategySectionFallback />}>
                  {activeTab === 'simulator' && (
                    <ScenarioSimulatorSection strategyData={strategyData} />
                  )}
                  {activeTab === 'budget' && (
                    <BudgetOptimiserSection
                      strategyData={strategyData}
                      corridorDrafts={corridorDrafts}
                    />
                  )}
                  {activeTab === 'comparison' && (
                    <StrategyComparisonSection strategyData={strategyData} />
                  )}
                  {activeTab === 'plan' && (
                    <ImplementationPlanSection
                      strategyData={strategyData}
                      corridorDrafts={corridorDrafts}
                    />
                  )}
                  {activeTab === 'digital-twin' && (
                    <DigitalTwinSection
                      strategyData={strategyData}
                      corridorDrafts={corridorDrafts}
                    />
                  )}
                </Suspense>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-6">
            <AppModuleFooter moduleContext="Strategy · Preliminary Intervention Planning" />
          </div>
        </div>
      </div>
    </div>
  );
}
