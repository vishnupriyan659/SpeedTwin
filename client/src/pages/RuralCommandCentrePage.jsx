import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Gauge,
  Compass,
  ShieldCheck,
  Signpost,
  Moon,
  Sun,
  CloudRain,
  Layers,
  Sparkles,
  RefreshCw,
  PlayCircle,
  ChevronRight,
  AlertTriangle
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { API_BASE, corridorApi, v9Api } from '../api/client.js';
import UnifiedSegmentDrawer from '../components/UnifiedSegmentDrawer.jsx';
import { DECISION_META, formatContextLabel } from '../utils/formatters.js';

const PRIMARY_PS1_LAYERS = [
  { id: 'speed', label: '1. Speed Management', icon: Gauge },
  { id: 'design', label: '2. Road Design', icon: Compass },
  { id: 'compliance', label: '3. Speed Compliance', icon: ShieldCheck },
  { id: 'signage', label: '4. Signage', icon: Signpost },
  { id: 'night', label: '5. Night Visibility', icon: Moon }
];

const GUIDED_DEMO_STEPS = [
  { step: 1, title: 'Villupuram Rural Network', to: '/', desc: 'NH-332 4-lane bypass vs Koliyanur–Valavanur settlement corridor' },
  { step: 2, title: 'Speed & Transition Zones', to: '/speed-intelligence', desc: '13/18 TomTom rural probes + high-to-low speed transitions' },
  { step: 3, title: 'RoadAudit & Simulator', to: '/roadaudit', desc: 'Curves, village gateways, geotagged survey & before/after design' },
  { step: 4, title: 'SpeedGuard Checkpoints', to: '/speedguard', desc: 'Virtual average-speed sections, patrol optimiser & IndexedDB offline' },
  { step: 5, title: 'SignAudit AI (TF.js CV)', to: '/signaudit', desc: 'COCO-SSD + OCR sign inspection, verification gate & gap audit' },
  { step: 6, title: 'NightSight & SSD Physics', to: '/nightsight', desc: 'Solar twilight, Open-Meteo weather, lighting & stopping distance' },
  { step: 7, title: 'MCKP Budget & Live Drive', to: '/scenarios', desc: '5-category budget optimisation, reports & advance warnings' }
];

function getSegmentStrokeColor(seg, activeLayer) {
  const qs = seg.quickSummary || {};
  const v9 = seg.v9Layers || {};

  if (activeLayer === 'speed') {
    const dec = qs.decisionClass;
    if (dec === 'PRIORITY_REVIEW') return '#EF4444';
    if (dec === 'VERIFY_FIRST') return '#F59E0B';
    if (dec === 'MONITOR') return '#10B981';
    return '#64748B'; // Neutral grey for CANNOT_ASSESS / unknown
  }

  if (activeLayer === 'design') {
    const score = v9.designRiskScore ?? 0;
    if (score >= 55) return '#EF4444';
    if (score >= 30) return '#F59E0B';
    if (score >= 12) return '#06B6D4';
    return '#10B981';
  }

  if (activeLayer === 'compliance') {
    // Neutral slate for insufficient data — NEVER show unobserved roads as safe green!
    if (v9.complianceState === 'RECURRING_SPEEDING') return '#EF4444';
    if (v9.complianceState === 'COMPLIANT') return '#10B981';
    return '#64748B';
  }

  if (activeLayer === 'signage') {
    const lbl = v9.signageAuditLabel;
    if (lbl === 'POSSIBLE_SIGNAGE_GAP') return '#EF4444';
    if (lbl === 'SIGN_CONDITION_REVIEW' || lbl === 'SIGN_NOT_OBSERVED') return '#F59E0B';
    if (lbl === 'SIGN_VERIFIED') return '#10B981';
    return '#64748B';
  }

  if (activeLayer === 'night') {
    const ns = v9.nightAttentionScore ?? 0;
    if (ns >= 55) return '#EF4444';
    if (ns >= 30) return '#F59E0B';
    if (v9.lightingStatus === 'LIGHTING_CONFIRMED') return '#10B981';
    return '#64748B';
  }

  return '#06B6D4';
}

