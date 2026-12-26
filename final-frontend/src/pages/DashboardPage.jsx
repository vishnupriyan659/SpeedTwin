import React, { Suspense, lazy, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ArrowUpRight } from 'lucide-react';
import DashboardNavigation from '../components/DashboardNavigation.jsx';
import FloatingNavDock from '../components/FloatingNavDock.jsx';
import FloatingCorridorPanel from '../components/FloatingCorridorPanel.jsx';
import CorridorHeader from '../components/CorridorHeader.jsx';
import CorridorMap from '../components/CorridorMap.jsx';
import MapControls from '../components/MapControls.jsx';
import SegmentSummary, {
  DECISION_TEXT_ON_BLOSSOM,
  SafetyStatusGlyph,
} from '../components/SegmentSummary.jsx';
import SegmentTimeline from '../components/SegmentTimeline.jsx';
import SegmentInspectorDrawer from '../components/SegmentInspectorDrawer.jsx';
import OpeningSequence from '../components/OpeningSequence.jsx';
import CustomNavigationCursor from '../components/CustomNavigationCursor.jsx';
import HomeWorkspace from '../components/home/HomeWorkspace.jsx';
import WorkspaceTransitionAccent from '../components/WorkspaceTransitionAccent.jsx';
import { getBackendConnectivityMode } from '../services/speedtwinApiClient.js';
import { subscribeGeolocationPermission } from '../utils/geolocationPermission.js';

const AnalysisWorkspace = lazy(() => import('../components/AnalysisWorkspace.jsx'));
const LiveDriveView = lazy(() => import('../components/LiveDriveView.jsx'));
const ExploreWorkspace = lazy(() => import('../components/explore/ExploreWorkspace.jsx'));
const AnalyticsWorkspace = lazy(() => import('../components/analytics/AnalyticsWorkspace.jsx'));
const StrategyWorkspace = lazy(() => import('../components/strategy/StrategyWorkspace.jsx'));
const ReportsWorkspace = lazy(() => import('../components/reports/ReportsWorkspace.jsx'));

import {
  StatusBanner,
  useDocumentVisible,
  useReducedMotionPref,
} from '../components/MotionPrimitives.jsx';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MODULE_TRANSITION_VARIANTS,
  getModuleDirection,
} from '../motion/motionTokens.js';
import { useAppStore } from '../store/useAppStore.js';

const FULLSCREEN_MODES = [
  { id: 'street', label: 'Street' },
  { id: 'satellite', label: 'Satellite' },
  { id: '3d', label: '3D' },
];

/**
 * SpeedTwin Cartographic Application Shell
 *
 * Overview uses a Pastel Editorial floating & draggable geographical workspace:
 * - Full-viewport uninterrupted MapLibre GL JS geographical canvas (Street | Satellite | 3D)
 * - Floating vertical left icon-only Navigation Dock
 * - Floating top Search & Basemap/Camera islands
 * - Floating, draggable & collapsible Corridor Information Panel (bottom sheet on mobile)
 * - Compact floating & movable Corridor Road Profile
 *
 * All other modules (Explore, Analytics, Live Drive, Strategy, Reports) remain untouched.
 */
