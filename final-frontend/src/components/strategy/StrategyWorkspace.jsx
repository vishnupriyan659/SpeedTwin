import React, { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RotateCcw, ArrowUpRight } from 'lucide-react';
import {
  buildCorridorStrategyData,
  formatINRCompact,
} from '../../adapters/strategyAdapter.js';
import { isBackendConfigured } from '../../services/speedtwinApiClient.js';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_TRANSITION,
  SECTION_TRANSITION_VARIANTS,
} from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import AppModuleFooter from '../AppModuleFooter.jsx';
import { StrategyStudioProvider, useStrategyStudio } from './StrategyContext.jsx';
import StrategyCorridorMap from './StrategyCorridorMap.jsx';
import StrategyDetailSheetHost from './StrategyDetailSheetHost.jsx';
import {
  StrategyCorridorSignboard,
  StrategySectionIcon,
  LocateMapButton,
  ImplementationDocButton,
} from './StrategyControls.jsx';
import InterventionPlannerSection from './sections/InterventionPlannerSection.jsx';

// Lazy-load secondary Strategy tabs so Intervention Planner opens immediately
const ScenarioSimulatorSection = lazy(() => import('./sections/ScenarioSimulatorSection.jsx'));
const DigitalTwinSection = lazy(() => import('./sections/DigitalTwinSection.jsx'));
const BudgetOptimiserSection = lazy(() => import('./sections/BudgetOptimiserSection.jsx'));
const StrategyComparisonSection = lazy(() => import('./sections/StrategyComparisonSection.jsx'));
const ImplementationPlanSection = lazy(() => import('./sections/ImplementationPlanSection.jsx'));

// Ordered Strategy studio sequence preserving exact existing store tab IDs
const ORDERED_STRATEGY_TABS = [
  { id: 'planner', label: 'Intervention Planner', shortLabel: 'Planner' },
  { id: 'simulator', label: 'Scenario Simulator', shortLabel: 'Simulator' },
  { id: 'digital-twin', label: 'Digital Twin', shortLabel: 'Digital Twin' },
  { id: 'budget', label: 'Budget Optimiser', shortLabel: 'Budget' },
  { id: 'comparison', label: 'Strategy Comparison', shortLabel: 'Comparison' },
  { id: 'plan', label: 'Implementation Plan', shortLabel: 'Plan' },
];

function StrategySectionFallback() {
  return (
    <div className="space-y-5 py-6">
      <div className="st-skeleton h-16 rounded-2xl" />
      <div className="st-skeleton h-[280px] rounded-2xl" />
    </div>
  );
}

