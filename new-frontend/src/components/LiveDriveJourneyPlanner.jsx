import React, { useState, useEffect, useCallback } from 'react';
import {
  MapPin,
  LocateFixed,
  Navigation,
  Route,
  Car,
  Search,
  AlertTriangle,
  Play,
  Radio,
  History,
  Check,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  VEHICLE_CATEGORIES,
  searchNavigationPlaces,
  calculateDestinationRoutes,
} from '../engine/liveDriveNavRoute.js';
import { TAMIL_NADU_PLACES } from '../services/previewFixtures.js';
import DataProvenanceBadge from './DataProvenanceBadge.jsx';

/**
 * V10 Destination-Based Journey Setup & Route Preview Panel
 * Designed cleanly in SpeedTwin's permanent daytime light-theme Live Drive aesthetic.
 * Supports arbitrary Origin -> Destination routing (e.g. Ambattur -> Tiruvallur, or any TN town),
 * Use Current GPS, vehicle category selection, alternative routes, safety zones, and honest coverage disclosures.
 */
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
    label: 'Kundrathur → Sriperumbudur',
    origin: { id: 'p-kdr', name: 'Kundrathur, Tamil Nadu', subtitle: 'Peri-urban Corridor', district: 'Kancheepuram', coord: [80.0963, 12.9977] },
    destination: { id: 'p-spb', name: 'Sriperumbudur, Tamil Nadu', subtitle: 'NH-48 Corridor', district: 'Kancheepuram', coord: [79.9569, 12.9748] },
      },
  {
    id: 'amb-trv',
    label: 'Ambattur → Tiruvallur',
    origin: { id: 'p-amb', name: 'Ambattur, Tamil Nadu', subtitle: 'NH-716 Corridor', district: 'Chennai', coord: [80.1612, 13.1018] },
    destination: { id: 'p-trv', name: 'Tiruvallur, Tamil Nadu', subtitle: 'NH-716 Corridor', district: 'Tiruvallur', coord: [79.9075, 13.1429] },
      },
];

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
  const [setupTab, setSetupTab] = useState(customRoutes.length > 0 ? 'destination' : 'destination');
  const [originQuery, setOriginQuery] = useState('Chengalpattu, Tamil Nadu');
  const [destQuery, setDestQuery] = useState('Thirukazhukundram, Tamil Nadu');
  const [originPlace, setOriginPlace] = useState(PRIORITY_RURAL_ROUTES[0].origin);
  const [destPlace, setDestPlace] = useState(PRIORITY_RURAL_ROUTES[0].destination);
  const [originSuggestions, setOriginSuggestions] = useState([]);
  const [destSuggestions, setDestSuggestions] = useState([]);
  const [activeField, setActiveField] = useState(null); // 'origin' | 'dest' | null
  const [calculating, setCalculating] = useState(false);
  const [gpsLocating, setGpsLocating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Debounced autocomplete for origin
  useEffect(() => {
    if (activeField !== 'origin') return undefined;
    const t = setTimeout(async () => {
      const list = await searchNavigationPlaces(originQuery);
      setOriginSuggestions(list);
    }, 180);
    return () => clearTimeout(t);
  }, [originQuery, activeField]);

  // Debounced autocomplete for destination
  useEffect(() => {
    if (activeField !== 'dest') return undefined;
    const t = setTimeout(async () => {
      const list = await searchNavigationPlaces(destQuery);
      setDestSuggestions(list);
    }, 180);
    return () => clearTimeout(t);
  }, [destQuery, activeField]);

  const handleUseCurrentGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('Browser GPS geolocation is unavailable in this environment.');
      return;
    }
    setGpsLocating(true);
    setErrorMsg('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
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
  }, []);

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
      setErrorMsg('Could not resolve origin or destination. Pick a suggestion from the dropdown.');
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

  return (
    <div className="pointer-events-auto absolute left-2.5 sm:left-4 top-14 z-30 w-[min(372px,calc(100vw-20px))] max-h-[calc(100vh-140px)] overflow-y-auto rounded-2xl border border-[#484A4E] bg-[#232426] p-3.5 text-xs text-[#E3E4E5] shadow-[0_18px_42px_rgba(0,0,0,0.55)] space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-display text-sm font-extrabold text-[#F5F5F3]">
          <Route className="h-4 w-4 text-[#C2F75B]" />
          <span>Journey Setup &amp; Route</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close journey setup"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#A1A5AC] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Mode Switcher: Destination A->B vs Assessed Corridor */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#393A3D] bg-[#1C1D1F] p-1">
        <button
          type="button"
          onClick={() => setSetupTab('destination')}
          className={`rounded-lg py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
            setupTab === 'destination'
              ? 'bg-[#C2F75B] text-[#151A0E] shadow-sm'
              : 'text-[#B8BBC0] hover:text-[#F5F5F3]'
          }`}
        >
          Destination Trip (A → B)
        </button>
        <button
          type="button"
          onClick={() => setSetupTab('corridor')}
          className={`rounded-lg py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
            setupTab === 'corridor'
              ? 'bg-[#C2F75B] text-[#151A0E] shadow-sm'
              : 'text-[#B8BBC0] hover:text-[#F5F5F3]'
          }`}
        >
          Assessed Corridors
        </button>
      </div>

      {setupTab === 'destination' ? (
        <form onSubmit={handleCalculateRoute} className="space-y-2.5">
          {/* Rural & Highway Quick Demonstration Routes */}
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
              Priority Rural &amp; Highway Routes
            </div>
            <div className="flex flex-wrap gap-1">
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
                  className="rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-2 py-1 text-[10px] font-semibold text-[#F5F5F3] hover:border-[#C2F75B] hover:bg-[#303925] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Origin Input + Use Current GPS */}
          <div className="relative space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor="nav-origin-input" className="text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
                Starting Location
              </label>
              <button
                type="button"
                onClick={handleUseCurrentGps}
                disabled={gpsLocating}
                className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#C2F75B] hover:underline cursor-pointer disabled:opacity-50"
              >
                <LocateFixed className="h-3 w-3" />
                <span>{gpsLocating ? 'Locating...' : 'Use Current GPS'}</span>
              </button>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-[#484A4E] bg-[#27282B] px-2.5 py-2 focus-within:border-[#C2F75B]">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#32D296]" />
              <input
                id="nav-origin-input"
                type="text"
                value={originQuery}
                onFocus={() => setActiveField('origin')}
                onChange={(e) => {
                  setOriginQuery(e.target.value);
                  setActiveField('origin');
                }}
                placeholder="e.g. Ambattur, Avadi, Villupuram..."
                className="w-full bg-transparent text-xs font-semibold text-[#F5F5F3] placeholder:text-[#797D84] focus:outline-none"
              />
            </div>

            {activeField === 'origin' && originSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-40 overflow-y-auto rounded-xl border border-[#484A4E] bg-[#2B2C2F] p-1 shadow-xl">
                {originSuggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setOriginPlace(p);
                      setOriginQuery(p.name);
                      setActiveField(null);
                    }}
                    className="flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[#393A3D] cursor-pointer"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2F75B]" />
                    <div className="min-w-0">
                      <div className="font-bold text-[#F5F5F3] truncate">{p.name}</div>
                      <div className="text-[10px] text-[#A1A5AC] truncate">{p.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Destination Input */}
          <div className="relative space-y-1">
            <label htmlFor="nav-dest-input" className="block text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
              Destination
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-[#484A4E] bg-[#27282B] px-2.5 py-2 focus-within:border-[#C2F75B]">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#C2F75B]" />
              <input
                id="nav-dest-input"
                type="text"
                value={destQuery}
                onFocus={() => setActiveField('dest')}
                onChange={(e) => {
                  setDestQuery(e.target.value);
                  setActiveField('dest');
                }}
                placeholder="e.g. Tiruvallur, Sriperumbudur, Tindivanam..."
                className="w-full bg-transparent text-xs font-semibold text-[#F5F5F3] placeholder:text-[#797D84] focus:outline-none"
              />
            </div>

            {activeField === 'dest' && destSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-40 overflow-y-auto rounded-xl border border-[#484A4E] bg-[#2B2C2F] p-1 shadow-xl">
                {destSuggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setDestPlace(p);
                      setDestQuery(p.name);
                      setActiveField(null);
                    }}
                    className="flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[#393A3D] cursor-pointer"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2F75B]" />
                    <div className="min-w-0">
                      <div className="font-bold text-[#F5F5F3] truncate">{p.name}</div>
                      <div className="text-[10px] text-[#A1A5AC] truncate">{p.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Vehicle Category Selector (Backend-supported categories) */}
          <div className="space-y-1">
            <label htmlFor="nav-vehicle-select" className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
              <Car className="h-3 w-3" />
              <span>Vehicle Category</span>
            </label>
            <select
              id="nav-vehicle-select"
              value={vehicleCategory}
              onChange={(e) => setVehicleCategory(e.target.value)}
              className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-2.5 py-2 text-xs font-semibold text-[#F5F5F3] focus:border-[#C2F75B] focus:outline-none cursor-pointer"
            >
              {VEHICLE_CATEGORIES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-[#FF5267]/45 bg-[#301E22] px-3 py-2 text-[11px] text-[#FF5267]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={calculating}
            className="st-interactive flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#C2F75B] py-2.5 font-display text-xs font-extrabold text-[#151A0E] shadow-sm hover:bg-[#D0FF79] disabled:opacity-50 cursor-pointer"
          >
            {calculating ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            <span>{calculating ? 'Calculating Road Route...' : 'Calculate Route'}</span>
          </button>

          {/* Post-Calculation Route Preview Summary */}
          {activeCustomRoute && (
            <div className="space-y-2.5 rounded-xl border border-[#484A4E] bg-[#2B2C2F] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-extrabold text-[#F5F5F3] truncate">
                  {activeCustomRoute.sourceLabel} → {activeCustomRoute.destinationLabel}
                </span>
                <DataProvenanceBadge
                  provenance={activeCustomRoute.provenance || 'UI_PREVIEW_DEMO'}
                  surface="light"
                  compact
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center tabular-nums">
                <div className="rounded-lg border border-[#393A3D] bg-[#232426] py-1.5 px-1">
                  <div className="text-[9.5px] font-bold uppercase text-[#A1A5AC]">Distance</div>
                  <div className="font-display text-sm font-extrabold text-[#F5F5F3]">
                    {activeCustomRoute.totalLengthKm.toFixed(1)} km
                  </div>
                </div>
                <div className="rounded-lg border border-[#393A3D] bg-[#232426] py-1.5 px-1">
                  <div className="text-[9.5px] font-bold uppercase text-[#A1A5AC]">Est. Time</div>
                  <div className="font-display text-sm font-extrabold text-[#C2F75B]">
                    {activeCustomRoute.estimatedDurationMin} min
                  </div>
                </div>
                <div className="rounded-lg border border-[#393A3D] bg-[#232426] py-1.5 px-1">
                  <div className="text-[9.5px] font-bold uppercase text-[#A1A5AC]">Hazards</div>
                  <div className="font-display text-sm font-extrabold text-[#FFB547]">
                    {activeCustomRoute.hazards?.length || 0}
                  </div>
                </div>
              </div>

              {/* Alternative Routes Selector (when multiple routes returned) */}
              {customRoutes.length > 1 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
                    Alternative Routes ({customRoutes.length})
                  </div>
                  <div className="space-y-1">
                    {customRoutes.map((r, idx) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onSelectCustomRouteIndex(idx)}
                        className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold cursor-pointer ${
                          idx === selectedCustomRouteIdx
                            ? 'border-[#C2F75B]/55 bg-[#303925] text-[#C2F75B]'
                            : 'border-[#393A3D] bg-[#232426] text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
                        }`}
                      >
                        <span className="truncate">{r.corridorCode}</span>
                        <span className="shrink-0 tabular-nums font-bold">
                          {r.totalLengthKm.toFixed(1)} km · {r.estimatedDurationMin} min
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Continuous Safety Zones */}
              {activeCustomRoute.continuousZones?.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
                    Continuous Safety Zones ({activeCustomRoute.segments.length} directional segments)
                  </div>
                  <div className="space-y-1">
                    {activeCustomRoute.continuousZones.map((z) => (
                      <div key={z.id} className="rounded-lg border border-[#393A3D] bg-[#232426] px-2 py-1 text-[10.5px]">
                        <div className="flex justify-between font-bold text-[#F5F5F3]">
                          <span className="truncate">{z.label}</span>
                          <span className="text-[#A1A5AC] tabular-nums">{z.rangeKm}</span>
                        </div>
                        <div className="text-[10px] text-[#A1A5AC]">{z.status}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Honest Route Coverage Limitation Disclosure */}
              {activeCustomRoute.coverageLimitation && (
                <div className="rounded-lg border border-[#FFB547]/45 bg-[#2E281C] px-2.5 py-2 text-[10.5px] leading-snug text-[#FFB547]">
                  <strong>Coverage notice:</strong> {activeCustomRoute.coverageLimitation}
                </div>
              )}

              {/* Start Navigation / Replay / Demo Drive Actions */}
              <div className="grid grid-cols-1 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onStartLiveGps();
                    onClose();
                  }}
                  className="st-interactive flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#C2F75B] py-2 font-display text-xs font-extrabold text-[#151A0E] hover:bg-[#D0FF79] cursor-pointer"
                >
                  <Radio className="h-3.5 w-3.5" />
                  <span>Start Live GPS Navigation</span>
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onStartDemoDrive();
                      onClose();
                    }}
                    className="st-interactive inline-flex items-center justify-center gap-1 rounded-xl border border-[#484A4E] bg-[#323336] py-1.5 text-[11px] font-bold text-[#F5F5F3] hover:bg-[#393A3D] cursor-pointer"
                  >
                    <Play className="h-3 w-3" />
                    <span>Demo Drive</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onStartReplay();
                      onClose();
                    }}
                    className="st-interactive inline-flex items-center justify-center gap-1 rounded-xl border border-[#38BDF8]/45 bg-[#232426] py-1.5 text-[11px] font-bold text-[#38BDF8] hover:bg-[#323336] cursor-pointer"
                  >
                    <History className="h-3 w-3" />
                    <span>Replay Mode</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onClearCustomRoute}
                  className="text-[10.5px] font-semibold text-[#A1A5AC] hover:text-[#F5F5F3] underline cursor-pointer"
                >
                  Switch back to assessed corridor ({bundle?.corridor?.code})
                </button>
              </div>
            </div>
          )}
        </form>
      ) : (
        /* Assessed Corridor Tab (Preserves existing corridor + direction + segment range controls) */
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
              Assessed Rural Corridors
            </div>
            <div className="grid grid-cols-1 gap-1.5">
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
                    className={`flex items-center justify-between rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#C2F75B]/55 bg-[#303925] text-[#C2F75B]'
                        : 'border-[#393A3D] bg-[#2B2C2F] text-[#F5F5F3] hover:bg-[#393A3D]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-display font-extrabold">{c.code}</div>
                      <div className="truncate text-[10px] text-[#A1A5AC]">
                        {c.name} · {c.lengthKm} km
                      </div>
                    </div>
                    {selected && <Check className="h-4 w-4 shrink-0 text-[#C2F75B]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
              Travel Direction
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDirection('forward');
                  setStartSegNum(null);
                  setEndSegNum(null);
                }}
                className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                  direction === 'forward'
                    ? 'border-[#C2F75B]/55 bg-[#303925] text-[#C2F75B]'
                    : 'border-[#393A3D] bg-[#2B2C2F] text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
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
                className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                  direction === 'reverse'
                    ? 'border-[#C2F75B]/55 bg-[#303925] text-[#C2F75B]'
                    : 'border-[#393A3D] bg-[#2B2C2F] text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
                }`}
              >
                {bundle?.corridor?.endLabel} → {bundle?.corridor?.startLabel}
              </button>
            </div>
          </div>

          {totalSegmentsCount > 4 && (
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
                  Source Segment
                </span>
                <select
                  value={startSegNum ?? (direction === 'forward' ? 1 : totalSegmentsCount)}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    const defEnd = direction === 'forward' ? totalSegmentsCount : 1;
                    setStartSegNum(val);
                    if (endSegNum === null) setEndSegNum(defEnd);
                  }}
                  className="w-full rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-2 py-1.5 text-[11px] font-semibold text-[#F5F5F3] outline-none"
                >
                  {(direction === 'forward' ? bundle.segments : [...bundle.segments].reverse()).map((s) => (
                    <option key={s.id} value={s.segmentNumber}>
                      Seg {s.segmentNumber}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
                  Destination Segment
                </span>
                <select
                  value={endSegNum ?? (direction === 'forward' ? totalSegmentsCount : 1)}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    const defStart = direction === 'forward' ? 1 : totalSegmentsCount;
                    setEndSegNum(val);
                    if (startSegNum === null) setStartSegNum(defStart);
                  }}
                  className="w-full rounded-lg border border-[#484A4E] bg-[#2B2C2F] px-2 py-1.5 text-[11px] font-semibold text-[#F5F5F3] outline-none"
                >
                  {(direction === 'forward' ? bundle.segments : [...bundle.segments].reverse()).map((s) => (
                    <option key={s.id} value={s.segmentNumber}>
                      Seg {s.segmentNumber}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="flex items-center gap-1.5 pt-2 border-t border-[#393A3D]">
            <button
              type="button"
              onClick={() => {
                onClearCustomRoute();
                onStartDemoDrive();
                onClose();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C2F75B] py-2 text-xs font-extrabold text-[#151A0E] shadow-sm hover:bg-[#D0FF79] transition-colors cursor-pointer"
            >
              <Navigation className="h-3.5 w-3.5" />
              <span>Start Demo Drive</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onViewOverview();
                onClose();
              }}
              className="rounded-xl border border-[#484A4E] bg-[#323336] px-3 py-2 text-xs font-bold text-[#E3E4E5] hover:bg-[#393A3D] transition-colors cursor-pointer"
            >
              Overview
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
