import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {
  Map as MapIcon,
  Satellite,
  Scan,
  Plus,
  Minus,
  Compass,
  AlertTriangle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import {
  STREET_STYLE_URL,
  resolveActiveSatelliteProvider,
} from '../../adapters/tileTextureLoader.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { getHighlightedRiskColor } from '../../utils/segmentHighlightColor.js';
import { useAppStore } from '../../store/useAppStore.js';

if (typeof window !== 'undefined' && typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
}

function buildFallbackStreetStyle() {
  return {
    version: 8,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      osmFallback: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#F4F6F4' } },
      { id: 'osm-fallback', type: 'raster', source: 'osmFallback' },
    ],
  };
}

function applyLightBasemapPolish(map, satelliteActive) {
  const layers = map.getStyle()?.layers || [];
  layers.forEach((layer) => {
    const id = layer.id || '';
    if (id.startsWith('st-ana-')) return;
    try {
      if (layer.type === 'background') {
        map.setPaintProperty(id, 'background-color', satelliteActive ? '#041A22' : '#F3F6F4');
      } else if (layer.type === 'fill') {
        const low = id.toLowerCase();
        if (low.includes('water')) {
          map.setPaintProperty(id, 'fill-color', '#A8D4FA');
        } else if (
          low.includes('park') ||
          low.includes('grass') ||
          low.includes('wood') ||
          low.includes('forest') ||
          low.includes('farmland') ||
          low.includes('green') ||
          low.includes('landcover')
        ) {
          map.setPaintProperty(
            id,
            'fill-color',
            low.includes('wood') || low.includes('forest') ? '#CFE6CB' : '#DAEBD7'
          );
        } else if (low.includes('building')) {
          map.setPaintProperty(id, 'fill-color', '#E3E8EC');
        }
      } else if (layer.type === 'symbol') {
        if (layer.layout && 'text-field' in layer.layout) {
          map.setPaintProperty(id, 'text-color', satelliteActive ? '#F4F8FA' : '#243442');
          map.setPaintProperty(
            id,
            'text-halo-color',
            satelliteActive ? 'rgba(3, 28, 36, 0.92)' : 'rgba(255, 255, 255, 0.94)'
          );
          map.setPaintProperty(id, 'text-halo-width', satelliteActive ? 1.5 : 1.25);
        }
      }
    } catch {
      // Ignore paint property mismatches across external vector tiles
    }
  });
}

function findSatelliteInsertBeforeId(map) {
  const styleLayers = map.getStyle()?.layers || [];
  // Place satellite raster above all basemap polygons, roads, bridges, and buildings,
  // and cleanly below readable text labels and all Analytics corridor overlays.
  const firstTextLabel = styleLayers.find(
    (l) =>
      l.type === 'symbol' &&
      l.id &&
      !l.id.startsWith('st-ana-') &&
      l.layout &&
      'text-field' in l.layout
  );
  if (firstTextLabel?.id) return firstTextLabel.id;
  const firstAnalyticsOverlay = styleLayers.find((l) => l.id && l.id.startsWith('st-ana-'));
  return firstAnalyticsOverlay?.id;
}

function getSegmentVisualColour(seg, visualMode) {
  if (visualMode === 'night') {
    if (seg.nightAttentionCandidate) {
      return seg.decision === 'PRIORITY_REVIEW' ? '#FFB547' : '#38BDF8';
    }
    return '#98A2B3';
  }
  if (visualMode === 'exceedance') {
    const d = seg.benchmarkDifferentialKmh;
    if (d === null || d === undefined) return '#98A2B3';
    if (d > 12) return '#FF5267';
    if (d > 5) return '#FF8A3D';
    if (d > 0) return '#FFB547';
    return '#32D296';
  }
  return DECISION_META[seg.decision]?.color || '#98A2B3';
}

