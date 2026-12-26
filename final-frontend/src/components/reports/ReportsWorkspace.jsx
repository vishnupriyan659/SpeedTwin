import React, { useMemo, useRef, Suspense, lazy } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import {
  REPORTS_TABS,
  buildReportDataContext,
} from '../../adapters/reportsAdapter.js';
import { isBackendConfigured } from '../../services/speedtwinApiClient.js';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_TRANSITION,
  SECTION_TRANSITION_VARIANTS,
} from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import { ReportsNavIllustration } from './ReportsIllustrations.jsx';
import ReportStudioSection from './sections/ReportStudioSection.jsx';

const DataExportsSection = lazy(() => import('./sections/DataExportsSection.jsx'));
const EvidenceVerificationSection = lazy(() =>
  import('./sections/EvidenceVerificationSection.jsx')
);
const ScientificValidationSection = lazy(() =>
  import('./sections/ScientificValidationSection.jsx')
);
const ReportHistorySection = lazy(() => import('./sections/ReportHistorySection.jsx'));

function SectionFallback() {
  return (
    <div className="mx-auto max-w-[1160px] space-y-5 px-6 py-10">
      <div className="st-skeleton h-14 rounded-2xl" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="st-skeleton h-44 rounded-2xl" />
        <div className="st-skeleton h-44 rounded-2xl" />
        <div className="st-skeleton h-44 rounded-2xl" />
      </div>
    </div>
  );
}

