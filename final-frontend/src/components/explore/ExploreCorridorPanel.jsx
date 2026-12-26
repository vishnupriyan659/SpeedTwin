import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  GripVertical,
  ArrowUpRight,
  Navigation,
  BarChart3,
  Check,
} from 'lucide-react';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import DraggablePanel from '../DraggablePanel.jsx';
import {
  AtlasCompareRoadsIcon,
  HighwayShieldMini,
  SAFETY_TIER_COLORS,
  SafetyDistributionRibbon,
} from './ExploreAtlasGraphics.jsx';
import ExploreCorridorDetailCard from './ExploreCorridorDetailCard.jsx';

const DETAIL_CARD_WIDTH = 372;
const DETAIL_CARD_GAP = 14;

/**
 * Compact Draggable & Collapsible Corridor Field Record (Explore Module)
 *
 * Multi-level floating panel architecture:
 * - Main panel stays stationary and retains its compact width when any subdivision is opened
 * - Clicking any of the 4 subdivisions opens a detached, spacious floating detail card beside
 *   the main panel with a delicate visual connector across the 14px gap
 * - Automatically picks the best horizontal side (left/right) and clamps vertically within
 *   the viewport clear of the nav dock, map controls, and bottom Corridor Profile
 * - Follows the main panel smoothly at 60fps during dragging (mounted inside DraggablePanel's transform)
 * - Uses a compact drill-down view on mobile (<768px) with zero fullscreen modals or dark overlays
 */
