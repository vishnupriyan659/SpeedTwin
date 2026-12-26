import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapIcon,
  Satellite,
  Plus,
  Minus,
  Compass,
  AlertTriangle,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { CloseInstrumentButton, FitSurveyButton } from './AnalyticsControls.jsx';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { resolveActiveSatelliteProvider } from '../../adapters/tileTextureLoader.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { getHighlightedRiskColor } from '../../utils/segmentHighlightColor.js';
import { useAppStore } from '../../store/useAppStore.js';
import CorridorSvgFallbackMap from '../shared/CorridorSvgFallbackMap.jsx';
import {
  buildOsmRasterStreetStyle,
  createSafeMapLibreInstance,
} from '../../utils/mapLifecycleManager.js';

const SAFETY_DECISION_COLORS = {
  PRIORITY_REVIEW: '#FF4D61',
  VERIFY_FIRST: '#FFB547',
  MONITOR: '#35E5AA',
  CANNOT_ASSESS: '#A3AAB8',
};

const LANDMARK_COLORS = {
  school: '#FFB547',
  hospital: '#FF4D61',
  junction: '#35E5AA',
  town: '#B83F59',
  market: '#D9822B',
  default: '#B83F59',
};

function getExceedanceColor(diff) {
  if (diff === null || diff === undefined) return '#A3AAB8';
  if (diff <= 0) return '#22C55E';
  if (diff <= 5) return '#FFB547';
  if (diff <= 12) return '#FF8A3D';
  return '#FF4D61';
}

function getNightColor(seg) {
  if (!seg.isNightCandidate) return '#94A3B8';
  if (seg.vruRisk >= 60 || seg.curvatureDeg >= 26) return '#818CF8';
  return '#6366F1';
}

function applyLightBasemapPolish(map, satelliteActive) {
  const layers = map.getStyle()?.layers || [];
  layers.forEach((layer) => {
    const id = layer.id || '';
    if (id.startsWith('st-ana-')) return;
    try {
      if (layer.type === 'fill-extrusion') {
        map.setLayoutProperty(id, 'visibility', 'none');
        return;
      }
      if (id === 'osm-raster') {
        map.setPaintProperty(id, 'raster-opacity', satelliteActive ? 0 : 1);
      }
    } catch {
      // Ignore unsupported layer properties
    }
  });
}

function buildCombinedBounds(segments) {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  segments.forEach((seg) => {
    const coords = seg?.coordinates || seg?.geometry?.coordinates || [];
    coords.forEach((pt) => {
      if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
        if (pt[0] < minLon) minLon = pt[0];
        if (pt[0] > maxLon) maxLon = pt[0];
        if (pt[1] < minLat) minLat = pt[1];
        if (pt[1] > maxLat) maxLat = pt[1];
      }
    });
  });

  if (!Number.isFinite(minLon)) return null;
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ];
}

function buildSegmentsGeoJson(segments, visualMode, filteredSet, highlightSet) {
  return {
    type: 'FeatureCollection',
    features: (segments || [])
      .filter((s) => Array.isArray(s.coordinates) && s.coordinates.length >= 2)
      .map((s) => {
        let color = SAFETY_DECISION_COLORS[s.decision] || '#A3AAB8';
        if (visualMode === 'exceedance') {
          color = getExceedanceColor(s.benchmarkDifferentialKmh);
        } else if (visualMode === 'night') {
          color = getNightColor(s);
        }
        const inFilter = !filteredSet || filteredSet.has(s.id);
        const inHighlight = !highlightSet || highlightSet.has(s.id);
        const dimmed = !inFilter || !inHighlight;

        return {
          type: 'Feature',
          id: s.segmentNumber,
          properties: {
            id: s.id,
            segmentNumber: s.segmentNumber,
            color,
            hoverColor: getHighlightedRiskColor(color),
            dimmed: dimmed ? 1 : 0,
            highlighted: highlightSet && highlightSet.has(s.id) ? 1 : 0,
            roadContext: s.roadContext,
          },
          geometry: {
            type: 'LineString',
            coordinates: s.coordinates,
          },
        };
      }),
  };
}

