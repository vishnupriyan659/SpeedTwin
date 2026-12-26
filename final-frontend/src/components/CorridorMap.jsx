import React, { Suspense, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import maplibregl from 'maplibre-gl';
import * as turf from '@turf/turf';
import { motion, AnimatePresence } from 'motion/react';
import {
  Box,
  AlertTriangle,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  DECISION_META,
  getSegmentColour,
} from '../adapters/previewDataAdapter.js';
import {
  SATELLITE_PROVIDER,
  resolveActiveSatelliteProvider,
} from '../adapters/tileTextureLoader.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import {
  MOTION_DURATION,
  MOTION_EASE,
} from '../motion/motionTokens.js';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { LandmarkMapSymbol, getLandmarkMeta } from './MapLandmarkIcons.jsx';
import { useAppStore } from '../store/useAppStore.js';
import { getHighlightedRiskColor } from '../utils/segmentHighlightColor.js';
import {
  buildProjectedRoadSegments,
  getLandmarkLabelPositionStyle,
  resolveRoadAwareScreenOverlays,
} from '../utils/landmarkLabelPlacement.js';
import {
  MIN_VISUAL_CLEARANCE_PX,
  computeCorridorFullBbox,
  computeSafeMapPadding,
  isRouteObscuredByPanels,
  safeFitMapBounds,
  subscribePanelLayoutChange,
  waitForStablePanelLayout,
} from '../utils/mapSafeViewport.js';
import {
  WEBGL1_CONTEXT_ATTRIBUTES,
  buildOsmRasterStreetStyle,
  disposeMapLibreSafely,
  isWebGLInitError,
} from '../utils/mapLifecycleManager.js';
import {
  acquireWebGLSlot,
  getAdaptivePixelRatio,
  hasWebGL1Api,
  recordWebGLFault,
  registerWebGLCapabilitiesFromContext,
  releaseWebGLSlot,
  resetWebGLFaults,
  scheduleAfterWebGLCooldown,
} from '../utils/webglContextGuard.js';
import {
  isIntroRoadHandoffReady,
  registerOverviewMapInstance,
  setOverviewMapReadiness,
  subscribeIntroRoadHandoff,
  unregisterOverviewMapInstance,
} from '../utils/introSpatialBridge.js';
import Overview2DGeoFallback from './Overview2DGeoFallback.jsx';

// Retain underlying Three.js scientific Digital Twin strictly behind disabled feature flag;
// Overview's 3D geographical basemap runs natively in MapLibre GL JS without enabling it.
const CorridorDigitalTwin3D = FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN
  ? React.lazy(() => import('./CorridorDigitalTwin3D.jsx'))
  : null;

// Free public AWS Open Data Terrarium DEM tiles (verified HTTP 200 + CORS ACAO: *)
const TERRARIUM_DEM_TILES = [
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
];

/**
 * Computes a scenic oblique bearing offset from a highway segment's travel tangent
 * so inspecting a segment in 3D reveals adjacent buildings, intersections, and depth.
 */
function computeSegmentObliqueBearing(segment) {
  try {
    const coords = segment?.lineFeature?.geometry?.coordinates;
    if (Array.isArray(coords) && coords.length >= 2) {
      const a = coords[0];
      const b = coords[coords.length - 1];
      const tangent = turf.bearing(turf.point(a), turf.point(b));
      return tangent - 34;
    }
  } catch {
    // Fallback to gentle oblique angle
  }
  return -24;
}

/**
 * Picks the corridor's most urbanized / building-rich anchor coordinate when transitioning
 * into 3D from a far overhead zoom, so mapped OpenStreetMap buildings are immediately visible.
 */
function pickScenic3DAnchor(bundle) {
  if (!bundle) return null;
  const segs = bundle.segments || [];
  // Prefer urban / junction / school segments near town centres where OSM building density is highest
  const urbanSeg =
    segs.find((s) => /town|urban|market|junction|puducherry|villupuram|kanchipuram|chengalpattu|school|hospital/i.test(`${s.roadContext || ''} ${s.safetyZoneName || ''}`)) ||
    segs[segs.length - 1] ||
    segs[0];
  return urbanSeg?.gpsMid || bundle.corridor?.endCoord || bundle.corridor?.centerGps || null;
}

