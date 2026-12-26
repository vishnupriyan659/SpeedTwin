import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RotateCcw } from 'lucide-react';
import {
  ANALYTICS_TABS,
  RISK_FILTER_OPTIONS,
  SPEED_CONTEXT_FILTERS,
  buildCorridorAnalytics,
  filterAnalyticsSegments,
  isBackendConfigured,
} from '../../adapters/analyticsAdapter.js';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_TRANSITION,
  SECTION_TRANSITION_VARIANTS,
} from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import AppModuleFooter from '../AppModuleFooter.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import SafetyOverviewSection from './sections/SafetyOverviewSection.jsx';
import AnalyticsCorridorMap from './AnalyticsCorridorMap.jsx';
import AnalyticsSegmentInspector from './AnalyticsSegmentInspector.jsx';
import SegmentCompareDrawer from './SegmentCompareDrawer.jsx';
import { AnalyticsStudioProvider, useAnalyticsStudio } from './AnalyticsContext.jsx';
import {
  AnalyticsSectionIcon,
  CorridorSignboardSwitcher,
  SuspendedDetailPanelHost,
} from './AnalyticsGraphics.jsx';
import {
  CloseInstrumentButton,
  CompareLanesButton,
  FilterInstrumentButton,
  LocateMapButton,
} from './AnalyticsControls.jsx';

const SpeedIntelligenceSection = lazy(() => import('./sections/SpeedIntelligenceSection.jsx'));
const RiskIntelligenceSection = lazy(() => import('./sections/RiskIntelligenceSection.jsx'));
const RoadAuditSection = lazy(() => import('./sections/RoadAuditSection.jsx'));
const SpeedGuardSection = lazy(() => import('./sections/SpeedGuardSection.jsx'));
const SignAuditSection = lazy(() => import('./sections/SignAuditSection.jsx'));
const NightSightSection = lazy(() => import('./sections/NightSightSection.jsx'));
const CrashIntelligenceSection = lazy(() => import('./sections/CrashIntelligenceSection.jsx'));
const ValidationUncertaintySection = lazy(() =>
  import('./sections/ValidationUncertaintySection.jsx')
);

const FILTERABLE_TABS = new Set(['overview', 'speed', 'risk', 'nightsight']);
const COMPARABLE_TABS = new Set(['overview', 'speed', 'risk']);

const DISPLAY_TAB_LABELS = {
  overview: 'Safety Overview',
  speed: 'Speed Intelligence',
  risk: 'Risk Intelligence',
  roadaudit: 'RoadAudit',
  speedguard: 'SpeedGuard',
  signaudit: 'SignAudit AI',
  nightsight: 'NightSight',
  crashes: 'Crash Intelligence',
  validation: 'Validation',
};

function SectionLoadingFallback() {
  return (
    <div className="space-y-5 rounded-[20px] border border-[#E3A7AF]/65 bg-[#FFFDFB] p-6">
      <div className="st-skeleton h-16 rounded-[14px]" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="st-skeleton h-[260px] rounded-[16px] lg:col-span-5" />
        <div className="st-skeleton h-[260px] rounded-[16px] lg:col-span-7" />
      </div>
    </div>
  );
}

