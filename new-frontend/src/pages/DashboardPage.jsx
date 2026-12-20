import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Compass, Map as MapIcon, Satellite, Box, X } from 'lucide-react';
import DashboardNavigation from '../components/DashboardNavigation.jsx';
import CorridorHeader from '../components/CorridorHeader.jsx';
import CorridorMap from '../components/CorridorMap.jsx';
import MapControls from '../components/MapControls.jsx';
import SegmentSummary from '../components/SegmentSummary.jsx';
import SegmentTimeline from '../components/SegmentTimeline.jsx';
import SegmentInspectorDrawer from '../components/SegmentInspectorDrawer.jsx';
import AnalysisWorkspace from '../components/AnalysisWorkspace.jsx';
import LiveDriveView from '../components/LiveDriveView.jsx';
import ExploreWorkspace from '../components/explore/ExploreWorkspace.jsx';
import AnalyticsWorkspace from '../components/analytics/AnalyticsWorkspace.jsx';
import StrategyWorkspace from '../components/strategy/StrategyWorkspace.jsx';
import ReportsWorkspace from '../components/reports/ReportsWorkspace.jsx';
import OpeningSequence from '../components/OpeningSequence.jsx';
import {
  StatusBanner,
  useDocumentVisible,
  useReducedMotionPref,
} from '../components/MotionPrimitives.jsx';
import { DECISION_META } from '../adapters/previewDataAdapter.js';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_TRANSITION,
  MODULE_TRANSITION_VARIANTS,
  getModuleDirection,
} from '../motion/motionTokens.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import { useAppStore } from '../store/useAppStore.js';

const UPCOMING_MODULES = {};

const ALL_FULLSCREEN_MODES = [
  { id: 'street', label: 'Street', icon: MapIcon },
  { id: 'satellite', label: 'Satellite', icon: Satellite },
  { id: '3d', label: '3D', icon: Box },
];

const FULLSCREEN_MODES = FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN
  ? ALL_FULLSCREEN_MODES
  : ALL_FULLSCREEN_MODES.filter((m) => m.id !== '3d');

