import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, GripHorizontal, X } from 'lucide-react';
import { MOTION_EASE } from '../motion/motionTokens.js';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { SpeedTwinLockup } from './SpeedTwinBrandMark.jsx';
import { HighwaySignageSelector } from './HandcraftedControls.jsx';
import { MiniatureHeaderRoad, SettlingDirectionSign } from './MiniatureRoadEnvironment.jsx';
import DraggablePanel from './DraggablePanel.jsx';
import SegmentSummary from './SegmentSummary.jsx';
import { emitPanelLayoutChange } from '../utils/mapSafeViewport.js';
import { useAppStore } from '../store/useAppStore.js';

/**
 * Floating, Independently Draggable & Collapsible Corridor Information Panel (Overview)
 *
 * - Always initializes COLLAPSED (`workspaceCollapsed: true`) on fresh page load & browser refresh,
 *   showing only the drag handle, SpeedTwin logo + wordmark, selected highway reference, and
 *   expand/collapse arrow.
 * - Remembers dragged viewport placement in localStorage while never persisting expanded state.
 * - Unfolds smoothly downwards with top edge anchored, sequential staggered content reveal,
 *   gentle arrow rotation, and subtle champagne sparkle on activation.
 * - Expands automatically only when the user clicks the arrow or explicitly selects a road segment.
 * - Mobile (<768px): Adaptable bottom sheet drawer.
 */
