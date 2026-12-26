import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RefreshCw, X } from 'lucide-react';
import { getSegmentColour } from '../adapters/previewDataAdapter.js';
import { getHighlightedRiskColor } from '../utils/segmentHighlightColor.js';
import { LandmarkMapSymbol, getLandmarkMeta } from './MapLandmarkIcons.jsx';
import {
  buildProjectedRoadSegments,
  getLandmarkLabelPositionStyle,
  resolveRoadAwareScreenOverlays,
} from '../utils/landmarkLabelPlacement.js';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { MOTION_EASE } from '../motion/motionTokens.js';
import {
  computeCorridorFullBbox,
  computeSafeMapPadding,
  MIN_VISUAL_CLEARANCE_PX,
} from '../utils/mapSafeViewport.js';
import {
  isIntroRoadHandoffReady,
  registerOverviewMapInstance,
  setOverviewMapReadiness,
  subscribeIntroRoadHandoff,
  unregisterOverviewMapInstance,
} from '../utils/introSpatialBridge.js';
import { useAppStore } from '../store/useAppStore.js';

const TILE_SIZE = 256;
const MIN_ZOOM = 7;
const MAX_ZOOM = 18;

const STREET_TILE_URL = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const SATELLITE_TILE_URL = (z, x, y) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

function lngLatToWorldPx(lng, lat, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return [x, y];
}

function worldPxToLngLat(x, y, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return [lng, lat];
}

function distToSegmentSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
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
 * Genuine 2D Web-Mercator Slippy-Tile Geographic Fallback Map (Zero WebGL Required)
 *
 * Activated ONLY when WebGL is genuinely unavailable after controlled MapLibre recovery retries.
 * - Renders real OpenStreetMap Street tiles and Esri World Imagery Satellite tiles on Canvas 2D
 * - Draws 100% authentic corridor segment geometry with approved SpeedTwin safety colours
 * - Restores ALL illustrated geographical landmarks (schools, hospitals, junctions, bus stops,
 *   pedestrian crossings, speed breakers, traffic signals, roundabouts, start/end stones) with
 *   click-only contextual detail cards (zero automatic hover pop-ups)
 * - Synchronises single-owner road visibility with OpeningSequence so there is never a duplicate road
 */