export default function ExploreCorridorPanel({
  corridor,
  activeSection = null,
  onChangeActiveSection,
  activeZoneId = null,
  highlightedInfraCategory = null,
  onFocusZone,
  onSelectInfraCategory,
  onClose,
}) {
  const reducedMotion = useReducedMotionPref();
  const comparisonIds = useAppStore((s) => s.explore.comparisonIds);
  const toggleComparison = useAppStore((s) => s.toggleExploreComparison);
  const openInOverview = useAppStore((s) => s.openCorridorInOverview);
  const openInLiveDrive = useAppStore((s) => s.openCorridorInLiveDrive);
  const openInAnalytics = useAppStore((s) => s.openCorridorInAnalytics);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  // Detached detail card geometry (relative to the stationary main panel)
  const mainPanelRef = useRef(null);
  const detailWrapperRef = useRef(null);
  const rowRefs = useRef({});
  const [detailPlacement, setDetailPlacement] = useState({
    side: 'left',
    cardTop: 12,
    connectorTop: 160,
  });

  // Reset collapse & mobile sheet cleanly when switching corridor
  useEffect(() => {
    setCollapsed(false);
    setMobileExpanded(false);
  }, [corridor?.id]);

  // Close detached detail card whenever the parent panel collapses
  useEffect(() => {
    if (collapsed && activeSection) {
      onChangeActiveSection?.(null);
    }
  }, [collapsed, activeSection, onChangeActiveSection]);

  // Recompute optimal side (left vs right) and viewport-clamped top offset for the detached card
  const computeDetailPlacement = useCallback(() => {
    const panelEl = mainPanelRef.current;
    if (!panelEl || !activeSection || typeof window === 'undefined') return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelRect = panelEl.getBoundingClientRect();
    if (panelRect.width <= 0) return;

    // Account for left FloatingNavDock (~76px) and right map toolbar (~62px)
    const spaceLeft = panelRect.left - 78;
    const spaceRight = vw - panelRect.right - 64;
    const needed = DETAIL_CARD_WIDTH + DETAIL_CARD_GAP;

    let side = 'left';
    if (spaceLeft >= needed) {
      side = 'left';
    } else if (spaceRight >= needed) {
      side = 'right';
    } else {
      side = spaceLeft >= spaceRight ? 'left' : 'right';
    }

    const rowEl = rowRefs.current[activeSection];
    const rowRect = rowEl?.getBoundingClientRect();
    const rowCenterRel = rowRect
      ? Math.round(rowRect.top - panelRect.top + rowRect.height / 2)
      : Math.round(panelRect.height * 0.55);

    const measuredCardHeight = detailWrapperRef.current?.getBoundingClientRect().height || 360;
    const desiredTopRel = rowCenterRel - 56;

    // Clamp relative top so card stays strictly inside [14px, vh - bottomClearance]
    const minTopAbs = 14;
    const bottomClearance = 96; // Leaves room for bottom floating Corridor Profile
    const maxTopAbs = Math.max(minTopAbs, vh - measuredCardHeight - bottomClearance);
    const desiredTopAbs = panelRect.top + desiredTopRel;
    const clampedTopAbs = Math.min(maxTopAbs, Math.max(minTopAbs, desiredTopAbs));
    const cardTop = Math.round(clampedTopAbs - panelRect.top);

    setDetailPlacement((prev) => {
      if (
        prev.side === side &&
        Math.abs(prev.cardTop - cardTop) <= 1 &&
        Math.abs(prev.connectorTop - rowCenterRel) <= 1
      ) {
        return prev;
      }
      return { side, cardTop, connectorTop: rowCenterRel };
    });
  }, [activeSection]);

  useLayoutEffect(() => {
    if (!activeSection || collapsed) return;
    computeDetailPlacement();
    const raf = window.requestAnimationFrame(() => computeDetailPlacement());
    return () => window.cancelAnimationFrame(raf);
  }, [activeSection, collapsed, corridor?.id, computeDetailPlacement]);

  useEffect(() => {
    if (!activeSection || collapsed) return undefined;
    const onLayout = () => computeDetailPlacement();
    window.addEventListener('resize', onLayout);
    window.addEventListener('speedtwin:panel-layout-change', onLayout);
    return () => {
      window.removeEventListener('resize', onLayout);
      window.removeEventListener('speedtwin:panel-layout-change', onLayout);
    };
  }, [activeSection, collapsed, computeDetailPlacement]);

  if (!corridor) return null;

  const isCompared = comparisonIds.includes(corridor.id);
  const compareFull = !isCompared && comparisonIds.length >= 4;
  const m = corridor.metrics;
  const ic = corridor.infraCounts || {};
  const unassessedCount = m.unassessedCount ?? 0;
  const opSpeed = m.avgOperatingSpeedKmh ?? null;
  const infraTotal =
    (ic.schools || 0) +
    (ic.hospitals || 0) +
    (ic.junctions || 0) +
    (ic.pedestrianCrossings || 0) +
    (ic.busStops || 0) +
    (ic.sharpCurves || 0);

  const subdivisionRows = [
    {
      id: 'zones',
      title: 'Safety review locations',
      meta: `${corridor.safetyZones.length}`,
    },
    {
      id: 'speed',
      title: 'Speed profile',
      meta: opSpeed !== null ? `${opSpeed} km/h` : 'Pending',
    },
    {
      id: 'evidence',
      title: 'Evidence completeness',
      meta: `${m.avgEvidencePct}%`,
    },
    {
      id: 'infrastructure',
      title: 'Corridor infrastructure',
      meta: `${infraTotal}`,
    },
  ];

  const handleToggleSection = (id) => {
    const next = activeSection === id ? null : id;
    onChangeActiveSection?.(next);
  };

  const renderSummaryHeader = () => (
    <div className="px-4 pt-3.5 pb-3.5">
      <h2 className="font-editorial text-[19.5px] font-medium leading-snug text-[#452637]">
        {corridor.startLabel} – {corridor.endLabel}
      </h2>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#6E4458]">
        <span>{corridor.district}</span>
        <span className="text-[#E3A7AF]">·</span>
        <span className="font-mono font-medium text-[#452637] tabular-nums">
          {corridor.lengthKm} km
        </span>
        <span className="text-[#E3A7AF]">·</span>
        <span className="font-mono font-medium text-[#452637] tabular-nums">
          {corridor.segmentCount} seg
        </span>
      </div>

      {/* Compact 4-Tier Risk Distribution Visual (Zero KPI Card Grid) */}
      <div className="mt-3.5">
        <SafetyDistributionRibbon metrics={m} height={6.5} />
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[12px]">
          {[
            { key: 'PRIORITY_REVIEW', label: 'Priority', count: m.priorityCount },
            { key: 'VERIFY_FIRST', label: 'Verify', count: m.verifyCount },
            { key: 'MONITOR', label: 'Monitor', count: m.monitorCount },
            { key: 'CANNOT_ASSESS', label: 'Unassessed', count: unassessedCount },
          ].map((tier) => (
            <span key={tier.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: SAFETY_TIER_COLORS[tier.key] }}
              />
              <span className="text-[#6E4458]">{tier.label}</span>
              <span className="font-mono font-semibold text-[#452637] tabular-nums">
                {tier.count}
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );

  const renderSubdivisionRows = (isMobile = false) => (
    <div className="border-t border-[#E3A7AF]/65 divide-y divide-[#E3A7AF]/55">
      {subdivisionRows.map((row) => {
        const isActive = activeSection === row.id;
        const pointsLeft = !isMobile && isActive && detailPlacement.side === 'left';
        return (
          <button
            key={row.id}
            ref={(el) => {
              if (!isMobile) rowRefs.current[row.id] = el;
            }}
            type="button"
            data-corridor-section-trigger={row.id}
            aria-expanded={isActive}
            onClick={() => handleToggleSection(row.id)}
            className={`group st-focus-ring st-champagne-glint relative flex w-full items-center justify-between gap-2.5 px-4 py-3 text-left cursor-pointer transition-all duration-150 active:scale-[0.99] ${
              isActive
                ? 'bg-[#FFE5E5] text-[#9E324A]'
                : 'bg-transparent text-[#452637] hover:bg-[#FFE5E5]/65'
            }`}
          >
            <span className="text-[14px] font-semibold leading-snug">{row.title}</span>
            <span className="flex items-center gap-2 shrink-0">
              <span
                className={`font-mono text-[13px] font-semibold tabular-nums transition-colors ${
                  isActive ? 'text-[#B83F59]' : 'text-[#6E4458]'
                }`}
              >
                {row.meta}
              </span>
              <ChevronRight
                className={`h-4 w-4 transition-transform duration-200 ${
                  isActive
                    ? pointsLeft
                      ? 'rotate-180 text-[#B83F59]'
                      : 'translate-x-0.5 text-[#B83F59]'
                    : 'text-[#9A687A] group-hover:translate-x-0.5 group-hover:text-[#B83F59]'
                }`}
              />
            </span>
          </button>
        );
      })}
    </div>
  );

  const renderActionsFooter = () => (
    <div className="border-t border-[#E3A7AF]/75 bg-[#FFE5E5]/65 px-4 py-3 space-y-2">
      {/* Single Primary CTA */}
      <button
        type="button"
        data-sparkle-variant="review"
        onClick={() => openInOverview(corridor.id)}
        className="group st-interactive st-focus-ring st-champagne-glint flex w-full items-center justify-between gap-2 rounded-[10px] border border-[#9E324A] bg-[#B83F59] px-3.5 py-2.5 text-[13.5px] font-semibold text-[#FFF7F7] hover:bg-[#9E324A] active:scale-[0.985] cursor-pointer transition-all duration-150"
      >
        <span>Open in Overview</span>
        <ArrowUpRight className="h-4 w-4 text-[#F5D9A6] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      </button>

      {/* Compact Secondary Action Group */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          data-sparkle-variant="live-drive"
          onClick={() => openInLiveDrive(corridor.id)}
          className="st-focus-ring flex items-center justify-center gap-1 rounded-[8px] border border-[#E3A7AF] bg-[#FFF5F2] px-2 py-2 text-[12px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] active:scale-[0.97] cursor-pointer transition-all whitespace-nowrap"
        >
          <Navigation className="h-3.5 w-3.5 shrink-0 text-[#B83F59]" />
          <span>Demo Drive</span>
        </button>

        <button
          type="button"
          disabled={compareFull}
          aria-pressed={isCompared}
          onClick={() => toggleComparison(corridor.id)}
          title={
            compareFull
              ? 'Up to 4 corridors can be compared at once'
              : isCompared
                ? 'Remove from comparison'
                : 'Add corridor to comparison'
          }
          className={`st-focus-ring flex items-center justify-center gap-1 rounded-[8px] border px-2 py-2 text-[12px] font-semibold active:scale-[0.97] cursor-pointer transition-all whitespace-nowrap disabled:opacity-45 ${
            isCompared
              ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
              : 'border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]'
          }`}
        >
          {isCompared ? (
            <Check className="h-3.5 w-3.5 shrink-0 text-[#F5D9A6]" />
          ) : (
            <AtlasCompareRoadsIcon size={13} />
          )}
          <span>{isCompared ? 'Comparing' : 'Compare'}</span>
        </button>

        <button
          type="button"
          data-sparkle-variant="analytics"
          onClick={() => openInAnalytics(corridor.id)}
          className="st-focus-ring flex items-center justify-center gap-1 rounded-[8px] border border-[#E3A7AF] bg-[#FFF5F2] px-2 py-2 text-[12px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] active:scale-[0.97] cursor-pointer transition-all whitespace-nowrap"
        >
          <BarChart3 className="h-3.5 w-3.5 shrink-0 text-[#B83F59]" />
          <span>Analytics</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* DESKTOP / TABLET: DRAGGABLE MAIN PANEL + ATTACHED-IN-TRANSFORM DETACHED DETAIL CARD */}
      <div className="hidden md:block">
        <DraggablePanel
          panelId="explore-corridor-record"
          storageKey="st_explore_corridor_record_v1"
          ariaLabel={`Corridor field record for ${corridor.code}`}
          getDefaultPosition={(vw, _vh, size) => {
            const w = size.width || 336;
            return {
              x: Math.max(76, vw - w - 62),
              y: 62,
            };
          }}
          bounds={{
            minLeft: 76,
            minRight: 14,
            minTop: 14,
            minBottom: 14,
            snapCenterX: false,
          }}
          baseZIndex={32}
        >
          {({ dragHandleProps, isDragging }) => (
            <div ref={mainPanelRef} className="relative">
              {/* Stationary Main Corridor Panel (Never widens or stretches vertically on click) */}
              <motion.aside
                key={`desktop-record-${corridor.id}`}
                initial={reducedMotion ? false : { opacity: 0, y: 10, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={
                  reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.expo }
                }
                aria-label={`${corridor.code} corridor field record`}
                className={`w-[336px] overflow-hidden rounded-[15px] border bg-[#FFF5F2] text-[#452637] transition-shadow duration-150 ${
                  isDragging
                    ? 'border-[#B83F59] shadow-[0_22px_52px_rgba(69,38,55,0.28)]'
                    : 'border-[#E3A7AF] shadow-[0_16px_40px_rgba(69,38,55,0.2)]'
                }`}
              >
                {/* Drag Grip Header Strip */}
                <div
                  {...dragHandleProps}
                  title="Drag to reposition field record (double-click to reset)"
                  className="flex items-center justify-between gap-2 border-b border-[#E3A7AF]/70 bg-[#FFD5D5]/75 px-3 py-2 cursor-grab active:cursor-grabbing select-none"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#9A687A]" aria-hidden="true" />
                    <HighwayShieldMini
                      highwayClass={corridor.highwayClass}
                      code={corridor.code}
                    />
                    {collapsed && (
                      <span className="truncate font-editorial text-[14px] font-medium text-[#452637]">
                        {corridor.startLabel} – {corridor.endLabel}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0" data-no-drag="true">
                    <button
                      type="button"
                      onClick={() => setCollapsed((v) => !v)}
                      aria-label={collapsed ? 'Expand corridor record' : 'Collapse corridor record'}
                      title={collapsed ? 'Expand record' : 'Collapse record'}
                      className="st-focus-ring flex h-7 w-7 items-center justify-center rounded-[7px] text-[#6E4458] hover:bg-[#FFF5F2]/80 hover:text-[#452637] cursor-pointer"
                    >
                      {collapsed ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronUp className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close corridor record"
                      title="Close corridor record"
                      className="st-focus-ring flex h-7 w-7 items-center justify-center rounded-[7px] text-[#6E4458] hover:bg-[#FFF5F2]/80 hover:text-[#452637] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Collapsible Record Body (Downward unfolding preserved) */}
                <AnimatePresence initial={false}>
                  {!collapsed && (
                    <motion.div
                      key="record-body"
                      initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.18, ease: MOTION_EASE.out }}
                      className="overflow-hidden"
                    >
                      {renderSummaryHeader()}
                      {renderSubdivisionRows(false)}
                      {renderActionsFooter()}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.aside>

              {/* Delicate Visual Connector Bridge + Detached Floating Subdivision Detail Card */}
              <AnimatePresence mode="wait">
                {!collapsed && activeSection && (
                  <React.Fragment key={`connector-card-${corridor.id}`}>
                    {/* Delicate Champagne & Berry Row Connector across the 14px gap */}
                    <motion.div
                      key={`bridge-${activeSection}-${detailPlacement.side}`}
                      aria-hidden="true"
                      initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scaleX: 0.4 }}
                      animate={{ opacity: 1, scaleX: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scaleX: 0.4 }}
                      transition={{ duration: 0.16, ease: MOTION_EASE.out }}
                      style={{
                        top: `${detailPlacement.connectorTop}px`,
                        ...(detailPlacement.side === 'left'
                          ? { right: '100%', transformOrigin: 'right center' }
                          : { left: '100%', transformOrigin: 'left center' }),
                        width: `${DETAIL_CARD_GAP}px`,
                      }}
                      className="pointer-events-none absolute -translate-y-1/2 flex items-center justify-center"
                    >
                      <span className="h-[1.5px] w-full bg-[#B83F59]/65" />
                      <span className="absolute h-2 w-2 rotate-45 rounded-[1.5px] border border-[#B83F59] bg-[#F5D9A6]" />
                    </motion.div>

                    {/* Detached Floating Detail Card (Follows main panel smoothly during drag) */}
                    <div
                      ref={detailWrapperRef}
                      data-no-drag="true"
                      style={{
                        top: `${detailPlacement.cardTop}px`,
                        ...(detailPlacement.side === 'left'
                          ? { right: `calc(100% + ${DETAIL_CARD_GAP}px)` }
                          : { left: `calc(100% + ${DETAIL_CARD_GAP}px)` }),
                      }}
                      className="absolute z-10"
                    >
                      <AnimatePresence mode="wait">
                        <ExploreCorridorDetailCard
                          key={`${corridor.id}-${activeSection}`}
                          sectionId={activeSection}
                          corridor={corridor}
                          side={detailPlacement.side}
                          activeZoneId={activeZoneId}
                          highlightedInfraCategory={highlightedInfraCategory}
                          onFocusZone={onFocusZone}
                          onSelectInfraCategory={onSelectInfraCategory}
                          onClose={() => onChangeActiveSection?.(null)}
                        />
                      </AnimatePresence>
                    </div>
                  </React.Fragment>
                )}
              </AnimatePresence>
            </div>
          )}
        </DraggablePanel>
      </div>

      {/* MOBILE (<768px): COMPACT EXPANDABLE BOTTOM SHEET WITH CLEAN DRILL-DOWN VIEW */}
      <motion.aside
        key={`mobile-record-${corridor.id}`}
        initial={reducedMotion ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: MOTION_EASE.out }}
        aria-label={`${corridor.code} corridor field record`}
        className="fixed left-2 right-2 bottom-[106px] z-35 overflow-hidden rounded-[15px] border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] shadow-[0_14px_38px_rgba(69,38,55,0.24)] md:hidden"
      >
        {activeSection ? (
          <ExploreCorridorDetailCard
            sectionId={activeSection}
            corridor={corridor}
            mobile
            activeZoneId={activeZoneId}
            highlightedInfraCategory={highlightedInfraCategory}
            onFocusZone={onFocusZone}
            onSelectInfraCategory={onSelectInfraCategory}
            onClose={() => onChangeActiveSection?.(null)}
          />
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 border-b border-[#E3A7AF]/70 bg-[#FFD5D5]/75 px-3 py-2">
              <button
                type="button"
                onClick={() => setMobileExpanded((v) => !v)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
              >
                <HighwayShieldMini
                  highwayClass={corridor.highwayClass}
                  code={corridor.code}
                  compact
                />
                <span className="truncate font-editorial text-[14.5px] font-medium text-[#452637]">
                  {corridor.startLabel} – {corridor.endLabel}
                </span>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileExpanded((v) => !v)}
                  aria-label={mobileExpanded ? 'Collapse corridor details' : 'Expand corridor details'}
                  className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[#6E4458] hover:bg-[#FFF5F2] cursor-pointer"
                >
                  {mobileExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronUp className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close corridor record"
                  className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[#6E4458] hover:bg-[#FFF5F2] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {mobileExpanded ? (
              <div className="max-h-[54dvh] overflow-y-auto st-scroll">
                {renderSummaryHeader()}
                {renderSubdivisionRows(true)}
                {renderActionsFooter()}
              </div>
            ) : (
              <div className="px-3.5 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[12px] text-[#6E4458]">
                  <span className="truncate">{corridor.district}</span>
                  <span className="font-mono tabular-nums shrink-0 text-[#452637]">
                    {corridor.lengthKm} km · {corridor.segmentCount} seg
                  </span>
                </div>
                <SafetyDistributionRibbon metrics={m} height={5} />
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => openInOverview(corridor.id)}
                    className="flex-1 rounded-[8px] bg-[#B83F59] px-3 py-2 text-[12.5px] font-semibold text-[#FFF7F7] cursor-pointer"
                  >
                    Open in Overview
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleComparison(corridor.id)}
                    disabled={compareFull}
                    className={`rounded-[8px] border px-3 py-2 text-[12px] font-semibold cursor-pointer ${
                      isCompared
                        ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
                        : 'border-[#E3A7AF] bg-[#FFF5F2] text-[#452637]'
                    }`}
                  >
                    {isCompared ? 'Added' : 'Compare'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </motion.aside>
    </>
  );
}
