import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  Legend
} from 'recharts';
import {
  Moon,
  Sun,
  Sunrise,
  CloudRain,
  Eye,
  Gauge,
  AlertTriangle,
  Lightbulb,
  RefreshCw,
  CheckCircle2
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { v9Api } from '../api/client.js';

const LIGHTING_META = {
  LIGHTING_CONFIRMED: {
    label: 'Lighting Confirmed',
    color: '#10B981',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
  },
  UNLIT_CONFIRMED: {
    label: 'Unlit Confirmed',
    color: '#EF4444',
    badge: 'bg-red-500/15 text-red-300 border-red-500/40'
  },
  LIGHTING_REQUIRES_INSPECTION: {
    label: 'High-Conflict · Inspect Lighting',
    color: '#F59E0B',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/40'
  },
  LIGHTING_UNKNOWN: {
    label: 'Lighting Unknown (Unmapped)',
    color: '#64748B',
    badge: 'bg-slate-800 text-slate-300 border-slate-700'
  }
};

export default function NightSightPage() {
  const { activeCorridorId, mapBundle } = useAppStore();
  const [daylightScenario, setDaylightScenario] = useState('NIGHTTIME');
  const [contextData, setContextData] = useState(null);
  const [bundle, setBundle] = useState(null);
  const [selectedSegCode, setSelectedSegCode] = useState(null);
  const [selectedUnified, setSelectedUnified] = useState(null);
  const [loading, setLoading] = useState(false);

  // Stopping Sight Distance (SSD) Engineering Calculator State
  const [ssdInput, setSsdInput] = useState({
    speedKmh: 75,
    reactionTimeSec: 2.5,
    surfaceCondition: 'DRY_ASPHALT',
    verifiedAvailableSightDistanceM: '',
    isHypotheticalSightInput: true
  });
  const [ssdResult, setSsdResult] = useState(null);

  // Road Marking Inspection State
  const [markingForm, setMarkingForm] = useState({
    segmentId: '',
    lightingContext: 'NIGHTTIME',
    centreLineVisibility: 'FADED',
    edgeLineVisibility: 'MISSING',
    reflectiveRoadStuds: 'NONE_OBSERVED',
    notes: ''
  });
  const [markingPhoto, setMarkingPhoto] = useState(null);
  const [markingSavedMsg, setMarkingSavedMsg] = useState('');

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);

  const loadNightSightBundle = async () => {
    setLoading(true);
    try {
      const coords = mapBundle?.segments?.[0]?.centroid?.coordinates || [79.546, 11.926];
      const [ctxRes, ccRes] = await Promise.all([
        v9Api.nightSightContext({
          lat: coords[1],
          lng: coords[0],
          corridorId: activeCorridorId || undefined
        }),
        v9Api.commandCentre({
          corridorId: activeCorridorId || undefined,
          daylightScenario
        })
      ]);
      setContextData(ctxRes);
      setBundle(ccRes);
      if (ccRes.segments?.length > 0 && !selectedSegCode) {
        const topNight =
          [...ccRes.segments].sort(
            (a, b) => (b.v9Layers?.nightAttentionScore || 0) - (a.v9Layers?.nightAttentionScore || 0)
          )[0] || ccRes.segments[0];
        setSelectedSegCode(topNight.segmentCode);
        setMarkingForm((prev) => ({ ...prev, segmentId: topNight._id }));
      }
    } catch (err) {
      console.error('NightSight load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNightSightBundle();
  }, [activeCorridorId, daylightScenario]);

  // Run SSD calculation whenever inputs change
  useEffect(() => {
    let active = true;
    const payload = {
      speedKmh: Number(ssdInput.speedKmh),
      reactionTimeSec: Number(ssdInput.reactionTimeSec),
      surfaceCondition: ssdInput.surfaceCondition,
      verifiedAvailableSightDistanceM:
        ssdInput.verifiedAvailableSightDistanceM !== ''
          ? Number(ssdInput.verifiedAvailableSightDistanceM)
          : null,
      isHypotheticalSightInput: Boolean(ssdInput.isHypotheticalSightInput)
    };
    v9Api
      .stoppingDistance(payload)
      .then((res) => {
        if (active) setSsdResult(res.stoppingDistance);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ssdInput]);

  // Load selected segment detail
  const segments = bundle?.segments || mapBundle?.segments || [];
  const selectedSeg = useMemo(
    () => segments.find((s) => s.segmentCode === selectedSegCode) || segments[0] || null,
    [segments, selectedSegCode]
  );

  useEffect(() => {
    if (!selectedSeg?._id) return;
    let active = true;
    v9Api
      .unifiedSegment(selectedSeg._id, { daylightScenario, probeTraffic: 'false' })
      .then((res) => {
        if (active) setSelectedUnified(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedSeg?._id, daylightScenario]);

  // Initialize MapLibre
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
            paint: { 'raster-brightness-max': 0.55, 'raster-saturation': -0.35, 'raster-contrast': 0.15 }
          }
        ]
      },
      center: [79.546, 11.926],
      zoom: 12.9
    });
    map.addControl(new maplibregl.NavigationControl(), 'bottom-right');

    map.on('load', () => {
      map.addSource('night-segments', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'night-segments-line',
        type: 'line',
        source: 'night-segments',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['==', ['get', 'isSelected'], true], 8, 5.2],
          'line-opacity': 0.95
        }
      });

      map.on('click', 'night-segments-line', (e) => {
        const code = e.features?.[0]?.properties?.segmentCode;
        if (code) setSelectedSegCode(code);
      });
      map.on('mouseenter', 'night-segments-line', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'night-segments-line', () => (map.getCanvas().style.cursor = ''));
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const features = segments
      .filter((s) => s.geometry?.coordinates)
      .map((s) => {
        const ns = s.v9Layers?.nightAttentionScore ?? 0;
        const ls = s.v9Layers?.lightingStatus || 'LIGHTING_UNKNOWN';
        const color =
          ns >= 55
            ? '#EF4444'
            : ns >= 30
              ? '#F59E0B'
              : ls === 'LIGHTING_CONFIRMED'
                ? '#10B981'
                : '#64748B';
        return {
          type: 'Feature',
          geometry: s.geometry,
          properties: {
            segmentCode: s.segmentCode,
            color,
            isSelected: s.segmentCode === selectedSeg?.segmentCode
          }
        };
      });

    map.getSource('night-segments')?.setData({
      type: 'FeatureCollection',
      features
    });
  }, [segments, selectedSeg?.segmentCode]);

  const lightingCounts = useMemo(() => {
    const counts = {
      LIGHTING_CONFIRMED: 0,
      UNLIT_CONFIRMED: 0,
      LIGHTING_REQUIRES_INSPECTION: 0,
      LIGHTING_UNKNOWN: 0
    };
    for (const s of segments) {
      const k = s.v9Layers?.lightingStatus || 'LIGHTING_UNKNOWN';
      counts[k] = (counts[k] || 0) + 1;
    }
    return counts;
  }, [segments]);

  const handleMarkingSubmit = async (e) => {
    e.preventDefault();
    if (!markingForm.segmentId) return;
    try {
      const fd = new FormData();
      fd.append('segmentId', markingForm.segmentId);
      fd.append('lightingContext', markingForm.lightingContext);
      fd.append('centreLineVisibility', markingForm.centreLineVisibility);
      fd.append('edgeLineVisibility', markingForm.edgeLineVisibility);
      fd.append('reflectiveRoadStuds', markingForm.reflectiveRoadStuds);
      fd.append('notes', markingForm.notes);
      if (markingPhoto) fd.append('image', markingPhoto);

      const res = await v9Api.submitMarkings(fd, true);
      setMarkingSavedMsg(
        `Saved road marking inspection (${res.markingObservation?.overallCondition}) for ${res.markingObservation?.segmentCode}.`
      );
      setMarkingPhoto(null);
      await loadNightSightBundle();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  const ssdChartData = useMemo(() => {
    if (!ssdResult) return [];
    return [
      {
        name: `${ssdResult.assumptions.speedKmh} km/h`,
        ReactionDistanceM: ssdResult.reactionDistanceM,
        BrakingDistanceM: ssdResult.brakingDistanceM
      }
    ];
  }, [ssdResult]);

  const solar = contextData?.solar;
  const weather = contextData?.weather;
  const nightDetail = selectedUnified?.tabs?.nightVisibility;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-[#111C2E] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/40">
              PS1 FOCUS AREA 5 · MODULE 5
            </span>
            <h1 className="text-lg font-bold text-slate-50 flex items-center gap-2">
              <Moon className="w-5 h-5 text-cyan-400" />
              NightSight — Rural Night Visibility, Solar Twilight, Weather &amp; Stopping Sight Distance
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Multi-factor nighttime risk screening (curves, unlit junctions, village transitions, delineation &amp; wet
            pavement) — without applying any artificial blanket nighttime multiplier.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs">
            {['ACTUAL', 'DAYTIME', 'TWILIGHT', 'NIGHTTIME'].map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDaylightScenario(mode)}
                className={`px-2.5 py-1 rounded-md font-medium transition ${
                  daylightScenario === mode
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={loadNightSightBundle}
            disabled={loading}
            className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-cyan-500/60"
            title="Refresh Solar & Open-Meteo Feed"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Solar + Open-Meteo Weather + Lighting Provenance Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Solar Card */}
        <div className="bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Sunrise className="w-4 h-4" />
              NOAA Solar Declination Calculator
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
              Actual: {solar?.actualCondition || '—'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs bg-slate-950/70 p-2.5 rounded-lg border border-slate-800">
            <div>
              <span className="text-slate-400">Civil Dawn:</span>{' '}
              <strong className="text-slate-100">{solar?.civilDawnLocal || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-400">Sunrise:</span>{' '}
              <strong className="text-amber-300">{solar?.sunriseLocal || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-400">Sunset:</span>{' '}
              <strong className="text-amber-300">{solar?.sunsetLocal || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-400">Civil Dusk:</span>{' '}
              <strong className="text-slate-100">{solar?.civilDuskLocal || '—'}</strong>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            Solar elevation: <strong>{solar?.solarElevationDeg ?? '—'}°</strong> at ({solar?.latitude?.toFixed(3)}°N,{' '}
            {solar?.longitude?.toFixed(3)}°E · IST).
          </p>
        </div>

        {/* Open-Meteo Weather Card */}
        <div className="bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
              <CloudRain className="w-4 h-4" />
              Live Rural Weather (Open-Meteo CC-BY 4.0)
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-emerald-300">
              {weather?.available ? 'CURRENT_OBSERVATION' : 'WEATHER_UNAVAILABLE'}
            </span>
          </div>
          {weather?.available ? (
            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-950/70 p-2.5 rounded-lg border border-slate-800">
              <div>
                <span className="text-slate-400">Condition:</span>{' '}
                <strong className="text-slate-100">{weather.conditionLabel}</strong>
              </div>
              <div>
                <span className="text-slate-400">Temp / Wind:</span>{' '}
                <strong className="text-slate-100">
                  {weather.temperatureC ?? '—'}°C · {weather.windSpeedKmh ?? '—'} km/h
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Rain / Fog:</span>{' '}
                <strong className="text-slate-100">
                  {weather.rainMm ?? 0} mm · {weather.fogIndicator ? 'FOG' : 'No Fog'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Atm. Vis:</span>{' '}
                <strong className="text-slate-100">
                  {weather.atmosphericVisibilityMetres != null
                    ? `${(weather.atmosphericVisibilityMetres / 1000).toFixed(1)} km`
                    : 'Unknown'}
                </strong>
              </div>
            </div>
          ) : (
            <div className="text-xs text-amber-300 bg-slate-950/70 p-2.5 rounded-lg border border-slate-800">
              Weather API offline — zero rainfall or fog values fabricated.
            </div>
          )}
          <p className="text-[10.5px] text-slate-400">
            <strong>Caveat:</strong> Atmospheric meteorological visibility ≠ roadway geometric Stopping Sight Distance
            (SSD).
          </p>
        </div>

        {/* Lighting Evidence Distribution */}
        <div className="bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-2">
          <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
            <Lightbulb className="w-4 h-4" />
            Streetlight Evidence Honesty ({segments.length} segments)
          </span>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {Object.entries(LIGHTING_META).map(([k, meta]) => (
              <div key={k} className="bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] text-slate-400 truncate">{meta.label}</span>
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                </div>
                <div className="text-base font-bold text-slate-100">{lightingCounts[k] ?? 0}</div>
              </div>
            ))}
          </div>
          <p className="text-[10.5px] text-slate-400">
            Missing OSM <code className="text-slate-200">lit=*</code> tag is classified as{' '}
            <code className="text-slate-200">LIGHTING_UNKNOWN</code> — never assumed unlit.
          </p>
        </div>
      </div>

      {/* Middle: Night Visibility Map + Selected Segment Causal Night Screening */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-[#111C2E] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-100">
              Corridor Night Attention &amp; Illumination Screening Map (Scenario: {daylightScenario})
            </span>
            <span className="text-slate-400">Click any segment to inspect causal night risk</span>
          </div>
          <div ref={mapContainerRef} className="h-[360px] w-full" />
        </div>

        <div className="lg:col-span-5 bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Segment NightSight Diagnosis: <span className="text-cyan-300 font-mono">{selectedSeg?.segmentCode}</span>
            </h2>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300">
              Night Attention: {nightDetail?.nightAttentionScore ?? selectedSeg?.v9Layers?.nightAttentionScore ?? 0}/100
            </span>
          </div>

          <div className="text-xs bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div>
              <span className="text-slate-400">Lighting Status:</span>{' '}
              <strong className="text-slate-100">{nightDetail?.lightingStatus || 'LIGHTING_UNKNOWN'}</strong>
            </div>
            <div className="text-[11px] text-slate-400">{nightDetail?.lightingSource}</div>
            <div>
              <span className="text-slate-400">Road Marking Condition:</span>{' '}
              <strong className="text-slate-100">{nightDetail?.markingStatus || 'UNKNOWN'}</strong>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-300">Multi-Factor Nighttime Conflict Drivers:</div>
            {(nightDetail?.nightRiskFactors || []).length === 0 ? (
              <p className="text-xs text-slate-400 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">
                Open tangent segment without sharp curvature, unlit junction, or village pedestrian conflict — zero
                artificial nighttime inflation applied.
              </p>
            ) : (
              <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">
                {nightDetail.nightRiskFactors.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-emerald-300">
              Candidate Passive &amp; Active Visibility Treatments (Gujarat Rural Study / IRC:67 / IRC:35):
            </div>
            {(nightDetail?.candidateVisibilityInterventions || []).length === 0 ? (
              <p className="text-xs text-slate-400">Routine delineation maintenance only.</p>
            ) : (
              <ul className="space-y-1 text-xs text-emerald-200 list-disc list-inside bg-emerald-950/20 p-2.5 rounded-lg border border-emerald-500/20">
                {nightDetail.candidateVisibilityInterventions.map((iv, i) => (
                  <li key={i}>{iv}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Bottom: Interactive Engineering Stopping-Distance Calculator + Road Marking Visual Survey */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Stopping Sight Distance (SSD) Physics Calculator */}
        <div className="lg:col-span-7 bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Gauge className="w-4 h-4 text-cyan-400" />
              Interactive Stopping Sight Distance (SSD) Engineering Calculator
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40">
              v = V/3.6 · d = v·t_r + v²/(2·g·f)
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-slate-300 mb-1">Speed V ({ssdInput.speedKmh} km/h)</label>
              <input
                aria-label="SSD Approach Speed"
                type="range"
                min="20"
                max="120"
                step="5"
                value={ssdInput.speedKmh}
                onChange={(e) => setSsdInput({ ...ssdInput, speedKmh: Number(e.target.value) })}
                className="w-full accent-cyan-500"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Reaction t_r ({ssdInput.reactionTimeSec} s)</label>
              <select
                aria-label="Perception Reaction Time"
                value={ssdInput.reactionTimeSec}
                onChange={(e) => setSsdInput({ ...ssdInput, reactionTimeSec: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
              >
                <option value={1.5}>1.5 s (Alert urban)</option>
                <option value={2.0}>2.0 s (Standard)</option>
                <option value={2.5}>2.5 s (IRC:73 Rural Design)</option>
                <option value={3.0}>3.0 s (Unlit Night / Fatigue)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Pavement Friction</label>
              <select
                aria-label="Pavement Surface Condition"
                value={ssdInput.surfaceCondition}
                onChange={(e) => setSsdInput({ ...ssdInput, surfaceCondition: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
              >
                <option value="DRY_ASPHALT">Dry Asphalt (f = 0.35)</option>
                <option value="WET_ASPHALT">Wet Monsoon Asphalt (f = 0.25)</option>
                <option value="DISTRESSED_GRAVEL">Distressed Rural Shoulder (f = 0.20)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Hypothetical Sight (m)</label>
              <input
                aria-label="Available Sight Distance Metres"
                type="number"
                min="15"
                max="400"
                placeholder="Unknown (optional)"
                value={ssdInput.verifiedAvailableSightDistanceM}
                onChange={(e) =>
                  setSsdInput({
                    ...ssdInput,
                    verifiedAvailableSightDistanceM: e.target.value,
                    isHypotheticalSightInput: true
                  })
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
              />
            </div>
          </div>

          {ssdResult && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-slate-400">Reaction Distance</div>
                  <div className="text-base font-bold text-cyan-300">{ssdResult.reactionDistanceM} m</div>
                </div>
                <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-slate-400">Braking Distance</div>
                  <div className="text-base font-bold text-amber-300">{ssdResult.brakingDistanceM} m</div>
                </div>
                <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-slate-400">Total Stopping SSD</div>
                  <div className="text-base font-bold text-slate-50">{ssdResult.totalStoppingDistanceM} m</div>
                </div>
                <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-slate-400">Low-Beam Reach (~65m)</div>
                  <div
                    className={`text-xs font-bold mt-1 ${
                      ssdResult.exceedsLowBeamHeadlightReach65m ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {ssdResult.exceedsLowBeamHeadlightReach65m ? 'EXCEEDS LOW-BEAM' : 'WITHIN ~65m BEAM'}
                  </div>
                </div>
              </div>

              <div className="h-[120px] w-full bg-slate-950/50 border border-slate-800 rounded-lg p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ssdChartData} layout="vertical" margin={{ top: 8, right: 24, left: 20, bottom: 8 }}>
                    <XAxis type="number" domain={[0, 220]} stroke="#94A3B8" fontSize={11} unit="m" />
                    <YAxis type="category" dataKey="name" stroke="#94A3B8" fontSize={11} width={65} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0B1220', borderColor: '#334155', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <ReferenceLine x={65} stroke="#EF4444" strokeDasharray="4 4" label={{ value: '65m Low-Beam', fill: '#FCA5A5', fontSize: 10 }} />
                    <Bar dataKey="ReactionDistanceM" name="Reaction (m)" stackId="ssd" fill="#06B6D4" radius={[4, 0, 0, 4]} />
                    <Bar dataKey="BrakingDistanceM" name="Braking (m)" stackId="ssd" fill="#F59E0B" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="text-[11px] text-amber-200/90 bg-amber-950/30 border border-amber-500/30 rounded-lg px-3 py-2">
                <strong>{ssdResult.sightDistanceStatus}:</strong> {ssdResult.analysisLabel}
                {ssdResult.potentialVisibilityDeficitM != null && (
                  <span>
                    {' '}
                    · Calculated sight deficit: <strong>{ssdResult.potentialVisibilityDeficitM} m</strong>.
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Road Marking & Passive Delineation Inspection Form */}
        <div className="lg:col-span-5 bg-[#111C2E] border border-slate-800 rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Eye className="w-4 h-4 text-emerald-400" />
            Road Marking &amp; Passive Delineation Inspection
          </h2>
          <p className="text-[11px] text-slate-400">
            Record visual centre-line, edge-line, and reflective stud condition. Note: IRC:35 retroreflectivity
            (`mcd/m²/lx`) requires dedicated retroreflectometer measurement, not ordinary smartphone photos.
          </p>

          <form onSubmit={handleMarkingSubmit} className="space-y-2.5 text-xs">
            <div>
              <label className="block text-slate-300 mb-1">Road Segment</label>
              <select
                value={markingForm.segmentId}
                onChange={(e) => setMarkingForm({ ...markingForm, segmentId: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
              >
                {segments.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.segmentCode} · {s.primaryContext}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-300 mb-1">Centre-Line Visibility</label>
                <select
                  value={markingForm.centreLineVisibility}
                  onChange={(e) => setMarkingForm({ ...markingForm, centreLineVisibility: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                >
                  <option value="CLEAR">CLEAR</option>
                  <option value="FADED">FADED</option>
                  <option value="MISSING">MISSING</option>
                  <option value="UNKNOWN">UNKNOWN</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Edge-Line Visibility</label>
                <select
                  value={markingForm.edgeLineVisibility}
                  onChange={(e) => setMarkingForm({ ...markingForm, edgeLineVisibility: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                >
                  <option value="CLEAR">CLEAR</option>
                  <option value="FADED">FADED</option>
                  <option value="MISSING">MISSING</option>
                  <option value="UNKNOWN">UNKNOWN</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-300 mb-1">Reflective Road Studs</label>
                <select
                  value={markingForm.reflectiveRoadStuds}
                  onChange={(e) => setMarkingForm({ ...markingForm, reflectiveRoadStuds: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                >
                  <option value="PRESENT_WORKING">PRESENT_WORKING</option>
                  <option value="DAMAGED_OR_MISSING">DAMAGED_OR_MISSING</option>
                  <option value="NONE_OBSERVED">NONE_OBSERVED</option>
                  <option value="UNKNOWN">UNKNOWN</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Observation Lighting</label>
                <select
                  value={markingForm.lightingContext}
                  onChange={(e) => setMarkingForm({ ...markingForm, lightingContext: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                >
                  <option value="DAYTIME">DAYTIME</option>
                  <option value="TWILIGHT">TWILIGHT</option>
                  <option value="NIGHTTIME">NIGHTTIME</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-300 mb-1">Optional Geotagged Pavement Photo</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setMarkingPhoto(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-300 file:mr-3 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:bg-slate-800 file:text-cyan-300"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold transition"
            >
              Record Road Marking Observation
            </button>
          </form>

          {markingSavedMsg && (
            <div className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded-lg p-2.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{markingSavedMsg}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
