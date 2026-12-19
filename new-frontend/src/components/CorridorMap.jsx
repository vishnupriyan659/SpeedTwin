import React, { Suspense, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import * as turf from '@turf/turf';
import { motion, AnimatePresence } from 'motion/react';
import {
  GraduationCap,
  Cross,
  GitFork,
  Bus,
  Footprints,
  Box,
  AlertTriangle,
  Loader2,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  X,
} from 'lucide-react';
import {
  DECISION_META,
  getSegmentColour,
} from '../adapters/previewDataAdapter.js';
import {
  SATELLITE_PROVIDER,
  STREET_STYLE_URL,
  resolveActiveSatelliteProvider,
} from '../adapters/tileTextureLoader.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import {
  MOTION_EASE,
  MOTION_DURATION,
  TOOLTIP_VARIANTS,
} from '../motion/motionTokens.js';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { useAppStore } from '../store/useAppStore.js';
import { getHighlightedRiskColor } from '../utils/segmentHighlightColor.js';

// Retain underlying 3D Digital Twin implementation behind disabled feature flag;
// never imported, mounted, or initialised when ENABLE_3D_DIGITAL_TWIN is false.
const CorridorDigitalTwin3D = FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN
  ? React.lazy(() => import('./CorridorDigitalTwin3D.jsx'))
  : null;

if (typeof window !== 'undefined' && typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
}

