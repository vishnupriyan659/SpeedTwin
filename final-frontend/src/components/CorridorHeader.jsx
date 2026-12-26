import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Menu, GripVertical } from 'lucide-react';
import { DECISION_META } from '../adapters/previewDataAdapter.js';
import { MOTION_EASE, MOTION_TRANSITION } from '../motion/motionTokens.js';
import { PopoverSurface, useReducedMotionPref } from './MotionPrimitives.jsx';
import {
  IllustratedSearchLens,
  SurfaceModeGlyph,
} from './HandcraftedControls.jsx';
import { DECISION_TEXT_ON_BLOSSOM, SafetyStatusGlyph } from './SegmentSummary.jsx';
import DraggablePanel from './DraggablePanel.jsx';
import MapControls from './MapControls.jsx';
import { useAppStore } from '../store/useAppStore.js';

const VIEW_MODES = [
  { id: 'street', label: 'Street' },
  { id: 'satellite', label: 'Satellite' },
  { id: '3d', label: '3D' },
];

/**
 * Floating & Independently Draggable Map Toolbar (Overview)
 *
 * - Desktop/Tablet (>=768px): Unified draggable floating toolbar with dedicated left grip handle,
 *   expanding corridor search, inline active risk filter, Street | Satellite | 3D switcher,
 *   and essential camera controls. Persists placement in localStorage, snaps to edges, double-click resets.
 * - Mobile (<768px): Compact responsive top bar with corridor sheet toggle, search, and mode tabs.
 */