function AnalyticsWorkspaceShell({ analytics, filteredSegments }) {
  const reducedMotion = useReducedMotionPref();
  const mainScrollRef = useRef(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const {
    mapOpen,
    mapVisualMode,
    mapTitle,
    mapContextNote,
    highlightedSegmentIds,
    focusGroupSeq,
    closeMap,
    toggleMap,
    detailPanel,
    closeDetailPanel,
    inspectorOpen,
    openSegmentInspector,
    closeSegmentInspector,
  } = useAnalyticsStudio();

  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const selectCorridor = useAppStore((s) => s.selectCorridor);

  const activeTab = useAppStore((s) => s.analytics.activeTab);
  const comparedSegmentIds = useAppStore((s) => s.analytics.comparedSegmentIds);
  const compareOpen = useAppStore((s) => s.analytics.compareOpen);
  const contextFilter = useAppStore((s) => s.analytics.contextFilter);
  const riskFilter = useAppStore((s) => s.analytics.riskFilter);

  const setAnalyticsTab = useAppStore((s) => s.setAnalyticsTab);
  const setAnalyticsContextFilter = useAppStore((s) => s.setAnalyticsContextFilter);
  const setAnalyticsRiskFilter = useAppStore((s) => s.setAnalyticsRiskFilter);
  const resetAnalyticsFilters = useAppStore((s) => s.resetAnalyticsFilters);
  const setAnalyticsCompareOpen = useAppStore((s) => s.setAnalyticsCompareOpen);

  const filteredIds = useMemo(() => filteredSegments.map((s) => s.id), [filteredSegments]);

  const activeFilterCount =
    (contextFilter !== 'all' ? 1 : 0) + (riskFilter !== 'ALL' ? 1 : 0);
  const hasActiveFilters = activeFilterCount > 0;
  const showFilterControl = FILTERABLE_TABS.has(activeTab);
  const showCompareControl = COMPARABLE_TABS.has(activeTab) && comparedSegmentIds.length > 0;
  const isNightTab = activeTab === 'nightsight';

  const prevTabRef = useRef(activeTab);
  const tabDirectionRef = useRef(1);
  if (prevTabRef.current !== activeTab) {
    const prevIdx = ANALYTICS_TABS.findIndex((t) => t.id === prevTabRef.current);
    const nextIdx = ANALYTICS_TABS.findIndex((t) => t.id === activeTab);
    tabDirectionRef.current = nextIdx >= prevIdx ? 1 : -1;
    prevTabRef.current = activeTab;
  }
  const tabDirection = tabDirectionRef.current;

  // Reset scroll to top only when switching tabs (NEVER when opening/closing the map or detail panel!)
  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  useEffect(() => {
    if (!showFilterControl && filtersOpen) {
      setFiltersOpen(false);
    }
  }, [showFilterControl, filtersOpen]);

  // Escape closes popovers / detail panels / inspector / split map in clean priority order
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (filtersOpen) {
        setFiltersOpen(false);
      } else if (compareOpen) {
        setAnalyticsCompareOpen(false);
      } else if (detailPanel) {
        closeDetailPanel();
      } else if (inspectorOpen) {
        closeSegmentInspector();
      } else if (mapOpen && activeTab !== 'overview') {
        closeMap();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    filtersOpen,
    compareOpen,
    detailPanel,
    inspectorOpen,
    mapOpen,
    activeTab,
    setAnalyticsCompareOpen,
    closeDetailPanel,
    closeSegmentInspector,
    closeMap,
  ]);

  return (
    <div
      className={`flex h-full w-full flex-col overflow-hidden text-[#452637] transition-colors duration-300 ${
        isNightTab ? 'bg-[#F6F7FC]' : 'bg-[#FFF9F6]'
      }`}
    >
      {/* 1. Compact Editorial Header Bar (Left clearance for FloatingNavDock, zero redundant boilerplate) */}
      <header
        className={`relative z-20 shrink-0 border-b px-4 py-3 md:pl-[84px] md:pr-6 transition-colors duration-300 ${
          isNightTab
            ? 'border-[#CFD5E8] bg-[#F8F9FD]'
            : 'border-[#E3A7AF]/70 bg-[#FFFDFB]'
        }`}
      >
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3.5 min-w-0">
            <CorridorSignboardSwitcher
              corridors={corridors}
              activeCorridorId={activeCorridorId}
              onSelect={selectCorridor}
            />

            <div className="min-w-0 border-l border-[#E3A7AF]/60 pl-3.5">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h1 className="truncate font-editorial text-[20px] sm:text-[22px] font-semibold tracking-tight text-[#452637] leading-tight">
                  {analytics.corridor.name}
                </h1>
                <span className="hidden md:inline text-[13px] font-medium text-[#8F6074]">
                  {analytics.corridor.district}
                </span>
              </div>
            </div>
          </div>

          {/* Contextual Studio Actions: Filter, Compare, and Single Viewport Map Toggle */}
          <div className="relative flex flex-wrap items-center gap-2">
            {showFilterControl && (
              <>
                <FilterInstrumentButton
                  label="Filter"
                  count={activeFilterCount}
                  active={hasActiveFilters || filtersOpen}
                  ariaExpanded={filtersOpen}
                  onClick={() => setFiltersOpen((v) => !v)}
                />

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAnalyticsFilters}
                    className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-[9px] border border-[#E3A7AF]/90 bg-[#FFFDFB] px-2.5 py-1.5 text-[12px] font-semibold text-[#B83F59] hover:bg-[#FFE5E5] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Clear</span>
                  </button>
                )}
              </>
            )}

            {showCompareControl && (
              <CompareLanesButton
                label={`Compare (${comparedSegmentIds.length})`}
                active={comparedSegmentIds.length >= 2}
                disabled={comparedSegmentIds.length < 2}
                title={
                  comparedSegmentIds.length < 2
                    ? 'Select at least 2 segments to compare side-by-side'
                    : 'Open side-by-side segment comparison'
                }
                onClick={() => setAnalyticsCompareOpen(true)}
              />
            )}

            {/* Instant Viewport Split-View Corridor Map Toggle */}
            <LocateMapButton
              label={mapOpen ? 'Hide Map' : 'Corridor Map'}
              active={mapOpen}
              tone={isNightTab ? 'twilight' : 'rose'}
              onClick={() => toggleMap()}
            />

            {/* Floating Filter Popover */}
            <AnimatePresence>
              {filtersOpen && showFilterControl && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: MOTION_EASE.gentle }}
                  className="absolute right-0 top-[calc(100%+10px)] z-40 w-[312px] rounded-[16px] border border-[#E3A7AF] bg-[#FFFDFB] p-4 shadow-[0_18px_46px_rgba(69,38,55,0.16)]"
                >
                  <div className="flex items-center justify-between pb-2.5 border-b border-[#E3A7AF]/55">
                    <span className="font-editorial text-[16px] font-semibold text-[#452637]">
                      Filter Corridor Segments
                    </span>
                    <CloseInstrumentButton
                      ariaLabel="Close filters"
                      onClick={() => setFiltersOpen(false)}
                    />
                  </div>

                  <div className="mt-3.5 space-y-3.5">
                    <label className="block">
                      <span className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#6E4458]">
                        Road Context
                      </span>
                      <select
                        aria-label="Filter by road context"
                        value={contextFilter}
                        onChange={(e) => setAnalyticsContextFilter(e.target.value)}
                        className="st-focus-ring mt-1.5 w-full rounded-[10px] border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 text-[13.5px] font-medium text-[#452637] cursor-pointer"
                      >
                        {SPEED_CONTEXT_FILTERS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#6E4458]">
                        Screening Category
                      </span>
                      <select
                        aria-label="Filter by screening risk category"
                        value={riskFilter}
                        onChange={(e) => setAnalyticsRiskFilter(e.target.value)}
                        className="st-focus-ring mt-1.5 w-full rounded-[10px] border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 text-[13.5px] font-medium text-[#452637] cursor-pointer"
                      >
                        {RISK_FILTER_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="flex items-center justify-between pt-2.5 border-t border-[#E3A7AF]/50 text-[12.5px] text-[#6E4458] tabular-nums">
                      <span>
                        Showing <strong className="text-[#452637]">{filteredSegments.length}</strong> of{' '}
                        {analytics.segments.length} segments
                      </span>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={resetAnalyticsFilters}
                          className="font-semibold text-[#B83F59] hover:underline cursor-pointer"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* 2. All-9-Visible Section Navigation Rail (Cleanly fits 1366px/1440px without clipping Validation) */}
      <nav
        aria-label="Analytics sections"
        className={`shrink-0 border-b px-3 md:pl-[84px] md:pr-6 transition-colors duration-300 ${
          isNightTab
            ? 'border-[#CFD5E8] bg-[#F1F3FA]'
            : 'border-[#E3A7AF]/65 bg-[#FFF5F2]'
        }`}
      >
        <div className="mx-auto flex max-w-[1480px] items-center justify-between gap-0.5 overflow-x-auto st-scroll-blossom">
          {ANALYTICS_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const tabIsNight = tab.id === 'nightsight';
            const displayLabel = DISPLAY_TAB_LABELS[tab.id] || tab.label;

            return (
              <button
                key={tab.id}
                type="button"
                data-sparkle-variant="subtle"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setAnalyticsTab(tab.id)}
                className={`group st-focus-ring relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 xl:px-3 py-2.5 text-[12.5px] xl:text-[13px] font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? tabIsNight
                      ? 'text-[#374578]'
                      : 'text-[#B83F59]'
                    : 'text-[#6E4458] hover:text-[#452637]'
                }`}
              >
                <AnalyticsSectionIcon tabId={tab.id} active={isActive} size={16} />
                <span>{displayLabel}</span>

                {isActive && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'analytics-road-marking-indicator'}
                    transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                    aria-hidden="true"
                    className={`absolute bottom-0 left-1.5 right-1.5 flex h-[3.5px] items-center justify-center overflow-hidden rounded-t-[3px] ${
                      tabIsNight ? 'bg-[#374578]' : 'bg-[#B83F59]'
                    }`}
                  >
                    <span className="h-[1.5px] w-full border-t border-dashed border-[#F5D9A6]" />
                  </motion.span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* 3. Viewport-Level Analytical Split Workspace (Scrollable Left Canvas + Single Persistent Map Right) */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <main
          ref={mainScrollRef}
          className={`flex-1 min-w-0 h-full overflow-y-auto st-scroll-blossom px-4 py-6 md:pl-[84px] transition-colors duration-300 ${
            mapOpen ? 'md:pr-5' : 'md:pr-8'
          } ${isNightTab ? 'bg-[#F6F7FC]' : 'bg-[#FFF9F6]'}`}
        >
          <div className={`mx-auto pb-16 ${mapOpen ? 'max-w-[960px]' : 'max-w-[1400px]'}`}>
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
                {activeTab === 'overview' && (
                  <SafetyOverviewSection
                    analytics={analytics}
                    filteredSegments={filteredSegments}
                  />
                )}

                {activeTab !== 'overview' && (
                  <Suspense fallback={<SectionLoadingFallback />}>
                    {activeTab === 'speed' && (
                      <SpeedIntelligenceSection
                        analytics={analytics}
                        filteredSegments={filteredSegments}
                      />
                    )}
                    {activeTab === 'risk' && (
                      <RiskIntelligenceSection
                        analytics={analytics}
                        filteredSegments={filteredSegments}
                      />
                    )}
                    {activeTab === 'roadaudit' && (
                      <RoadAuditSection
                        analytics={analytics}
                        filteredSegments={filteredSegments}
                      />
                    )}
                    {activeTab === 'speedguard' && <SpeedGuardSection analytics={analytics} />}
                    {activeTab === 'signaudit' && (
                      <SignAuditSection
                        analytics={analytics}
                        filteredSegments={filteredSegments}
                      />
                    )}
                    {activeTab === 'nightsight' && (
                      <NightSightSection
                        analytics={analytics}
                        filteredSegments={filteredSegments}
                      />
                    )}
                    {activeTab === 'crashes' && <CrashIntelligenceSection analytics={analytics} />}
                    {activeTab === 'validation' && (
                      <ValidationUncertaintySection analytics={analytics} />
                    )}
                  </Suspense>
                )}
              </motion.div>
            </AnimatePresence>

            <AppModuleFooter
              dataStatusLabel={
                isBackendConfigured() && !analytics.isPreviewScreeningData
                  ? 'Connected SpeedTwin MERN backend'
                  : 'Preliminary corridor assessment'
              }
              moduleNote={
                isBackendConfigured() && !analytics.isPreviewScreeningData
                  ? 'Live MongoDB corridor assessments alongside OpenStreetMap highway geometry and V11 scientific provenance. Unverified posted limits, historical crashes, and independent field trials remain transparently disclosed.'
                  : 'Analytical outputs reflect preliminary screening benchmarks alongside OpenStreetMap highway geometry. Live telemetry, crash records, and independent validation studies appear only when field datasets are connected.'
              }
            />
          </div>
        </main>

        {/* Single Persistent Reused MapLibre GL JS 5.24.1 WebGL1 Viewport Split Pane (ZERO extra WebGL contexts!) */}
        <aside
          aria-label="Contextual corridor map split view"
          aria-hidden={!mapOpen}
          data-analytics-map-split={mapOpen ? 'open' : 'closed'}
          className={
            mapOpen
              ? `fixed inset-x-0 bottom-0 top-[112px] z-30 p-3 bg-[#FFF9F6]/95 backdrop-blur-xs
                 lg:static lg:inset-auto lg:z-10 lg:h-full lg:w-[43%] lg:min-w-[400px] lg:max-w-[600px] lg:shrink-0 lg:border-l lg:p-3.5 lg:backdrop-blur-none ${
                   isNightTab
                     ? 'lg:border-[#CFD5E8] lg:bg-[#F1F3FA]'
                     : 'lg:border-[#E3A7AF]/75 lg:bg-[#FFF5F2]'
                 }`
              : 'pointer-events-none invisible fixed right-0 top-[120px] -z-10 h-[480px] w-[500px] opacity-0'
          }
        >
          <AnalyticsCorridorMap
            analytics={analytics}
            filteredIds={filteredIds}
            highlightedSegmentIds={highlightedSegmentIds}
            visualMode={mapVisualMode}
            title={mapTitle}
            contextNote={mapContextNote}
            isOpen={mapOpen}
            focusGroupSeq={focusGroupSeq}
            onClose={closeMap}
            onInspectSegment={(segId) => openSegmentInspector(segId, { focusMap: false })}
          />
        </aside>
      </div>

      {/* 4. Single Suspended Detail Panel Host, Segment Inspector & Segment Comparison Drawer */}
      <SuspendedDetailPanelHost
        panel={detailPanel}
        mapOpen={mapOpen}
        onClose={closeDetailPanel}
      />
      <AnalyticsSegmentInspector analytics={analytics} />
      <SegmentCompareDrawer analytics={analytics} />
    </div>
  );
}