function PoiBadgeIcon({ type }) {
  const cls = 'h-3 w-3 shrink-0';
  if (type === 'school') return <GraduationCap className={`${cls} text-[#FFB547]`} />;
  if (type === 'hospital') return <Cross className={`${cls} text-[#FF4757]`} />;
  if (type === 'junction') return <GitFork className={`${cls} text-[#35DFC0]`} />;
  if (type === 'bus_stop') return <Bus className={`${cls} text-[#3478F6]`} />;
  return <Footprints className={`${cls} text-[#CFE0E4]`} />;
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

function createChevronImageData() {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(8, 6);
  ctx.lineTo(16, 12);
  ctx.lineTo(8, 18);
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

/**
 * Tune OpenFreeMap Liberty into a crisp daytime street map.
 * Only switches label contrast to satellite-white when verified satellite imagery is actively rendering!
 */
function applyDaytimeStreetPolish(map, satelliteActive) {
  const layers = map.getStyle()?.layers || [];
  layers.forEach((layer) => {
    const id = layer.id || '';
    if (id.startsWith('st-')) return;

    try {
      if (layer.type === 'background') {
        map.setPaintProperty(id, 'background-color', satelliteActive ? '#031C24' : '#F4F6F4');
      } else if (layer.type === 'fill') {
        const low = id.toLowerCase();
        if (low.includes('water')) {
          map.setPaintProperty(id, 'fill-color', '#A9D5FA');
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
            low.includes('wood') || low.includes('forest') ? '#CFE7CB' : '#D9ECD6'
          );
        } else if (low.includes('building')) {
          map.setPaintProperty(id, 'fill-color', '#E4E8EC');
          if (layer.paint && 'fill-outline-color' in layer.paint) {
            map.setPaintProperty(id, 'fill-outline-color', '#D1D8E0');
          }
        }
      } else if (layer.type === 'line') {
        const low = id.toLowerCase();
        if (low.includes('waterway') || low.includes('river')) {
          map.setPaintProperty(id, 'line-color', '#95C8F5');
        } else if (low.includes('casing')) {
          map.setPaintProperty(id, 'line-color', '#C5CFD9');
        } else if (
          low.includes('road') ||
          low.includes('highway') ||
          low.includes('street') ||
          low.includes('path')
        ) {
          if (low.includes('motorway') || low.includes('trunk')) {
            map.setPaintProperty(id, 'line-color', '#FFE8A3');
          } else if (low.includes('primary')) {
            map.setPaintProperty(id, 'line-color', '#FFF4C7');
          } else {
            map.setPaintProperty(id, 'line-color', '#FFFFFF');
          }
        }
      } else if (layer.type === 'symbol') {
        if (layer.layout && 'text-field' in layer.layout) {
          map.setPaintProperty(id, 'text-color', satelliteActive ? '#F4F8FA' : '#243442');
          map.setPaintProperty(
            id,
            'text-halo-color',
            satelliteActive ? 'rgba(3, 28, 36, 0.92)' : 'rgba(255, 255, 255, 0.92)'
          );
          map.setPaintProperty(id, 'text-halo-width', satelliteActive ? 1.5 : 1.2);
        }
      }
    } catch {
      // Skip incompatible paint expressions
    }
  });
}

function classifyTileError(err) {
  const status = err?.status || err?.error?.status;
  const msg = String(err?.error?.message || err?.message || '');
  if (status === 401 || status === 403 || /\b(401|403)\b/.test(msg)) {
    return 'HTTP 401/403 — Imagery provider restricted access';
  }
  if (status === 404 || /\b404\b/.test(msg)) {
    return 'HTTP 404 — Tile unavailable at this zoom';
  }
  if (/timeout|timed out|abort/i.test(msg)) {
    return 'Timeout — Imagery server did not respond';
  }
  return 'Network / CORS — Unable to fetch satellite tiles';
}

function isPoiVisibleByFilters(poi, st) {
  if (poi.type === 'school' || poi.type === 'hospital') return st.showSchoolsHospitals;
  if (poi.type === 'junction') return st.showJunctions;
  return st.showPois;
}

/**
 * SpeedTwin Overview Geospatial Engine
 *
 * Unifies Street Map, Satellite, and 3D Digital Twin over the shared OSM GeoJSON dataset
 * with lightweight MapLibre feature-state hover synchronisation and verified satellite fallback.
 */
export default function CorridorMap({ bundle }) {
  const wrapperRef = useRef(null);
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const styleReadyRef = useRef(false);
  const satTileCountRef = useRef(0);
  const satTimeoutRef = useRef(null);
  const mountedSatTemplateRef = useRef(null);
  const prevHoveredFeatureIdRef = useRef(null);
  const hoverPanTimerRef = useRef(null);
  const hoverLeaveTimerRef = useRef(null);
  const tracedCorridorIdRef = useRef(null);
  const traceRafRef = useRef(null);
  const pulseRafRef = useRef(null);
  const boundaryRafRef = useRef(null);

  const reducedMotion = useReducedMotionPref();
  const introComplete = useAppStore((s) => s.introComplete);
  const mapMode = useAppStore((s) => s.mapMode);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.hoveredSegmentId);
  const hoveredDecisionCategory = useAppStore((s) => s.hoveredDecisionCategory);
  const colourMode = useAppStore((s) => s.colourMode);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const showSafetyZones = useAppStore((s) => s.showSafetyZones);
  const showPois = useAppStore((s) => s.showPois);
  const showSchoolsHospitals = useAppStore((s) => s.showSchoolsHospitals);
  const showJunctions = useAppStore((s) => s.showJunctions);
  const showLabels = useAppStore((s) => s.showLabels);
  const labelMode = useAppStore((s) => s.labelMode);
  const labelFontSize = useAppStore((s) => s.labelFontSize);
  const reducedMotionOverride = useAppStore((s) => s.reducedMotionOverride);
  const cameraCommand = useAppStore((s) => s.cameraCommand);
  const imageryStatus = useAppStore((s) => s.imageryStatus);

  const selectSegment = useAppStore((s) => s.selectSegment);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const inspectSegmentIn3D = useAppStore((s) => s.inspectSegmentIn3D);
  const setHoveredSegment = useAppStore((s) => s.setHoveredSegment);
  const setHoveredDecisionCategory = useAppStore((s) => s.setHoveredDecisionCategory);
  const toggleDecisionFilter = useAppStore((s) => s.toggleDecisionFilter);
  const setCameraState = useAppStore((s) => s.setCameraState);
  const setImageryStatus = useAppStore((s) => s.setImageryStatus);
  const retrySatelliteImagery = useAppStore((s) => s.retrySatelliteImagery);

  const [screenOverlayItems, setScreenOverlayItems] = useState([]);
  const [hoverOverlay, setHoverOverlay] = useState(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [mapInitError, setMapInitError] = useState(null);
  const [styleReadySeq, setStyleReadySeq] = useState(0);
  const [routeRevealReady, setRouteRevealReady] = useState(false);

  const selectedSegment = useMemo(
    () => bundle?.segments?.find((s) => s.id === selectedSegmentId) || null,
    [bundle, selectedSegmentId]
  );

  const hoveredSegment = useMemo(
    () => bundle?.segments?.find((s) => s.id === hoveredSegmentId) || null,
    [bundle, hoveredSegmentId]
  );

  const stateRef = useRef({});
  stateRef.current = {
    bundle,
    mapMode,
    selectedSegmentId,
    selectedSegment,
    hoveredSegmentId,
    hoveredSegment,
    hoveredDecisionCategory,
    colourMode,
    decisionFilter,
    useSyntheticSpeedDemo,
    showSafetyZones,
    showPois,
    showSchoolsHospitals,
    showJunctions,
    showLabels,
    labelMode,
    labelFontSize,
    reducedMotionOverride,
    imageryStatus,
  };

  // --- SHARED GEOJSON BUILDERS (Independent of hover — hover uses lightweight feature-state!) ---
  const buildSegmentsGeoJson = useCallback(() => {
    const st = stateRef.current;
    if (!st.bundle) return { type: 'FeatureCollection', features: [] };
    const hasSelection = Boolean(st.selectedSegmentId);
    return {
      type: 'FeatureCollection',
      features: st.bundle.segments.map((seg) => {
        const isSel = seg.id === st.selectedSegmentId;
        const isFilteredOut =
          st.decisionFilter !== 'ALL' && seg.decision !== st.decisionFilter && !isSel;
        const baseColor = getSegmentColour(seg, st.colourMode, st.useSyntheticSpeedDemo);
        return {
          type: 'Feature',
          id: seg.segmentNumber,
          properties: {
            id: seg.id,
            segmentNumber: seg.segmentNumber,
            roadContext: seg.roadContext,
            decision: seg.decision,
            color: baseColor,
            hoverColor: getHighlightedRiskColor(baseColor),
            isSelected: isSel,
            isDimmed: isFilteredOut || (hasSelection && !isSel),
          },
          geometry: {
            type: 'LineString',
            coordinates: seg.coordinates,
          },
        };
      }),
    };
  }, []);

  const buildCorridorFlowLineGeoJson = useCallback(() => {
    const st = stateRef.current;
    if (!st.bundle?.corridorLine) return { type: 'FeatureCollection', features: [] };
    return {
      type: 'FeatureCollection',
      features: [st.bundle.corridorLine],
    };
  }, []);

  const buildSafetyZonesGeoJson = useCallback(() => {
    const st = stateRef.current;
    if (!st.bundle) return { type: 'FeatureCollection', features: [] };
    return {
      type: 'FeatureCollection',
      features: (st.bundle.safetyZones || [])
        .filter((zone) => Boolean(zone?.polygon?.geometry))
        .map((zone) => ({
          ...zone.polygon,
          properties: {
            id: zone.id,
            name: zone.name,
            color: DECISION_META[zone.severity]?.color || '#FFB547',
            isActive: st.selectedSegment?.safetyZoneId === zone.id,
          },
        })),
    };
  }, []);

  const buildEndpointsGeoJson = useCallback(() => {
    const st = stateRef.current;
    if (!st.bundle) return { type: 'FeatureCollection', features: [] };
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            label: st.bundle.corridor.startLabel,
            kind: 'start',
            color: '#35DFC0',
          },
          geometry: { type: 'Point', coordinates: st.bundle.corridor.startCoord },
        },
        {
          type: 'Feature',
          properties: {
            label: st.bundle.corridor.endLabel,
            kind: 'end',
            color: '#3478F6',
          },
          geometry: { type: 'Point', coordinates: st.bundle.corridor.endCoord },
        },
      ],
    };
  }, []);

  // --- PROJECT HOVERED SEGMENT GEOGRAPHICAL TOOLTIP / OFF-SCREEN DIRECTIONAL INDICATOR ---
  const recomputeHoverOverlay = useCallback(() => {
    const map = mapRef.current;
    const st = stateRef.current;
    if (!map || !st.bundle || st.mapMode === '3d' || !st.hoveredSegment) {
      setHoverOverlay(null);
      return;
    }

    const seg = st.hoveredSegment;
    const canvas = map.getCanvas();
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const pt = map.project(seg.gpsMid);
    const segColor = getSegmentColour(seg, st.colourMode, st.useSyntheticSpeedDemo);
    const meta = DECISION_META[seg.decision] || DECISION_META.CANNOT_ASSESS;

    const margin = 26;
    const isOffscreen =
      pt.x < margin || pt.x > w - margin || pt.y < margin || pt.y > h - margin;

    if (isOffscreen) {
      // Compute edge-clamped directional indicator pointing cleanly toward the hovered segment
      const cx = w / 2;
      const cy = h / 2;
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      let edge = 'right';
      if (Math.abs(dx) > Math.abs(dy)) {
        edge = dx < 0 ? 'left' : 'right';
      } else {
        edge = dy < 0 ? 'top' : 'bottom';
      }
      setHoverOverlay({
        offscreen: true,
        edge,
        segment: seg,
        color: segColor,
        meta,
      });
      return;
    }

    // Position intelligently above or below road midpoint so it never covers the highlighted road
    const placeBelow = pt.y < 145;
    const clampedX = Math.max(124, Math.min(w - 124, pt.x));
    setHoverOverlay({
      offscreen: false,
      x: clampedX,
      anchorX: pt.x,
      y: pt.y,
      placeBelow,
      segment: seg,
      color: segColor,
      meta,
    });
  }, []);

  // --- COLLISION-FREE LABEL & POI PROJECTOR ---
  const recomputeScreenOverlays = useCallback(() => {
    const map = mapRef.current;
    const st = stateRef.current;
    if (!map || !st.bundle || st.mapMode === '3d') return;

    const canvas = map.getCanvas();
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const zoom = map.getZoom();
    const mode = st.labelMode || (st.showLabels ? 'minimal' : 'hidden');
    const candidates = [];

    if (st.selectedSegment && mode !== 'hidden') {
      const pt = map.project(st.selectedSegment.gpsMid);
      candidates.push({
        id: 'selected-segment-label',
        kind: 'selected',
        priority: 100,
        text: `Seg ${st.selectedSegment.segmentNumber} · ${st.selectedSegment.roadContext}`,
        color: getSegmentColour(st.selectedSegment, st.colourMode, st.useSyntheticSpeedDemo),
        x: pt.x,
        y: pt.y,
        stemHeight: 24,
      });
    }

    if (mode === 'minimal' || mode === 'detailed') {
      const startPt = map.project(st.bundle.corridor.startCoord);
      candidates.push({
        id: 'corridor-start',
        kind: 'endpoint',
        accent: '#35DFC0',
        priority: 82,
        text: `Start · ${st.bundle.corridor.startLabel}`,
        x: startPt.x,
        y: startPt.y,
        stemHeight: 16,
      });

      const endPt = map.project(st.bundle.corridor.endCoord);
      candidates.push({
        id: 'corridor-end',
        kind: 'endpoint',
        accent: '#3478F6',
        priority: 82,
        text: `End · ${st.bundle.corridor.endLabel}`,
        x: endPt.x,
        y: endPt.y,
        stemHeight: 16,
      });
    }

    const anyPoiEnabled = st.showSchoolsHospitals || st.showJunctions || st.showPois;
    if (anyPoiEnabled) {
      st.bundle.landmarks.forEach((lm) => {
        if (!isPoiVisibleByFilters(lm, st)) return;
        const isNearby =
          st.selectedSegment &&
          Math.abs(lm.segmentNumber - st.selectedSegment.segmentNumber) <= 7;

        if (mode === 'selected' && !isNearby) return;
        if (mode === 'minimal' && st.selectedSegment && !isNearby) return;
        if (mode === 'minimal' && !st.selectedSegment && zoom < 12.6 && lm.type === 'bus_stop') {
          return;
        }

        const pt = map.project(lm.gpsPos);
        const seg = st.bundle.segments.find((s) => s.segmentNumber === lm.segmentNumber);
        const typePriority =
          lm.type === 'hospital' || lm.type === 'school'
            ? 74
            : lm.type === 'junction'
              ? 68
              : 54;

        candidates.push({
          id: lm.id,
          kind: 'poi',
          poiType: lm.type,
          isNearby: Boolean(isNearby),
          priority: isNearby ? 92 : typePriority,
          text: lm.label || lm.name || 'Road Landmark',
          detail: lm.detail || '',
          segmentId: seg?.id || null,
          x: pt.x,
          y: pt.y,
          stemHeight: 14,
        });
      });
    }

    candidates.sort((a, b) => b.priority - a.priority);

    const acceptedBoxes = [];
    const fontSize = st.labelFontSize || 11;
    const charW = fontSize * 0.62;
    const boxH = fontSize + 10;
    const pad = 6;
    const resolved = [];

    for (const item of candidates) {
      if (item.x < 16 || item.x > w - 16 || item.y < 24 || item.y > h - 16) continue;
      const allowText =
        item.kind === 'selected'
          ? mode !== 'hidden'
          : mode === 'detailed' ||
            (mode === 'minimal' &&
              (item.kind === 'endpoint' || item.priority >= 68 || zoom >= 14.2)) ||
            (mode === 'selected' && item.priority >= 90);

      const textStr = String(item.text || '');
      const labelW = allowText
        ? Math.min(220, Math.max(48, textStr.length * charW + (item.kind === 'poi' ? 28 : 20)))
        : 24;
      const labelH = allowText ? boxH : 24;
      const bottomY = item.y - item.stemHeight;

      const box = {
        left: item.x - labelW / 2 - pad,
        right: item.x + labelW / 2 + pad,
        top: bottomY - labelH - pad,
        bottom: bottomY + pad,
      };

      const collides = acceptedBoxes.some(
        (b) => !(box.right < b.left || box.left > b.right || box.bottom < b.top || box.top > b.bottom)
      );

      if (collides) {
        if (item.kind === 'poi') {
          const iconBox = {
            left: item.x - 13,
            right: item.x + 13,
            top: item.y - 13,
            bottom: item.y + 13,
          };
          const iconCollides = acceptedBoxes.some(
            (b) =>
              !(
                iconBox.right < b.left ||
                iconBox.left > b.right ||
                iconBox.bottom < b.top ||
                iconBox.top > b.bottom
              )
          );
          if (!iconCollides) {
            acceptedBoxes.push(iconBox);
            resolved.push({ ...item, showText: false });
          }
        }
        continue;
      }

      acceptedBoxes.push(box);
      resolved.push({ ...item, showText: allowText });
    }

    setScreenOverlayItems(resolved);
    recomputeHoverOverlay();
  }, [recomputeHoverOverlay]);

  const syncBasemapLabels = useCallback((map, st) => {
    const mode = st.labelMode || (st.showLabels ? 'minimal' : 'hidden');
    const styleLayers = map.getStyle()?.layers || [];
    styleLayers.forEach((layer) => {
      if (layer.type === 'symbol' && !layer.id.startsWith('st-')) {
        const low = layer.id.toLowerCase();
        let visible = true;
        if (mode === 'hidden' || mode === 'selected') {
          visible = false;
        } else if (mode === 'minimal') {
          visible = !low.includes('poi');
        } else {
          visible = true;
        }
        try {
          map.setLayoutProperty(layer.id, 'visibility', visible ? 'visible' : 'none');
        } catch {
          // Ignore locked layers
        }
      }
    });
  }, []);

  /**
   * Mounts or updates the active verified satellite raster source cleanly BELOW labels & highway overlays.
   */
  const mountSatelliteLayer = useCallback((map, provider, visible) => {
    if (!map || !provider?.tileUrlTemplate) return;

    const needsReplace =
      mountedSatTemplateRef.current !== provider.tileUrlTemplate ||
      !map.getSource('st-satellite-source');

    if (needsReplace) {
      if (map.getLayer('st-satellite-raster')) {
        map.removeLayer('st-satellite-raster');
      }
      if (map.getSource('st-satellite-source')) {
        map.removeSource('st-satellite-source');
      }

      map.addSource('st-satellite-source', {
        type: 'raster',
        tiles: [provider.tileUrlTemplate],
        tileSize: provider.tileSize || 256,
        minzoom: provider.minZoom || 10,
        maxzoom: provider.nativeMaxZoom || 18,
        attribution: provider.attribution,
      });

      const styleLayers = map.getStyle()?.layers || [];
      const insertBeforeLayer =
        styleLayers.find((l) => l.type === 'symbol' && l.id && !l.id.startsWith('st-')) ||
        styleLayers.find((l) => l.id && l.id.startsWith('st-'));

      map.addLayer(
        {
          id: 'st-satellite-raster',
          type: 'raster',
          source: 'st-satellite-source',
          layout: {
            visibility: visible ? 'visible' : 'none',
          },
          paint: {
            'raster-opacity': 1,
            'raster-fade-duration': 180,
          },
        },
        insertBeforeLayer?.id
      );

      mountedSatTemplateRef.current = provider.tileUrlTemplate;
      satTileCountRef.current = 0;
    } else if (map.getLayer('st-satellite-raster')) {
      map.setLayoutProperty('st-satellite-raster', 'visibility', visible ? 'visible' : 'none');
    }
  }, []);

  // --- PERMANENT OVERLAY LAYER INJECTION ---
  const ensureCustomLayers = useCallback(
    (map) => {
      if (!map) return;
      const st = stateRef.current;

      // Always start in clean daytime Street Map appearance (never dark until satellite tiles are active!)
      applyDaytimeStreetPolish(map, false);

      if (!map.hasImage('st-chevron')) {
        try {
          map.addImage('st-chevron', createChevronImageData(), { pixelRatio: 2 });
        } catch {
          // Image already added
        }
      }

      // 1. Safety Review Zone Polygons
      if (!map.getSource('st-safety-zones')) {
        map.addSource('st-safety-zones', {
          type: 'geojson',
          data: buildSafetyZonesGeoJson(),
        });
      }
      if (!map.getLayer('st-safety-zones-fill')) {
        map.addLayer({
          id: 'st-safety-zones-fill',
          type: 'fill',
          source: 'st-safety-zones',
          layout: { visibility: st.showSafetyZones ? 'visible' : 'none' },
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': ['case', ['get', 'isActive'], 0.22, 0.11],
          },
        });
      }
      if (!map.getLayer('st-safety-zones-outline')) {
        map.addLayer({
          id: 'st-safety-zones-outline',
          type: 'line',
          source: 'st-safety-zones',
          layout: { visibility: st.showSafetyZones ? 'visible' : 'none' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['case', ['get', 'isActive'], 2.4, 1.5],
            'line-dasharray': [2, 2],
            'line-opacity': 0.85,
          },
        });
      }

      // 2. CONTINUOUS CURVED HIGHWAY OVERLAY (pure semantic risk colour, zero borders/dots/halos)
      if (!map.getSource('st-corridor-segments')) {
        map.addSource('st-corridor-segments', {
          type: 'geojson',
          data: buildSegmentsGeoJson(),
        });
      }

      // Main colour-coded highway centerline (smoothly expands ~1.6x and brightens in its own risk colour)
      if (!map.getLayer('st-segments-core')) {
        map.addLayer({
          id: 'st-segments-core',
          type: 'line',
          source: 'st-corridor-segments',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              ['get', 'hoverColor'],
              ['get', 'isSelected'],
              ['get', 'hoverColor'],
              ['get', 'color'],
            ],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              11,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                8.4,
                ['get', 'isSelected'],
                7.6,
                5.2,
              ],
              14,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                12.2,
                ['get', 'isSelected'],
                11.0,
                7.5,
              ],
              17,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                17.6,
                ['get', 'isSelected'],
                16.0,
                11.0,
              ],
              19,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                22.4,
                ['get', 'isSelected'],
                20.5,
                14.0,
              ],
            ],
            'line-opacity': [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              1,
              ['get', 'isSelected'],
              1,
              ['get', 'isDimmed'],
              0.34,
              0.96,
            ],
            'line-width-transition': { duration: 170, delay: 0 },
            'line-opacity-transition': { duration: 170, delay: 0 },
            'line-color-transition': { duration: 170, delay: 0 },
          },
        });
      }

      // Subtle white directional flow chevrons (visible across corridor overview and detail zooms)
      if (!map.getSource('st-corridor-flow')) {
        map.addSource('st-corridor-flow', {
          type: 'geojson',
          data: buildCorridorFlowLineGeoJson(),
        });
      }
      if (!map.getLayer('st-corridor-chevrons')) {
        map.addLayer({
          id: 'st-corridor-chevrons',
          type: 'symbol',
          source: 'st-corridor-flow',
          minzoom: 11.5,
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 95,
            'icon-image': 'st-chevron',
            'icon-size': ['interpolate', ['linear'], ['zoom'], 11.5, 0.52, 16, 0.85],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
          paint: {
            'icon-opacity': 0.82,
          },
        });
      }

      // Generous invisible click/hover hit target
      if (!map.getLayer('st-segments-hit')) {
        map.addLayer({
          id: 'st-segments-hit',
          type: 'line',
          source: 'st-corridor-segments',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#FFFFFF',
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 20, 15, 28, 18, 36],
            'line-opacity': 0.001,
          },
        });
      }

      // Start & Destination corridor pins (overall corridor origin & destination markers preserved)
      if (!map.getSource('st-endpoints')) {
        map.addSource('st-endpoints', {
          type: 'geojson',
          data: buildEndpointsGeoJson(),
        });
      }
      if (!map.getLayer('st-endpoint-dots')) {
        map.addLayer({
          id: 'st-endpoint-dots',
          type: 'circle',
          source: 'st-endpoints',
          paint: {
            'circle-radius': 7,
            'circle-color': ['get', 'color'],
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2.5,
          },
        });
      }

      syncBasemapLabels(map, st);
      styleReadyRef.current = true;
    },
    [
      buildCorridorFlowLineGeoJson,
      buildEndpointsGeoJson,
      buildSafetyZonesGeoJson,
      buildSegmentsGeoJson,
      syncBasemapLabels,
    ]
  );

  // --- INITIALIZE PERSISTENT 2D MAPLIBRE ENGINE ---
  useEffect(() => {
    if (!mapContainerRef.current) return;

    let map;
    try {
      map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: STREET_STYLE_URL,
        center: [79.558, 11.926],
        zoom: 13.2,
        minZoom: 10.5,
        maxZoom: 18.8,
        maxPitch: 65,
        pitch: 0,
        bearing: 0,
        dragRotate: true,
        touchPitch: true,
        attributionControl: true,
        antialias: true,
      });
    } catch (err) {
      setMapInitError(err?.message || 'Unable to initialize WebGL MapLibre engine.');
      return;
    }

    mapRef.current = map;

    const handleStyleLoad = () => {
      mountedSatTemplateRef.current = null;
      ensureCustomLayers(map);
      const b = stateRef.current.bundle;
      if (b?.corridor?.bbox) {
        map.fitBounds(b.corridor.bbox, {
          padding: { top: 64, bottom: 64, left: 64, right: 64 },
          duration: 0,
        });
      }
      setStyleReadySeq((n) => n + 1);
      recomputeScreenOverlays();
    };

    map.on('style.load', handleStyleLoad);

    // Track real satellite tile loads cleanly
    map.on('sourcedata', (e) => {
      if (e.sourceId !== 'st-satellite-source') return;
      if (e.tile?.state === 'loaded') {
        satTileCountRef.current += 1;
        if (satTimeoutRef.current) {
          clearTimeout(satTimeoutRef.current);
          satTimeoutRef.current = null;
        }
        if (stateRef.current.mapMode === 'satellite') {
          applyDaytimeStreetPolish(map, true);
        }
        setImageryStatus({
          satelliteLoadState: 'loaded',
          satelliteTilesLoaded: satTileCountRef.current,
          satelliteErrorCategory: null,
          warning: null,
        });
      } else if (e.isSourceLoaded && satTileCountRef.current > 0) {
        setImageryStatus({
          satelliteLoadState: 'loaded',
          satelliteTilesLoaded: satTileCountRef.current,
        });
      }
    });

    // Honest error handling: if satellite tiles fail, preserve working Street Map!
    let usedFallback = false;
    map.on('error', (e) => {
      const msg = String(e?.error?.message || '');
      if (e?.sourceId === 'st-satellite-source') {
        if (satTileCountRef.current === 0) {
          const category = classifyTileError(e);
          if (map.getLayer('st-satellite-raster')) {
            map.setLayoutProperty('st-satellite-raster', 'visibility', 'none');
          }
          applyDaytimeStreetPolish(map, false);
          setImageryStatus({
            satelliteLoadState: 'error',
            satelliteErrorCategory: category,
            warning: category,
          });
        }
        return;
      }
      if (!usedFallback && !styleReadyRef.current && msg.includes('openfreemap')) {
        usedFallback = true;
        map.setStyle(buildFallbackStreetStyle());
      }
    });

    const onMove = () => {
      if (stateRef.current.mapMode === '3d') return;
      const z = map.getZoom();
      setCameraState({
        zoom: Number(z.toFixed(2)),
        bearing: Math.round(map.getBearing()),
        pitch: Math.round(map.getPitch()),
      });
      setImageryStatus({
        activeTileZoom: Math.min(SATELLITE_PROVIDER.nativeMaxZoom, Math.max(10, Math.round(z))),
      });
      recomputeScreenOverlays();
    };
    map.on('move', onMove);

    // Road hover & click interactions (synced with timeline & sidebar; debounced leave prevents flicker)
    map.on('mousemove', 'st-segments-hit', (e) => {
      if (hoverLeaveTimerRef.current) {
        clearTimeout(hoverLeaveTimerRef.current);
        hoverLeaveTimerRef.current = null;
      }
      map.getCanvas().style.cursor = 'pointer';
      const segId = e.features?.[0]?.properties?.id;
      if (segId && segId !== stateRef.current.hoveredSegmentId) {
        setHoveredSegment(segId);
      }
    });

    map.on('mouseleave', 'st-segments-hit', () => {
      map.getCanvas().style.cursor = '';
      if (hoverLeaveTimerRef.current) clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = setTimeout(() => {
        if (stateRef.current.hoveredSegmentId) {
          setHoveredSegment(null);
        }
      }, 45);
    });

    map.on('click', (e) => {
      if (!map.getLayer('st-segments-hit')) return;
      const hits = map.queryRenderedFeatures(e.point, { layers: ['st-segments-hit'] });
      if (hits.length > 0) {
        const segId = hits[0].properties?.id;
        if (segId) {
          selectSegment(segId, { focusCamera: true });
          return;
        }
      }
      if (stateRef.current.selectedSegmentId) {
        deselectSegment();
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
          recomputeScreenOverlays();
        } catch {
          // Ignore resize on destroyed instance
        }
      });
    });
    if (wrapperRef.current) ro.observe(wrapperRef.current);

    return () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (satTimeoutRef.current) clearTimeout(satTimeoutRef.current);
      if (hoverPanTimerRef.current) clearTimeout(hoverPanTimerRef.current);
      if (hoverLeaveTimerRef.current) clearTimeout(hoverLeaveTimerRef.current);
      if (traceRafRef.current) cancelAnimationFrame(traceRafRef.current);
      if (pulseRafRef.current) cancelAnimationFrame(pulseRafRef.current);
      if (boundaryRafRef.current) cancelAnimationFrame(boundaryRafRef.current);
      ro.disconnect();
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- RESOLVE & MOUNT VERIFIED SATELLITE PROVIDER WHEN ENTERING SATELLITE MODE OR RETRYING ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !bundle) return;

    if (mapMode !== 'satellite') {
      if (map.getLayer('st-satellite-raster')) {
        map.setLayoutProperty('st-satellite-raster', 'visibility', 'none');
      }
      if (mapMode === 'street') {
        applyDaytimeStreetPolish(map, false);
      }
      return;
    }

    let cancelled = false;
    setNoticeDismissed(false);
    setImageryStatus({
      satelliteLoadState: 'loading',
      satelliteErrorCategory: null,
      warning: null,
    });

    resolveActiveSatelliteProvider(bundle.corridor.centerGps, {
      forceRefresh: imageryStatus.retrySeq > 0,
    }).then((res) => {
      if (cancelled || !mapRef.current || stateRef.current.mapMode !== 'satellite') return;

      if (!res.ok || !res.provider) {
        // Preserve working Street Map visually when satellite imagery fails!
        if (map.getLayer('st-satellite-raster')) {
          map.setLayoutProperty('st-satellite-raster', 'visibility', 'none');
        }
        applyDaytimeStreetPolish(map, false);
        setImageryStatus({
          satelliteLoadState: 'error',
          satelliteErrorCategory: res.errorCategory || 'Unable to load satellite imagery.',
          primaryProviderNotice: res.primaryNotice,
          warning: res.errorCategory,
        });
        return;
      }

      // Mount verified active provider and display ONLY its real name & attribution
      mountSatelliteLayer(map, res.provider, true);
      applyDaytimeStreetPolish(map, true);

      setImageryStatus({
        provider: res.provider.name,
        attribution: res.provider.attribution,
        primaryProviderNotice: res.primaryNotice,
        satelliteErrorCategory: null,
        warning: null,
        satelliteLoadState: satTileCountRef.current > 0 ? 'loaded' : 'loading',
      });

      if (satTimeoutRef.current) clearTimeout(satTimeoutRef.current);
      satTimeoutRef.current = setTimeout(() => {
        if (satTileCountRef.current === 0 && stateRef.current.mapMode === 'satellite') {
          if (map.getLayer('st-satellite-raster')) {
            map.setLayoutProperty('st-satellite-raster', 'visibility', 'none');
          }
          applyDaytimeStreetPolish(map, false);
          setImageryStatus({
            satelliteLoadState: 'error',
            satelliteErrorCategory: `Timeout — ${res.provider.name} tiles did not respond`,
          });
        }
      }, 9000);
    });

    return () => {
      cancelled = true;
    };
  }, [mapMode, bundle, imageryStatus.retrySeq, mountSatelliteLayer, setImageryStatus]);

  // --- SYNC DATA, FILTERS & STYLES (Note: hover is NOT a dependency — zero GeoJSON rebuilds on hover!) ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !bundle) return;

    map.getSource('st-corridor-segments')?.setData(buildSegmentsGeoJson());
    map.getSource('st-corridor-flow')?.setData(buildCorridorFlowLineGeoJson());
    map.getSource('st-safety-zones')?.setData(buildSafetyZonesGeoJson());
    map.getSource('st-endpoints')?.setData(buildEndpointsGeoJson());

    if (mapMode !== '3d') {
      map.resize();
    }

    if (map.getLayer('st-safety-zones-fill')) {
      const zVis = showSafetyZones ? 'visible' : 'none';
      map.setLayoutProperty('st-safety-zones-fill', 'visibility', zVis);
      map.setLayoutProperty('st-safety-zones-outline', 'visibility', zVis);
    }

    syncBasemapLabels(map, stateRef.current);
    recomputeScreenOverlays();
  }, [
    bundle,
    mapMode,
    selectedSegment,
    selectedSegmentId,
    colourMode,
    decisionFilter,
    useSyntheticSpeedDemo,
    showSafetyZones,
    showPois,
    showSchoolsHospitals,
    showJunctions,
    showLabels,
    labelMode,
    labelFontSize,
    buildCorridorFlowLineGeoJson,
    buildEndpointsGeoJson,
    buildSafetyZonesGeoJson,
    buildSegmentsGeoJson,
    recomputeScreenOverlays,
    syncBasemapLabels,
  ]);

  // --- LIGHTWEIGHT SYNCHRONISED HOVER HIGHLIGHTING (Pure semantic risk-colour emphasis, zero GeoJSON rebuilds!) ---
  useEffect(() => {
    const map = mapRef.current;
    if (hoverPanTimerRef.current) {
      clearTimeout(hoverPanTimerRef.current);
      hoverPanTimerRef.current = null;
    }

    if (!map || !styleReadyRef.current || !bundle) {
      setHoverOverlay(null);
      return;
    }

    // 1. Clear previous hovered feature-state
    if (prevHoveredFeatureIdRef.current !== null && map.getSource('st-corridor-segments')) {
      try {
        map.setFeatureState(
          { source: 'st-corridor-segments', id: prevHoveredFeatureIdRef.current },
          { hover: false }
        );
      } catch {
        // Ignore if corridor changed
      }
      prevHoveredFeatureIdRef.current = null;
    }

    const seg = hoveredSegment;
    const hasHover = Boolean(seg);
    const activeCat = !hasHover && hoveredDecisionCategory ? hoveredDecisionCategory : null;

    // 2. Apply new hovered feature-state
    if (seg && map.getSource('st-corridor-segments')) {
      try {
        map.setFeatureState(
          { source: 'st-corridor-segments', id: seg.segmentNumber },
          { hover: true }
        );
        prevHoveredFeatureIdRef.current = seg.segmentNumber;
      } catch {
        // Ignore
      }
    }

    // 3. Synchronised paint expressions: highlight purely via segment's own risk colour & thickness
    if (map.getLayer('st-segments-core')) {
      map.setPaintProperty(
        'st-segments-core',
        'line-color',
        activeCat
          ? [
              'case',
              ['==', ['get', 'decision'], activeCat],
              ['get', 'hoverColor'],
              ['get', 'isSelected'],
              ['get', 'hoverColor'],
              ['get', 'color'],
            ]
          : [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              ['get', 'hoverColor'],
              ['get', 'isSelected'],
              ['get', 'hoverColor'],
              ['get', 'color'],
            ]
      );

      map.setPaintProperty(
        'st-segments-core',
        'line-opacity',
        activeCat
          ? [
              'case',
              ['==', ['get', 'decision'], activeCat],
              1,
              ['get', 'isSelected'],
              0.88,
              0.24,
            ]
          : [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              1,
              ['get', 'isSelected'],
              1,
              ['get', 'isDimmed'],
              hasHover ? 0.24 : 0.34,
              hasHover ? 0.48 : 0.96,
            ]
      );

      map.setPaintProperty(
        'st-segments-core',
        'line-width',
        activeCat
          ? [
              'interpolate',
              ['linear'],
              ['zoom'],
              11,
              ['case', ['==', ['get', 'decision'], activeCat], 8.2, ['get', 'isSelected'], 7.6, 5.0],
              14,
              ['case', ['==', ['get', 'decision'], activeCat], 11.8, ['get', 'isSelected'], 11.0, 7.2],
              17,
              ['case', ['==', ['get', 'decision'], activeCat], 17.0, ['get', 'isSelected'], 16.0, 10.5],
              19,
              ['case', ['==', ['get', 'decision'], activeCat], 21.6, ['get', 'isSelected'], 20.5, 13.5],
            ]
          : [
              'interpolate',
              ['linear'],
              ['zoom'],
              11,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                8.4,
                ['get', 'isSelected'],
                7.6,
                5.2,
              ],
              14,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                12.2,
                ['get', 'isSelected'],
                11.0,
                7.5,
              ],
              17,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                17.6,
                ['get', 'isSelected'],
                16.0,
                11.0,
              ],
              19,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                22.4,
                ['get', 'isSelected'],
                20.5,
                14.0,
              ],
            ]
      );
    }

    // 4. Update geographical hover tooltip / off-screen directional indicator
    recomputeHoverOverlay();

    // 5. If hovering an off-screen segment (e.g. from timeline or sidebar), gently pan (NO zoom!) after 550ms delay
    if (seg && mapMode !== '3d') {
      const canvas = map.getCanvas();
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      const pt = map.project(seg.gpsMid);
      const isOffscreen = pt.x < 26 || pt.x > w - 26 || pt.y < 26 || pt.y > h - 26;
      if (isOffscreen) {
        hoverPanTimerRef.current = setTimeout(() => {
          if (stateRef.current.hoveredSegmentId === seg.id && mapRef.current) {
            mapRef.current.panTo(seg.gpsMid, {
              duration: stateRef.current.reducedMotionOverride ? 0 : 480,
            });
          }
        }, 550);
      }
    }
  }, [
    hoveredSegment,
    hoveredDecisionCategory,
    bundle,
    colourMode,
    useSyntheticSpeedDemo,
    mapMode,
    recomputeHoverOverlay,
  ]);

  // --- ONE-SHOT PROGRESSIVE REAL-HIGHWAY TRACE ON INITIAL CORRIDOR LOAD (Never replays on clicks/toggles) ---
  useEffect(() => {
    const map = mapRef.current;
    const corridorId = bundle?.corridor?.id;
    if (!map || !styleReadyRef.current || !corridorId || !introComplete || mapMode === '3d') {
      return undefined;
    }

    if (tracedCorridorIdRef.current === corridorId) {
      return undefined;
    }
    tracedCorridorIdRef.current = corridorId;

    const totalSegs = bundle.segments?.length || 1;
    const clearTraceFilters = () => {
      if (!mapRef.current) return;
      ['st-segments-core', 'st-endpoint-dots'].forEach((layerId) => {
        if (map.getLayer(layerId)) {
          try {
            map.setFilter(layerId, null);
          } catch {
            // Layer unmounted
          }
        }
      });
      if (map.getLayer('st-corridor-chevrons')) {
        try {
          map.setPaintProperty('st-corridor-chevrons', 'icon-opacity', 0.82);
        } catch {
          // Ignore
        }
      }
    };

    if (reducedMotion) {
      clearTraceFilters();
      setRouteRevealReady(true);
      return undefined;
    }

    setRouteRevealReady(false);

    // Smoothly frame the full corridor once as the highway traces out
    if (bundle.corridor?.bbox && !stateRef.current.selectedSegmentId) {
      map.fitBounds(bundle.corridor.bbox, {
        padding: { top: 64, bottom: 72, left: 68, right: 68 },
        pitch: 0,
        bearing: 0,
        duration: MOTION_DURATION.geoResetMs,
      });
    }

    const startTime = performance.now();
    const durationMs = MOTION_DURATION.routeTraceMs;
    let lastRevealed = 0;

    const tick = (now) => {
      if (!mapRef.current || !styleReadyRef.current) return;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const revealedSeg = Math.max(1, Math.ceil(eased * totalSegs));

      if (revealedSeg !== lastRevealed) {
        lastRevealed = revealedSeg;
        const filter = ['<=', ['get', 'segmentNumber'], revealedSeg];
        if (map.getLayer('st-segments-core')) map.setFilter('st-segments-core', filter);
        if (map.getLayer('st-endpoint-dots')) {
          map.setFilter('st-endpoint-dots', eased >= 0.96 ? null : ['==', ['get', 'kind'], 'start']);
        }
      }

      if (map.getLayer('st-corridor-chevrons')) {
        const chevAlpha = t < 0.68 ? 0 : Math.min(0.82, ((t - 0.68) / 0.32) * 0.82);
        map.setPaintProperty('st-corridor-chevrons', 'icon-opacity', chevAlpha);
      }

      if (t < 1) {
        traceRafRef.current = requestAnimationFrame(tick);
      } else {
        traceRafRef.current = null;
        clearTraceFilters();
        setRouteRevealReady(true);
      }
    };

    traceRafRef.current = requestAnimationFrame(tick);

    return () => {
      if (traceRafRef.current) {
        cancelAnimationFrame(traceRafRef.current);
        traceRafRef.current = null;
      }
      clearTraceFilters();
    };
  }, [bundle, introComplete, styleReadySeq, reducedMotion, mapMode]);

  // --- SUBTLE DIRECTIONAL FLOW CADENCE ON CORRIDOR CHEVRONS (Auto-paused when tab hidden) ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || mapMode === '3d') return undefined;

    const resetAmbient = () => {
      if (!mapRef.current) return;
      if (map.getLayer('st-corridor-chevrons')) {
        try {
          map.setPaintProperty('st-corridor-chevrons', 'icon-opacity', 0.82);
        } catch {
          // Ignore
        }
      }
    };

    if (reducedMotion || !introComplete || !routeRevealReady || selectedSegmentId) {
      resetAmbient();
      return undefined;
    }

    let lastTick = 0;
    const startTs = performance.now();

    const loop = (now) => {
      if (!mapRef.current || !styleReadyRef.current) return;
      if (document.hidden) {
        pulseRafRef.current = null;
        return;
      }
      if (now - lastTick >= 33) {
        lastTick = now;
        const sec = (now - startTs) / 1000;
        const chevronOpacity = Number((0.76 + Math.sin(sec * 1.1) * 0.06).toFixed(3));
        try {
          if (map.getLayer('st-corridor-chevrons')) {
            map.setPaintProperty('st-corridor-chevrons', 'icon-opacity', chevronOpacity);
          }
        } catch {
          // Map style transitioning
        }
      }
      pulseRafRef.current = requestAnimationFrame(loop);
    };

    const onVisibility = () => {
      if (!document.hidden && !pulseRafRef.current) {
        pulseRafRef.current = requestAnimationFrame(loop);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    pulseRafRef.current = requestAnimationFrame(loop);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (pulseRafRef.current) {
        cancelAnimationFrame(pulseRafRef.current);
        pulseRafRef.current = null;
      }
      resetAmbient();
    };
  }, [reducedMotion, introComplete, routeRevealReady, selectedSegmentId, styleReadySeq, mapMode]);

  // --- 2D CAMERA COMMANDS ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameraCommand.seq || !bundle || mapMode === '3d') return;

    const resetDuration = reducedMotionOverride ? 0 : MOTION_DURATION.geoResetMs;
    const focusDuration = reducedMotionOverride ? 0 : MOTION_DURATION.geoFocusMs;
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    map.stop();

    if (cameraCommand.type === 'fitCorridor') {
      map.fitBounds(bundle.corridor.bbox, {
        padding: { top: 64, bottom: 72, left: 68, right: 68 },
        pitch: 0,
        bearing: 0,
        duration: resetDuration,
        easing: easeOutCubic,
      });
    } else if (cameraCommand.type === 'focusSegment') {
      const targetId = cameraCommand.payload?.segmentId || selectedSegmentId;
      const seg = bundle.segments.find((s) => s.id === targetId);
      if (seg) {
        const bufPoly = turf.buffer(
          seg.lineFeature,
          (seg.bufferRadiusMeters || 48) / 1000,
          { units: 'kilometers', steps: 12 }
        );
        const bbox = turf.bbox(bufPoly);
        const rect = map.getCanvas().getBoundingClientRect();
        const padX = Math.round(rect.width * 0.24);
        const padY = Math.round(rect.height * 0.24);
        map.fitBounds(bbox, {
          padding: { top: padY, bottom: padY, left: padX, right: padX },
          bearing: map.getBearing(),
          maxZoom: 17.5,
          duration: focusDuration,
          easing: easeOutCubic,
        });
      }
    } else if (cameraCommand.type === 'modeTransition') {
      const segId = cameraCommand.payload?.selectedSegmentId;
      const seg = segId ? bundle.segments.find((s) => s.id === segId) : null;
      if (seg) {
        const bufPoly = turf.buffer(
          seg.lineFeature,
          (seg.bufferRadiusMeters || 48) / 1000,
          { units: 'kilometers', steps: 12 }
        );
        const bbox = turf.bbox(bufPoly);
        const rect = map.getCanvas().getBoundingClientRect();
        map.fitBounds(bbox, {
          padding: {
            top: Math.round(rect.height * 0.24),
            bottom: Math.round(rect.height * 0.24),
            left: Math.round(rect.width * 0.24),
            right: Math.round(rect.width * 0.24),
          },
          pitch: 0,
          maxZoom: 17.5,
          duration: reducedMotionOverride ? 0 : 820,
          easing: easeOutCubic,
        });
      } else {
        map.easeTo({ pitch: 0, duration: reducedMotionOverride ? 0 : 520, easing: easeOutCubic });
      }
    } else if (cameraCommand.type === 'zoomIn') {
      map.zoomIn({ duration: reducedMotionOverride ? 0 : 280 });
    } else if (cameraCommand.type === 'zoomOut') {
      map.zoomOut({ duration: reducedMotionOverride ? 0 : 280 });
    } else if (cameraCommand.type === 'rotateLeft') {
      map.easeTo({
        bearing: map.getBearing() - 30,
        duration: reducedMotionOverride ? 0 : 320,
      });
    } else if (cameraCommand.type === 'rotateRight') {
      map.easeTo({
        bearing: map.getBearing() + 30,
        duration: reducedMotionOverride ? 0 : 320,
      });
    } else if (cameraCommand.type === 'tiltUp') {
      map.easeTo({
        pitch: Math.min(62, map.getPitch() + 15),
        duration: reducedMotionOverride ? 0 : 320,
      });
    } else if (cameraCommand.type === 'tiltDown') {
      map.easeTo({
        pitch: Math.max(0, map.getPitch() - 15),
        duration: reducedMotionOverride ? 0 : 320,
      });
    } else if (cameraCommand.type === 'topView') {
      map.easeTo({ pitch: 0, duration: reducedMotionOverride ? 0 : 420 });
    } else if (cameraCommand.type === 'isometricView') {
      map.easeTo({ pitch: 48, bearing: -18, duration: reducedMotionOverride ? 0 : 480 });
    } else if (cameraCommand.type === 'cyclePitch') {
      const curr = map.getPitch();
      map.easeTo({
        pitch: curr < 20 ? 45 : curr < 52 ? 60 : 0,
        duration: reducedMotionOverride ? 0 : 400,
      });
    } else if (cameraCommand.type === 'resetNorth') {
      map.easeTo({ bearing: 0, pitch: 0, duration: reducedMotionOverride ? 0 : 420 });
    }
  }, [cameraCommand, bundle, mapMode, selectedSegmentId, reducedMotionOverride]);

  const is3DActive = FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && mapMode === '3d';

  if (mapInitError && !is3DActive) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#031C24] p-6">
        <div className="max-w-md rounded-2xl border border-[#FF4757]/30 bg-[#082C35] p-6 text-center">
          <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-[#FF4757]" />
          <div className="font-display text-sm font-bold text-[#F4F8FA]">
            WebGL Map Engine Unavailable
          </div>
          <p className="mt-1.5 text-xs text-[#A3B9BE]">{mapInitError}</p>
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className="relative h-full w-full overflow-hidden bg-[#031C24]">
      {/* Mode 1 (Street Map) & Mode 2 (Satellite): Persistent MapLibre GL JS Canvas */}
      <div
        ref={mapContainerRef}
        className={`h-full w-full transition-opacity duration-200 ${
          is3DActive ? 'invisible pointer-events-none opacity-0' : 'visible opacity-100'
        }`}
      />

      {/* Mode 3 (Interactive 3D Digital Twin — gated behind disabled feature flag) */}
      {is3DActive && CorridorDigitalTwin3D && (
        <div className="absolute inset-0 z-10">
          <Suspense fallback={null}>
            <CorridorDigitalTwin3D bundle={bundle} />
          </Suspense>
        </div>
      )}

      {/* 2D Collision-Free Screen-Space Overlays & Synchronised Hover Tooltip */}
      {!is3DActive && (
        <>
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
            {screenOverlayItems.map((item, idx) => {
              if (item.kind === 'selected') {
                return (
                  <div
                    key={item.id}
                    style={{ left: `${item.x}px`, top: `${item.y}px` }}
                    className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
                  >
                    <motion.div
                      key={selectedSegmentId || item.id}
                      initial={reducedMotion ? false : { opacity: 0, y: 6, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : { duration: 0.24, ease: MOTION_EASE.out }
                      }
                      className="flex flex-col items-center"
                    >
                      <div
                        style={{ fontSize: `${labelFontSize}px` }}
                        className="flex items-center gap-1.5 rounded-lg border border-white/25 bg-[#031C24]/95 px-2.5 py-1 font-semibold leading-none text-[#F4F8FA] shadow-xl whitespace-nowrap"
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span>{item.text}</span>
                      </div>
                      <div style={{ height: `${item.stemHeight}px` }} className="w-px bg-[#031C24]/80" />
                      <div className="h-1.5 w-1.5 -mt-0.5 rounded-full bg-white ring-1 ring-[#031C24]" />
                    </motion.div>
                  </div>
                );
              }

              if (item.kind === 'endpoint') {
                if (!item.showText) return null;
                return (
                  <div
                    key={item.id}
                    style={{ left: `${item.x}px`, top: `${item.y}px` }}
                    className={`absolute -translate-x-1/2 -translate-y-full flex flex-col items-center transition-opacity duration-300 ${
                      routeRevealReady || item.id === 'corridor-start' ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    <div
                      style={{ fontSize: `${labelFontSize}px` }}
                      className="flex items-center gap-1.5 rounded-md border border-white/20 bg-[#031C24]/92 px-2 py-0.5 font-semibold leading-tight text-[#F4F8FA] shadow-md whitespace-nowrap"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.accent }}
                      />
                      <span>{item.text}</span>
                    </div>
                    <div style={{ height: `${item.stemHeight}px` }} className="w-px bg-[#031C24]/65" />
                  </div>
                );
              }

              const isNearbyHighlighted = Boolean(selectedSegmentId && item.isNearby);
              return (
                <div
                  key={item.id}
                  style={{
                    left: `${item.x}px`,
                    top: `${item.y}px`,
                    transitionDelay: routeRevealReady ? `${Math.min(idx * 22, 180)}ms` : '0ms',
                  }}
                  className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-full flex flex-col items-center transition-opacity duration-300 ${
                    routeRevealReady ? 'opacity-100' : 'opacity-0'
                  } ${isNearbyHighlighted ? 'z-20' : ''}`}
                >
                  <button
                    type="button"
                    title={`${item.text} — ${item.detail}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (item.segmentId) selectSegment(item.segmentId, { focusCamera: true });
                    }}
                    style={{ fontSize: `${labelFontSize}px`, lineHeight: 1.15 }}
                    className={`st-interactive flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[#F4F8FA] cursor-pointer whitespace-nowrap transition-all duration-200 ${
                      isNearbyHighlighted
                        ? 'scale-[1.06] border-[#5DF2BC]/85 bg-[#062C37]/96 shadow-[0_6px_18px_rgba(93,242,188,0.24)] ring-1 ring-[#5DF2BC]/35'
                        : 'border-white/20 bg-[#031C24]/92 shadow-md hover:border-[#35DFC0]/80 hover:text-white'
                    }`}
                  >
                    <PoiBadgeIcon type={item.poiType} />
                    {item.showText && <span>{item.text}</span>}
                  </button>
                  <div
                    style={{ height: `${item.stemHeight}px` }}
                    className={`w-px transition-colors duration-200 ${
                      isNearbyHighlighted ? 'bg-[#5DF2BC]/75' : 'bg-[#031C24]/50'
                    }`}
                  />
                </div>
              );
            })}

            {/* Synchronised Geographical Hover Tooltip (Never obstructs road centerline!) */}
            <AnimatePresence>
              {hoverOverlay && !hoverOverlay.offscreen && (
                <div
                  key="geo-hover-tooltip-anchor"
                  style={{
                    left: `${hoverOverlay.x}px`,
                    top: `${hoverOverlay.placeBelow ? hoverOverlay.y + 20 : hoverOverlay.y - 22}px`,
                  }}
                  className={`absolute z-30 -translate-x-1/2 ${
                    hoverOverlay.placeBelow ? 'translate-y-0' : '-translate-y-full'
                  }`}
                >
                  <motion.div
                    variants={reducedMotion ? undefined : TOOLTIP_VARIANTS}
                    initial={reducedMotion ? { opacity: 1 } : 'initial'}
                    animate={reducedMotion ? { opacity: 1 } : 'animate'}
                    exit={reducedMotion ? { opacity: 0 } : 'exit'}
                    className="min-w-[218px] max-w-[258px] rounded-xl border border-white/25 bg-[#031C24]/96 px-3 py-2 text-[#F4F8FA] shadow-2xl backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0 ring-2 ring-white/50"
                          style={{ backgroundColor: hoverOverlay.color }}
                        />
                        <span className="font-display text-xs font-extrabold tabular-nums">
                          Segment {hoverOverlay.segment.segmentNumber}
                        </span>
                      </div>
                      <span
                        style={{
                          backgroundColor: hoverOverlay.meta.softBg,
                          color: hoverOverlay.meta.softText,
                          borderColor: hoverOverlay.meta.borderColor,
                        }}
                        className="rounded border px-1.5 py-0.5 text-[9px] font-bold whitespace-nowrap"
                      >
                        {hoverOverlay.meta.label}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] font-medium text-[#D6E6EA]">
                      {hoverOverlay.segment.roadContext}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 border-t border-white/10 pt-1 text-[10px] text-[#A3B9BE] tabular-nums">
                      <span>
                        {hoverOverlay.segment.startKm.toFixed(2)}–{hoverOverlay.segment.endKm.toFixed(2)} km
                      </span>
                      {hoverOverlay.segment.preliminaryBenchmarkKmh !== null &&
                        hoverOverlay.segment.preliminaryBenchmarkKmh !== undefined && (
                          <span className="font-semibold text-[#35DFC0]">
                            Benchmark {hoverOverlay.segment.preliminaryBenchmarkKmh} km/h
                          </span>
                        )}
                    </div>
                  </motion.div>
                </div>
              )}

              {/* Off-screen Hovered Segment Directional Edge Indicator */}
              {hoverOverlay && hoverOverlay.offscreen && (
                <motion.div
                  key="geo-hover-offscreen"
                  variants={reducedMotion ? undefined : TOOLTIP_VARIANTS}
                  initial={reducedMotion ? { opacity: 1 } : 'initial'}
                  animate={reducedMotion ? { opacity: 1 } : 'animate'}
                  exit={reducedMotion ? { opacity: 0 } : 'exit'}
                  className={`absolute z-30 flex items-center gap-1.5 rounded-xl border border-[#35DFC0]/55 bg-[#031C24]/95 px-2.5 py-1.5 text-[11px] font-semibold text-[#F4F8FA] shadow-xl backdrop-blur-md ${
                    hoverOverlay.edge === 'left'
                      ? 'left-3 top-1/2 -translate-y-1/2'
                      : hoverOverlay.edge === 'right'
                        ? 'right-14 top-1/2 -translate-y-1/2'
                        : hoverOverlay.edge === 'top'
                          ? 'top-3 left-1/2 -translate-x-1/2'
                          : 'bottom-14 left-1/2 -translate-x-1/2'
                  }`}
                >
                  {hoverOverlay.edge === 'left' && <ArrowLeft className="h-3.5 w-3.5 text-[#35DFC0]" />}
                  {hoverOverlay.edge === 'top' && <ArrowUp className="h-3.5 w-3.5 text-[#35DFC0]" />}
                  {hoverOverlay.edge === 'bottom' && <ArrowDown className="h-3.5 w-3.5 text-[#35DFC0]" />}
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: hoverOverlay.color }}
                  />
                  <span className="tabular-nums">
                    Seg {hoverOverlay.segment.segmentNumber} · {hoverOverlay.segment.startKm.toFixed(2)} km
                  </span>
                  {hoverOverlay.edge === 'right' && <ArrowRight className="h-3.5 w-3.5 text-[#35DFC0]" />}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Bottom-Left Interactive Authority Decision Legend + Accurate Active Map Provider Status */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={reducedMotion || introComplete ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
            transition={
              reducedMotion ? { duration: 0 } : { duration: 0.42, delay: 0.28, ease: MOTION_EASE.out }
            }
            className="pointer-events-auto absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl border border-white/15 bg-[#031C24]/94 px-2.5 py-1.5 text-[11px] text-[#E2EEF2] shadow-[0_10px_28px_rgba(2,14,20,0.48)] backdrop-blur-md max-w-[calc(100%-24px)]"
          >
            {[
              { key: 'MONITOR', label: 'Monitor', color: '#35DFC0' },
              { key: 'VERIFY_FIRST', label: 'Verify first', color: '#FFB547' },
              { key: 'PRIORITY_REVIEW', label: 'Priority', color: '#FF4757' },
              { key: 'CANNOT_ASSESS', label: 'Unassessed', color: '#94A3B8' },
            ].map((item) => {
              const isActive = decisionFilter === item.key;
              const isHover = hoveredDecisionCategory === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setHoveredDecisionCategory(item.key)}
                  onMouseLeave={() => setHoveredDecisionCategory(null)}
                  onClick={() => toggleDecisionFilter(item.key)}
                  aria-pressed={isActive}
                  title={`Hover to spotlight or click to filter ${item.label} segments`}
                  className={`st-interactive flex items-center gap-1.5 rounded-lg px-2 py-0.5 whitespace-nowrap cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-white/14 text-white ring-1 ring-[#5DF2BC]/55'
                      : isHover
                        ? 'bg-white/10 text-white'
                        : 'text-[#DCE9ED] hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="font-medium">{item.label}</span>
                </button>
              );
            })}

            {mapMode === 'street' && (
              <span className="hidden sm:inline border-l border-white/14 pl-2.5 text-[10px] text-[#9BB3B9] whitespace-nowrap">
                Street Vector · OSM Corridor
              </span>
            )}

            {mapMode === 'satellite' && (
              <span className="hidden sm:inline-flex items-center gap-1.5 border-l border-white/14 pl-2.5 text-[10px] text-[#9BB3B9] tabular-nums whitespace-nowrap">
                {imageryStatus.satelliteLoadState === 'loading' && (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-[#35DFC0]" />
                    <span>Loading satellite imagery...</span>
                  </>
                )}
                {imageryStatus.satelliteLoadState === 'loaded' && (
                  <span>
                    {imageryStatus.provider}
                    {imageryStatus.activeTileZoom ? ` · Z${imageryStatus.activeTileZoom}` : ''}
                  </span>
                )}
                {imageryStatus.satelliteLoadState === 'error' && (
                  <span className="text-[#FFB547]">Satellite unavailable · Showing Street Map</span>
                )}
              </span>
            )}
          </motion.div>

          {/* Quick "Inspect in 3D Digital Twin" Action (gated behind disabled feature flag) */}
          {FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && selectedSegment && (
            <div className="pointer-events-auto absolute bottom-3 right-3 z-20">
              <button
                type="button"
                onClick={() => inspectSegmentIn3D(selectedSegment.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#35DFC0]/45 bg-[#082C35]/95 px-3 py-1.5 font-display text-xs font-semibold text-[#35DFC0] shadow-xl transition-colors hover:bg-[#0E3F4B] cursor-pointer whitespace-nowrap"
              >
                <Box className="h-3.5 w-3.5" />
                <span>Lift Seg {selectedSegment.segmentNumber} in 3D</span>
              </button>
            </div>
          )}

          {/* Honest Provider Fallback Notice (e.g. MapTiler 403 origin notice while Esri renders photography) */}
          {mapMode === 'satellite' &&
            !noticeDismissed &&
            !imageryStatus.satelliteErrorCategory &&
            imageryStatus.primaryProviderNotice && (
              <div className="pointer-events-auto absolute top-3 left-1/2 z-20 -translate-x-1/2 flex max-w-[min(560px,calc(100%-88px))] items-center gap-2 rounded-xl border border-[#35DFC0]/35 bg-[#031C24]/95 px-3 py-1.5 text-[11px] text-[#D6E6EA] shadow-xl">
                <span className="truncate">{imageryStatus.primaryProviderNotice}</span>
                <button
                  type="button"
                  onClick={retrySatelliteImagery}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#35DFC0]/16 px-2 py-0.5 text-[10px] font-semibold text-[#35DFC0] hover:bg-[#35DFC0]/28 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNoticeDismissed(true)}
                  aria-label="Dismiss notice"
                  className="text-[#8FA8AE] hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

          {/* Full Satellite Failure Banner (Street Map stays preserved underneath + clear Retry button!) */}
          {mapMode === 'satellite' && imageryStatus.satelliteErrorCategory && (
            <div className="pointer-events-auto absolute top-3 left-1/2 z-20 -translate-x-1/2 flex max-w-[min(540px,calc(100%-88px))] items-center gap-2.5 rounded-xl border border-[#FFB547]/50 bg-[#1F170B]/96 px-3.5 py-2 text-xs text-[#FFD89A] shadow-xl">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#FFB547]" />
              <span className="truncate">{imageryStatus.satelliteErrorCategory}</span>
              <button
                type="button"
                onClick={retrySatelliteImagery}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FFB547] px-2.5 py-1 text-[11px] font-bold text-[#1F170B] hover:bg-[#ffc66e] cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
