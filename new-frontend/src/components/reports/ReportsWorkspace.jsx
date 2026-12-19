import React, { useMemo, useRef, Suspense, lazy } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FileText,
  Download,
  ClipboardCheck,
  History,
  FlaskConical,
} from 'lucide-react';
import {
  REPORTS_TABS,
  buildReportDataContext,
} from '../../adapters/reportsAdapter.js';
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
import ReportStudioSection from './sections/ReportStudioSection.jsx';

const DataExportsSection = lazy(() => import('./sections/DataExportsSection.jsx'));
const EvidenceVerificationSection = lazy(() =>
  import('./sections/EvidenceVerificationSection.jsx')
);
const ScientificValidationSection = lazy(() =>
  import('./sections/ScientificValidationSection.jsx')
);
const ReportHistorySection = lazy(() => import('./sections/ReportHistorySection.jsx'));

const TAB_ICONS = {
  studio: FileText,
  exports: Download,
  evidence: ClipboardCheck,
  validation: FlaskConical,
  history: History,
};

function SectionFallback() {
  return (
    <div className="mx-auto max-w-[1280px] space-y-4 p-6">
      <div className="st-skeleton h-16 rounded-2xl" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="st-skeleton h-52 rounded-2xl" />
        <div className="st-skeleton h-52 rounded-2xl" />
      </div>
    </div>
  );
}

export default function ReportsWorkspace() {
  const reducedMotion = useReducedMotionPref();
  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const corridorBundle = useAppStore((s) => s.mapBundle);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const reports = useAppStore((s) => s.reports);
  const strategy = useAppStore((s) => s.strategy);
  const setReportsTab = useAppStore((s) => s.setReportsTab);

  const corridorId = activeCorridorId || corridors[0]?.id || 'nh-332';

  // Strictly read-only report context combining Analytics & Strategy snapshots
  const reportContext = useMemo(
    () =>
      buildReportDataContext({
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
      }),
    [
      corridorId,
      corridorBundle,
      reports.reportType,
      reports.riskCategories,
      reports.selectedSegmentIds,
      strategy.draftInterventions,
      strategy.budget.budgetINR,
      strategy.budget.backendOptimisation,
      strategy.budget.resultStale,
    ]
  );

  const activeTab = reports.activeTab || 'studio';
  const historyCount = (reports.localHistory || []).length;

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
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#03171F]">
      {/* Refined Single-Band Reports Sub-Header (maximizes vertical space for A4 preview) */}
      <header className="shrink-0 border-b border-white/10 bg-[#041B23]/96 px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          {/* 4 Internal Reports Section Tabs with Travelling Mint Indicator */}
          <nav
            aria-label="Reports workspace sections"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar -mb-px"
          >
            {REPORTS_TABS.map((tab) => {
              const Icon = TAB_ICONS[tab.id] || FileText;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportsTab(tab.id)}
                  className={`relative inline-flex items-center gap-2 whitespace-nowrap px-3.5 py-3 text-[13.5px] font-semibold transition-colors cursor-pointer ${
                    active ? 'text-[#5DF2BC]' : 'text-[#9AB8C0] hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  {tab.id === 'history' && historyCount > 0 && (
                    <span className="rounded-full bg-[#35DFC0]/18 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#5DF2BC]">
                      {historyCount}
                    </span>
                  )}
                  {active && (
                    <motion.span
                      layoutId="reports-subnav-underline"
                      transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                      className="absolute bottom-0 left-2.5 right-2.5 h-[2.5px] rounded-full bg-[#35DFC0] shadow-[0_0_10px_rgba(53,223,192,0.55)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Compact Provenance Tag + Corridor Selector on non-Studio tabs */}
          <div className="hidden md:flex items-center gap-3 py-1.5 shrink-0">
            {activeTab !== 'studio' && (
              <>
                <label htmlFor="reports-header-corridor" className="sr-only">
                  Select corridor
                </label>
                <select
                  id="reports-header-corridor"
                  value={corridorId}
                  onChange={(e) => selectCorridor(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#072631] px-2.5 py-1.5 text-[13px] font-semibold text-[#F5FAFA] focus:border-[#35DFC0] focus:outline-none"
                >
                  {corridors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.district}
                    </option>
                  ))}
                </select>
              </>
            )}

            <DataProvenanceBadge
              state={isBackendConfigured() ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
            />
          </div>
        </div>
      </header>

      {/* Active Reports Section Body */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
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
