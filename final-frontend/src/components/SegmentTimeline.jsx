import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight, GripVertical } from 'lucide-react';
import {
  DECISION_META,
  getSegmentColour,
} from '../adapters/previewDataAdapter.js';
import { MOTION_EASE, MOTION_TRANSITION } from '../motion/motionTokens.js';
import { AnimatedNumber, useReducedMotionPref } from './MotionPrimitives.jsx';
import { PlayTourControl } from './HandcraftedControls.jsx';
import { CornerBotanicalAccent } from './MiniatureRoadEnvironment.jsx';
import { DECISION_TEXT_ON_BLOSSOM, SafetyStatusGlyph } from './SegmentSummary.jsx';
import DraggablePanel from './DraggablePanel.jsx';
import { useAppStore } from '../store/useAppStore.js';

/**
 * Compact Floating & Independently Draggable Corridor Road Profile (Pastel Editorial)
 *
 * - Desktop/Tablet (>=768px): Independently movable floating capsule via dedicated grip handle.
 * - Bidirectional highlighting with MapLibre corridor geometry:
 *   * Hovering the profile determines the exact segment via chainage (startKm/endKm),
 *     smoothly elevates the active segment & glides a small animated profile indicator,
 *     and highlights the exact map segment WITHOUT dimming or blurring any other segments.
 *   * Hovering the map smoothly elevates the matching profile segment and glides the indicator.
 *   * Clicking selects the exact segment and preserves selection after pointer leave.
 * - Strictly ZERO floating hover pop-ups above the timeline.
 */