function buildLandmarksGeoJson(landmarks) {
  return {
    type: 'FeatureCollection',
    features: (landmarks || [])
      .filter((l) => Array.isArray(l.coord) && l.coord.length >= 2)
      .map((l) => ({
        type: 'Feature',
        properties: {
          id: l.id,
          label: l.label,
          type: l.type || 'default',
          color: LANDMARK_COLORS[l.type] || LANDMARK_COLORS.default,
        },
        geometry: {
          type: 'Point',
          coordinates: l.coord,
        },
      })),
  };
}

function buildFocusPinGeoJson(activeSeg) {
  if (!activeSeg || !Array.isArray(activeSeg.coordinates) || activeSeg.coordinates.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }
  const midIdx = Math.floor(activeSeg.coordinates.length / 2);
  const pt = activeSeg.coordinates[midIdx];
  if (!Array.isArray(pt) || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          id: activeSeg.id,
          segmentNumber: activeSeg.segmentNumber,
        },
        geometry: {
          type: 'Point',
          coordinates: pt,
        },
      },
    ],
  };
}

function ensureOverlayLayers(map, segFc, lmFc, pinFc) {
  if (!map || !map.isStyleLoaded()) return;

  if (!map.getSource('st-ana-segments')) {
    map.addSource('st-ana-segments', {
      type: 'geojson',
      data: segFc,
      promoteId: 'segmentNumber',
    });
  } else {
    map.getSource('st-ana-segments').setData(segFc);
  }

  if (!map.getSource('st-ana-landmarks')) {
    map.addSource('st-ana-landmarks', {
      type: 'geojson',
      data: lmFc,
    });
  } else {
    map.getSource('st-ana-landmarks').setData(lmFc);
  }

  if (!map.getSource('st-ana-focus-pin')) {
    map.addSource('st-ana-focus-pin', {
      type: 'geojson',
      data: pinFc,
    });
  } else {
    map.getSource('st-ana-focus-pin').setData(pinFc);
  }

  if (!map.getLayer('st-ana-casing')) {
    map.addLayer({
      id: 'st-ana-casing',
      type: 'line',
      source: 'st-ana-segments',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FFFFFF',
        'line-width': [
          'case',
          ['boolean', ['feature-state', 'selected'], false],
          13,
          ['==', ['get', 'highlighted'], 1],
          11,
          ['boolean', ['feature-state', 'hover'], false],
          11,
          8,
        ],
        'line-opacity': ['case', ['==', ['get', 'dimmed'], 1], 0.22, 0.94],
      },
    });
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
          ['boolean', ['feature-state', 'selected'], false],
          ['get', 'hoverColor'],
          ['boolean', ['feature-state', 'hover'], false],
          ['get', 'hoverColor'],
          ['get', 'color'],
        ],
        'line-width': [
          'case',
          ['boolean', ['feature-state', 'selected'], false],
          8.5,
          ['==', ['get', 'highlighted'], 1],
          7,
          ['boolean', ['feature-state', 'hover'], false],
          7.2,
          5,
        ],
        'line-opacity': ['case', ['==', ['get', 'dimmed'], 1], 0.25, 0.96],
      },
    });
  }

  if (!map.getLayer('st-ana-landmarks-dot')) {
    map.addLayer({
      id: 'st-ana-landmarks-dot',
      type: 'circle',
      source: 'st-ana-landmarks',
      paint: {
        'circle-radius': 4.8,
        'circle-color': ['get', 'color'],
        'circle-stroke-width': 1.8,
        'circle-stroke-color': '#FFFDFB',
      },
    });
  }

  if (!map.getLayer('st-ana-focus-halo')) {
    map.addLayer({
      id: 'st-ana-focus-halo',
      type: 'circle',
      source: 'st-ana-focus-pin',
      paint: {
        'circle-radius': 13,
        'circle-color': '#B83F59',
        'circle-opacity': 0.22,
        'circle-stroke-width': 2,
        'circle-stroke-color': '#F5D9A6',
      },
    });
  }

  if (!map.getLayer('st-ana-focus-core')) {
    map.addLayer({
      id: 'st-ana-focus-core',
      type: 'circle',
      source: 'st-ana-focus-pin',
      paint: {
        'circle-radius': 5.8,
        'circle-color': '#B83F59',
        'circle-stroke-width': 2.2,
        'circle-stroke-color': '#FFFDFB',
      },
    });
  }
}