// Worker URL and OSM raster street basemap are centrally configured in mapLifecycleManager.js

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
        map.setPaintProperty(id, 'background-color', satelliteActive ? '#141414' : '#F4F6F4');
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
  if (poi.type === 'school' || poi.type === 'college' || poi.type === 'hospital') {
    return st.showSchoolsHospitals;
  }
  if (poi.type === 'junction' || poi.type === 'roundabout') {
    return st.showJunctions;
  }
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
  const hoverLeaveTimerRef = useRef(null);
  const tracedCorridorIdRef = useRef(null);
  const traceRafRef = useRef(null);
  const pulseRafRef = useRef(null);
  const boundaryRafRef = useRef(null);
  const extrusionRafRef = useRef(null);
  const prevOverheadCamRef = useRef(null);
  const isInteractingRef = useRef(false);
  const prevSelectedFeatureIdRef = useRef(null);
  const userManuallyMovedRef = useRef(false);
  const isProgrammaticMoveRef = useRef(false);
  const initialSafeFramedCorridorRef = useRef(null);
  const stableFitCancelRef = useRef(null);
  const introReframedRef = useRef(false);
  const activeCategoryPaintRef = useRef(null);
  const savedOverviewCamRef = useRef(null);
  const lastOverlaySigRef = useRef('');
  const lastCameraCmdSeqRef = useRef(0);

  const reducedMotion = useReducedMotionPref();
  const activeNav = useAppStore((s) => s.activeNav);
  const isOverviewActive = activeNav === 'overview';
  const introComplete = useAppStore((s) => s.introComplete);
  const mapMode = useAppStore((s) => s.mapMode);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.hoveredSegmentId);
  const hoverSource = useAppStore((s) => s.hoverSource);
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
  const setCameraState = useAppStore((s) => s.setCameraState);
  const setImageryStatus = useAppStore((s) => s.setImageryStatus);
  const retrySatelliteImagery = useAppStore((s) => s.retrySatelliteImagery);

  const [screenOverlayItems, setScreenOverlayItems] = useState([]);
  const [activeLandmarkId, setActiveLandmarkId] = useState(null);
  const [hoveredMarkerId, setHoveredMarkerId] = useState(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [mapInitError, setMapInitError] = useState(null);
  const [mapEngineStatus, setMapEngineStatus] = useState('initializing'); // 'initializing' | 'recovering' | 'loading' | 'ready' | 'fallback-2d'
  const [webglContextLost, setWebglContextLost] = useState(false);
  const [webglRetrySeq, setWebglRetrySeq] = useState(0);
  const [styleReadySeq, setStyleReadySeq] = useState(0);
  const [routeRevealReady, setRouteRevealReady] = useState(false);

  const handleRetryWebGL = useCallback(() => {
    setMapInitError(null);
    setWebglContextLost(false);
    setMapEngineStatus('initializing');
    setOverviewMapReadiness('initializing');
    setWebglRetrySeq((n) => n + 1);
  }, []);

  // Automatically recover Overview map if Chrome evicted its hidden WebGL context while visiting another module
  useEffect(() => {
    if (activeNav !== 'overview') return undefined;
    if (webglContextLost) {
      const timer = window.setTimeout(() => {
        handleRetryWebGL();
      }, 180);
      return () => window.clearTimeout(timer);
    }
    const raf = requestAnimationFrame(() => {
      try {
        mapRef.current?.resize?.();
      } catch {
        // Ignore
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [activeNav, webglContextLost, handleRetryWebGL]);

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
    introComplete,
    mapMode,
    selectedSegmentId,
    selectedSegment,
    hoveredSegmentId,
    hoverSource,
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

  // --- SHARED GEOJSON BUILDERS (Independent of hover — hover & selection use lightweight feature-state!) ---
  const buildSegmentsGeoJson = useCallback(() => {
    const st = stateRef.current;
    if (!st.bundle) return { type: 'FeatureCollection', features: [] };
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
            // Only dim when an explicit risk-category filter is active; NEVER dim other segments on hover/select
            isDimmed: isFilteredOut,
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
            color: '#B83F59',
          },
          geometry: { type: 'Point', coordinates: st.bundle.corridor.startCoord },
        },
        {
          type: 'Feature',
          properties: {
            label: st.bundle.corridor.endLabel,
            kind: 'end',
            color: '#452637',
          },
          geometry: { type: 'Point', coordinates: st.bundle.corridor.endCoord },
        },
      ],
    };
  }, []);

  // Dismiss contextual landmark card on Escape, corridor switch, or segment change
  useEffect(() => {
    setActiveLandmarkId(null);
  }, [bundle?.corridor?.id, selectedSegmentId]);

  useEffect(() => {
    if (!activeLandmarkId) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setActiveLandmarkId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeLandmarkId]);

  // --- COLLISION-FREE LABEL & POI PROJECTOR ---
  const recomputeScreenOverlays = useCallback(() => {
    const map = mapRef.current;
    const st = stateRef.current;
    if (!map || !st.bundle) return;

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
        accent: '#E8E7E2',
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
        accent: '#999995',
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
        if (!Array.isArray(lm.gpsPos) || lm.gpsPos.length < 2) return;

        const pt = map.project(lm.gpsPos);
        const seg = st.bundle.segments.find((s) => s.segmentNumber === lm.segmentNumber);
        const typePriority =
          lm.type === 'hospital' || lm.type === 'school' || lm.type === 'college'
            ? 74
            : lm.type === 'junction' || lm.type === 'roundabout'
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

    const roadSegments = buildProjectedRoadSegments(
      st.bundle,
      (coord) => map.project(coord),
      w,
      h
    );

    const resolved = resolveRoadAwareScreenOverlays({
      candidates,
      roadSegments,
      viewportW: w,
      viewportH: h,
      zoom,
      mode,
      labelFontSize: st.labelFontSize || 11,
    });

    const sig = resolved
      .map(
        (item) =>
          `${item.id}:${Math.round(item.x)}:${Math.round(item.y)}:${item.showText ? 1 : 0}:${item.placement || ''}:${item.text || ''}`
      )
      .join('|');
    if (sig !== lastOverlaySigRef.current) {
      lastOverlaySigRef.current = sig;
      setScreenOverlayItems(resolved);
    }
  }, []);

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

      // 0. Hide Liberty style's default building-3d fill-extrusion layer to eliminate unnecessary GPU extrusion overhead
      if (map.getLayer('building-3d')) {
        try {
          map.setLayoutProperty('building-3d', 'visibility', 'none');
        } catch {
          // Ignore if fallback raster style
        }
      }

      // Optional DEM / hillshade / 3D fill-extrusion layers (strictly disabled by feature flag)
      if (FEATURE_FLAGS.ENABLE_MAP_3D_TERRAIN_AND_EXTRUSIONS) {
        const styleLayers = map.getStyle()?.layers || [];
        const hasOpenMapTiles = Boolean(map.getSource('openmaptiles'));
        const firstRoadOrLabel =
          styleLayers.find((l) => l.id === 'building') ||
          styleLayers.find((l) => l.type === 'symbol' && !l.id.startsWith('st-'));

        const demSourceConfig = {
          type: 'raster-dem',
          tiles: TERRARIUM_DEM_TILES,
          encoding: 'terrarium',
          tileSize: 256,
          maxzoom: 15,
          attribution: 'Elevation © Mapzen / AWS Open Data Terrarium',
        };
        if (!map.getSource('st-terrain-dem')) {
          try {
            map.addSource('st-terrain-dem', { ...demSourceConfig });
          } catch {
            // Ignore if raster-dem unsupported
          }
        }
        if (!map.getSource('st-hillshade-dem')) {
          try {
            map.addSource('st-hillshade-dem', { ...demSourceConfig });
          } catch {
            // Ignore if raster-dem unsupported
          }
        }
        if (map.getSource('st-hillshade-dem') && !map.getLayer('st-geo-hillshade')) {
          const beforeWaterOrRoad =
            styleLayers.find((l) => l['source-layer'] === 'water') || firstRoadOrLabel;
          try {
            map.addLayer(
              {
                id: 'st-geo-hillshade',
                type: 'hillshade',
                source: 'st-hillshade-dem',
                layout: { visibility: st.mapMode === '3d' ? 'visible' : 'none' },
                paint: {
                  'hillshade-illumination-direction': 315,
                  'hillshade-exaggeration': 0.28,
                  'hillshade-highlight-color': '#FFF7EC',
                  'hillshade-shadow-color': '#9D939B',
                  'hillshade-accent-color': '#CBB9B2',
                },
              },
              beforeWaterOrRoad?.id
            );
          } catch {
            // Ignore if hillshade layer fails
          }
        }

        if (hasOpenMapTiles && !map.getLayer('st-geo-vegetation-3d')) {
          const beforeSymbols = styleLayers.find((l) => l.type === 'symbol' && !l.id.startsWith('st-'));
          try {
            map.addLayer(
              {
                id: 'st-geo-vegetation-3d',
                type: 'fill-extrusion',
                source: 'openmaptiles',
                'source-layer': 'landcover',
                minzoom: 12.5,
                filter: ['==', ['get', 'class'], 'wood'],
                layout: { visibility: st.mapMode === '3d' ? 'visible' : 'none' },
                paint: {
                  'fill-extrusion-color': '#85AA7D',
                  'fill-extrusion-base': 0,
                  'fill-extrusion-height': st.mapMode === '3d' ? 4.8 : 0,
                  'fill-extrusion-opacity': 0.56,
                  'fill-extrusion-vertical-gradient': true,
                },
              },
              beforeSymbols?.id
            );
          } catch {
            // Ignore if source-layer absent
          }
        }

        if (hasOpenMapTiles && !map.getLayer('st-geo-buildings-3d')) {
          const beforeSymbols = styleLayers.find((l) => l.type === 'symbol' && !l.id.startsWith('st-'));
          try {
            map.addLayer(
              {
                id: 'st-geo-buildings-3d',
                type: 'fill-extrusion',
                source: 'openmaptiles',
                'source-layer': 'building',
                minzoom: 13,
                filter: ['!', ['has', 'hide_3d']],
                layout: { visibility: st.mapMode === '3d' ? 'visible' : 'none' },
                paint: {
                  'fill-extrusion-color': [
                    'case',
                    ['has', 'colour'],
                    ['get', 'colour'],
                    [
                      'interpolate',
                      ['linear'],
                      ['coalesce', ['get', 'render_height'], 6.5],
                      0,
                      '#EFE7DD',
                      8,
                      '#E7D9CA',
                      18,
                      '#DCC8B8',
                      36,
                      '#CCB7A7',
                      65,
                      '#B9A395',
                    ],
                  ],
                  'fill-extrusion-base': [
                    '*',
                    st.mapMode === '3d' ? 1 : 0,
                    ['coalesce', ['get', 'render_min_height'], 0],
                  ],
                  'fill-extrusion-height': [
                    '*',
                    st.mapMode === '3d' ? 1 : 0,
                    ['coalesce', ['get', 'render_height'], 6.5],
                  ],
                  'fill-extrusion-opacity': 0.92,
                  'fill-extrusion-vertical-gradient': true,
                },
              },
              beforeSymbols?.id
            );
          } catch {
            // Ignore if building layer unavailable
          }
        }
      }

      const roadVisibleNow = Boolean(
        isIntroRoadHandoffReady() || st.introComplete || st.reducedMotionOverride || reducedMotion
      );

      // 1. Safety Review Zone Polygons (subtle opacity so map geography stays clear)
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
          layout: { visibility: roadVisibleNow && st.showSafetyZones ? 'visible' : 'none' },
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': ['case', ['get', 'isActive'], 0.14, 0.06],
          },
        });
      }
      if (!map.getLayer('st-safety-zones-outline')) {
        map.addLayer({
          id: 'st-safety-zones-outline',
          type: 'line',
          source: 'st-safety-zones',
          layout: { visibility: roadVisibleNow && st.showSafetyZones ? 'visible' : 'none' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['case', ['get', 'isActive'], 1.8, 1.15],
            'line-dasharray': [2.5, 2.5],
            'line-opacity': 0.48,
          },
        });
      }

      // 2. CONTINUOUS CURVED HIGHWAY OVERLAY (pure semantic risk colour, crisp readability above 3D fabric)
      if (!map.getSource('st-corridor-segments')) {
        map.addSource('st-corridor-segments', {
          type: 'geojson',
          data: buildSegmentsGeoJson(),
        });
      }

      // Subtle contrast under-casing in 3D & Satellite so safety corridor stays unmistakable above competing layers
      if (!map.getLayer('st-segments-casing')) {
        map.addLayer({
          id: 'st-segments-casing',
          type: 'line',
          source: 'st-corridor-segments',
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
            visibility: roadVisibleNow && st.mapMode !== 'street' ? 'visible' : 'none',
          },
          paint: {
            'line-color': '#2B1822',
            'line-opacity': 0.45,
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 8.5, 14, 12.2, 17, 17.5, 19, 22.5],
          },
        });
      }

      // Main colour-coded highway centerline: preserves exact classification colour,
      // smoothly thickens hovered/selected segment via feature-state, keeps all other segments crisp
      if (!map.getLayer('st-segments-core')) {
        map.addLayer({
          id: 'st-segments-core',
          type: 'line',
          source: 'st-corridor-segments',
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
            visibility: roadVisibleNow ? 'visible' : 'none',
          },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              11,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                9.2,
                ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
                8.4,
                5.2,
              ],
              14,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                13.2,
                ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
                12.0,
                7.5,
              ],
              17,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                18.8,
                ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
                17.2,
                11.0,
              ],
              19,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                23.6,
                ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
                21.6,
                14.0,
              ],
            ],
            'line-opacity': [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              1,
              ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
              1,
              ['get', 'isDimmed'],
              0.36,
              0.96,
            ],
            'line-width-transition': { duration: 150, delay: 0 },
            'line-opacity-transition': { duration: 150, delay: 0 },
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
            visibility: roadVisibleNow ? 'visible' : 'none',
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

      // Start & Destination corridor points (rendered via handcrafted kilometer stones — zero white circles)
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
          layout: {
            visibility: roadVisibleNow ? 'visible' : 'none',
          },
          paint: {
            'circle-radius': 3,
            'circle-color': '#452637',
            'circle-opacity': 0,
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

  // --- INITIALIZE MAPLIBRE ENGINE ONLY WHILE OVERVIEW IS ACTIVE (ZERO HIDDEN GPU CONSUMPTION) ---
  useEffect(() => {
    if (!isOverviewActive) {
      return undefined;
    }

    const ownerId = 'overview-corridor-map';
    let cancelled = false;
    let cancelCooldown = null;
    let initRafId = null;
    let initRetryTimer = null;
    let initResizeObserver = null;
    let idleReadinessTimer = null;
    let styleWatchdogTimer = null;
    let resizeRaf = 0;
    let moveOverlayRaf = 0;
    let resizeReframeTimer = null;
    let map = null;
    let mapCanvas = null;
    let ro = null;
    let unsubscribePanelLayout = null;
    let onContextLost = null;
    let onContextRestored = null;

    setMapInitError(null);
    setWebglContextLost(false);
    setMapEngineStatus('initializing');
    setOverviewMapReadiness('initializing');

    const MAX_WEBGL_RETRIES = 2;
    const RETRY_DELAYS_MS = [280, 650];

    const attachMapLifecycle = (createdMap) => {
      map = createdMap;
      mapRef.current = createdMap;
      styleReadyRef.current = false;
      acquireWebGLSlot(ownerId);
      try {
        const gl = createdMap.painter?.context?.gl;
        if (gl) registerWebGLCapabilitiesFromContext(gl);
      } catch {
        // Ignore capability read errors
      }
      setMapEngineStatus('loading');
      setOverviewMapReadiness('loading');
      registerOverviewMapInstance(createdMap, wrapperRef.current, () => styleReadyRef.current);

      // Handle transient WebGL context loss & restoration cleanly without destroying the map
      mapCanvas = typeof createdMap.getCanvas === 'function' ? createdMap.getCanvas() : null;
      if (mapCanvas) {
        onContextLost = (ev) => {
          ev.preventDefault();
          if (cancelled) return;
          setWebglContextLost(true);
        };
        onContextRestored = () => {
          resetWebGLFaults();
          if (cancelled || mapRef.current !== createdMap) return;
          setWebglContextLost(false);
          try {
            if (createdMap.isStyleLoaded?.()) {
              ensureCustomLayers(createdMap);
            }
            createdMap.resize();
            recomputeScreenOverlays();
          } catch {
            // MapLibre's internal style restore handles subsequent repaint
          }
        };
        mapCanvas.addEventListener('webglcontextlost', onContextLost, false);
        mapCanvas.addEventListener('webglcontextrestored', onContextRestored, false);
      }

      const executeSafeCorridorFit = (
        targetMap,
        targetBundle,
        {
          duration = 0,
          curve = 1.0,
          pitch,
          bearing,
          waitForPanels = true,
          respectManualNav = true,
        } = {}
      ) => {
        const fullBbox = computeCorridorFullBbox(targetBundle);
        if (!targetMap || !fullBbox) return;

        if (stableFitCancelRef.current) {
          stableFitCancelRef.current();
          stableFitCancelRef.current = null;
        }

        const runFit = () => {
          stableFitCancelRef.current = null;
          if (mapRef.current !== targetMap || !styleReadyRef.current) return;
          if (respectManualNav && userManuallyMovedRef.current) return;
          const st = stateRef.current;
          const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
          const fitted = safeFitMapBounds(targetMap, fullBbox, wrapperRef.current, {
            pitch: pitch !== undefined ? pitch : st.mapMode === '3d' ? 54 : 0,
            bearing: bearing !== undefined ? bearing : st.mapMode === '3d' ? -22 : 0,
            duration,
            curve,
            easing: easeOutCubic,
            minClearance: MIN_VISUAL_CLEARANCE_PX,
            onBeforeMove: () => {
              isProgrammaticMoveRef.current = true;
            },
          });
          if (fitted) {
            recomputeScreenOverlays();
          }
        };

        if (waitForPanels) {
          stableFitCancelRef.current = waitForStablePanelLayout(wrapperRef.current, runFit);
        } else {
          runFit();
        }
      };

      const markMapReady = () => {
        if (cancelled || mapRef.current !== createdMap) return;
        if (idleReadinessTimer) {
          clearTimeout(idleReadinessTimer);
          idleReadinessTimer = null;
        }
        setMapEngineStatus('ready');
        setOverviewMapReadiness('ready');
      };

      const handleStyleLoad = () => {
        if (cancelled || mapRef.current !== createdMap) return;
        resetWebGLFaults();
        if (styleWatchdogTimer) {
          clearTimeout(styleWatchdogTimer);
          styleWatchdogTimer = null;
        }
        mountedSatTemplateRef.current = null;
        ensureCustomLayers(createdMap);
        const b = stateRef.current.bundle;
        if (b?.corridor) {
          const saved = savedOverviewCamRef.current;
          const sameCorridorSaved = saved && saved.corridorId === b.corridor.id;
          initialSafeFramedCorridorRef.current = b.corridor.id;
          if (!sameCorridorSaved) {
            executeSafeCorridorFit(createdMap, b, {
              duration: 0,
              waitForPanels: true,
              respectManualNav: true,
            });
          }
        }
        setStyleReadySeq((n) => n + 1);
        recomputeScreenOverlays();

        // Wait for visible tiles & corridor paint (idle) with bounded fallback so intro never stalls
        createdMap.once('idle', markMapReady);
        if (idleReadinessTimer) clearTimeout(idleReadinessTimer);
        idleReadinessTimer = window.setTimeout(markMapReady, 1600);
      };

      createdMap.on('style.load', handleStyleLoad);

      // Style load watchdog: ensure OSM raster street basemap is active if initial style stalls
      if (styleWatchdogTimer) clearTimeout(styleWatchdogTimer);
      styleWatchdogTimer = window.setTimeout(() => {
        if (!cancelled && mapRef.current === createdMap && !styleReadyRef.current) {
          try {
            createdMap.setStyle(buildOsmRasterStreetStyle());
          } catch {
            // Ignore
          }
        }
      }, 7000);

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
      if (isWebGLInitError(e?.error)) {
        setMapInitError(e?.error?.message || 'WebGL graphics context lost and could not be restored.');
        setWebglContextLost(false);
        setMapEngineStatus('fallback-2d');
        setOverviewMapReadiness('fallback-2d');
        return;
      }
      if (
        !usedFallback &&
        !styleReadyRef.current &&
        (msg.includes('Failed to fetch') || msg.includes('NetworkError'))
      ) {
        usedFallback = true;
        try {
          map.setStyle(buildOsmRasterStreetStyle());
        } catch {
          // Ignore secondary style error
        }
      }
    });

    let lastSyncedZoom = null;
    let lastSyncedBearing = null;
    let lastSyncedPitch = null;
    let lastSyncedTileZoom = null;

    const syncCameraStoreIfChanged = () => {
      const z = Number(map.getZoom().toFixed(2));
      const b = Math.round(map.getBearing());
      const p = Math.round(map.getPitch());
      if (z !== lastSyncedZoom || b !== lastSyncedBearing || p !== lastSyncedPitch) {
        lastSyncedZoom = z;
        lastSyncedBearing = b;
        lastSyncedPitch = p;
        setCameraState({ zoom: z, bearing: b, pitch: p });
      }
      const tileZ = Math.min(SATELLITE_PROVIDER.nativeMaxZoom, Math.max(10, Math.round(z)));
      if (tileZ !== lastSyncedTileZoom) {
        lastSyncedTileZoom = tileZ;
        setImageryStatus({ activeTileZoom: tileZ });
      }
    };

    // Coalesce screen overlay projection to 1 rAF per frame; zero global store writes during drag/zoom!
    const onMove = () => {
      if (!moveOverlayRaf) {
        moveOverlayRaf = requestAnimationFrame(() => {
          moveOverlayRaf = 0;
          if (mapRef.current === map) recomputeScreenOverlays();
        });
      }
    };
    map.on('move', onMove);

    // Immediately clear hover states & pause ambient effects during dragging, zooming, rotating, or pitching
    const startInteraction = (isDrag = false, isUserEvent = false) => {
      isInteractingRef.current = true;
      if (isUserEvent && !isProgrammaticMoveRef.current) {
        userManuallyMovedRef.current = true;
      }
      document.documentElement.classList.add('st-map-interacting');
      if (isDrag) {
        wrapperRef.current?.classList.add('st-map-dragging');
        document.documentElement.classList.add('st-map-dragging');
      }
      setHoveredMarkerId(null);
      if (stateRef.current.hoverSource === 'map' || stateRef.current.hoverSource === 'marker') {
        setHoveredSegment(null);
      }
    };
    const endInteraction = () => {
      isInteractingRef.current = false;
      isProgrammaticMoveRef.current = false;
      wrapperRef.current?.classList.remove('st-map-dragging');
      document.documentElement.classList.remove('st-map-dragging', 'st-map-interacting');
      syncCameraStoreIfChanged();
      recomputeScreenOverlays();
    };

    map.on('dragstart', (e) => startInteraction(true, Boolean(e?.originalEvent)));
    map.on('zoomstart', (e) => startInteraction(false, Boolean(e?.originalEvent)));
    map.on('rotatestart', (e) => startInteraction(false, Boolean(e?.originalEvent)));
    map.on('pitchstart', (e) => startInteraction(false, Boolean(e?.originalEvent)));
    map.on('dragend', endInteraction);
    map.on('zoomend', endInteraction);
    map.on('moveend', endInteraction);

    // Road hover & click interactions (single coordinated hover source: 'map')
    map.on('mousemove', 'st-segments-hit', (e) => {
      if (isInteractingRef.current) return;
      if (hoverLeaveTimerRef.current) {
        clearTimeout(hoverLeaveTimerRef.current);
        hoverLeaveTimerRef.current = null;
      }
      wrapperRef.current?.classList.add('st-map-segment-hover');
      const segId = e.features?.[0]?.properties?.id;
      if (segId && (segId !== stateRef.current.hoveredSegmentId || stateRef.current.hoverSource !== 'map')) {
        setHoveredSegment(segId, 'map');
      }
    });

    map.on('mouseleave', 'st-segments-hit', () => {
      wrapperRef.current?.classList.remove('st-map-segment-hover');
      if (hoverLeaveTimerRef.current) clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = setTimeout(() => {
        if (stateRef.current.hoverSource === 'map') {
          setHoveredSegment(null);
        }
      }, 35);
    });

    map.on('click', (e) => {
      if (!map.getLayer('st-segments-hit')) return;
      // Keep map immediately usable even during initial corridor draw
      if (traceRafRef.current) {
        cancelAnimationFrame(traceRafRef.current);
        traceRafRef.current = null;
        ['st-segments-core', 'st-endpoint-dots'].forEach((layerId) => {
          if (map.getLayer(layerId)) {
            try {
              map.setFilter(layerId, null);
            } catch {
              // Ignore
            }
          }
        });
        setRouteRevealReady(true);
      }
      const hits = map.queryRenderedFeatures(e.point, { layers: ['st-segments-hit'] });
      if (hits.length > 0) {
        const segId = hits[0].properties?.id;
        if (segId) {
          window.dispatchEvent(new CustomEvent('speedtwin:cursor-headlight'));
          setActiveLandmarkId(null);
          selectSegment(segId, { focusCamera: true });
          return;
        }
      }
      setActiveLandmarkId(null);
      if (stateRef.current.selectedSegmentId) {
        deselectSegment();
      }
    });

    ro = new ResizeObserver(() => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (mapRef.current !== map) return;
        try {
          map.resize();
          recomputeScreenOverlays();
          if (resizeReframeTimer) clearTimeout(resizeReframeTimer);
          resizeReframeTimer = setTimeout(() => {
            const st = stateRef.current;
            if (
              mapRef.current !== map ||
              !styleReadyRef.current ||
              !st.bundle?.corridor ||
              userManuallyMovedRef.current ||
              st.selectedSegmentId
            ) {
              return;
            }
            executeSafeCorridorFit(map, st.bundle, {
              duration: st.reducedMotionOverride ? 0 : 320,
              waitForPanels: true,
              respectManualNav: true,
            });
          }, 120);
        } catch {
          // Ignore resize on destroyed instance
        }
      });
    });
    if (wrapperRef.current) ro.observe(wrapperRef.current);

    // Subscribe to floating panel collapse/expand/resize/reset/dragEnd layout events
    unsubscribePanelLayout = subscribePanelLayoutChange(({ reason }) => {
      const st = stateRef.current;
      if (mapRef.current !== map || !styleReadyRef.current || !st.bundle?.corridor) {
        return;
      }
      if (reason === 'dragEnd') {
        // After a panel drag ends, gently reframe ONLY if the dropped panel now obscures part of the route or endpoints
        if (!isRouteObscuredByPanels(map, st.bundle, wrapperRef.current, MIN_VISUAL_CLEARANCE_PX)) {
          return;
        }
        executeSafeCorridorFit(map, st.bundle, {
          duration: st.reducedMotionOverride ? 0 : 420,
          pitch: map.getPitch(),
          bearing: map.getBearing(),
          waitForPanels: false,
          respectManualNav: false,
        });
        return;
      }

      if (
        (reason === 'collapseToggle' || reason === 'reset' || reason === 'resize') &&
        !userManuallyMovedRef.current &&
        !st.selectedSegmentId
      ) {
        executeSafeCorridorFit(map, st.bundle, {
          duration: st.reducedMotionOverride || !st.introComplete ? 0 : 360,
          waitForPanels: true,
          respectManualNav: true,
        });
      }
    });
    };

    const attemptCreateMap = (attempt = 0) => {
      if (cancelled || mapRef.current) return;
      const container = mapContainerRef.current;
      if (!container) return;

      // Never initialize MapLibre into a 0x0 container (prevents framebuffer & WebGL init errors)
      const rect = container.getBoundingClientRect();
      if (rect.width < 32 || rect.height < 32) {
        if (!initResizeObserver && typeof ResizeObserver !== 'undefined') {
          initResizeObserver = new ResizeObserver(() => {
            const r = container.getBoundingClientRect();
            if (r.width >= 32 && r.height >= 32) {
              initResizeObserver?.disconnect();
              initResizeObserver = null;
              attemptCreateMap(attempt);
            }
          });
          initResizeObserver.observe(container);
        } else {
          initRafId = requestAnimationFrame(() => attemptCreateMap(attempt));
        }
        return;
      }

      // Check browser WebGL1 availability (zero mandatory WebGL2 dependency)
      if (!hasWebGL1Api()) {
        setMapInitError('WebGL is not supported by this browser.');
        setMapEngineStatus('fallback-2d');
        setOverviewMapReadiness('fallback-2d');
        return;
      }

      const savedCam = savedOverviewCamRef.current;
      const activeCorridorIdNow = stateRef.current.bundle?.corridor?.id || null;
      const useSavedCam = Boolean(savedCam && (!activeCorridorIdNow || savedCam.corridorId === activeCorridorIdNow));

      try {
        const created = new maplibregl.Map({
          container,
          style: buildOsmRasterStreetStyle(),
          center: useSavedCam ? savedCam.center : [79.558, 11.926],
          zoom: useSavedCam ? savedCam.zoom : 13.2,
          minZoom: 7.5,
          maxZoom: 18.8,
          maxPitch: 68,
          pitch: useSavedCam ? savedCam.pitch : 0,
          bearing: useSavedCam ? savedCam.bearing : 0,
          dragRotate: true,
          touchPitch: true,
          pitchWithRotate: true,
          attributionControl: true,
          pixelRatio: getAdaptivePixelRatio(),
          // MapLibre GL v5.24.1 explicit WebGL1 context configuration
          canvasContextAttributes: {
            ...WEBGL1_CONTEXT_ATTRIBUTES,
          },
        });
        attachMapLifecycle(created);
      } catch (err) {
        // Distinguish transient WebGL context reclamation/GPU init hiccup from permanent unavailability
        if (attempt < MAX_WEBGL_RETRIES) {
          setMapEngineStatus('recovering');
          setOverviewMapReadiness('recovering');
          const delay = RETRY_DELAYS_MS[attempt] ?? 320;
          initRetryTimer = window.setTimeout(() => {
            attemptCreateMap(attempt + 1);
          }, delay);
        } else {
          recordWebGLFault();
          const detail = err?.statusMessage
            ? `${err.message} (${err.statusMessage})`
            : err?.message || 'WebGL graphics context unavailable.';
          setMapInitError(detail);
          setMapEngineStatus('fallback-2d');
          setOverviewMapReadiness('fallback-2d');
        }
      }
    };

    // Wait for any outgoing module's WebGL context to finish releasing before creating Overview map
    cancelCooldown = scheduleAfterWebGLCooldown(() => attemptCreateMap(0), { cooldownMs: 95 });

    return () => {
      cancelled = true;
      document.documentElement.classList.remove('st-map-dragging', 'st-map-interacting');
      if (cancelCooldown) {
        cancelCooldown();
        cancelCooldown = null;
      }
      if (initRafId) cancelAnimationFrame(initRafId);
      if (initRetryTimer) clearTimeout(initRetryTimer);
      if (idleReadinessTimer) clearTimeout(idleReadinessTimer);
      if (styleWatchdogTimer) clearTimeout(styleWatchdogTimer);
      if (initResizeObserver) initResizeObserver.disconnect();
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (moveOverlayRaf) cancelAnimationFrame(moveOverlayRaf);
      if (resizeReframeTimer) clearTimeout(resizeReframeTimer);
      if (stableFitCancelRef.current) {
        stableFitCancelRef.current();
        stableFitCancelRef.current = null;
      }
      if (satTimeoutRef.current) clearTimeout(satTimeoutRef.current);
      if (hoverLeaveTimerRef.current) clearTimeout(hoverLeaveTimerRef.current);
      if (traceRafRef.current) cancelAnimationFrame(traceRafRef.current);
      if (pulseRafRef.current) cancelAnimationFrame(pulseRafRef.current);
      if (boundaryRafRef.current) cancelAnimationFrame(boundaryRafRef.current);
      if (extrusionRafRef.current) cancelAnimationFrame(extrusionRafRef.current);
      if (unsubscribePanelLayout) unsubscribePanelLayout();
      if (ro) ro.disconnect();
      if (mapCanvas && onContextLost) {
        mapCanvas.removeEventListener('webglcontextlost', onContextLost, false);
      }
      if (mapCanvas && onContextRestored) {
        mapCanvas.removeEventListener('webglcontextrestored', onContextRestored, false);
      }
      if (map) {
        try {
          const c = map.getCenter();
          savedOverviewCamRef.current = {
            corridorId: stateRef.current.bundle?.corridor?.id || null,
            center: [c.lng, c.lat],
            zoom: map.getZoom(),
            bearing: map.getBearing(),
            pitch: map.getPitch(),
          };
        } catch {
          // Ignore camera capture error on destroyed map
        }
        unregisterOverviewMapInstance(map);
        styleReadyRef.current = false;
        disposeMapLibreSafely(map, ownerId);
      } else {
        releaseWebGLSlot(ownerId);
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOverviewActive, webglRetrySeq]);

  // --- MAP MODE LAYER SYNC (Casing visibility; DEM/terrain/extrusion strictly gated behind feature flag) ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return undefined;

    if (extrusionRafRef.current) {
      cancelAnimationFrame(extrusionRafRef.current);
      extrusionRafRef.current = null;
    }

    if (map.getLayer('st-segments-casing')) {
      try {
        map.setLayoutProperty(
          'st-segments-casing',
          'visibility',
          mapMode === 'street' ? 'none' : 'visible'
        );
      } catch {
        // Ignore
      }
    }

    if (!FEATURE_FLAGS.ENABLE_MAP_3D_TERRAIN_AND_EXTRUSIONS) {
      return undefined;
    }

    const isGeo3D = mapMode === '3d';

    const applyExtrusionScale = (scale) => {
      if (!mapRef.current) return;
      if (map.getLayer('st-geo-buildings-3d')) {
        try {
          map.setPaintProperty('st-geo-buildings-3d', 'fill-extrusion-height', [
            '*',
            scale,
            ['coalesce', ['get', 'render_height'], 6.5],
          ]);
          map.setPaintProperty('st-geo-buildings-3d', 'fill-extrusion-base', [
            '*',
            scale,
            ['coalesce', ['get', 'render_min_height'], 0],
          ]);
        } catch {
          // Ignore if layer unmounted
        }
      }
      if (map.getLayer('st-geo-vegetation-3d')) {
        try {
          map.setPaintProperty('st-geo-vegetation-3d', 'fill-extrusion-height', 4.8 * scale);
        } catch {
          // Ignore
        }
      }
    };

    if (isGeo3D) {
      ['st-geo-hillshade', 'st-geo-vegetation-3d', 'st-geo-buildings-3d'].forEach((id) => {
        if (map.getLayer(id)) {
          try {
            map.setLayoutProperty(id, 'visibility', 'visible');
          } catch {
            // Ignore
          }
        }
      });

      try {
        map.setLight({
          anchor: 'map',
          color: '#FFF6E8',
          intensity: 0.58,
          position: [1.35, 212, 40],
        });
      } catch {
        // Ignore
      }

      try {
        if (typeof map.setSky === 'function') {
          map.setSky({
            'sky-color': '#D9E8F5',
            'sky-horizon-blend': 0.52,
            'horizon-color': '#F8ECE8',
            'horizon-fog-blend': 0.45,
            'fog-color': '#F3E8E5',
            'fog-ground-blend': 0.3,
          });
        }
      } catch {
        // Ignore if unsupported
      }

      try {
        if (map.getSource('st-terrain-dem')) {
          map.setTerrain({ source: 'st-terrain-dem', exaggeration: 1.35 });
        }
      } catch {
        // Terrain elevation optional fallback
      }

      if (reducedMotion) {
        applyExtrusionScale(1);
      } else {
        const startTime = performance.now();
        const duration = 680;
        const animateRise = (now) => {
          const t = Math.min(1, (now - startTime) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          applyExtrusionScale(eased);
          if (t < 1) {
            extrusionRafRef.current = requestAnimationFrame(animateRise);
          } else {
            extrusionRafRef.current = null;
          }
        };
        applyExtrusionScale(0.02);
        extrusionRafRef.current = requestAnimationFrame(animateRise);
      }
    } else {
      try {
        map.setTerrain(null);
      } catch {
        // Ignore
      }
      try {
        map.setLight({
          anchor: 'viewport',
          color: '#FFFFFF',
          intensity: 0.45,
          position: [1.15, 210, 30],
        });
      } catch {
        // Ignore
      }
      try {
        if (typeof map.setSky === 'function') {
          map.setSky(undefined);
        }
      } catch {
        // Ignore
      }

      applyExtrusionScale(0);
      ['st-geo-hillshade', 'st-geo-vegetation-3d', 'st-geo-buildings-3d'].forEach((id) => {
        if (map.getLayer(id)) {
          try {
            map.setLayoutProperty(id, 'visibility', 'none');
          } catch {
            // Ignore
          }
        }
      });
    }

    return () => {
      if (extrusionRafRef.current) {
        cancelAnimationFrame(extrusionRafRef.current);
        extrusionRafRef.current = null;
      }
    };
  }, [mapMode, styleReadySeq, reducedMotion]);

  // --- RESOLVE & MOUNT VERIFIED SATELLITE PROVIDER WHEN ENTERING SATELLITE MODE OR RETRYING ---
  const corridorIdForSat = bundle?.corridor?.id || null;
  useEffect(() => {
    const map = mapRef.current;
    const currentBundle = stateRef.current.bundle;
    if (!map || !styleReadyRef.current || !corridorIdForSat || !currentBundle) return;

    if (mapMode !== 'satellite') {
      if (map.getLayer('st-satellite-raster')) {
        map.setLayoutProperty('st-satellite-raster', 'visibility', 'none');
      }
      applyDaytimeStreetPolish(map, false);
      return;
    }

    let cancelled = false;
    setNoticeDismissed(false);
    setImageryStatus({
      satelliteLoadState: 'loading',
      satelliteErrorCategory: null,
      warning: null,
    });

    resolveActiveSatelliteProvider(currentBundle.corridor.centerGps, {
      forceRefresh: imageryStatus.retrySeq > 0,
    }).then((res) => {
      if (cancelled || !mapRef.current || stateRef.current.mapMode !== 'satellite') return;

      if (!res.ok || !res.provider) {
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
  }, [mapMode, styleReadySeq, corridorIdForSat, imageryStatus.retrySeq, mountSatelliteLayer, setImageryStatus]);

  // --- SYNC DATA, FILTERS & STYLES ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !bundle) return;

    map.getSource('st-corridor-segments')?.setData(buildSegmentsGeoJson());
    map.getSource('st-corridor-flow')?.setData(buildCorridorFlowLineGeoJson());
    map.getSource('st-safety-zones')?.setData(buildSafetyZonesGeoJson());
    map.getSource('st-endpoints')?.setData(buildEndpointsGeoJson());

    if (map.getLayer('st-safety-zones-fill')) {
      const roadReady = Boolean(isIntroRoadHandoffReady() || introComplete || reducedMotion);
      const zVis = roadReady && showSafetyZones ? 'visible' : 'none';
      map.setLayoutProperty('st-safety-zones-fill', 'visibility', zVis);
      map.setLayoutProperty('st-safety-zones-outline', 'visibility', zVis);
    }

    if (
      bundle?.corridor &&
      initialSafeFramedCorridorRef.current !== bundle.corridor.id &&
      !selectedSegmentId
    ) {
      initialSafeFramedCorridorRef.current = bundle.corridor.id;
      userManuallyMovedRef.current = false;
      const fullBbox = computeCorridorFullBbox(bundle);
      if (fullBbox) {
        if (stableFitCancelRef.current) stableFitCancelRef.current();
        stableFitCancelRef.current = waitForStablePanelLayout(wrapperRef.current, () => {
          stableFitCancelRef.current = null;
          if (mapRef.current !== map || !styleReadyRef.current || userManuallyMovedRef.current) return;
          const fitted = safeFitMapBounds(map, fullBbox, wrapperRef.current, {
            pitch: stateRef.current.mapMode === '3d' ? 54 : 0,
            bearing: stateRef.current.mapMode === '3d' ? -22 : 0,
            duration: 0,
            minClearance: MIN_VISUAL_CLEARANCE_PX,
            onBeforeMove: () => {
              isProgrammaticMoveRef.current = true;
            },
          });
          if (fitted) {
            recomputeScreenOverlays();
          }
        });
      }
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

  // --- PURE FEATURE-STATE SELECTION HIGHLIGHTING (Zero dimming of other segments) ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !bundle || !map.getSource('st-corridor-segments')) {
      return;
    }

    if (prevSelectedFeatureIdRef.current !== null) {
      try {
        map.setFeatureState(
          { source: 'st-corridor-segments', id: prevSelectedFeatureIdRef.current },
          { selected: false }
        );
      } catch {
        // Ignore if corridor switched
      }
      prevSelectedFeatureIdRef.current = null;
    }

    if (selectedSegment) {
      try {
        map.setFeatureState(
          { source: 'st-corridor-segments', id: selectedSegment.segmentNumber },
          { selected: true }
        );
        prevSelectedFeatureIdRef.current = selectedSegment.segmentNumber;
      } catch {
        // Ignore
      }
    }
  }, [selectedSegment, bundle, styleReadySeq]);

  // --- PURE FEATURE-STATE BIDIRECTIONAL HOVER HIGHLIGHTING ---
  // Zero pop-ups, zero camera pan, zero opacity dimming of other segments, zero paint transitions on ordinary hover!
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !bundle || !map.getSource('st-corridor-segments')) {
      return;
    }

    if (prevHoveredFeatureIdRef.current !== null) {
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

    if (hoveredSegment) {
      try {
        map.setFeatureState(
          { source: 'st-corridor-segments', id: hoveredSegment.segmentNumber },
          { hover: true }
        );
        prevHoveredFeatureIdRef.current = hoveredSegment.segmentNumber;
      } catch {
        // Ignore
      }
    }
  }, [hoveredSegment, bundle, styleReadySeq]);

  // --- OPTIONAL LEGEND CATEGORY HOVER (Only touches paint when explicitly hovering a risk legend category) ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getLayer('st-segments-core')) {
      return;
    }

    const activeCat = hoveredDecisionCategory || null;
    if (activeCategoryPaintRef.current === activeCat) return;
    activeCategoryPaintRef.current = activeCat;

    if (activeCat) {
      map.setPaintProperty('st-segments-core', 'line-opacity', [
        'case',
        ['==', ['get', 'decision'], activeCat],
        1,
        ['boolean', ['feature-state', 'hover'], false],
        1,
        ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
        1,
        0.34,
      ]);
      map.setPaintProperty('st-segments-core', 'line-width', [
        'interpolate',
        ['linear'],
        ['zoom'],
        11,
        ['case', ['==', ['get', 'decision'], activeCat], 8.6, 5.2],
        14,
        ['case', ['==', ['get', 'decision'], activeCat], 12.2, 7.5],
        17,
        ['case', ['==', ['get', 'decision'], activeCat], 17.6, 11.0],
        19,
        ['case', ['==', ['get', 'decision'], activeCat], 22.2, 14.0],
      ]);
    } else {
      map.setPaintProperty('st-segments-core', 'line-opacity', [
        'case',
        ['boolean', ['feature-state', 'hover'], false],
        1,
        ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
        1,
        ['get', 'isDimmed'],
        0.36,
        0.96,
      ]);
      map.setPaintProperty('st-segments-core', 'line-width', [
        'interpolate',
        ['linear'],
        ['zoom'],
        11,
        [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          9.2,
          ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
          8.4,
          5.2,
        ],
        14,
        [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          13.2,
          ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
          12.0,
          7.5,
        ],
        17,
        [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          18.8,
          ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
          17.2,
          11.0,
        ],
        19,
        [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          23.6,
          ['any', ['boolean', ['feature-state', 'selected'], false], ['get', 'isSelected']],
          21.6,
          14.0,
        ],
      ]);
    }
  }, [hoveredDecisionCategory, styleReadySeq]);

  // --- ATOMIC SINGLE-OWNER ROAD HANDOFF FROM OPENING SEQUENCE ---
  // Keeps MapLibre's corridor layers hidden until OpeningSequence's morphed highway reaches exact
  // 1:1 pixel lock (morphT === 1.0), preventing any duplicate or competing road during the intro.
  useEffect(() => {
    const applyRoadVisibility = (handoffReady) => {
      const map = mapRef.current;
      if (!map || !styleReadyRef.current) return;
      const st = stateRef.current;
      const visible = Boolean(handoffReady || st.introComplete || st.reducedMotionOverride || reducedMotion);
      const vis = visible ? 'visible' : 'none';
      const setVis = (id, v) => {
        if (map.getLayer(id)) {
          try {
            map.setLayoutProperty(id, 'visibility', v);
          } catch {
            // Ignore during style transition
          }
        }
      };
      setVis('st-segments-core', vis);
      setVis('st-corridor-chevrons', vis);
      setVis('st-endpoint-dots', vis);
      setVis('st-segments-casing', visible && st.mapMode !== 'street' ? 'visible' : 'none');
      setVis('st-safety-zones-fill', visible && st.showSafetyZones ? 'visible' : 'none');
      setVis('st-safety-zones-outline', visible && st.showSafetyZones ? 'visible' : 'none');
      if (visible) {
        map.triggerRepaint?.();
      }
    };

    const unsub = subscribeIntroRoadHandoff(applyRoadVisibility);
    applyRoadVisibility(isIntroRoadHandoffReady());
    return unsub;
  }, [styleReadySeq, introComplete, reducedMotion, mapMode, showSafetyZones]);

  // Re-sync projected landmarks whenever returning to Overview from another module or completing intro
  useEffect(() => {
    if (activeNav !== 'overview') return undefined;
    if (introComplete || reducedMotion) {
      setRouteRevealReady(true);
    }
    const raf = requestAnimationFrame(() => {
      mapRef.current?.resize?.();
      recomputeScreenOverlays();
    });
    return () => cancelAnimationFrame(raf);
  }, [activeNav, introComplete, reducedMotion, recomputeScreenOverlays]);

  // --- ONE-SHOT PROGRESSIVE REAL-HIGHWAY TRACE ON CORRIDOR SWITCH ---
  useEffect(() => {
    const map = mapRef.current;
    const corridorId = bundle?.corridor?.id;
    if (!map || !styleReadyRef.current || !corridorId || !introComplete) {
      return undefined;
    }

    if (tracedCorridorIdRef.current === corridorId) {
      setRouteRevealReady(true);
      return undefined;
    }
    const hadPriorCorridor = Boolean(tracedCorridorIdRef.current);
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
          map.setPaintProperty('st-corridor-chevrons', 'icon-opacity', 0.78);
        } catch {
          // Ignore
        }
      }
    };

    if (reducedMotion || !hadPriorCorridor) {
      // On initial intro handoff, the miniature highway has already morphed directly onto
      // this exact geographical corridor — keep st-segments-core continuously visible with
      // zero disappear/re-draw flash, while still triggering sequential landmark reveal!
      clearTraceFilters();
      setRouteRevealReady(true);
      return undefined;
    }

    setRouteRevealReady(false);

    // Progressive route sweep synchronized smoothly on subsequent corridor switches
    const startDelayMs = 340;
    const durationMs = MOTION_DURATION.routeTraceMs;
    let startTime = null;
    let lastRevealed = 0;
    let delayTimer = null;

    const tick = (now) => {
      if (!mapRef.current || !styleReadyRef.current) return;
      if (startTime === null) startTime = now;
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
        const chevAlpha = t < 0.62 ? 0 : Math.min(0.78, ((t - 0.62) / 0.38) * 0.78);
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

    delayTimer = window.setTimeout(() => {
      traceRafRef.current = requestAnimationFrame(tick);
    }, startDelayMs);

    return () => {
      if (delayTimer) window.clearTimeout(delayTimer);
      if (traceRafRef.current) {
        cancelAnimationFrame(traceRafRef.current);
        traceRafRef.current = null;
      }
      clearTraceFilters();
    };
  }, [bundle, introComplete, styleReadySeq, reducedMotion, mapMode]);

  // --- POST-INTRO SETTLED SAFE-VIEWPORT GUARANTEE ---
  // Once the cinematic introduction completes and all floating panels settle into final bounds,
  // re-verify corridor framing so the highway + both endpoints sit 100% clear of every panel (>= 32px).
  useEffect(() => {
    const map = mapRef.current;
    if (!introComplete) {
      introReframedRef.current = false;
      return undefined;
    }
    if (
      introReframedRef.current ||
      !map ||
      !styleReadyRef.current ||
      !bundle?.corridor ||
      userManuallyMovedRef.current ||
      selectedSegmentId
    ) {
      return undefined;
    }
    const fullBbox = computeCorridorFullBbox(bundle);
    if (!fullBbox) return undefined;
    introReframedRef.current = true;

    const cancel = waitForStablePanelLayout(wrapperRef.current, () => {
      if (mapRef.current !== map || !styleReadyRef.current || userManuallyMovedRef.current) return;
      if (stateRef.current.selectedSegmentId) return;
      // Only move the camera if panels actually obscure the highway; otherwise preserve exact
      // pixel alignment established during the Stage B/C cinematic spatial handoff!
      if (!isRouteObscuredByPanels(map, bundle, wrapperRef.current, MIN_VISUAL_CLEARANCE_PX)) {
        recomputeScreenOverlays();
        return;
      }
      const fitted = safeFitMapBounds(map, fullBbox, wrapperRef.current, {
        pitch: stateRef.current.mapMode === '3d' ? 54 : 0,
        bearing: stateRef.current.mapMode === '3d' ? -22 : 0,
        duration: stateRef.current.reducedMotionOverride ? 0 : 280,
        minClearance: MIN_VISUAL_CLEARANCE_PX,
        onBeforeMove: () => {
          isProgrammaticMoveRef.current = true;
        },
      });
      if (fitted) {
        recomputeScreenOverlays();
      }
    });

    return () => cancel();
  }, [introComplete, bundle, styleReadySeq, selectedSegmentId, recomputeScreenOverlays]);

  // --- CAMERA COMMANDS (2D Overhead & F4 Map-Inspired 3D Perspective Exploration) ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameraCommand.seq || !bundle) return;
    if (cameraCommand.seq === lastCameraCmdSeqRef.current) return;
    lastCameraCmdSeqRef.current = cameraCommand.seq;

    const resetDuration = reducedMotionOverride ? 0 : MOTION_DURATION.geoResetMs;
    const focusDuration = reducedMotionOverride ? 0 : MOTION_DURATION.geoFocusMs;
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const inGeo3D = mapMode === '3d';
    map.stop();

    const safePadding = computeSafeMapPadding(wrapperRef.current, {
      minClearance: MIN_VISUAL_CLEARANCE_PX,
    });
    const fullBbox = computeCorridorFullBbox(bundle) || bundle.corridor.bbox;

    if (cameraCommand.type === 'fitCorridor') {
      const isCorridorSwitch = Boolean(cameraCommand.payload?.isCorridorSwitch);
      userManuallyMovedRef.current = false;
      initialSafeFramedCorridorRef.current = bundle.corridor.id;
      if (stableFitCancelRef.current) stableFitCancelRef.current();
      stableFitCancelRef.current = waitForStablePanelLayout(wrapperRef.current, () => {
        stableFitCancelRef.current = null;
        if (mapRef.current !== map) return;
        const fitted = safeFitMapBounds(map, fullBbox, wrapperRef.current, {
          pitch: stateRef.current.mapMode === '3d' ? 54 : 0,
          bearing: stateRef.current.mapMode === '3d' ? -22 : 0,
          duration: reducedMotionOverride ? 0 : isCorridorSwitch ? 1120 : resetDuration,
          curve: isCorridorSwitch ? 1.24 : 1.0,
          easing: easeOutCubic,
          minClearance: MIN_VISUAL_CLEARANCE_PX,
          onBeforeMove: () => {
            isProgrammaticMoveRef.current = true;
          },
        });
        if (fitted) {
          recomputeScreenOverlays();
        }
      });
    } else if (cameraCommand.type === 'focusSegment') {
      const targetId = cameraCommand.payload?.segmentId || selectedSegmentId;
      const seg = bundle.segments.find((s) => s.id === targetId);
      if (seg) {
        userManuallyMovedRef.current = false;
        isProgrammaticMoveRef.current = true;
        if (traceRafRef.current) {
          cancelAnimationFrame(traceRafRef.current);
          traceRafRef.current = null;
          ['st-segments-core', 'st-endpoint-dots'].forEach((layerId) => {
            if (map.getLayer(layerId)) {
              try {
                map.setFilter(layerId, null);
              } catch {
                // Ignore
              }
            }
          });
          setRouteRevealReady(true);
        }
        if (inGeo3D) {
          // Intelligent 3D camera framed cleanly inside unobstructed open map space
          const obliqueBearing = computeSegmentObliqueBearing(seg);
          map.easeTo({
            center: seg.gpsMid,
            zoom: Math.max(16.2, Math.min(17.1, map.getZoom() > 15.8 ? map.getZoom() : 16.5)),
            pitch: 58,
            bearing: obliqueBearing,
            padding: safePadding,
            duration: focusDuration,
            easing: easeOutCubic,
          });
        } else {
          const bufPoly = turf.buffer(
            seg.lineFeature,
            Math.max(120, (seg.bufferRadiusMeters || 48) * 2.2) / 1000,
            { units: 'kilometers', steps: 12 }
          );
          const bbox = turf.bbox(bufPoly);
          safeFitMapBounds(map, bbox, wrapperRef.current, {
            pitch: 0,
            bearing: map.getBearing(),
            maxZoom: 16.4,
            extraMargin: 16,
            duration: focusDuration,
            easing: easeOutCubic,
            minClearance: MIN_VISUAL_CLEARANCE_PX,
            onBeforeMove: () => {
              isProgrammaticMoveRef.current = true;
            },
          });
        }
      }
    } else if (cameraCommand.type === 'modeTransition') {
      const targetMode = cameraCommand.payload?.mode || mapMode;
      const prevMode = cameraCommand.payload?.prevMode;
      const segId = cameraCommand.payload?.selectedSegmentId;
      const seg = segId ? bundle.segments.find((s) => s.id === segId) : null;
      isProgrammaticMoveRef.current = true;

      if (targetMode === '3d') {
        if (prevMode !== '3d') {
          prevOverheadCamRef.current = {
            center: map.getCenter().toArray(),
            zoom: map.getZoom(),
            bearing: map.getBearing(),
            pitch: map.getPitch(),
          };
        }
        if (seg) {
          map.easeTo({
            center: seg.gpsMid,
            zoom: Math.max(map.getZoom(), 16.3),
            pitch: 58,
            bearing: computeSegmentObliqueBearing(seg),
            padding: safePadding,
            duration: reducedMotionOverride ? 0 : 1020,
            easing: easeOutCubic,
          });
        } else {
          const currZoom = map.getZoom();
          const anchor = currZoom < 14.3 ? pickScenic3DAnchor(bundle) : map.getCenter().toArray();
          map.easeTo({
            center: anchor || map.getCenter().toArray(),
            zoom: Math.max(currZoom, 15.1),
            pitch: 56,
            bearing: -24,
            padding: safePadding,
            duration: reducedMotionOverride ? 0 : 1120,
            easing: easeOutCubic,
          });
        }
      } else if (targetMode === 'street' && prevMode === '3d' && prevOverheadCamRef.current && !seg) {
        const saved = prevOverheadCamRef.current;
        map.easeTo({
          center: saved.center,
          zoom: saved.zoom,
          bearing: 0,
          pitch: 0,
          padding: { top: 0, bottom: 0, left: 0, right: 0 },
          duration: reducedMotionOverride ? 0 : 860,
          easing: easeOutCubic,
        });
      } else if (seg) {
        const bufPoly = turf.buffer(
          seg.lineFeature,
          Math.max(120, (seg.bufferRadiusMeters || 48) * 2.2) / 1000,
          { units: 'kilometers', steps: 12 }
        );
        const bbox = turf.bbox(bufPoly);
        safeFitMapBounds(map, bbox, wrapperRef.current, {
          pitch: 0,
          bearing: 0,
          maxZoom: 16.4,
          extraMargin: 16,
          duration: reducedMotionOverride ? 0 : 760,
          easing: easeOutCubic,
          minClearance: MIN_VISUAL_CLEARANCE_PX,
          onBeforeMove: () => {
            isProgrammaticMoveRef.current = true;
          },
        });
      } else {
        safeFitMapBounds(map, fullBbox, wrapperRef.current, {
          pitch: 0,
          bearing: 0,
          duration: reducedMotionOverride ? 0 : 620,
          easing: easeOutCubic,
          minClearance: MIN_VISUAL_CLEARANCE_PX,
          onBeforeMove: () => {
            isProgrammaticMoveRef.current = true;
          },
        });
      }
    } else if (cameraCommand.type === 'zoomIn') {
      map.zoomIn({ duration: reducedMotionOverride ? 0 : 260 });
    } else if (cameraCommand.type === 'zoomOut') {
      map.zoomOut({ duration: reducedMotionOverride ? 0 : 260 });
    } else if (cameraCommand.type === 'rotateLeft') {
      map.easeTo({
        bearing: map.getBearing() - 35,
        duration: reducedMotionOverride ? 0 : 320,
        easing: easeOutCubic,
      });
    } else if (cameraCommand.type === 'rotateRight') {
      map.easeTo({
        bearing: map.getBearing() + 35,
        duration: reducedMotionOverride ? 0 : 320,
        easing: easeOutCubic,
      });
    } else if (cameraCommand.type === 'tiltUp') {
      map.easeTo({
        pitch: Math.min(64, map.getPitch() + 14),
        duration: reducedMotionOverride ? 0 : 300,
      });
    } else if (cameraCommand.type === 'tiltDown') {
      map.easeTo({
        pitch: Math.max(0, map.getPitch() - 14),
        duration: reducedMotionOverride ? 0 : 300,
      });
    } else if (cameraCommand.type === 'topView') {
      map.easeTo({ pitch: 0, duration: reducedMotionOverride ? 0 : 400 });
    } else if (cameraCommand.type === 'isometricView') {
      map.easeTo({ pitch: 56, bearing: -24, duration: reducedMotionOverride ? 0 : 450 });
    } else if (cameraCommand.type === 'cyclePitch') {
      const curr = map.getPitch();
      map.easeTo({
        pitch: curr < 20 ? 48 : curr < 54 ? 62 : 0,
        duration: reducedMotionOverride ? 0 : 380,
      });
    } else if (cameraCommand.type === 'resetNorth') {
      map.easeTo({
        bearing: 0,
        pitch: inGeo3D ? 55 : 0,
        duration: reducedMotionOverride ? 0 : 420,
        easing: easeOutCubic,
      });
    }
  }, [cameraCommand, bundle, mapMode, selectedSegmentId, reducedMotionOverride]);

  // Keep deferred Three.js Scientific Digital Twin strictly disabled when its feature flag is off
  const isScientificTwinActive = false;

  // If WebGL is genuinely unavailable after bounded retries, render the interactive 2D geographic tile fallback
  if (mapEngineStatus === 'fallback-2d') {
    return (
      <Overview2DGeoFallback
        bundle={bundle}
        onRetryWebGL={handleRetryWebGL}
        reasonMessage={mapInitError}
      />
    );
  }

  const activeLandmarkOverlay = activeLandmarkId
    ? screenOverlayItems.find((item) => item.kind === 'poi' && item.id === activeLandmarkId) || null
    : null;
  const activeLandmarkMeta = activeLandmarkOverlay
    ? getLandmarkMeta(activeLandmarkOverlay.poiType)
    : null;

  return (
    <div
      ref={wrapperRef}
      onMouseLeave={() => {
        setHoveredMarkerId(null);
        if (stateRef.current.hoverSource === 'map' || stateRef.current.hoverSource === 'marker') {
          setHoveredSegment(null);
        }
      }}
      className="st-map-canvas-wrap relative h-full w-full overflow-hidden bg-[#FCE5E4]"
    >
      {/* Persistent MapLibre GL JS Canvas (Street Map, Satellite Imagery & Genuine 3D Geographical Exploration) */}
      <div
        ref={mapContainerRef}
        className="h-full w-full opacity-100 visible"
      />

      {/* Calm champagne-and-strawberry readiness indicator while recovering or waiting for tiles post-intro */}
      {(mapEngineStatus === 'initializing' || mapEngineStatus === 'recovering') && introComplete && (
        <div className="pointer-events-none absolute inset-0 z-15 flex items-center justify-center bg-[#FCE5E4]/88">
          <div className="flex items-center gap-2.5 rounded-[10px] border border-[#E3A7AF] bg-[#FFE5E5] px-4 py-2.5 text-xs font-medium text-[#452637] shadow-md">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B83F59]" />
            <span>
              {mapEngineStatus === 'recovering'
                ? 'Preparing graphics engine…'
                : 'Loading geographical map…'}
            </span>
          </div>
        </div>
      )}

      {/* Non-destructive WebGL context-lost restoration banner */}
      {webglContextLost && (
        <div className="pointer-events-auto absolute inset-0 z-25 flex items-center justify-center bg-[#FCE5E4]/90">
          <div className="flex flex-col items-center gap-2.5 rounded-[10px] border border-[#E3A7AF] bg-[#FFE5E5] px-5 py-4 text-center shadow-lg">
            <Loader2 className="h-4 w-4 animate-spin text-[#B83F59]" />
            <div className="text-xs font-semibold text-[#452637]">
              Restoring geographical map graphics…
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRetryWebGL}
                className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-[7px] bg-[#B83F59] px-3 py-1 text-[11px] font-semibold text-[#FFF7F7] hover:bg-[#9E324A] cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Reload Map</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWebglContextLost(false);
                  setMapEngineStatus('fallback-2d');
                  setOverviewMapReadiness('fallback-2d');
                }}
                className="st-interactive st-focus-ring rounded-[7px] border border-[#E3A7AF] bg-[#FFD5D5] px-3 py-1 text-[11px] font-semibold text-[#452637] hover:bg-[#FFB3B8] cursor-pointer"
              >
                Switch to 2D Map
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Deferred Scientific 3D Digital Twin (strictly unmounted while FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN is false) */}
      {isScientificTwinActive && CorridorDigitalTwin3D && (
        <div className="absolute inset-0 z-10">
          <Suspense fallback={null}>
            <CorridorDigitalTwin3D bundle={bundle} />
          </Suspense>
        </div>
      )}

      {/* Illustrated Geographical Symbols & Click-Only Contextual Landmark Card (Zero Hover Pop-ups!) */}
      <>
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
          {screenOverlayItems.map((item, idx) => {
            if (item.kind === 'selected') {
              return (
                <div
                  key={item.id}
                  style={{ left: `${item.x}px`, top: `${item.y}px` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-full flex flex-col items-center z-25"
                >
                  <motion.div
                    key={selectedSegmentId || item.id}
                    initial={reducedMotion ? false : { opacity: 0, y: 5, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { duration: 0.2, ease: MOTION_EASE.expo }
                    }
                    className="flex flex-col items-center"
                  >
                    <div
                      style={{ fontSize: `${labelFontSize}px` }}
                      className="flex items-center gap-1.5 rounded-[6px] border border-[#E3A7AF] bg-[#FFD5D5] px-2.5 py-1 font-semibold leading-none text-[#452637] shadow-md whitespace-nowrap"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0 border border-[#452637]/30"
                        style={{ backgroundColor: item.color }}
                      />
                      <span>{item.text}</span>
                    </div>
                    <div
                      style={{ height: `${item.stemHeight}px`, backgroundColor: item.color }}
                      className="w-[1.5px] opacity-90"
                    />
                  </motion.div>
                </div>
              );
            }

            if (item.kind === 'endpoint') {
              const isStart = item.id === 'corridor-start';
              const isVisible = routeRevealReady || isStart;
              const isHovered = hoveredMarkerId === item.id;
              const endpointType = isStart ? 'start' : 'end';
              const showEndpointLabel = Boolean(item.showText || isHovered);
              const labelPosStyle = getLandmarkLabelPositionStyle(item.labelPlacement, 'endpoint');
              const compactFont = Math.max(10, Math.min(labelFontSize, 11.5));
              return (
                <div
                  key={item.id}
                  style={{
                    transform: `translate3d(${Math.round(item.x)}px, ${Math.round(item.y)}px, 0) translate(-50%, -50%)`,
                  }}
                  onMouseEnter={() => {
                    setHoveredMarkerId(item.id);
                    if (stateRef.current.hoverSource === 'map') {
                      setHoveredSegment(null);
                    }
                  }}
                  onMouseLeave={() => setHoveredMarkerId((prev) => (prev === item.id ? null : prev))}
                  className={`pointer-events-auto absolute left-0 top-0 inline-flex items-center justify-center transition-opacity duration-200 ${
                    isVisible ? 'opacity-100' : 'opacity-0'
                  } ${isHovered ? 'z-30' : 'z-15'}`}
                >
                  <div className="relative inline-flex h-[26px] w-[26px] items-center justify-center">
                    <span
                      className={`inline-flex items-center justify-center transition-transform duration-150 ${
                        isHovered ? 'scale-112 -translate-y-0.5' : ''
                      }`}
                    >
                      <LandmarkMapSymbol type={endpointType} size={25} active={isHovered} />
                    </span>
                    {showEndpointLabel && (
                      <span
                        style={{
                          ...labelPosStyle,
                          fontSize: `${compactFont}px`,
                          lineHeight: 1.18,
                        }}
                        className="pointer-events-none absolute max-w-[152px] truncate rounded-[5px] border border-[#E3A7AF]/90 bg-[#FFD5D5]/96 px-1.5 py-[2px] font-medium text-[#452637] shadow-sm whitespace-nowrap"
                      >
                        {item.displayText || item.text}
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            const isNearbyHighlighted = Boolean(selectedSegmentId && item.isNearby);
            const isMarkerHovered = hoveredMarkerId === item.id;
            const isMarkerActive = activeLandmarkId === item.id;
            const revealQuietLabel = Boolean(
              (item.showText || isMarkerHovered) && !isMarkerActive
            );
            const labelPosStyle = getLandmarkLabelPositionStyle(item.labelPlacement, 'poi');
            const compactFont = Math.max(10, Math.min(labelFontSize, 11));

            const landmarkVisible = Boolean(routeRevealReady && (introComplete || reducedMotion));
            return (
              <div
                key={item.id}
                style={{
                  transform: `translate3d(${Math.round(item.x)}px, ${Math.round(item.y)}px, 0) translate(-50%, -50%)`,
                }}
                className={`pointer-events-auto absolute left-0 top-0 ${
                  isMarkerActive ? 'z-35' : isMarkerHovered ? 'z-30' : isNearbyHighlighted ? 'z-20' : 'z-10'
                }`}
              >
                <div
                  style={{
                    transitionDelay: landmarkVisible ? `${Math.min(idx * 40, 260)}ms` : '0ms',
                  }}
                  className={`transition-[opacity,transform] duration-220 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    landmarkVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-80'
                  }`}
                >
                <button
                  type="button"
                  aria-label={`${item.text}${item.detail ? ` — ${item.detail}` : ''}`}
                  onMouseEnter={() => {
                    setHoveredMarkerId(item.id);
                  }}
                  onMouseLeave={() => {
                    setHoveredMarkerId((prev) => (prev === item.id ? null : prev));
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    window.dispatchEvent(new CustomEvent('speedtwin:cursor-headlight'));
                    setActiveLandmarkId((prev) => (prev === item.id ? null : item.id));
                  }}
                  className="group st-focus-ring relative inline-flex h-[25px] w-[25px] items-center justify-center cursor-pointer"
                >
                  <span
                    className={`inline-flex shrink-0 items-center justify-center transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isMarkerActive
                        ? 'scale-120 -translate-y-0.5'
                        : isMarkerHovered
                          ? 'scale-114 -translate-y-0.5'
                          : isNearbyHighlighted
                            ? 'scale-106'
                            : ''
                    }`}
                  >
                    <LandmarkMapSymbol
                      type={item.poiType}
                      size={23}
                      active={isMarkerHovered || isMarkerActive}
                    />
                  </span>

                  {revealQuietLabel && (
                    <span
                      style={{
                        ...labelPosStyle,
                        fontSize: `${compactFont}px`,
                        lineHeight: 1.18,
                      }}
                      className="pointer-events-none absolute max-w-[146px] truncate rounded-[5px] border border-[#E3A7AF]/90 bg-[#FFD5D5]/96 px-1.5 py-[2px] font-medium text-[#452637] shadow-sm whitespace-nowrap"
                    >
                      {item.displayText || item.text}
                    </span>
                  )}
                </button>
                </div>
              </div>
            );
          })}

          {/* CLICK-ONLY CONTEXTUAL LANDMARK CARD (Dismissible, Clamped, Blossom Pink Editorial) */}
          <AnimatePresence>
            {activeLandmarkOverlay && activeLandmarkMeta && (
              <div
                key={`landmark-card-${activeLandmarkOverlay.id}`}
                style={{
                  left: `${Math.max(138, Math.min((wrapperRef.current?.clientWidth || 640) - 138, activeLandmarkOverlay.x))}px`,
                  top: `${
                    activeLandmarkOverlay.y < 146
                      ? Math.min((wrapperRef.current?.clientHeight || 480) - 118, activeLandmarkOverlay.y + 20)
                      : Math.max(118, activeLandmarkOverlay.y - 20)
                  }px`,
                }}
                className={`pointer-events-auto absolute z-40 -translate-x-1/2 ${
                  activeLandmarkOverlay.y < 146 ? 'translate-y-0' : '-translate-y-full'
                }`}
              >
                <motion.div
                  initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: MOTION_EASE.expo }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-[248px] rounded-[9px] border border-[#E3A7AF] bg-[#FFD5D5] p-3 text-[#452637] shadow-xl"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <LandmarkMapSymbol
                        type={activeLandmarkOverlay.poiType}
                        size={22}
                        active
                        className="shrink-0 mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="text-[10.5px] font-semibold text-[#B83F59]">
                          {activeLandmarkMeta.label}
                        </div>
                        <div className="mt-0.5 font-editorial text-[15px] font-medium leading-snug text-[#452637]">
                          {activeLandmarkOverlay.text}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveLandmarkId(null)}
                      aria-label="Close landmark details"
                      className="st-focus-ring flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#6E4458] hover:bg-[#FFB3B8] hover:text-[#452637] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {activeLandmarkOverlay.detail && (
                    <p className="mt-2 text-[11.5px] leading-relaxed text-[#6E4458]">
                      {activeLandmarkOverlay.detail}
                    </p>
                  )}

                  {activeLandmarkOverlay.segmentId && (
                    <div className="mt-2.5 border-t border-[#E3A7AF] pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          const targetSegId = activeLandmarkOverlay.segmentId;
                          setActiveLandmarkId(null);
                          selectSegment(targetSegId, { focusCamera: true });
                        }}
                        className="st-interactive st-focus-ring flex w-full items-center justify-between rounded-[6px] bg-[#B83F59] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#FFF7F5] hover:bg-[#9E324A] cursor-pointer"
                      >
                        <span>Inspect corridor segment</span>
                        <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  )}
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </div>

        {/* Subtle Satellite Loading Notice */}
        {mapMode === 'satellite' && imageryStatus.satelliteLoadState === 'loading' && (
          <div className="pointer-events-none absolute top-16 left-1/2 z-20 -translate-x-1/2 inline-flex items-center gap-2 rounded-[7px] border border-[#E3A7AF] bg-[#FFD5D5] px-3 py-1.5 text-[11.5px] font-medium text-[#452637] shadow-md">
            <Loader2 className="h-3 w-3 animate-spin text-[#B83F59]" />
            <span>Loading satellite imagery...</span>
          </div>
        )}

        {/* Honest Provider Fallback Notice */}
        {mapMode === 'satellite' &&
          !noticeDismissed &&
          !imageryStatus.satelliteErrorCategory &&
          imageryStatus.primaryProviderNotice && (
            <div className="pointer-events-auto absolute top-16 left-1/2 z-20 -translate-x-1/2 flex max-w-[min(520px,calc(100%-32px))] items-center gap-2 rounded-[7px] border border-[#E3A7AF] bg-[#FFD5D5] px-3 py-1.5 text-[11.5px] text-[#452637] shadow-md">
              <span className="truncate">{imageryStatus.primaryProviderNotice}</span>
              <button
                type="button"
                onClick={retrySatelliteImagery}
                className="inline-flex shrink-0 items-center gap-1 rounded-[5px] bg-[#B83F59] px-2 py-0.5 text-[11px] font-semibold text-[#FFF7F5] hover:bg-[#9E324A] cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={() => setNoticeDismissed(true)}
                aria-label="Dismiss notice"
                className="text-[#6E4458] hover:text-[#452637] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

        {/* Full Satellite Failure Banner */}
        {mapMode === 'satellite' && imageryStatus.satelliteErrorCategory && (
          <div className="pointer-events-auto absolute top-16 left-1/2 z-20 -translate-x-1/2 flex max-w-[min(520px,calc(100%-32px))] items-center gap-2.5 rounded-[7px] border border-[#C62338] bg-[#FFD5D5] px-3.5 py-2 text-xs text-[#452637] shadow-md">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#C62338]" />
            <span className="truncate">{imageryStatus.satelliteErrorCategory}</span>
            <button
              type="button"
              onClick={retrySatelliteImagery}
              className="inline-flex shrink-0 items-center gap-1 rounded-[5px] bg-[#B83F59] px-2.5 py-1 text-[11px] font-semibold text-[#FFF7F5] hover:bg-[#9E324A] cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        )}
      </>
    </div>
  );
}
