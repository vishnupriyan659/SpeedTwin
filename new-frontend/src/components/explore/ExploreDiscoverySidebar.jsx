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
    <div className="flex h-full flex-col overflow-hidden bg-[#06222C]/96 text-[#F4F8FA]">
      {/* Mobile Drawer Header */}
      {mobileOpen && (
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 md:hidden">
          <span className="font-display text-sm font-bold text-white">Corridor Explorer</span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close discovery panel"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#A3B9BE] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 1. Dynamic Network Summary Metrics (Clean Tabular Grid — No Nested Card Clutter) */}
      <div className="shrink-0 border-b border-white/10 px-4 py-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-sm font-bold text-[#F4F8FA]">
            Tamil Nadu Network
          </h2>
          <span className="text-[11px] font-medium text-[#8FA8AE] tabular-nums">
            {filteredCorridors.length} of {corridors.length} corridors
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-x-3 gap-y-2">
          <div>
            <div className="text-[10px] font-medium text-[#8BA5AC]">Assessed km</div>
            <div className="font-display text-base font-bold text-white tabular-nums">
              <AnimatedNumber value={networkSummary.totalKm} decimals={2} duration={620} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#8BA5AC]">Segments</div>
            <div className="font-display text-base font-bold text-white tabular-nums">
              <AnimatedNumber value={networkSummary.totalSegments} duration={620} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#8BA5AC]">Avg Evidence</div>
            <div className="font-display text-base font-bold text-[#5DF2BC] tabular-nums">
              {networkSummary.avgEvidencePct !== null ? (
                <AnimatedNumber value={networkSummary.avgEvidencePct} suffix="%" duration={640} animateOnMount />
              ) : (
                '--'
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#8BA5AC]">Priority Review</div>
            <div className="font-display text-sm font-bold text-[#FF7A8A] tabular-nums">
              <AnimatedNumber value={networkSummary.prioritySegments} duration={560} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#8BA5AC]">Verify First</div>
            <div className="font-display text-sm font-bold text-[#FFD085] tabular-nums">
              <AnimatedNumber value={networkSummary.verifySegments} duration={560} animateOnMount />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-[#8BA5AC]">Unassessed</div>
            <div className="font-display text-sm font-bold text-[#B8C2CE] tabular-nums">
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
            <span className="text-[11px] font-semibold text-[#9EB5BC]">Corridor Context</span>
            <span className="text-[10px] text-[#7D98A0]">Rural priority</span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#031921] p-1">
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
                      ? 'bg-[#0C3542] text-[#5DF2BC]'
                      : 'text-[#9CB4BA] hover:text-white'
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
              <span className="text-[11px] font-semibold text-[#9EB5BC]">
                Rural Safety Discovery
              </span>
              {filters.ruralPreset !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter('ruralPreset', 'all')}
                  className="text-[10px] font-semibold text-[#5DF2BC] hover:text-white cursor-pointer"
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
                        ? 'border-[#5DF2BC]/60 bg-[#35DFC0]/16 text-[#6BF2C2]'
                        : 'border-white/10 bg-[#031921]/80 text-[#B8CDD2] hover:border-white/25 hover:text-white'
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
                  className="mt-2.5 rounded-xl border border-[#35DFC0]/25 bg-[#041C24]/90 p-2"
                >
                  <div className="mb-1.5 px-1 text-[10px] font-semibold text-[#5DF2BC]">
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
                        className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.06] cursor-pointer"
                      >
                        <MapPin
                          className="mt-0.5 h-3 w-3 shrink-0"
                          style={{
                            color: DECISION_META[spot.severity]?.color || '#35DFC0',
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[11px] font-semibold text-[#F4F8FA]">
                            {spot.title}
                          </div>
                          <div className="truncate text-[10px] text-[#8FA8AE]">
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
        <div className="border-t border-white/10 pt-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              aria-expanded={filtersExpanded}
              className="flex items-center gap-1.5 text-xs font-semibold text-[#DCE9ED] hover:text-[#5DF2BC] cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#5DF2BC]" />
              <span>Advanced Filters</span>
              {activeFilterCount > 0 && (
                <span className="text-[11px] font-semibold text-[#5DF2BC] tabular-nums">
                  ({activeFilterCount})
                </span>
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#8FA8AE] transition-transform duration-150 ${
                  filtersExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5DF2BC] hover:text-white cursor-pointer"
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
                    <div className="mb-1 text-[11px] font-medium text-[#8FA8AE]">Highway Class</div>
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#031921] p-1">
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
                              ? 'bg-[#0C3542] text-[#5DF2BC]'
                              : 'text-[#9CB4BA] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Evidence Completeness — Segmented Control */}
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-[#8FA8AE]">Evidence Level</div>
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#031921] p-1">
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
                              ? 'bg-[#0C3542] text-[#5DF2BC]'
                              : 'text-[#9CB4BA] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Speed Signals — Filter Chips */}
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-[#8FA8AE]">Speed Profile</div>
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
                              ? 'border-[#5DF2BC]/60 bg-[#35DFC0]/16 text-[#6BF2C2]'
                              : 'border-white/10 bg-[#031921] text-[#B8CDD2] hover:text-white'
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
                      <span className="mb-1 block text-[11px] font-medium text-[#8FA8AE]">
                        District
                      </span>
                      <select
                        value={filters.district}
                        onChange={(e) => setFilter('district', e.target.value)}
                        className="w-full rounded-lg border border-white/12 bg-[#031921] px-2.5 py-1.5 text-xs text-[#F4F8FA] focus:border-[#5DF2BC] focus:outline-none"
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
                      <span className="mb-1 block text-[11px] font-medium text-[#8FA8AE]">
                        Risk Signal
                      </span>
                      <select
                        value={filters.riskCategory}
                        onChange={(e) => setFilter('riskCategory', e.target.value)}
                        className="w-full rounded-lg border border-white/12 bg-[#031921] px-2 py-1.5 text-xs text-[#F4F8FA] focus:border-[#5DF2BC] focus:outline-none"
                      >
                        <option value="ALL">Any risk</option>
                        <option value="PRIORITY_REVIEW">Priority review</option>
                        <option value="VERIFY_FIRST">Verify first</option>
                        <option value="CANNOT_ASSESS">Has unassessed</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-[#8FA8AE]">
                        Infrastructure
                      </span>
                      <select
                        value={filters.infrastructure}
                        onChange={(e) => setFilter('infrastructure', e.target.value)}
                        className="w-full rounded-lg border border-white/12 bg-[#031921] px-2 py-1.5 text-xs text-[#F4F8FA] focus:border-[#5DF2BC] focus:outline-none"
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
        <div className="border-t border-white/10 pt-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#9EB5BC]">
              Available Corridors
            </span>
            <span className="text-[10px] text-[#7D98A0]">Hover to highlight route</span>
          </div>

          {filters.context === 'urban' ? (
            <div className="rounded-xl border border-white/12 bg-[#031921]/90 p-3.5">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
                <div>
                  <div className="text-xs font-semibold text-[#F4F8FA]">
                    Chennai Urban Pilot Unavailable
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#9BB3B9]">
                    Chennai city pilot data is currently unavailable in this workspace. Rural Tamil
                    Nadu highway corridors (NH-332 &amp; SH-58) are maintained separately from urban
                    datasets.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilter('context', 'rural')}
                    className="mt-2.5 text-[11px] font-semibold text-[#5DF2BC] hover:text-white cursor-pointer"
                  >
                    Switch to Rural Tamil Nadu Corridors →
                  </button>
                </div>
              </div>
            </div>
          ) : filteredCorridors.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#031921]/80 p-4 text-center">
              <div className="text-xs font-semibold text-[#DCE9ED]">
                No corridors match current filters
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 text-xs font-semibold text-[#5DF2BC] hover:text-white cursor-pointer"
              >
                Reset all filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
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
                        ? 'bg-[#0C3542]/80'
                        : isHovered
                          ? 'bg-white/[0.05]'
                          : 'hover:bg-white/[0.04]'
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
                          <span className="font-display text-sm font-extrabold text-white">
                            {c.code}
                          </span>
                          <span className="text-[11px] font-medium text-[#8FA8AE]">
                            {c.highwayClassLabel}
                          </span>
                          {isSelected && (
                            <span className="text-[10px] font-semibold text-[#5DF2BC]">
                              · Selected
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 truncate text-xs font-medium text-[#DCE9ED]">
                          {c.startLabel} → {c.endLabel}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#95AEB5] tabular-nums">
                          <span>{c.district}</span>
                          <span aria-hidden="true">·</span>
                          <span>{c.lengthKm} km</span>
                          <span aria-hidden="true">·</span>
                          <span>{c.segmentCount} segs</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#5DF2BC]">{m.avgEvidencePct}% evidence</span>
                        </div>

                        {/* Compact Proportional 4-Category Risk Distribution Bar */}
                        <div
                          className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-white/10"
                          aria-label={`Risk distribution: ${m.priorityCount} priority, ${m.verifyCount} verify first, ${m.monitorCount} monitor, ${m.unassessedCount} unassessed`}
                        >
                          {m.priorityPct > 0 && (
                            <span
                              style={{ width: `${m.priorityPct}%`, backgroundColor: '#FF4D61' }}
                            />
                          )}
                          {m.verifyPct > 0 && (
                            <span
                              style={{ width: `${m.verifyPct}%`, backgroundColor: '#FFB547' }}
                            />
                          )}
                          {m.monitorPct > 0 && (
                            <span
                              style={{ width: `${m.monitorPct}%`, backgroundColor: '#35E5AA' }}
                            />
                          )}
                          {m.unassessedPct > 0 && (
                            <span
                              style={{ width: `${m.unassessedPct}%`, backgroundColor: '#A3AAB8' }}
                            />
                          )}
                        </div>

                        <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#8FA8AE] tabular-nums">
                          <span>
                            <strong className="font-semibold text-[#FF8A98]">{m.priorityCount}</strong>{' '}
                            priority ·{' '}
                            <strong className="font-semibold text-[#FFD085]">{m.verifyCount}</strong>{' '}
                            verify ·{' '}
                            <strong className="font-semibold text-[#B8C2CE]">
                              {m.unassessedCount}
                            </strong>{' '}
                            unassessed
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-[#6D8B93] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#5DF2BC]" />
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
                            ? 'border-[#5DF2BC]/60 bg-[#35DFC0]/18 text-[#5DF2BC]'
                            : 'border-white/12 bg-[#031921] text-[#8FA8AE] hover:border-white/30 hover:text-white'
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
        <div className="border-t border-white/8 pt-2.5 text-[11px] leading-relaxed text-[#7E9BA2]">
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
        className="hidden md:block h-full w-[320px] lg:w-[344px] shrink-0 border-r border-white/10"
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
            className="fixed inset-0 z-50 flex md:hidden bg-black/55 backdrop-blur-xs"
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
              className="h-full w-[min(340px,88vw)] border-r border-white/14 shadow-2xl"
            >
              {content}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