export default function ReportsWorkspace() {
  const reducedMotion = useReducedMotionPref();
  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const corridorBundle = useAppStore((s) => s.mapBundle);
  const loadingBundle = useAppStore((s) => s.loadingBundle);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const initializeDashboard = useAppStore((s) => s.initializeDashboard);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const reports = useAppStore((s) => s.reports);
  const strategy = useAppStore((s) => s.strategy);
  const setReportsTab = useAppStore((s) => s.setReportsTab);

  const corridorId = activeCorridorId || corridors[0]?.id || 'nh-332';
  const backendLive = isBackendConfigured();
  const hasLiveBundle = Boolean(
    corridorBundle && (!activeCorridorId || corridorBundle.corridor?.id === activeCorridorId)
  );

  // Strictly read-only report context combining Analytics & Strategy snapshots
  const reportContext = useMemo(() => {
    if (backendLive && !hasLiveBundle) return null;
    return buildReportDataContext({
      corridorId,
      corridorBundle,
      reportType: reports.reportType,
      riskCategories: reports.riskCategories,
      selectedSegmentIds: reports.selectedSegmentIds,
      scope: 'entire_corridor',
      strategyDrafts: strategy.draftInterventions,
      strategyBudgetINR: strategy.budget.budgetINR,
      strategyBackendOptimisation: strategy.budget.backendOptimisation,
      strategyResultStale: strategy.budget.resultStale,
    });
  }, [
    backendLive,
    hasLiveBundle,
    corridorId,
    corridorBundle,
    reports.reportType,
    reports.riskCategories,
    reports.selectedSegmentIds,
    strategy.draftInterventions,
    strategy.budget.budgetINR,
    strategy.budget.backendOptimisation,
    strategy.budget.resultStale,
  ]);

  if (backendLive && !reportContext) {
    if (errorMessage && !loadingBundle) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#FFF5F2] p-6 md:pl-[86px] text-center text-[#452637]">
          <div className="max-w-md rounded-2xl border border-[#E3A7AF] bg-[#FFFEFD] p-6 shadow-md">
            <div className="font-serif text-[20px] font-semibold text-[#452637]">
              Unable to load live corridor report data
            </div>
            <p className="mt-1.5 text-[13px] text-[#6E4458]">{errorMessage}</p>
            <button
              type="button"
              onClick={() => initializeDashboard()}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#B83F59] px-4 py-2 text-[12.5px] font-bold text-[#FFFDF9] hover:bg-[#9E324A] cursor-pointer"
            >
              Retry Backend Sync
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="h-full w-full bg-[#FFF5F2] md:pl-[86px]">
        <SectionFallback />
      </div>
    );
  }

  const activeTab = reports.activeTab || 'studio';
  const historyCount = (reports.localHistory || []).length;
  const hideFloatingTopBar = activeTab === 'studio' && Boolean(reports.fullscreenPreview);

  const prevTabRef = useRef(activeTab);
  const tabDirectionRef = useRef(1);
  if (prevTabRef.current !== activeTab) {
    const prevIdx = REPORTS_TABS.findIndex((t) => t.id === prevTabRef.current);
    const nextIdx = REPORTS_TABS.findIndex((t) => t.id === activeTab);
    tabDirectionRef.current = nextIdx >= prevIdx ? 1 : -1;
    prevTabRef.current = activeTab;
  }
  const tabDirection = tabDirectionRef.current;

  return (
    <div
      data-reports-workspace="true"
      className="relative flex h-full w-full flex-col overflow-hidden bg-[#FFF5F2] text-[#452637] pb-[56px] md:pb-0"
    >
      {/* Compact Floating Studio Navigation Strip (clears persistent FloatingNavDock) */}
      {!hideFloatingTopBar && (
        <div className="pointer-events-none z-30 shrink-0 px-3 pt-3 pb-2 sm:px-5 md:pl-[86px] md:pr-6">
          <div className="pointer-events-auto mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E3A7AF]/75 bg-[#FFFEFD]/92 px-2.5 py-1.5 shadow-[0_10px_28px_rgba(69,38,55,0.08)] backdrop-blur-md">
            <nav
              aria-label="Reports workspace sections"
              className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto no-scrollbar"
            >
              {REPORTS_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-reports-tab={tab.id}
                    data-sparkle-variant="subtle"
                    onClick={() => setReportsTab(tab.id)}
                    className={`st-reports-nav-item relative inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FFF3EF] text-[#452637]'
                        : 'text-[#6E4458] hover:bg-[#FFF8F6] hover:text-[#452637]'
                    }`}
                  >
                    <ReportsNavIllustration id={tab.id} active={active} className="h-[19px] w-[19px] shrink-0" />
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    {tab.id === 'history' && historyCount > 0 && (
                      <span className="font-mono text-[10.5px] font-bold text-[#B83F59] tabular-nums">
                        ({historyCount})
                      </span>
                    )}
                    {active && (
                      <motion.span
                        layoutId="reports-subnav-road-dash"
                        transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                        className="st-reports-nav-active-dash absolute bottom-0.5 left-3 right-3 h-[2px] rounded-full"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Single Consistent Corridor Selector */}
            <div className="flex shrink-0 items-center gap-2 border-l border-[#E3A7AF]/55 pl-2.5">
              <label htmlFor="reports-corridor-select" className="sr-only">
                Active corridor
              </label>
              <div className="relative">
                <select
                  id="reports-corridor-select"
                  value={corridorId}
                  onChange={(e) => selectCorridor(e.target.value)}
                  className="appearance-none rounded-xl border border-[#E3A7AF]/75 bg-[#FFF7F4] py-1.5 pl-3 pr-7 text-[12px] font-semibold text-[#452637] transition-colors hover:border-[#B83F59]/60 focus:border-[#B83F59] focus:outline-none cursor-pointer"
                >
                  {corridors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.district}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E4458]" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Active Reports Section Body (clears persistent FloatingNavDock on desktop) */}
      <div
        className={`relative flex-1 min-h-0 overflow-hidden ${
          hideFloatingTopBar ? '' : 'md:pl-[76px]'
        }`}
      >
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
            className="h-full w-full"
          >
            {activeTab === 'studio' && <ReportStudioSection reportContext={reportContext} />}
            {activeTab === 'exports' && (
              <Suspense fallback={<SectionFallback />}>
                <DataExportsSection reportContext={reportContext} />
              </Suspense>
            )}
            {activeTab === 'evidence' && (
              <Suspense fallback={<SectionFallback />}>
                <EvidenceVerificationSection reportContext={reportContext} />
              </Suspense>
            )}
            {activeTab === 'validation' && (
              <Suspense fallback={<SectionFallback />}>
                <ScientificValidationSection reportContext={reportContext} />
              </Suspense>
            )}
            {activeTab === 'history' && (
              <Suspense fallback={<SectionFallback />}>
                <ReportHistorySection />
              </Suspense>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