export default function AnalyticsWorkspace() {
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const corridorBundle = useAppStore((s) => s.mapBundle);
  const loadingBundle = useAppStore((s) => s.loadingBundle);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const initializeDashboard = useAppStore((s) => s.initializeDashboard);
  const activeTab = useAppStore((s) => s.analytics.activeTab);
  const contextFilter = useAppStore((s) => s.analytics.contextFilter);
  const riskFilter = useAppStore((s) => s.analytics.riskFilter);

  const backendLive = isBackendConfigured();
  const hasLiveBundleForCorridor = Boolean(
    corridorBundle && (!activeCorridorId || corridorBundle.corridor?.id === activeCorridorId)
  );

  const analytics = useMemo(() => {
    if (backendLive && !hasLiveBundleForCorridor) return null;
    return buildCorridorAnalytics(activeCorridorId, corridorBundle);
  }, [backendLive, hasLiveBundleForCorridor, activeCorridorId, corridorBundle]);

  const filteredSegments = useMemo(
    () => (analytics ? filterAnalyticsSegments(analytics.segments, { contextFilter, riskFilter }) : []),
    [analytics, contextFilter, riskFilter]
  );

  if (backendLive && !analytics) {
    if (errorMessage && !loadingBundle) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#FFF9F6] p-6 md:pl-[84px] text-center text-[#452637]">
          <div className="max-w-md rounded-[16px] border border-[#E3A7AF] bg-[#FFFDFB] p-6 shadow-[0_14px_38px_rgba(69,38,55,0.12)]">
            <div className="font-editorial text-[20px] font-semibold text-[#452637]">
              Unable to load live corridor analytics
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
      <div className="h-full w-full bg-[#FFF9F6] p-6 md:pl-[84px]">
        <div className="mx-auto max-w-[1400px] pt-8">
          <SectionLoadingFallback />
        </div>
      </div>
    );
  }

  return (
    <AnalyticsStudioProvider activeTab={activeTab} corridorId={analytics.corridor.id}>
      <AnalyticsWorkspaceShell
        analytics={analytics}
        filteredSegments={filteredSegments}
      />
    </AnalyticsStudioProvider>
  );
}