export default function DashboardPage() {
  const rootRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [explicitDemoAccepted, setExplicitDemoAccepted] = useState(false);
  const reducedMotion = useReducedMotionPref();
  useDocumentVisible();

  const initializeDashboard = useAppStore((s) => s.initializeDashboard);
  const mapBundle = useAppStore((s) => s.mapBundle);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const loadingBundle = useAppStore((s) => s.loadingBundle);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const activeNav = useAppStore((s) => s.activeNav);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const setDecisionFilter = useAppStore((s) => s.setDecisionFilter);
  const inspectorDrawerOpen = useAppStore((s) => s.inspectorDrawerOpen);
  const setInspectorDrawerOpen = useAppStore((s) => s.setInspectorDrawerOpen);
  const analysisWorkspaceOpen = useAppStore((s) => s.analysisWorkspaceOpen);
  const mapMode = useAppStore((s) => s.mapMode);
  const setMapMode = useAppStore((s) => s.setMapMode);
  const introComplete = useAppStore((s) => s.introComplete);
  const setIntroComplete = useAppStore((s) => s.setIntroComplete);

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

  // Passively track browser geolocation permission via Permissions API (strictly read-only, never prompts)
  useEffect(() => {
    return subscribeGeolocationPermission();
  }, []);

  // Close mobile workspace sheet when switching away from Overview or entering fullscreen
  useEffect(() => {
    if (activeNav !== 'overview' || isFullscreen) {
      setMobileDrawerOpen(false);
    }
  }, [activeNav, isFullscreen]);

  // Keep map viewport synchronized on mode transitions
  useEffect(() => {
    if (activeNav !== 'overview') return undefined;
    const raf = requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
    const timer = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 280);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [activeNav, isFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Global Escape handler: cleanly dismisses sheet, segment inspection, or active risk filter
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (activeNav !== 'overview') return;
      if (inspectorDrawerOpen || analysisWorkspaceOpen) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      if (mobileDrawerOpen) {
        setMobileDrawerOpen(false);
      } else if (selectedSegmentId) {
        deselectSegment();
      } else if (decisionFilter !== 'ALL') {
        setDecisionFilter('ALL');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeNav,
    mobileDrawerOpen,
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

  const isHome = activeNav === 'home';
  const isOverview = activeNav === 'overview';
  const isLiveDrive = activeNav === 'live-drive';
  const isExplore = activeNav === 'explore';
  const isAnalytics = activeNav === 'analytics';
  const isStrategy = activeNav === 'strategy';
  const isReports = activeNav === 'reports';
  const prodBackendUnconfigured = getBackendConnectivityMode() === 'PRODUCTION_BACKEND_UNCONFIGURED';

  return (
    <div
      ref={rootRef}
      className={`st-app-shell relative h-[100dvh] w-full overflow-hidden bg-[#FCE5E4] text-[#452637] ${
        isOverview ? 'st-overview-shell bg-[#FFD5D5]' : isHome ? 'bg-[#FFF6F3]' : ''
      }`}
    >
      {/* Sporty Two-Door Coupe Custom Cursor (Home + all 6 modules, fine-pointer only) */}
      <CustomNavigationCursor />

      {/* Sunlit Pastel Miniature-World Cinematic Introduction */}
      <OpeningSequence onComplete={handleIntroComplete} />

      {/* Lightweight Module-Specific Transition Accents (380–460ms, non-blocking) */}
      <WorkspaceTransitionAccent activeNav={activeNav} introComplete={introComplete} />

      {/* Persistent Approved Floating Side Navigation Dock across ALL modules (Desktop / Tablet) */}
      {!isFullscreen && <FloatingNavDock />}

      {/* Global Navigation Companion (AuthModal + Mobile Bottom Bar) */}
      {!isFullscreen && <DashboardNavigation />}

      {/* Production Unconfigured Backend Notice (Explicit Preview Consent) */}
      {prodBackendUnconfigured && !explicitDemoAccepted && !isFullscreen && (
        <div
          role="alert"
          className="fixed left-1/2 top-16 z-50 -translate-x-1/2 flex max-w-[min(560px,calc(100vw-32px))] items-center gap-3 rounded-[10px] border border-[#E3A7AF] bg-[#FFD5D5] px-4 py-2 text-[12px] text-[#452637] shadow-[0_12px_28px_rgba(69,38,55,0.18)]"
        >
          <span>
            <strong className="font-semibold">Live server unavailable:</strong> Database sync is
            paused in this preview build.
          </span>
          <button
            type="button"
            onClick={() => setExplicitDemoAccepted(true)}
            className="shrink-0 rounded-[7px] border border-[#9E324A] bg-[#B83F59] px-2.5 py-1 text-[11px] font-semibold text-[#FFF7F7] hover:bg-[#9E324A] cursor-pointer"
          >
            Continue in preview
          </button>
        </div>
      )}

      {/* FULL-VIEWPORT FLOATING & DRAGGABLE OVERVIEW WORKSPACE */}
      <motion.div
        aria-hidden={!isOverview}
        initial={false}
        animate={isOverview ? { opacity: 1 } : { opacity: 0 }}
        transition={
          reducedMotion
            ? { duration: 0 }
            : {
                duration: isOverview ? MOTION_DURATION.page : MOTION_DURATION.pageExit,
                ease: isOverview ? MOTION_EASE.expo : MOTION_EASE.inOut,
              }
        }
        className={`absolute inset-0 h-full w-full bg-[#FFD5D5] ${
          isOverview ? 'z-10 pointer-events-auto' : 'z-0 pointer-events-none'
        }`}
      >
        {/* 1. UNINTERRUPTED FULL-VIEWPORT GEOGRAPHICAL MAP CANVAS */}
        <main
          aria-label="Interactive highway corridor digital twin map"
          className="relative h-full w-full overflow-hidden bg-[#FFD5D5]"
        >
          <CorridorMap bundle={mapBundle} />

          {/* Non-blocking Corridor Switching / Error Notices */}
          <div className="pointer-events-none absolute left-1/2 top-16 z-30 -translate-x-1/2">
            <StatusBanner visible={Boolean(loadingBundle && mapBundle)} tone="success">
              <span>Updating corridor geometry...</span>
            </StatusBanner>
          </div>
          <div className="pointer-events-auto absolute left-1/2 top-16 z-30 -translate-x-1/2">
            <StatusBanner visible={Boolean(errorMessage)} tone="error">
              {errorMessage}
            </StatusBanner>
          </div>

          {/* Fullscreen Minimal Controls (Browser fullscreen mode only) */}
          {isFullscreen && (
            <>
              <div className="pointer-events-auto fixed left-4 top-4 z-30 flex flex-col gap-2.5">
                <div className="flex items-center gap-2 rounded-[10px] border border-[#E3A7AF] bg-[#FFD5D5] px-3 py-1.5 shadow-md">
                  <span className="font-display text-[13px] font-bold text-[#B83F59]">
                    {mapBundle?.corridor?.code}
                  </span>
                  <div className="h-3.5 w-px bg-[#E3A7AF]" />
                  <div className="flex items-center gap-0.5">
                    {FULLSCREEN_MODES.map((m) => {
                      const active = mapMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMapMode(m.id)}
                          className={`st-interactive st-focus-ring rounded-[6px] px-2.5 py-1 text-[11.5px] font-semibold cursor-pointer ${
                            active
                              ? 'bg-[#B83F59] text-[#FFF7F7]'
                              : 'text-[#452637] hover:bg-[#FFB3B8]'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {selectedSegment && (
                  <SegmentSummary
                    bundle={mapBundle}
                    segment={selectedSegment}
                    compactFloating
                  />
                )}
              </div>

              <div className="pointer-events-auto fixed right-4 top-4 z-30">
                <MapControls inline={false} />
              </div>
            </>
          )}
        </main>

        {/* 2–4. COORDINATED STAGE D/E FLOATING OVERVIEW WORKSPACE CHROME (Toolbar, Default-Collapsed Corridor Panel) */}
        {!isFullscreen && (
          <CorridorHeader
            corridor={mapBundle?.corridor}
            onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
          />
        )}

        {!isFullscreen && (
          <FloatingCorridorPanel
            bundle={mapBundle}
            selectedSegment={selectedSegment}
            loading={loadingBundle}
            mobileOpen={mobileDrawerOpen}
            onCloseMobile={() => setMobileDrawerOpen(false)}
          />
        )}

        {/* 5. MOBILE COMPACT SELECTED SEGMENT ACTION STRIP (above mobile road profile) */}
        <AnimatePresence>
          {!isFullscreen && selectedSegment && !mobileDrawerOpen && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              transition={{ duration: 0.2, ease: MOTION_EASE.out }}
              className="fixed bottom-[104px] left-3 right-3 z-30 overflow-hidden rounded-[12px] border border-[#E3A7AF] bg-[#FFD5D5] text-[#452637] shadow-[0_10px_28px_rgba(69,38,55,0.2)] md:hidden"
            >
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <SafetyStatusGlyph decision={selectedSegment.decision} size={11} />
                    <span className="truncate font-display text-[12.5px] font-bold text-[#452637]">
                      Segment {selectedSegment.segmentNumber}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 font-mono text-[10.5px] text-[#6E4458]">
                    <span>
                      {selectedSegment.startKm.toFixed(2)}–{selectedSegment.endKm.toFixed(2)} km
                    </span>
                    <span className="text-[#E3A7AF]">·</span>
                    <span
                      className="font-bold"
                      style={{
                        color: DECISION_TEXT_ON_BLOSSOM[selectedSegment.decision] || '#452637',
                      }}
                    >
                      {selectedSegment.preliminaryBenchmarkKmh !== null &&
                      selectedSegment.preliminaryBenchmarkKmh !== undefined
                        ? `${selectedSegment.preliminaryBenchmarkKmh} km/h`
                        : 'Pending'}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(true)}
                    className="st-focus-ring rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] px-2.5 py-1 text-[11px] font-semibold text-[#452637] cursor-pointer"
                  >
                    Inspect
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectorDrawerOpen(true)}
                    aria-label="Open full evidence drawer"
                    className="st-focus-ring inline-flex items-center gap-1 rounded-[7px] bg-[#B83F59] px-2.5 py-1 text-[11px] font-semibold text-[#FFF7F7] cursor-pointer"
                  >
                    <span>Evidence</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={deselectSegment}
                    aria-label="Clear segment selection"
                    className="st-focus-ring flex h-7 w-7 items-center justify-center rounded-[7px] text-[#6E4458] hover:bg-[#FFB3B8] hover:text-[#452637] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 6. COMPACT FLOATING & MOVABLE CORRIDOR ROAD PROFILE (Stage E staggered bottom rise) */}
        {!isFullscreen && mapBundle && <SegmentTimeline bundle={mapBundle} />}
      </motion.div>

      {/* NON-OVERVIEW WORKSPACES — mode="wait" guarantees outgoing WebGL contexts unmount cleanly before incoming ones initialize */}
      <AnimatePresence mode="wait" custom={navDirection} initial={false}>
        {!isOverview && (
          <motion.section
            key={activeNav}
            custom={navDirection}
            variants={reducedMotion ? undefined : MODULE_TRANSITION_VARIANTS}
            initial={reducedMotion ? { opacity: 1 } : 'initial'}
            animate={reducedMotion ? { opacity: 1 } : 'animate'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.16, ease: MOTION_EASE.out }}
            aria-label={
              isHome
                ? 'SpeedTwin Interactive Home Screen'
                : isLiveDrive
                  ? 'Live Drive highway navigation mode'
                  : isExplore
                    ? 'SpeedTwin Corridor Explorer workspace'
                    : isAnalytics
                      ? 'SpeedTwin Analytics intelligence workspace'
                      : isStrategy
                        ? 'SpeedTwin Strategy and Intervention Intelligence workspace'
                        : 'SpeedTwin Reports and Engineering Documentation workspace'
            }
            className={`absolute inset-0 z-20 h-full w-full overflow-hidden pb-[56px] md:pb-0 ${
              isLiveDrive ? 'bg-[#F7F1EB]' : isHome ? 'bg-[#FFF6F3]' : 'bg-[#FFF5F2]'
            }`}
          >
            {isHome ? (
              <HomeWorkspace />
            ) : (
              <Suspense
                fallback={
                  <div className="flex h-full w-full items-center justify-center bg-[#FFF5F2] font-display text-[13px] font-medium text-[#6E4458]">
                    Preparing workspace…
                  </div>
                }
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
              </Suspense>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Slide-Over Detailed Evidence Inspector Drawer */}
      <SegmentInspectorDrawer bundle={mapBundle} segment={selectedSegment} />

      {/* Expandable Secondary Corridor Analysis Workspace */}
      {analysisWorkspaceOpen && (
        <Suspense fallback={null}>
          <AnalysisWorkspace bundle={mapBundle} />
        </Suspense>
      )}
    </div>
  );
}
