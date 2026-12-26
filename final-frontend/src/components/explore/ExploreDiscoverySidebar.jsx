import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ChevronDown,
  RotateCcw,
  ArrowUpRight,
  AlertTriangle,
  Plus,
  Check,
  MapPin,
} from 'lucide-react';
import {
  RURAL_DISCOVERY_PRESETS,
  getRuralDiscoveryHotspots,
} from '../../adapters/exploreNetworkAdapter.js';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import {
  AtlasCompareRoadsIcon,
  DiscoveryCategoryGlyph,
  HighwayShieldMini,
  SafetyDistributionRibbon,
} from './ExploreAtlasGraphics.jsx';

const CATEGORY_COPY = {
  school_frontages: 'Schools',
  village_approaches: 'Village approaches',
  uncontrolled_junctions: 'Junctions',
  pedestrian_zones: 'Pedestrian crossings',
  sharp_bends: 'Sharp bends',
  benchmark_exceedances: 'Speed concerns',
  field_verification: 'Field verification',
};

/**
 * Reimagined Lightweight Discovery & Filter Surface
 *
 * - Never permanently open on startup; unfolds cleanly from the folded-map trigger
 * - Handcrafted illustrated discovery categories showing ONLY data-backed categories + counts
 * - Selecting a category immediately reveals matching geographical locations with hover preview & click focus
 * - Advanced filters tucked under one discreet expandable disclosure preserving all filter logic
 * - Zero pill badges on static metadata, zero nested card-in-card boxes, zero thick left borders
 */
