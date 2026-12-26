import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  MapPin,
  LocateFixed,
  Search,
  AlertTriangle,
  Check,
  X,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  GripHorizontal,
  Download,
} from 'lucide-react';
import {
  VEHICLE_CATEGORIES,
  searchNavigationPlaces,
  calculateDestinationRoutes,
} from '../engine/liveDriveNavRoute.js';
import { downloadOfflineJourneyPackage } from '../offline/offlinePackageManager.ts';
import DataProvenanceBadge from './DataProvenanceBadge.jsx';
import {
  getCachedGeoPosition,
  setCachedGeoPosition,
  subscribeGeolocationPermission,
} from '../utils/geolocationPermission.js';
import { FoldedRouteMapIcon, FitRouteIcon } from './livedrive/LiveDriveIcons.jsx';
import { useReducedMotionPref } from './MotionPrimitives.jsx';

const PRIORITY_RURAL_ROUTES = [
  {
    id: 'sh58-rural',
    label: 'Chengalpattu → Thirukazhukundram (SH-58)',
    origin: { id: 'p-cgl', name: 'Chengalpattu, Tamil Nadu', subtitle: 'SH-58 Rural Pilot', district: 'Chengalpattu', coord: [79.9805, 12.6936] },
    destination: { id: 'p-tkd', name: 'Thirukazhukundram, Tamil Nadu', subtitle: 'SH-58 Rural Pilot', district: 'Chengalpattu', coord: [80.0591, 12.6021] },
  },
  {
    id: 'nh332-rural',
    label: 'Koliyanur → Valavanur (NH-332)',
    origin: { id: 'p-kol', name: 'Koliyanur, Villupuram, Tamil Nadu', subtitle: 'NH-332 Rural Pilot', district: 'Villupuram', coord: [79.5437, 11.9285] },
    destination: { id: 'p-val', name: 'Valavanur, Villupuram, Tamil Nadu', subtitle: 'NH-332 Rural Pilot', district: 'Villupuram', coord: [79.5858, 11.9227] },
  },
  {
    id: 'vpm-tdv',
    label: 'Villupuram → Tindivanam',
    origin: { id: 'p-vpm', name: 'Villupuram, Tamil Nadu', subtitle: 'NH-38 Rural Highway', district: 'Villupuram', coord: [79.4735, 11.9447] },
    destination: { id: 'p-tdv', name: 'Tindivanam, Tamil Nadu', subtitle: 'NH-38 Rural Highway', district: 'Villupuram', coord: [79.6513, 12.2294] },
  },
  {
    id: 'kdr-spb',
    label: 'CIT Kundrathur → Sriperumbudur',
    origin: { id: 'p-cit-kdr', name: 'CIT Kundrathur, Chennai, Tamil Nadu', subtitle: 'Peri-urban Rural Link', district: 'Kancheepuram', coord: [80.0431, 12.9715] },
    destination: { id: 'p-spb', name: 'Sriperumbudur, Tamil Nadu', subtitle: 'NH-48 Corridor', district: 'Kancheepuram', coord: [79.9569, 12.9748] },
  },
  {
    id: 'amb-trv',
    label: 'Ambattur → Tiruvallur',
    origin: { id: 'p-amb', name: 'Ambattur, Tamil Nadu', subtitle: 'NH-716 Corridor', district: 'Chennai', coord: [80.1612, 13.1018] },
    destination: { id: 'p-trv', name: 'Tiruvallur, Tamil Nadu', subtitle: 'NH-716 Corridor', district: 'Tiruvallur', coord: [79.9075, 13.1429] },
  },
];

/**
 * Floating, Draggable & Collapsible Journey Planner Sheet for Live Drive.
 *
 * - Positioned safely clear of the persistent left FloatingNavDock (left 84px on desktop)
 * - Features an illustrated connected Origin -> Destination path rail
 * - Opens a separate contextual detail sheet beside the parent panel for Safety Zones & Coverage
 *   instead of squeezing detailed content into nested dropdowns
 * - Never interrupts active Live Drive playback when opened, dragged, collapsed, or closed
 */
