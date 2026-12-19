import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight, Play, Pause } from 'lucide-react';
import {
  DECISION_META,
  getSegmentColour,
} from '../adapters/previewDataAdapter.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import {
  MOTION_TRANSITION,
  TOOLTIP_VARIANTS,
} from '../motion/motionTokens.js';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { useAppStore } from '../store/useAppStore.js';

export default function SegmentTimeline({ bundle }) {
  const reducedMotion = useReducedMotionPref();
  const introComplete = useAppStore((s) => s.introComplete);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.hoveredSegmentId);
  const hoveredDecisionCategory = useAppStore((s) => s.hoveredDecisionCategory);
  const colourMode = useAppStore((s) => s.colourMode);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const mapMode = useAppStore((s) => s.mapMode);
  const imageryStatus = useAppStore((s) => s.imageryStatus);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const setHoveredSegment = useAppStore((s) => s.setHoveredSegment);

  const [tooltipPos, setTooltipPos] = useState(0);
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [revealedCorridorId, setRevealedCorridorId] = useState(null);
  const revealRafRef = useRef(null);

  const segments = bundle?.segments || [];
  const corridorId = bundle?.corridor?.id || null;

  const selectedIndex = useMemo(
    () => segments.findIndex((s) => s.id === selectedSegmentId),
    [segments, selectedSegmentId]
  );

  const selectedSegment = selectedIndex >= 0 ? segments[selectedIndex] : null;

  const hoveredSegment = useMemo(
    () => segments.find((s) => s.id === hoveredSegmentId) || null,
    [segments, hoveredSegmentId]
  );

  // Stop demo playback cleanly when corridor changes
  useEffect(() => {
    setDemoPlaying(false);
  }, [corridorId]);

  // One-shot smooth timeline segment appearance synced with corridor reveal (never replays on clicks)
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

  // Keep timeline tooltip aligned even when hovered from the map or right-side segment list
  useEffect(() => {
    if (!hoveredSegment || !bundle?.corridor?.lengthKm) return;
    const midKm = (hoveredSegment.startKm + hoveredSegment.endKm) * 0.5;
    const pct = (midKm / bundle.corridor.lengthKm) * 100;
    setTooltipPos(Math.min(92, Math.max(8, pct)));
  }, [hoveredSegment, bundle?.corridor?.lengthKm]);

  // Step previous / next segment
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

  // Keyboard navigation across corridor segments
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

  // Optional Demo Inspection Playback (clearly labeled DEMO PLAYBACK)
  useEffect(() => {
    if (!demoPlaying || !segments.length) return;
    const timer = setInterval(() => {
      const currId = useAppStore.getState().selectedSegmentId;
      const idx = segments.findIndex((s) => s.id === currId);
      const nextIdx = idx < 0 ? 0 : (idx + 1) % segments.length;
      selectSegment(segments[nextIdx].id, { focusCamera: true });
    }, 2600);
    return () => clearInterval(timer);
  }, [demoPlaying, segments, selectSegment]);

  // Touch-friendly scrub preview across timeline segments on mobile devices
  const handleTouchScrub = useCallback(
    (e) => {
      const touch = e.touches?.[0];
      if (!touch) return;
      const el = document.elementFromPoint(touch.clientX, touch.clientY);
      const segBtn = el?.closest?.('[data-seg-id]');
      const segId = segBtn?.getAttribute?.('data-seg-id');
      if (segId && segId !== useAppStore.getState().hoveredSegmentId) {
        setHoveredSegment(segId);
      }
    },
    [setHoveredSegment]
  );

  if (!bundle) return null;

  const isRevealed = reducedMotion || revealedCorridorId === corridorId;
  const totalKm = bundle.corridor.lengthKm;
  const midKm = Number((totalKm * 0.5).toFixed(1));
  const hoveredMeta = hoveredSegment
    ? DECISION_META[hoveredSegment.decision] || DECISION_META.CANNOT_ASSESS
    : null;

  const sourceLabel =
    mapMode === 'street'
      ? 'Street Vector · OSM'
      : FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && mapMode === '3d'
        ? `3D Digital Twin · ${imageryStatus?.provider || 'Satellite'}`
        : imageryStatus?.satelliteLoadState === 'error'
          ? 'Street Map (Satellite Unavailable)'
          : imageryStatus?.satelliteLoadState === 'loading'
            ? 'Loading Satellite...'
            : `${imageryStatus?.provider || 'Satellite'}${
                imageryStatus?.activeTileZoom ? ` · Z${imageryStatus.activeTileZoom}` : ''
              }`;

  return (
    <div className="relative w-full rounded-xl border border-white/12 bg-[#072630]/94 px-3 py-2 md:px-4 md:py-2 shadow-[0_10px_28px_rgba(2,14,20,0.48)] ring-1 ring-inset ring-white/[0.05] backdrop-blur-md">
      {/* Synchronised Rich Hover Tooltip (Timeline, Highway & Sidebar) */}
      <AnimatePresence>
        {hoveredSegment && hoveredMeta && (
          <div
            key="timeline-tooltip-anchor"
            style={{ left: `${Math.min(86, Math.max(14, tooltipPos))}%` }}
            className="pointer-events-none absolute -top-14 z-30 -translate-x-1/2"
          >
            <motion.div
              variants={reducedMotion ? undefined : TOOLTIP_VARIANTS}
              initial={reducedMotion ? { opacity: 1 } : 'initial'}
              animate={reducedMotion ? { opacity: 1 } : 'animate'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              className="rounded-xl border border-white/20 bg-[#031C24]/96 px-3 py-1.5 text-[11px] shadow-2xl whitespace-nowrap backdrop-blur-md"
            >
              <div className="flex items-center gap-2 font-medium text-[#F4F8FA] tabular-nums">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: getSegmentColour(
                      hoveredSegment,
                      colourMode,
                      useSyntheticSpeedDemo
                    ),
                  }}
                />
                <span className="font-display font-bold">Seg {hoveredSegment.segmentNumber}</span>
                <span className="text-[#D6E6EA]">{hoveredSegment.roadContext}</span>
                <span
                  style={{
                    backgroundColor: hoveredMeta.softBg,
                    color: hoveredMeta.softText,
                    borderColor: hoveredMeta.borderColor,
                  }}
                  className="rounded border px-1.5 py-0.5 text-[9px] font-bold"
                >
                  {hoveredMeta.label}
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-3 text-[10px] text-[#9BB3B9] tabular-nums">
                <span>
                  {hoveredSegment.startKm.toFixed(2)}–{hoveredSegment.endKm.toFixed(2)} km
                </span>
                {hoveredSegment.preliminaryBenchmarkKmh !== null &&
                  hoveredSegment.preliminaryBenchmarkKmh !== undefined && (
                    <span className="font-semibold text-[#35DFC0]">
                      Benchmark {hoveredSegment.preliminaryBenchmarkKmh} km/h
                    </span>
                  )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:gap-3.5">
        {/* Left: Corridor Profile Title + Prev / Next / Demo Playback Controls */}
        <div className="flex items-center justify-between md:justify-start gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-xs font-bold text-[#F4F8FA] whitespace-nowrap">
              Corridor Profile
            </span>
            {demoPlaying && (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#FFB547]/16 border border-[#FFB547]/45 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#FFD085] uppercase whitespace-nowrap">
                <span className="h-1.5 w-1.5 rounded-full bg-[#FFB547] animate-pulse" />
                <span>DEMO</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setDemoPlaying(false);
                stepSegment(-1);
              }}
              title="Previous segment"
              aria-label="Previous segment"
              className="st-interactive st-focus-ring flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-[#031C24] text-[#D6E6EA] hover:border-[#35DFC0]/50 hover:text-[#35DFC0] cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (!demoPlaying && selectedIndex < 0 && segments.length > 0) {
                  selectSegment(segments[0].id, { focusCamera: true });
                }
                setDemoPlaying((p) => !p);
              }}
              title={
                demoPlaying
                  ? 'Pause demo inspection playback'
                  : 'Start demo inspection playback across corridor segments'
              }
              aria-label={demoPlaying ? 'Pause demo playback' : 'Start demo playback'}
              className={`st-interactive st-focus-ring relative overflow-hidden flex h-6 items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold cursor-pointer ${
                demoPlaying
                  ? 'border-[#FFB547]/55 bg-[#FFB547]/14 text-[#FFD085]'
                  : 'border-white/10 bg-[#031C24] text-[#CFE0E4] hover:border-[#35DFC0]/50 hover:text-[#35DFC0]'
              }`}
            >
              {demoPlaying && !reducedMotion && (
                <motion.span
                  key={selectedSegmentId || 'demo-sweep'}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 2.6, ease: 'linear' }}
                  style={{ transformOrigin: '0% 50%' }}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[#FFB547]/22"
                />
              )}
              {demoPlaying ? (
                <>
                  <Pause className="relative z-10 h-3 w-3" />
                  <span className="relative z-10 hidden sm:inline">Pause</span>
                </>
              ) : (
                <>
                  <Play className="relative z-10 h-3 w-3" />
                  <span className="relative z-10 hidden sm:inline">Demo</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setDemoPlaying(false);
                stepSegment(1);
              }}
              title="Next segment"
              aria-label="Next segment"
              className="st-interactive st-focus-ring flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-[#031C24] text-[#D6E6EA] hover:border-[#35DFC0]/50 hover:text-[#35DFC0] cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Center: Proportional Corridor Segment Bar + Start/End & Distance Markers */}
        <div className="min-w-0 flex-1 overflow-x-auto st-scroll pb-0.5 md:pb-0">
          <div className="min-w-[520px] md:min-w-0">
            <div
              role="listbox"
              tabIndex={0}
              aria-label={`Corridor segments for ${bundle.corridor.code}. Use left and right arrow keys to inspect segments.`}
              onKeyDown={handleListboxKeyDown}
              onTouchMove={handleTouchScrub}
              onTouchEnd={() => setHoveredSegment(null)}
              onTouchCancel={() => setHoveredSegment(null)}
              className="st-focus-ring flex h-4 items-center gap-[2px] rounded-full"
            >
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
                const isDimmed =
                  isCategoryDimmed ||
                  (decisionFilter !== 'ALL' && seg.decision !== decisionFilter && !isSelected) ||
                  (selectedSegment && !isSelected && !isHovered && !isCategoryHighlighted) ||
                  (hoveredSegment && !isHovered && !isSelected);
                const widthPct = (seg.lengthKm / totalKm) * 100;
                const bg = getSegmentColour(seg, colourMode, useSyntheticSpeedDemo);
                const revealDelayMs = isRevealed ? Math.min(idx * 10, 620) : 0;

                return (
                  <button
                    key={seg.id}
                    type="button"
                    role="option"
                    data-seg-id={seg.id}
                    aria-selected={isSelected}
                    aria-label={`Segment ${seg.segmentNumber}, ${seg.roadContext}, ${DECISION_META[seg.decision]?.label}`}
                    style={{
                      width: `${widthPct}%`,
                      minWidth: '4px',
                    }}
                    onClick={() => {
                      setDemoPlaying(false);
                      if (isSelected) deselectSegment();
                      else selectSegment(seg.id, { focusCamera: true });
                    }}
                    onMouseEnter={() => setHoveredSegment(seg.id)}
                    onMouseLeave={() => setHoveredSegment(null)}
                    onFocus={() => setHoveredSegment(seg.id)}
                    onBlur={() => setHoveredSegment(null)}
                    onTouchStart={() => setHoveredSegment(seg.id)}
                    className="group relative flex h-full items-center justify-center focus-visible:outline-none cursor-pointer"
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
                          : isSelected || isHovered
                            ? 'scaleY(2.2)'
                            : isCategoryHighlighted
                              ? 'scaleY(1.75)'
                              : 'scaleY(1)',
                      }}
                      className={`block h-[6px] w-full rounded-full will-change-transform transition-[transform,opacity,filter] duration-150 ease-out ${
                        isHovered && !isSelected
                          ? 'brightness-115 shadow-[0_0_10px_rgba(255,255,255,0.5)] z-10'
                          : isCategoryHighlighted && !isSelected
                            ? 'brightness-110 shadow-[0_0_8px_rgba(255,255,255,0.3)] z-10'
                            : isSelected
                              ? 'z-10'
                              : ''
                      } ${!isRevealed ? 'opacity-0' : isDimmed ? 'opacity-28' : 'opacity-95'}`}
                    />
                    {isSelected && (
                      <motion.span
                        layoutId={reducedMotion ? undefined : 'corridor-timeline-selected'}
                        transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.tabSlide}
                        className="pointer-events-none absolute inset-x-[-1px] inset-y-[1px] z-20 rounded-full ring-2 ring-white shadow-[0_0_12px_rgba(93,242,188,0.6)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Start / Midpoint / Destination & Active Position */}
            <div className="mt-1 flex items-center justify-between gap-2 text-[10px] font-medium text-[#A3B9BE] tabular-nums">
              <span className="flex items-center gap-1 whitespace-nowrap">
                <span className="h-1.5 w-1.5 rounded-full bg-[#35DFC0]" />
                <span className="text-[#D6E6EA]">{bundle.corridor.startLabel}</span>
                <span>0 km</span>
              </span>

              <span className="hidden sm:inline truncate text-[#D6E6EA]">
                {selectedSegment
                  ? `Seg ${selectedSegment.segmentNumber} / ${segments.length} · ${selectedSegment.startKm.toFixed(2)}–${selectedSegment.endKm.toFixed(2)} km`
                  : `${midKm} km · ${bundle.corridor.segmentCount} segments`}
              </span>

              <span className="flex items-center gap-1 whitespace-nowrap">
                <span>{totalKm} km</span>
                <span className="text-[#D6E6EA]">{bundle.corridor.endLabel}</span>
                <span className="h-1.5 w-1.5 rounded-full bg-[#3478F6]" />
              </span>
            </div>
          </div>
        </div>

        {/* Right Live Mode / Tile Attribution */}
        <div className="hidden xl:flex items-center gap-2 border-l border-white/10 pl-3.5 shrink-0">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              mapMode === 'satellite' && imageryStatus?.satelliteLoadState === 'error'
                ? 'bg-[#FFB547]'
                : 'bg-[#35DFC0]'
            }`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-medium text-[#CFE0E4] whitespace-nowrap tabular-nums">
            {sourceLabel}
          </span>
        </div>
      </div>
    </div>
  );
}