export default function ExploreDiscoverySidebar({
  corridors = [],
  filteredCorridors = [],
  districts = [],
  onSelectCorridor,
  onFocusHotspot,
  onPreviewLocation,
  onOpenOnboarding,
  onClose,
}) {
  const reducedMotion = useReducedMotionPref();
  const filters = useAppStore((s) => s.explore.filters);
  const setFilter = useAppStore((s) => s.setExploreFilter);
  const resetFilters = useAppStore((s) => s.resetExploreFilters);
  const selectedCorridorId = useAppStore((s) => s.explore.selectedCorridorId);
  const comparisonIds = useAppStore((s) => s.explore.comparisonIds);
  const toggleComparison = useAppStore((s) => s.toggleExploreComparison);

  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Compute authentic counts for each discovery category and show ONLY categories backed by actual data
  const discoveryCategories = useMemo(() => {
    return RURAL_DISCOVERY_PRESETS.filter((p) => p.id !== 'all')
      .map((preset) => {
        const spots = getRuralDiscoveryHotspots(filteredCorridors, preset.id);
        return {
          ...preset,
          displayLabel: CATEGORY_COPY[preset.id] || preset.shortLabel,
          count: spots.length,
        };
      })
      .filter((item) => item.count > 0);
  }, [filteredCorridors]);

  const activeHotspots = useMemo(
    () => getRuralDiscoveryHotspots(filteredCorridors, filters.ruralPreset),
    [filteredCorridors, filters.ruralPreset]
  );

  const activeAdvancedCount = useMemo(() => {
    let n = 0;
    if (filters.context !== 'all') n += 1;
    if (filters.district !== 'ALL') n += 1;
    if (filters.highwayClass !== 'ALL') n += 1;
    if (filters.riskCategory !== 'ALL') n += 1;
    if (filters.evidenceBand !== 'ALL') n += 1;
    if (filters.infrastructure !== 'ALL') n += 1;
    if (filters.speedSignal !== 'ALL') n += 1;
    return n;
  }, [filters]);

  const hasAnyFilter = activeAdvancedCount > 0 || filters.ruralPreset !== 'all';

  return (
    <aside
      aria-label="Geographical discovery and filters"
      onMouseLeave={() => onPreviewLocation?.(null)}
      className="flex min-h-0 flex-1 w-full flex-col overflow-hidden bg-[#FFF5F2] text-[#452637]"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E3A7AF]/70 px-4 py-2.5">
        <div>
          <h2 className="font-editorial text-[16px] font-medium leading-tight text-[#452637]">
            Discover roads &amp; places
          </h2>
          <div className="mt-0.5 text-[11px] text-[#6E4458]">
            {filteredCorridors.length} of {corridors.length} Tamil Nadu corridors shown
          </div>
        </div>
        <div className="flex items-center gap-1">
          {hasAnyFilter && (
            <button
              type="button"
              onClick={() => {
                resetFilters();
                onPreviewLocation?.(null);
              }}
              title="Reset all discovery filters"
              className="st-focus-ring inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[11px] font-semibold text-[#B83F59] hover:bg-[#FFE5E5] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close discovery surface"
            className="st-focus-ring flex h-7 w-7 items-center justify-center rounded-[8px] text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto st-scroll divide-y divide-[#E3A7AF]/60">
        {/* 1. Handcrafted Illustrated Discovery Categories */}
        <section className="px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#6E4458]">
              Explore by safety context
            </span>
            {filters.ruralPreset !== 'all' && (
              <button
                type="button"
                onClick={() => setFilter('ruralPreset', 'all')}
                className="text-[11px] font-medium text-[#B83F59] hover:underline cursor-pointer"
              >
                Show all
              </button>
            )}
          </div>

          {discoveryCategories.length > 0 ? (
            <div className="grid grid-cols-1 gap-1">
              {discoveryCategories.map((cat) => {
                const active = filters.ruralPreset === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-discovery-category={cat.id}
                    aria-pressed={active}
                    onClick={() => setFilter('ruralPreset', active ? 'all' : cat.id)}
                    className={`st-focus-ring flex items-center justify-between gap-2.5 rounded-[9px] px-2.5 py-2 text-left transition-all duration-150 cursor-pointer active:scale-[0.99] ${
                      active
                        ? 'bg-[#B83F59] text-[#FFF7F7] shadow-xs'
                        : 'text-[#452637] hover:bg-[#FFE5E5]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <DiscoveryCategoryGlyph presetId={cat.id} active={active} size={17} />
                      <span className="truncate text-[12.5px] font-medium">
                        {cat.displayLabel}
                      </span>
                    </span>
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                        active ? 'text-[#F5D9A6]' : 'text-[#9A687A]'
                      }`}
                    >
                      {cat.count}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="py-2 text-[12px] text-[#6E4458]">
              No matching locations under current filters.
            </div>
          )}

          {/* Immediately Revealed Matching Geographical Locations when a category is active */}
          <AnimatePresence initial={false}>
            {filters.ruralPreset !== 'all' && (
              <motion.div
                key={`hotspots-${filters.ruralPreset}`}
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={{ duration: 0.18, ease: MOTION_EASE.out }}
                className="overflow-hidden"
              >
                <div className="mt-2.5 border-t border-[#E3A7AF]/60 pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#B83F59]">
                    <span>Matching locations on map</span>
                    <span className="font-mono tabular-nums">{activeHotspots.length}</span>
                  </div>
                  {activeHotspots.length > 0 ? (
                    <div className="max-h-[180px] overflow-y-auto st-scroll divide-y divide-[#E3A7AF]/40">
                      {activeHotspots.map((spot) => (
                        <button
                          key={spot.id}
                          type="button"
                          onMouseEnter={() =>
                            onPreviewLocation?.({
                              id: spot.id,
                              title: spot.title,
                              subtitle: spot.subtitle,
                              coords: spot.coords,
                              corridorId: spot.corridorId,
                              kind: 'hotspot',
                            })
                          }
                          onClick={() => {
                            onPreviewLocation?.(null);
                            onFocusHotspot?.(spot);
                          }}
                          className="flex w-full items-center justify-between gap-2 py-2 px-1.5 text-left rounded-[6px] hover:bg-[#FFE5E5]/75 cursor-pointer transition-colors"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#B83F59]" />
                            <div className="min-w-0">
                              <div className="truncate text-[12px] font-semibold text-[#452637]">
                                {spot.title}
                              </div>
                              <div className="truncate text-[10.5px] text-[#6E4458]">
                                {spot.subtitle}
                              </div>
                            </div>
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#9A687A]" />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="py-1.5 text-[11.5px] text-[#6E4458]">
                      No locations matched for this category in the active corridors.
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* 2. Assessed Corridors Quick Directory */}
        <section className="px-4 py-3">
          <div className="mb-2 text-[11px] font-semibold text-[#6E4458]">
            Assessed corridors
          </div>

          {filters.context === 'urban' ? (
            <div className="rounded-[10px] border border-[#E3A7AF] bg-[#FFE5E5]/65 p-3 text-[12px] leading-relaxed text-[#6E4458]">
              <div className="flex items-center gap-1.5 font-semibold text-[#452637]">
                <AlertTriangle className="h-3.5 w-3.5 text-[#B45309] shrink-0" />
                <span>Chennai urban pilot not yet loaded</span>
              </div>
              <p className="mt-1">
                No urban corridor dataset is bundled yet. Only authentic rural highway assessments
                (NH-332 and SH-58) are shown.
              </p>
              <button
                type="button"
                onClick={() => setFilter('context', 'all')}
                className="mt-2 text-[11.5px] font-semibold text-[#B83F59] hover:underline cursor-pointer"
              >
                Return to available corridors
              </button>
            </div>
          ) : filteredCorridors.length === 0 ? (
            <div className="py-2 text-[12px] text-[#6E4458]">
              No corridors match the active filter combination.{' '}
              <button
                type="button"
                onClick={resetFilters}
                className="font-semibold text-[#B83F59] hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E3A7AF]/50">
              {filteredCorridors.map((c) => {
                const isSelected = selectedCorridorId === c.id;
                const isCompared = comparisonIds.includes(c.id);
                return (
                  <div
                    key={c.id}
                    className={`flex items-start justify-between gap-2 py-2.5 transition-colors ${
                      isSelected ? 'bg-[#FFE5E5]/70 -mx-2 px-2 rounded-[9px]' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCorridor?.(c.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-2">
                        <HighwayShieldMini
                          highwayClass={c.highwayClass}
                          code={c.code}
                          compact
                        />
                        <span className="font-editorial text-[13.5px] font-medium text-[#452637] truncate group-hover:text-[#B83F59]">
                          {c.startLabel} – {c.endLabel}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-[#6E4458]">
                        <span className="truncate">{c.district}</span>
                        <span className="text-[#E3A7AF]">·</span>
                        <span className="font-mono tabular-nums">{c.lengthKm} km</span>
                        <span className="text-[#E3A7AF]">·</span>
                        <span className="font-mono tabular-nums">{c.segmentCount} seg</span>
                      </div>
                      <SafetyDistributionRibbon
                        metrics={c.metrics}
                        height={4}
                        className="mt-1.5 max-w-[196px]"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleComparison(c.id)}
                      title={isCompared ? 'Remove from comparison' : 'Add to route comparison'}
                      aria-label={isCompared ? `Remove ${c.code} from comparison` : `Compare ${c.code}`}
                      aria-pressed={isCompared}
                      className={`st-focus-ring mt-0.5 flex h-7 shrink-0 items-center gap-1 rounded-[7px] border px-2 text-[10.5px] font-semibold cursor-pointer transition-colors ${
                        isCompared
                          ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
                          : 'border-[#E3A7AF] bg-[#FFF5F2] text-[#6E4458] hover:border-[#B83F59] hover:text-[#B83F59]'
                      }`}
                    >
                      {isCompared ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <AtlasCompareRoadsIcon size={12} />
                      )}
                      <span>{isCompared ? 'Added' : 'Compare'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Discreet Expandable Advanced Filters */}
        <section className="px-4 py-2.5">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            aria-expanded={advancedOpen}
            className="flex w-full items-center justify-between py-1 text-[12px] font-semibold text-[#6E4458] hover:text-[#452637] cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <span>More filters</span>
              {activeAdvancedCount > 0 && (
                <span className="font-mono text-[10.5px] text-[#B83F59] tabular-nums">
                  ({activeAdvancedCount})
                </span>
              )}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                advancedOpen ? 'rotate-180 text-[#B83F59]' : 'text-[#9A687A]'
              }`}
            />
          </button>

          <AnimatePresence initial={false}>
            {advancedOpen && (
              <motion.div
                key="explore-advanced-filters"
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={{ duration: 0.18, ease: MOTION_EASE.out }}
                className="overflow-hidden"
              >
                <div className="space-y-3 pt-2.5 pb-1">
                  {/* Context */}
                  <div>
                    <label className="block text-[10.5px] font-semibold text-[#9A687A]">
                      Road network context
                    </label>
                    <div className="mt-1 grid grid-cols-3 gap-1">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'rural', label: 'Rural' },
                        { id: 'urban', label: 'Chennai pilot' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFilter('context', opt.id)}
                          className={`rounded-[7px] border px-2 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                            filters.context === opt.id
                              ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
                              : 'border-[#E3A7AF] bg-[#FFE5E5]/55 text-[#6E4458] hover:text-[#452637]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Highway Class */}
                  <div>
                    <label className="block text-[10.5px] font-semibold text-[#9A687A]">
                      Highway class
                    </label>
                    <div className="mt-1 grid grid-cols-3 gap-1">
                      {[
                        { id: 'ALL', label: 'All' },
                        { id: 'NH', label: 'National (NH)' },
                        { id: 'SH', label: 'State (SH)' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFilter('highwayClass', opt.id)}
                          className={`rounded-[7px] border px-2 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                            filters.highwayClass === opt.id
                              ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
                              : 'border-[#E3A7AF] bg-[#FFE5E5]/55 text-[#6E4458] hover:text-[#452637]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* District & Risk Selectors */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="explore-filter-district"
                        className="block text-[10.5px] font-semibold text-[#9A687A]"
                      >
                        District
                      </label>
                      <select
                        id="explore-filter-district"
                        value={filters.district}
                        onChange={(e) => setFilter('district', e.target.value)}
                        className="mt-1 w-full rounded-[7px] border border-[#E3A7AF] bg-[#FFF5F2] px-2 py-1.5 text-[11.5px] font-medium text-[#452637] focus:border-[#B83F59] focus:outline-none"
                      >
                        <option value="ALL">All districts</option>
                        {districts.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="explore-filter-risk"
                        className="block text-[10.5px] font-semibold text-[#9A687A]"
                      >
                        Safety signal
                      </label>
                      <select
                        id="explore-filter-risk"
                        value={filters.riskCategory}
                        onChange={(e) => setFilter('riskCategory', e.target.value)}
                        className="mt-1 w-full rounded-[7px] border border-[#E3A7AF] bg-[#FFF5F2] px-2 py-1.5 text-[11.5px] font-medium text-[#452637] focus:border-[#B83F59] focus:outline-none"
                      >
                        <option value="ALL">All signals</option>
                        <option value="PRIORITY_REVIEW">Priority review</option>
                        <option value="VERIFY_FIRST">Verify first</option>
                        <option value="MONITOR">Monitor</option>
                        <option value="CANNOT_ASSESS">Unassessed</option>
                      </select>
                    </div>
                  </div>

                  {/* Evidence & Speed Selectors */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="explore-filter-evidence"
                        className="block text-[10.5px] font-semibold text-[#9A687A]"
                      >
                        Evidence band
                      </label>
                      <select
                        id="explore-filter-evidence"
                        value={filters.evidenceBand}
                        onChange={(e) => setFilter('evidenceBand', e.target.value)}
                        className="mt-1 w-full rounded-[7px] border border-[#E3A7AF] bg-[#FFF5F2] px-2 py-1.5 text-[11.5px] font-medium text-[#452637] focus:border-[#B83F59] focus:outline-none"
                      >
                        <option value="ALL">Any completeness</option>
                        <option value="HIGH">Strong (&ge;80%)</option>
                        <option value="PARTIAL">Partial (50–79%)</option>
                        <option value="LOW">Field check (&lt;50%)</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="explore-filter-speed"
                        className="block text-[10.5px] font-semibold text-[#9A687A]"
                      >
                        Speed signal
                      </label>
                      <select
                        id="explore-filter-speed"
                        value={filters.speedSignal}
                        onChange={(e) => setFilter('speedSignal', e.target.value)}
                        className="mt-1 w-full rounded-[7px] border border-[#E3A7AF] bg-[#FFF5F2] px-2 py-1.5 text-[11.5px] font-medium text-[#452637] focus:border-[#B83F59] focus:outline-none"
                      >
                        <option value="ALL">All speed profiles</option>
                        <option value="EXCEEDING_BENCHMARK">Exceeding benchmark</option>
                        <option value="UNVERIFIED_LIMIT">Unverified limit</option>
                        <option value="POSTED_VERIFIED">Posted limit verified</option>
                      </select>
                    </div>
                  </div>

                  {/* Infrastructure selector */}
                  <div>
                    <label
                      htmlFor="explore-filter-infra"
                      className="block text-[10.5px] font-semibold text-[#9A687A]"
                    >
                      Roadside infrastructure
                    </label>
                    <select
                      id="explore-filter-infra"
                      value={filters.infrastructure}
                      onChange={(e) => setFilter('infrastructure', e.target.value)}
                      className="mt-1 w-full rounded-[7px] border border-[#E3A7AF] bg-[#FFF5F2] px-2 py-1.5 text-[11.5px] font-medium text-[#452637] focus:border-[#B83F59] focus:outline-none"
                    >
                      <option value="ALL">All infrastructure</option>
                      <option value="schools">Contains school zones</option>
                      <option value="hospitals">Contains hospitals</option>
                      <option value="junctions">Contains junctions</option>
                      <option value="crossings">Contains pedestrian crossings</option>
                      <option value="bus_stops">Contains bus stops</option>
                    </select>
                  </div>

                  {/* Discreet Corridor Onboarding Workflow Link */}
                  <div className="border-t border-[#E3A7AF]/55 pt-2.5">
                    <button
                      type="button"
                      onClick={onOpenOnboarding}
                      className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#B83F59] hover:text-[#9E324A] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Corridor onboarding workflow</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>
    </aside>
  );
}
