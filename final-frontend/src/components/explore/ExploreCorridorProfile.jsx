import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, GripVertical } from 'lucide-react';
import { DECISION_META, getSegmentColour } from '../../adapters/previewDataAdapter.js';
import { MOTION_EASE, MOTION_TRANSITION } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import DraggablePanel from '../DraggablePanel.jsx';
import { HighwayShieldMini } from './ExploreAtlasGraphics.jsx';

const DECISION_INK = {
  PRIORITY_REVIEW: '#C82841',
  VERIFY_FIRST: '#9A5B06',
  MONITOR: '#0E7A56',
  CANNOT_ASSESS: '#6E4458',
};

/**
 * Interactive Corridor Profile for Explore (Consistent with Overview's SegmentTimeline)
 *
 * - Appears contextually when a corridor is selected in Explore
 * - Uses authentic semantic safety colours (#35E5AA, #FFB547, #FF4D61, #A3AAB8)
 * - Hovering, dragging, or keyboard-stepping glides a champagne road-reflector indicator,
 *   synchronizes hoveredSegmentId directly with ExploreMap (without dimming other segments),
 *   and updates a compact fixed inline readout (zero floating hover popups)
 * - Clicking focuses the exact geographical segment on the map
 */
export default function ExploreCorridorProfile({
  corridor,
  hoveredSegmentId = null,
  selectedSegmentId = null,
  onHoverSegment,
  onSelectSegment,
}) {
  const reducedMotion = useReducedMotionPref();
  const [isScrubbing, setIsScrubbing] = useState(false);

  const desktopTrackRef = useRef(null);
  const mobileTrackRef = useRef(null);
  const desktopIndicatorRef = useRef(null);
  const mobileIndicatorRef = useRef(null);
  const cachedRectRef = useRef(null);
  const scrubSegRef = useRef(null);

  const segments = useMemo(() => corridor?.segments || [], [corridor?.segments]);
  const totalKm = corridor?.lengthKm || 1;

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
    setIsScrubbing(false);
    cachedRectRef.current = null;
  }, [corridor?.id]);

  const resolvePointer = useCallback(
    (clientX, trackEl, forceMeasure = false) => {
      if (!trackEl || !segments.length) return null;
      let rect = !forceMeasure ? cachedRectRef.current : null;
      if (!rect || rect.width <= 0) {
        rect = trackEl.getBoundingClientRect();
        cachedRectRef.current = rect;
      }
      if (rect.width <= 0) return null;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const km = ratio * totalKm;

      let seg = segments.find((s) => km >= s.startKm && km <= s.endKm);
      if (!seg) {
        let bestDist = Infinity;
        for (const s of segments) {
          const d = Math.abs(km - (s.startKm + s.endKm) * 0.5);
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

  const stepSegment = useCallback(
    (delta) => {
      if (!segments.length) return;
      const nextIdx =
        selectedIndex < 0
          ? delta > 0
            ? 0
            : segments.length - 1
          : (selectedIndex + delta + segments.length) % segments.length;
      const target = segments[nextIdx];
      if (target) onSelectSegment?.(target);
    },
    [segments, selectedIndex, onSelectSegment]
  );

  const handleKeyDown = useCallback(
    (e) => {
      if (!segments.length) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepSegment(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepSegment(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        onSelectSegment?.(segments[0]);
      } else if (e.key === 'End') {
        e.preventDefault();
        onSelectSegment?.(segments[segments.length - 1]);
      } else if (e.key === 'Escape' && selectedSegmentId) {
        e.preventDefault();
        onSelectSegment?.(null);
      }
    },
    [segments, stepSegment, onSelectSegment, selectedSegmentId]
  );

  if (!corridor || !segments.length) return null;

  const focusSeg = hoveredSegment || selectedSegment;
  const focusMeta = focusSeg ? DECISION_META[focusSeg.decision] || DECISION_META.CANNOT_ASSESS : null;

  const indicatorPct = hoveredSegment
    ? Math.min(
        100,
        Math.max(0, (((hoveredSegment.startKm + hoveredSegment.endKm) * 0.5) / totalKm) * 100)
      )
    : null;

  const makeTrackHandlers = (trackRef, indicatorRef) => ({
    onPointerEnter: () => {
      if (trackRef.current) cachedRectRef.current = trackRef.current.getBoundingClientRect();
    },
    onPointerDown: (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      const hit = resolvePointer(e.clientX, trackRef.current, true);
      if (!hit?.seg) return;
      setIsScrubbing(true);
      if (indicatorRef.current) {
        indicatorRef.current.style.left = `${(hit.ratio * 100).toFixed(2)}%`;
      }
      scrubSegRef.current = hit.seg;
      onHoverSegment?.(hit.seg.id);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    },
    onPointerMove: (e) => {
      const hit = resolvePointer(e.clientX, trackRef.current, false);
      if (!hit?.seg) return;
      if (indicatorRef.current) {
        indicatorRef.current.style.left = `${(hit.ratio * 100).toFixed(2)}%`;
      }
      if (hit.seg.id !== hoveredSegmentId) {
        onHoverSegment?.(hit.seg.id);
      }
      if (isScrubbing) scrubSegRef.current = hit.seg;
    },
    onPointerUp: (e) => {
      if (!isScrubbing) return;
      const hit = resolvePointer(e.clientX, trackRef.current, false);
      const targetSeg = hit?.seg || scrubSegRef.current;
      setIsScrubbing(false);
      scrubSegRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      if (targetSeg) {
        onSelectSegment?.(targetSeg);
      }
    },
    onPointerCancel: () => {
      setIsScrubbing(false);
      cachedRectRef.current = null;
      onHoverSegment?.(null);
    },
  });

  const renderStrip = (trackRef, indicatorRef, scopeKey) => {
    const handlers = makeTrackHandlers(trackRef, indicatorRef);
    return (
      <div
        ref={trackRef}
        role="listbox"
        tabIndex={0}
        aria-label={`Interactive road profile for ${corridor.code}. Hover, scrub, or use arrow keys to inspect segments.`}
        onKeyDown={handleKeyDown}
        {...handlers}
        className={`st-focus-ring relative flex h-6 items-center rounded-[4px] touch-none select-none ${
          isScrubbing ? 'cursor-grabbing' : 'cursor-pointer'
        }`}
      >
        {/* Sculpted Champagne Road-Reflector Indicator */}
        {indicatorPct !== null && (
          <span
            ref={indicatorRef}
            aria-hidden="true"
            style={{
              left: `${indicatorPct}%`,
              transition: isScrubbing ? 'none' : 'left 85ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            className="pointer-events-none absolute top-0 bottom-0 z-25 -translate-x-1/2 flex flex-col items-center"
          >
            <span className="h-[7px] w-[7px] -mt-[2px] rotate-45 rounded-[1.5px] border border-[#452637] bg-[#F5D9A6] shadow-[0_0_0_1px_rgba(255,249,236,0.9)]" />
            <span className="w-[2px] flex-1 rounded-full bg-[#F5D9A6] ring-[0.75px] ring-[#452637]/75" />
          </span>
        )}

        {segments.map((seg) => {
          const isSelected = seg.id === selectedSegmentId;
          const isHovered = seg.id === hoveredSegmentId;
          const widthPct = (seg.lengthKm / totalKm) * 100;
          const bg = getSegmentColour(seg, 'decision', false);

          return (
            <button
              key={seg.id}
              type="button"
              role="option"
              data-explore-profile-seg={seg.id}
              data-no-sparkle="true"
              aria-selected={isSelected}
              aria-label={`Segment ${seg.segmentNumber}, ${seg.startKm} to ${seg.endKm} km, ${DECISION_META[seg.decision]?.label}`}
              style={{ width: `${widthPct}%`, minWidth: '3px' }}
              onClick={(e) => {
                if (e.detail === 0) onSelectSegment?.(seg);
              }}
              onFocus={() => onHoverSegment?.(seg.id)}
              onBlur={() => onHoverSegment?.(null)}
              className="relative flex h-full items-center focus-visible:outline-none cursor-inherit"
            >
              <span
                style={{
                  backgroundColor: bg,
                  transform: isSelected
                    ? 'scaleY(1.95)'
                    : isHovered
                      ? 'scaleY(1.75)'
                      : 'scaleY(1)',
                }}
                className={`block h-[8px] w-full border-r border-[#FFD5D5]/80 last:border-r-0 will-change-transform transition-transform duration-150 ease-out ${
                  isSelected || isHovered ? 'z-15 ring-[1px] ring-[#452637]/65' : ''
                }`}
              />
              {isSelected && (
                <motion.span
                  layoutId={reducedMotion ? undefined : `explore-profile-needle-${scopeKey}`}
                  transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.profileNeedle}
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
      {/* DESKTOP / TABLET FLOATING DRAGGABLE CORRIDOR PROFILE */}
      <div className="hidden md:block">
        <DraggablePanel
          panelId="explore-corridor-profile"
          storageKey="st_explore_corridor_profile_v1"
          ariaLabel={`Corridor road profile for ${corridor.code}`}
          getDefaultPosition={(vw, vh, size) => {
            const w = size.width || Math.min(540, vw - 220);
            const leftSafe = 84;
            const rightSafe = 74;
            const avail = Math.max(w, vw - leftSafe - rightSafe);
            return {
              x: Math.max(leftSafe, Math.round(leftSafe + (avail - w) * 0.5)),
              y: Math.max(80, vh - (size.height || 66) - 16),
            };
          }}
          bounds={{
            minLeft: 76,
            minRight: 14,
            minTop: 14,
            minBottom: 14,
            snapCenterX: true,
          }}
          baseZIndex={31}
        >
          {({ dragHandleProps, isDragging }) => (
            <motion.section
              key={`explore-profile-${corridor.id}`}
              initial={reducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.expo }
              }
              onMouseLeave={() => {
                cachedRectRef.current = null;
                if (!isScrubbing) onHoverSegment?.(null);
              }}
              style={{ width: 'min(540px, calc(100vw - 220px))' }}
              className={`rounded-[13px] border bg-[#FFD5D5] px-3 py-2 text-[#452637] transition-shadow duration-150 ${
                isDragging
                  ? 'border-[#B83F59] shadow-[0_18px_42px_rgba(69,38,55,0.26)]'
                  : 'border-[#E3A7AF] shadow-[0_12px_30px_rgba(69,38,55,0.16)]'
              }`}
            >
              <div className="flex items-center gap-2">
                <div
                  {...dragHandleProps}
                  title="Drag to reposition corridor profile (double-click to reset)"
                  className="flex h-7 w-5 shrink-0 items-center justify-center rounded-[6px] text-[#6E4458]/80 hover:bg-[#FFB3B8] hover:text-[#452637] cursor-grab active:cursor-grabbing select-none"
                >
                  <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                </div>

                {/* Prev / Next Stepper */}
                <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
                  <button
                    type="button"
                    onClick={() => stepSegment(-1)}
                    title="Previous segment"
                    aria-label="Previous segment"
                    className="st-focus-ring flex h-7 w-6 items-center justify-center rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFB3B8] cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSegment(1)}
                    title="Next segment"
                    aria-label="Next segment"
                    className="st-focus-ring flex h-7 w-6 items-center justify-center rounded-[7px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFB3B8] cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Proportional Segment Strip */}
                <div className="min-w-0 flex-1" data-no-drag="true">
                  {renderStrip(desktopTrackRef, desktopIndicatorRef, 'desktop')}
                </div>
              </div>

              {/* Compact Fixed Inline Readout (Zero floating popups) */}
              <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#E3A7AF]/65 pt-1.5 pl-6 text-[10.5px] text-[#6E4458]">
                <span className="truncate font-medium">
                  0.0 km · {corridor.startLabel}
                </span>

                <span className="inline-flex items-center gap-1.5 truncate font-mono font-semibold text-[#452637] tabular-nums">
                  {focusSeg ? (
                    <>
                      <span className="text-[#B83F59]">Seg {focusSeg.segmentNumber}</span>
                      <span className="text-[#E3A7AF]">·</span>
                      <span>
                        {Number(focusSeg.startKm).toFixed(2)}–{Number(focusSeg.endKm).toFixed(2)} km
                      </span>
                      {focusSeg.roadContext && (
                        <>
                          <span className="text-[#E3A7AF] hidden lg:inline">·</span>
                          <span className="hidden lg:inline font-sans font-medium text-[#6E4458] truncate max-w-[115px]">
                            {focusSeg.roadContext}
                          </span>
                        </>
                      )}
                      {focusMeta && (
                        <>
                          <span className="text-[#E3A7AF]">·</span>
                          <span
                            style={{ color: DECISION_INK[focusSeg.decision] || '#452637' }}
                            className="font-sans font-bold"
                          >
                            {focusMeta.shortLabel}
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-sans">
                      <HighwayShieldMini
                        highwayClass={corridor.highwayClass}
                        code={corridor.code}
                        compact
                      />
                      <span className="font-mono text-[#6E4458]">
                        Hover or scrub {segments.length} segments
                      </span>
                    </span>
                  )}
                </span>

                <span className="truncate text-right font-medium">
                  {corridor.endLabel} · {corridor.lengthKm} km
                </span>
              </div>
            </motion.section>
          )}
        </DraggablePanel>
      </div>

      {/* MOBILE COMPACT DOCKED ROAD PROFILE (<768px) */}
      <section
        aria-label={`Corridor road profile for ${corridor.code}`}
        className="fixed bottom-[52px] left-0 right-0 z-25 border-t border-[#E3A7AF] bg-[#FFD5D5] px-3 py-1.5 text-[#452637] shadow-[0_-4px_16px_rgba(69,38,55,0.12)] md:hidden"
      >
        <div className="flex items-center gap-2">
          <span className="font-sign text-[12px] font-bold tracking-[0.04em] text-[#B83F59] shrink-0">
            {corridor.code}
          </span>
          <div className="min-w-0 flex-1">
            {renderStrip(mobileTrackRef, mobileIndicatorRef, 'mobile')}
          </div>
          {focusSeg && (
            <span className="font-mono text-[10px] font-semibold text-[#452637] tabular-nums shrink-0">
              S{focusSeg.segmentNumber}
            </span>
          )}
        </div>
      </section>
    </>
  );
}