function StrategyStudioShell({ strategyData, corridorDrafts }) {
  const reducedMotion = useReducedMotionPref();
  const {
    mapOpen,
    mapTitle,
    mapContextNote,
    fitTriggerSeq,
    toggleMap,
    closeMap,
  } = useStrategyStudio();

  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);

  const activeTab = useAppStore((s) => s.strategy.activeTab);
  const selectedSegmentId = useAppStore((s) => s.strategy.selectedSegmentId);
  const budgetINR = useAppStore((s) => s.strategy.budget.budgetINR);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);
  const setStrategySelectedSegment = useAppStore((s) => s.setStrategySelectedSegment);
  const clearStrategySelection = useAppStore((s) => s.clearStrategySelection);
  const resetStrategyPlanningState = useAppStore((s) => s.resetStrategyPlanningState);

  // Escape clears locked segment selection inside Strategy (when no sheet is open)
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
    const prevIdx = ORDERED_STRATEGY_TABS.findIndex((t) => t.id === prevTabRef.current);
    const nextIdx = ORDERED_STRATEGY_TABS.findIndex((t) => t.id === activeTab);
    tabDirectionRef.current = nextIdx >= prevIdx ? 1 : -1;
    prevTabRef.current = activeTab;
  }
  const tabDirection = tabDirectionRef.current;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#FFF9F6] text-[#452637]">
      {/* 1. Unboxed Road Engineering Planning Studio Header */}
      <motion.header
        initial={reducedMotion ? false : { opacity: 0, y: -5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.26, ease: MOTION_EASE.out }}
        className="shrink-0 border-b border-[#E3A7AF]/70 bg-[#FFFDFB]/95 px-4 py-3 md:pl-[86px] md:pr-7"
      >
        <div className="mx-auto flex max-w-[1560px] flex-wrap items-center justify-between gap-3">
          {/* Left: Highway Signboard Switcher + Editorial Corridor Title */}
          <div className="flex flex-wrap items-center gap-3.5 min-w-0">
            <StrategyCorridorSignboard
              corridors={corridors}
              activeCorridorId={activeCorridorId}
              onSelect={selectCorridor}
            />

            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h1 className="truncate font-serif text-lg md:text-[21px] font-semibold tracking-[-0.015em] text-[#452637]">
                  {strategyData.corridor.name}
                </h1>
                <span className="hidden xl:inline font-mono text-[11px] tabular-nums text-[#6E4458]">
                  {strategyData.summary.decisionCounts.PRIORITY_REVIEW} priority ·{' '}
                  {strategyData.summary.decisionCounts.VERIFY_FIRST} verify first ·{' '}
                  {corridorDrafts.length} drafted
                </span>
              </div>
              <div className="text-[11px] text-[#6E4458]">
                Strategy Planning Studio ·{' '}
                {strategyData.backendConfigured
                  ? 'Live modelling & Digital Twin connected'
                  : 'Preliminary screening & manual drafting workspace'}
              </div>
            </div>
          </div>

          {/* Right: Clean Engineering Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStrategyTab('budget')}
              className="st-focus-ring inline-flex items-baseline gap-1.5 rounded-xl border border-[#E3A7AF]/80 bg-[#FFF9F6] px-3 py-1.5 font-mono text-xs font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] transition-colors cursor-pointer tabular-nums whitespace-nowrap"
              title="Open Budget Optimiser"
            >
              <span className="text-[10.5px] font-sans font-medium text-[#9A687A]">Envelope</span>
              <span>{formatINRCompact(budgetINR)}</span>
            </button>

            {hasPlanningChanges && (
              <button
                type="button"
                onClick={() => resetStrategyPlanningState(strategyData.corridor.id)}
                className="st-focus-ring inline-flex items-center gap-1 rounded-xl border border-[#E3A7AF]/80 bg-[#FFFDFB] px-2.5 py-1.5 text-xs font-semibold text-[#6E4458] hover:border-[#B83F59] hover:text-[#B83F59] transition-colors cursor-pointer whitespace-nowrap"
                title="Reset corridor drafts and budget"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openCorridorInOverview(activeCorridorId, selectedSegmentId)}
              className="st-focus-ring hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#6E4458] hover:text-[#B83F59] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Overview</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#B83F59]" />
            </button>

            <LocateMapButton
              active={mapOpen}
              onClick={() => toggleMap()}
              label={mapOpen ? 'Hide Map' : 'Corridor Map'}
            />

            <ImplementationDocButton
              count={corridorDrafts.length}
              active={activeTab === 'plan'}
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
            />
          </div>
        </div>
      </motion.header>

      {/* 2. Highway Lane-Marking Subsection Navigator (6 Tabs in Exact Studio Sequence) */}
      <nav
        aria-label="Strategy planning modules"
        className="shrink-0 border-b border-[#E3A7AF]/65 bg-[#FFF9F6] px-4 md:pl-[86px] md:pr-7"
      >
        <div className="mx-auto flex max-w-[1560px] items-center gap-1 overflow-x-auto st-scroll">
          {ORDERED_STRATEGY_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const showDraftCount =
              (tab.id === 'plan' || tab.id === 'planner') && corridorDrafts.length > 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStrategyTab(tab.id)}
                className={`st-focus-ring relative flex shrink-0 items-center gap-2 whitespace-nowrap px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isActive ? 'text-[#452637]' : 'text-[#6E4458] hover:text-[#452637]'
                }`}
              >
                <StrategySectionIcon tabId={tab.id} active={isActive} className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
                {showDraftCount && (
                  <span className="font-mono text-[10.5px] font-bold text-[#B83F59] tabular-nums">
                    ({corridorDrafts.length})
                  </span>
                )}
                {isActive && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'strategy-highway-lane-indicator'}
                    transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                    className="absolute bottom-0 left-2.5 right-2.5 flex h-[3.5px] items-center justify-center rounded-t-full bg-[#B83F59]"
                  >
                    <span className="h-[1px] w-4/5 border-t border-dashed border-[#F5D9A6]" />
                  </motion.span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* 3. Viewport Split-Pane: Left Engineering Workspace | Right Single Persistent MapLibre Map */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Scrollable Strategy Canvas */}
        <main
          className={`flex-1 min-w-0 overflow-y-auto st-scroll px-4 py-5 md:pl-[86px] ${
            mapOpen ? 'md:pr-5' : 'md:pr-7'
          }`}
        >
          <div className="mx-auto max-w-[1320px] pb-12">
            <AnimatePresence mode="wait" custom={tabDirection} initial={false}>
              <motion.div
                key={activeTab}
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
                    {activeTab === 'digital-twin' && (
                      <DigitalTwinSection
                        strategyData={strategyData}
                        corridorDrafts={corridorDrafts}
                      />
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
                  </Suspense>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="mt-8 border-t border-[#E3A7AF]/45 pt-4">
              <AppModuleFooter moduleContext="Strategy · Road Engineering Planning Studio" />
            </div>
          </div>
        </main>

        {/* Single Persistent Split-View MapLibre 5.24.1 WebGL1 Map (Zero duplicate WebGL contexts) */}
        <aside
          aria-label="Corridor strategy map"
          aria-hidden={!mapOpen}
          className={`shrink-0 border-l border-[#E3A7AF]/75 bg-[#FFFDFB] transition-all duration-300 ease-out ${
            mapOpen
              ? 'fixed inset-0 z-30 w-full lg:static lg:z-auto lg:w-[42%] xl:w-[44%] max-w-[660px] opacity-100'
              : 'w-0 overflow-hidden opacity-0 pointer-events-none border-l-0'
          }`}
        >
          <div className="h-full w-full p-2.5 lg:p-3">
            <StrategyCorridorMap
              strategyData={strategyData}
              corridorDrafts={corridorDrafts}
              heightClass="h-full"
              title={mapTitle}
              contextNote={mapContextNote}
              isOpen={mapOpen}
              fitTriggerSeq={fitTriggerSeq}
              onClose={closeMap}
            />
          </div>
        </aside>
      </div>

      {/* Single Suspended Detail Sheet Host */}
      <StrategyDetailSheetHost />
    </div>
  );
}

