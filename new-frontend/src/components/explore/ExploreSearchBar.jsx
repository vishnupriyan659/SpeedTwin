import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  X,
  Route,
  MapPin,
  GraduationCap,
  Cross,
  GitFork,
  Bus,
  Footprints,
  ShieldAlert,
  Clock,
  Landmark,
  SlidersHorizontal,
} from 'lucide-react';
import { searchExploreNetwork } from '../../adapters/exploreNetworkAdapter.js';
import { MOTION_EASE, POPOVER_VARIANTS } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';

const RECENT_STORAGE_KEY = 'speedtwin_explore_recent_searches_v1';
const MAX_RECENT = 6;

function loadRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function saveRecentSearches(list) {
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    // Storage unavailable
  }
}

function ResultIcon({ item }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  if (item.kind === 'corridor') return <Route className={`${cls} text-[#35DFC0]`} />;
  if (item.kind === 'district') return <Landmark className={`${cls} text-[#7FB8FF]`} />;
  if (item.kind === 'place') return <MapPin className={`${cls} text-[#5DF2BC]`} />;
  if (item.kind === 'zone') return <ShieldAlert className={`${cls} text-[#FFB547]`} />;
  if (item.kind === 'segment') return <SlidersHorizontal className={`${cls} text-[#A8C0C6]`} />;
  if (item.poiType === 'school') return <GraduationCap className={`${cls} text-[#FFB547]`} />;
  if (item.poiType === 'hospital') return <Cross className={`${cls} text-[#FF4D61]`} />;
  if (item.poiType === 'junction') return <GitFork className={`${cls} text-[#35DFC0]`} />;
  if (item.poiType === 'bus_stop') return <Bus className={`${cls} text-[#5294FF]`} />;
  return <Footprints className={`${cls} text-[#CFE0E4]`} />;
}