export default function CorridorHeader({
  corridor,
  onOpenMobileDrawer,
}) {
  const reducedMotion = useReducedMotionPref();
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeResultIdx, setActiveResultIdx] = useState(0);
  const [popoverOpenUp, setPopoverOpenUp] = useState(false);

  const desktopSearchRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const desktopInputRef = useRef(null);
  const mobileInputRef = useRef(null);

  const mapBundle = useAppStore((s) => s.mapBundle);
  const introComplete = useAppStore((s) => s.introComplete);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const mapMode = useAppStore((s) => s.mapMode);
  const setMapMode = useAppStore((s) => s.setMapMode);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const setDecisionFilter = useAppStore((s) => s.setDecisionFilter);

  useEffect(() => {
    const onDocClick = (e) => {
      const inDesktop = desktopSearchRef.current && desktopSearchRef.current.contains(e.target);
      const inMobile = mobileSearchRef.current && mobileSearchRef.current.contains(e.target);
      if (!inDesktop && !inMobile) {
        setSearchExpanded(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSearchExpanded(false);
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        setSearchExpanded(true);
        requestAnimationFrame(() => {
          if (window.innerWidth >= 768) {
            desktopInputRef.current?.focus();
          } else {
            mobileInputRef.current?.focus();
          }
        });
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !mapBundle?.segments) return [];

    const matches = [];
    const seenSegIds = new Set();

    for (const seg of mapBundle.segments) {
      const segNumStr = String(seg.segmentNumber);
      const decisionLabel = DECISION_META[seg.decision]?.label || '';
      const haystack = `segment ${segNumStr} seg ${segNumStr} ${seg.roadContext || ''} ${seg.safetyZoneName || ''} ${decisionLabel}`.toLowerCase();
      if (segNumStr === q || haystack.includes(q)) {
        if (!seenSegIds.has(seg.id)) {
          seenSegIds.add(seg.id);
          matches.push({
            id: seg.id,
            segmentNumber: seg.segmentNumber,
            title: `Segment ${seg.segmentNumber}`,
            subtitle: seg.roadContext,
            km: `${seg.startKm.toFixed(2)} km`,
            decision: seg.decision,
            exact: segNumStr === q,
          });
        }
      }
    }

    for (const lm of mapBundle.landmarks || []) {
      const hay = `${lm.label} ${lm.detail || ''} ${lm.type || ''}`.toLowerCase();
      if (hay.includes(q)) {
        const seg = mapBundle.segments.find((s) => s.segmentNumber === lm.segmentNumber);
        if (seg && !seenSegIds.has(seg.id)) {
          seenSegIds.add(seg.id);
          matches.push({
            id: seg.id,
            segmentNumber: seg.segmentNumber,
            title: lm.label,
            subtitle: `Segment ${seg.segmentNumber} · ${seg.roadContext}`,
            km: `${seg.startKm.toFixed(2)} km`,
            decision: seg.decision,
            exact: false,
          });
        }
      }
    }

    matches.sort((a, b) => Number(b.exact) - Number(a.exact) || a.segmentNumber - b.segmentNumber);
    return matches.slice(0, 7);
  }, [searchQuery, mapBundle]);

  useEffect(() => {
    setActiveResultIdx(0);
  }, [searchQuery]);

  const activeFilterMeta = decisionFilter !== 'ALL' ? DECISION_META[decisionFilter] : null;
  const activeFilterTextColor =
    decisionFilter !== 'ALL' ? DECISION_TEXT_ON_BLOSSOM[decisionFilter] || '#452637' : '#452637';

  const openSearch = (inputRef, containerRef) => {
    if (containerRef?.current && typeof window !== 'undefined') {
      const rect = containerRef.current.getBoundingClientRect();
      setPopoverOpenUp(rect.bottom > window.innerHeight * 0.65);
    }
    setSearchExpanded(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const renderSearchControl = (containerRef, inputRef, scope) => (
    <div ref={containerRef} className="relative flex items-center" data-no-drag="true">
      <AnimatePresence mode="wait" initial={false}>
        {!searchExpanded ? (
          <motion.button
            key={`search-btn-${scope}`}
            type="button"
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            onClick={() => openSearch(inputRef, containerRef)}
            aria-label="Search segments or landmarks"
            title="Search corridor (/)"
            className="group st-focus-ring flex h-8 items-center gap-2 rounded-[8px] border border-[#E3A7AF]/90 bg-[#FFE5E5] px-2.5 text-[#452637] transition-colors hover:border-[#B83F59] hover:bg-[#FFB3B8] cursor-pointer"
          >
            <IllustratedSearchLens />
            <span className="hidden lg:inline text-[12px] font-medium whitespace-nowrap">
              Search corridor
            </span>
          </motion.button>
        ) : (
          <motion.div
            key={`search-box-${scope}`}
            initial={reducedMotion ? false : { width: 132, opacity: 0.7 }}
            animate={{ width: 224, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { width: 132, opacity: 0 }}
            transition={{ duration: 0.2, ease: MOTION_EASE.expo }}
            className="flex h-8 items-center gap-2 rounded-[8px] border border-[#B83F59] bg-[#FFF4F4] px-2.5 max-w-[min(224px,52vw)]"
          >
            <IllustratedSearchLens active />
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && searchResults.length > 0) {
                  e.preventDefault();
                  setActiveResultIdx((i) => (i + 1) % searchResults.length);
                } else if (e.key === 'ArrowUp' && searchResults.length > 0) {
                  e.preventDefault();
                  setActiveResultIdx(
                    (i) => (i - 1 + searchResults.length) % searchResults.length
                  );
                } else if (e.key === 'Enter' && searchResults.length > 0) {
                  e.preventDefault();
                  const chosen = searchResults[activeResultIdx] || searchResults[0];
                  selectSegment(chosen.id, { focusCamera: true });
                  setSearchExpanded(false);
                } else if (e.key === 'Escape') {
                  setSearchExpanded(false);
                  e.currentTarget.blur();
                }
              }}
              placeholder="Segment, school, junction..."
              aria-label="Search segments or landmarks"
              className="w-full min-w-0 bg-transparent text-[12px] text-[#452637] placeholder-[#6E4458]/70 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (searchQuery) {
                  setSearchQuery('');
                  inputRef.current?.focus();
                } else {
                  setSearchExpanded(false);
                }
              }}
              aria-label={searchQuery ? 'Clear search' : 'Close search'}
              className="text-[#6E4458] hover:text-[#452637] cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Search Results Popover (Blossom Pink & Deep Berry) */}
      <PopoverSurface
        open={searchExpanded && searchQuery.trim().length > 0}
        className={`absolute left-0 z-50 w-[min(324px,calc(100vw-24px))] rounded-[12px] border border-[#E3A7AF] bg-[#FFD5D5] p-1.5 shadow-[0_18px_42px_rgba(69,38,55,0.2)] ${
          popoverOpenUp && scope === 'desktop' ? 'bottom-11' : 'top-11'
        }`}
      >
        {searchResults.length === 0 ? (
          <div className="px-3 py-3 text-[12px] text-[#6E4458]">
            No matching segments or landmarks
          </div>
        ) : (
          <div className="space-y-0.5">
            {searchResults.map((res, idx) => {
              const isHighlighted = idx === activeResultIdx;
              return (
                <button
                  key={res.id}
                  type="button"
                  onMouseEnter={() => setActiveResultIdx(idx)}
                  onClick={() => {
                    selectSegment(res.id, { focusCamera: true });
                    setSearchExpanded(false);
                  }}
                  className="relative flex w-full items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 text-left cursor-pointer"
                >
                  {isHighlighted && (
                    <motion.span
                      layoutId={reducedMotion ? undefined : `blossom-search-result-active-${scope}`}
                      transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.tabSlide}
                      className="pointer-events-none absolute inset-0 rounded-[8px] bg-[#FFB3B8]"
                    />
                  )}
                  <div className="relative z-10 min-w-0">
                    <div className="flex items-center gap-2">
                      <SafetyStatusGlyph decision={res.decision} size={11} />
                      <span className="truncate text-[12.5px] font-semibold text-[#452637]">
                        {res.title}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate pl-[19px] text-[11px] text-[#6E4458]">
                      {res.subtitle}
                    </div>
                  </div>
                  <span className="relative z-10 shrink-0 st-type-num text-[11.5px] font-semibold text-[#B83F59]">
                    {res.km}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </PopoverSurface>
    </div>
  );

  const renderModeSwitcher = (scope) => (
    <div
      role="tablist"
      aria-label="Map viewing mode"
      data-no-drag="true"
      className="flex items-center gap-0.5 rounded-[8px] border border-[#E3A7AF]/90 bg-[#FFE5E5] p-0.5"
    >
      {VIEW_MODES.map((m) => {
        const active = mapMode === m.id;
        return (
          <button
            key={m.id}
            type="button"
            role="tab"
            data-sparkle-variant={m.id === '3d' ? 'mode-3d' : 'mode-surface'}
            aria-selected={active}
            onClick={() => setMapMode(m.id)}
            className={`group st-focus-ring relative flex h-7 items-center gap-1.5 rounded-[6.5px] px-2.5 text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              active ? 'text-[#FFF7F7]' : 'text-[#452637] hover:text-[#B83F59]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={reducedMotion ? undefined : `overview-blossom-mode-tab-${scope}`}
                transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.tabSlide}
                className="absolute inset-0 rounded-[6.5px] bg-[#B83F59] shadow-xs"
              />
            )}
            <span className="relative z-10 flex items-center">
              <SurfaceModeGlyph mode={m.id} active={active} />
            </span>
            <span className="relative z-10 hidden sm:inline font-display">
              {m.label}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      {/* DESKTOP / TABLET: INDEPENDENTLY DRAGGABLE FLOATING MAP TOOLBAR */}
      <div className="hidden md:block">
        <DraggablePanel
          panelId="toolbar"
          storageKey="st_overview_toolbar_v2"
          ariaLabel="Floating map toolbar"
          getDefaultPosition={(vw, _vh, size) => ({
            x: Math.max(82, vw - (size.width || 560) - 14),
            y: 14,
          })}
          bounds={{
            minLeft: 12,
            minRight: 12,
            minTop: 12,
            minBottom: 14,
            snapCenterX: true,
          }}
          baseZIndex={33}
        >
          {({ dragHandleProps, isDragging }) => (
            <motion.header
              aria-label="Floating map toolbar"
              initial={false}
              animate={
                introComplete || reducedMotion
                  ? { opacity: 1, y: 0 }
                  : { opacity: 0, y: -12 }
              }
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : {
                      duration: 0.42,
                      delay: introComplete ? 0.13 : 0,
                      ease: MOTION_EASE.expo,
                    }
              }
              className={`flex items-center gap-2 rounded-[13px] border bg-[#FFD5D5] px-2 py-1.5 text-[#452637] transition-shadow duration-150 ${
                introComplete || reducedMotion ? 'pointer-events-auto' : 'pointer-events-none'
              } ${
                isDragging
                  ? 'border-[#B83F59] shadow-[0_20px_46px_rgba(69,38,55,0.28)]'
                  : 'border-[#E3A7AF] st-surface-elevated'
              }`}
            >
              {/* Dedicated Left Drag Handle */}
              <div
                {...dragHandleProps}
                title="Drag to reposition map toolbar (double-click to reset)"
                className="flex h-8 w-5 shrink-0 items-center justify-center rounded-[7px] text-[#6E4458]/80 hover:bg-[#FFB3B8] hover:text-[#452637] cursor-grab active:cursor-grabbing select-none"
              >
                <GripVertical className="h-4 w-4" aria-hidden="true" />
              </div>

              {/* Expanding Search */}
              {renderSearchControl(desktopSearchRef, desktopInputRef, 'desktop')}

              {/* Inline Active Risk Filter Chip (only rendered while filtered) */}
              <AnimatePresence>
                {activeFilterMeta && (
                  <motion.div
                    initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.14 }}
                    data-no-drag="true"
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#E3A7AF] bg-[#FFE5E5] px-2.5 py-1 text-[11.5px] whitespace-nowrap"
                  >
                    <SafetyStatusGlyph decision={decisionFilter} size={11} />
                    <span className="font-bold" style={{ color: activeFilterTextColor }}>
                      {activeFilterMeta.shortLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDecisionFilter('ALL')}
                      aria-label="Clear risk category filter"
                      className="inline-flex items-center rounded p-0.5 text-[#6E4458] hover:bg-[#FFB3B8] hover:text-[#452637] cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="h-4 w-px bg-[#E3A7AF]" />

              {/* Street | Satellite | 3D Switcher */}
              {renderModeSwitcher('desktop')}

              <div className="h-4 w-px bg-[#E3A7AF]" />

              {/* Essential Zoom / 3D Orbit / Fit Controls */}
              <div data-no-drag="true" className="flex items-center">
                <MapControls inline={true} />
              </div>
            </motion.header>
          )}
        </DraggablePanel>
      </div>

      {/* MOBILE (<768px): RESPONSIVE COMPACT TOP BAR */}
      <motion.header
        aria-label="Mobile map controls"
        initial={false}
        animate={introComplete || reducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: -10 }}
        transition={
          reducedMotion
            ? { duration: 0 }
            : { duration: 0.38, delay: introComplete ? 0.1 : 0, ease: MOTION_EASE.expo }
        }
        className="pointer-events-none fixed left-3 right-3 top-3 z-35 flex items-start justify-between gap-2 md:hidden"
      >
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="pointer-events-auto flex min-w-0 items-center gap-1.5 rounded-[12px] border border-[#E3A7AF] bg-[#FFD5D5] p-1.5 text-[#452637] shadow-[0_10px_28px_rgba(69,38,55,0.16)]"
        >
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Open corridor panel"
            className="st-interactive st-focus-ring flex h-8 items-center gap-1.5 rounded-[8px] border border-[#E3A7AF] bg-[#FFB3B8] px-2.5 text-[#452637] cursor-pointer shrink-0"
          >
            <Menu className="h-4 w-4 text-[#B83F59]" />
            {corridor?.code && (
              <span className="font-sign text-[13.5px] tracking-[0.04em]">{corridor.code}</span>
            )}
          </button>

          {renderSearchControl(mobileSearchRef, mobileInputRef, 'mobile')}
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="pointer-events-auto flex shrink-0 items-center rounded-[12px] border border-[#E3A7AF] bg-[#FFD5D5] p-1.5 text-[#452637] shadow-[0_10px_28px_rgba(69,38,55,0.16)]"
        >
          {renderModeSwitcher('mobile')}
        </div>
      </motion.header>
    </>
  );
}