export default function SegmentTimeline({ bundle }) {
  const reducedMotion = useReducedMotionPref();
  const introComplete = useAppStore((s) => s.introComplete);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.hoveredSegmentId);
  const hoverSource = useAppStore((s) => s.hoverSource);
  const hoveredDecisionCategory = useAppStore((s) => s.hoveredDecisionCategory);
  const colourMode = useAppStore((s) => s.colourMode);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const setHoveredSegment = useAppStore((s) => s.setHoveredSegment);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [isPointerInside, setIsPointerInside] = useState(false);
  const [revealedCorridorId, setRevealedCorridorId] = useState(null);

  const desktopTrackRef = useRef(null);
  const mobileTrackRef = useRef(null);
  const desktopIndicatorRef = useRef(null);
  const mobileIndicatorRef = useRef(null);
  const cachedTrackRectRef = useRef(null);
  const revealRafRef = useRef(null);
  const scrubSegRef = useRef(null);

  const segments = useMemo(() => bundle?.segments || [], [bundle?.segments]);
  const corridorId = bundle?.corridor?.id || null;
  const totalKm = bundle?.corridor?.lengthKm || 1;

  const selectedIndex = useMemo(
    () => segments.findIndex((s) => s.id === selectedSegmentId),
    [segments, selectedSegmentId]
  );

  const selectedSegment = selectedIndex >= 0 ? segments[selectedIndex] : null;

  const hoveredSegment = useMemo(
    () => segments.find((s) => s.id === hoveredSegmentId) || null,
    [segments, hoveredSegmentId]
  );

  useEffect(() => {
    setDemoPlaying(false);
    setIsScrubbing(false);
  }, [corridorId]);

  useEffect(() => {
    if (!corridorId || !introComplete) return undefined;
    if (reducedMotion) {
      setRevealedCorridorId(corridorId);
      return undefined;
    }
    if (revealedCorridorId === corridorId) return undefined;
    revealRafRef.current = requestAnimationFrame(() => {
      setRevealedCorridorId(corridorId);
    });
    return () => {
      if (revealRafRef.current) cancelAnimationFrame(revealRafRef.current);
    };
  }, [corridorId, introComplete, reducedMotion, revealedCorridorId]);

  // Exact chainage lookup from pointer position using cached track rect (zero layout flush on pointermove)
  const resolvePointerToSegment = useCallback(
    (clientX, trackEl, forceMeasure = false) => {
      if (!trackEl || !segments.length) return null;
      let rect = !forceMeasure ? cachedTrackRectRef.current : null;
      if (!rect || rect.width <= 0) {
        rect = trackEl.getBoundingClientRect();
        cachedTrackRectRef.current = rect;
      }
      if (rect.width <= 0) return null;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const km = ratio * totalKm;

      let seg = segments.find((s) => km >= s.startKm && km <= s.endKm);
      if (!seg) {
        let bestDist = Infinity;
        for (const s of segments) {
          const mid = (s.startKm + s.endKm) * 0.5;
          const d = Math.abs(km - mid);
          if (d < bestDist) {
            bestDist = d;
            seg = s;
          }
        }
      }
      return { ratio, km, seg };
    },
    [segments, totalKm]
  );

  const makeTrackHandlers = (trackRef, indicatorRef) => ({
    onPointerEnter: () => {
      if (trackRef.current) {
        cachedTrackRectRef.current = trackRef.current.getBoundingClientRect();
      }
    },
    onPointerDown: (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      const hit = resolvePointerToSegment(e.clientX, trackRef.current, true);
      if (!hit?.seg) return;
      setDemoPlaying(false);
      setIsScrubbing(true);
      if (indicatorRef.current) {
        indicatorRef.current.style.left = `${(hit.ratio * 100).toFixed(2)}%`;
      }
      scrubSegRef.current = hit.seg.id;
      setHoveredSegment(hit.seg.id, 'timeline');
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
    },
    onPointerMove: (e) => {
      const hit = resolvePointerToSegment(e.clientX, trackRef.current, false);
      if (!hit?.seg) return;
      // Direct DOM update for indicator position — ZERO React re-renders per mouse pixel!
      if (indicatorRef.current) {
        indicatorRef.current.style.left = `${(hit.ratio * 100).toFixed(2)}%`;
      }
      const st = useAppStore.getState();
      if (hit.seg.id !== st.hoveredSegmentId || st.hoverSource !== 'timeline') {
        setHoveredSegment(hit.seg.id, 'timeline');
      }
      if (isScrubbing) {
        scrubSegRef.current = hit.seg.id;
      }
    },
    onPointerUp: (e) => {
      if (!isScrubbing) return;
      const hit = resolvePointerToSegment(e.clientX, trackRef.current, false);
      const targetId = hit?.seg?.id || scrubSegRef.current;
      setIsScrubbing(false);
      scrubSegRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      if (targetId) {
        selectSegment(targetId, { focusCamera: true });
      }
    },
    onPointerCancel: () => {
      setIsScrubbing(false);
      cachedTrackRectRef.current = null;
      if (useAppStore.getState().hoverSource === 'timeline') {
        setHoveredSegment(null);
      }
    },
  });

  const stepSegment = useCallback(
    (delta) => {
      if (!segments.length) return;
      let nextIdx;
      if (selectedIndex < 0) {
        nextIdx = delta > 0 ? 0 : segments.length - 1;
      } else {
        nextIdx = (selectedIndex + delta + segments.length) % segments.length;
      }
      selectSegment(segments[nextIdx].id, { focusCamera: true });
    },
    [segments, selectedIndex, selectSegment]
  );

  const handleListboxKeyDown = useCallback(
    (e) => {
      if (!segments.length) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setDemoPlaying(false);
        stepSegment(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setDemoPlaying(false);
        stepSegment(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setDemoPlaying(false);
        selectSegment(segments[0].id, { focusCamera: true });
      } else if (e.key === 'End') {
        e.preventDefault();
        setDemoPlaying(false);
        selectSegment(segments[segments.length - 1].id, { focusCamera: true });
      } else if (e.key === 'Escape' && selectedSegmentId) {
        e.preventDefault();
        setDemoPlaying(false);
        deselectSegment();
      }
    },
    [segments, stepSegment, selectSegment, deselectSegment, selectedSegmentId]
  );

  useEffect(() => {
    if (!demoPlaying || !segments.length) return undefined;
    const timer = setInterval(() => {
      const currId = useAppStore.getState().selectedSegmentId;
      const idx = segments.findIndex((s) => s.id === currId);
      const nextIdx = idx < 0 ? 0 : (idx + 1) % segments.length;
      selectSegment(segments[nextIdx].id, { focusCamera: true });
    }, 2600);
    return () => clearInterval(timer);
  }, [demoPlaying, segments, selectSegment]);

  if (!bundle) return null;

  const isRevealed = reducedMotion || revealedCorridorId === corridorId;

  // Position of the small animated profile indicator (tracks hover from either timeline OR map!)
  const indicatorPct = (() => {
    if (hoveredSegment) {
      const midKm = (hoveredSegment.startKm + hoveredSegment.endKm) * 0.5;
      return Math.min(100, Math.max(0, (midKm / totalKm) * 100));
    }
    return null;
  })();

  const focusSeg = hoveredSegment || selectedSegment;
  const isExpanded = Boolean(focusSeg || isPointerInside || isScrubbing || demoPlaying);
  const focusMeta = focusSeg ? DECISION_META[focusSeg.decision] || DECISION_META.CANNOT_ASSESS : null;
  const focusLabelColor = focusSeg
    ? DECISION_TEXT_ON_BLOSSOM[focusSeg.decision] || '#452637'
    : '#452637';

  const renderTrackStrip = (trackRef, indicatorRef, scopeKey) => {
    const handlers = makeTrackHandlers(trackRef, indicatorRef);
    return (
      <div
        ref={trackRef}
        role="listbox"
        tabIndex={0}
        aria-label={`Corridor road profile for ${bundle.corridor.code}. Hover, drag, or use arrow keys to inspect segments.`}
        onKeyDown={handleListboxKeyDown}
        {...handlers}
        className={`st-focus-ring relative flex h-6 items-center rounded-[4px] touch-none select-none ${
          isScrubbing ? 'cursor-grabbing' : 'cursor-pointer'
        }`}
      >
        {/* Moving Champagne Road-Reflector Indicator (rides cleanly along hovered chainage, zero hover pop-up) */}
        {indicatorPct !== null && (
          <span
            ref={indicatorRef}
            aria-hidden="true"
            style={{
              left: `${indicatorPct}%`,
              transition:
                isScrubbing || hoverSource === 'timeline'
                  ? 'none'
                  : 'left 85ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            className="pointer-events-none absolute top-0 bottom-0 z-25 -translate-x-1/2 flex flex-col items-center"
          >
            {/* Sculpted champagne road-reflector jewel at top edge */}
            <span className="h-[7px] w-[7px] -mt-[2px] rotate-45 rounded-[1.5px] border border-[#452637] bg-[#F5D9A6] shadow-[0_0_0_1px_rgba(255,249,236,0.9)]" />
            <span className="w-[2px] flex-1 rounded-full bg-[#F5D9A6] ring-[0.75px] ring-[#452637]/75" />
          </span>
        )}

        {segments.map((seg, idx) => {
          const isSelected = seg.id === selectedSegment?.id;
          const isHovered = seg.id === hoveredSegmentId;
          const isCategoryHighlighted = Boolean(
            !hoveredSegment && hoveredDecisionCategory && seg.decision === hoveredDecisionCategory
          );
          const isCategoryDimmed = Boolean(
            !hoveredSegment &&
              hoveredDecisionCategory &&
              seg.decision !== hoveredDecisionCategory &&
              !isSelected
          );
          // NEVER dim or fade other segments during ordinary hover or selection —
          // only dim when an explicit risk filter or legend category hover is active!
          const isDimmed =
            isCategoryDimmed ||
            (decisionFilter !== 'ALL' && seg.decision !== decisionFilter && !isSelected);
          const widthPct = (seg.lengthKm / totalKm) * 100;
          const bg = getSegmentColour(seg, colourMode, useSyntheticSpeedDemo);
          const revealDelayMs = isRevealed ? Math.min(idx * 5, 340) : 0;

          return (
            <button
              key={seg.id}
              type="button"
              role="option"
              data-seg-id={seg.id}
              data-no-sparkle="true"
              aria-selected={isSelected}
              aria-label={`Segment ${seg.segmentNumber}, ${seg.roadContext}, ${DECISION_META[seg.decision]?.label}`}
              style={{
                width: `${widthPct}%`,
                minWidth: '3px',
              }}
              onClick={(e) => {
                if (e.detail === 0) {
                  setDemoPlaying(false);
                  if (isSelected) deselectSegment();
                  else selectSegment(seg.id, { focusCamera: true });
                }
              }}
              onFocus={() => setHoveredSegment(seg.id, 'timeline')}
              onBlur={() => {
                if (useAppStore.getState().hoverSource === 'timeline') {
                  setHoveredSegment(null);
                }
              }}
              className="group relative flex h-full items-center focus-visible:outline-none cursor-inherit"
            >
              <span
                style={{
                  backgroundColor: bg,
                  transitionDelay:
                    !isSelected && !isHovered && !isCategoryHighlighted
                      ? `${revealDelayMs}ms`
                      : '0ms',
                  transform: !isRevealed
                    ? 'scaleY(0.15)'
                    : isSelected
                      ? 'scaleY(1.95)'
                      : isHovered
                        ? 'scaleY(1.75)'
                        : isCategoryHighlighted
                          ? 'scaleY(1.4)'
                          : 'scaleY(1)',
                }}
                className={`block h-[8px] w-full border-r border-[#FFD5D5]/80 last:border-r-0 will-change-transform transition-[transform,opacity] duration-150 ease-out ${
                  isSelected || isHovered
                    ? 'z-15 ring-[1px] ring-[#452637]/65'
                    : ''
                } ${!isRevealed ? 'opacity-0' : isDimmed ? 'opacity-35' : 'opacity-100'}`}
              />
              {isSelected && (
                <motion.span
                  layoutId={reducedMotion ? undefined : `corridor-blossom-needle-${scopeKey}`}
                  transition={
                    reducedMotion ? { duration: 0 } : MOTION_TRANSITION.profileNeedle
                  }
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-[1px] bottom-[1px] z-20 w-[2.5px] -translate-x-1/2 rounded-full bg-[#452637] ring-1 ring-[#F5D9A6]"
                />
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <>
      {/* DESKTOP / TABLET FLOATING & INDEPENDENTLY DRAGGABLE ROAD PROFILE */}
      <div className="hidden md:block">
        <DraggablePanel
          panelId="profile"
          storageKey="st_overview_profile_panel_v2"
          ariaLabel="Movable corridor road profile"
          getDefaultPosition={(vw, vh, size) => {
            const w = size.width || Math.min(580, vw - 460);
            const leftClear = vw >= 1180 ? 426 : 82;
            const rightClear = 185;
            const avail = Math.max(w, vw - leftClear - rightClear);
            return {
              x: Math.max(14, Math.round(leftClear + (avail - w) * 0.5)),
              y: Math.max(80, vh - (size.height || 58) - 16),
            };
          }}
          bounds={{
            minLeft: 12,
            minRight: 12,
            minTop: 12,
            minBottom: 12,
            snapCenterX: true,
          }}
          baseZIndex={31}
        >
          {({ dragHandleProps, isDragging }) => (
            <motion.section
              initial={false}
              animate={
                introComplete || reducedMotion
                  ? { opacity: 1, y: 0 }
                  : { opacity: 0, y: 16 }
              }
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : {
                      duration: 0.44,
                      delay: introComplete ? 0.19 : 0,
                      ease: MOTION_EASE.expo,
                    }
              }
              onMouseEnter={() => setIsPointerInside(true)}
              onMouseLeave={() => {
                setIsPointerInside(false);
                cachedTrackRectRef.current = null;
                if (!isScrubbing) {
                  if (useAppStore.getState().hoverSource === 'timeline') {
                    setHoveredSegment(null);
                  }
                }
              }}
              style={{ width: 'min(580px, calc(100vw - 260px))' }}
              className={`relative overflow-visible rounded-[13px] border bg-[#FFD5D5] px-3 py-2 text-[#452637] transition-shadow duration-150 ${
                introComplete || reducedMotion ? 'pointer-events-auto' : 'pointer-events-none'
              } ${
                isDragging
                  ? 'border-[#B83F59] shadow-[0_18px_42px_rgba(69,38,55,0.26)]'
                  : 'border-[#E3A7AF] shadow-[0_12px_30px_rgba(69,38,55,0.16)]'
              }`}
            >
              {/* Ultra-sparse proximity-reactive roadside botanical accent at top-right corner */}
              {(introComplete || reducedMotion) && <CornerBotanicalAccent />}

              <div className="flex items-center gap-2.5">
                {/* Subtle Dedicated Drag Grip Handle */}
                <div
                  {...dragHandleProps}
                  title="Drag to move road profile (double-click to reset)"
                  className="flex h-8 w-5 shrink-0 items-center justify-center rounded-[6px] text-[#6E4458]/80 hover:bg-[#FFB3B8] hover:text-[#452637] cursor-grab active:cursor-grabbing select-none"
                >
                  <GripVertical className="h-4 w-4" aria-hidden="true" />
                </div>

                {/* Tour Playback + Handcrafted Directional Stepper */}
                <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
                  <button
                    type="button"
                    data-sparkle-variant="step-prev"
                    onClick={() => {
                      setDemoPlaying(false);
                      stepSegment(-1);
                    }}
                    title="Previous segment"
                    aria-label="Previous segment"
                    className="group st-interactive st-focus-ring relative flex h-8 w-7 items-center justify-center rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFB3B8] cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-1 flex flex-col gap-[2px] opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-80"
                    >
                      <span className="block h-[1.2px] w-1.5 rounded-full bg-[#B83F59]" />
                      <span className="block h-[1.2px] w-1 rounded-full bg-[#F5D9A6]" />
                    </span>
                  </button>

                  <PlayTourControl
                    playing={demoPlaying}
                    onToggle={() => {
                      if (!demoPlaying && selectedIndex < 0 && segments.length > 0) {
                        selectSegment(segments[0].id, { focusCamera: true });
                      }
                      setDemoPlaying((p) => !p);
                    }}
                    reducedMotion={reducedMotion}
                    progressKey={selectedSegmentId || 'tour-sweep'}
                  />

                  <button
                    type="button"
                    data-sparkle-variant="step-next"
                    onClick={() => {
                      setDemoPlaying(false);
                      stepSegment(1);
                    }}
                    title="Next segment"
                    aria-label="Next segment"
                    className="group st-interactive st-focus-ring relative flex h-8 w-7 items-center justify-center rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFB3B8] cursor-pointer"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1 flex flex-col gap-[2px] opacity-0 transition-all duration-150 group-hover:-translate-x-0.5 group-hover:opacity-80"
                    >
                      <span className="block h-[1.2px] w-1.5 rounded-full bg-[#B83F59]" />
                      <span className="block h-[1.2px] w-1 rounded-full bg-[#F5D9A6]" />
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>
                </div>

                {/* Proportional Chainage Strip */}
                <div className="min-w-0 flex-1" data-no-drag="true">
                  {renderTrackStrip(desktopTrackRef, desktopIndicatorRef, 'desktop')}
                </div>
              </div>

              {/* Smoothly Expanding Inline Readout (No floating pop-ups!) */}
              <AnimatePresence initial={false}>
                {isExpanded && (
                  <motion.div
                    key="profile-inline-readout"
                    initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.18, ease: MOTION_EASE.out }}
                    className="overflow-hidden"
                  >
                    <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#E3A7AF]/70 pt-1.5 pl-7 text-[10.5px] text-[#6E4458]">
                      <span className="truncate font-medium">
                        0.0 km · {bundle.corridor.startLabel}
                      </span>
                      <span className="inline-flex items-center gap-1.5 truncate st-type-num font-semibold text-[#452637]">
                        {focusSeg ? (
                          <>
                            <SafetyStatusGlyph decision={focusSeg.decision} size={10} />
                            <span className="text-[#B83F59]">Seg {focusSeg.segmentNumber}</span>
                            <span className="text-[#E3A7AF]">·</span>
                            <span>
                              <AnimatedNumber value={focusSeg.startKm} decimals={2} duration={140} />–
                              <AnimatedNumber value={focusSeg.endKm} decimals={2} duration={140} /> km
                            </span>
                            {focusMeta && (
                              <>
                                <span className="text-[#E3A7AF]">·</span>
                                <span style={{ color: focusLabelColor }} className="font-bold">
                                  {focusMeta.shortLabel}
                                </span>
                              </>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="font-sign text-[12px] tracking-[0.04em] text-[#B83F59]">
                              {bundle.corridor.code}
                            </span>
                            <span className="text-[#E3A7AF]">·</span>
                            <span>
                              {bundle.corridor.segmentCount} segments · {totalKm} km
                            </span>
                          </>
                        )}
                      </span>
                      <span className="truncate text-right font-medium">
                        {bundle.corridor.endLabel} · {totalKm} km
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.section>
          )}
        </DraggablePanel>
      </div>

      {/* MOBILE COMPACT DOCKED ROAD PROFILE (<768px) */}
      <motion.section
        aria-label="Corridor road distance profile"
        initial={false}
        animate={introComplete || reducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
        transition={
          reducedMotion
            ? { duration: 0 }
            : { duration: 0.4, delay: introComplete ? 0.16 : 0, ease: MOTION_EASE.expo }
        }
        className={`fixed bottom-[52px] left-0 right-0 z-25 border-t border-[#E3A7AF] bg-[#FFD5D5] px-3 py-2 text-[#452637] shadow-[0_-6px_20px_rgba(69,38,55,0.12)] md:hidden ${
          introComplete || reducedMotion ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2">
          <PlayTourControl
            playing={demoPlaying}
            onToggle={() => {
              if (!demoPlaying && selectedIndex < 0 && segments.length > 0) {
                selectSegment(segments[0].id, { focusCamera: true });
              }
              setDemoPlaying((p) => !p);
            }}
            reducedMotion={reducedMotion}
            progressKey={selectedSegmentId || 'tour-mobile'}
          />
          <div className="min-w-0 flex-1">
            {renderTrackStrip(mobileTrackRef, mobileIndicatorRef, 'mobile')}
          </div>
        </div>
      </motion.section>
    </>
  );
}
