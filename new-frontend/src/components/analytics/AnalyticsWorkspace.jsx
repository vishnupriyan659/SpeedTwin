import React, { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUpRight,
  GitCompare,
  RotateCcw,
  SlidersHorizontal,
  Crosshair,
} from 'lucide-react';
import {
  ANALYTICS_TABS,
  RISK_FILTER_OPTIONS,
  SPEED_CONTEXT_FILTERS,
  buildCorridorAnalytics,
  filterAnalyticsSegments,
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
import DataProvenanceBadge from '../DataProvenanceBadge.jsx';
import { isBackendConfigured } from '../../services/speedtwinApiClient.js';
import SafetyOverviewSection from './sections/SafetyOverviewSection.jsx';
import AnalyticsSegmentInspector from './AnalyticsSegmentInspector.jsx';
import SegmentCompareDrawer from './SegmentCompareDrawer.jsx';

// Lazy-load secondary analytical sections for fast initial render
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

function SectionLoadingFallback() {
  return (
    <div className="space-y-4 rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="st-skeleton h-16 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="st-skeleton h-[260px] rounded-xl xl:col-span-5" />
        <div className="st-skeleton h-[260px] rounded-xl xl:col-span-7" />
      </div>
    </div>
  );
}

export default function AnalyticsWorkspace() {
  const reducedMotion = useReducedMotionPref();

  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const corridorBundle = useAppStore((s) => s.mapBundle);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);

  const activeTab = useAppStore((s) => s.analytics.activeTab);
  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const comparedSegmentIds = useAppStore((s) => s.analytics.comparedSegmentIds);
  const compareOpen = useAppStore((s) => s.analytics.compareOpen);
  const contextFilter = useAppStore((s) => s.analytics.contextFilter);
  const riskFilter = useAppStore((s) => s.analytics.riskFilter);

  const setAnalyticsTab = useAppStore((s) => s.setAnalyticsTab);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const clearAnalyticsSelection = useAppStore((s) => s.clearAnalyticsSelection);
  const setAnalyticsContextFilter = useAppStore((s) => s.setAnalyticsContextFilter);
  const setAnalyticsRiskFilter = useAppStore((s) => s.setAnalyticsRiskFilter);
  const resetAnalyticsFilters = useAppStore((s) => s.resetAnalyticsFilters);
  const setAnalyticsCompareOpen = useAppStore((s) => s.setAnalyticsCompareOpen);

  const analytics = useMemo(
    () => buildCorridorAnalytics(activeCorridorId, corridorBundle),
    [activeCorridorId, corridorBundle]
  );

  const filteredSegments = useMemo(
    () => filterAnalyticsSegments(analytics.segments, { contextFilter, riskFilter }),
    [analytics.segments, contextFilter, riskFilter]
  );

  const hasActiveFilters = contextFilter !== 'all' || riskFilter !== 'ALL';

  const prevTabRef = useRef(activeTab);
  const tabDirectionRef = useRef(1);
  if (prevTabRef.current !== activeTab) {
    const prevIdx = ANALYTICS_TABS.findIndex((t) => t.id === prevTabRef.current);
    const nextIdx = ANALYTICS_TABS.findIndex((t) => t.id === activeTab);
    tabDirectionRef.current = nextIdx >= prevIdx ? 1 : -1;
    prevTabRef.current = activeTab;
  }
  const tabDirection = tabDirectionRef.current;

  // Escape unlocks segment selection or closes comparison modal cleanly
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (compareOpen) {
        setAnalyticsCompareOpen(false);
      } else if (selectedSegmentId) {
        clearAnalyticsSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [compareOpen, selectedSegmentId, setAnalyticsCompareOpen, clearAnalyticsSelection]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#171819] text-[#F5F5F3]">
      {/* 1. Compact Contextual Analytics Toolbar */}
      <div className="shrink-0 border-b border-[#393A3D] bg-[#212224] px-4 py-2.5 md:px-6">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3">
          {/* Left: Corridor Selector + Data Mode Context */}
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-1 rounded-xl border border-[#393A3D] bg-[#1C1D1F] p-1">
              {corridors.map((c) => {
                const active = c.id === activeCorridorId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCorridor(c.id)}
                    className={`st-interactive st-focus-ring rounded-lg px-2.5 py-1 font-display text-xs font-bold cursor-pointer ${
                      active
                        ? 'bg-[#C2F75B] text-[#151A0E]'
                        : 'text-[#B8BBC0] hover:text-[#F5F5F3]'
                    }`}
                  >
                    {c.code}
                  </button>
                );
              })}
            </div>

            <div className="hidden sm:block h-4 w-px bg-[#393A3D]" />

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm">
                <h1 className="truncate font-display font-bold text-[#F5F5F3]">
                  {analytics.corridor.name}
                </h1>
                <span className="hidden md:inline text-[#797D84]">·</span>
                <span className="hidden md:inline text-xs text-[#B8BBC0]">
                  {analytics.corridor.district}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#A1A5AC]">
                <DataProvenanceBadge
                  state={isBackendConfigured() ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                  compact
                />
                <span>Preliminary corridor screening &amp; V10 safety modules</span>
              </div>
            </div>
          </div>

          {/* Right: Filters, Compare Segments & Cross-Module Navigation */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Compact Filter Selects */}
            <div className="flex items-center gap-1.5">
              <SlidersHorizontal className="hidden sm:block h-3.5 w-3.5 text-[#A1A5AC]" />
              <select
                aria-label="Filter by road context"
                value={contextFilter}
                onChange={(e) => setAnalyticsContextFilter(e.target.value)}
                className="st-focus-ring rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1 text-[11px] font-medium text-[#E3E4E5] cursor-pointer"
              >
                {SPEED_CONTEXT_FILTERS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by screening risk category"
                value={riskFilter}
                onChange={(e) => setAnalyticsRiskFilter(e.target.value)}
                className="st-focus-ring rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1 text-[11px] font-medium text-[#E3E4E5] cursor-pointer"
              >
                {RISK_FILTER_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAnalyticsFilters}
                  className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg border border-[#C2F75B]/45 bg-[#303925] px-2 py-1 text-[11px] font-semibold text-[#C2F75B] hover:bg-[#38442B] cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {comparedSegmentIds.length > 0 && (
              <button
                type="button"
                onClick={() => setAnalyticsCompareOpen(true)}
                disabled={comparedSegmentIds.length < 2}
                title={
                  comparedSegmentIds.length < 2
                    ? 'Select at least 2 segments to compare'
                    : 'Open side-by-side segment comparison'
                }
                className={`st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  comparedSegmentIds.length >= 2
                    ? 'border-[#C2F75B]/55 bg-[#303925] text-[#C2F75B] hover:bg-[#38442B]'
                    : 'border-[#393A3D] bg-[#27282B] text-[#797D84] cursor-not-allowed'
                }`}
              >
                <GitCompare className="h-3.5 w-3.5" />
                <span>Compare ({comparedSegmentIds.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openCorridorInOverview(activeCorridorId, selectedSegmentId)}
              className="st-interactive st-focus-ring hidden sm:inline-flex items-center gap-1 rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-2.5 py-1.5 text-xs font-semibold text-[#E3E4E5] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
            >
              <span>Inspect in Overview</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                const topSeg =
                  analytics.priorityQueue?.[0] ||
                  filteredSegments[0] ||
                  analytics.segments?.[0];
                if (topSeg) {
                  setAnalyticsSelectedSegment(topSeg.id, { focusMap: true });
                }
              }}
              className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg bg-[#C2F75B] px-3 py-1.5 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] cursor-pointer shadow-[0_4px_14px_rgba(53,223,192,0.22)]"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>Analyse Priority Finding</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Secondary Navigation Bar (7 Analytical Sections, Smooth Travelling Mint Indicator) */}
      <nav
        aria-label="Analytics sections"
        className="shrink-0 border-b border-[#393A3D] bg-[#212224] px-4 md:px-6"
      >
        <div className="mx-auto flex max-w-[1480px] items-center gap-1 overflow-x-auto st-scroll">
          {ANALYTICS_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const isNight = tab.id === 'nightsight';
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAnalyticsTab(tab.id)}
                className={`st-focus-ring relative shrink-0 whitespace-nowrap px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? isNight
                    ? 'text-[#F5F5F3]'
                      : 'text-[#F5F5F3]'
                    : 'text-[#A1A5AC] hover:text-[#E3E4E5]'
                }`}
              >
                <span>{tab.label}</span>
                {isActive && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'analytics-subnav-underline'}
                    transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                    className={`absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full ${
                      isNight
                        ? 'bg-[#FFB547] shadow-[0_0_10px_rgba(129,140,248,0.65)]'
                        : 'bg-[#C2F75B] shadow-[0_0_10px_rgba(93,242,188,0.65)]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* 3. Main Scrollable Analytical Body */}
      <div className="flex-1 overflow-y-auto st-scroll px-4 py-5 md:px-6">
        <div className="mx-auto max-w-[1480px] pb-12">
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
              {activeTab === 'overview' && (
                <SafetyOverviewSection analytics={analytics} filteredSegments={filteredSegments} />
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
                    <NightSightSection analytics={analytics} filteredSegments={filteredSegments} />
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
            dataStatusLabel="Demonstration mode · Preliminary assessment"
            moduleNote="Analytical outputs reflect preliminary screening benchmarks alongside OpenStreetMap highway geometry. Live telemetry, crash records, and independent validation studies appear only when field datasets are connected."
          />
        </div>
      </div>

      {/* 4. Slide-In Analytical Segment Inspector & Segment Compare Drawer */}
      <AnalyticsSegmentInspector analytics={analytics} />
      <SegmentCompareDrawer analytics={analytics} />
    </div>
  );
}