export default function RuralCommandCentrePage() {
  const {
    activeCorridorId,
    selectedSegmentId,
    setSelectedSegmentId,
    fetchCorridors,
    setBusyMessage
  } = useAppStore();

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);

  const [mapReady, setMapReady] = useState(false);
  const [bundle, setBundle] = useState(null);
  const [ruralNet, setRuralNet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeLayer, setActiveLayer] = useState('speed');
  const [daylightScenario, setDaylightScenario] = useState('ACTUAL');
  const [decisionFilter, setDecisionFilter] = useState('ALL');
  const [showDemoGuide, setShowDemoGuide] = useState(false);

  const [overlays, setOverlays] = useState({
    regionalNetwork: true,
    transitionZones: true,
    signsAndPois: true,
    crashes: true,
    trafficTiles: false
  });

  const loadCommandCentre = async (corrId = activeCorridorId, scenario = daylightScenario) => {
    setLoading(true);
    try {
      const [cc, net] = await Promise.all([
        v9Api.commandCentre({ corridorId: corrId || undefined, daylightScenario: scenario }),
        ruralNet ? Promise.resolve(ruralNet) : v9Api.ruralNetwork().catch(() => null)
      ]);
      setBundle(cc);
      if (net && !ruralNet) setRuralNet(net);
    } catch {
      // handled via global error or empty state
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCommandCentre(activeCorridorId, daylightScenario);
  }, [activeCorridorId, daylightScenario]);

  // Initialize MapLibre GIS Canvas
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
            paint: { 'raster-brightness-max': 0.72, 'raster-saturation': -0.28, 'raster-contrast': 0.1 }
          }
        ]
      },
      center: [79.545, 11.926],
      zoom: 12.8
    });

    map.addControl(new maplibregl.NavigationControl(), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');

    map.on('load', () => {
      // Expanded 962-road Villupuram regional rural network (distinguishing April 2025 4-lane NH-332 vs village roads)
      map.addSource('villupuram-network', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'villupuram-network-line',
        type: 'line',
        source: 'villupuram-network',
        paint: {
          'line-color': [
            'match',
            ['get', 'alignmentRole'],
            'CURRENT_NH332_4LANE_BYPASS',
            '#22D3EE',
            'BYPASSED_OLD_HIGHWAY_SETTLEMENT',
            '#F59E0B',
            'RURAL_VILLAGE_CONNECTOR',
            '#94A3B8',
            '#475569'
          ],
          'line-width': [
            'match',
            ['get', 'alignmentRole'],
            'CURRENT_NH332_4LANE_BYPASS',
            3.2,
            'RURAL_VILLAGE_CONNECTOR',
            1.8,
            1.1
          ],
          'line-opacity': 0.55
        }
      });

      // Village Speed Transition Zones
      map.addSource('v9-transitions', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'v9-transitions-line',
        type: 'line',
        source: 'v9-transitions',
        paint: {
          'line-color': '#FBBF24',
          'line-width': 11,
          'line-opacity': 0.28
        }
      });

      // Primary 100m Segmented Corridor
      map.addSource('v9-segments', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'v9-segments-casing',
        type: 'line',
        source: 'v9-segments',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#020617',
          'line-width': ['case', ['==', ['get', 'isSelected'], true], 11, 7.5]
        }
      });
      map.addLayer({
        id: 'v9-segments-line',
        type: 'line',
        source: 'v9-segments',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'strokeColor'],
          'line-width': ['case', ['==', ['get', 'isSelected'], true], 7.5, 4.8],
          'line-opacity': 0.96
        }
      });

      // POIs, Traffic Signs & Historical Crashes
      map.addSource('v9-markers', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'v9-markers-circle',
        type: 'circle',
        source: 'v9-markers',
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#0B1220'
        }
      });

      map.on('mouseenter', 'v9-segments-line', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'v9-segments-line', () => (map.getCanvas().style.cursor = ''));
      map.on('click', 'v9-segments-line', (e) => {
        const feat = e.features?.[0];
        if (feat?.properties?.segmentId) {
          setSelectedSegmentId(feat.properties.segmentId);
        }
      });

      mapRef.current = map;
      setMapReady(true);
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Center map when corridor changes
  useEffect(() => {
    const map = mapRef.current;
    const b = bundle?.corridor?.bbox;
    if (!map || !mapReady || !Array.isArray(b) || b.length !== 4) return;
    map.fitBounds(
      [
        [b[0], b[1]],
        [b[2], b[3]]
      ],
      { padding: 55, duration: 700, maxZoom: 14.2 }
    );
  }, [bundle?.corridor?._id, mapReady]);

  // Optional TomTom Flow Tile overlay on rural highway
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const lid = 'v9-rural-traffic-tiles';
    const sid = 'v9-rural-traffic-src';
    if (map.getLayer(lid)) map.removeLayer(lid);
    if (map.getSource(sid)) map.removeSource(sid);
    if (overlays.trafficTiles) {
      map.addSource(sid, {
        type: 'raster',
        tiles: [`${API_BASE}/chennai/traffic-tile/relative0/{z}/{x}/{y}.png`],
        tileSize: 256
      });
      map.addLayer({ id: lid, type: 'raster', source: sid, paint: { 'raster-opacity': 0.78 } }, 'v9-segments-casing');
    }
  }, [overlays.trafficTiles, mapReady]);

  // Sync GeoJSON sources with active PS1 layer & overlay toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    // 1. Regional Villupuram 962-road network (only when viewing Villupuram corridor)
    const isVillupuram = String(bundle?.corridor?.slug || '').includes('nh332');
    const netFeatures =
      overlays.regionalNetwork && isVillupuram && ruralNet?.roads
        ? ruralNet.roads.map((r) => ({
            type: 'Feature',
            properties: {
              alignmentRole: r.alignmentRole,
              name: r.highwayName
            },
            geometry: r.geometry
          }))
        : [];
    map.getSource('villupuram-network')?.setData({ type: 'FeatureCollection', features: netFeatures });

    // 2. Segmented Corridor
    const segFeatures = (bundle?.segments || []).map((seg) => ({
      type: 'Feature',
      properties: {
        segmentId: String(seg._id),
        segmentCode: seg.segmentCode,
        isSelected: String(seg._id) === String(selectedSegmentId),
        strokeColor: getSegmentStrokeColor(seg, activeLayer)
      },
      geometry: seg.geometry
    }));
    map.getSource('v9-segments')?.setData({ type: 'FeatureCollection', features: segFeatures });

    // 3. Village Speed Transition Zones
    const tzFeatures = overlays.transitionZones
      ? (bundle?.transitionZones || []).map((tz) => ({
          type: 'Feature',
          properties: { code: tz.transitionCode },
          geometry: tz.geometry
        }))
      : [];
    map.getSource('v9-transitions')?.setData({ type: 'FeatureCollection', features: tzFeatures });

    // 4. Markers (Schools, Bus Stops, Signs, Historical Crashes)
    const markers = [];
    if (overlays.signsAndPois) {
      for (const sc of bundle?.poiOverlays?.schools || []) {
        if (!sc.coordinates) continue;
        markers.push({
          type: 'Feature',
          properties: { color: '#A855F7', radius: 6, label: sc.name },
          geometry: { type: 'Point', coordinates: sc.coordinates }
        });
      }
      for (const sgn of bundle?.observedSigns || []) {
        if (!sgn.location?.coordinates) continue;
        markers.push({
          type: 'Feature',
          properties: { color: '#06B6D4', radius: 7, label: sgn.signType },
          geometry: { type: 'Point', coordinates: sgn.location.coordinates }
        });
      }
    }
    if (overlays.crashes) {
      for (const cr of bundle?.historicalCrashes || []) {
        if (!cr.location?.coordinates) continue;
        markers.push({
          type: 'Feature',
          properties: { color: '#F43F5E', radius: 8, label: cr.crashCode },
          geometry: { type: 'Point', coordinates: cr.location.coordinates }
        });
      }
    }
    map.getSource('v9-markers')?.setData({ type: 'FeatureCollection', features: markers });
  }, [bundle, ruralNet, activeLayer, overlays, selectedSegmentId, mapReady]);

  const segments = bundle?.segments || [];
  const corridor = bundle?.corridor;
  const metrics = bundle?.summaryMetrics || {};
  const isSynth = corridor?.provenanceMode === 'SYNTHETIC_DEMO';

  const rankedSegments = useMemo(() => {
    return segments
      .filter((s) => decisionFilter === 'ALL' || s.quickSummary?.decisionClass === decisionFilter)
      .sort((a, b) => (b.quickSummary?.safetyPriorityScore ?? -1) - (a.quickSummary?.safetyPriorityScore ?? -1));
  }, [segments, decisionFilter]);

  const handleSyntheticToggle = async () => {
    if (!corridor) return;
    setBusyMessage(isSynth ? 'Clearing synthetic probes...' : 'Applying labelled SYNTHETIC demo speed probes...');
    try {
      await corridorApi.toggleSyntheticDemo(corridor._id, isSynth ? 'clear' : 'enable');
      await fetchCorridors(corridor._id);
      await loadCommandCentre(corridor._id, daylightScenario);
    } finally {
      setBusyMessage(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Command Centre Hero Banner */}
      <div className="rounded-xl border border-slate-800 bg-[#111C2E] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#F8FAFC]">
              VILLUPURAM RURAL ROAD SAFETY COMMAND CENTRE
            </h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
              PS1 RURAL PILOT · IIT MADRAS 2027
            </span>
            {bundle?.daylightContext?.isHypotheticalScenario && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/50">
                SCENARIO: {bundle.daylightContext.effectiveCondition}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Detect the Risk. Adapt the Speed. Prevent the Crash. —{' '}
            <span className="text-slate-200 font-medium">{corridor?.name || 'Loading rural network...'}</span>
            {ruralNet?.available && String(corridor?.slug || '').includes('nh332') && (
              <span className="text-cyan-300">
                {' '}
                · Regional Network: {ruralNet.totalMappedRoadsInBbox} OSM rural/highway links (April 2025 4-lane NH-332 vs bypassed Koliyanur–Valavanur settlement road)
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowDemoGuide((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/50 text-cyan-200 text-xs font-semibold flex items-center gap-1.5"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Guided 14-Step Demo</span>
          </button>
          <button
            type="button"
            onClick={handleSyntheticToggle}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition flex items-center gap-1 ${
              isSynth
                ? 'bg-purple-600/25 border-purple-400 text-purple-200'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-purple-400/50'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isSynth ? 'Clear Synthetic Probes' : 'Synthetic Speed Demo'}</span>
          </button>
          <button
            type="button"
            onClick={() => loadCommandCentre(corridor?._id, daylightScenario)}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white"
            title="Refresh Command Centre"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Collapsible Guided Demo Strip */}
      {showDemoGuide && (
        <div className="rounded-xl border border-cyan-500/35 bg-[#0B1220] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
          {GUIDED_DEMO_STEPS.map((st) => (
            <Link
              key={st.step}
              to={st.to}
              className="rounded-lg border border-slate-800 hover:border-cyan-500/50 bg-[#111C2E] p-2.5 flex flex-col justify-between transition"
            >
              <div>
                <div className="text-[10px] font-mono text-cyan-300">STAGE {st.step}</div>
                <div className="text-xs font-bold text-slate-100 mt-0.5">{st.title}</div>
                <p className="text-[10px] text-slate-400 mt-1 leading-snug">{st.desc}</p>
              </div>
              <div className="text-[10px] text-emerald-300 font-semibold mt-2 inline-flex items-center gap-0.5">
                <span>Open</span>
                <ChevronRight className="w-3 h-3" />
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Map-First Full-Screen GIS Canvas with Floating Overlays */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-9 relative rounded-xl border border-slate-800 overflow-hidden bg-slate-950 h-[560px] sm:h-[650px]">
          <div ref={mapContainerRef} className="w-full h-full" />

          {/* Non-Overlapping Responsive Top Map HUD (5 Primary PS1 Layers + Solar/Weather Controls) */}
          <div className="absolute top-3 left-3 right-3 z-10 pointer-events-none flex flex-wrap items-start justify-between gap-2">
            {/* 5 Primary PS1 Layer Switcher */}
            <div className="pointer-events-auto rounded-xl bg-[#0B1220]/95 backdrop-blur border border-slate-700/90 p-2 shadow-xl space-y-2">
              <div className="flex items-center gap-1 flex-wrap">
                {PRIMARY_PS1_LAYERS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveLayer(id)}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                      activeLayer === id
                        ? 'bg-cyan-600 text-white shadow'
                        : 'bg-slate-900/90 text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2.5 text-[10px] text-slate-300 flex-wrap px-1">
                <span className="text-slate-400 flex items-center gap-1">
                  <Layers className="w-3 h-3" /> Overlays:
                </span>
                {[
                  { key: 'regionalNetwork', label: 'Villupuram Rural Net' },
                  { key: 'transitionZones', label: `Transition Gateways (${metrics.transitionZonesCount ?? 0})` },
                  { key: 'signsAndPois', label: 'Schools & Signs' },
                  { key: 'crashes', label: `Crashes (${metrics.historicalCrashesCount ?? 0})` },
                  { key: 'trafficTiles', label: 'TomTom Flow Tiles' }
                ].map((ov) => (
                  <label key={ov.key} className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overlays[ov.key]}
                      onChange={(e) => setOverlays((p) => ({ ...p, [ov.key]: e.target.checked }))}
                    />
                    <span>{ov.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Solar Day/Night Scenario & Live Weather */}
            <div className="pointer-events-auto hidden sm:flex flex-col items-end gap-1.5 ml-auto">
              <div className="rounded-xl bg-[#0B1220]/95 backdrop-blur border border-slate-700/90 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px]">
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-slate-400">Lighting:</span>
                {['ACTUAL', 'DAYTIME', 'TWILIGHT', 'NIGHTTIME'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDaylightScenario(mode)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      daylightScenario === mode
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode === 'ACTUAL' ? `Actual (${bundle?.daylightContext?.actualCondition || 'SOLAR'})` : mode}
                  </button>
                ))}
              </div>

              <div className="rounded-lg bg-[#0B1220]/90 border border-slate-800 px-2.5 py-1 text-[10px] text-slate-300 flex items-center gap-2">
                <CloudRain className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  Open-Meteo: <strong>{bundle?.weather?.conditionLabel || 'Loading'}</strong>
                  {bundle?.weather?.temperatureC != null ? ` · ${bundle.weather.temperatureC}°C` : ''}
                  {' · '}Rural TomTom Coverage:{' '}
                  <strong>
                    {bundle?.ruralTrafficCoverage?.segmentsWithLiveCoverage ?? 0}/
                    {bundle?.ruralTrafficCoverage?.segmentsTested ?? 0} probes
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* Floating Bottom-Right Legend */}
          <div className="absolute bottom-9 left-3 z-10 hidden md:flex flex-wrap items-center gap-3 rounded-lg bg-[#0B1220]/95 border border-slate-700/90 px-3 py-1.5 text-[10px] text-slate-200 shadow-lg">
            <Dot color="#EF4444" label="Priority / High Risk" />
            <Dot color="#F59E0B" label="Verify First / Transition" />
            <Dot color="#10B981" label="Monitor / Confirmed" />
            <Dot color="#64748B" label="Insufficient Evidence (Not Assumed Safe)" />
            <Dot color="#22D3EE" label="April 2025 4-Lane NH-332" />
          </div>
        </div>

        {/* Right Floating Dock: Telemetry Indicators + Ranked Road Segments */}
        <div className="lg:col-span-3 rounded-xl border border-slate-800 bg-[#111C2E] p-3 flex flex-col h-[560px] sm:h-[650px]">
          <div className="grid grid-cols-2 gap-1.5 pb-3 border-b border-slate-800 text-[11px]">
            <MiniStat label="Pilot Length" value={`${metrics.totalLengthKm ?? '—'} km`} sub={`${metrics.segmentCount ?? 0} segments`} />
            <MiniStat label="Continuous Zones" value={metrics.continuousZonesCount ?? 0} sub={`${metrics.transitionZonesCount ?? 0} transitions`} />
            <MiniStat label="Curves / Junctions" value={`${metrics.sharpCurvesCount ?? 0} / ${metrics.junctionSegmentsCount ?? 0}`} sub="RoadAudit geometry" />
            <MiniStat label="Night Flagged" value={metrics.nightInspectionSegmentsCount ?? 0} sub={`Evidence ${metrics.evidenceCompletenessPct ?? 0}%`} />
          </div>

          <div className="pt-2.5 pb-2 flex items-center justify-between gap-1">
            <h2 className="text-xs font-bold text-slate-100">
              Ranked Road Segments ({rankedSegments.length})
            </h2>
            <select
              value={decisionFilter}
              onChange={(e) => setDecisionFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-slate-200"
            >
              <option value="ALL">All Decisions</option>
              <option value="PRIORITY_REVIEW">Priority Review</option>
              <option value="VERIFY_FIRST">Verify First</option>
              <option value="MONITOR">Monitor</option>
              <option value="CANNOT_ASSESS">Cannot Assess</option>
            </select>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
            {rankedSegments.map((seg) => {
              const dec = seg.quickSummary?.decisionClass || 'VERIFY_FIRST';
              const meta = DECISION_META[dec] || DECISION_META.VERIFY_FIRST;
              return (
                <button
                  key={seg._id}
                  type="button"
                  onClick={() => setSelectedSegmentId(seg._id)}
                  className={`w-full text-left rounded-lg border p-2 transition ${
                    String(selectedSegmentId) === String(seg._id)
                      ? 'border-cyan-400 bg-cyan-950/25'
                      : 'border-slate-800 bg-[#0B1220]/70 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold font-mono text-slate-100">
                      {seg.segmentCode}
                    </span>
                    <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${meta.bgClass}`}>
                      {meta.label}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 flex items-center justify-between">
                    <span>{formatContextLabel(seg.primaryContext)}</span>
                    <span className="font-mono text-slate-200">
                      Score {seg.quickSummary?.safetyPriorityScore ?? '—'} · {seg.benchmark?.candidateBenchmarkKmh ?? '—'} km/h
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Unified 5-Tab Segment Inspection Drawer */}
      <UnifiedSegmentDrawer
        segmentId={selectedSegmentId}
        daylightScenario={daylightScenario}
        onClose={() => setSelectedSegmentId(null)}
        onVerified={() => loadCommandCentre(corridor?._id, daylightScenario)}
      />
    </div>
  );
}

function MiniStat({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-[#0B1220] px-2.5 py-1.5">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="text-xs font-bold font-mono text-slate-100">{value}</div>
      <div className="text-[9px] text-slate-500">{sub}</div>
    </div>
  );
}

function Dot({ color, label }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: color }} />
      <span>{label}</span>
    </span>
  );
}
