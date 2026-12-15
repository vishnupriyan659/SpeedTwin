import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { DECISION_META, formatContextLabel } from '../utils/formatters.js';

const COLOR_MODES = [
  { id: 'decisionClass', label: 'Selective Decision' },
  { id: 'safetyPriorityScore', label: 'Safety Priority Score' },
  { id: 'vruRisk', label: 'VRU Risk Module' },
  { id: 'openHighwayRisk', label: 'Open-Highway Risk' },
  { id: 'operatingSpeed', label: 'Operating Speed (km/h)' },
  { id: 'uncertaintySpread', label: 'Uncertainty Spread (P90-P10)' }
];

export default function CorridorMap({
  corridor,
  segments = [],
  safetyZones = [],
  poiOverlays = {},
  selectedSegmentId,
  onSelectSegment
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const popupRef = useRef(null);
  const onSelectRef = useRef(onSelectSegment);
  onSelectRef.current = onSelectSegment;

  const [colorMode, setColorMode] = useState('decisionClass');
  const [showZones, setShowZones] = useState(true);
  const [showPois, setShowPois] = useState(true);
  const [mapReady, setMapReady] = useState(false);

  // Initialize MapLibre instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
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
            id: 'osm-basemap',
            type: 'raster',
            source: 'osm',
            paint: {
              'raster-brightness-max': 0.72,
              'raster-saturation': -0.35,
              'raster-contrast': 0.12
            }
          }
        ]
      },
      center: [79.55, 11.925],
      zoom: 12.2
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-right');

    popupRef.current = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12
    });

    map.on('load', () => {
      map.addSource('safety-zones', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'safety-zones-fill',
        type: 'fill',
        source: 'safety-zones',
        paint: {
          'fill-color': '#f59e0b',
          'fill-opacity': 0.2
        }
      });
      map.addLayer({
        id: 'safety-zones-outline',
        type: 'line',
        source: 'safety-zones',
        paint: {
          'line-color': '#fbbf24',
          'line-width': 2,
          'line-dasharray': [2, 2]
        }
      });

      map.addSource('corridor-segments', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });

      map.addLayer({
        id: 'segments-casing',
        type: 'line',
        source: 'corridor-segments',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#020617',
          'line-width': ['case', ['==', ['get', 'isSelected'], true], 12, 8]
        }
      });

      map.addLayer({
        id: 'segments-line',
        type: 'line',
        source: 'corridor-segments',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'displayColor'],
          'line-width': ['case', ['==', ['get', 'isSelected'], true], 8, 5],
          'line-opacity': 0.95
        }
      });

      map.addSource('poi-overlays', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'poi-circles',
        type: 'circle',
        source: 'poi-overlays',
        paint: {
          'circle-radius': ['match', ['get', 'kind'], 'school', 7, 'hospital', 7, 'blackspot', 7, 5],
          'circle-color': [
            'match',
            ['get', 'kind'],
            'school',
            '#38bdf8',
            'hospital',
            '#f43f5e',
            'busStop',
            '#a855f7',
            'market',
            '#fb923c',
            'blackspot',
            '#dc2626',
            '#94a3b8'
          ],
          'circle-stroke-color': '#0f172a',
          'circle-stroke-width': 1.5
        }
      });

      map.on('mouseenter', 'segments-line', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'segments-line', () => {
        map.getCanvas().style.cursor = '';
        popupRef.current?.remove();
      });

      map.on('mousemove', 'segments-line', (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties;
        const spdText =
          p.operatingSpeedKmh != null && p.operatingSpeedKmh !== 'null'
            ? `${p.operatingSpeedKmh} km/h (${p.speedProvenance})`
            : 'Unobserved (Tier 0)';
        popupRef.current
          .setLngLat(e.lngLat)
          .setHTML(
            `<div class="text-xs space-y-1 min-w-[210px]">
              <div class="flex items-center justify-between font-semibold text-slate-100">
                <span>${p.segmentCode}</span>
                <span class="text-emerald-400">Score: ${p.safetyPriorityScore ?? 'N/A'}</span>
              </div>
              <div class="text-slate-300">Context: ${formatContextLabel(p.primaryContext)}</div>
              <div class="text-slate-300">Benchmark: ${p.candidateBenchmarkKmh ?? '-'} km/h</div>
              <div class="text-slate-300">Op. Speed: ${spdText}</div>
              <div class="text-slate-400 text-[11px]">Decision: ${p.decisionClass}</div>
            </div>`
          )
          .addTo(map);
      });

      map.on('click', 'segments-line', (e) => {
        const f = e.features?.[0];
        if (f?.properties?.segmentId && onSelectRef.current) {
          onSelectRef.current(f.properties.segmentId);
        }
      });

      map.on('mouseenter', 'poi-circles', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'poi-circles', () => {
        map.getCanvas().style.cursor = '';
        popupRef.current?.remove();
      });
      map.on('mousemove', 'poi-circles', (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties;
        popupRef.current
          .setLngLat(e.lngLat)
          .setHTML(
            `<div class="text-xs space-y-0.5">
              <div class="font-semibold text-sky-300 uppercase text-[10px]">OSM ${p.kind}</div>
              <div class="text-slate-100">${p.name || 'Mapped Feature'}</div>
            </div>`
          )
          .addTo(map);
      });

      setMapReady(true);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update geojson layers when data or color mode changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const segFeatures = segments.map((s) => ({
      type: 'Feature',
      geometry: s.geometry,
      properties: {
        segmentId: String(s._id),
        segmentCode: s.segmentCode,
        primaryContext: s.primaryContext,
        candidateBenchmarkKmh: s.benchmark?.candidateBenchmarkKmh ?? null,
        operatingSpeedKmh: s.speedEstimate?.centralEstimateKmh ?? null,
        speedProvenance: s.speedEstimate?.provenanceStatus ?? 'MISSING',
        safetyPriorityScore: s.quickSummary?.safetyPriorityScore ?? null,
        decisionClass: s.quickSummary?.decisionClass || 'CANNOT_ASSESS',
        isSelected: String(s._id) === String(selectedSegmentId),
        displayColor: computeSegmentColor(s, colorMode)
      }
    }));

    map.getSource('corridor-segments')?.setData({
      type: 'FeatureCollection',
      features: segFeatures
    });

    const zoneFeatures = showZones
      ? safetyZones.map((z) => ({
          type: 'Feature',
          geometry: z.geometry,
          properties: {
            zoneCode: z.zoneCode,
            name: z.name
          }
        }))
      : [];
    map.getSource('safety-zones')?.setData({
      type: 'FeatureCollection',
      features: zoneFeatures
    });

    const poiFeatures = [];
    if (showPois) {
      for (const sc of poiOverlays.schools || []) {
        poiFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: sc.coordinates },
          properties: { kind: 'school', name: sc.name }
        });
      }
      for (const h of poiOverlays.hospitals || []) {
        poiFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: h.coordinates },
          properties: { kind: 'hospital', name: h.name }
        });
      }
      for (const b of poiOverlays.busStops || []) {
        poiFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: b.coordinates },
          properties: { kind: 'busStop', name: b.name }
        });
      }
      for (const m of poiOverlays.marketsAndShops || []) {
        poiFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: m.coordinates },
          properties: { kind: 'market', name: m.name }
        });
      }
      for (const bs of poiOverlays.blackspots || []) {
        poiFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: bs.coordinates },
          properties: { kind: 'blackspot', name: bs.name }
        });
      }
    }
    map.getSource('poi-overlays')?.setData({
      type: 'FeatureCollection',
      features: poiFeatures
    });
  }, [segments, safetyZones, poiOverlays, selectedSegmentId, colorMode, showZones, showPois, mapReady]);

  // Fit bounds when corridor changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || segments.length === 0) return;

    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;

    for (const seg of segments) {
      for (const [lng, lat] of seg.geometry?.coordinates || []) {
        if (lng < minLng) minLng = lng;
        if (lat < minLat) minLat = lat;
        if (lng > maxLng) maxLng = lng;
        if (lat > maxLat) maxLat = lat;
      }
    }

    if (Number.isFinite(minLng)) {
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat]
        ],
        { padding: 48, duration: 700 }
      );
    }
  }, [corridor?._id, mapReady, segments.length]);

  return (
    <div className="relative w-full h-[520px] rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
      <div ref={containerRef} className="w-full h-full" />

      {/* Top-Left Map Layer & Metric Controls */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 bg-slate-950/90 backdrop-blur border border-slate-800 rounded-lg p-2 shadow-lg">
        <select
          aria-label="Map Color Layer"
          value={colorMode}
          onChange={(e) => setColorMode(e.target.value)}
          className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
        >
          {COLOR_MODES.map((m) => (
            <option key={m.id} value={m.id}>
              Color: {m.label}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer px-1.5">
          <input
            type="checkbox"
            checked={showZones}
            onChange={(e) => setShowZones(e.target.checked)}
            className="accent-amber-400"
          />
          Safety Zones ({safetyZones.length})
        </label>

        <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer px-1.5">
          <input
            type="checkbox"
            checked={showPois}
            onChange={(e) => setShowPois(e.target.checked)}
            className="accent-sky-400"
          />
          OSM POIs
        </label>
      </div>

      {/* Bottom-Left Legend */}
      <div className="absolute bottom-3 left-3 z-10 bg-slate-950/90 backdrop-blur border border-slate-800 rounded-lg px-3 py-2 text-[11px] space-y-1.5 shadow-lg">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1 text-slate-200">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Priority Review
          </span>
          <span className="flex items-center gap-1 text-slate-200">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Verify First
          </span>
          <span className="flex items-center gap-1 text-slate-200">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Monitor
          </span>
          <span className="flex items-center gap-1 text-slate-200">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-500" /> Cannot Assess
          </span>
        </div>
        {showPois && (
          <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400 border-t border-slate-800 pt-1">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-400" /> School
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" /> Hospital
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-purple-500" /> Bus Stop
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-orange-400" /> Market/Shop
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function computeSegmentColor(seg, mode) {
  const qs = seg.quickSummary || {};
  if (mode === 'decisionClass') {
    return DECISION_META[qs.decisionClass]?.color || '#64748b';
  }
  if (mode === 'safetyPriorityScore') {
    return rampColor(qs.safetyPriorityScore, 20, 75);
  }
  if (mode === 'vruRisk') {
    return rampColor(qs.vruRisk, 15, 75);
  }
  if (mode === 'openHighwayRisk') {
    return rampColor(qs.openHighwayRisk, 15, 75);
  }
  if (mode === 'operatingSpeed') {
    const spd = seg.speedEstimate?.centralEstimateKmh;
    if (spd == null) return '#475569';
    return rampColor(spd, 35, 85);
  }
  if (mode === 'uncertaintySpread') {
    const spread =
      qs.uncertaintyUpper != null && qs.uncertaintyLower != null
        ? qs.uncertaintyUpper - qs.uncertaintyLower
        : null;
    return rampColor(spread, 10, 35);
  }
  return '#10b981';
}

function rampColor(val, low, high) {
  if (val == null) return '#475569';
  const t = Math.max(0, Math.min(1, (val - low) / (high - low)));
  if (t >= 0.72) return '#ef4444';
  if (t >= 0.45) return '#f59e0b';
  if (t >= 0.22) return '#38bdf8';
  return '#10b981';
}