export default function FloatingCorridorPanel({
  bundle,
  selectedSegment,
  loading,
  mobileOpen,
  onCloseMobile,
}) {
  const reducedMotion = useReducedMotionPref();
  const workspaceCollapsed = useAppStore((s) => s.workspaceCollapsed);
  const toggleWorkspaceCollapsed = useAppStore((s) => s.toggleWorkspaceCollapsed);
  const introComplete = useAppStore((s) => s.introComplete);
  const introChromeReveal = useAppStore((s) => s.introChromeReveal);
  const introWordmarkDocked = useAppStore((s) => s.introWordmarkDocked);
  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const triggerCameraCommand = useAppStore((s) => s.triggerCameraCommand);

  const showPanelSurface = Boolean(reducedMotion || introChromeReveal || introComplete);
  // CRITICAL: Strictly tie header wordmark visibility ONLY to `introWordmarkDocked` (or reducedMotion)
  // so it NEVER appears simultaneously while the shared intro wordmark is still travelling.
  const showHeaderWordmark = Boolean(reducedMotion || introWordmarkDocked);

  const [unfoldCount, setUnfoldCount] = useState(0);
  const [wordmarkJustLanded, setWordmarkJustLanded] = useState(false);

  React.useEffect(() => {
    if (reducedMotion || !introWordmarkDocked) return undefined;
    setWordmarkJustLanded(true);
    const t = window.setTimeout(() => setWordmarkJustLanded(false), 1200);
    return () => window.clearTimeout(t);
  }, [introWordmarkDocked, reducedMotion]);

  const handleBrandReset = () => {
    deselectSegment();
    triggerCameraCommand('fitCorridor');
  };

  const handleToggleCollapse = () => {
    if (workspaceCollapsed) {
      setUnfoldCount((c) => c + 1);
    }
    toggleWorkspaceCollapsed();
    window.setTimeout(() => {
      emitPanelLayoutChange({ reason: 'collapseToggle', panelId: 'corridor' });
    }, 460);
  };

  return (
    <>
      {/* DESKTOP / TABLET FLOATING DRAGGABLE CORRIDOR PANEL */}
      <div className="hidden md:block">
        <DraggablePanel
          panelId="corridor"
          storageKey="st_overview_corridor_panel_v2"
          ariaLabel="Corridor intelligence panel"
          getDefaultPosition={() => ({
            x: 82,
            y: 14,
          })}
          bounds={{
            minLeft: 12,
            minRight: 12,
            minTop: 12,
            minBottom: 14,
            snapCenterX: false,
          }}
          baseZIndex={31}
        >
          {({ dragHandleProps, isDragging, dragVelocityRef }) => (
            <div className="relative overflow-visible">
              {/* Seamless Miniature Living Road along the upper panel edge */}
              {showPanelSurface && (
                <MiniatureHeaderRoad
                  expanded={!workspaceCollapsed}
                  isDragging={isDragging}
                  dragVelocityRef={dragVelocityRef}
                />
              )}

              <motion.div
                initial={false}
                animate={
                  showPanelSurface
                    ? { opacity: 1, y: 0, scaleY: 1 }
                    : { opacity: 0, y: -6, scaleY: 0.94 }
                }
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { duration: 0.32, ease: MOTION_EASE.expo }
                }
                className={`flex w-[328px] flex-col overflow-hidden rounded-[14px] border bg-[#FFD5D5] text-[#452637] transition-shadow duration-150 ${
                  showPanelSurface ? 'pointer-events-auto' : 'pointer-events-none'
                } ${
                  isDragging
                    ? 'border-[#B83F59] shadow-[0_22px_50px_rgba(69,38,55,0.28)]'
                    : 'border-[#E3A7AF] st-surface-elevated'
                }`}
                style={{
                  transformOrigin: 'top center',
                  maxHeight: workspaceCollapsed ? 'none' : 'min(calc(100vh - 108px), 650px)',
                }}
              >
                {/* Compact Header: Drag Handle · Reserved Shared Wordmark Slot · Selected Highway · Rotating Expand Arrow */}
                <div
                  {...dragHandleProps}
                  title="Drag to reposition panel (double-click to reset)"
                  className={`flex shrink-0 items-center justify-between gap-2 bg-[#FFB3B8] px-3.5 py-2.5 cursor-grab active:cursor-grabbing select-none ${
                    workspaceCollapsed ? '' : 'border-b border-[#E3A7AF]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <GripHorizontal
                      className="h-4 w-4 shrink-0 text-[#6E4458]/80"
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      data-no-drag="true"
                      data-sparkle-variant="overview"
                      onClick={handleBrandReset}
                      title="Reset corridor overview"
                      aria-label="SpeedTwin — Reset corridor overview"
                      className="group st-focus-ring flex items-center rounded-[5px] py-0.5 text-left cursor-pointer"
                    >
                      {/* Empty reserved destination slot while the single intro wordmark is travelling;
                          atomically mounts the real wordmark on the exact docking frame (ZERO duplicate rendering). */}
                      <span
                        data-st-header-wordmark="true"
                        className="inline-flex items-center"
                      >
                        {showHeaderWordmark ? (
                          <SpeedTwinLockup
                            size={19}
                            variant="blossom"
                            justLanded={wordmarkJustLanded}
                            wordmarkClassName="h-[23px]"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="block shrink-0"
                            style={{ width: '134.33px', height: '23px' }}
                          />
                        )}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2" data-no-drag="true">
                    {bundle?.corridor?.code && (
                      <span className="font-sign text-[13px] tracking-[0.04em] text-[#B83F59]">
                        {bundle.corridor.code}
                      </span>
                    )}
                    <button
                      type="button"
                      data-no-drag="true"
                      data-sparkle-variant="nav"
                      onClick={handleToggleCollapse}
                      aria-label={workspaceCollapsed ? 'Expand corridor panel' : 'Collapse corridor panel'}
                      aria-expanded={!workspaceCollapsed}
                      title={workspaceCollapsed ? 'Expand corridor information' : 'Collapse panel'}
                      className="st-focus-ring flex h-7 w-7 items-center justify-center rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFD5D5] transition-colors cursor-pointer"
                    >
                      <motion.span
                        initial={false}
                        animate={{ rotate: workspaceCollapsed ? 0 : 180 }}
                        transition={
                          reducedMotion
                            ? { duration: 0 }
                            : { duration: 0.32, ease: MOTION_EASE.expo }
                        }
                        className="inline-flex items-center justify-center"
                      >
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </motion.span>
                    </button>
                  </div>
                </div>

              {/* Smooth Downward Unfolding Body (440ms) with Sequential Content Reveal */}
              <AnimatePresence initial={false}>
                {!workspaceCollapsed && (
                  <motion.div
                    key="corridor-panel-body"
                    initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                    animate={{
                      opacity: 1,
                      height: 'auto',
                      transition: reducedMotion
                        ? { duration: 0 }
                        : {
                            height: { duration: 0.44, ease: MOTION_EASE.expo },
                            opacity: { duration: 0.26, ease: 'easeOut' },
                          },
                    }}
                    exit={
                      reducedMotion
                        ? { opacity: 0, height: 0, transition: { duration: 0 } }
                        : {
                            opacity: 0,
                            height: 0,
                            transition: {
                              height: { duration: 0.32, ease: MOTION_EASE.inOut },
                              opacity: { duration: 0.2, ease: 'easeIn' },
                            },
                          }
                    }
                    style={{ transformOrigin: 'top center' }}
                    className="flex min-h-0 flex-1 flex-col overflow-hidden"
                  >
                    {/* Section 1: Highway Direction Signage Selector */}
                    <motion.div
                      initial={reducedMotion ? false : { opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : { duration: 0.24, delay: 0.06, ease: MOTION_EASE.expo }
                      }
                      className="shrink-0 border-b border-[#E3A7AF] bg-[#FFD5D5] px-4 py-3"
                    >
                      <div className="mb-2 flex items-center justify-between text-[11px] text-[#6E4458]">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <SettlingDirectionSign
                            unfoldKey={unfoldCount}
                            reducedMotion={reducedMotion}
                          />
                          <span>Highway corridor</span>
                        </span>
                        <span className="st-type-num text-[11px]">
                          {corridors.length} routes
                        </span>
                      </div>
                      <HighwaySignageSelector
                        corridors={corridors}
                        activeCorridorId={activeCorridorId}
                        onSelect={selectCorridor}
                        reducedMotion={reducedMotion}
                        layoutScope="desktop"
                      />
                    </motion.div>

                    {/* Section 2: Coordinated Corridor Summary <-> Segment Inspection */}
                    <motion.div
                      initial={reducedMotion ? false : { opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : { duration: 0.26, delay: 0.13, ease: MOTION_EASE.expo }
                      }
                      className="flex-1 min-h-0 overflow-hidden flex flex-col"
                    >
                      <SegmentSummary
                        bundle={bundle}
                        segment={selectedSegment}
                        loading={loading}
                      />
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </div>
          )}
        </DraggablePanel>
      </div>

      {/* MOBILE ADAPTABLE BOTTOM SHEET (<768px) */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="absolute inset-0 bg-[#452637]/24"
            />
            <motion.aside
              aria-label="Mobile corridor workspace"
              initial={reducedMotion ? false : { y: '100%' }}
              animate={{ y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { y: '100%' }}
              transition={{ duration: 0.25, ease: MOTION_EASE.expo }}
              className="relative z-10 flex max-h-[84vh] w-full flex-col overflow-hidden rounded-t-[18px] border-t border-[#E3A7AF] bg-[#FFD5D5] text-[#452637] shadow-2xl"
            >
              {/* Bottom Sheet Handle + Header */}
              <div className="shrink-0 border-b border-[#E3A7AF] bg-[#FFB3B8] px-4 pt-2 pb-3">
                <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#6E4458]/35" />
                <div className="flex items-center justify-between gap-2">
                  <SpeedTwinLockup
                    size={19}
                    variant="blossom"
                    wordmarkClassName="h-[22px]"
                  />
                  <button
                    type="button"
                    onClick={onCloseMobile}
                    aria-label="Close corridor panel"
                    className="st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Mobile Corridor Selector */}
              <div className="shrink-0 border-b border-[#E3A7AF] bg-[#FFD5D5] px-4 py-3">
                <HighwaySignageSelector
                  corridors={corridors}
                  activeCorridorId={activeCorridorId}
                  onSelect={selectCorridor}
                  reducedMotion={reducedMotion}
                  layoutScope="mobile"
                />
              </div>

              {/* Mobile Summary / Segment Inspection */}
              <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
                <SegmentSummary
                  bundle={bundle}
                  segment={selectedSegment}
                  loading={loading}
                />
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