export default function AnalyticsCorridorMap({
  analytics,
  filteredIds = null,
  highlightedSegmentIds = null,
  focusGroupSeq = 0,
  visualMode = 'decision',
  heightClass = 'h-full',
  title = 'Corridor Safety Map',
  contextNote = null,
  isOpen = true,
  onClose = null,
  onInspectSegment = null,
}) {
  const reducedMotion = useReducedMotionPref();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const hoveredFeatureNumRef = useRef(null);
  const selectedFeatureNumRef = useRef(null);

  const selectedSegmentId = useAppStore((s) => s.analytics.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.analytics.hoveredSegmentId);
  const mapFocusSeq = useAppStore((s) => s.analytics.mapFocusSeq);
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const setAnalyticsHoveredSegment = useAppStore((s) => s.setAnalyticsHoveredSegment);

  const [mapMode, setMapMode] = useState('street');
  const [mapReady, setMapReady] = useState(false);
  const [mapInitError, setMapInitError] = useState(null);
  const [satState, setSatState] = useState({
    status: 'idle',
    attribution: '',
    error: null,
    retrySeq: 0,
  });

  const filteredSet = useMemo(() => (filteredIds ? new Set(filteredIds) : null), [filteredIds]);
  const highlightSet = useMemo(
    () =>
      Array.isArray(highlightedSegmentIds) && highlightedSegmentIds.length > 0
        ? new Set(highlightedSegmentIds)
        : null,
    [highlightedSegmentIds]
  );

  const segmentsGeoJson = useMemo(
    () => buildSegmentsGeoJson(analytics?.segments, visualMode, filteredSet, highlightSet),
    [analytics?.segments, visualMode, filteredSet, highlightSet]
  );

  const landmarksGeoJson = useMemo(
    () => buildLandmarksGeoJson(analytics?.landmarks),
    [analytics?.landmarks]
  );

  const activeSegment = useMemo(() => {
    const id = hoveredSegmentId || selectedSegmentId;
    if (id) {
      const found = (analytics?.segments || []).find((s) => s.id === id);
      if (found) return found;
    }
    if (Array.isArray(highlightedSegmentIds) && highlightedSegmentIds.length === 1) {
      return (analytics?.segments || []).find((s) => s.id === highlightedSegmentIds[0]) || null;
    }
    return null;
  }, [analytics?.segments, hoveredSegmentId, selectedSegmentId, highlightedSegmentIds]);

  const focusPinGeoJson = useMemo(() => buildFocusPinGeoJson(activeSegment), [activeSegment]);

  const nearbyLandmarks = useMemo(() => {
    if (!activeSegment || !Array.isArray(analytics?.landmarks)) return [];
    return analytics.landmarks
      .filter((lm) => Math.abs((lm.segmentNumber || 0) - activeSegment.segmentNumber) <= 2)
      .slice(0, 2);
  }, [activeSegment, analytics?.landmarks]);

  // Keep latest GeoJSON accessible inside style.load callback without re-creating the map
  const latestDataRef = useRef({
    segmentsGeoJson,
    landmarksGeoJson,
    focusPinGeoJson,
    mapMode,
  });
  latestDataRef.current = { segmentsGeoJson, landmarksGeoJson, focusPinGeoJson, mapMode };

  const fitCorridorBounds = useCallback(
    (animate = true) => {
      const map = mapRef.current;
      const bounds = buildCombinedBounds(analytics?.segments || []);
      if (!map || !bounds) return;
      try {
        map.fitBounds(bounds, {
          padding: { top: 60, right: 44, bottom: 64, left: 44 },
          duration: animate && !reducedMotion ? 450 : 0,
          maxZoom: 14.2,
        });
      } catch {
        // Ignore fitBounds error while resizing
      }
    },
    [analytics?.segments, reducedMotion]
  );

  // Initialize SINGLE MapLibre GL JS 5.24.1 WebGL1 instance once (never recreated on tab switches)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const initialCenter = analytics?.corridor?.centerGps || [79.546, 11.926];
    let disposed = false;

    const controller = createSafeMapLibreInstance({
      container: el,
      mapOptions: {
        style: buildOsmRasterStreetStyle(),
        center: initialCenter,
        zoom: 11.4,
        attributionControl: false,
        pitchWithRotate: false,
        dragRotate: false,
      },
      onCreated: (map) => {
        if (disposed) return;
        mapRef.current = map;

        map.on('mousemove', 'st-ana-line', (e) => {
          const canvasEl = map.getCanvas?.();
          if (canvasEl) canvasEl.classList.add('st-map-segment-hover');
          const feat = e.features?.[0];
          const segId = feat?.properties?.id;
          if (segId) setAnalyticsHoveredSegment(segId);
        });

        map.on('mouseleave', 'st-ana-line', () => {
          const canvasEl = map.getCanvas?.();
          if (canvasEl) canvasEl.classList.remove('st-map-segment-hover');
          setAnalyticsHoveredSegment(null);
        });

        map.on('click', 'st-ana-line', (e) => {
          const feat = e.features?.[0];
          const segId = feat?.properties?.id;
          if (segId) {
            setAnalyticsSelectedSegment(segId, { focusMap: false });
          }
        });

        map.on('dragstart', () => {
          document.documentElement.classList.add('st-map-dragging');
        });
        map.on('dragend', () => {
          document.documentElement.classList.remove('st-map-dragging');
        });
      },
      onStyleLoad: (map) => {
        if (disposed) return;
        const {
          segmentsGeoJson: sFc,
          landmarksGeoJson: lFc,
          focusPinGeoJson: pFc,
          mapMode: curMode,
        } = latestDataRef.current;
        applyLightBasemapPolish(map, curMode === 'satellite');
        ensureOverlayLayers(map, sFc, lFc, pFc);
        setMapReady(true);
        setMapInitError(null);
        fitCorridorBounds(false);
      },
      onFatalError: (msg) => {
        if (disposed) return;
        setMapInitError(msg || 'WebGL graphics context unavailable.');
      },
      onContextLost: () => {
        if (disposed) return;
        setMapInitError('Graphics context interrupted — displaying interactive 2D corridor map.');
      },
      onContextRestored: (map) => {
        if (disposed) return;
        setMapInitError(null);
        try {
          map.resize();
        } catch {
          // Ignore resize failure
        }
      },
    });

    return () => {
      disposed = true;
      document.documentElement.classList.remove('st-map-dragging');
      mapRef.current = null;
      controller.cleanup();
    };
  }, []);

  // Update GeoJSON data whenever corridor, mode, filters, highlight group, or focus pin change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;
    ensureOverlayLayers(map, segmentsGeoJson, landmarksGeoJson, focusPinGeoJson);
  }, [mapReady, segmentsGeoJson, landmarksGeoJson, focusPinGeoJson]);

  // Refit corridor when switching corridors
  useEffect(() => {
    if (!mapReady || !isOpen) return;
    fitCorridorBounds(true);
  }, [analytics?.corridor?.id, mapReady, isOpen, fitCorridorBounds]);

  // Resize MapLibre cleanly whenever the split-view pane opens
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !isOpen) return undefined;
    const raf = requestAnimationFrame(() => {
      try {
        map.resize();
      } catch {
        // Ignore resize error
      }
    });
    const timer = window.setTimeout(() => {
      try {
        map.resize();
      } catch {
        // Ignore resize error
      }
    }, 240);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [isOpen, mapReady]);

  // Sync feature-state hover & selection
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getSource('st-ana-segments')) return;

    if (hoveredFeatureNumRef.current !== null) {
      map.setFeatureState(
        { source: 'st-ana-segments', id: hoveredFeatureNumRef.current },
        { hover: false }
      );
      hoveredFeatureNumRef.current = null;
    }
    if (hoveredSegmentId) {
      const seg = (analytics?.segments || []).find((s) => s.id === hoveredSegmentId);
      if (seg) {
        map.setFeatureState(
          { source: 'st-ana-segments', id: seg.segmentNumber },
          { hover: true }
        );
        hoveredFeatureNumRef.current = seg.segmentNumber;
      }
    }

    if (selectedFeatureNumRef.current !== null) {
      map.setFeatureState(
        { source: 'st-ana-segments', id: selectedFeatureNumRef.current },
        { selected: false }
      );
      selectedFeatureNumRef.current = null;
    }
    if (selectedSegmentId) {
      const seg = (analytics?.segments || []).find((s) => s.id === selectedSegmentId);
      if (seg) {
        map.setFeatureState(
          { source: 'st-ana-segments', id: seg.segmentNumber },
          { selected: true }
        );
        selectedFeatureNumRef.current = seg.segmentNumber;
      }
    }
  }, [mapReady, hoveredSegmentId, selectedSegmentId, analytics?.segments]);

  // Smooth zoom/center to single selected segment when Locate on Map is triggered
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !isOpen || !selectedSegmentId || mapFocusSeq === 0) return;
    const seg = (analytics?.segments || []).find((s) => s.id === selectedSegmentId);
    if (!seg) return;
    const bounds = buildCombinedBounds([seg]);
    if (!bounds) return;
    const timer = window.setTimeout(() => {
      try {
        map.resize();
        map.fitBounds(bounds, {
          padding: { top: 82, right: 64, bottom: 82, left: 64 },
          duration: reducedMotion ? 0 : 480,
          maxZoom: 15.2,
        });
      } catch {
        // Ignore fitBounds error
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [mapReady, isOpen, selectedSegmentId, mapFocusSeq, analytics?.segments, reducedMotion]);

  // Smooth fitBounds for multi-segment group highlights (e.g. histogram bar, risk factor, uncertainty band)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !isOpen || focusGroupSeq === 0) return;
    const targetSegs =
      Array.isArray(highlightedSegmentIds) && highlightedSegmentIds.length > 0
        ? (analytics?.segments || []).filter((s) => highlightedSegmentIds.includes(s.id))
        : analytics?.segments || [];
    const bounds = buildCombinedBounds(targetSegs);
    if (!bounds) return;
    const timer = window.setTimeout(() => {
      try {
        map.resize();
        map.fitBounds(bounds, {
          padding: { top: 72, right: 54, bottom: 72, left: 54 },
          duration: reducedMotion ? 0 : 480,
          maxZoom: targetSegs.length === 1 ? 15.2 : 14.2,
        });
      } catch {
        // Ignore fitBounds error
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [mapReady, isOpen, focusGroupSeq, highlightedSegmentIds, analytics?.segments, reducedMotion]);

  // Satellite imagery toggle via project's consistent resolveActiveSatelliteProvider()
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return undefined;

    if (mapMode !== 'satellite') {
      try {
        if (map.getLayer('st-ana-sat-layer')) map.setLayoutProperty('st-ana-sat-layer', 'visibility', 'none');
        applyLightBasemapPolish(map, false);
      } catch {
        // Ignore layer toggle error
      }
      setSatState((prev) => ({ ...prev, status: 'idle', error: null }));
      return undefined;
    }

    let cancelled = false;
    setSatState((prev) => ({ ...prev, status: 'loading', error: null }));

    resolveActiveSatelliteProvider()
      .then((provider) => {
        if (cancelled || !mapRef.current) return;
        const m = mapRef.current;
        if (!provider || !provider.tiles?.length) {
          setSatState((prev) => ({
            ...prev,
            status: 'error',
            error: 'Satellite imagery temporarily unavailable — Street Map retained.',
          }));
          return;
        }

        try {
          if (m.getLayer('st-ana-sat-layer')) m.removeLayer('st-ana-sat-layer');
          if (m.getSource('st-ana-sat')) m.removeSource('st-ana-sat');

          m.addSource('st-ana-sat', {
            type: 'raster',
            tiles: provider.tiles,
            tileSize: provider.tileSize || 256,
            maxzoom: provider.maxzoom || 19,
            attribution: provider.attribution || '',
          });

          const beforeId = m.getLayer('st-ana-casing') ? 'st-ana-casing' : undefined;
          m.addLayer(
            {
              id: 'st-ana-sat-layer',
              type: 'raster',
              source: 'st-ana-sat',
              paint: { 'raster-opacity': 1, 'raster-fade-duration': 150 },
            },
            beforeId
          );

          applyLightBasemapPolish(m, true);
          setSatState((prev) => ({
            ...prev,
            status: 'loaded',
            attribution: provider.attribution || 'Satellite imagery',
            error: null,
          }));
        } catch {
          setSatState((prev) => ({
            ...prev,
            status: 'error',
            error: 'Unable to attach satellite layer — Street Map retained.',
          }));
        }
      })
      .catch(() => {
        if (cancelled) return;
        setSatState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Satellite provider unreachable — Street Map retained.',
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [mapMode, mapReady, satState.retrySeq]);

  const highlightedCount = Array.isArray(highlightedSegmentIds) ? highlightedSegmentIds.length : 0;

  return (
    <div
      data-analytics-map-card="true"
      className={`flex flex-col overflow-hidden rounded-[20px] border border-[#E3A7AF]/85 bg-[#FFFDFB] shadow-[0_14px_38px_rgba(69,38,55,0.1)] ${heightClass}`}
    >
      {/* Compact Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3A7AF]/60 bg-[#FFF5F2] px-4 py-2.5 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-editorial text-[16.5px] font-semibold text-[#452637] truncate">
              {title}
            </h3>
            {highlightedCount > 1 && (
              <span className="shrink-0 rounded-[7px] border border-[#B83F59]/35 bg-[#FFE5E5] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#B83F59] tabular-nums">
                {highlightedCount} stretches
              </span>
            )}
          </div>
          {contextNote && (
            <p className="mt-0.5 truncate text-[11.5px] text-[#6E4458]">{contextNote}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!mapInitError && (
            <div
              role="group"
              aria-label="Map basemap mode"
              className="inline-flex items-center rounded-[9px] border border-[#E3A7AF] bg-[#FFFDFB] p-0.5"
            >
              <button
                type="button"
                aria-pressed={mapMode === 'street'}
                onClick={() => setMapMode('street')}
                className={`st-focus-ring inline-flex items-center gap-1 rounded-[7px] px-2 py-1 text-[11.5px] font-semibold cursor-pointer transition-colors ${
                  mapMode === 'street'
                    ? 'bg-[#B83F59] text-[#FFFDFB]'
                    : 'text-[#6E4458] hover:text-[#452637]'
                }`}
              >
                <MapIcon className="h-3 w-3" />
                <span>Street</span>
              </button>
              <button
                type="button"
                aria-pressed={mapMode === 'satellite'}
                onClick={() => setMapMode('satellite')}
                className={`st-focus-ring inline-flex items-center gap-1 rounded-[7px] px-2 py-1 text-[11.5px] font-semibold cursor-pointer transition-colors ${
                  mapMode === 'satellite'
                    ? 'bg-[#B83F59] text-[#FFFDFB]'
                    : 'text-[#6E4458] hover:text-[#452637]'
                }`}
              >
                <Satellite className="h-3 w-3" />
                <span>Satellite</span>
              </button>
            </div>
          )}

          {!mapInitError && (
            <FitSurveyButton onClick={() => fitCorridorBounds(true)} label="Fit" />
          )}

          {onClose && (
            <CloseInstrumentButton
              onClick={onClose}
              ariaLabel="Close corridor map split view"
              label="Close"
            />
          )}
        </div>
      </div>

      {/* Main Map Canvas Area (WebGL1 MapLibre OR Seamless 2D SVG Fallback) */}
      <div className="relative flex-1 min-h-[340px] w-full bg-[#F5EFEA]">
        {mapInitError ? (
          <CorridorSvgFallbackMap
            segments={segmentsGeoJson.features.map((f) => ({
              id: f.properties.id,
              coordinates: f.geometry.coordinates,
              color: f.properties.color,
              dimmed: f.properties.dimmed === 1,
            }))}
            landmarks={(analytics?.landmarks || []).map((lm) => ({
              ...lm,
              coordinates: lm.coord || lm.coordinates,
            }))}
            selectedSegmentId={selectedSegmentId}
            hoveredSegmentId={hoveredSegmentId}
            onSelectSegment={(segId) => setAnalyticsSelectedSegment(segId, { focusMap: false })}
            onHoverSegment={(segId) => setAnalyticsHoveredSegment(segId)}
          />
        ) : (
          <>
            <div ref={containerRef} className="h-full w-full" />
            {!mapReady && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#FFF5F2]/80 text-[13px] font-medium text-[#452637]">
                Initialising corridor map…
              </div>
            )}
          </>
        )}

        {/* Active Segment Synchronised Readout + Details Action */}
        {activeSegment && (
          <div className="pointer-events-auto absolute left-3 top-3 z-10 max-w-[290px] rounded-[13px] border border-[#E3A7AF] bg-[#FFFDFB]/97 px-3.5 py-2.5 text-xs text-[#452637] shadow-[0_12px_30px_rgba(69,38,55,0.15)]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-editorial text-[15px] font-semibold tabular-nums text-[#452637]">
                Segment {activeSegment.segmentNumber}
              </span>
              <span
                className="text-[11px] font-semibold"
                style={{ color: DECISION_META[activeSegment.decision]?.color }}
              >
                {DECISION_META[activeSegment.decision]?.shortLabel}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[12px] text-[#6E4458]">
              {activeSegment.roadContext}
            </div>
            <div className="mt-1.5 flex items-center gap-3 font-mono text-[11px] text-[#6E4458] tabular-nums">
              <span>
                {activeSegment.startKm.toFixed(2)}–{activeSegment.endKm.toFixed(2)} km
              </span>
              <span>
                Op{' '}
                <strong className="text-[#0284C7]">
                  {activeSegment.operatingSpeedKmh !== null
                    ? `${activeSegment.operatingSpeedKmh}`
                    : '—'}
                </strong>
              </span>
              <span>
                Bench{' '}
                <strong className="text-[#0E7A56]">
                  {activeSegment.preliminaryBenchmarkKmh !== null
                    ? `${activeSegment.preliminaryBenchmarkKmh}`
                    : '—'}
                </strong>
              </span>
            </div>
            {nearbyLandmarks.length > 0 && (
              <div className="mt-1 truncate text-[10.5px] text-[#8F6074]">
                Near: {nearbyLandmarks.map((l) => l.label).join(' · ')}
              </div>
            )}
            {onInspectSegment && (
              <div className="mt-2 pt-2 border-t border-[#E3A7AF]/45 flex justify-end">
                <button
                  type="button"
                  onClick={() => onInspectSegment(activeSegment.id)}
                  className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-[7px] border border-[#E3A7AF] bg-[#FFF5F2] px-2 py-0.5 text-[11px] font-semibold text-[#B83F59] hover:bg-[#FFE5E5] cursor-pointer"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>Full Evidence</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Map Zoom / North Controls */}
        {!mapInitError && (
          <div className="absolute right-3 top-3 z-10 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn({ duration: reducedMotion ? 0 : 220 })}
              aria-label="Zoom in map"
              title="Zoom in"
              className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-[9px] border border-[#E3A7AF] bg-[#FFFDFB]/96 text-[#452637] shadow-sm hover:bg-[#FFE5E5] hover:text-[#B83F59] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut({ duration: reducedMotion ? 0 : 220 })}
              aria-label="Zoom out map"
              title="Zoom out"
              className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-[9px] border border-[#E3A7AF] bg-[#FFFDFB]/96 text-[#452637] shadow-sm hover:bg-[#FFE5E5] hover:text-[#B83F59] cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: reducedMotion ? 0 : 260 })
              }
              aria-label="Reset map north"
              title="Reset north"
              className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-[9px] border border-[#E3A7AF] bg-[#FFFDFB]/96 text-[#452637] shadow-sm hover:bg-[#FFE5E5] hover:text-[#B83F59] cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Discreet Satellite Retry Notification */}
        {mapMode === 'satellite' && satState.error && (
          <div className="pointer-events-auto absolute left-1/2 top-3 z-20 -translate-x-1/2 flex max-w-[min(360px,calc(100%-88px))] items-center gap-2 rounded-xl border border-[#FFB547] bg-[#FFF7E6] px-3 py-1.5 text-[11.5px] text-[#92400E] shadow-lg">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
            <span className="truncate">{satState.error}</span>
            <button
              type="button"
              onClick={() => setSatState((p) => ({ ...p, retrySeq: p.retrySeq + 1 }))}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FFB547] px-2 py-0.5 text-[11px] font-bold text-[#452637] cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Clean Legend Footer + Attribution */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 z-10 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#E3A7AF]/85 bg-[#FFFDFB]/95 px-3 py-1.5 text-[11px] text-[#452637] shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            {visualMode === 'night' ? (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#818CF8]" />
                  Priority night
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#6366F1]" />
                  Frontage / curve
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#94A3B8]" />
                  Other
                </span>
              </>
            ) : visualMode === 'exceedance' ? (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />≤ Bench
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FFB547]" />
                  +1–5
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FF8A3D]" />
                  +6–12
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FF4D61]" />
                  &gt;+12 km/h
                </span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#35E5AA]" />
                  Monitor
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FFB547]" />
                  Verify
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FF4D61]" />
                  Priority
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#A3AAB8]" />
                  Unassessed
                </span>
              </>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[10.5px] text-[#8F6074]">
            {mapMode === 'satellite' && satState.status === 'loading' ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-[#B83F59]" />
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
