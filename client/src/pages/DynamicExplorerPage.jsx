import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Compass, Search, LocateFixed, Route, ShieldCheck, AlertCircle } from 'lucide-react';
import { liveApi } from '../api/client.js';
import { useAppStore } from '../store/useAppStore.js';
import { DECISION_META, formatContextLabel, formatINR } from '../utils/formatters.js';

const QUICK_LOCATIONS = [
  { label: 'CIT Kundrathur (Field Test Area)', lat: 12.9718, lng: 80.0434 },
  { label: 'NH-332 Koliyanur–Valavanur', lat: 11.927, lng: 79.546 },
  { label: 'SH-58 Chengalpattu–Thirukazhukundram', lat: 12.665, lng: 80.015 },
  { label: 'Chennai Anna Salai', lat: 13.060, lng: 80.252 },
  { label: 'Madurai NH-44 Bypass', lat: 9.935, lng: 78.105 }
];

export default function DynamicExplorerPage() {
  const navigate = useNavigate();
  const { fetchCorridors, setBusyMessage } = useAppStore();

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const roadsRef = useRef([]);
  const osmFeaturesRef = useRef({});
  const retrievedAtRef = useRef(null);

  const [mapReady, setMapReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [latInput, setLatInput] = useState('11.9270');
  const [lngInput, setLngInput] = useState('79.5460');
  const [scanRadius, setScanRadius] = useState(900);
  const [bundleMeta, setBundleMeta] = useState(null);
  const [roads, setRoads] = useState([]);
  const [selectedRoadAssessment, setSelectedRoadAssessment] = useState(null);
  const [loadingRoad, setLoadingRoad] = useState(false);

  // Custom Corridor Builder state
  const [corridorMode, setCorridorMode] = useState(false);
  const [startCoord, setStartCoord] = useState(null);
  const [endCoord, setEndCoord] = useState(null);
  const [corridorName, setCorridorName] = useState('Custom Tamil Nadu Highway Stretch');
  const [corridorError, setCorridorError] = useState(null);

  // Field-verified speed limit quick form
  const [verifiedLimitVal, setVerifiedLimitVal] = useState('');
  const [verifiedLimitDir, setVerifiedLimitDir] = useState('BOTH');
  const [verifiedLimitNote, setVerifiedLimitNote] = useState('');

  const corridorModeRef = useRef(false);
  corridorModeRef.current = corridorMode;
  const startCoordRef = useRef(null);
  startCoordRef.current = startCoord;

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors (ODbL 1.0)'
          }
        },
        layers: [
          {
            id: 'osm-base',
            type: 'raster',
            source: 'osm',
            paint: { 'raster-brightness-max': 0.72, 'raster-saturation': -0.3 }
          }
        ]
      },
      center: [79.546, 11.927],
      zoom: 14
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    map.on('load', () => {
      map.addSource('explorer-roads', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });

      map.addLayer({
        id: 'explorer-roads-line',
        type: 'line',
        source: 'explorer-roads',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'match',
            ['get', 'roadClassification'],
            'trunk',
            '#f59e0b',
            'primary',
            '#10b981',
            'secondary',
            '#06b6d4',
            '#64748b'
          ],
          'line-width': ['case', ['==', ['get', 'isSelected'], true], 7, 4],
          'line-opacity': 0.9
        }
      });

      map.on('mouseenter', 'explorer-roads-line', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'explorer-roads-line', () => {
        map.getCanvas().style.cursor = '';
      });

      map.on('click', async (e) => {
        if (corridorModeRef.current) {
          const clicked = [Number(e.lngLat.lng.toFixed(5)), Number(e.lngLat.lat.toFixed(5))];
          if (!startCoordRef.current) {
            setStartCoord(clicked);
          } else {
            setEndCoord(clicked);
          }
          return;
        }

        const features = map.queryRenderedFeatures(e.point, { layers: ['explorer-roads-line'] });
        const f = features?.[0];
        if (!f) return;
        const rk = f.properties.roadKey;
        const matchedRoad = roadsRef.current.find((r) => r.roadKey === rk);
        if (matchedRoad) {
          await inspectRoad(matchedRoad);
        }
      });

      setMapReady(true);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  const inspectRoad = async (roadCandidate) => {
    setLoadingRoad(true);
    try {
      const res = await liveApi.assessRoad({
        road: roadCandidate,
        osmFeatures: osmFeaturesRef.current,
        osmRetrievedAt: retrievedAtRef.current
      });
      setSelectedRoadAssessment(res.assessment);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setLoadingRoad(false);
    }
  };

  const scanLocation = async (lat, lng) => {
    setBusyMessage('Scanning OpenStreetMap roads & nearby contextual POIs...');
    setLatInput(String(lat));
    setLngInput(String(lng));
    try {
      const res = await liveApi.nearbyRoads(lat, lng, scanRadius);
      roadsRef.current = res.roads || [];
      osmFeaturesRef.current = res.osmFeatures || {};
      retrievedAtRef.current = res.retrievedAt;
      setRoads(res.roads || []);
      setBundleMeta({
        provenanceMode: res.provenanceMode,
        cacheHit: res.cacheHit,
        retrievedAt: res.retrievedAt,
        fallbackWarning: res.fallbackWarning || res.error || null
      });
      mapRef.current?.easeTo({ center: [lng, lat], zoom: 14.3, duration: 600 });
      if (res.roads?.length > 0) {
        await inspectRoad(res.roads[0]);
      } else {
        setSelectedRoadAssessment(null);
      }
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setBusyMessage(null);
    }
  };

  useEffect(() => {
    if (mapReady) {
      scanLocation(11.927, 79.546);
    }
  }, [mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const selKey = selectedRoadAssessment?.roadKey;
    map.getSource('explorer-roads')?.setData({
      type: 'FeatureCollection',
      features: roads.map((r) => ({
        type: 'Feature',
        geometry: r.geometry,
        properties: {
          roadKey: r.roadKey,
          roadClassification: r.roadClassification,
          isSelected: selKey != null && r.roadKey === selKey
        }
      }))
    });
  }, [roads, selectedRoadAssessment?.roadKey, mapReady]);

  const handlePlaceSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          searchQuery.trim()
        )}`
      );
      const data = await res.json();
      if (!data?.length) {
        alert('Location not found in OpenStreetMap Nominatim. Try entering latitude/longitude directly.');
        return;
      }
      await scanLocation(Number(data[0].lat), Number(data[0].lon));
    } catch {
      alert('Nominatim geocoding temporarily unavailable; please enter latitude/longitude or use Quick Jumps.');
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      alert('Geolocation is unavailable on this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => scanLocation(pos.coords.latitude, pos.coords.longitude),
      (err) => alert(`Location permission/read failed: ${err.message}`),
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const handleCreateCustomCorridor = async () => {
    if (!startCoord || !endCoord) return;
    setCorridorError(null);
    setBusyMessage('Validating OSM road connectivity & running 18-stage corridor pipeline...');
    try {
      const res = await liveApi.createCustomCorridor({
        name: corridorName,
        startCoord,
        endCoord
      });
      await fetchCorridors(res.corridor._id);
      navigate('/');
    } catch (err) {
      setCorridorError(err.response?.data?.error || err.message);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSaveFieldSpeedLimit = async (e) => {
    e.preventDefault();
    if (!selectedRoadAssessment || !verifiedLimitVal) return;
    try {
      await liveApi.upsertSpeedLimit({
        roadKey: selectedRoadAssessment.roadKey,
        maxspeedKmh: Number(verifiedLimitVal),
        direction: verifiedLimitDir,
        provenanceClass: 'FIELD_VERIFIED_LIMIT',
        sourceTag:
          verifiedLimitNote.trim() || 'Dynamic Road Explorer Field Sign Verification'
      });
      setVerifiedLimitVal('');
      setVerifiedLimitNote('');
      const matchedRoad = roadsRef.current.find((r) => r.roadKey === selectedRoadAssessment.roadKey);
      if (matchedRoad) await inspectRoad(matchedRoad);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Explorer Control Header */}
      <div className="rounded-xl bg-[#0B1220] border border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-slate-50 flex items-center gap-2">
              <Compass className="w-4 h-4 text-cyan-400" />
              Dynamic Road Explorer &amp; Custom Corridor Builder
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Search any location, click any mapped OSM road to inspect speed limits &amp; risk, or
              generate a connectivity-validated 100m custom corridor.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleUseMyLocation}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600/20 border border-cyan-500/40 text-cyan-200 text-xs font-semibold hover:bg-cyan-600/35"
            >
              <LocateFixed className="w-3.5 h-3.5" /> Current Location
            </button>
            <button
              onClick={() => {
                setCorridorMode((v) => !v);
                setStartCoord(null);
                setEndCoord(null);
                setCorridorError(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                corridorMode
                  ? 'bg-emerald-600 border-emerald-500 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-200'
              }`}
            >
              <Route className="w-3.5 h-3.5" />
              {corridorMode ? 'Exit Corridor Picker' : 'Custom Corridor Builder'}
            </button>
          </div>
        </div>

        {/* Search + Lat/Lng + Quick Jumps */}
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handlePlaceSearch} className="flex items-center gap-1.5 flex-1 min-w-[220px]">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search city, town, or highway in India (Nominatim)..."
              className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-100 flex items-center gap-1"
            >
              <Search className="w-3.5 h-3.5" /> Search
            </button>
          </form>

          <div className="flex items-center gap-1.5 text-xs">
            <input
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              aria-label="Latitude"
              className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 font-mono text-xs"
            />
            <input
              value={lngInput}
              onChange={(e) => setLngInput(e.target.value)}
              aria-label="Longitude"
              className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 font-mono text-xs"
            />
            <button
              onClick={() => scanLocation(Number(latInput), Number(lngInput))}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              Scan Area
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-slate-400">Quick Jumps:</span>
          {QUICK_LOCATIONS.map((q) => (
            <button
              key={q.label}
              onClick={() => scanLocation(q.lat, q.lng)}
              className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-slate-300"
            >
              {q.label}
            </button>
          ))}
        </div>

        {/* Custom Corridor Picker Strip */}
        {corridorMode && (
          <div className="rounded-lg bg-emerald-950/30 border border-emerald-500/40 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-emerald-300">
                Click Start Point, then End Point on the Map (validates real OSM road connectivity)
              </div>
              <div className="text-[11px] font-mono text-slate-300">
                Start: {startCoord ? startCoord.join(', ') : 'Click map'} · End:{' '}
                {endCoord ? endCoord.join(', ') : 'Click map'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={corridorName}
                onChange={(e) => setCorridorName(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-xs w-56"
              />
              <button
                disabled={!startCoord || !endCoord}
                onClick={handleCreateCustomCorridor}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-40"
              >
                Build &amp; Analyse Corridor
              </button>
            </div>
            {corridorError && <div className="w-full text-red-300 text-xs">{corridorError}</div>}
          </div>
        )}
      </div>

      {/* Main Split: Interactive Map + Dynamic Road Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-2">
          <div className="relative w-full h-[520px] rounded-xl overflow-hidden border border-slate-800">
            <div ref={mapContainerRef} className="w-full h-full" />
            {bundleMeta && (
              <div className="absolute top-3 left-3 bg-slate-950/90 border border-slate-800 rounded-lg px-3 py-1.5 text-[11px] text-slate-300">
                {roads.length} mapped roads · {bundleMeta.provenanceMode}
                {bundleMeta.cacheHit ? ' (Cached)' : ''}
              </div>
            )}
          </div>
          {bundleMeta?.fallbackWarning && (
            <div className="rounded-lg bg-amber-950/40 border border-amber-500/40 px-3 py-2 text-xs text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{bundleMeta.fallbackWarning}</span>
            </div>
          )}
        </div>

        {/* Dynamic Road Inspector (Section 20) */}
        <div className="lg:col-span-5 rounded-xl bg-[#0B1220] border border-slate-800 p-4 h-[520px] overflow-y-auto space-y-3">
          {loadingRoad ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Assessing selected OpenStreetMap road...
            </div>
          ) : !selectedRoadAssessment ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Click any mapped road line on the map to inspect its posted speed limit, safe-speed
              benchmark, context, risk, and verification needs.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-100">
                    {selectedRoadAssessment.highwayName}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {selectedRoadAssessment.highwayRef || selectedRoadAssessment.roadKey} ·{' '}
                    {selectedRoadAssessment.indiaClass} · {selectedRoadAssessment.lengthMetres}m
                  </p>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                    DECISION_META[selectedRoadAssessment.quickSummary?.decisionClass]?.bgClass ||
                    'bg-slate-800 text-slate-300'
                  }`}
                >
                  {selectedRoadAssessment.quickSummary?.decisionClass}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">Recorded Posted Limit</div>
                  <div className="font-mono font-bold text-base text-slate-100 mt-0.5">
                    {selectedRoadAssessment.postedSpeedLimit?.maxspeedKmh != null
                      ? `${selectedRoadAssessment.postedSpeedLimit.maxspeedKmh} km/h`
                      : 'UNKNOWN'}
                  </div>
                  <div className="text-[10px] text-amber-300 font-mono">
                    {selectedRoadAssessment.postedSpeedLimit?.provenanceClass}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-900 border border-emerald-500/30 p-2.5">
                  <div className="text-[10px] text-emerald-300">Safe-Speed Benchmark</div>
                  <div className="font-mono font-bold text-base text-emerald-300 mt-0.5">
                    {selectedRoadAssessment.benchmark?.candidateBenchmarkKmh ?? '—'} km/h
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Comp: {Math.round((selectedRoadAssessment.quickSummary?.evidenceCompleteness || 0) * 100)}%
                  </div>
                </div>
              </div>

              {/* Context & Uncertainty */}
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-3 text-xs space-y-1.5">
                <div className="font-semibold text-slate-200">
                  Context: {formatContextLabel(selectedRoadAssessment.primaryContext)}
                </div>
                <div className="text-[11px] text-slate-400">
                  VRU Risk: <strong>{selectedRoadAssessment.quickSummary?.vruRisk}</strong> · Open-Hwy Risk:{' '}
                  <strong>{selectedRoadAssessment.quickSummary?.openHighwayRisk}</strong> · Priority Score:{' '}
                  <strong>{selectedRoadAssessment.quickSummary?.safetyPriorityScore ?? 'N/A'}</strong>{' '}
                  (P10–90: {selectedRoadAssessment.quickSummary?.uncertaintyLower}–
                  {selectedRoadAssessment.quickSummary?.uncertaintyUpper})
                </div>
                <div className="text-[11px] text-slate-300">
                  {selectedRoadAssessment.quickSummary?.explanation}
                </div>
              </div>

              {/* Operating Speed Statistics if genuine journeys exist */}
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-3 text-xs space-y-1">
                <div className="font-semibold text-slate-200">Observed Operating Speed Status</div>
                {selectedRoadAssessment.operatingSpeedStatistics ? (
                  <div className="text-[11px] text-cyan-200">
                    Mean {selectedRoadAssessment.operatingSpeedStatistics.meanKmh} km/h · V85{' '}
                    {selectedRoadAssessment.operatingSpeedStatistics.v85Kmh} km/h (
                    {selectedRoadAssessment.operatingSpeedStatistics.sampleCount} pts across{' '}
                    {selectedRoadAssessment.operatingSpeedStatistics.distinctJourneyCount} journey(s))
                    <div className="text-slate-400 mt-0.5">
                      {selectedRoadAssessment.operatingSpeedStatistics.representationNote}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400">
                    No genuine observed operating-speed telemetry recorded on this road yet.
                  </div>
                )}
              </div>

              {/* Submit Field-Verified Posted Speed Limit */}
              <form
                onSubmit={handleSaveFieldSpeedLimit}
                className="rounded-lg bg-slate-900 border border-slate-800 p-3 space-y-2 text-xs"
              >
                <div className="text-[11px] font-semibold text-slate-300">
                  Submit Field-Verified Roadside Sign (Passenger / Stationary Only)
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={15}
                    max={130}
                    value={verifiedLimitVal}
                    onChange={(e) => setVerifiedLimitVal(e.target.value)}
                    placeholder="Sign km/h"
                    className="w-24 bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-xs font-mono"
                  />
                  <select
                    value={verifiedLimitDir}
                    onChange={(e) => setVerifiedLimitDir(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-300"
                  >
                    <option value="BOTH">Both Dir</option>
                    <option value="FORWARD">Forward</option>
                    <option value="BACKWARD">Backward</option>
                  </select>
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 ml-auto"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Verify Sign
                  </button>
                </div>
                <input
                  value={verifiedLimitNote}
                  onChange={(e) => setVerifiedLimitNote(e.target.value)}
                  placeholder="Sign location note (no personal info, e.g., CIT Kundrathur gate sign)"
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-[11px]"
                />
              </form>

              {/* Candidate Interventions */}
              {selectedRoadAssessment.recommendedInterventions?.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-200">
                    Candidate Interventions
                  </div>
                  {selectedRoadAssessment.recommendedInterventions.map((t) => (
                    <div
                      key={t.treatmentId}
                      className="rounded-lg bg-slate-900 border border-slate-800 p-2.5 text-[11px] flex justify-between gap-2"
                    >
                      <span className="text-slate-200">{t.name}</span>
                      <span className="font-mono text-emerald-300 shrink-0">
                        {formatINR(t.estimatedCostINR)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