export default function LiveDriveJourneyPlanner({
  corridors,
  activeCorridorId,
  selectCorridor,
  bundle,
  direction,
  setDirection,
  startSegNum,
  setStartSegNum,
  endSegNum,
  setEndSegNum,
  vehicleCategory,
  setVehicleCategory,
  customRoutes,
  selectedCustomRouteIdx,
  onCustomRoutesCalculated,
  onSelectCustomRouteIndex,
  onClearCustomRoute,
  onStartLiveGps,
  onStartReplay,
  onStartDemoDrive,
  onViewOverview,
  onClose,
}) {
  const reducedMotion = useReducedMotionPref();
  const [setupTab, setSetupTab] = useState(customRoutes.length > 0 ? 'destination' : 'corridor');
  const [collapsed, setCollapsed] = useState(false);
  const [detailSheetOpen, setDetailSheetOpen] = useState(false);
  const [savingOffline, setSavingOffline] = useState(false);
  const [offlineNotice, setOfflineNotice] = useState('');

  const [originQuery, setOriginQuery] = useState('Chengalpattu, Tamil Nadu');
  const [destQuery, setDestQuery] = useState('Thirukazhukundram, Tamil Nadu');
  const [originPlace, setOriginPlace] = useState(PRIORITY_RURAL_ROUTES[0].origin);
  const [destPlace, setDestPlace] = useState(PRIORITY_RURAL_ROUTES[0].destination);
  const [originSuggestions, setOriginSuggestions] = useState([]);
  const [destSuggestions, setDestSuggestions] = useState([]);
  const [activeField, setActiveField] = useState(null); // 'origin' | 'dest' | null
  const [calculating, setCalculating] = useState(false);
  const [gpsLocating, setGpsLocating] = useState(false);
  const [geoPermissionState, setGeoPermissionState] = useState('unknown');
  const [errorMsg, setErrorMsg] = useState('');

  // Floating panel draggable coordinates (kept safely clear of left FloatingNavDock)
  const panelRef = useRef(null);
  const [pos, setPos] = useState(() => {
    if (typeof window === 'undefined') return { x: 86, y: 66 };
    return window.innerWidth >= 768 ? { x: 86, y: 66 } : { x: 10, y: 62 };
  });
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 86, origY: 66 });

  useEffect(() => {
    const clampOnResize = () => {
      if (typeof window === 'undefined') return;
      const isDesktop = window.innerWidth >= 768;
      const minX = isDesktop ? 82 : 8;
      const panelW = Math.min(368, window.innerWidth - (isDesktop ? 98 : 16));
      const maxX = Math.max(minX, window.innerWidth - panelW - 12);
      const maxY = Math.max(60, window.innerHeight - 160);
      setPos((p) => ({
        x: Math.max(minX, Math.min(maxX, p.x)),
        y: Math.max(58, Math.min(maxY, p.y)),
      }));
    };
    window.addEventListener('resize', clampOnResize);
    return () => window.removeEventListener('resize', clampOnResize);
  }, []);

  const handleDragStart = (e) => {
    if (e.target.closest('button, input, select')) return;
    e.preventDefault();
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
    document.documentElement.classList.add('st-panel-dragging');

    const onMove = (ev) => {
      if (!dragRef.current.active) return;
      const isDesktop = window.innerWidth >= 768;
      const minX = isDesktop ? 82 : 8;
      const panelW = panelRef.current?.offsetWidth || 368;
      const maxX = Math.max(minX, window.innerWidth - panelW - 12);
      const maxY = Math.max(58, window.innerHeight - 110);
      const nextX = Math.max(minX, Math.min(maxX, dragRef.current.origX + (ev.clientX - dragRef.current.startX)));
      const nextY = Math.max(58, Math.min(maxY, dragRef.current.origY + (ev.clientY - dragRef.current.startY)));
      setPos({ x: Math.round(nextX), y: Math.round(nextY) });
    };

    const onUp = () => {
      dragRef.current.active = false;
      document.documentElement.classList.remove('st-panel-dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  useEffect(() => {
    return () => {
      document.documentElement.classList.remove('st-panel-dragging');
    };
  }, []);

  useEffect(() => {
    return subscribeGeolocationPermission((state) => {
      setGeoPermissionState(state);
    });
  }, []);

  useEffect(() => {
    if (activeField !== 'origin') return undefined;
    let cancelled = false;
    const t = setTimeout(async () => {
      const list = await searchNavigationPlaces(originQuery);
      if (!cancelled) setOriginSuggestions(list);
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [originQuery, activeField]);

  useEffect(() => {
    if (activeField !== 'dest') return undefined;
    let cancelled = false;
    const t = setTimeout(async () => {
      const list = await searchNavigationPlaces(destQuery);
      if (!cancelled) setDestSuggestions(list);
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [destQuery, activeField]);

  const handleUseCurrentGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('Browser GPS geolocation is unavailable in this environment.');
      return;
    }
    if (geoPermissionState === 'denied') {
      setErrorMsg(
        'Location permission is denied in browser settings. Manual town search remains available.'
      );
      return;
    }

    if (geoPermissionState === 'granted') {
      const cached = getCachedGeoPosition(15000);
      if (cached) {
        const gpsPlace = {
          id: `gps-${cached.timestamp}`,
          name: 'Current GPS Location',
          subtitle: `${cached.lat.toFixed(5)}, ${cached.lon.toFixed(5)}`,
          district: 'Live GPS',
          coord: [cached.lon, cached.lat],
          source: 'gps',
        };
        setOriginPlace(gpsPlace);
        setOriginQuery('Current GPS Location');
        setActiveField(null);
        setErrorMsg('');
        return;
      }
    }

    setGpsLocating(true);
    setErrorMsg('');
    navigator.geolocation.getCurrentPosition(
      (posFix) => {
        const { latitude, longitude, accuracy } = posFix.coords;
        setCachedGeoPosition({
          lat: latitude,
          lon: longitude,
          accuracyMeters: typeof accuracy === 'number' ? Math.round(accuracy) : null,
          timestamp: posFix.timestamp || Date.now(),
        });
        const gpsPlace = {
          id: `gps-${Date.now()}`,
          name: 'Current GPS Location',
          subtitle: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          district: 'Live GPS',
          coord: [longitude, latitude],
          source: 'gps',
        };
        setOriginPlace(gpsPlace);
        setOriginQuery('Current GPS Location');
        setActiveField(null);
        setGpsLocating(false);
      },
      (err) => {
        setGpsLocating(false);
        setErrorMsg(
          err?.code === 1
            ? 'GPS permission denied or restricted by embedded frame. Type a starting town instead.'
            : 'Unable to acquire current GPS position. Enter a starting location manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 5000 }
    );
  }, [geoPermissionState]);

  const handleCalculateRoute = async (e) => {
    e?.preventDefault();
    setErrorMsg('');
    setActiveField(null);

    let resolvedOrigin = originPlace;
    let resolvedDest = destPlace;

    if (!resolvedOrigin || resolvedOrigin.name.toLowerCase() !== originQuery.trim().toLowerCase()) {
      const matches = await searchNavigationPlaces(originQuery);
      resolvedOrigin = matches[0] || null;
      if (resolvedOrigin) setOriginPlace(resolvedOrigin);
    }
    if (!resolvedDest || resolvedDest.name.toLowerCase() !== destQuery.trim().toLowerCase()) {
      const matches = await searchNavigationPlaces(destQuery);
      resolvedDest = matches[0] || null;
      if (resolvedDest) setDestPlace(resolvedDest);
    }

    if (!resolvedOrigin || !resolvedDest) {
      setErrorMsg('Could not resolve origin or destination. Pick a suggestion from the list.');
      return;
    }

    setCalculating(true);
    const result = await calculateDestinationRoutes({
      originPlace: resolvedOrigin,
      destinationPlace: resolvedDest,
      vehicleCategory,
    });
    setCalculating(false);

    if (!result.ok || !result.routes?.length) {
      setErrorMsg(result.error || 'Unable to calculate route between these locations.');
      return;
    }
    onCustomRoutesCalculated(result.routes);
  };

  const activeCustomRoute = customRoutes[selectedCustomRouteIdx] || null;
  const totalSegmentsCount = bundle?.segments?.length || 0;

  // Decide whether contextual secondary sheet opens to the right or left of planner
  const openSecondaryOnLeft =
    typeof window !== 'undefined' && pos.x + 368 + 330 > window.innerWidth - 16;

  return (
    <motion.div
      ref={panelRef}
      initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.985 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      className="pointer-events-auto fixed z-30 flex items-start gap-2.5"
    >
      {/* Primary Floating Journey Planner Card */}
      <div className="w-[min(368px,calc(100vw-20px))] max-h-[min(560px,calc(100vh-248px))] flex flex-col overflow-hidden rounded-[22px] border border-[#E3A7AF] bg-[#FFFDFB]/97 text-xs text-[#452637] shadow-[0_18px_46px_rgba(69,38,55,0.2)]">
        {/* Draggable Sheet Header */}
        <div
          data-panel-drag-handle="true"
          data-livedrive-planner-handle="true"
          onPointerDown={handleDragStart}
          className="flex items-center justify-between gap-2 border-b border-[#E3A7AF]/60 bg-[#FFF5F2] px-4 py-2.5 select-none touch-none"
        >
          <div className="flex items-center gap-2 min-w-0">
            <FoldedRouteMapIcon className="h-4.5 w-4.5 shrink-0 text-[#452637]" />
            <span className="font-serif text-[15px] font-semibold text-[#452637] truncate">
              Journey Planner
            </span>
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#B98D9C]" aria-hidden="true" />
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCollapsed((c) => !c);
                if (!collapsed) setDetailSheetOpen(false);
              }}
              aria-label={collapsed ? 'Expand journey planner' : 'Collapse journey planner'}
              className="st-interactive flex h-7 w-7 items-center justify-center rounded-lg text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-200 ${collapsed ? '-rotate-90' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close journey planner"
              className="st-interactive flex h-7 w-7 items-center justify-center rounded-lg text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Collapsible Planner Body */}
        {!collapsed && (
          <div className="flex-1 overflow-y-auto st-scroll p-3.5 space-y-3">
            {/* Segmented Mode Switcher: Assessed Corridors | Destination Trip */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E3A7AF]/75 bg-[#FFF5F2] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setSetupTab('corridor');
                  setDetailSheetOpen(false);
                }}
                className={`rounded-lg py-1.5 text-[11.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  setupTab === 'corridor'
                    ? 'bg-[#452637] text-[#F5D9A6] shadow-xs'
                    : 'text-[#6E4458] hover:text-[#452637]'
                }`}
              >
                Assessed Corridors
              </button>
              <button
                type="button"
                onClick={() => setSetupTab('destination')}
                className={`rounded-lg py-1.5 text-[11.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  setupTab === 'destination'
                    ? 'bg-[#452637] text-[#F5D9A6] shadow-xs'
                    : 'text-[#6E4458] hover:text-[#452637]'
                }`}
              >
                Destination (A → B)
              </button>
            </div>

            {setupTab === 'destination' ? (
              <form onSubmit={handleCalculateRoute} className="space-y-3">
                {/* Illustrated Connected Origin -> Destination Path Inputs */}
                <div className="flex items-stretch gap-2.5">
                  {/* Connected Route Rail Illustration */}
                  <div className="flex flex-col items-center py-3 shrink-0" aria-hidden="true">
                    <span className="h-3 w-3 rounded-full border-2 border-[#452637] bg-[#35E5AA]" />
                    <svg width="8" height="46" viewBox="0 0 8 46" className="my-1">
                      <line
                        x1="4"
                        y1="2"
                        x2="4"
                        y2="44"
                        stroke="#B83F59"
                        strokeWidth="1.8"
                        strokeDasharray="3.5 3.5"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="h-3 w-3 rounded-full border-2 border-[#452637] bg-[#B83F59]" />
                  </div>

                  {/* Origin & Destination Fields */}
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="relative">
                      <div className="mb-1 flex items-center justify-between">
                        <label htmlFor="nav-origin-input" className="text-[11px] font-semibold text-[#6E4458]">
                          Starting point
                        </label>
                        <button
                          type="button"
                          onClick={handleUseCurrentGps}
                          disabled={gpsLocating}
                          className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#B83F59] hover:underline cursor-pointer disabled:opacity-50"
                        >
                          <LocateFixed className="h-3 w-3" />
                          <span>{gpsLocating ? 'Locating…' : 'Use GPS'}</span>
                        </button>
                      </div>
                      <input
                        id="nav-origin-input"
                        type="text"
                        value={originQuery}
                        onFocus={() => setActiveField('origin')}
                        onChange={(e) => {
                          setOriginQuery(e.target.value);
                          setActiveField('origin');
                        }}
                        placeholder="e.g. Chengalpattu, Villupuram..."
                        className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2 text-xs font-semibold text-[#452637] placeholder:text-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                      />

                      {activeField === 'origin' && originSuggestions.length > 0 && (
                        <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-40 overflow-y-auto rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] p-1 shadow-xl">
                          {originSuggestions.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setOriginPlace(p);
                                setOriginQuery(p.name);
                                setActiveField(null);
                              }}
                              className="flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[#FFE5E5] cursor-pointer"
                            >
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B83F59]" />
                              <div className="min-w-0">
                                <div className="font-semibold text-[#452637] truncate">{p.name}</div>
                                <div className="text-[10px] text-[#6E4458] truncate">{p.subtitle}</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="relative">
                      <label htmlFor="nav-dest-input" className="mb-1 block text-[11px] font-semibold text-[#6E4458]">
                        Destination
                      </label>
                      <input
                        id="nav-dest-input"
                        type="text"
                        value={destQuery}
                        onFocus={() => setActiveField('dest')}
                        onChange={(e) => {
                          setDestQuery(e.target.value);
                          setActiveField('dest');
                        }}
                        placeholder="e.g. Thirukazhukundram, Tindivanam..."
                        className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2 text-xs font-semibold text-[#452637] placeholder:text-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                      />

                      {activeField === 'dest' && destSuggestions.length > 0 && (
                        <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-40 overflow-y-auto rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] p-1 shadow-xl">
                          {destSuggestions.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setDestPlace(p);
                                setDestQuery(p.name);
                                setActiveField(null);
                              }}
                              className="flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[#FFE5E5] cursor-pointer"
                            >
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B83F59]" />
                              <div className="min-w-0">
                                <div className="font-semibold text-[#452637] truncate">{p.name}</div>
                                <div className="text-[10px] text-[#6E4458] truncate">{p.subtitle}</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick Rural Highway Presets */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#6E4458]">Quick corridor presets</div>
                  <div className="flex flex-wrap gap-1.5">
                    {PRIORITY_RURAL_ROUTES.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setOriginPlace(preset.origin);
                          setDestPlace(preset.destination);
                          setOriginQuery(preset.origin.name);
                          setDestQuery(preset.destination.name);
                          setActiveField(null);
                          setErrorMsg('');
                        }}
                        className="rounded-lg border border-[#E3A7AF]/80 bg-[#FFF5F2] px-2 py-1 text-[10.5px] font-semibold text-[#452637] hover:border-[#B83F59] hover:bg-[#FFE5E5] transition-colors cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Vehicle Category */}
                <div className="space-y-1">
                  <label htmlFor="nav-vehicle-select" className="block text-[11px] font-semibold text-[#6E4458]">
                    Vehicle category
                  </label>
                  <select
                    id="nav-vehicle-select"
                    value={vehicleCategory}
                    onChange={(e) => setVehicleCategory(e.target.value)}
                    className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2 text-xs font-semibold text-[#452637] focus:border-[#B83F59] focus:outline-none cursor-pointer"
                  >
                    {VEHICLE_CATEGORIES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                {errorMsg && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#FF4D61]/55 bg-[#FFE5E5] px-3 py-2 text-[11px] text-[#8E223A]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={calculating}
                  data-sparkle-variant="live"
                  className="st-interactive flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#B83F59] py-2.5 text-xs font-bold text-[#FFFDFB] shadow-sm hover:bg-[#9E334B] disabled:opacity-50 cursor-pointer"
                >
                  {calculating ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5 text-[#F5D9A6]" />
                  )}
                  <span>{calculating ? 'Calculating road route…' : 'Calculate route'}</span>
                </button>

                {/* Calculated Route Alternatives & Start Controls */}
                {activeCustomRoute && (
                  <div className="space-y-2.5 border-t border-[#E3A7AF]/60 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif text-[14px] font-semibold text-[#452637] truncate">
                        {activeCustomRoute.sourceLabel} → {activeCustomRoute.destinationLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDetailSheetOpen((o) => !o)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-bold transition-colors cursor-pointer ${
                          detailSheetOpen
                            ? 'border-[#452637] bg-[#452637] text-[#F5D9A6]'
                            : 'border-[#E3A7AF] bg-[#FFF5F2] text-[#B83F59] hover:bg-[#FFE5E5]'
                        }`}
                      >
                        <span>Safety zones</span>
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </div>

                    {/* Clean unboxed metrics row */}
                    <div className="flex items-center justify-between border-y border-[#E3A7AF]/45 py-2 text-[11.5px] tabular-nums">
                      <div>
                        <span className="font-mono text-sm font-extrabold text-[#452637]">
                          {activeCustomRoute.totalLengthKm.toFixed(1)} km
                        </span>
                        <span className="ml-1 text-[#6E4458]">distance</span>
                      </div>
                      <span className="text-[#E3A7AF]" aria-hidden="true">·</span>
                      <div>
                        <span className="font-mono text-sm font-extrabold text-[#B83F59]">
                          {activeCustomRoute.estimatedDurationMin} min
                        </span>
                        <span className="ml-1 text-[#6E4458]">est.</span>
                      </div>
                      <span className="text-[#E3A7AF]" aria-hidden="true">·</span>
                      <div>
                        <span className="font-mono text-sm font-extrabold text-[#452637]">
                          {activeCustomRoute.hazards?.length || 0}
                        </span>
                        <span className="ml-1 text-[#6E4458]">hazards</span>
                      </div>
                    </div>

                    {/* Readable Visually Comparable Route Alternatives */}
                    {customRoutes.length > 1 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#6E4458]">
                          <span>Route alternatives ({customRoutes.length})</span>
                          {activeCustomRoute?.alternativeComparison?.safetyRankingSuppressed && (
                            <span className="text-[10px] font-medium text-[#92400E]">
                              Safety ranking suppressed (limited evidence)
                            </span>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {customRoutes.map((r, idx) => {
                            const selected = idx === selectedCustomRouteIdx;
                            const comp = r.alternativeComparison;
                            const isFastest = comp?.fastestRouteId && comp.fastestRouteId === r.backendRouteId;
                            const isShortest = comp?.shortestRouteId && comp.shortestRouteId === r.backendRouteId;
                            const isLowerExposure =
                              !comp?.safetyRankingSuppressed &&
                              comp?.lowerEstimatedHazardExposureRouteId &&
                              comp.lowerEstimatedHazardExposureRouteId === r.backendRouteId;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => onSelectCustomRouteIndex(idx)}
                                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                                  selected
                                    ? 'border-[#B83F59] bg-[#FFE5E5] text-[#452637]'
                                    : 'border-[#E3A7AF]/75 bg-[#FFF5F2] text-[#6E4458] hover:bg-[#FFE5E5]/70'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5 font-bold text-[#452637]">
                                    <span className="truncate">{r.corridorCode}</span>
                                    {isFastest && (
                                      <span className="rounded bg-[#FFFDFB] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#452637]">
                                        Fastest
                                      </span>
                                    )}
                                    {isShortest && (
                                      <span className="rounded bg-[#FFFDFB] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#6E4458]">
                                        Shortest
                                      </span>
                                    )}
                                    {isLowerExposure && (
                                      <span className="rounded bg-[#ECFDF5] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#0E7A56]">
                                        Lower est. exposure
                                      </span>
                                    )}
                                    {selected && <Check className="h-3.5 w-3.5 text-[#B83F59] shrink-0" />}
                                  </div>
                                  <div className="text-[10.5px] text-[#6E4458]">
                                    {r.hazards?.length || 0} mapped hazards
                                  </div>
                                </div>
                                <div className="shrink-0 text-right font-mono text-[11.5px] font-bold tabular-nums text-[#452637]">
                                  <div>{r.totalLengthKm.toFixed(1)} km</div>
                                  <div className="text-[10.5px] font-semibold text-[#B83F59]">
                                    {r.estimatedDurationMin} min
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Start Journey Actions */}
                    <div className="space-y-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onStartDemoDrive();
                          onClose();
                        }}
                        data-sparkle-variant="live"
                        className="st-interactive flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#B83F59] py-2 text-xs font-bold text-[#FFFDFB] hover:bg-[#9E334B] cursor-pointer"
                      >
                        <span>Start Demo Drive</span>
                      </button>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onStartLiveGps();
                            onClose();
                          }}
                          className="st-interactive rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] py-1.5 text-[11.5px] font-bold text-[#452637] hover:bg-[#FFE5E5] cursor-pointer"
                        >
                          Live GPS
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onStartReplay();
                            onClose();
                          }}
                          className="st-interactive rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] py-1.5 text-[11.5px] font-bold text-[#452637] hover:bg-[#FFE5E5] cursor-pointer"
                        >
                          Replay Mode
                        </button>
                      </div>
                      {activeCustomRoute.backendRouteId && (
                        <button
                          type="button"
                          disabled={savingOffline}
                          onClick={async () => {
                            setSavingOffline(true);
                            setOfflineNotice('');
                            try {
                              const saved = await downloadOfflineJourneyPackage({
                                routeId: activeCustomRoute.backendRouteId,
                              });
                              setOfflineNotice(
                                `Saved offline (${Math.round((saved.sizeBytes || 0) / 1024)} KB · SHA-256 verified)`
                              );
                            } catch (err) {
                              setOfflineNotice(err?.message || 'Offline package save failed.');
                            } finally {
                              setSavingOffline(false);
                            }
                          }}
                          className="st-interactive flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] py-1.5 text-[11px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] disabled:opacity-50 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5 text-[#B83F59]" />
                          <span>{savingOffline ? 'Saving offline pack…' : 'Save Offline Route Pack'}</span>
                        </button>
                      )}
                      {offlineNotice && (
                        <div className="rounded-lg border border-[#E3A7AF]/70 bg-[#FFF9F6] px-2.5 py-1.5 text-[10.5px] text-[#452637]">
                          {offlineNotice}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setDetailSheetOpen(false);
                          onClearCustomRoute();
                        }}
                        className="w-full pt-0.5 text-center text-[11px] font-semibold text-[#6E4458] hover:text-[#B83F59] underline cursor-pointer"
                      >
                        Return to assessed corridor ({bundle?.corridor?.code})
                      </button>
                    </div>
                  </div>
                )}
              </form>
            ) : (
              /* Assessed Corridors Tab */
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#6E4458]">Assessed corridors</div>
                  <div className="space-y-1.5">
                    {corridors.map((c) => {
                      const selected = c.id === activeCorridorId && customRoutes.length === 0;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            onClearCustomRoute();
                            selectCorridor(c.id);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#B83F59] bg-[#FFE5E5] text-[#452637]'
                              : 'border-[#E3A7AF]/75 bg-[#FFF5F2] text-[#452637] hover:bg-[#FFE5E5]/70'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-sign text-[15px] font-bold tracking-wide text-[#B83F59]">
                              {c.code}
                            </div>
                            <div className="truncate text-[11px] text-[#6E4458]">
                              {c.name} · {c.lengthKm} km
                            </div>
                          </div>
                          {selected && <Check className="h-4 w-4 shrink-0 text-[#B83F59]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Travel Direction */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#6E4458]">Travel direction</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDirection('forward');
                        setStartSegNum(null);
                        setEndSegNum(null);
                      }}
                      className={`rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                        direction === 'forward'
                          ? 'border-[#452637] bg-[#452637] text-[#F5D9A6]'
                          : 'border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] hover:bg-[#FFE5E5]'
                      }`}
                    >
                      {bundle?.corridor?.startLabel} → {bundle?.corridor?.endLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDirection('reverse');
                        setStartSegNum(null);
                        setEndSegNum(null);
                      }}
                      className={`rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                        direction === 'reverse'
                          ? 'border-[#452637] bg-[#452637] text-[#F5D9A6]'
                          : 'border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] hover:bg-[#FFE5E5]'
                      }`}
                    >
                      {bundle?.corridor?.endLabel} → {bundle?.corridor?.startLabel}
                    </button>
                  </div>
                </div>

                {/* Vehicle Category */}
                <div className="space-y-1">
                  <label htmlFor="corridor-vehicle-select" className="block text-[11px] font-semibold text-[#6E4458]">
                    Vehicle category
                  </label>
                  <select
                    id="corridor-vehicle-select"
                    value={vehicleCategory}
                    onChange={(e) => setVehicleCategory(e.target.value)}
                    className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2 text-xs font-semibold text-[#452637] focus:border-[#B83F59] focus:outline-none cursor-pointer"
                  >
                    {VEHICLE_CATEGORIES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Optional Segment Sub-range */}
                {totalSegmentsCount > 4 && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="block text-[11px] font-semibold text-[#6E4458]">From segment</span>
                      <select
                        value={startSegNum ?? (direction === 'forward' ? 1 : totalSegmentsCount)}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          const defEnd = direction === 'forward' ? totalSegmentsCount : 1;
                          setStartSegNum(val);
                          if (endSegNum === null) setEndSegNum(defEnd);
                        }}
                        className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#452637] outline-none cursor-pointer"
                      >
                        {(direction === 'forward' ? bundle.segments : [...bundle.segments].reverse()).map((s) => (
                          <option key={s.id} value={s.segmentNumber}>
                            Segment {s.segmentNumber}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="block text-[11px] font-semibold text-[#6E4458]">To segment</span>
                      <select
                        value={endSegNum ?? (direction === 'forward' ? totalSegmentsCount : 1)}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          const defStart = direction === 'forward' ? 1 : totalSegmentsCount;
                          setEndSegNum(val);
                          if (startSegNum === null) setStartSegNum(defStart);
                        }}
                        className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#452637] outline-none cursor-pointer"
                      >
                        {(direction === 'forward' ? bundle.segments : [...bundle.segments].reverse()).map((s) => (
                          <option key={s.id} value={s.segmentNumber}>
                            Segment {s.segmentNumber}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                <div className="flex items-center gap-2 border-t border-[#E3A7AF]/60 pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearCustomRoute();
                      onStartDemoDrive();
                      onClose();
                    }}
                    data-sparkle-variant="live"
                    className="st-interactive flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#B83F59] py-2 text-xs font-bold text-[#FFFDFB] shadow-sm hover:bg-[#9E334B] transition-colors cursor-pointer"
                  >
                    <span>Start journey</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onViewOverview();
                      onClose();
                    }}
                    className="st-interactive inline-flex items-center gap-1.5 rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2 text-xs font-bold text-[#452637] hover:bg-[#FFE5E5] transition-colors cursor-pointer"
                  >
                    <FitRouteIcon className="h-3.5 w-3.5" />
                    <span>Fit route</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Separate Contextual Detail Sheet Beside Parent Panel (never nested inside dropdowns) */}
      <AnimatePresence>
        {detailSheetOpen && !collapsed && activeCustomRoute && (
          <motion.aside
            key="journey-contextual-sheet"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, x: openSecondaryOnLeft ? 12 : -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: openSecondaryOnLeft ? 10 : -10 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`hidden md:flex w-[310px] max-h-[calc(100vh-210px)] flex-col overflow-hidden rounded-[20px] border border-[#E3A7AF] bg-[#FFFDFB]/97 text-xs text-[#452637] shadow-[0_16px_42px_rgba(69,38,55,0.18)] ${
              openSecondaryOnLeft ? '-order-1' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E3A7AF]/60 bg-[#FFF5F2] px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="font-serif text-[14px] font-semibold text-[#452637] truncate">
                  Safety Zones & Coverage
                </div>
                <div className="text-[10.5px] text-[#6E4458] truncate">
                  {activeCustomRoute.corridorCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailSheetOpen(false)}
                aria-label="Close safety zones sheet"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#6E4458] hover:bg-[#FFE5E5] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto st-scroll p-3.5 space-y-3">
              <DataProvenanceBadge
                provenance={activeCustomRoute.provenance || 'UI_PREVIEW_DEMO'}
                surface="light"
                compact
              />

              {activeCustomRoute.continuousZones?.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-[#6E4458]">
                    Continuous zones ({activeCustomRoute.segments.length} segments)
                  </div>
                  <div className="divide-y divide-[#E3A7AF]/45 border-y border-[#E3A7AF]/45">
                    {activeCustomRoute.continuousZones.map((z) => (
                      <div key={z.id} className="py-2">
                        <div className="flex items-center justify-between gap-2 font-semibold text-[#452637]">
                          <span className="truncate">{z.label}</span>
                          <span className="shrink-0 font-mono text-[10.5px] text-[#6E4458] tabular-nums">
                            {z.rangeKm}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6E4458]">{z.status}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-[11.5px] text-[#6E4458]">
                  Continuous zone annotations are unavailable for this custom corridor.
                </div>
              )}

              {activeCustomRoute.coverageLimitation && (
                <div className="rounded-xl border border-[#E8C47C] bg-[#FFF7E6] px-3 py-2 text-[11px] leading-relaxed text-[#6E4458]">
                  <strong className="text-[#452637]">Coverage notice: </strong>
                  {activeCustomRoute.coverageLimitation}
                </div>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