export default function DashboardPage() {
  const rootRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const reducedMotion = useReducedMotionPref();
  // Keeps document.documentElement.dataset.tabHidden synced for ambient animation pausing
  useDocumentVisible();

  const initializeDashboard = useAppStore((s) => s.initializeDashboard);
  const mapBundle = useAppStore((s) => s.mapBundle);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const loadingBundle = useAppStore((s) => s.loadingBundle);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const activeNav = useAppStore((s) => s.activeNav);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const setDecisionFilter = useAppStore((s) => s.setDecisionFilter);
  const inspectorCollapsed = useAppStore((s) => s.inspectorCollapsed);
  const inspectorDrawerOpen = useAppStore((s) => s.inspectorDrawerOpen);
  const analysisWorkspaceOpen = useAppStore((s) => s.analysisWorkspaceOpen);
  const mapMode = useAppStore((s) => s.mapMode);
  const setMapMode = useAppStore((s) => s.setMapMode);
  const introComplete = useAppStore((s) => s.introComplete);
  const setIntroComplete = useAppStore((s) => s.setIntroComplete);

  // Track directional navigation across modules (left-to-right vs right-to-left)
  const prevNavRef = useRef(activeNav);
  const navDirectionRef = useRef(1);
  if (prevNavRef.current !== activeNav) {
    navDirectionRef.current = getModuleDirection(prevNavRef.current, activeNav);
    prevNavRef.current = activeNav;
  }
  const navDirection = navDirectionRef.current;

  useEffect(() => {
    initializeDashboard();
  }, [initializeDashboard]);

  // Ensure persistent Overview map resizes cleanly whenever returning to Overview
  useEffect(() => {
    if (activeNav !== 'overview') return undefined;
    const raf = requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
    return () => cancelAnimationFrame(raf);
  }, [activeNav, isFullscreen, inspectorCollapsed]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Global Escape handler: cleanly return from segment inspection to full corridor overview
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (activeNav !== 'overview') return;
      if (inspectorDrawerOpen || analysisWorkspaceOpen) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      if (selectedSegmentId) {
        deselectSegment();
      } else if (decisionFilter !== 'ALL') {
        setDecisionFilter('ALL');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeNav,
    selectedSegmentId,
    decisionFilter,
    inspectorDrawerOpen,
    analysisWorkspaceOpen,
    deselectSegment,
    setDecisionFilter,
  ]);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      rootRef.current?.requestFullscreen?.().catch(() => {
        setIsFullscreen((prev) => !prev);
      });
    } else {
      document.exitFullscreen?.().catch(() => {
        setIsFullscreen(false);
      });
    }
  }, []);

  const handleIntroComplete = useCallback(() => {
    setIntroComplete(true);
  }, [setIntroComplete]);

  const selectedSegment = useMemo(() => {
    if (!mapBundle?.segments?.length || !selectedSegmentId) return null;
    return mapBundle.segments.find((s) => s.id === selectedSegmentId) || null;
  }, [mapBundle, selectedSegmentId]);

  const isOverview = activeNav === 'overview';
  const isLiveDrive = activeNav === 'live-drive';
  const isExplore = activeNav === 'explore';
  const isAnalytics = activeNav === 'analytics';
  const isStrategy = activeNav === 'strategy';
  const isReports = activeNav === 'reports';
  const upcomingMeta = UPCOMING_MODULES[activeNav] || null;
  const activeFilterMeta = decisionFilter !== 'ALL' ? DECISION_META[decisionFilter] : null;
  const showEntrance = reducedMotion || introComplete;

  return (
    <div
      ref={rootRef}
      className="st-backdrop-gradient relative flex h-[100dvh] w-full flex-col overflow-hidden text-[#E3E4E5]"
    >
      {/* Signature Cinematic Opening Experience (loads live map underneath in parallel) */}
      <OpeningSequence onComplete={handleIntroComplete} />

      {/* 1 & 2. Persistent Global Navigation + Contextual Overview Corridor Header */}
      {!isFullscreen && (
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: -18 }}
          animate={showEntrance ? { opacity: 1, y: 0 } : { opacity: 0, y: -18 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { duration: 0.46, delay: 0.03, ease: MOTION_EASE.gentle }
          }
          className="relative z-40 shrink-0 will-change-transform"
        >
          <DashboardNavigation />
          <AnimatePresence initial={false}>
            {isOverview && (
              <motion.div
                key="overview-corridor-header"
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { duration: 0.24, ease: MOTION_EASE.gentle }
                }
                className="overflow-hidden"
              >
                <CorridorHeader corridor={mapBundle?.corridor} />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}

      {/* 3. Dedicated Directional Module Workspace (zero blank frames, persistent Overview WebGL map) */}
      <main
        className={`relative flex flex-1 min-h-0 overflow-hidden ${
          !isOverview && !isFullscreen ? 'pb-[58px] md:pb-0' : ''
        }`}
      >
        {/* Persistent Overview Geospatial Layer — never destroys/recreates WebGL CorridorMap */}
        <motion.div
          aria-hidden={!isOverview}
          initial={false}
          animate={
            isOverview
              ? { opacity: 1, x: 0 }
              : reducedMotion
                ? { opacity: 0, x: 0 }
                : { opacity: 0, x: -16 }
          }
          transition={
            reducedMotion
              ? { duration: 0 }
              : {
                  duration: isOverview ? MOTION_DURATION.page : MOTION_DURATION.pageExit,
                  ease: isOverview ? MOTION_EASE.gentle : MOTION_EASE.inOut,
                }
          }
          className={`absolute inset-0 flex h-full w-full will-change-transform ${
            isOverview ? 'z-10 pointer-events-auto' : 'z-0 pointer-events-none'
          }`}
        >
          {/* Dedicated Full-Height Geospatial Workspace */}
          <section
            aria-label="Interactive highway corridor map workspace"
            className="relative flex-1 min-w-0 h-full overflow-hidden"
          >
            <CorridorMap bundle={mapBundle} />

            {/* Distraction-Free Fullscreen Floating Header */}
            {isFullscreen && (
              <div className="pointer-events-auto absolute left-3 top-3 z-20 flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#484A4E] bg-[#232426] px-3 py-1.5 shadow-2xl">
                  <span className="font-display text-xs font-extrabold text-[#F5F5F3]">
                    {mapBundle?.corridor?.code}
                  </span>
                  <div className="h-3.5 w-px bg-[#393A3D]" />
                  <div className="flex items-center gap-0.5">
                    {FULLSCREEN_MODES.map((m) => {
                      const Icon = m.icon;
                      const active = mapMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMapMode(m.id)}
                          className={`st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'bg-[#C2F75B] text-[#151A0E]'
                              : 'text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {selectedSegment && (
                  <SegmentSummary bundle={mapBundle} segment={selectedSegment} compactFloating />
                )}
              </div>
            )}

            {/* Accessible Vertical Map & Camera Controls Rail */}
            <div className="pointer-events-auto absolute right-3 top-3 sm:right-4 sm:top-4 z-20">
              <MapControls
                onToggleFullscreen={handleToggleFullscreen}
                isFullscreen={isFullscreen}
              />
            </div>

            {/* Active Decision Category Filter Indicator */}
            <AnimatePresence>
              {decisionFilter !== 'ALL' && !isFullscreen && (
                <motion.div
                  initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
                  transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.popover}
                  className="pointer-events-auto absolute left-3 top-3 z-20 flex items-center gap-2 rounded-xl border border-[#484A4E] bg-[#232426] px-3 py-1.5 text-xs text-[#E3E4E5] shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: activeFilterMeta?.color || '#32D296' }}
                  />
                  <span className="font-medium">
                    Showing{' '}
                    <strong className="font-display font-bold text-[#F5F5F3]">
                      {activeFilterMeta?.label || decisionFilter.replace('_', ' ')}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setDecisionFilter('ALL')}
                    aria-label="Reset category filter"
                    className="st-interactive ml-0.5 inline-flex items-center gap-1 rounded-md bg-[#303925] px-1.5 py-0.5 text-[11px] font-semibold text-[#C2F75B] hover:bg-[#393A3D] cursor-pointer"
                  >
                    <span>Reset</span>
                    <X className="h-3 w-3" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Subtle Corridor Switching Status Pill (Non-blocking, zero spinners) */}
            <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2">
              <StatusBanner visible={Boolean(loadingBundle && mapBundle)} tone="success">
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#C2F75B] animate-pulse" />
                  <span>Updating corridor geometry...</span>
                </span>
              </StatusBanner>
            </div>

            {/* Error Banner */}
            <div className="pointer-events-auto absolute left-1/2 top-4 z-40 -translate-x-1/2">
              <StatusBanner visible={Boolean(errorMessage)} tone="error">
                {errorMessage}
              </StatusBanner>
            </div>
          </section>

          {/* Dedicated Collapsible Dark-Teal Right Inspector (Coordinated slide-in entrance) */}
          <AnimatePresence initial={false}>
            {!isFullscreen && !inspectorCollapsed && (
              <motion.div
                key="overview-right-inspector"
                initial={reducedMotion ? false : { opacity: 0, x: 32 }}
                animate={showEntrance ? { opacity: 1, x: 0 } : { opacity: 0, x: 32 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { duration: 0.46, delay: introComplete ? 0 : 0.14, ease: MOTION_EASE.gentle }
                }
                className="hidden md:flex md:w-[316px] lg:w-[340px] shrink-0 border-l border-[#393A3D] bg-[#1C1D1F] p-2.5 will-change-transform"
              >
                <SegmentSummary
                  bundle={mapBundle}
                  segment={selectedSegment}
                  loading={loadingBundle}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* Directional Animated Non-Overview Modules (Overlapping cross-glide, zero blank frames, rapid-switch safe) */}
        <AnimatePresence mode="popLayout" custom={navDirection} initial={false}>
          {!isOverview && (
            <motion.section
              key={activeNav}
              custom={navDirection}
              variants={reducedMotion ? undefined : MODULE_TRANSITION_VARIANTS}
              initial={reducedMotion ? { opacity: 1 } : 'initial'}
              animate={reducedMotion ? { opacity: 1 } : 'animate'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              aria-label={
                isLiveDrive
                  ? 'Live Drive highway navigation mode'
                  : isExplore
                    ? 'SpeedTwin Corridor Explorer workspace'
                    : isAnalytics
                      ? 'SpeedTwin Analytics intelligence workspace'
                      : isStrategy
                        ? 'SpeedTwin Strategy and Intervention Intelligence workspace'
                        : 'SpeedTwin Reports and Engineering Documentation workspace'
              }
              className={`absolute inset-0 z-20 flex-1 min-w-0 h-full overflow-hidden will-change-transform ${
                isLiveDrive ? 'bg-[#F4F6F4]' : 'bg-[#171819]'
              }`}
            >
              {isLiveDrive ? (
                <LiveDriveView
                  bundle={mapBundle}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={handleToggleFullscreen}
                />
              ) : isExplore ? (
                <ExploreWorkspace />
              ) : isAnalytics ? (
                <AnalyticsWorkspace />
              ) : isStrategy ? (
                <StrategyWorkspace />
              ) : isReports ? (
                <ReportsWorkspace />
              ) : null}
            </motion.section>
          )}
        </AnimatePresence>

        {/* Upcoming Navigation Module Overlay */}
        <AnimatePresence>
          {upcomingMeta && (
            <motion.div
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.panel}
              className="absolute inset-0 z-30 flex items-center justify-center bg-[#232426]/85 p-6"
            >
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 10, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { duration: 0.34, ease: MOTION_EASE.gentle }
                }
                className="w-full max-w-md rounded-3xl border border-[#484A4E] bg-[#2B2C2F] p-7 text-center shadow-2xl"
              >
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#303925] text-[#C2F75B]">
                  <Compass className="h-6 w-6" />
                </div>
                <div className="text-[11px] font-semibold tracking-[0.2em] text-[#C2F75B] uppercase">
                  Upcoming Module
                </div>
                <h2 className="mt-1.5 font-display text-2xl font-bold text-[#F5F5F3]">
                  {upcomingMeta.title}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[#B8BBC0]">
                  {upcomingMeta.description}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveNav('overview')}
                  className="st-interactive st-focus-ring mt-6 inline-flex items-center gap-2 rounded-xl bg-[#C2F75B] px-5 py-2.5 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Return to Overview Dashboard</span>
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* 4. Compact Bottom Corridor Profile & Mobile Dock (Coordinated upward reveal) */}
      <AnimatePresence initial={false}>
        {!isFullscreen && isOverview && (
          <motion.footer
            key="overview-bottom-profile"
            initial={reducedMotion ? false : { opacity: 0, y: 24 }}
            animate={showEntrance ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 14, transition: { duration: 0.2, ease: MOTION_EASE.out } }
            }
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: 0.46, delay: introComplete ? 0.04 : 0.22, ease: MOTION_EASE.gentle }
            }
            className="relative z-20 shrink-0 border-t border-[#393A3D] bg-[#1C1D1F] px-3 py-2 md:px-4 md:py-2 pb-[64px] md:pb-2 space-y-2 will-change-transform"
          >
            <div className="md:hidden">
              <SegmentSummary bundle={mapBundle} segment={selectedSegment} />
            </div>
            <SegmentTimeline bundle={mapBundle} />
          </motion.footer>
        )}
      </AnimatePresence>

      {/* Expandable Detailed Evidence Inspector Drawer */}
      <SegmentInspectorDrawer bundle={mapBundle} segment={selectedSegment} />

      {/* Expandable Secondary Analytics Workspace */}
      <AnalysisWorkspace bundle={mapBundle} />
    </div>
  );
}
