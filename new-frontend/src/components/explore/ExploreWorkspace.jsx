import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  PanelLeftClose,
  PanelLeftOpen,
  Scan,
  PlusCircle,
  Database,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  RURAL_DISCOVERY_PRESETS,
  computeNetworkSummary,
  filterCorridors,
  loadExploreNetwork,
} from '../../adapters/exploreNetworkAdapter.js';
import { MOTION_DURATION, MOTION_EASE } from '../../motion/motionTokens.js';
import { PopoverSurface, useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import ExploreSearchBar from './ExploreSearchBar.jsx';
import ExploreDiscoverySidebar from './ExploreDiscoverySidebar.jsx';
import ExploreMap from './ExploreMap.jsx';
import ExploreCorridorPanel from './ExploreCorridorPanel.jsx';
import ExploreComparisonWorkspace from './ExploreComparisonWorkspace.jsx';
import ExploreOnboardingModal from './ExploreOnboardingModal.jsx';
import DataProvenanceBadge from '../DataProvenanceBadge.jsx';
import { isBackendConfigured } from '../../services/speedtwinApiClient.js';

export default function ExploreWorkspace() {
  const reducedMotion = useReducedMotionPref();
  const [network, setNetwork] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const [cameraRequest, setCameraRequest] = useState({ type: 'idle', seq: 0 });
  const provenanceRef = useRef(null);

  const sidebarOpen = useAppStore((s) => s.explore.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleExploreSidebar);
  const filters = useAppStore((s) => s.explore.filters);
  const setFilter = useAppStore((s) => s.setExploreFilter);
  const selectedCorridorId = useAppStore((s) => s.explore.selectedCorridorId);
  const setSelectedCorridor = useAppStore((s) => s.setExploreSelectedCorridor);
  const setFocusedFeature = useAppStore((s) => s.setExploreFocusedFeature);
  const comparisonOpen = useAppStore((s) => s.explore.comparisonOpen);
  const setComparisonOpen = useAppStore((s) => s.setExploreComparisonOpen);
  const onboardingOpen = useAppStore((s) => s.explore.onboardingOpen);
  const setOnboardingOpen = useAppStore((s) => s.setExploreOnboardingOpen);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await loadExploreNetwork();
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

  // Close provenance popover on outside click
  useEffect(() => {
    const onOutside = (e) => {
      if (provenanceRef.current && !provenanceRef.current.contains(e.target)) {
        setProvenanceOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  // Keyboard Escape hierarchy inside Explore
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      if (onboardingOpen) {
        setOnboardingOpen(false);
      } else if (comparisonOpen) {
        setComparisonOpen(false);
      } else if (provenanceOpen) {
        setProvenanceOpen(false);
      } else if (selectedCorridorId) {
        setSelectedCorridor(null);
        setFocusedFeature(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    onboardingOpen,
    comparisonOpen,
    provenanceOpen,
    selectedCorridorId,
    setOnboardingOpen,
    setComparisonOpen,
    setSelectedCorridor,
    setFocusedFeature,
  ]);

  const corridors = useMemo(() => network?.corridors || [], [network]);
  const districts = useMemo(() => network?.districts || [], [network]);
  const searchIndex = useMemo(() => network?.searchIndex || [], [network]);

  const filteredCorridors = useMemo(
    () => filterCorridors(corridors, filters),
    [corridors, filters]
  );

  const networkSummary = useMemo(
    () => computeNetworkSummary(filteredCorridors),
    [filteredCorridors]
  );

  const selectedCorridor = useMemo(
    () => corridors.find((c) => c.id === selectedCorridorId) || null,
    [corridors, selectedCorridorId]
  );

  const dispatchCamera = useCallback((req) => {
    setCameraRequest((prev) => ({ ...req, seq: prev.seq + 1 }));
  }, []);

  // Signature corridor selection: selects corridor & smoothly focuses its exact geographical bounds
  const handleSelectCorridor = useCallback(
    (corridorId) => {
      const target = corridors.find((c) => c.id === corridorId);
      setSelectedCorridor(corridorId);
      setFocusedFeature(null);
      if (target?.bbox) {
        dispatchCamera({ type: 'fitCorridor', bbox: target.bbox, durationMs: MOTION_DURATION.geoExploreMs });
      }
    },
    [corridors, setSelectedCorridor, setFocusedFeature, dispatchCamera]
  );

  // Intelligent search result selection -> smooth geographical focus + feature highlight
  const handleSelectSearchResult = useCallback(
    (item) => {
      if (!item) return;
      if (item.kind === 'district' && item.district) {
        setFilter('district', item.district);
      }
      if (item.corridorId) {
        setSelectedCorridor(item.corridorId);
      }
      if (item.kind === 'corridor' && item.bbox) {
        setFocusedFeature(null);
        dispatchCamera({ type: 'fitCorridor', bbox: item.bbox, durationMs: MOTION_DURATION.geoExploreMs });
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

  // Rural discovery hotspot jump -> focuses exact feature & selects its corridor
  const handleFocusHotspot = useCallback(
    (spot) => {
      if (!spot) return;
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
          zoom: 15.4,
          durationMs: MOTION_DURATION.geoFocusMs,
        });
      }
    },
    [setSelectedCorridor, setFocusedFeature, dispatchCamera]
  );

  // Safety review zone click inside corridor panel -> focuses exact zone on map
  const handleFocusZone = useCallback(
    (zone) => {
      if (!zone?.gpsCenter) return;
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
        zoom: 14.9,
        durationMs: MOTION_DURATION.geoResetMs,
      });
    },
    [setFocusedFeature, dispatchCamera]
  );

  const handleClearFocus = useCallback(() => {
    setFocusedFeature(null);
    setSelectedCorridor(null);
  }, [setFocusedFeature, setSelectedCorridor]);

  if (loadError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#031B23] p-6 text-center">
        <div className="max-w-md rounded-2xl border border-[#FF4D61]/35 bg-[#06222C] p-6">
          <AlertTriangle className="mx-auto mb-2.5 h-6 w-6 text-[#FF4D61]" />
          <div className="font-display text-sm font-bold text-white">
            Unable to Load Corridor Explorer
          </div>
          <p className="mt-1.5 text-xs text-[#A3B9BE]">{loadError}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#35DFC0] px-4 py-2 text-xs font-bold text-[#031B23] hover:bg-[#5DF2BC] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#031B23]">
      {/* 1. Compact Contextual Top Toolbar */}
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.34, ease: MOTION_EASE.out }}
        className="relative z-30 flex shrink-0 items-center justify-between gap-2.5 border-b border-white/10 bg-[#051E27]/96 px-3 py-2 md:px-4 backdrop-blur-md"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {/* Desktop Collapse / Mobile Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileSidebarOpen((v) => !v);
              } else {
                toggleSidebar();
              }
            }}
            aria-label={sidebarOpen ? 'Collapse discovery sidebar' : 'Expand discovery sidebar'}
            title={sidebarOpen ? 'Collapse discovery sidebar' : 'Open discovery sidebar'}
            className="st-interactive st-focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-[#031921] text-[#CFE0E4] hover:border-[#35DFC0]/55 hover:text-[#5DF2BC] cursor-pointer"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </button>

          {/* Intelligent Categorised Search Bar */}
          <ExploreSearchBar
            searchIndex={searchIndex}
            onSelectResult={handleSelectSearchResult}
          />
        </div>

        {/* Right Toolbar Actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="hidden lg:flex">
            <DataProvenanceBadge
              state={isBackendConfigured() ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
              compact
            />
          </div>
          <button
            type="button"
            onClick={() => dispatchCamera({ type: 'fitAvailable', durationMs: 740 })}
            title="Fit available assessed corridors in view"
            className={`st-interactive st-focus-ring hidden sm:inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
              !selectedCorridorId
                ? 'bg-[#35DFC0] text-[#031B23] hover:bg-[#5DF2BC] shadow-[0_4px_14px_rgba(53,223,192,0.22)]'
                : 'border border-white/12 bg-[#031921] font-semibold text-[#DCE9ED] hover:border-[#35DFC0]/55 hover:text-[#5DF2BC]'
            }`}
          >
            <Scan className={`h-3.5 w-3.5 ${!selectedCorridorId ? 'text-[#031B23]' : 'text-[#5DF2BC]'}`} />
            <span>Fit Corridors</span>
          </button>

          {/* Transparent Data Provenance Popover */}
          <div ref={provenanceRef} className="relative">
            <button
              type="button"
              onClick={() => setProvenanceOpen((v) => !v)}
              aria-expanded={provenanceOpen}
              title="Inspect data sources and coverage status"
              className={`st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                provenanceOpen
                  ? 'border-[#5DF2BC]/55 bg-[#0C3542] text-[#5DF2BC]'
                  : 'border-white/12 bg-[#031921] text-[#B8CDD2] hover:border-white/25 hover:text-white'
              }`}
            >
              <Database className="h-3.5 w-3.5 text-[#5DF2BC]" />
              <span className="hidden lg:inline">Data Sources</span>
            </button>

            <PopoverSurface
              open={provenanceOpen}
              className="absolute right-0 top-full z-50 mt-1.5 w-[min(340px,calc(100vw-24px))] rounded-2xl border border-white/16 bg-[#06222C]/98 p-3.5 text-[#F4F8FA] shadow-2xl backdrop-blur-md"
            >
              <div className="text-xs font-bold text-white">Explore Data Sources</div>
              <div className="mt-2.5 space-y-2 text-xs leading-relaxed">
                <div>
                  <span className="font-semibold text-[#5DF2BC]">Road Geometry: </span>
                  <span className="text-[#B6CAD0]">
                    OpenStreetMap highway centerlines (NH-332 &amp; SH-58) with computed curvature.
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#FFD085]">Preliminary Screening: </span>
                  <span className="text-[#B6CAD0]">
                    Demonstration triage metrics awaiting full field survey integration.
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#7FB8FF]">Map Basemaps: </span>
                  <span className="text-[#B6CAD0]">
                    OpenFreeMap vector streets &amp; satellite imagery.
                  </span>
                </div>
                <div className="border-t border-white/10 pt-2">
                  <div className="font-semibold text-[#9EB5BC]">
                    Currently Unavailable
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#849FA6]">
                    Urban pilot datasets, official district boundary polygons, traffic signals,
                    speed breakers, roundabouts, live traffic conditions, incident feeds, and
                    automated new-corridor onboarding.
                  </p>
                </div>
              </div>
            </PopoverSurface>
          </div>

          <button
            type="button"
            onClick={() => setOnboardingOpen(true)}
            className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-white/14 bg-[#031921] px-2.5 py-1.5 text-xs font-semibold text-[#DCE9ED] hover:border-[#35DFC0]/55 hover:text-[#5DF2BC] cursor-pointer whitespace-nowrap"
          >
            <PlusCircle className="h-3.5 w-3.5 text-[#5DF2BC]" />
            <span className="hidden sm:inline">Onboard Corridor</span>
          </button>
        </div>
      </motion.div>

      {/* Mobile Horizontally Scrollable Rural Safety Filter Strip (< md only) */}
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/8 bg-[#041B23]/95 px-3 py-1.5 md:hidden">
        {RURAL_DISCOVERY_PRESETS.map((preset) => {
          const active = filters.ruralPreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setFilter('ruralPreset', preset.id)}
              className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#5DF2BC]/60 bg-[#35DFC0]/16 text-[#6BF2C2]'
                  : 'border-white/10 bg-[#06222C] text-[#B8CDD2]'
              }`}
            >
              {preset.shortLabel}
            </button>
          );
        })}
      </div>

      {/* 2. Dedicated Full-Screen Geographical Workspace */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {loading ? (
          <div className="flex h-full w-full">
            <div className="hidden md:block w-[320px] lg:w-[344px] shrink-0 border-r border-white/10 bg-[#06222C] p-4 space-y-4">
              <div className="h-5 w-40 rounded-lg st-skeleton" />
              <div className="grid grid-cols-3 gap-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-10 rounded-lg st-skeleton" />
                ))}
              </div>
              <div className="h-24 rounded-xl st-skeleton" />
              <div className="h-24 rounded-xl st-skeleton" />
            </div>
            <div className="flex-1 bg-[#041D25] p-6">
              <div className="h-full w-full rounded-2xl st-skeleton opacity-30" />
            </div>
          </div>
        ) : (
          <>
            {/* Collapsible Left Discovery Sidebar */}
            <AnimatePresence initial={false}>
              {(sidebarOpen || mobileSidebarOpen) && (
                <motion.div
                  key="explore-sidebar-shell"
                  initial={reducedMotion ? false : { opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -20 }}
                  transition={
                    reducedMotion
                      ? { duration: 0 }
                      : { duration: MOTION_DURATION.panel, ease: MOTION_EASE.gentle }
                  }
                  className={sidebarOpen ? 'h-full shrink-0' : 'md:hidden'}
                >
                  <ExploreDiscoverySidebar
                    corridors={corridors}
                    filteredCorridors={filteredCorridors}
                    districts={districts}
                    networkSummary={networkSummary}
                    onSelectCorridor={handleSelectCorridor}
                    onFocusHotspot={handleFocusHotspot}
                    mobileOpen={mobileSidebarOpen}
                    onCloseMobile={() => setMobileSidebarOpen(false)}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Primary Spacious Interactive Tamil Nadu Map */}
            <section
              aria-label="Tamil Nadu road safety geographical discovery map"
              className="relative min-w-0 flex-1 h-full overflow-hidden"
            >
              <ExploreMap
                corridors={corridors}
                filteredCorridors={filteredCorridors}
                cameraRequest={cameraRequest}
                onSelectCorridor={handleSelectCorridor}
                onClearFocus={handleClearFocus}
              />
            </section>

            {/* Contextual Selected Corridor Information Panel */}
            <ExploreCorridorPanel
              corridor={selectedCorridor}
              onClose={() => setSelectedCorridor(null)}
              onFocusZone={handleFocusZone}
            />
          </>
        )}
      </div>

      {/* 3. Floating Corridor Comparison Tray & Side-by-Side Workspace */}
      <ExploreComparisonWorkspace corridors={corridors} />

      {/* 4. Honest New Corridor Onboarding Pipeline Modal */}
      <ExploreOnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
      />
    </div>
  );
}
