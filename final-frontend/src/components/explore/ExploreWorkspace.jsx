import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import {
  filterCorridors,
  invalidateExploreNetworkCache,
  loadExploreNetwork,
} from '../../adapters/exploreNetworkAdapter.js';
import { MOTION_DURATION, MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import { StButton } from '../shared/SpeedTwinControls.jsx';
import ExploreSearchBar from './ExploreSearchBar.jsx';
import ExploreDiscoverySidebar from './ExploreDiscoverySidebar.jsx';
import ExploreMap from './ExploreMap.jsx';
import ExploreCorridorPanel from './ExploreCorridorPanel.jsx';
import ExploreCorridorProfile from './ExploreCorridorProfile.jsx';
import ExploreComparisonWorkspace from './ExploreComparisonWorkspace.jsx';
import ExploreOnboardingModal from './ExploreOnboardingModal.jsx';

/**
 * SpeedTwin Explore — Interactive Cartographic Road Atlas
 *
 * - Default state: full-bleed geographical map dynamically framing NH-332 & SH-58,
 *   existing FloatingNavDock on left, one compact floating Search & Discovery instrument,
 *   Street/Satellite switcher, essential handcrafted map controls, and highway signboards.
 * - Zero permanently expanded sidebars on startup.
 * - Selecting a corridor smoothly frames its route, reveals the draggable Corridor Field
 *   Record and contextual Interactive Corridor Profile synchronized bidirectionally with the map.
 */
export default function ExploreWorkspace() {
  const reducedMotion = useReducedMotionPref();
  const [network, setNetwork] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [cameraRequest, setCameraRequest] = useState({ type: 'idle', seq: 0 });
  const [hoveredSegmentId, setHoveredSegmentId] = useState(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState(null);
  const [previewLocation, setPreviewLocation] = useState(null);
  const [activeDetailSection, setActiveDetailSection] = useState(null);
  const [activeZoneId, setActiveZoneId] = useState(null);
  const [highlightedInfraCategory, setHighlightedInfraCategory] = useState(null);

  const filters = useAppStore((s) => s.explore.filters);
  const setFilter = useAppStore((s) => s.setExploreFilter);
  const selectedCorridorId = useAppStore((s) => s.explore.selectedCorridorId);
  const setSelectedCorridor = useAppStore((s) => s.setExploreSelectedCorridor);
  const setFocusedFeature = useAppStore((s) => s.setExploreFocusedFeature);
  const comparisonOpen = useAppStore((s) => s.explore.comparisonOpen);
  const setComparisonOpen = useAppStore((s) => s.setExploreComparisonOpen);
  const onboardingOpen = useAppStore((s) => s.explore.onboardingOpen);
  const setOnboardingOpen = useAppStore((s) => s.setExploreOnboardingOpen);

  const initializeDashboard = useAppStore((s) => s.initializeDashboard);

  const loadData = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setLoadError(null);
    try {
      if (forceRefresh) invalidateExploreNetworkCache();
      const data = await loadExploreNetwork({ forceRefresh });
      setNetwork(data);
    } catch (err) {
      setLoadError(err?.message || 'Unable to load Tamil Nadu corridor network dataset.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    loadExploreNetwork()
      .then((data) => {
        if (!active) return;
        setNetwork(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || 'Unable to load corridor network dataset.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Reset per-corridor segment highlight & detail card cleanly when switching/clearing corridor
  useEffect(() => {
    setHoveredSegmentId(null);
    setSelectedSegmentId(null);
    setActiveDetailSection(null);
    setActiveZoneId(null);
    setHighlightedInfraCategory(null);
  }, [selectedCorridorId]);

  const dispatchCamera = useCallback((req) => {
    setCameraRequest((prev) => ({ ...req, seq: prev.seq + 1 }));
  }, []);

  const handleClearFocus = useCallback(() => {
    setFocusedFeature(null);
    setSelectedCorridor(null);
    setHoveredSegmentId(null);
    setSelectedSegmentId(null);
    setPreviewLocation(null);
    setActiveDetailSection(null);
    setActiveZoneId(null);
    setHighlightedInfraCategory(null);
    dispatchCamera({ type: 'fitAvailable', durationMs: MOTION_DURATION.geoResetMs });
  }, [setFocusedFeature, setSelectedCorridor, dispatchCamera]);

  // Keyboard Escape hierarchy inside Explore (detail card closes before parent corridor!)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      if (onboardingOpen) {
        setOnboardingOpen(false);
      } else if (comparisonOpen) {
        setComparisonOpen(false);
      } else if (activeDetailSection) {
        setActiveDetailSection(null);
      } else if (highlightedInfraCategory) {
        setHighlightedInfraCategory(null);
      } else if (discoveryOpen) {
        setDiscoveryOpen(false);
      } else if (selectedSegmentId) {
        setSelectedSegmentId(null);
      } else if (selectedCorridorId) {
        handleClearFocus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    onboardingOpen,
    comparisonOpen,
    activeDetailSection,
    highlightedInfraCategory,
    discoveryOpen,
    selectedSegmentId,
    selectedCorridorId,
    setOnboardingOpen,
    setComparisonOpen,
    handleClearFocus,
  ]);

  const corridors = useMemo(() => network?.corridors || [], [network]);
  const districts = useMemo(() => network?.districts || [], [network]);
  const searchIndex = useMemo(() => network?.searchIndex || [], [network]);

  const filteredCorridors = useMemo(
    () => filterCorridors(corridors, filters),
    [corridors, filters]
  );

  const selectedCorridor = useMemo(
    () => corridors.find((c) => c.id === selectedCorridorId) || null,
    [corridors, selectedCorridorId]
  );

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

  const handleSelectCorridor = useCallback(
    (corridorId) => {
      const target = corridors.find((c) => c.id === corridorId);
      setSelectedCorridor(corridorId);
      setFocusedFeature(null);
      setPreviewLocation(null);
      setSelectedSegmentId(null);
      if (target?.bbox) {
        dispatchCamera({
          type: 'fitCorridor',
          bbox: target.bbox,
          durationMs: MOTION_DURATION.geoExploreMs,
        });
      }
    },
    [corridors, setSelectedCorridor, setFocusedFeature, dispatchCamera]
  );

  const handleSelectSegment = useCallback(
    (seg) => {
      if (!seg) {
        setSelectedSegmentId(null);
        return;
      }
      setSelectedSegmentId(seg.id);
      if (seg.gpsMid) {
        dispatchCamera({
          type: 'flyToPoint',
          coords: seg.gpsMid,
          zoom: 15.2,
          durationMs: MOTION_DURATION.geoFocusMs,
        });
      }
    },
    [dispatchCamera]
  );

  const handleSelectSearchResult = useCallback(
    (item) => {
      if (!item) return;
      setPreviewLocation(null);
      if (item.kind === 'district' && item.district) {
        setFilter('district', item.district);
      }
      if (item.corridorId) {
        setSelectedCorridor(item.corridorId);
      }
      if (item.kind === 'corridor' && item.bbox) {
        setFocusedFeature(null);
        dispatchCamera({
          type: 'fitCorridor',
          bbox: item.bbox,
          durationMs: MOTION_DURATION.geoExploreMs,
        });
        return;
      }
      setFocusedFeature({
        id: item.id,
        title: item.title,
        subtitle: item.subtitle,
        coords: item.coords,
        severity: item.severity,
        kind: item.kind,
      });
      if (item.coords) {
        dispatchCamera({
          type: 'flyToPoint',
          coords: item.coords,
          zoom: item.zoom || 15.2,
          durationMs: MOTION_DURATION.geoFocusMs,
        });
      }
    },
    [setFilter, setSelectedCorridor, setFocusedFeature, dispatchCamera]
  );

  const handleFocusHotspot = useCallback(
    (spot) => {
      if (!spot) return;
      setPreviewLocation(null);
      if (spot.corridorId) setSelectedCorridor(spot.corridorId);
      setFocusedFeature({
        id: spot.id,
        title: spot.title,
        subtitle: spot.subtitle,
        coords: spot.coords,
        severity: spot.severity,
        kind: 'hotspot',
      });
      if (spot.coords) {
        dispatchCamera({
          type: 'flyToPoint',
          coords: spot.coords,
          zoom: 15.3,
          durationMs: MOTION_DURATION.geoFocusMs,
        });
      }
    },
    [setSelectedCorridor, setFocusedFeature, dispatchCamera]
  );

  const handleFocusZone = useCallback(
    (zone) => {
      if (!zone?.gpsCenter) return;
      setActiveZoneId(zone.id);
      // Also highlight the midpoint segment of the safety zone on the highway
      if (selectedCorridor?.segments?.length) {
        const midSegNum = Math.round((zone.startSeg + zone.endSeg) / 2);
        const matchSeg = selectedCorridor.segments.find(
          (s) => s.segmentNumber === midSegNum || (s.segmentNumber >= zone.startSeg && s.segmentNumber <= zone.endSeg)
        );
        if (matchSeg) setSelectedSegmentId(matchSeg.id);
      }
      setFocusedFeature({
        id: zone.id,
        title: zone.name,
        subtitle: `${zone.corridorCode} · Seg ${zone.startSeg}–${zone.endSeg}`,
        coords: zone.gpsCenter,
        severity: zone.severity,
        kind: 'zone',
      });
      dispatchCamera({
        type: 'flyToPoint',
        coords: zone.gpsCenter,
        zoom: 15.0,
        durationMs: MOTION_DURATION.geoResetMs,
      });
    },
    [selectedCorridor, setFocusedFeature, dispatchCamera]
  );

  // Unified smart Fit handler (preserves mapMode & filters; frames selected highway OR both NH-332 & SH-58)
  const handleFitView = useCallback(() => {
    setPreviewLocation(null);
    if (selectedCorridor?.bbox) {
      dispatchCamera({
        type: 'fitCorridor',
        bbox: selectedCorridor.bbox,
        durationMs: MOTION_DURATION.geoExploreMs,
      });
    } else {
      dispatchCamera({
        type: 'fitAvailable',
        durationMs: MOTION_DURATION.geoResetMs,
      });
    }
  }, [selectedCorridor, dispatchCamera]);

  if (loadError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#FCE5E4] p-6 md:pl-[84px] text-center">
        <div className="max-w-md rounded-[16px] border border-[#E3A7AF] bg-[#FFF5F2] p-6 shadow-[0_14px_38px_rgba(69,38,55,0.12)]">
          <AlertTriangle className="mx-auto mb-2.5 h-6 w-6 text-[#FF4D61]" />
          <div className="font-editorial text-[19px] font-medium text-[#452637]">
            Unable to load Explore road atlas
          </div>
          <p className="mt-1.5 text-[12.5px] text-[#6E4458]">{loadError}</p>
          <div className="mt-4 flex justify-center">
            <StButton variant="primary" size="md" onClick={loadData}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </StButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#FCE5E4] text-[#452637]">
      {/* 1. FULL-BLEED GEOGRAPHICAL ROAD ATLAS CANVAS */}
      <main
        aria-label="Tamil Nadu road safety interactive road atlas"
        className="relative h-full w-full overflow-hidden"
      >
        {loading ? (
          <div className="flex h-full w-full items-center justify-center bg-[#FCE5E4]">
            <div className="rounded-[12px] border border-[#E3A7AF] bg-[#FFF5F2] px-5 py-3 text-[13px] font-medium text-[#6E4458] shadow-sm">
              Loading Tamil Nadu road atlas…
            </div>
          </div>
        ) : (
          <ExploreMap
            corridors={corridors}
            filteredCorridors={filteredCorridors}
            cameraRequest={cameraRequest}
            hoveredSegmentId={hoveredSegmentId}
            selectedSegmentId={selectedSegmentId}
            previewLocation={previewLocation}
            highlightedInfraCategory={highlightedInfraCategory}
            onSelectCorridor={handleSelectCorridor}
            onHoverSegment={setHoveredSegmentId}
            onSelectSegment={handleSelectSegment}
            onClearFocus={handleClearFocus}
          />
        )}
      </main>

      {/* 2. COMPACT FLOATING HANDCRAFTED DISCOVERY, SEARCH & FIT INSTRUMENT (Clear of FloatingNavDock) */}
      <div className="pointer-events-none fixed left-3 right-[96px] sm:right-auto top-3 z-35 sm:w-[416px] md:left-[76px] md:w-[440px]">
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.out }}
          className="pointer-events-auto"
        >
          <ExploreSearchBar
            searchIndex={searchIndex}
            corridors={corridors}
            onSelectResult={handleSelectSearchResult}
            onSelectCorridor={handleSelectCorridor}
            onPreviewLocation={setPreviewLocation}
            discoveryOpen={discoveryOpen}
            onToggleDiscovery={(nextVal) =>
              setDiscoveryOpen((prev) => (typeof nextVal === 'boolean' ? nextVal : !prev))
            }
            activeFilterCount={activeFilterCount}
            onFitView={handleFitView}
            selectedCorridorCode={selectedCorridor?.code || null}
          />
        </motion.div>
      </div>

      {/* 3. UNFOLDING LIGHTWEIGHT DISCOVERY & FILTER SURFACE (Collapsed by default) */}
      <AnimatePresence>
        {discoveryOpen && !loading && (
          <motion.div
            key="explore-discovery-surface"
            data-explore-discovery-surface="true"
            initial={reducedMotion ? false : { opacity: 0, y: -6, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -5, scale: 0.985 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: MOTION_EASE.expo }}
            className="fixed left-3 right-3 top-[66px] flex flex-col max-h-[calc(100dvh-140px)] z-34 md:left-[76px] md:right-auto md:w-[348px] overflow-hidden rounded-[15px] border border-[#E3A7AF] bg-[#FFF5F2] shadow-[0_20px_48px_rgba(69,38,55,0.22)]"
          >
            <ExploreDiscoverySidebar
              corridors={corridors}
              filteredCorridors={filteredCorridors}
              districts={districts}
              onSelectCorridor={(cid) => {
                handleSelectCorridor(cid);
                if (window.innerWidth < 1024) setDiscoveryOpen(false);
              }}
              onFocusHotspot={(spot) => {
                handleFocusHotspot(spot);
                if (window.innerWidth < 1024) setDiscoveryOpen(false);
              }}
              onPreviewLocation={setPreviewLocation}
              onOpenOnboarding={() => {
                setDiscoveryOpen(false);
                setOnboardingOpen(true);
              }}
              onClose={() => setDiscoveryOpen(false)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4. DRAGGABLE & COLLAPSIBLE CORRIDOR FIELD RECORD + DETACHED DETAIL CARDS */}
      <ExploreCorridorPanel
        corridor={selectedCorridor}
        activeSection={activeDetailSection}
        onChangeActiveSection={setActiveDetailSection}
        activeZoneId={activeZoneId}
        highlightedInfraCategory={highlightedInfraCategory}
        onFocusZone={handleFocusZone}
        onSelectInfraCategory={setHighlightedInfraCategory}
        onClose={handleClearFocus}
      />

      {/* 5. CONTEXTUAL INTERACTIVE CORRIDOR PROFILE (Shown only when corridor selected) */}
      <ExploreCorridorProfile
        corridor={selectedCorridor}
        hoveredSegmentId={hoveredSegmentId}
        selectedSegmentId={selectedSegmentId}
        onHoverSegment={setHoveredSegmentId}
        onSelectSegment={handleSelectSegment}
      />

      {/* 6. COMPACT COMPARISON TRAY & DEDICATED VISUAL COMPARISON MODAL */}
      <ExploreComparisonWorkspace corridors={corridors} />

      {/* 7. HONEST CORRIDOR ONBOARDING WORKFLOW MODAL */}
      <ExploreOnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onCreated={async (createdId) => {
          await loadData(true);
          await initializeDashboard();
          if (createdId) {
            setSelectedCorridor(createdId);
          }
        }}
      />
    </div>
  );
}