export default function StrategyWorkspace() {
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const corridorBundle = useAppStore((s) => s.mapBundle);
  const loadingBundle = useAppStore((s) => s.loadingBundle);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const initializeDashboard = useAppStore((s) => s.initializeDashboard);
  const activeTab = useAppStore((s) => s.strategy.activeTab);
  const draftInterventions = useAppStore((s) => s.strategy.draftInterventions);

  const backendLive = isBackendConfigured();
  const hasLiveBundle = Boolean(
    corridorBundle && (!activeCorridorId || corridorBundle.corridor?.id === activeCorridorId)
  );

  const strategyData = useMemo(() => {
    if (backendLive && !hasLiveBundle) return null;
    return buildCorridorStrategyData(activeCorridorId, corridorBundle);
  }, [backendLive, hasLiveBundle, activeCorridorId, corridorBundle]);

  const corridorDrafts = useMemo(
    () =>
      strategyData
        ? draftInterventions.filter((d) => d.corridorId === strategyData.corridor.id)
        : [],
    [draftInterventions, strategyData]
  );

  if (backendLive && !strategyData) {
    if (errorMessage && !loadingBundle) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#FFF9F6] p-6 md:pl-[86px] text-center text-[#452637]">
          <div className="max-w-md rounded-[16px] border border-[#E3A7AF] bg-[#FFFDFB] p-6 shadow-[0_14px_38px_rgba(69,38,55,0.12)]">
            <div className="font-serif text-[20px] font-semibold text-[#452637]">
              Unable to load live corridor strategy
            </div>
            <p className="mt-1.5 text-[13px] text-[#6E4458]">{errorMessage}</p>
            <button
              type="button"
              onClick={() => initializeDashboard()}
              className="mt-4 inline-flex items-center gap-2 rounded-[10px] bg-[#B83F59] px-4 py-2 text-[12.5px] font-semibold text-[#FFFDFB] hover:bg-[#9E334B] cursor-pointer"
            >
              Retry Backend Sync
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="h-full w-full bg-[#FFF9F6] px-6 py-10 md:pl-[86px]">
        <div className="mx-auto max-w-[1320px]">
          <StrategySectionFallback />
        </div>
      </div>
    );
  }

  return (
    <StrategyStudioProvider corridorId={strategyData.corridor.id} activeTab={activeTab}>
      <StrategyStudioShell strategyData={strategyData} corridorDrafts={corridorDrafts} />
    </StrategyStudioProvider>
  );
}
