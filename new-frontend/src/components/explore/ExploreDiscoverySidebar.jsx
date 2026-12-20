import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
  RotateCcw,
  GitCompareArrows,
  Check,
  MapPin,
  Info,
  X,
} from 'lucide-react';
import {
  RURAL_DISCOVERY_PRESETS,
  getRuralDiscoveryHotspots,
} from '../../adapters/exploreNetworkAdapter.js';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { MOTION_EASE, MOTION_TRANSITION } from '../../motion/motionTokens.js';
import { AnimatedNumber, useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';

export default function ExploreDiscoverySidebar({
  corridors,
  filteredCorridors,
  districts,
  networkSummary,
  onSelectCorridor,
  onFocusHotspot,
  mobileOpen,
  onCloseMobile,
}) {
  const reducedMotion = useReducedMotionPref();
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  const filters = useAppStore((s) => s.explore.filters);
  const setFilter = useAppStore((s) => s.setExploreFilter);
  const resetFilters = useAppStore((s) => s.resetExploreFilters);
  const selectedCorridorId = useAppStore((s) => s.explore.selectedCorridorId);
  const hoveredCorridorId = useAppStore((s) => s.explore.hoveredCorridorId);
  const setHoveredCorridor = useAppStore((s) => s.setExploreHoveredCorridor);
  const comparisonIds = useAppStore((s) => s.explore.comparisonIds);
  const toggleComparison = useAppStore((s) => s.toggleExploreComparison);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.context !== 'all') n += 1;
    if (filters.district !== 'ALL') n += 1;
    if (filters.highwayClass !== 'ALL') n += 1;
    if (filters.riskCategory !== 'ALL') n += 1;
    if (filters.evidenceBand !== 'ALL') n += 1;
    if (filters.infrastructure !== 'ALL') n += 1;
    if (filters.speedSignal !== 'ALL') n += 1;
    if (filters.ruralPreset !== 'all') n += 1;
    return n;
  }, [filters]);

  const ruralHotspots = useMemo(
    () => getRuralDiscoveryHotspots(filteredCorridors, filters.ruralPreset),
    [filteredCorridors, filters.ruralPreset]
  );

  const content = (
    <div className="flex h-full flex-col overflow-hidden bg-[#232426] text-[#F5F5F3]">
      {/* Mobile Drawer Header */}
      {mobileOpen && (
        <div className="flex items-center justify-between border-b border-[#393A3D] px-4 py-3 md:hidden">
          <span className="font-display text-sm font-bold text-[#F5F5F3]">Corridor Explorer</span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close discovery panel"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 1. Dynamic Network Summary Metrics (Clean Tabular Grid — No Nested Card Clutter) */}
      <div className="shrink-0 border-b border-[#393A3D] px-4 py-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-sm font-bold text-[#F5F5F3]">
            Tamil Nadu Network
          </h2>
          <span className="text-[11px] font-medium text-[#A1A5AC] tabular-nums">
            {filteredCorridors.length} of {corridors.length} corridors
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-x-3 gap-y-2">
          <div>
            <div className="text-[10px] font-medium text-[#A1A5AC]">Assessed km</div>
            <div className="font-display text-base font-bold text-[#F5F5F3] tabular-nums">
              <AnimatedNumber value={networkSummary.totalKm} decimals={2} duration={620} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#A1A5AC]">Segments</div>
            <div className="font-display text-base font-bold text-[#F5F5F3] tabular-nums">
              <AnimatedNumber value={networkSummary.totalSegments} duration={620} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#A1A5AC]">Avg Evidence</div>
            <div className="font-display text-base font-bold text-[#C2F75B] tabular-nums">
              {networkSummary.avgEvidencePct !== null ? (
                <AnimatedNumber value={networkSummary.avgEvidencePct} suffix="%" duration={640} animateOnMount />
              ) : (
                '--'
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#A1A5AC]">Priority Review</div>
            <div className="font-display text-sm font-bold text-[#FF5267] tabular-nums">
              <AnimatedNumber value={networkSummary.prioritySegments} duration={560} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#A1A5AC]">Verify First</div>
            <div className="font-display text-sm font-bold text-[#FFB547] tabular-nums">
              <AnimatedNumber value={networkSummary.verifySegments} duration={560} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#A1A5AC]">Unassessed</div>
            <div className="font-display text-sm font-bold text-[#98A2B3] tabular-nums">
              <AnimatedNumber value={networkSummary.unassessedSegments} duration={560} animateOnMount />
            </div>
          </div>
        </div>
      </div>

      {/* 2. Scrollable Discovery Body */}
      <div className="flex-1 overflow-y-auto st-scroll px-4 py-3 space-y-4">
        {/* Context Switcher: All / Rural Highways / Chennai Urban Pilot */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#B8BBC0]">Corridor Context</span>
            <span className="text-[10px] text-[#797D84]">Rural priority</span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#1C1D1F] p-1">
            {[
              { id: 'all', label: 'All' },
              { id: 'rural', label: 'Rural' },
              { id: 'urban', label: 'Chennai Pilot' },
            ].map((ctx) => {
              const active = filters.context === ctx.id;
              return (
                <button
                  key={ctx.id}
                  type="button"
                  onClick={() => setFilter('context', ctx.id)}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#C2F75B] text-[#151A0E]'
                      : 'text-[#B8BBC0] hover:bg-[#323336] hover:text-[#F5F5F3]'
                  }`}
                >
                  {ctx.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dedicated Rural Safety Discovery Chips */}
        {filters.context !== 'urban' && (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#B8BBC0]">
                Rural Safety Discovery
              </span>
              {filters.ruralPreset !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter('ruralPreset', 'all')}
                  className="text-[10px] font-semibold text-[#C2F75B] hover:text-[#D0FF79] cursor-pointer"
                >
                  Clear lens
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {RURAL_DISCOVERY_PRESETS.map((preset) => {
                const active = filters.ruralPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.description}
                    onClick={() => setFilter('ruralPreset', preset.id)}
                    className={`st-interactive rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-[#C2F75B]/60 bg-[#303925] text-[#C2F75B]'
                        : 'border-[#393A3D] bg-[#2B2C2F] text-[#B8BBC0] hover:border-[#484A4E] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Matching Rural Discovery Hotspots (Jump Directly to Map Location) */}
            <AnimatePresence initial={false}>
              {filters.ruralPreset !== 'all' && ruralHotspots.length > 0 && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.popover}
                  className="mt-2.5 rounded-xl border border-[#484A4E] bg-[#2B2C2F] p-2"
                >
                  <div className="mb-1.5 px-1 text-[10px] font-semibold text-[#C2F75B]">
                    Identified Rural Locations ({ruralHotspots.length})
                  </div>
                  <div className="max-h-36 space-y-1 overflow-y-auto st-scroll">
                    {ruralHotspots.map((spot) => (
                      <button
                        key={spot.id}
                        type="button"
                        onClick={() => {
                          onFocusHotspot(spot);
                          if (mobileOpen) onCloseMobile();
                        }}
                        className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[#393A3D] cursor-pointer"
                      >
                        <MapPin
                          className="mt-0.5 h-3 w-3 shrink-0"
                          style={{
                            color: DECISION_META[spot.severity]?.color || '#C2F75B',
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[11px] font-semibold text-[#F5F5F3]">
                            {spot.title}
                          </div>
                          <div className="truncate text-[10px] text-[#A1A5AC]">
                            {spot.subtitle}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Collapsible Advanced Filters */}
        <div className="border-t border-[#393A3D] pt-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              aria-expanded={filtersExpanded}
              className="flex items-center gap-1.5 text-xs font-semibold text-[#E3E4E5] hover:text-[#C2F75B] cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#C2F75B]" />
              <span>Advanced Filters</span>
              {activeFilterCount > 0 && (
                <span className="text-[11px] font-semibold text-[#C2F75B] tabular-nums">
                  ({activeFilterCount})
                </span>
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#A1A5AC] transition-transform duration-150 ${
                  filtersExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C2F75B] hover:text-[#D0FF79] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <AnimatePresence initial={false}>
            {filtersExpanded && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { duration: 0.22, ease: MOTION_EASE.out }
                }
                className="overflow-hidden"
              >
                <div className="mt-2.5 space-y-3 text-xs">
                  {/* Highway Classification — Segmented Control (3 mutually exclusive options) */}
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-[#A1A5AC]">Highway Class</div>
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#1C1D1F] p-1">
                      {[
                        { id: 'ALL', label: 'All' },
                        { id: 'NH', label: 'National' },
                        { id: 'SH', label: 'State' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFilter('highwayClass', opt.id)}
                          className={`rounded-lg py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            filters.highwayClass === opt.id
                              ? 'bg-[#303925] text-[#C2F75B]'
                              : 'text-[#B8BBC0] hover:text-[#F5F5F3]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Evidence Completeness — Segmented Control */}
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-[#A1A5AC]">Evidence Level</div>
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#1C1D1F] p-1">
                      {[
                        { id: 'ALL', label: 'All' },
                        { id: 'high', label: '70%+' },
                        { id: 'needs_work', label: 'Below 70%' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFilter('evidenceBand', opt.id)}
                          className={`rounded-lg py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            filters.evidenceBand === opt.id
                              ? 'bg-[#303925] text-[#C2F75B]'
                              : 'text-[#B8BBC0] hover:text-[#F5F5F3]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Speed Signals — Filter Chips */}
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-[#A1A5AC]">Speed Profile</div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'ALL', label: 'All speeds' },
                        { id: 'exceedance', label: 'Exceedances (>10 km/h)' },
                        { id: 'unverified_limits', label: 'Unverified limits' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFilter('speedSignal', opt.id)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                            filters.speedSignal === opt.id
                              ? 'border-[#C2F75B]/60 bg-[#303925] text-[#C2F75B]'
                              : 'border-[#393A3D] bg-[#2B2C2F] text-[#B8BBC0] hover:text-[#F5F5F3]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* District (only rendered when multiple districts exist) */}
                  {districts.length > 1 && (
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-[#A1A5AC]">
                        District
                      </span>
                      <select
                        value={filters.district}
                        onChange={(e) => setFilter('district', e.target.value)}
                        className="w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2.5 py-1.5 text-xs text-[#F5F5F3] focus:border-[#C2F75B] focus:outline-none"
                      >
                        <option value="ALL">All available districts</option>
                        {districts.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {/* Risk Signal & Infrastructure */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-[#A1A5AC]">
                        Risk Signal
                      </span>
                      <select
                        value={filters.riskCategory}
                        onChange={(e) => setFilter('riskCategory', e.target.value)}
                        className="w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1.5 text-xs text-[#F5F5F3] focus:border-[#C2F75B] focus:outline-none"
                      >
                        <option value="ALL">Any risk</option>
                        <option value="PRIORITY_REVIEW">Priority review</option>
                        <option value="VERIFY_FIRST">Verify first</option>
                        <option value="CANNOT_ASSESS">Has unassessed</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-[#A1A5AC]">
                        Infrastructure
                      </span>
                      <select
                        value={filters.infrastructure}
                        onChange={(e) => setFilter('infrastructure', e.target.value)}
                        className="w-full rounded-lg border border-[#484A4E] bg-[#27282B] px-2 py-1.5 text-xs text-[#F5F5F3] focus:border-[#C2F75B] focus:outline-none"
                      >
                        <option value="ALL">Any feature</option>
                        <option value="schools">Schools</option>
                        <option value="hospitals">Hospitals</option>
                        <option value="junctions">Junctions</option>
                        <option value="pedestrianCrossings">Crossings</option>
                        <option value="busStops">Bus stops</option>
                        <option value="sharpCurves">Sharp curves</option>
                      </select>
                    </label>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 3. Scrollable Assessed Corridors List (Compact, Hairline-Separated Rows) */}
        <div className="border-t border-[#393A3D] pt-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#B8BBC0]">
              Available Corridors
            </span>
            <span className="text-[10px] text-[#797D84]">Hover to highlight route</span>
          </div>

          {filters.context === 'urban' ? (
            <div className="rounded-xl border border-[#393A3D] bg-[#2B2C2F] p-3.5">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
                <div>
                  <div className="text-xs font-semibold text-[#F5F5F3]">
                    Chennai Urban Pilot Unavailable
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#B8BBC0]">
                    Chennai city pilot data is currently unavailable in this workspace. Rural Tamil
                    Nadu highway corridors (NH-332 &amp; SH-58) are maintained separately from urban
                    datasets.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilter('context', 'rural')}
                    className="mt-2.5 text-[11px] font-semibold text-[#C2F75B] hover:text-[#D0FF79] cursor-pointer"
                  >
                    Switch to Rural Tamil Nadu Corridors →
                  </button>
                </div>
              </div>
            </div>
          ) : filteredCorridors.length === 0 ? (
            <div className="rounded-xl border border-[#393A3D] bg-[#2B2C2F] p-4 text-center">
              <div className="text-xs font-semibold text-[#E3E4E5]">
                No corridors match current filters
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 text-xs font-semibold text-[#C2F75B] hover:text-[#D0FF79] cursor-pointer"
              >
                Reset all filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#393A3D] border-y border-[#393A3D]">
              {filteredCorridors.map((c, idx) => {
                const isSelected = selectedCorridorId === c.id;
                const isHovered = hoveredCorridorId === c.id;
                const isCompared = comparisonIds.includes(c.id);
                const m = c.metrics;

                return (
                  <motion.div
                    key={c.id}
                    layout={!reducedMotion}
                    initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { duration: 0.36, delay: Math.min(idx * 0.06, 0.24), ease: MOTION_EASE.gentle }
                    }
                    onMouseEnter={() => setHoveredCorridor(c.id)}
                    onMouseLeave={() => setHoveredCorridor(null)}
                    className={`group relative transition-colors duration-200 ${
                      isSelected
                        ? 'bg-[#323336]'
                        : isHovered
                          ? 'bg-[#2B2C2F]'
                          : 'hover:bg-[#2B2C2F]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 py-3 px-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCorridor(c.id);
                          if (mobileOpen) onCloseMobile();
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm font-extrabold text-[#F5F5F3]">
                            {c.code}
                          </span>
                          <span className="text-[11px] font-medium text-[#A1A5AC]">
                            {c.highwayClassLabel}
                          </span>
                          {isSelected && (
                            <span className="text-[10px] font-semibold text-[#C2F75B]">
                              · Selected
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 truncate text-xs font-medium text-[#E3E4E5]">
                          {c.startLabel} → {c.endLabel}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#A1A5AC] tabular-nums">
                          <span>{c.district}</span>
                          <span aria-hidden="true">·</span>
                          <span>{c.lengthKm} km</span>
                          <span aria-hidden="true">·</span>
                          <span>{c.segmentCount} segs</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#C2F75B]">{m.avgEvidencePct}% evidence</span>
                        </div>

                        {/* Compact Proportional 4-Category Risk Distribution Bar */}
                        <div
                          className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-[#393A3D]"
                          aria-label={`Risk distribution: ${m.priorityCount} priority, ${m.verifyCount} verify first, ${m.monitorCount} monitor, ${m.unassessedCount} unassessed`}
                        >
                          {m.priorityPct > 0 && (
                            <span
                              style={{ width: `${m.priorityPct}%`, backgroundColor: '#FF5267' }}
                            />
                          )}
                          {m.verifyPct > 0 && (
                            <span
                              style={{ width: `${m.verifyPct}%`, backgroundColor: '#FFB547' }}
                            />
                          )}
                          {m.monitorPct > 0 && (
                            <span
                              style={{ width: `${m.monitorPct}%`, backgroundColor: '#32D296' }}
                            />
                          )}
                          {m.unassessedPct > 0 && (
                            <span
                              style={{ width: `${m.unassessedPct}%`, backgroundColor: '#98A2B3' }}
                            />
                          )}
                        </div>

                        <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#A1A5AC] tabular-nums">
                          <span>
                            <strong className="font-semibold text-[#FF5267]">{m.priorityCount}</strong>{' '}
                            priority ·{' '}
                            <strong className="font-semibold text-[#FFB547]">{m.verifyCount}</strong>{' '}
                            verify ·{' '}
                            <strong className="font-semibold text-[#98A2B3]">
                              {m.unassessedCount}
                            </strong>{' '}
                            unassessed
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-[#797D84] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#C2F75B]" />
                        </div>
                      </button>

                      {/* Compact Compare Toggle */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleComparison(c.id);
                        }}
                        title={
                          isCompared
                            ? `Remove ${c.code} from comparison`
                            : `Add ${c.code} to side-by-side comparison`
                        }
                        aria-label={
                          isCompared
                            ? `Remove ${c.code} from comparison`
                            : `Compare ${c.code}`
                        }
                        aria-pressed={isCompared}
                        className={`st-interactive mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                          isCompared
                            ? 'border-[#C2F75B]/60 bg-[#303925] text-[#C2F75B]'
                            : 'border-[#484A4E] bg-[#2B2C2F] text-[#A1A5AC] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
                        }`}
                      >
                        {isCompared ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <GitCompareArrows className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>

        {/* Honest Data Provenance Footnote */}
        <div className="border-t border-[#393A3D] pt-2.5 text-[11px] leading-relaxed text-[#797D84]">
          OpenStreetMap road centerlines paired with preliminary demonstration screening metrics.
          Unassessed segments indicate missing survey evidence, never zero risk.
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop / Laptop Persistent Collapsible Sidebar */}
      <aside
        aria-label="Corridor discovery sidebar"
        className="hidden md:block h-full w-[320px] lg:w-[344px] shrink-0 border-r border-[#393A3D]"
      >
        {content}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex md:hidden bg-black/65"
            onClick={onCloseMobile}
          >
            <motion.div
              initial={reducedMotion ? false : { x: '-100%' }}
              animate={{ x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { x: '-100%' }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.28, ease: MOTION_EASE.out }
              }
              onClick={(e) => e.stopPropagation()}
              className="h-full w-[min(340px,88vw)] border-r border-[#484A4E] shadow-2xl"
            >
              {content}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
