import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Clock, MapPin, ShieldAlert, ArrowUpRight, Compass } from 'lucide-react';
import { searchExploreNetwork } from '../../adapters/exploreNetworkAdapter.js';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { IllustratedSearchLens } from '../HandcraftedControls.jsx';
import { LandmarkMapSymbol } from '../MapLandmarkIcons.jsx';
import {
  AtlasFitNetworkIcon,
  AtlasFoldedMapIcon,
  HighwayShieldMini,
  SafetyDistributionRibbon,
} from './ExploreAtlasGraphics.jsx';

const RECENT_STORAGE_KEY = 'st_explore_recent_searches_v1';

function readRecentSearches() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 4) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(item) {
  if (typeof window === 'undefined' || !item?.id) return [];
  const next = [
    {
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      kind: item.kind,
      corridorId: item.corridorId || null,
      coords: item.coords || null,
      bbox: item.bbox || null,
      zoom: item.zoom || null,
      severity: item.severity || null,
      district: item.district || null,
    },
    ...readRecentSearches().filter((r) => r.id !== item.id),
  ].slice(0, 4);
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

function SearchResultGlyph({ item }) {
  if (item.kind === 'corridor') {
    const code = item.title?.split(/\s+/)[0] || 'HWY';
    return (
      <HighwayShieldMini
        highwayClass={code.startsWith('SH') ? 'SH' : 'NH'}
        code={code}
        compact
      />
    );
  }
  if (
    item.kind === 'school' ||
    item.kind === 'hospital' ||
    item.kind === 'junction' ||
    item.kind === 'crossing' ||
    item.kind === 'bus_stop'
  ) {
    return <LandmarkMapSymbol type={item.kind} size={18} />;
  }
  if (item.kind === 'zone') {
    return <ShieldAlert className="h-4 w-4 text-[#D12E47] shrink-0" />;
  }
  if (item.kind === 'district') {
    return <Compass className="h-4 w-4 text-[#B83F59] shrink-0" />;
  }
  return <MapPin className="h-4 w-4 text-[#9A687A] shrink-0" />;
}

/**
 * Floating Handcrafted Discovery & Search Instrument
 *
 * - Single compact atlas instrument top-left: illustrated lens + "Find a road or place" + folded-map filter toggle
 * - Unfolds cleanly on focus: recent searches + available corridors when empty; grouped scored results when typing
 * - Hovering any result previews its geographical position on the map without aggressive camera jumping
 * - Full keyboard navigation (ArrowUp / ArrowDown / Enter / Escape) + touch support
 */
export default function ExploreSearchBar({
  searchIndex = [],
  corridors = [],
  onSelectResult,
  onSelectCorridor,
  onPreviewLocation,
  discoveryOpen = false,
  onToggleDiscovery,
  activeFilterCount = 0,
  onFitView,
  selectedCorridorCode = null,
}) {
  const reducedMotion = useReducedMotionPref();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [recentItems, setRecentItems] = useState(() => readRecentSearches());

  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const trimmed = query.trim();

  const groupedResults = useMemo(() => {
    if (!trimmed) return [];
    const results = searchExploreNetwork(searchIndex, trimmed);
    const groups = new Map();
    for (const item of results) {
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push(item);
    }
    return Array.from(groups.entries()).map(([group, items]) => ({ group, items }));
  }, [searchIndex, trimmed]);

  const flatResults = useMemo(() => {
    if (trimmed) {
      return groupedResults.flatMap((g) => g.items);
    }
    // When empty: Recent searches first, then Available corridors
    const recents = recentItems.map((r) => ({ ...r, _section: 'recent' }));
    const corrItems = corridors.map((c) => ({
      id: `corr-quick-${c.id}`,
      corridorId: c.id,
      kind: 'corridor',
      title: `${c.code} · ${c.startLabel} to ${c.endLabel}`,
      subtitle: `${c.district} · ${c.lengthKm} km · ${c.segmentCount} segments`,
      bbox: c.bbox,
      coords: c.centerGps,
      _corridor: c,
      _section: 'corridor',
    }));
    return [...recents, ...corrItems];
  }, [trimmed, groupedResults, recentItems, corridors]);

  useEffect(() => {
    setActiveIdx(0);
  }, [trimmed, open]);

  // Close on outside click & clear any hover preview
  useEffect(() => {
    const onDocDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        onPreviewLocation?.(null);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [onPreviewLocation]);

  // Keyboard shortcut '/' to focus search
  useEffect(() => {
    const onGlobalKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '/') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  const commitItem = (item) => {
    if (!item) return;
    onPreviewLocation?.(null);
    setOpen(false);
    if (item._corridor && onSelectCorridor) {
      setQuery(item._corridor.code);
      setRecentItems(
        saveRecentSearch({
          id: `corridor-${item._corridor.id}`,
          kind: 'corridor',
          corridorId: item._corridor.id,
          title: `${item._corridor.code} · ${item._corridor.startLabel} – ${item._corridor.endLabel}`,
          subtitle: `${item._corridor.district} · ${item._corridor.lengthKm} km`,
          bbox: item._corridor.bbox,
          coords: item._corridor.centerGps,
        })
      );
      onSelectCorridor(item._corridor.id);
      return;
    }
    setQuery(item.title);
    setRecentItems(saveRecentSearch(item));
    onSelectResult?.(item);
  };

  const handleKeyDown = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => {
        const next = Math.min(flatResults.length - 1, i + 1);
        const target = flatResults[next];
        if (target?.coords) onPreviewLocation?.(target);
        return next;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => {
        const next = Math.max(0, i - 1);
        const target = flatResults[next];
        if (target?.coords) onPreviewLocation?.(target);
        return next;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (flatResults[activeIdx]) {
        commitItem(flatResults[activeIdx]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      onPreviewLocation?.(null);
      inputRef.current?.blur();
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Compact Handcrafted Atlas Search Instrument */}
      <div
        className={`flex items-center gap-1.5 rounded-[13px] border bg-[#FFF5F2]/97 p-1.5 shadow-[0_12px_30px_rgba(69,38,55,0.16)] transition-colors duration-150 ${
          open || discoveryOpen
            ? 'border-[#B83F59]'
            : 'border-[#E3A7AF] hover:border-[#D08B97]'
        }`}
      >
        <div className="group relative flex min-w-0 flex-1 items-center pl-2">
          <IllustratedSearchLens active={open || Boolean(trimmed)} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => {
              setOpen(true);
              if (discoveryOpen) onToggleDiscovery?.(false);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Find a road or place"
            aria-label="Find a road or place"
            aria-expanded={open}
            aria-autocomplete="list"
            role="combobox"
            className="h-8 w-full min-w-0 bg-transparent pl-2.5 pr-7 text-[13px] font-medium text-[#452637] placeholder:text-[#9A687A] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                onPreviewLocation?.(null);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-1 flex h-6 w-6 items-center justify-center rounded-[7px] text-[#9A687A] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <span aria-hidden="true" className="h-5 w-px bg-[#E3A7AF]/75 shrink-0" />

        {/* Single Folded-Map Discovery Filter Trigger */}
        <button
          type="button"
          data-sparkle-variant="explore"
          onClick={() => {
            setOpen(false);
            onPreviewLocation?.(null);
            onToggleDiscovery?.();
          }}
          aria-expanded={discoveryOpen}
          aria-label="Discovery filters and layers"
          title="Discovery categories & filters"
          className={`group st-interactive st-focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] border px-2.5 text-[12px] font-semibold cursor-pointer whitespace-nowrap transition-all duration-150 active:scale-[0.97] ${
            discoveryOpen
              ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
              : activeFilterCount > 0
                ? 'border-[#B83F59]/65 bg-[#FFE5E5] text-[#B83F59]'
                : 'border-transparent bg-transparent text-[#452637] hover:bg-[#FFE5E5]'
          }`}
        >
          <AtlasFoldedMapIcon active={discoveryOpen} />
          <span className="hidden sm:inline">Discover</span>
          {activeFilterCount > 0 && (
            <span
              className={`font-mono text-[10.5px] font-bold tabular-nums ${
                discoveryOpen ? 'text-[#F5D9A6]' : 'text-[#B83F59]'
              }`}
            >
              {activeFilterCount}
            </span>
          )}
        </button>

        {onFitView && (
          <>
            <span aria-hidden="true" className="h-5 w-px bg-[#E3A7AF]/75 shrink-0" />
            <button
              type="button"
              data-sparkle-variant="highway"
              onClick={() => {
                setOpen(false);
                onPreviewLocation?.(null);
                onFitView();
              }}
              aria-label={
                selectedCorridorCode
                  ? `Fit entire ${selectedCorridorCode} highway`
                  : 'Fit all assessed corridors'
              }
              title={
                selectedCorridorCode
                  ? `Fit entire ${selectedCorridorCode} highway`
                  : 'Fit both NH-332 and SH-58 corridors'
              }
              className="group st-interactive st-focus-ring st-champagne-glint inline-flex h-8 shrink-0 items-center gap-1 sm:gap-1.5 rounded-[9px] border border-transparent bg-transparent px-1.5 sm:px-2.5 text-[12px] font-semibold text-[#452637] hover:bg-[#FFE5E5] hover:text-[#B83F59] active:scale-[0.97] cursor-pointer whitespace-nowrap transition-all duration-150"
            >
              <AtlasFitNetworkIcon />
              <span>Fit</span>
            </button>
          </>
        )}
      </div>

      {/* Unfolding Lightweight Discovery Search Surface */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="explore-atlas-search-panel"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -5, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.99 }}
            transition={
              reducedMotion ? { duration: 0 } : { duration: 0.16, ease: MOTION_EASE.out }
            }
            role="listbox"
            onMouseLeave={() => onPreviewLocation?.(null)}
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-[min(62dvh,420px)] overflow-y-auto st-scroll rounded-[14px] border border-[#E3A7AF] bg-[#FFF5F2] shadow-[0_20px_48px_rgba(69,38,55,0.22)]"
          >
            {!trimmed ? (
              <div className="divide-y divide-[#E3A7AF]/55">
                {/* Recent Searches (only when non-empty) */}
                {recentItems.length > 0 && (
                  <div className="py-1.5">
                    <div className="flex items-center justify-between px-3.5 py-1">
                      <span className="text-[10.5px] font-semibold tracking-[0.04em] text-[#9A687A]">
                        Recent searches
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRecentItems([]);
                          try {
                            window.localStorage.removeItem(RECENT_STORAGE_KEY);
                          } catch {
                            // Ignore
                          }
                        }}
                        className="text-[10.5px] font-medium text-[#9A687A] hover:text-[#B83F59] cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    {recentItems.map((item, idx) => {
                      const isActive = idx === activeIdx;
                      return (
                        <button
                          key={`recent-${item.id}`}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => {
                            setActiveIdx(idx);
                            if (item.coords) onPreviewLocation?.(item);
                          }}
                          onClick={() => commitItem(item)}
                          className={`flex w-full items-center justify-between gap-2.5 px-3.5 py-2 text-left cursor-pointer transition-colors ${
                            isActive ? 'bg-[#FFE5E5]' : 'hover:bg-[#FFE5E5]/65'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Clock className="h-3.5 w-3.5 shrink-0 text-[#9A687A]" />
                            <div className="min-w-0">
                              <div className="truncate text-[12.5px] font-medium text-[#452637]">
                                {item.title}
                              </div>
                              {item.subtitle && (
                                <div className="truncate text-[11px] text-[#6E4458]">
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#9A687A]" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Available Corridors */}
                <div className="py-1.5">
                  <div className="px-3.5 py-1 text-[10.5px] font-semibold tracking-[0.04em] text-[#9A687A]">
                    Available corridors
                  </div>
                  {corridors.map((c, cIdx) => {
                    const idx = recentItems.length + cIdx;
                    const isActive = idx === activeIdx;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => {
                          setActiveIdx(idx);
                          onPreviewLocation?.({
                            id: `preview-${c.id}`,
                            corridorId: c.id,
                            title: c.code,
                            subtitle: `${c.startLabel} → ${c.endLabel}`,
                            coords: c.centerGps,
                            kind: 'corridor',
                          });
                        }}
                        onClick={() =>
                          commitItem({
                            id: `corr-quick-${c.id}`,
                            corridorId: c.id,
                            kind: 'corridor',
                            title: c.code,
                            _corridor: c,
                          })
                        }
                        className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left cursor-pointer transition-colors ${
                          isActive ? 'bg-[#FFE5E5]' : 'hover:bg-[#FFE5E5]/65'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <HighwayShieldMini
                              highwayClass={c.highwayClass}
                              code={c.code}
                              compact
                            />
                            <span className="font-editorial text-[13px] font-medium text-[#452637] truncate">
                              {c.startLabel} – {c.endLabel}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2.5 text-[11px] text-[#6E4458]">
                            <span className="truncate">{c.district}</span>
                            <span className="text-[#E3A7AF]">·</span>
                            <span className="font-mono tabular-nums">{c.lengthKm} km</span>
                            <span className="text-[#E3A7AF]">·</span>
                            <span className="font-mono tabular-nums">
                              {c.segmentCount} segments
                            </span>
                          </div>
                          <SafetyDistributionRibbon
                            metrics={c.metrics}
                            height={3.5}
                            className="mt-1.5 max-w-[190px]"
                            showTooltipTitle={false}
                          />
                        </div>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#B83F59]" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : groupedResults.length === 0 ? (
              <div className="px-4 py-5 text-center">
                <div className="font-editorial text-[14px] font-medium text-[#452637]">
                  No matching road or place found
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#6E4458]">
                  Search covers currently assessed Tamil Nadu corridors (NH-332 and SH-58), their
                  villages, schools, hospitals, junctions, safety zones, and segments.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E3A7AF]/50">
                {groupedResults.map(({ group, items }, gIdx) => {
                  const groupLabel = group || 'Matching locations';
                  return (
                    <div key={`${groupLabel}-${gIdx}`} className="py-1.5">
                      <div className="px-3.5 py-1 text-[10.5px] font-semibold tracking-[0.04em] text-[#9A687A]">
                        {groupLabel}
                      </div>
                      {items.map((item, itemIdx) => {
                        const idx = flatResults.indexOf(item);
                        const isActive = idx === activeIdx;
                        return (
                          <button
                            key={`${groupLabel}-${item.id ?? itemIdx}-${idx}`}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => {
                              setActiveIdx(idx);
                              if (item.coords) onPreviewLocation?.(item);
                            }}
                            onClick={() => commitItem(item)}
                            className={`flex w-full items-center justify-between gap-2.5 px-3.5 py-2 text-left cursor-pointer transition-colors ${
                              isActive ? 'bg-[#FFE5E5]' : 'hover:bg-[#FFE5E5]/65'
                            }`}
                          >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-6 min-w-[20px] items-center justify-center shrink-0">
                              <SearchResultGlyph item={item} />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[12.5px] font-semibold text-[#452637]">
                                {item.title}
                              </div>
                              <div className="truncate text-[11px] text-[#6E4458]">
                                {item.subtitle}
                              </div>
                            </div>
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#9A687A]" />
                        </button>
                      );
                    })}
                  </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