export default function AnalyticsCorridorMap({
  analytics,
  filteredIds,
  visualMode = 'decision', // 'decision' | 'exceedance' | 'night'
  heightClass = 'h-[320px] sm:h-[360px] lg:h-[400px]',
  title = 'Corridor Spatial Risk Map',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const styleReadyRef = useRef(false);
  const mountedSatTemplateRef = useRef(null);
  const satTileCountRef = useRef(0);
  const satTimeoutRef = useRef(null);
  const prevHoverIdRef = useRef(null);
  const prevSelectedIdRef = useRef(null);
  const idToNumRef = useRef(new Map());
  const numToSegRef = useRef(new Map());
  const activeCorridorRef = useRef(null);

  const reducedMotion = useReducedMotionPref();
  const [mapReady, setMapReady] = useState(false);
  const [styleReadySeq, setStyleReadySeq] = useState(0);
  const [satState, setSatState] = useState({
    status: 'idle', // 'idle' | 'loading' | 'loaded' | 'error'
    provider: null,
    attribution: null,
    notice: null,
    error: null,
    retrySeq: 0,
  });

  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const mapMode = useAppStore((s) => s.analytics.mapMode);
  const mapFocusSeq = useAppStore((s) => s.analytics.mapFocusSeq);
  const mapFocusTargetId = useAppStore((s) => s.analytics.mapFocusTargetId);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);
  const setAnalyticsMapMode = useAppStore((s) => s.setAnalyticsMapMode);

  const stateRef = useRef({});
  stateRef.current = {
    mapMode,
    corridorId: analytics?.corridor?.id || null,
    corridorCenter: analytics?.corridor?.center || [79.65, 11.93],
  };

  const filteredSet = useMemo(() => {
    if (!filteredIds) return null;
    return new Set(filteredIds);
  }, [filteredIds]);

  const segmentsGeoJson = useMemo(() => {
    const idMap = new Map();
    const numMap = new Map();
    const features = (analytics?.segments || []).map((seg, idx) => {
      const featureId = idx + 1;
      idMap.set(seg.id, featureId);
      numMap.set(featureId, seg);
      const isIncluded = !filteredSet || filteredSet.has(seg.id);
      const baseColor = getSegmentVisualColour(seg, visualMode);
      return {
        type: 'Feature',
        id: featureId,
        properties: {
          segmentId: seg.id,
          segmentNumber: seg.segmentNumber,
          color: baseColor,
          hoverColor: getHighlightedRiskColor(baseColor),
          included: isIncluded ? 1 : 0,
          nightCandidate: seg.nightAttentionCandidate ? 1 : 0,
        },
        geometry: {
          type: 'LineString',
          coordinates: seg.coordinates,
        },
      };
    });
    idToNumRef.current = idMap;
    numToSegRef.current = numMap;
    return { type: 'FeatureCollection', features };
  }, [analytics, filteredSet, visualMode]);

  const landmarksGeoJson = useMemo(() => {
    const features = (analytics?.landmarks || []).map((lm, idx) => ({
      type: 'Feature',
      id: idx + 1,
      properties: {
        label: lm.label,
        type: lm.type,
        segmentNumber: lm.segmentNumber,
      },
      geometry: {
        type: 'Point',
        coordinates: lm.coordinates,
      },
    }));
    return { type: 'FeatureCollection', features };
  }, [analytics]);

  const fitCorridorBounds = useCallback(
    (animate = true) => {
      const map = mapRef.current;
      const bbox = analytics?.corridor?.bbox;
      if (!map || !bbox) return;
      map.fitBounds(
        [
          [bbox[0], bbox[1]],
          [bbox[2], bbox[3]],
        ],
        {
          padding: { top: 44, right: 44, bottom: 44, left: 44 },
          duration: animate && !reducedMotion ? 520 : 0,
          maxZoom: 14.2,
        }
      );
    },
    [analytics?.corridor?.bbox, reducedMotion]
  );

  const mountSatelliteLayer = useCallback((map, provider, visible, forceReload = false) => {
    if (!map || !provider?.tileUrlTemplate) return;

    const needsReplace =
      forceReload ||
      mountedSatTemplateRef.current !== provider.tileUrlTemplate ||
      !map.getSource('st-ana-sat-src');

    if (needsReplace) {
      if (map.getLayer('st-ana-sat-layer')) map.removeLayer('st-ana-sat-layer');
      if (map.getSource('st-ana-sat-src')) map.removeSource('st-ana-sat-src');

      map.addSource('st-ana-sat-src', {
        type: 'raster',
        tiles: [provider.tileUrlTemplate],
        tileSize: provider.tileSize || 256,
        minzoom: 0,
        maxzoom: provider.nativeMaxZoom || 18,
        attribution: provider.attribution,
      });

      const insertBeforeId = findSatelliteInsertBeforeId(map);
      map.addLayer(
        {
          id: 'st-ana-sat-layer',
          type: 'raster',
          source: 'st-ana-sat-src',
          layout: { visibility: visible ? 'visible' : 'none' },
          paint: {
            'raster-opacity': 1,
            'raster-fade-duration': 180,
          },
        },
        insertBeforeId
      );

      mountedSatTemplateRef.current = provider.tileUrlTemplate;
      satTileCountRef.current = 0;
    } else if (map.getLayer('st-ana-sat-layer')) {
      map.setLayoutProperty('st-ana-sat-layer', 'visibility', visible ? 'visible' : 'none');
    }
  }, []);

  // Sync GeoJSON layers onto an already-loaded MapLibre instance
  const syncSourcesAndLayers = useCallback(
    (map) => {
      if (!map) return;

      // Always keep approved light Street Map until genuine satellite tiles load
      applyLightBasemapPolish(map, false);

      if (!map.getSource('st-ana-segments')) {
        map.addSource('st-ana-segments', {
          type: 'geojson',
          data: segmentsGeoJson,
        });
      } else {
        map.getSource('st-ana-segments').setData(segmentsGeoJson);
      }

      if (!map.getLayer('st-ana-line')) {
        map.addLayer({
          id: 'st-ana-line',
          type: 'line',
          source: 'st-ana-segments',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'case',
              ['boolean', ['feature-state', 'hovered'], false],
              ['get', 'hoverColor'],
              ['boolean', ['feature-state', 'selected'], false],
              ['get', 'hoverColor'],
              ['get', 'color'],
            ],
            'line-width': [
              'case',
              ['boolean', ['feature-state', 'hovered'], false],
              8.0,
              ['boolean', ['feature-state', 'selected'], false],
              7.4,
              4.8,
            ],
            'line-opacity': ['case', ['==', ['get', 'included'], 1], 0.96, 0.22],
            'line-width-transition': { duration: 170, delay: 0 },
            'line-opacity-transition': { duration: 170, delay: 0 },
            'line-color-transition': { duration: 170, delay: 0 },
          },
        });
      }

      if (!map.getSource('st-ana-landmarks')) {
        map.addSource('st-ana-landmarks', {
          type: 'geojson',
          data: landmarksGeoJson,
        });
      } else {
        map.getSource('st-ana-landmarks').setData(landmarksGeoJson);
      }

      if (!map.getLayer('st-ana-landmarks-dots')) {
        map.addLayer({
          id: 'st-ana-landmarks-dots',
          type: 'circle',
          source: 'st-ana-landmarks',
          paint: {
            'circle-radius': 4,
            'circle-color': [
              'match',
              ['get', 'type'],
              'school',
              '#FFB547',
              'hospital',
              '#FF5267',
              'junction',
              '#32D296',
              '#38BDF8',
            ],
            'circle-stroke-color': '#171819',
            'circle-stroke-width': 1.5,
          },
        });
      }

      styleReadyRef.current = true;
      setMapReady(true);
    },
    [segmentsGeoJson, landmarksGeoJson]
  );

  // Initialize persistent MapLibre instance once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return undefined;

    let fellBack = false;
    let didInitialFit = false;
    const map = new maplibregl.Map({
      container: el,
      style: STREET_STYLE_URL,
      center: analytics?.corridor?.center || [79.65, 11.93],
      zoom: 12.2,
      minZoom: 5.5,
      maxZoom: 18.8,
      attributionControl: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;

    map.on('error', (e) => {
      if (e?.sourceId === 'st-ana-sat-src') {
        if (satTileCountRef.current === 0 && stateRef.current.mapMode === 'satellite') {
          if (map.getLayer('st-ana-sat-layer')) {
            map.setLayoutProperty('st-ana-sat-layer', 'visibility', 'none');
          }
          applyLightBasemapPolish(map, false);
          setSatState((prev) => ({
            ...prev,
            status: 'error',
            error: 'Unable to load satellite imagery. Showing Street Map.',
          }));
        }
        return;
      }

      if (!fellBack && !styleReadyRef.current) {
        fellBack = true;
        try {
          map.setStyle(buildFallbackStreetStyle());
        } catch {
          // Ignore secondary style error
        }
      }
    });

    map.on('sourcedata', (e) => {
      if (e.sourceId !== 'st-ana-sat-src') return;
      if (e.tile?.state === 'loaded') {
        satTileCountRef.current += 1;
        if (satTimeoutRef.current) {
          clearTimeout(satTimeoutRef.current);
          satTimeoutRef.current = null;
        }
        if (stateRef.current.mapMode === 'satellite') {
          applyLightBasemapPolish(map, true);
        }
        setSatState((prev) => ({
          ...prev,
          status: 'loaded',
          error: null,
        }));
      }
    });

    map.on('style.load', () => {
      mountedSatTemplateRef.current = null;
      satTileCountRef.current = 0;
      syncSourcesAndLayers(map);
      setStyleReadySeq((n) => n + 1);
      if (!didInitialFit) {
        didInitialFit = true;
        activeCorridorRef.current = stateRef.current.corridorId;
        fitCorridorBounds(false);
      }
    });

    map.on('mousemove', 'st-ana-line', (e) => {
      const f = e.features?.[0];
      if (!f) return;
      map.getCanvas().style.cursor = 'pointer';
      const segId = f.properties?.segmentId;
      if (segId) setAnalyticsHoveredSegment(segId);
    });

    map.on('mouseleave', 'st-ana-line', () => {
      map.getCanvas().style.cursor = '';
      setAnalyticsHoveredSegment(null);
    });

    map.on('click', 'st-ana-line', (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const segId = f.properties?.segmentId;
      if (segId) {
        setAnalyticsSelectedSegment(segId, { focusMap: true });
      }
    });

    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (mapRef.current !== map) return;
        try {
          map.resize();
        } catch {
          // Ignore resize on destroyed instance
        }
      });
    });
    ro.observe(el);

    return () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (satTimeoutRef.current) {
        clearTimeout(satTimeoutRef.current);
        satTimeoutRef.current = null;
      }
      ro.disconnect();
      styleReadyRef.current = false;
      mountedSatTemplateRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // Intentionally initialize map once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update GeoJSON data whenever corridor, filters, or visualMode change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource('st-ana-segments');
    if (src) src.setData(segmentsGeoJson);
    const lmSrc = map.getSource('st-ana-landmarks');
    if (lmSrc) lmSrc.setData(landmarksGeoJson);

    if (analytics?.corridor?.id && activeCorridorRef.current !== analytics.corridor.id) {
      activeCorridorRef.current = analytics.corridor.id;
      prevHoverIdRef.current = null;
      prevSelectedIdRef.current = null;
      fitCorridorBounds(true);
    }
  }, [segmentsGeoJson, landmarksGeoJson, analytics?.corridor?.id, fitCorridorBounds]);

  // Resolve and toggle verified Satellite imagery asynchronously (reusing shared loader)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return undefined;

    if (mapMode !== 'satellite') {
      if (satTimeoutRef.current) {
        clearTimeout(satTimeoutRef.current);
        satTimeoutRef.current = null;
      }
      if (map.getLayer('st-ana-sat-layer')) {
        map.setLayoutProperty('st-ana-sat-layer', 'visibility', 'none');
      }
      applyLightBasemapPolish(map, false);
      setSatState((prev) => (prev.error ? { ...prev, status: 'idle', error: null } : prev));
      return undefined;
    }

    let cancelled = false;
    setSatState((prev) => ({ ...prev, status: 'loading', error: null }));

    const probeCoord = stateRef.current.corridorCenter || [79.558, 11.926];
    resolveActiveSatelliteProvider(probeCoord, {
      forceRefresh: satState.retrySeq > 0,
    }).then((res) => {
      if (cancelled || !mapRef.current || stateRef.current.mapMode !== 'satellite') return;

      if (!res.ok || !res.provider) {
        // Retain approved light Street Map visually when satellite imagery cannot load
        if (map.getLayer('st-ana-sat-layer')) {
          map.setLayoutProperty('st-ana-sat-layer', 'visibility', 'none');
        }
        applyLightBasemapPolish(map, false);
        setSatState((prev) => ({
          ...prev,
          status: 'error',
          error: res.errorCategory || 'Satellite imagery unavailable. Showing Street Map.',
        }));
        return;
      }

      mountSatelliteLayer(
        map,
        res.provider,
        true,
        satState.retrySeq > 0 && satTileCountRef.current === 0
      );

      // Only apply satellite label/background polish once real raster tiles are loaded
      if (satTileCountRef.current > 0) {
        applyLightBasemapPolish(map, true);
      } else {
        applyLightBasemapPolish(map, false);
      }

      setSatState((prev) => ({
        ...prev,
        status: satTileCountRef.current > 0 ? 'loaded' : 'loading',
        provider: res.provider.name,
        attribution: res.provider.attribution,
        notice: res.primaryNotice,
        error: null,
      }));

      if (satTimeoutRef.current) clearTimeout(satTimeoutRef.current);
      satTimeoutRef.current = setTimeout(() => {
        if (satTileCountRef.current === 0 && stateRef.current.mapMode === 'satellite') {
          if (map.getLayer('st-ana-sat-layer')) {
            map.setLayoutProperty('st-ana-sat-layer', 'visibility', 'none');
          }
          applyLightBasemapPolish(map, false);
          setSatState((prev) => ({
            ...prev,
            status: 'error',
            error: `Satellite imagery timed out (${res.provider.name}). Showing Street Map.`,
          }));
        }
      }, 9000);
    });

    return () => {
      cancelled = true;
    };
  }, [mapMode, styleReadySeq, satState.retrySeq, mountSatelliteLayer]);

  // Feature-state hover sync (ZERO GeoJSON rebuilds, ZERO camera movement!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getSource('st-ana-segments')) return;

    if (prevHoverIdRef.current !== null) {
      try {
        map.setFeatureState(
          { source: 'st-ana-segments', id: prevHoverIdRef.current },
          { hovered: false }
        );
      } catch {
        // Feature cleared after corridor switch
      }
    }
    const nextNum = hoveredSegmentId ? idToNumRef.current.get(hoveredSegmentId) ?? null : null;
    if (nextNum !== null) {
      try {
        map.setFeatureState({ source: 'st-ana-segments', id: nextNum }, { hovered: true });
      } catch {
        // Ignore transient state
      }
    }
    prevHoverIdRef.current = nextNum;
  }, [hoveredSegmentId, segmentsGeoJson]);

  // Feature-state selection sync
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getSource('st-ana-segments')) return;

    if (prevSelectedIdRef.current !== null) {
      try {
        map.setFeatureState(
          { source: 'st-ana-segments', id: prevSelectedIdRef.current },
          { selected: false }
        );
      } catch {
        // Feature cleared after corridor switch
      }
    }
    const nextNum = selectedSegmentId ? idToNumRef.current.get(selectedSegmentId) ?? null : null;
    if (nextNum !== null) {
      try {
        map.setFeatureState({ source: 'st-ana-segments', id: nextNum }, { selected: true });
      } catch {
        // Ignore transient state
      }
    }
    prevSelectedIdRef.current = nextNum;
  }, [selectedSegmentId, segmentsGeoJson]);

  // Gently reduce prominence of unrelated segments during hover or selection
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getLayer('st-ana-line')) return;
    const hasFocus = Boolean(hoveredSegmentId || selectedSegmentId);
    map.setPaintProperty('st-ana-line', 'line-opacity', [
      'case',
      ['boolean', ['feature-state', 'hovered'], false],
      1,
      ['boolean', ['feature-state', 'selected'], false],
      1,
      ['==', ['get', 'included'], 0],
      0.2,
      hasFocus ? 0.46 : 0.96,
    ]);
  }, [hoveredSegmentId, selectedSegmentId, segmentsGeoJson]);

  // Smooth camera focus ONLY on deliberate segment selection / Locate on Map
  useEffect(() => {
    if (!mapFocusSeq || !mapFocusTargetId) return;
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const seg = analytics?.segments?.find((s) => s.id === mapFocusTargetId);
    if (!seg?.gpsMid) return;
    map.easeTo({
      center: seg.gpsMid,
      zoom: Math.max(map.getZoom(), 14.4),
      duration: reducedMotion ? 0 : 480,
      essential: true,
    });
  }, [mapFocusSeq, mapFocusTargetId, analytics?.segments, reducedMotion]);

  const activeSegment = useMemo(() => {
    const targetId = hoveredSegmentId || selectedSegmentId;
    if (!targetId) return null;
    return analytics?.segments?.find((s) => s.id === targetId) || null;
  }, [analytics?.segments, hoveredSegmentId, selectedSegmentId]);

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-[#393A3D] bg-[#2B2C2F]">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#393A3D] px-4 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-sm font-bold text-[#F5F5F3] truncate">{title}</h3>
            <span className="text-[11px] text-[#A1A5AC] tabular-nums whitespace-nowrap">
              {analytics?.corridor?.code} · {analytics?.corridor?.lengthKm} km
            </span>
          </div>
          <p className="text-[11px] text-[#A1A5AC]">
            Hover charts or map to spotlight segments · Click to lock and focus
          </p>
        </div>

        {/* Street / Satellite Compact Switcher */}
        <div className="flex items-center gap-1 rounded-lg border border-[#393A3D] bg-[#1C1D1F] p-0.5">
          {[
            { id: 'street', label: 'Street', icon: MapIcon },
            { id: 'satellite', label: 'Satellite', icon: Satellite },
          ].map((m) => {
            const Icon = m.icon;
            const active = mapMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setAnalyticsMapMode(m.id)}
                className={`st-interactive st-focus-ring inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                  active ? 'bg-[#C2F75B] text-[#151A0E]' : 'text-[#B8BBC0] hover:text-[#F5F5F3]'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Map Viewport */}
      <div className={`relative w-full ${heightClass} bg-[#F4F6F4]`}>
        <div ref={containerRef} className="h-full w-full" />

        {!mapReady && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#F4F6F4]/80 text-xs font-medium text-[#232426]">
            Initialising geospatial basemap…
          </div>
        )}

        {/* Synchronised Segment Hover / Selection Readout */}
        {activeSegment && (
          <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[260px] rounded-xl border border-[#484A4E] bg-[#1C1D1F] px-3 py-2 text-xs text-[#F5F5F3] shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold tabular-nums">
                Segment {activeSegment.segmentNumber}
              </span>
              <span
                className="text-[10.5px] font-semibold"
                style={{ color: DECISION_META[activeSegment.decision]?.color }}
              >
                {DECISION_META[activeSegment.decision]?.shortLabel}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[#B8BBC0]">
              {activeSegment.roadContext}
            </div>
            <div className="mt-1.5 flex items-center gap-3 text-[10.5px] text-[#A1A5AC] tabular-nums">
              <span>
                {activeSegment.startKm.toFixed(2)}–{activeSegment.endKm.toFixed(2)} km
              </span>
              <span>
                Op:{' '}
                <strong className="text-[#38BDF8]">
                  {activeSegment.operatingSpeedKmh !== null
                    ? `${activeSegment.operatingSpeedKmh} km/h`
                    : 'Unavail.'}
                </strong>
              </span>
              <span>
                Bench:{' '}
                <strong className="text-[#32D296]">
                  {activeSegment.preliminaryBenchmarkKmh !== null
                    ? `${activeSegment.preliminaryBenchmarkKmh}`
                    : '—'}
                </strong>
              </span>
            </div>
          </div>
        )}

        {/* Compact Map Zoom / Reset Controls */}
        <div className="absolute right-2.5 top-2.5 z-10 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn({ duration: reducedMotion ? 0 : 220 })}
            aria-label="Zoom in map"
            title="Zoom in"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#484A4E] bg-[#232426] text-[#E3E4E5] shadow-md hover:border-[#C2F75B] hover:text-[#C2F75B] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut({ duration: reducedMotion ? 0 : 220 })}
            aria-label="Zoom out map"
            title="Zoom out"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#484A4E] bg-[#232426] text-[#E3E4E5] shadow-md hover:border-[#C2F75B] hover:text-[#C2F75B] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitCorridorBounds(true)}
            aria-label="Fit entire corridor"
            title="Fit full corridor"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#484A4E] bg-[#232426] text-[#E3E4E5] shadow-md hover:border-[#C2F75B] hover:text-[#C2F75B] cursor-pointer"
          >
            <Scan className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: reducedMotion ? 0 : 260 })
            }
            aria-label="Reset map north"
            title="Reset north"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#484A4E] bg-[#232426] text-[#E3E4E5] shadow-md hover:border-[#C2F75B] hover:text-[#C2F75B] cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Discreet Satellite Retry Notification (when imagery fails; Street Map retained) */}
        {mapMode === 'satellite' && satState.error && (
          <div className="pointer-events-auto absolute left-1/2 top-2.5 z-20 -translate-x-1/2 flex max-w-[min(420px,calc(100%-88px))] items-center gap-2 rounded-xl border border-[#FFB547]/55 bg-[#232426] px-3 py-1.5 text-[11px] text-[#F5F5F3] shadow-xl">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FFB547]" />
            <span className="truncate">{satState.error}</span>
            <button
              type="button"
              onClick={() => setSatState((p) => ({ ...p, retrySeq: p.retrySeq + 1 }))}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FFB547] px-2 py-0.5 text-[10.5px] font-bold text-[#151A0E] hover:bg-[#ffc670] cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Clean Legend Footer + Imagery Attribution */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#484A4E] bg-[#232426] px-2.5 py-1 text-[10px] text-[#E3E4E5]">
          <div className="flex flex-wrap items-center gap-3">
            {visualMode === 'night' ? (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#FFB547]" />
                  Priority night-attention candidate
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
                  Frontage / curve screening candidate
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#98A2B3]" />
                  Other corridor segments
                </span>
              </>
            ) : visualMode === 'exceedance' ? (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#32D296]" />≤ Benchmark
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#FFB547]" />
                  +1 to +5 km/h
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#FF8A3D]" />
                  +6 to +12 km/h
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#FF5267]" />
                  &gt; +12 km/h
                </span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#32D296]" />
                  Monitor
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#FFB547]" />
                  Verify first
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#FF5267]" />
                  Priority review
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#98A2B3]" />
                  Unassessed
                </span>
              </>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[9.5px] text-[#A1A5AC]">
            {mapMode === 'satellite' && satState.status === 'loading' ? (
              <>
                <Loader2 className="h-2.5 w-2.5 animate-spin text-[#C2F75B]" />
                <span>Loading satellite…</span>
              </>
            ) : mapMode === 'satellite' && satState.status === 'loaded' && satState.attribution ? (
              <span>{satState.attribution}</span>
            ) : (
              <span>© OpenStreetMap contributors</span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