export default function Overview2DGeoFallback({ bundle, onRetryWebGL, reasonMessage }) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const tileCacheRef = useRef(new Map());
  const cameraRef = useRef({ centerLng: 79.558, centerLat: 11.926, zoom: 13.0 });
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startWorldX: 0,
    startWorldY: 0,
  });
  const rafRef = useRef(null);
  const lastFittedCorridorRef = useRef(null);
  const lastCameraSeqRef = useRef(0);
  const roadHandoffReadyRef = useRef(isIntroRoadHandoffReady());

  const [size, setSize] = useState({ width: 1200, height: 760 });
  const [renderTick, setRenderTick] = useState(0);
  const [activeLandmarkId, setActiveLandmarkId] = useState(null);
  const [hoveredMarkerId, setHoveredMarkerId] = useState(null);

  const reducedMotion = useReducedMotionPref();
  const introComplete = useAppStore((s) => s.introComplete);
  const mapMode = useAppStore((s) => s.mapMode);
  const colourMode = useAppStore((s) => s.colourMode);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const showPois = useAppStore((s) => s.showPois);
  const showSchoolsHospitals = useAppStore((s) => s.showSchoolsHospitals);
  const showJunctions = useAppStore((s) => s.showJunctions);
  const showLabels = useAppStore((s) => s.showLabels);
  const labelMode = useAppStore((s) => s.labelMode);
  const labelFontSize = useAppStore((s) => s.labelFontSize);
  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.hoveredSegmentId);
  const cameraCommand = useAppStore((s) => s.cameraCommand);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const setHoveredSegment = useAppStore((s) => s.setHoveredSegment);
  const setCameraState = useAppStore((s) => s.setCameraState);

  const selectedSegment = useMemo(
    () => bundle?.segments?.find((s) => s.id === selectedSegmentId) || null,
    [bundle, selectedSegmentId]
  );

  const scheduleDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setRenderTick((t) => (t + 1) % 100000);
    });
  }, []);

  // Dismiss click-only landmark card cleanly on Escape
  useEffect(() => {
    if (!activeLandmarkId) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setActiveLandmarkId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeLandmarkId]);

  // Clear open landmark card on corridor switch
  useEffect(() => {
    setActiveLandmarkId(null);
    setHoveredMarkerId(null);
  }, [bundle?.corridor?.id]);

  // Subscribe to atomic single-owner intro road handoff
  useEffect(() => {
    const unsub = subscribeIntroRoadHandoff((ready) => {
      roadHandoffReadyRef.current = Boolean(ready);
      scheduleDraw();
    });
    return unsub;
  }, [scheduleDraw]);

  const projectLngLat = useCallback(
    (lngLat) => {
      const lng = Array.isArray(lngLat) ? lngLat[0] : lngLat?.lng;
      const lat = Array.isArray(lngLat) ? lngLat[1] : lngLat?.lat;
      const { centerLng, centerLat, zoom } = cameraRef.current;
      const [cx, cy] = lngLatToWorldPx(centerLng, centerLat, zoom);
      const [px, py] = lngLatToWorldPx(lng, lat, zoom);
      return {
        x: size.width * 0.5 + (px - cx),
        y: size.height * 0.5 + (py - cy),
      };
    },
    [size.width, size.height]
  );

  const fitCorridor = useCallback(
    (targetBundle) => {
      const bbox = computeCorridorFullBbox(targetBundle);
      if (!bbox || size.width < 40 || size.height < 40) return;

      const pad = computeSafeMapPadding(wrapperRef.current, MIN_VISUAL_CLEARANCE_PX);
      const availW = Math.max(120, size.width - pad.left - pad.right);
      const availH = Math.max(120, size.height - pad.top - pad.bottom);

      const [x0, y0] = lngLatToWorldPx(bbox[0], bbox[3], 0);
      const [x1, y1] = lngLatToWorldPx(bbox[2], bbox[1], 0);
      const spanX = Math.max(1e-6, Math.abs(x1 - x0));
      const spanY = Math.max(1e-6, Math.abs(y1 - y0));
      const zoomX = Math.log2(availW / spanX);
      const zoomY = Math.log2(availH / spanY);
      const nextZoom = Math.max(MIN_ZOOM, Math.min(15.2, Math.min(zoomX, zoomY)));

      const midWorldX = (x0 + x1) * 0.5 * Math.pow(2, nextZoom);
      const midWorldY = (y0 + y1) * 0.5 * Math.pow(2, nextZoom);
      const shiftX = (pad.left - pad.right) * 0.5;
      const shiftY = (pad.top - pad.bottom) * 0.5;
      const [centerLng, centerLat] = worldPxToLngLat(midWorldX - shiftX, midWorldY - shiftY, nextZoom);

      cameraRef.current = { centerLng, centerLat, zoom: nextZoom };
      setCameraState({ zoom: Number(nextZoom.toFixed(2)), bearing: 0, pitch: 0 });
      scheduleDraw();
    },
    [size.width, size.height, setCameraState, scheduleDraw]
  );

  // Measure container reliably
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return undefined;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        const nextW = Math.round(rect.width);
        const nextH = Math.round(rect.height);
        setSize((prev) => (prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }));
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Register spatial bridge adapter so OpeningSequence road morph aligns seamlessly even in 2D mode
  useEffect(() => {
    const adapter = {
      project: (lngLat) => projectLngLat(lngLat),
      getZoom: () => cameraRef.current.zoom,
      getContainer: () => wrapperRef.current,
    };
    registerOverviewMapInstance(adapter, wrapperRef.current, () => true);
    setOverviewMapReadiness('fallback-2d');
    return () => {
      unregisterOverviewMapInstance(adapter);
    };
  }, [projectLngLat]);

  // Auto-fit when corridor changes or initial size becomes valid
  useEffect(() => {
    if (!bundle?.corridor) return;
    if (lastFittedCorridorRef.current !== bundle.corridor.id) {
      lastFittedCorridorRef.current = bundle.corridor.id;
      fitCorridor(bundle);
    }
  }, [bundle, fitCorridor]);

  // Respond to Overview toolbar camera commands (zoomIn / zoomOut / fitCorridor / resetNorth)
  useEffect(() => {
    if (!cameraCommand || cameraCommand.seq === 0) return;
    if (cameraCommand.seq === lastCameraSeqRef.current) return;
    lastCameraSeqRef.current = cameraCommand.seq;
    const cam = cameraRef.current;
    if (cameraCommand.type === 'zoomIn') {
      cam.zoom = Math.min(MAX_ZOOM, cam.zoom + 0.85);
      setCameraState({ zoom: Number(cam.zoom.toFixed(2)), bearing: 0, pitch: 0 });
      scheduleDraw();
    } else if (cameraCommand.type === 'zoomOut') {
      cam.zoom = Math.max(MIN_ZOOM, cam.zoom - 0.85);
      setCameraState({ zoom: Number(cam.zoom.toFixed(2)), bearing: 0, pitch: 0 });
      scheduleDraw();
    } else if (cameraCommand.type === 'fitCorridor' || cameraCommand.type === 'resetNorth') {
      if (bundle) fitCorridor(bundle);
    }
  }, [cameraCommand, bundle, fitCorridor, setCameraState, scheduleDraw]);

  const orderedSegments = useMemo(() => {
    return (bundle?.segments || []).filter(
      (s) => Array.isArray(s.coordinates) && s.coordinates.length >= 2
    );
  }, [bundle?.segments]);

  // Compute collision-free projected screen positions for ALL authentic illustrated landmarks & endpoints
  const screenOverlayItems = useMemo(() => {
    if (!bundle || size.width < 40 || size.height < 40) return [];
    const w = size.width;
    const h = size.height;
    const zoom = cameraRef.current.zoom;
    const mode = labelMode || (showLabels ? 'minimal' : 'hidden');
    const filterState = { showSchoolsHospitals, showJunctions, showPois };
    const candidates = [];

    if (selectedSegment && mode !== 'hidden' && Array.isArray(selectedSegment.gpsMid)) {
      const pt = projectLngLat(selectedSegment.gpsMid);
      candidates.push({
        id: 'selected-segment-label',
        kind: 'selected',
        priority: 100,
        text: `Seg ${selectedSegment.segmentNumber} · ${selectedSegment.roadContext}`,
        color: getSegmentColour(selectedSegment, colourMode, useSyntheticSpeedDemo),
        x: pt.x,
        y: pt.y,
        stemHeight: 24,
      });
    }

    if ((mode === 'minimal' || mode === 'detailed') && bundle.corridor) {
      if (Array.isArray(bundle.corridor.startCoord)) {
        const startPt = projectLngLat(bundle.corridor.startCoord);
        candidates.push({
          id: 'corridor-start',
          kind: 'endpoint',
          priority: 82,
          text: `Start · ${bundle.corridor.startLabel}`,
          x: startPt.x,
          y: startPt.y,
          stemHeight: 16,
        });
      }
      if (Array.isArray(bundle.corridor.endCoord)) {
        const endPt = projectLngLat(bundle.corridor.endCoord);
        candidates.push({
          id: 'corridor-end',
          kind: 'endpoint',
          priority: 82,
          text: `End · ${bundle.corridor.endLabel}`,
          x: endPt.x,
          y: endPt.y,
          stemHeight: 16,
        });
      }
    }

    const anyPoiEnabled = showSchoolsHospitals || showJunctions || showPois;
    if (anyPoiEnabled && Array.isArray(bundle.landmarks)) {
      bundle.landmarks.forEach((lm) => {
        if (!isPoiVisibleByFilters(lm, filterState)) return;
        if (!Array.isArray(lm.gpsPos) || lm.gpsPos.length < 2) return;

        const isNearby =
          selectedSegment && Math.abs(lm.segmentNumber - selectedSegment.segmentNumber) <= 7;
        if (mode === 'selected' && !isNearby) return;
        if (mode === 'minimal' && selectedSegment && !isNearby) return;

        const pt = projectLngLat(lm.gpsPos);
        const seg = bundle.segments?.find((s) => s.segmentNumber === lm.segmentNumber);
        const typePriority =
          lm.type === 'hospital' || lm.type === 'school' || lm.type === 'college'
            ? 74
            : lm.type === 'junction' || lm.type === 'roundabout'
              ? 68
              : 58;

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

    const roadSegments = buildProjectedRoadSegments(bundle, projectLngLat, w, h);

    return resolveRoadAwareScreenOverlays({
      candidates,
      roadSegments,
      viewportW: w,
      viewportH: h,
      zoom,
      mode,
      labelFontSize: labelFontSize || 11,
    });
    // renderTick triggers re-projection cleanly on pan/zoom/fit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bundle,
    size.width,
    size.height,
    renderTick,
    selectedSegment,
    colourMode,
    useSyntheticSpeedDemo,
    showSchoolsHospitals,
    showJunctions,
    showPois,
    showLabels,
    labelMode,
    labelFontSize,
    projectLngLat,
  ]);

  // Render real Web-Mercator raster tiles + authentic corridor segments on Canvas 2D
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width < 10 || size.height < 10) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (
      canvas.width !== Math.round(size.width * dpr) ||
      canvas.height !== Math.round(size.height * dpr)
    ) {
      canvas.width = Math.round(size.width * dpr);
      canvas.height = Math.round(size.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { centerLng, centerLat, zoom } = cameraRef.current;
    const tileZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom)));
    const zoomScale = Math.pow(2, zoom - tileZoom);
    const drawTileSize = TILE_SIZE * zoomScale;

    const [centerWorldX, centerWorldY] = lngLatToWorldPx(centerLng, centerLat, tileZoom);
    const topLeftWorldX = centerWorldX - (size.width * 0.5) / zoomScale;
    const topLeftWorldY = centerWorldY - (size.height * 0.5) / zoomScale;

    const startTileX = Math.floor(topLeftWorldX / TILE_SIZE);
    const endTileX = Math.floor((topLeftWorldX + size.width / zoomScale) / TILE_SIZE);
    const startTileY = Math.floor(topLeftWorldY / TILE_SIZE);
    const endTileY = Math.floor((topLeftWorldY + size.height / zoomScale) / TILE_SIZE);
    const maxTileIdx = Math.pow(2, tileZoom) - 1;

    const isSat = mapMode === 'satellite';
    ctx.fillStyle = isSat ? '#262D29' : '#ECE7E0';
    ctx.fillRect(0, 0, size.width, size.height);

    ctx.strokeStyle = isSat ? 'rgba(255,255,255,0.06)' : 'rgba(69,38,55,0.05)';
    ctx.lineWidth = 1;
    const tileCache = tileCacheRef.current;

    for (let tx = startTileX; tx <= endTileX; tx++) {
      for (let ty = startTileY; ty <= endTileY; ty++) {
        if (ty < 0 || ty > maxTileIdx) continue;
        const wrappedX = ((tx % (maxTileIdx + 1)) + (maxTileIdx + 1)) % (maxTileIdx + 1);
        const sx = (tx * TILE_SIZE - topLeftWorldX) * zoomScale;
        const sy = (ty * TILE_SIZE - topLeftWorldY) * zoomScale;

        const key = `${isSat ? 'sat' : 'osm'}:${tileZoom}:${wrappedX}:${ty}`;
        let entry = tileCache.get(key);
        if (!entry) {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          entry = { img, loaded: false, failed: false };
          tileCache.set(key, entry);
          if (tileCache.size > 140) {
            const firstKey = tileCache.keys().next().value;
            tileCache.delete(firstKey);
          }
          img.onload = () => {
            entry.loaded = true;
            scheduleDraw();
          };
          img.onerror = () => {
            entry.failed = true;
          };
          img.src = isSat
            ? SATELLITE_TILE_URL(tileZoom, wrappedX, ty)
            : STREET_TILE_URL(tileZoom, wrappedX, ty);
        }

        if (entry.loaded) {
          ctx.drawImage(
            entry.img,
            Math.floor(sx),
            Math.floor(sy),
            Math.ceil(drawTileSize) + 1,
            Math.ceil(drawTileSize) + 1
          );
        } else {
          ctx.strokeRect(Math.floor(sx), Math.floor(sy), Math.ceil(drawTileSize), Math.ceil(drawTileSize));
        }
      }
    }

    if (!isSat) {
      ctx.fillStyle = 'rgba(255, 229, 229, 0.14)';
      ctx.fillRect(0, 0, size.width, size.height);
    }

    // Single-owner road gate: keep fallback corridor road hidden until OpeningSequence hands off at morphT === 1.0
    const showRoadNow = Boolean(roadHandoffReadyRef.current || introComplete || reducedMotion);
    if (!showRoadNow) return;

    const coreWidth = zoom <= 11 ? 5.2 : zoom <= 14 ? 7.2 : 9.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle deep blackberry road casing (visible on Satellite for contrast)
    if (isSat) {
      for (const seg of orderedSegments) {
        const hiddenByFilter = decisionFilter !== 'ALL' && seg.decision !== decisionFilter;
        ctx.beginPath();
        seg.coordinates.forEach((coord, idx) => {
          const pt = projectLngLat(coord);
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.strokeStyle = 'rgba(43, 24, 34, 0.5)';
        ctx.globalAlpha = hiddenByFilter ? 0.18 : 0.9;
        ctx.lineWidth = coreWidth + 3.4;
        ctx.stroke();
      }
    }

    // Authentic SpeedTwin risk-classified road segments
    for (const seg of orderedSegments) {
      const isHovered = seg.id === hoveredSegmentId;
      const isSelected = seg.id === selectedSegmentId;
      const hiddenByFilter = decisionFilter !== 'ALL' && seg.decision !== decisionFilter;
      const baseColor = getSegmentColour(seg, colourMode, useSyntheticSpeedDemo);
      const strokeColor = isHovered || isSelected ? getHighlightedRiskColor(baseColor) : baseColor;

      ctx.beginPath();
      seg.coordinates.forEach((coord, idx) => {
        const pt = projectLngLat(coord);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });

      if (isHovered || isSelected) {
        ctx.save();
        ctx.globalAlpha = 0.34;
        ctx.strokeStyle = '#F5D9A6';
        ctx.lineWidth = coreWidth + 7.5;
        ctx.stroke();
        ctx.restore();
      }

      ctx.globalAlpha = hiddenByFilter ? 0.28 : 0.96;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = isSelected ? coreWidth + 2.6 : isHovered ? coreWidth + 2.0 : coreWidth;
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
  }, [
    size.width,
    size.height,
    renderTick,
    mapMode,
    introComplete,
    reducedMotion,
    orderedSegments,
    hoveredSegmentId,
    selectedSegmentId,
    decisionFilter,
    colourMode,
    useSyntheticSpeedDemo,
    projectLngLat,
    scheduleDraw,
  ]);

  const hitTestSegment = useCallback(
    (clientX, clientY) => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      let bestId = null;
      let bestDistSq = 18 * 18;

      for (const seg of orderedSegments) {
        const coords = seg.coordinates;
        for (let i = 0; i < coords.length - 1; i++) {
          const p1 = projectLngLat(coords[i]);
          const p2 = projectLngLat(coords[i + 1]);
          const dSq = distToSegmentSq(mx, my, p1.x, p1.y, p2.x, p2.y);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestId = seg.id;
          }
        }
      }
      return bestId;
    },
    [orderedSegments, projectLngLat]
  );

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    if (e.target?.closest?.('button, [data-landmark-interactive="true"]')) return;
    const { centerLng, centerLat, zoom } = cameraRef.current;
    const [wx, wy] = lngLatToWorldPx(centerLng, centerLat, zoom);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startWorldX: wx,
      startWorldY: wy,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) {
        dragRef.current.moved = true;
        wrapperRef.current?.classList.add('st-map-dragging');
        document.documentElement.classList.add('st-map-dragging', 'st-map-interacting');
      }
      const { zoom } = cameraRef.current;
      const [lng, lat] = worldPxToLngLat(
        dragRef.current.startWorldX - dx,
        dragRef.current.startWorldY - dy,
        zoom
      );
      cameraRef.current.centerLng = lng;
      cameraRef.current.centerLat = Math.max(-80, Math.min(80, lat));
      scheduleDraw();
      return;
    }

    if (e.target?.closest?.('button, [data-landmark-interactive="true"]')) return;
    const hitId = hitTestSegment(e.clientX, e.clientY);
    if (hitId) {
      wrapperRef.current?.classList.add('st-map-segment-hover');
      if (hitId !== hoveredSegmentId) setHoveredSegment(hitId, 'map');
    } else {
      wrapperRef.current?.classList.remove('st-map-segment-hover');
      if (hoveredSegmentId) setHoveredSegment(null);
    }
  };

  const handlePointerUp = (e) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    wrapperRef.current?.classList.remove('st-map-dragging');
    document.documentElement.classList.remove('st-map-dragging', 'st-map-interacting');
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignore
    }
    if (!wasMoved) {
      setActiveLandmarkId(null);
      const hitId = hitTestSegment(e.clientX, e.clientY);
      if (hitId) {
        window.dispatchEvent(new CustomEvent('speedtwin:cursor-headlight'));
        selectSegment(hitId, { focusCamera: false });
      } else if (selectedSegmentId) {
        deselectSegment();
      }
    }
  };

  const wheelIdleTimerRef = useRef(0);
  const handleWheel = (e) => {
    e.preventDefault();
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cam = cameraRef.current;
    const delta = e.deltaY < 0 ? 0.45 : -0.45;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom + delta));
    if (nextZoom === cam.zoom) return;

    document.documentElement.classList.add('st-map-interacting');
    if (wheelIdleTimerRef.current) window.clearTimeout(wheelIdleTimerRef.current);
    wheelIdleTimerRef.current = window.setTimeout(() => {
      wheelIdleTimerRef.current = 0;
      document.documentElement.classList.remove('st-map-interacting');
      setCameraState({ zoom: Number(cameraRef.current.zoom.toFixed(2)), bearing: 0, pitch: 0 });
    }, 150);

    const mx = e.clientX - rect.left - size.width * 0.5;
    const my = e.clientY - rect.top - size.height * 0.5;
    const [cx, cy] = lngLatToWorldPx(cam.centerLng, cam.centerLat, cam.zoom);
    const [cursorLng, cursorLat] = worldPxToLngLat(cx + mx, cy + my, cam.zoom);
    const [newCursorX, newCursorY] = lngLatToWorldPx(cursorLng, cursorLat, nextZoom);
    const [newCenterLng, newCenterLat] = worldPxToLngLat(newCursorX - mx, newCursorY - my, nextZoom);

    cam.centerLng = newCenterLng;
    cam.centerLat = newCenterLat;
    cam.zoom = nextZoom;
    scheduleDraw();
  };

  useEffect(() => {
    return () => {
      document.documentElement.classList.remove('st-map-dragging', 'st-map-interacting');
      if (wheelIdleTimerRef.current) window.clearTimeout(wheelIdleTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  const activeLandmarkOverlay = activeLandmarkId
    ? screenOverlayItems.find((item) => item.kind === 'poi' && item.id === activeLandmarkId) || null
    : null;
  const activeLandmarkMeta = activeLandmarkOverlay
    ? getLandmarkMeta(activeLandmarkOverlay.poiType)
    : null;
  const markersVisible = Boolean(introComplete || reducedMotion);

  return (
    <div
      ref={wrapperRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      onMouseLeave={() => {
        setHoveredMarkerId(null);
        wrapperRef.current?.classList.remove('st-map-segment-hover');
        if (hoveredSegmentId) setHoveredSegment(null);
      }}
      className="st-map-canvas-wrap relative h-full w-full overflow-hidden bg-[#ECE7E0] touch-none select-none"
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        aria-label="Interactive 2D geographic corridor map"
      />

      {/* Restored Illustrated Geographical Landmark Symbols & Click-Only Contextual Detail Card */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
        {screenOverlayItems.map((item, idx) => {
          if (item.kind === 'selected') {
            return (
              <div
                key={item.id}
                style={{ left: `${item.x}px`, top: `${item.y}px` }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-full flex flex-col items-center z-25"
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
              </div>
            );
          }

          if (item.kind === 'endpoint') {
            const isStart = item.id === 'corridor-start';
            const isHovered = hoveredMarkerId === item.id;
            const endpointType = isStart ? 'start' : 'end';
            const showEndpointLabel = Boolean(item.showText || isHovered);
            const labelPosStyle = getLandmarkLabelPositionStyle(item.labelPlacement, 'endpoint');
            const compactFont = Math.max(10, Math.min(labelFontSize, 11.5));
            return (
              <div
                key={item.id}
                data-landmark-interactive="true"
                style={{ left: `${item.x}px`, top: `${item.y}px` }}
                onMouseEnter={() => setHoveredMarkerId(item.id)}
                onMouseLeave={() => setHoveredMarkerId((prev) => (prev === item.id ? null : prev))}
                className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center justify-center transition-opacity duration-300 ${
                  markersVisible ? 'opacity-100' : 'opacity-0'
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
          const revealQuietLabel = Boolean((item.showText || isMarkerHovered) && !isMarkerActive);
          const labelPosStyle = getLandmarkLabelPositionStyle(item.labelPlacement, 'poi');
          const compactFont = Math.max(10, Math.min(labelFontSize, 11));

          return (
            <div
              key={item.id}
              data-landmark-interactive="true"
              style={{
                left: `${item.x}px`,
                top: `${item.y}px`,
                transitionDelay: markersVisible ? `${Math.min(idx * 45, 300)}ms` : '0ms',
              }}
              className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                markersVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-80'
              } ${isMarkerActive ? 'z-35' : isMarkerHovered ? 'z-30' : isNearbyHighlighted ? 'z-20' : 'z-10'}`}
            >
              <button
                type="button"
                aria-label={`${item.text}${item.detail ? ` — ${item.detail}` : ''}`}
                onMouseEnter={() => setHoveredMarkerId(item.id)}
                onMouseLeave={() => setHoveredMarkerId((prev) => (prev === item.id ? null : prev))}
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
          );
        })}

        {/* Click-Only Contextual Landmark Card (Zero Hover Pop-ups) */}
        <AnimatePresence>
          {activeLandmarkOverlay && activeLandmarkMeta && (
            <div
              key={`fallback-lm-card-${activeLandmarkOverlay.id}`}
              data-landmark-interactive="true"
              style={{
                left: `${Math.max(138, Math.min(size.width - 138, activeLandmarkOverlay.x))}px`,
                top: `${
                  activeLandmarkOverlay.y < 146
                    ? Math.min(size.height - 118, activeLandmarkOverlay.y + 20)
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
                        selectSegment(targetSegId, { focusCamera: false });
                      }}
                      className="st-interactive st-focus-ring flex w-full items-center justify-between rounded-[6px] bg-[#B83F59] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#FFF7F5] hover:bg-[#9E324A] cursor-pointer"
                    >
                      <span>Inspect corridor segment</span>
                    </button>
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* Discreet Pastel Recovery Bar — lets user retry WebGL cleanly on demand */}
      <div className="pointer-events-auto absolute bottom-3 right-3 z-20 flex items-center gap-2 rounded-[9px] border border-[#E3A7AF] bg-[#FFD5D5]/94 px-3 py-1.5 text-[11px] text-[#452637] shadow-[0_6px_18px_rgba(69,38,55,0.14)] backdrop-blur-sm">
        <span className="font-medium" title={reasonMessage || 'Hardware WebGL unavailable'}>
          2D Geographic Map
        </span>
        {onRetryWebGL && (
          <button
            type="button"
            onClick={onRetryWebGL}
            className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-[6px] border border-[#9E324A] bg-[#B83F59] px-2 py-0.5 text-[10.5px] font-semibold text-[#FFF7F7] hover:bg-[#9E324A] cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Retry WebGL</span>
          </button>
        )}
      </div>

      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded bg-[#FFF5F2]/80 px-2 py-0.5 text-[10px] text-[#6E4458] md:left-auto md:right-48 md:translate-x-0">
        {mapMode === 'satellite' ? '© Esri World Imagery' : '© OpenStreetMap contributors'}
      </div>
    </div>
  );
}