export default function ExploreSearchBar({ searchIndex, onSelectResult }) {
  const reducedMotion = useReducedMotionPref();
  const rootRef = useRef(null);
  const inputRef = useRef(null);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState(() => loadRecentSearches());

  // Debounce search input cleanly (120ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 120);
    return () => clearTimeout(timer);
  }, [query]);

  // Close on outside click
  useEffect(() => {
    const onOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const results = useMemo(() => {
    if (!debouncedQuery.trim()) return [];
    return searchExploreNetwork(searchIndex || [], debouncedQuery, 14);
  }, [searchIndex, debouncedQuery]);

  // Group results by category while maintaining flat keyboard navigation order
  const groupedResults = useMemo(() => {
    const groups = new Map();
    results.forEach((item, flatIndex) => {
      const cat = item.category || 'Locations';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push({ item, flatIndex });
    });
    return Array.from(groups.entries());
  }, [results]);

  const navigableList = useMemo(() => {
    if (debouncedQuery.trim()) return results;
    return recentSearches;
  }, [debouncedQuery, results, recentSearches]);

  useEffect(() => {
    setActiveIndex(0);
  }, [debouncedQuery, open]);

  const handleCommit = useCallback(
    (item) => {
      if (!item) return;
      const entry = {
        id: item.id,
        category: item.category,
        kind: item.kind,
        poiType: item.poiType,
        title: item.title,
        subtitle: item.subtitle,
        corridorId: item.corridorId,
        segmentId: item.segmentId,
        segmentNumber: item.segmentNumber,
        district: item.district,
        coords: item.coords,
        bbox: item.bbox,
        zoom: item.zoom,
        severity: item.severity,
      };
      setRecentSearches((prev) => {
        const next = [entry, ...prev.filter((r) => r.id !== entry.id)].slice(0, MAX_RECENT);
        saveRecentSearches(next);
        return next;
      });
      setQuery(item.title);
      setOpen(false);
      onSelectResult(entry);
    },
    [onSelectResult]
  );

  const handleClear = useCallback(() => {
    setQuery('');
    setDebouncedQuery('');
    inputRef.current?.focus();
  }, []);

  const handleClearRecent = useCallback(() => {
    setRecentSearches([]);
    saveRecentSearches([]);
  }, []);

  const handleKeyDown = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!navigableList.length) return;
      setActiveIndex((i) => (i + 1) % navigableList.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!navigableList.length) return;
      setActiveIndex((i) => (i - 1 + navigableList.length) % navigableList.length);
    } else if (e.key === 'Enter') {
      if (navigableList[activeIndex]) {
        e.preventDefault();
        handleCommit(navigableList[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const hasQuery = Boolean(debouncedQuery.trim());

  return (
    <div ref={rootRef} className="relative w-full max-w-[440px]">
      <div
        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 transition-all duration-150 ${
          open
            ? 'border-[#5DF2BC]/65 bg-[#04232E] shadow-[0_0_0_3px_rgba(93,242,188,0.12)]'
            : 'border-white/14 bg-[#031A22]/90 hover:border-white/25'
        }`}
      >
        <Search
          className={`h-3.5 w-3.5 shrink-0 transition-colors ${
            open ? 'text-[#5DF2BC]' : 'text-[#8FA8AE]'
          }`}
        />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search NH-332, SH-58, district, village, school, segment..."
          aria-label="Search highways, corridors, districts, villages, schools, hospitals, junctions, or segments"
          aria-expanded={open}
          aria-autocomplete="list"
          className="w-full min-w-0 bg-transparent text-xs text-[#F4F8FA] placeholder:text-[#7E9BA2] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear search"
            className="st-interactive flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[#8FA8AE] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Animated Categorised Suggestions & Recent Searches Dropdown */}
      <AnimatePresence>
        {open && (
          <motion.div
            variants={reducedMotion ? undefined : POPOVER_VARIANTS}
            initial={reducedMotion ? { opacity: 1 } : 'initial'}
            animate={reducedMotion ? { opacity: 1 } : 'animate'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            role="listbox"
            className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-[min(68vh,420px)] overflow-y-auto st-scroll rounded-2xl border border-white/16 bg-[#05202A]/98 p-2 shadow-[0_18px_48px_rgba(2,12,18,0.65)] backdrop-blur-md"
          >
            {hasQuery ? (
              groupedResults.length > 0 ? (
                <div className="space-y-2.5">
                  {groupedResults.map(([category, entries]) => (
                    <div key={category}>
                      <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-[#88A5AC] uppercase">
                        {category}
                      </div>
                      <div className="space-y-0.5">
                        {entries.map(({ item, flatIndex }) => {
                          const isActive = flatIndex === activeIndex;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="option"
                              aria-selected={isActive}
                              onMouseEnter={() => setActiveIndex(flatIndex)}
                              onClick={() => handleCommit(item)}
                              className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors duration-100 cursor-pointer ${
                                isActive
                                  ? 'bg-[#0C3542] text-white'
                                  : 'text-[#DCE9ED] hover:bg-white/[0.06]'
                              }`}
                            >
                              <ResultIcon item={item} />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-semibold text-[#F4F8FA]">
                                  {item.title}
                                </div>
                                <div className="truncate text-[11px] text-[#97B1B8]">
                                  {item.subtitle}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-3 py-5 text-center">
                  <div className="text-xs font-semibold text-[#DCE9ED]">
                    No matching geographical records for “{debouncedQuery.trim()}”
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#8BA5AC]">
                    Search available corridors (NH-332, SH-58), districts (Viluppuram, Chengalpattu),
                    towns (Koliyanur, Valavanur, Thirukazhukundram), schools, junctions, or segment IDs.
                  </p>
                </div>
              )
            ) : (
              <div className="space-y-2">
                {recentSearches.length > 0 ? (
                  <div>
                    <div className="flex items-center justify-between px-2 pb-1">
                      <span className="text-[10px] font-semibold tracking-wider text-[#88A5AC] uppercase">
                        Recent Searches
                      </span>
                      <button
                        type="button"
                        onClick={handleClearRecent}
                        className="text-[10px] font-medium text-[#5DF2BC] hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="space-y-0.5">
                      {recentSearches.map((item, idx) => {
                        const isActive = idx === activeIndex;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setActiveIndex(idx)}
                            onClick={() => handleCommit(item)}
                            className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                              isActive ? 'bg-[#0C3542] text-white' : 'text-[#DCE9ED] hover:bg-white/[0.06]'
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5 shrink-0 text-[#7E9BA2]" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-medium text-[#F4F8FA]">
                                {item.title}
                              </div>
                              <div className="truncate text-[10px] text-[#8FA8AE]">
                                {item.subtitle}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="px-2 py-2">
                    <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-[#88A5AC] uppercase">
                      Quick Jump Suggestions
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {['NH-332', 'SH-58', 'School', 'Junction', 'Viluppuram', 'Seg 17'].map(
                        (hint) => (
                          <motion.button
                            key={hint}
                            type="button"
                            whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                            transition={{ duration: 0.12, ease: MOTION_EASE.out }}
                            onClick={() => {
                              setQuery(hint);
                              setDebouncedQuery(hint);
                              inputRef.current?.focus();
                            }}
                            className="rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-[#CFE0E4] hover:border-[#35DFC0]/50 hover:text-[#5DF2BC] cursor-pointer"
                          >
                            {hint}
                          </motion.button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
