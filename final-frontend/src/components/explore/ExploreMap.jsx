import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Minus, AlertTriangle, Loader2, RefreshCw, X } from 'lucide-react';
import { getHighlightedRiskColor } from '../../utils/segmentHighlightColor.js';
import { DECISION_META, getSegmentColour } from '../../adapters/previewDataAdapter.js';
import {
  TAMIL_NADU_VIEW,
  computeCombinedBounds,
} from '../../adapters/exploreNetworkAdapter.js';
import { resolveActiveSatelliteProvider } from '../../adapters/tileTextureLoader.js';
import { MOTION_DURATION, MOTION_EASE, TOOLTIP_VARIANTS } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import { LandmarkMapSymbol } from '../MapLandmarkIcons.jsx';
import { SurfaceModeGlyph } from '../HandcraftedControls.jsx';
import {
  buildProjectedRoadSegments,
  resolveRoadAwareScreenOverlays,
  getLandmarkLabelPositionStyle,
} from '../../utils/landmarkLabelPlacement.js';
import {
  buildOsmRasterStreetStyle,
  createSafeMapLibreInstance,
} from '../../utils/mapLifecycleManager.js';
import ExploreLayersMenu from './ExploreLayersMenu.jsx';
import ExploreFallbackAtlas from './ExploreFallbackAtlas.jsx';
import {
  AtlasCompassIcon,
  AtlasLayersIcon,
  HighwaySignboardMarker,
  SAFETY_TIER_COLORS,
} from './ExploreAtlasGraphics.jsx';

function applyLightBasemapPolish(map, satelliteActive) {
  const layers = map.getStyle()?.layers || [];
  layers.forEach((layer) => {
    const id = layer.id || '';
    if (id.startsWith('st-exp-')) return;
    try {
      if (layer.type === 'fill-extrusion') {
        map.setLayoutProperty(id, 'visibility', 'none');
        return;
      }
      if (layer.type === 'background') {
        map.setPaintProperty(id, 'background-color', satelliteActive ? '#031C24' : '#F3F6F4');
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
      // Skip unsupported paint properties
    }
  });
}

const RURAL_PRESET_TAG_KEY = {
  school_frontages: 'schoolFrontage',
  village_approaches: 'villageApproach',
  uncontrolled_junctions: 'uncontrolledJunction',
  pedestrian_zones: 'pedestrianZone',
  sharp_bends: 'sharpBend',
  benchmark_exceedances: 'benchmarkExceedance',
  field_verification: 'fieldVerification',
};

function matchesRuralPreset(seg, activePreset) {
  if (!activePreset || activePreset === 'all') return true;
  const tags = seg?.ruralTags;
  if (!tags) return false;
  if (tags instanceof Set) return tags.has(activePreset);
  if (Array.isArray(tags)) return tags.includes(activePreset);
  const tagKey = RURAL_PRESET_TAG_KEY[activePreset];
  return tagKey ? Boolean(tags[tagKey]) : Boolean(tags[activePreset]);
}

function isDecisionLayerEnabled(decision, layers) {
  if (!layers) return true;
  if (decision === 'PRIORITY_REVIEW') return layers.priorityReview !== false;
  if (decision === 'VERIFY_FIRST') return layers.verifyFirst !== false;
  if (decision === 'MONITOR') return layers.monitor !== false;
  if (decision === 'CANNOT_ASSESS') return layers.unassessed !== false;
  return true;
}

function isPoiLayerEnabled(poiType, layers) {
  if (!layers) return true;
  if (poiType === 'school') return Boolean(layers.schools);
  if (poiType === 'hospital') return Boolean(layers.hospitals);
  if (poiType === 'junction') return Boolean(layers.junctions);
  if (poiType === 'crossing' || poiType === 'pedestrian') {
    return Boolean(layers.pedestrianCrossings);
  }
  if (poiType === 'bus_stop') return Boolean(layers.busStops);
  return true;
}

function matchesInfraCategory(poiType, category) {
  if (!category) return false;
  if (category === 'pedestrian') return poiType === 'pedestrian' || poiType === 'crossing';
  if (category === 'sharp_bends') return poiType === 'roundabout';
  return poiType === category;
}

/**
 * Dynamically measures visible floating Explore panels so Fit always frames
 * NH-332, SH-58, or a selected highway cleanly clear of panels and map controls.
 */
function computeExploreSafePadding(wrapperEl, hasSelectedCorridor) {
  const vw = wrapperEl?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const vh = wrapperEl?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800);

  let top = 86;
  let bottom = hasSelectedCorridor ? 116 : 90;
  let left = vw >= 768 ? 104 : 36;
  let right = vw >= 768 ? 82 : 36;

  if (typeof document !== 'undefined' && vw >= 900) {
    // Discovery sidebar open on left
    const discEl = document.querySelector('[data-explore-discovery-surface="true"]');
    if (discEl) {
      const r = discEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        left = Math.max(left, Math.min(vw * 0.42, Math.round(r.right + 20)));
      }
    }

    // Floating corridor field record + optional detached detail card
    const recordEl = document.querySelector('[data-st-floating-panel="explore-corridor-record"]');
    if (recordEl) {
      const r = recordEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const detailEl = document.querySelector('[data-corridor-detail-card]');
        const dr = detailEl?.getBoundingClientRect();
        const combinedLeft = dr && dr.width > 0 ? Math.min(r.left, dr.left) : r.left;
        const combinedRight = dr && dr.width > 0 ? Math.max(r.right, dr.right) : r.right;
        const centerX = (combinedLeft + combinedRight) * 0.5;
        if (centerX >= vw * 0.48) {
          // Panel assembly sits on the right side
          const rightOcc = Math.round(vw - combinedLeft + 24);
          right = Math.max(right, Math.min(Math.round(vw * 0.56), rightOcc));
        } else {
          // User dragged panel assembly to the left side
          const leftOcc = Math.round(combinedRight + 24);
          left = Math.max(left, Math.min(Math.round(vw * 0.52), leftOcc));
        }
      }
    }

    // Bottom floating corridor profile
    const profileEl = document.querySelector('[data-st-floating-panel="explore-corridor-profile"]');
    if (profileEl) {
      const pr = profileEl.getBoundingClientRect();
      if (pr.height > 0) {
        bottom = Math.max(bottom, Math.min(Math.round(vh * 0.3), Math.round(vh - pr.top + 22)));
      }
    }
  }

  // Always guarantee comfortable minimum canvas span for MapLibre fitBounds
  const maxHoriz = Math.max(80, vw - 220);
  if (left + right > maxHoriz) {
    const scale = maxHoriz / (left + right);
    left = Math.round(left * scale);
    right = Math.round(right * scale);
  }
  const maxVert = Math.max(80, vh - 180);
  if (top + bottom > maxVert) {
    const scale = maxVert / (top + bottom);
    top = Math.round(top * scale);
    bottom = Math.round(bottom * scale);
  }

  return { top, bottom, left, right };
}

/**
 * SpeedTwin Explore — Full-Bleed Interactive Geographical Road Atlas
 *
 * Strictly preserves MapLibre GL JS 5.24.1 WebGL1 architecture, OSM raster street tiles,
 * verified MapTiler / Esri satellite provider resolution, and safe context lifecycle.
 * Automatically renders ExploreFallbackAtlas with full interaction parity when WebGL is unavailable.
 */
export default function ExploreMap({
  corridors = [],
  filteredCorridors = [],
  cameraRequest,
  hoveredSegmentId = null,
  selectedSegmentId = null,
  previewLocation = null,
  highlightedInfraCategory = null,
  onSelectCorridor,
  onHoverSegment,
  onSelectSegment,
  onClearFocus,
}) {
  const reducedMotion = useReducedMotionPref();

  const mapMode = useAppStore((s) => s.explore.mapMode);
  const setMapMode = useAppStore((s) => s.setExploreMapMode);
  const selectedCorridorId = useAppStore((s) => s.explore.selectedCorridorId);
  const hoveredCorridorId = useAppStore((s) => s.explore.hoveredCorridorId);
  const setHoveredCorridor = useAppStore((s) => s.setExploreHoveredCorridor);
  const focusedFeature = useAppStore((s) => s.explore.focusedFeature);
  const comparisonIds = useAppStore((s) => s.explore.comparisonIds);
  const layers = useAppStore((s) => s.explore.layers);
  const filters = useAppStore((s) => s.explore.filters);
  const setSavedCamera = useAppStore((s) => s.setExploreSavedCamera);

  const wrapperRef = useRef(null);
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const styleReadyRef = useRef(false);
  const mountedSatTemplateRef = useRef(null);
  const satTileCountRef = useRef(0);
  const satTimeoutRef = useRef(null);
  const lastCameraReqSeqRef = useRef(0);
  const prevHoverNumRef = useRef(null);
  const didInitialEntranceRef = useRef(false);
  const lastOverlaySigRef = useRef('');
  const lastFocusSigRef = useRef('');
  const lastPreviewSigRef = useRef('');
  const pulseTimerRef = useRef(null);

  const [mapError, setMapError] = useState(null);
  const [styleReadySeq, setStyleReadySeq] = useState(0);
  const [mapZoom, setMapZoom] = useState(TAMIL_NADU_VIEW.zoom);
  const [mapBearing, setMapBearing] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [screenSignboards, setScreenSignboards] = useState([]);
  const [screenLandmarks, setScreenLandmarks] = useState([]);
  const [screenSpeedTags, setScreenSpeedTags] = useState([]);
  const [focusOverlay, setFocusOverlay] = useState(null);
  const [previewOverlay, setPreviewOverlay] = useState(null);
  const [clickedLandmark, setClickedLandmark] = useState(null);
  const [entranceDone, setEntranceDone] = useState(false);
  const [roadPulseActive, setRoadPulseActive] = useState(false);
  const [satState, setSatState] = useState({
    status: 'idle',
    provider: '',
    notice: null,
    error: null,
    retrySeq: 0,
  });

  const corridorNumIdMap = useMemo(() => {
    const m = new Map();
    corridors.forEach((c, idx) => m.set(c.id, idx + 1));
    return m;
  }, [corridors]);

  const filteredIdSet = useMemo(
    () => new Set(filteredCorridors.map((c) => c.id)),
    [filteredCorridors]
  );

  const selectedCorridor = useMemo(
    () => corridors.find((c) => c.id === selectedCorridorId) || null,
    [corridors, selectedCorridorId]
  );

  // Latest state ref for stable MapLibre callbacks without re-initializing map
  const stateRef = useRef({});
  stateRef.current = {
    corridors,
    filteredCorridors,
    filteredIdSet,
    selectedCorridorId,
    selectedCorridor,
    hoveredCorridorId,
    hoveredSegmentId,
    selectedSegmentId,
    focusedFeature,
    previewLocation,
    highlightedInfraCategory,
    layers,
    filters,
    mapMode,
    corridorNumIdMap,
    onSelectCorridor,
    onHoverSegment,
    onSelectSegment,
    onClearFocus,
  };

  // Clear clicked landmark when switching corridor or clearing selection
  useEffect(() => {
    setClickedLandmark(null);
  }, [selectedCorridorId]);

  // Brief champagne road-stud reflection sweep when selecting a corridor
  useEffect(() => {
    if (!selectedCorridorId || reducedMotion) {
      setRoadPulseActive(false);
      return undefined;
    }
    setRoadPulseActive(true);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = setTimeout(() => {
      setRoadPulseActive(false);
    }, 680);
    return () => {
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    };
  }, [selectedCorridorId, reducedMotion]);

  // --- GEOJSON BUILDERS (Strictly from Authentic Corridor Geometry) ---
  const buildCorridorsOverviewGeoJson = useCallback(() => {
    const st = stateRef.current;
    return {
      type: 'FeatureCollection',
      features: st.corridors.map((c) => {
        const isFilteredIn = st.filteredIdSet.has(c.id);
        const isSelected = st.selectedCorridorId === c.id;
        const accentColor =
          c.metrics.priorityCount >= 4
            ? '#FF4D61'
            : c.metrics.priorityCount >= 1
              ? '#FFB547'
              : '#35E5AA';
        return {
          type: 'Feature',
          id: st.corridorNumIdMap.get(c.id),
          properties: {
            corridorId: c.id,
            code: c.code,
            highwayClass: c.highwayClass,
            isFilteredIn,
            isSelected,
            accentColor,
            hoverAccentColor: getHighlightedRiskColor(accentColor),
          },
          geometry: c.corridorLine.geometry,
        };
      }),
    };
  }, []);

  const buildAllSegmentsGeoJson = useCallback(() => {
    const st = stateRef.current;
    const features = [];
    const activePreset = st.filters.ruralPreset;

    st.corridors.forEach((c) => {
      const isFilteredIn = st.filteredIdSet.has(c.id);
      const isSelectedCorridor = st.selectedCorridorId === c.id;
      const isOtherDimmed = Boolean(st.selectedCorridorId && !isSelectedCorridor) || !isFilteredIn;

      c.segments.forEach((seg) => {
        if (!Array.isArray(seg.coordinates) || seg.coordinates.length < 2) return;
        const decision = seg.decision;
        const presetMatch = matchesRuralPreset(seg, activePreset);
        const tierEnabled = isDecisionLayerEnabled(decision, st.layers);
        const color = tierEnabled ? getSegmentColour(seg, 'decision', false) : '#D6C4C8';

        const isSegHovered = st.hoveredSegmentId === seg.id;
        const isSegSelected = st.selectedSegmentId === seg.id;

        features.push({
          type: 'Feature',
          properties: {
            segmentId: seg.id,
            segmentNumber: seg.segmentNumber,
            corridorId: c.id,
            corridorCode: c.code,
            color,
            hoverColor: getHighlightedRiskColor(color),
            isSelectedCorridor,
            isOtherDimmed,
            isPresetHighlighted: activePreset !== 'all' && presetMatch && isFilteredIn,
            isPresetMuted: activePreset !== 'all' && !presetMatch,
            isSegActive: isSegHovered || isSegSelected,
          },
          geometry: {
            type: 'LineString',
            coordinates: seg.coordinates,
          },
        });
      });
    });

    return { type: 'FeatureCollection', features };
  }, []);

  const buildSafetyZonesGeoJson = useCallback(() => {
    const st = stateRef.current;
    if (!st.layers.priorityReview && !st.layers.verifyFirst) {
      return { type: 'FeatureCollection', features: [] };
    }

    const features = [];
    st.filteredCorridors.forEach((c) => {
      const isSelected = st.selectedCorridorId === c.id;
      c.safetyZones.forEach((zone) => {
        if (!zone.gpsCenter) return;
        const [lon, lat] = zone.gpsCenter;
        const spanDeg = Math.max(0.0022, (zone.endSeg - zone.startSeg + 1) * 0.00055);
        const steps = 20;
        const ring = [];
        for (let i = 0; i <= steps; i++) {
          const ang = (i / steps) * Math.PI * 2;
          ring.push([lon + Math.cos(ang) * spanDeg * 1.15, lat + Math.sin(ang) * spanDeg]);
        }
        features.push({
          type: 'Feature',
          properties: {
            zoneId: zone.id,
            corridorId: c.id,
            severity: zone.severity,
            isSelectedCorridor: isSelected,
            color: zone.severity === 'PRIORITY_REVIEW' ? '#FF4D61' : '#FFB547',
          },
          geometry: { type: 'Polygon', coordinates: [ring] },
        });
      });
    });

    return { type: 'FeatureCollection', features };
  }, []);

  // --- ROAD-AWARE COLLISION-FREE OVERLAY PROJECTION ---
  const recomputeOverlays = useCallback(() => {
    const map = mapRef.current;
    const wrap = wrapperRef.current;
    if (!map || !wrap || !styleReadyRef.current) return;

    const st = stateRef.current;
    const zoom = map.getZoom();
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h) return;

    // 1. Project Focused Search / Hotspot Location
    if (st.focusedFeature?.coords) {
      const pt = map.project(st.focusedFeature.coords);
      if (pt.x >= 18 && pt.x <= w - 18 && pt.y >= 24 && pt.y <= h - 24) {
        const fsig = `${st.focusedFeature.id}:${Math.round(pt.x)}:${Math.round(pt.y)}`;
        if (fsig !== lastFocusSigRef.current) {
          lastFocusSigRef.current = fsig;
          setFocusOverlay({ x: pt.x, y: pt.y, feature: st.focusedFeature });
        }
      } else if (lastFocusSigRef.current !== '') {
        lastFocusSigRef.current = '';
        setFocusOverlay(null);
      }
    } else if (lastFocusSigRef.current !== '') {
      lastFocusSigRef.current = '';
      setFocusOverlay(null);
    }

    // 2. Project Hover-Preview Search / Discovery Location (zero camera jump)
    if (st.previewLocation?.coords) {
      const pt = map.project(st.previewLocation.coords);
      if (pt.x >= 16 && pt.x <= w - 16 && pt.y >= 20 && pt.y <= h - 20) {
        const psig = `${st.previewLocation.id}:${Math.round(pt.x)}:${Math.round(pt.y)}`;
        if (psig !== lastPreviewSigRef.current) {
          lastPreviewSigRef.current = psig;
          setPreviewOverlay({ x: pt.x, y: pt.y, item: st.previewLocation });
        }
      } else if (lastPreviewSigRef.current !== '') {
        lastPreviewSigRef.current = '';
        setPreviewOverlay(null);
      }
    } else if (lastPreviewSigRef.current !== '') {
      lastPreviewSigRef.current = '';
      setPreviewOverlay(null);
    }

    // 3. Signature Highway Signboard Markers (State / District Overview Zoom < 12.1)
    const signboards = [];
    const signboardBoxes = [];
    if (zoom < 12.1) {
      const sortedCorridors = [...st.filteredCorridors].sort((a, b) => {
        const sa = st.selectedCorridorId === a.id ? 2 : st.hoveredCorridorId === a.id ? 1 : 0;
        const sb = st.selectedCorridorId === b.id ? 2 : st.hoveredCorridorId === b.id ? 1 : 0;
        return sb - sa;
      });

      const leftPad = w >= 768 ? 90 : 20;
      const rightPad = 70;
      const topPad = 76;
      const bottomPad = 68;

      sortedCorridors.forEach((c, idx) => {
        const pt = map.project(c.centerGps);
        const bw = 186;
        const bh = 68;

        // Place signboard slightly off the corridor centerline (above-left / above-right fallback)
        const offsets = [
          { dx: 0, dy: -16 },
          { dx: 36, dy: -22 },
          { dx: -36, dy: -22 },
          { dx: 0, dy: 58 },
        ];
        let chosen = null;
        for (const off of offsets) {
          const cx = Math.max(leftPad + bw * 0.5, Math.min(w - rightPad - bw * 0.5, pt.x + off.dx));
          const cy = Math.max(topPad + bh, Math.min(h - bottomPad, pt.y + off.dy));
          const box = {
            left: cx - bw * 0.5 - 6,
            right: cx + bw * 0.5 + 6,
            top: cy - bh - 6,
            bottom: cy + 6,
          };
          const overlaps = signboardBoxes.some(
            (b) => !(box.right < b.left || box.left > b.right || box.bottom < b.top || box.top > b.bottom)
          );
          if (!overlaps) {
            chosen = { cx, cy, box };
            break;
          }
        }
        if (chosen) {
          signboardBoxes.push(chosen.box);
          signboards.push({
            id: `sign-${c.id}`,
            corridor: c,
            x: chosen.cx,
            y: chosen.cy,
            detailed: zoom >= 8.6,
            idx,
          });
        }
      });
    }

    // 4. Progressive Zoom-Gated Landmarks & Start/End Kilometer Stones (Road-Aware Placement)
    const activePreset = st.filters.ruralPreset;
    const showPresetLandmarks =
      activePreset === 'school_frontages' ||
      activePreset === 'uncontrolled_junctions' ||
      activePreset === 'pedestrian_zones';

    let resolvedLandmarks = [];
    const speedTags = [];

    if (zoom >= 11.4 || showPresetLandmarks) {
      const targetCorridors = st.selectedCorridor
        ? [st.selectedCorridor]
        : st.filteredCorridors;

      // Project road polylines so landmark labels never sit over the coloured highway
      const projectedRoadSegs = [];
      targetCorridors.forEach((c) => {
        const segs = buildProjectedRoadSegments(
          { segments: c.segments },
          (coord) => map.project(coord),
          w,
          h
        );
        projectedRoadSegs.push(...segs);
      });

      const candidates = [];
      targetCorridors.forEach((c) => {
        // Refined miniature start/end kilometer stones (zero white circles!)
        if (zoom >= 11.6 || st.selectedCorridorId === c.id) {
          const sPt = map.project(c.startCoord);
          const ePt = map.project(c.endCoord);
          candidates.push(
            {
              id: `ep-start-${c.id}`,
              kind: 'endpoint',
              poiType: 'start',
              corridorId: c.id,
              corridorCode: c.code,
              text: c.startLabel,
              detail: `${c.code} origin · 0.0 km`,
              priority: 95,
              x: sPt.x,
              y: sPt.y,
            },
            {
              id: `ep-end-${c.id}`,
              kind: 'endpoint',
              poiType: 'end',
              corridorId: c.id,
              corridorCode: c.code,
              text: c.endLabel,
              detail: `${c.code} terminus · ${c.lengthKm} km`,
              priority: 95,
              x: ePt.x,
              y: ePt.y,
            }
          );
        }

        // Authentic Roadside Landmarks (zoom-gated, OR immediately shown when matching discovery / infrastructure category is active)
        const activeInfraCat = st.highlightedInfraCategory;
        c.landmarks.forEach((lm) => {
          const matchesInfra =
            Boolean(activeInfraCat) &&
            st.selectedCorridorId === c.id &&
            matchesInfraCategory(lm.type, activeInfraCat);
          if (!matchesInfra && !isPoiLayerEnabled(lm.type, st.layers)) return;
          const matchesActivePreset =
            (activePreset === 'school_frontages' && lm.type === 'school') ||
            (activePreset === 'uncontrolled_junctions' && lm.type === 'junction') ||
            (activePreset === 'pedestrian_zones' && (lm.type === 'crossing' || lm.type === 'pedestrian'));

          const isPrimaryPoi =
            lm.type === 'school' || lm.type === 'hospital' || lm.type === 'junction';
          if (!matchesActivePreset && !matchesInfra) {
            if (zoom < 12.2) return;
            if (!isPrimaryPoi && zoom < 13.4) return;
          }

          const pt = map.project(lm.gpsPos);
          candidates.push({
            id: `poi-${lm.id}`,
            kind: 'poi',
            poiType: lm.type,
            corridorId: c.id,
            corridorCode: c.code,
            segmentNumber: lm.segmentNumber,
            text: lm.label,
            detail: lm.detail,
            priority: matchesInfra
              ? 98
              : matchesActivePreset
                ? 92
                : lm.type === 'school' || lm.type === 'hospital'
                  ? 84
                  : 74,
            isNearby: matchesActivePreset || matchesInfra,
            isInfraHighlighted: matchesInfra,
            x: pt.x,
            y: pt.y,
          });
        });

        // Sharp bends derived from OSM geometry (close zoom >= 13.0, sharp_bends preset, or infrastructure category highlight)
        const highlightCurves = activeInfraCat === 'sharp_bends' && st.selectedCorridorId === c.id;
        if (
          (st.layers.sharpCurves && (zoom >= 13.0 || activePreset === 'sharp_bends')) ||
          highlightCurves
        ) {
          c.segments
            .filter((s) => s.isSharpCurve)
            .slice(0, highlightCurves ? 12 : 7)
            .forEach((seg) => {
              const pt = map.project(seg.gpsMid);
              candidates.push({
                id: `curve-${seg.id}`,
                kind: 'poi',
                poiType: 'roundabout',
                corridorId: c.id,
                corridorCode: c.code,
                segmentNumber: seg.segmentNumber,
                text: `Sharp bend ${seg.curvatureDeg}°`,
                detail: `${c.code} Seg ${seg.segmentNumber} · OSM centerline bend`,
                priority: highlightCurves ? 98 : activePreset === 'sharp_bends' ? 88 : 66,
                isNearby: highlightCurves,
                isInfraHighlighted: highlightCurves,
                x: pt.x,
                y: pt.y,
              });
            });
        }

        // Speed tags at close zoom >= 14.0
        if ((st.layers.postedLimits || st.layers.preliminaryBenchmarks) && zoom >= 14.0) {
          const step = zoom >= 15.2 ? 3 : 6;
          c.segments.forEach((seg, idx) => {
            if (idx % step !== 0) return;
            const posted = st.layers.postedLimits ? seg.recordedPostedLimitKmh : null;
            const bench = st.layers.preliminaryBenchmarks ? seg.preliminaryBenchmarkKmh : null;
            if (posted === null && bench === null) return;
            const pt = map.project(seg.gpsMid);
            if (pt.x < 90 || pt.x > w - 90 || pt.y < 76 || pt.y > h - 84) return;
            const parts = [];
            if (posted !== null) parts.push(`Limit ${posted}`);
            if (bench !== null) parts.push(`Bench ${bench}`);
            speedTags.push({
              id: `speed-${seg.id}`,
              text: `${parts.join(' · ')} km/h`,
              exceedance: seg.isBenchmarkExceedance,
              x: pt.x,
              y: pt.y - 16,
            });
          });
        }
      });

      resolvedLandmarks = resolveRoadAwareScreenOverlays({
        candidates,
        roadSegments: projectedRoadSegs,
        viewportW: w,
        viewportH: h,
        zoom,
        mode: 'minimal',
        labelFontSize: 11,
      });
    }

    const sig = [
      signboards.map((s) => `${s.id}:${Math.round(s.x)}:${Math.round(s.y)}:${s.detailed ? 1 : 0}`).join(','),
      resolvedLandmarks
        .map((l) => `${l.id}:${Math.round(l.x)}:${Math.round(l.y)}:${l.showText ? 1 : 0}`)
        .join(','),
      speedTags.map((t) => `${t.id}:${Math.round(t.x)}:${Math.round(t.y)}`).join(','),
    ].join('|');

    if (sig !== lastOverlaySigRef.current) {
      lastOverlaySigRef.current = sig;
      setScreenSignboards(signboards);
      setScreenLandmarks(resolvedLandmarks);
      setScreenSpeedTags(speedTags.slice(0, 6));
    }
  }, []);

  // --- MOUNT VERIFIED SATELLITE LAYER (Preserved verbatim from stable WebGL1 baseline) ---
  const mountSatelliteLayer = useCallback((map, provider, visible) => {
    if (!map || !provider?.tileUrlTemplate) return;
    const needsReplace =
      mountedSatTemplateRef.current !== provider.tileUrlTemplate ||
      !map.getSource('st-exp-satellite-source');

    if (needsReplace) {
      if (map.getLayer('st-exp-satellite-raster')) map.removeLayer('st-exp-satellite-raster');
      if (map.getSource('st-exp-satellite-source')) map.removeSource('st-exp-satellite-source');

      map.addSource('st-exp-satellite-source', {
        type: 'raster',
        tiles: [provider.tileUrlTemplate],
        tileSize: provider.tileSize || 256,
        minzoom: provider.minZoom || 6,
        maxzoom: provider.nativeMaxZoom || 18,
        attribution: provider.attribution,
      });

      const styleLayers = map.getStyle()?.layers || [];
      const insertBefore =
        styleLayers.find((l) => l.type === 'symbol' && l.id && !l.id.startsWith('st-exp-')) ||
        styleLayers.find((l) => l.id && l.id.startsWith('st-exp-'));

      map.addLayer(
        {
          id: 'st-exp-satellite-raster',
          type: 'raster',
          source: 'st-exp-satellite-source',
          layout: { visibility: visible ? 'visible' : 'none' },
          paint: { 'raster-opacity': 1, 'raster-fade-duration': 180 },
        },
        insertBefore?.id
      );

      mountedSatTemplateRef.current = provider.tileUrlTemplate;
      satTileCountRef.current = 0;
    } else if (map.getLayer('st-exp-satellite-raster')) {
      map.setLayoutProperty('st-exp-satellite-raster', 'visibility', visible ? 'visible' : 'none');
    }
  }, []);

  // --- INJECT PERMANENT EXPLORE NETWORK LAYERS (Zero white endpoint dots!) ---
  const ensureExploreLayers = useCallback(
    (map) => {
      if (!map) return;
      applyLightBasemapPolish(map, false);

      // 1. Safety Review Zones (visible at district/corridor zoom >= 11)
      if (!map.getSource('st-exp-safety-zones')) {
        map.addSource('st-exp-safety-zones', {
          type: 'geojson',
          data: buildSafetyZonesGeoJson(),
        });
      }
      if (!map.getLayer('st-exp-safety-zones-fill')) {
        map.addLayer({
          id: 'st-exp-safety-zones-fill',
          type: 'fill',
          source: 'st-exp-safety-zones',
          minzoom: 11,
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': ['case', ['get', 'isSelectedCorridor'], 0.2, 0.1],
          },
        });
      }
      if (!map.getLayer('st-exp-safety-zones-outline')) {
        map.addLayer({
          id: 'st-exp-safety-zones-outline',
          type: 'line',
          source: 'st-exp-safety-zones',
          minzoom: 11,
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 1.6,
            'line-dasharray': [2, 2],
            'line-opacity': 0.82,
          },
        });
      }

      // 2. Network Corridor Overview Centerlines (State -> District zoom)
      if (!map.getSource('st-exp-corridors')) {
        map.addSource('st-exp-corridors', {
          type: 'geojson',
          data: buildCorridorsOverviewGeoJson(),
        });
      }
      if (!map.getLayer('st-exp-corridor-casing')) {
        map.addLayer({
          id: 'st-exp-corridor-casing',
          type: 'line',
          source: 'st-exp-corridors',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#452637',
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              6,
              ['case', ['boolean', ['feature-state', 'hover'], false], 9.8, ['get', 'isSelected'], 9.0, 6.8],
              10,
              ['case', ['boolean', ['feature-state', 'hover'], false], 12.6, ['get', 'isSelected'], 11.6, 8.8],
              12,
              ['case', ['boolean', ['feature-state', 'hover'], false], 14.4, ['get', 'isSelected'], 13.4, 10.2],
            ],
            'line-opacity': ['interpolate', ['linear'], ['zoom'], 10.8, 0.65, 12.0, 0],
            'line-width-transition': { duration: 170, delay: 0 },
          },
        });
      }
      if (!map.getLayer('st-exp-corridor-ribbon')) {
        map.addLayer({
          id: 'st-exp-corridor-ribbon',
          type: 'line',
          source: 'st-exp-corridors',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              ['get', 'hoverAccentColor'],
              ['get', 'isSelected'],
              ['get', 'hoverAccentColor'],
              ['get', 'accentColor'],
            ],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              6,
              ['case', ['boolean', ['feature-state', 'hover'], false], 7.0, ['get', 'isSelected'], 6.2, 4.4],
              10,
              ['case', ['boolean', ['feature-state', 'hover'], false], 9.6, ['get', 'isSelected'], 8.6, 6.0],
              12,
              ['case', ['boolean', ['feature-state', 'hover'], false], 11.4, ['get', 'isSelected'], 10.2, 7.2],
            ],
            'line-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              10.8,
              ['case', ['get', 'isFilteredIn'], 0.96, 0.22],
              12.0,
              0,
            ],
            'line-width-transition': { duration: 170, delay: 0 },
            'line-opacity-transition': { duration: 170, delay: 0 },
            'line-color-transition': { duration: 170, delay: 0 },
          },
        });
      }

      // 3. Segment-Level Safety Classification Stack (smoothly transitions from zoom 10.4 -> 11.8)
      if (!map.getSource('st-exp-segments')) {
        map.addSource('st-exp-segments', {
          type: 'geojson',
          data: buildAllSegmentsGeoJson(),
        });
      }
      if (!map.getLayer('st-exp-segments-casing')) {
        map.addLayer({
          id: 'st-exp-segments-casing',
          type: 'line',
          source: 'st-exp-segments',
          minzoom: 10.2,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#452637',
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              10.5,
              ['case', ['get', 'isSegActive'], 12.2, ['get', 'isSelectedCorridor'], 9.6, 7.2],
              14,
              ['case', ['get', 'isSegActive'], 17.5, ['get', 'isSelectedCorridor'], 13.8, 10.2],
              17,
              ['case', ['get', 'isSegActive'], 23.0, ['get', 'isSelectedCorridor'], 18.8, 14.0],
            ],
            'line-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              10.4,
              0.12,
              11.6,
              ['case', ['get', 'isOtherDimmed'], 0.2, ['get', 'isPresetMuted'], 0.2, 0.68],
            ],
            'line-width-transition': { duration: 140, delay: 0 },
          },
        });
      }
      if (!map.getLayer('st-exp-segments-core')) {
        map.addLayer({
          id: 'st-exp-segments-core',
          type: 'line',
          source: 'st-exp-segments',
          minzoom: 10.2,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            // Preserves each segment's own authentic safety colour — slightly elevated when active (zero white borders!)
            'line-color': [
              'case',
              ['get', 'isSegActive'],
              ['get', 'hoverColor'],
              ['get', 'color'],
            ],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              10.5,
              ['case', ['get', 'isSegActive'], 9.4, ['get', 'isPresetHighlighted'], 8.0, ['get', 'isSelectedCorridor'], 7.0, 5.0],
              14,
              ['case', ['get', 'isSegActive'], 14.4, ['get', 'isPresetHighlighted'], 12.4, ['get', 'isSelectedCorridor'], 11.0, 7.8],
              17,
              ['case', ['get', 'isSegActive'], 19.6, ['get', 'isPresetHighlighted'], 17.6, ['get', 'isSelectedCorridor'], 15.8, 11.4],
            ],
            'line-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              10.4,
              0.2,
              11.6,
              ['case', ['get', 'isOtherDimmed'], 0.28, ['get', 'isPresetMuted'], 0.26, 0.98],
            ],
            'line-width-transition': { duration: 140, delay: 0 },
            'line-opacity-transition': { duration: 160, delay: 0 },
          },
        });
      }

      // 4. Brief Champagne Road-Stud Reflection Overlay on Newly Selected Corridor
      if (!map.getLayer('st-exp-road-stud-glint')) {
        map.addLayer({
          id: 'st-exp-road-stud-glint',
          type: 'line',
          source: 'st-exp-corridors',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#F5D9A6',
            'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.2, 14, 3.2],
            'line-dasharray': [0.5, 4.5],
            'line-opacity': 0,
            'line-opacity-transition': { duration: 260, delay: 0 },
          },
        });
      }

      // 5. Generous Invisible Corridor & Segment Hit Targets
      if (!map.getLayer('st-exp-corridors-hit')) {
        map.addLayer({
          id: 'st-exp-corridors-hit',
          type: 'line',
          source: 'st-exp-corridors',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#FFFFFF',
            'line-width': ['interpolate', ['linear'], ['zoom'], 6, 22, 12, 26, 16, 34],
            'line-opacity': 0.001,
          },
        });
      }
      if (!map.getLayer('st-exp-segments-hit')) {
        map.addLayer({
          id: 'st-exp-segments-hit',
          type: 'line',
          source: 'st-exp-segments',
          minzoom: 11.4,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#FFFFFF',
            'line-width': 22,
            'line-opacity': 0.001,
          },
        });
      }

      styleReadyRef.current = true;
    },
    [buildAllSegmentsGeoJson, buildCorridorsOverviewGeoJson, buildSafetyZonesGeoJson]
  );

  // --- INITIALIZE PERSISTENT MAPLIBRE ENGINE (WebGL1, OSM Raster, Safe Lifecycle) ---
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return undefined;

    let resizeRaf = 0;
    let moveRaf = 0;
    let lastZoomVal = Number(TAMIL_NADU_VIEW.zoom.toFixed(2));
    let lastBearingVal = 0;
    let ro = null;

    const handle = createSafeMapLibreInstance({
      container,
      mapOptions: {
        style: buildOsmRasterStreetStyle(),
        center: TAMIL_NADU_VIEW.center,
        zoom: TAMIL_NADU_VIEW.zoom,
        bearing: 0,
        pitch: 0,
        minZoom: 5.5,
        maxZoom: 18.8,
        maxPitch: 50,
        dragRotate: true,
        attributionControl: true,
      },
      fallbackStyle: buildOsmRasterStreetStyle,
      onFatalError: (msg) => {
        setMapError(msg || 'Unable to initialise WebGL MapLibre engine.');
      },
      onContextLost: () => {
        styleReadyRef.current = false;
      },
      onContextRestored: (map) => {
        try {
          if (map.isStyleLoaded?.()) ensureExploreLayers(map);
          map.resize();
          recomputeOverlays();
        } catch {
          // Ignore restore error
        }
      },
      onCreated: (map) => {
        mapRef.current = map;
        setMapError(null);

        map.on('dragstart', () => {
          document.documentElement.classList.add('st-map-dragging');
        });
        map.on('dragend', () => {
          document.documentElement.classList.remove('st-map-dragging');
        });

        map.on('sourcedata', (e) => {
          if (e.sourceId !== 'st-exp-satellite-source') return;
          if (e.tile?.state === 'loaded') {
            satTileCountRef.current += 1;
            if (satTimeoutRef.current) {
              clearTimeout(satTimeoutRef.current);
              satTimeoutRef.current = null;
            }
            if (stateRef.current.mapMode === 'satellite') {
              applyLightBasemapPolish(map, true);
            }
            setSatState((prev) => ({ ...prev, status: 'loaded', error: null }));
          }
        });

        const onMove = () => {
          if (moveRaf) return;
          moveRaf = requestAnimationFrame(() => {
            moveRaf = 0;
            if (mapRef.current !== map) return;
            const nextZ = Number(map.getZoom().toFixed(2));
            const nextB = Math.round(map.getBearing());
            if (nextZ !== lastZoomVal) {
              lastZoomVal = nextZ;
              setMapZoom(nextZ);
            }
            if (nextB !== lastBearingVal) {
              lastBearingVal = nextB;
              setMapBearing(nextB);
            }
            recomputeOverlays();
          });
        };

        const onMoveEnd = () => {
          const c = map.getCenter();
          setSavedCamera({
            center: [Number(c.lng.toFixed(5)), Number(c.lat.toFixed(5))],
            zoom: Number(map.getZoom().toFixed(2)),
            bearing: Math.round(map.getBearing()),
            pitch: Math.round(map.getPitch()),
          });
        };

        map.on('move', onMove);
        map.on('moveend', onMoveEnd);

        // Segment-level hover when zoomed into selected corridor
        map.on('mousemove', 'st-exp-segments-hit', (e) => {
          const prop = e.features?.[0]?.properties;
          if (!prop?.segmentId) return;
          map.getCanvas().style.cursor = 'pointer';
          if (prop.corridorId === stateRef.current.selectedCorridorId) {
            if (prop.segmentId !== stateRef.current.hoveredSegmentId) {
              stateRef.current.onHoverSegment?.(prop.segmentId);
            }
          }
        });
        map.on('mouseleave', 'st-exp-segments-hit', () => {
          map.getCanvas().style.cursor = '';
          if (stateRef.current.hoveredSegmentId) {
            stateRef.current.onHoverSegment?.(null);
          }
        });

        // Corridor-level hover
        map.on('mousemove', 'st-exp-corridors-hit', (e) => {
          map.getCanvas().style.cursor = 'pointer';
          const cid = e.features?.[0]?.properties?.corridorId;
          if (cid && cid !== stateRef.current.hoveredCorridorId) {
            setHoveredCorridor(cid);
            window.dispatchEvent(new CustomEvent('speedtwin:cursor-headlight'));
          }
        });
        map.on('mouseleave', 'st-exp-corridors-hit', () => {
          map.getCanvas().style.cursor = '';
          if (stateRef.current.hoveredCorridorId) {
            setHoveredCorridor(null);
          }
        });

        // Map click: segment (when inspecting selected corridor) -> corridor -> empty canvas clears selection
        map.on('click', (e) => {
          setClickedLandmark(null);
          if (map.getLayer('st-exp-segments-hit') && stateRef.current.selectedCorridorId) {
            const segHits = map.queryRenderedFeatures(e.point, { layers: ['st-exp-segments-hit'] });
            const matchedSegHit = segHits.find(
              (f) => f.properties?.corridorId === stateRef.current.selectedCorridorId
            );
            if (matchedSegHit) {
              const sid = matchedSegHit.properties.segmentId;
              const segObj = stateRef.current.selectedCorridor?.segments?.find((s) => s.id === sid);
              if (segObj) {
                stateRef.current.onSelectSegment?.(segObj);
                return;
              }
            }
          }
          if (map.getLayer('st-exp-corridors-hit')) {
            const hits = map.queryRenderedFeatures(e.point, { layers: ['st-exp-corridors-hit'] });
            if (hits.length > 0) {
              const cid = hits[0].properties?.corridorId;
              if (cid) {
                stateRef.current.onSelectCorridor?.(cid);
                return;
              }
            }
          }
          if (stateRef.current.selectedCorridorId || stateRef.current.focusedFeature) {
            stateRef.current.onClearFocus?.();
          }
        });

        ro = new ResizeObserver(() => {
          if (resizeRaf) cancelAnimationFrame(resizeRaf);
          resizeRaf = requestAnimationFrame(() => {
            resizeRaf = 0;
            if (mapRef.current !== map) return;
            try {
              map.resize();
              recomputeOverlays();
            } catch {
              // Ignore resize on destroyed instance
            }
          });
        });
        if (wrapperRef.current) ro.observe(wrapperRef.current);
      },
      onStyleLoad: (map) => {
        mountedSatTemplateRef.current = null;
        ensureExploreLayers(map);
        setStyleReadySeq((n) => n + 1);
        recomputeOverlays();

        // Always dynamically frame both NH-332 and SH-58 on fresh Explore navigation entry!
        if (!didInitialEntranceRef.current) {
          didInitialEntranceRef.current = true;
          const allCorridors = stateRef.current.corridors;
          if (allCorridors.length > 0) {
            const bounds = computeCombinedBounds(allCorridors);
            map.fitBounds(bounds, {
              padding: { top: 96, bottom: 96, left: 112, right: 92 },
              maxZoom: 9.4,
              duration: reducedMotion ? 0 : 680,
              easing: (t) => 1 - Math.pow(1 - t, 3),
            });
          }
          setEntranceDone(true);
        }
      },
      onError: (map, e) => {
        if (e?.sourceId === 'st-exp-satellite-source') {
          if (satTileCountRef.current === 0) {
            if (map.getLayer('st-exp-satellite-raster')) {
              map.setLayoutProperty('st-exp-satellite-raster', 'visibility', 'none');
            }
            applyLightBasemapPolish(map, false);
            setSatState((prev) => ({
              ...prev,
              status: 'error',
              error: 'Unable to load satellite imagery tiles. Showing Street Map.',
            }));
          }
        }
      },
    });

    return () => {
      document.documentElement.classList.remove('st-map-dragging');
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (moveRaf) cancelAnimationFrame(moveRaf);
      if (satTimeoutRef.current) clearTimeout(satTimeoutRef.current);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      ro?.disconnect();
      styleReadyRef.current = false;
      handle.cleanup();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- SYNC SATELLITE IMAGERY MODE ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return undefined;

    if (mapMode !== 'satellite') {
      if (map.getLayer('st-exp-satellite-raster')) {
        map.setLayoutProperty('st-exp-satellite-raster', 'visibility', 'none');
      }
      applyLightBasemapPolish(map, false);
      return undefined;
    }

    let cancelled = false;
    setSatState((prev) => ({ ...prev, status: 'loading', error: null }));
    const stNow = stateRef.current;
    const probeCoord =
      stNow.selectedCorridor?.centerGps || stNow.corridors[0]?.centerGps || [79.558, 11.926];

    resolveActiveSatelliteProvider(probeCoord, {
      forceRefresh: satState.retrySeq > 0,
    }).then((res) => {
      if (cancelled || !mapRef.current || stateRef.current.mapMode !== 'satellite') return;
      if (!res.ok || !res.provider) {
        if (map.getLayer('st-exp-satellite-raster')) {
          map.setLayoutProperty('st-exp-satellite-raster', 'visibility', 'none');
        }
        applyLightBasemapPolish(map, false);
        setSatState((prev) => ({
          ...prev,
          status: 'error',
          error: res.errorCategory || 'Unable to load satellite imagery.',
        }));
        return;
      }

      mountSatelliteLayer(map, res.provider, true);
      applyLightBasemapPolish(map, true);
      setSatState((prev) => ({
        ...prev,
        status: satTileCountRef.current > 0 ? 'loaded' : 'loading',
        provider: res.provider.name,
        notice: res.primaryNotice,
        error: null,
      }));

      if (satTimeoutRef.current) clearTimeout(satTimeoutRef.current);
      satTimeoutRef.current = setTimeout(() => {
        if (satTileCountRef.current === 0 && stateRef.current.mapMode === 'satellite') {
          if (map.getLayer('st-exp-satellite-raster')) {
            map.setLayoutProperty('st-exp-satellite-raster', 'visibility', 'none');
          }
          applyLightBasemapPolish(map, false);
          setSatState((prev) => ({
            ...prev,
            status: 'error',
            error: `Timeout — ${res.provider.name} tiles did not respond`,
          }));
        }
      }, 9000);
    });

    return () => {
      cancelled = true;
    };
  }, [mapMode, styleReadySeq, satState.retrySeq, selectedCorridorId, mountSatelliteLayer]);

  // --- SYNC ROAD-STUD REFLECTION GLINT ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getLayer('st-exp-road-stud-glint')) return;
    try {
      map.setPaintProperty('st-exp-road-stud-glint', 'line-opacity', [
        'case',
        ['get', 'isSelected'],
        roadPulseActive ? 0.92 : 0,
        0,
      ]);
    } catch {
      // Ignore paint errors during style teardown
    }
  }, [roadPulseActive, styleReadySeq]);

  // --- SYNC DATA SOURCES WHEN FILTERS / LAYERS / SELECTION / ACTIVE SEGMENT CHANGE ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    map.getSource('st-exp-corridors')?.setData(buildCorridorsOverviewGeoJson());
    map.getSource('st-exp-segments')?.setData(buildAllSegmentsGeoJson());
    map.getSource('st-exp-safety-zones')?.setData(buildSafetyZonesGeoJson());
    recomputeOverlays();
  }, [
    corridors,
    filteredCorridors,
    selectedCorridorId,
    hoveredSegmentId,
    selectedSegmentId,
    layers,
    filters,
    focusedFeature,
    previewLocation,
    highlightedInfraCategory,
    styleReadySeq,
    buildCorridorsOverviewGeoJson,
    buildAllSegmentsGeoJson,
    buildSafetyZonesGeoJson,
    recomputeOverlays,
  ]);

  // --- LIGHTWEIGHT FEATURE-STATE HOVER HIGHLIGHTING (Zero GeoJSON Rebuilds) ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    if (prevHoverNumRef.current !== null && map.getSource('st-exp-corridors')) {
      try {
        map.setFeatureState(
          { source: 'st-exp-corridors', id: prevHoverNumRef.current },
          { hover: false }
        );
      } catch {
        // Ignore
      }
      prevHoverNumRef.current = null;
    }

    const numId = hoveredCorridorId ? corridorNumIdMap.get(hoveredCorridorId) : null;
    if (numId && map.getSource('st-exp-corridors')) {
      try {
        map.setFeatureState({ source: 'st-exp-corridors', id: numId }, { hover: true });
        prevHoverNumRef.current = numId;
      } catch {
        // Ignore
      }
    }

    const hasHover = Boolean(hoveredCorridorId);
    const hasSel = Boolean(selectedCorridorId);
    if (map.getLayer('st-exp-corridor-ribbon')) {
      map.setPaintProperty('st-exp-corridor-ribbon', 'line-opacity', [
        'interpolate',
        ['linear'],
        ['zoom'],
        10.8,
        [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          1,
          ['get', 'isSelected'],
          1,
          ['!', ['get', 'isFilteredIn']],
          0.16,
          hasSel || hasHover ? 0.4 : 0.96,
        ],
        12.0,
        0,
      ]);
    }
    recomputeOverlays();
  }, [hoveredCorridorId, selectedCorridorId, corridorNumIdMap, styleReadySeq, recomputeOverlays]);

  // --- INTERRUPTIBLE CAMERA COMMAND DISPATCHER ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameraRequest?.seq) return;
    if (cameraRequest.seq === lastCameraReqSeqRef.current) return;
    lastCameraReqSeqRef.current = cameraRequest.seq;

    map.stop();
    const dur = reducedMotion ? 0 : cameraRequest.durationMs || MOTION_DURATION.geoFocusMs;
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    if (cameraRequest.type === 'fitAvailable') {
      const target = filteredCorridors.length ? filteredCorridors : corridors;
      const bounds = computeCombinedBounds(target);
      const padding = computeExploreSafePadding(wrapperRef.current, false);
      map.fitBounds(bounds, {
        padding,
        maxZoom: 9.6,
        bearing: 0,
        pitch: 0,
        duration: dur,
        easing: easeOutCubic,
      });
    } else if (cameraRequest.type === 'fitCorridor' && cameraRequest.bbox) {
      const padding = computeExploreSafePadding(wrapperRef.current, true);
      map.fitBounds(cameraRequest.bbox, {
        padding,
        maxZoom: 13.8,
        duration: dur,
        easing: easeOutCubic,
      });
    } else if (cameraRequest.type === 'flyToPoint' && cameraRequest.coords) {
      map.flyTo({
        center: cameraRequest.coords,
        zoom: cameraRequest.zoom || 15.0,
        duration: dur,
        easing: easeOutCubic,
      });
    }
  }, [cameraRequest, corridors, filteredCorridors, reducedMotion]);

  // --- NON-WEBGL 2D INTERACTIVE ATLAS FALLBACK ---
  if (mapError) {
    return (
      <div ref={wrapperRef} className="relative h-full w-full overflow-hidden">
        <ExploreFallbackAtlas
          corridors={corridors}
          filteredCorridors={filteredCorridors}
          cameraRequest={cameraRequest}
          selectedCorridorId={selectedCorridorId}
          hoveredCorridorId={hoveredCorridorId}
          hoveredSegmentId={hoveredSegmentId}
          selectedSegmentId={selectedSegmentId}
          focusedFeature={focusedFeature}
          previewLocation={previewLocation}
          highlightedInfraCategory={highlightedInfraCategory}
          filters={filters}
          layers={layers}
          onHoverCorridor={setHoveredCorridor}
          onSelectCorridor={onSelectCorridor}
          onHoverSegment={onHoverSegment}
          onSelectSegment={onSelectSegment}
          onClearFocus={onClearFocus}
        />
      </div>
    );
  }

  const showContextualLegend =
    comparisonIds.length === 0 && (Boolean(selectedCorridorId) || mapZoom >= 11.4);

  return (
    <div ref={wrapperRef} className="relative h-full w-full overflow-hidden bg-[#FCE5E4]">
      {/* Persistent MapLibre GL JS WebGL1 Canvas */}
      <div ref={mapContainerRef} className="h-full w-full" />

      {/* Collision-Free Geographical Overlays */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
        {/* 1. Signature Highway Signboard Markers */}
        {screenSignboards.map((item) => {
          const c = item.corridor;
          const isSel = selectedCorridorId === c.id;
          const isHov = hoveredCorridorId === c.id;
          const isDimmed = Boolean(
            (hoveredCorridorId && hoveredCorridorId !== c.id) ||
              (selectedCorridorId && selectedCorridorId !== c.id)
          );
          return (
            <div
              key={item.id}
              style={{ left: `${item.x}px`, top: `${item.y}px` }}
              className="absolute -translate-x-1/2 -translate-y-full"
            >
              <HighwaySignboardMarker
                corridor={c}
                selected={isSel}
                hovered={isHov}
                dimmed={isDimmed}
                detailed={item.detailed}
                settled={entranceDone}
                staggerIndex={item.idx}
                onHover={(cid) => {
                  setHoveredCorridor(cid);
                  window.dispatchEvent(new CustomEvent('speedtwin:cursor-headlight'));
                }}
                onLeave={() => setHoveredCorridor(null)}
                onSelect={(cid) => onSelectCorridor?.(cid)}
              />
            </div>
          );
        })}

        {/* 2. Road-Aware Click-Only Illustrated Landmarks & Start/End Kilometer Stones */}
        {screenLandmarks.map((item) => {
          const isClicked = clickedLandmark?.id === item.id;
          const isInfraHit = Boolean(item.isInfraHighlighted);
          const isInfraDimmed =
            Boolean(highlightedInfraCategory) && item.kind === 'poi' && !isInfraHit;
          const labelStyle = getLandmarkLabelPositionStyle(item.labelPlacement, item.kind);
          return (
            <div
              key={item.id}
              style={{ left: `${item.x}px`, top: `${item.y}px` }}
              className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150 ${
                isInfraHit ? 'z-20' : ''
              } ${isInfraDimmed ? 'opacity-40' : 'opacity-100'}`}
            >
              <button
                type="button"
                aria-label={`${item.displayText}, ${item.corridorCode}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setClickedLandmark(isClicked ? null : item);
                }}
                className={`st-focus-ring relative flex items-center justify-center rounded-[8px] transition-transform duration-150 cursor-pointer hover:scale-110 active:scale-95 ${
                  isClicked || isInfraHit
                    ? 'scale-115 bg-[#FFF5F2] p-0.5 ring-2 ring-[#F5D9A6] border border-[#B83F59] shadow-[0_6px_18px_rgba(184,63,89,0.28)]'
                    : ''
                }`}
              >
                <LandmarkMapSymbol
                  type={item.poiType}
                  size={item.kind === 'endpoint' ? 23 : isInfraHit ? 22 : 21}
                  active={isClicked || isInfraHit}
                />
              </button>

              {(item.showText || isInfraHit) && !isClicked && (
                <span
                  style={labelStyle}
                  className={`pointer-events-none absolute whitespace-nowrap rounded-[6px] border px-1.5 py-[1px] text-[10.5px] font-semibold shadow-xs ${
                    isInfraHit
                      ? 'border-[#B83F59] bg-[#FFF5F2] text-[#9E324A]'
                      : 'border-[#E3A7AF]/90 bg-[#FFF5F2]/95 text-[#452637]'
                  }`}
                >
                  {item.displayText}
                </span>
              )}
            </div>
          );
        })}

        {/* 3. Click-Only Landmark Contextual Detail Card (Zero automatic hover popups!) */}
        <AnimatePresence>
          {clickedLandmark && (
            <motion.div
              key={`lm-card-${clickedLandmark.id}`}
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 3, scale: 0.98 }}
              transition={{ duration: 0.14, ease: MOTION_EASE.out }}
              onClick={(e) => e.stopPropagation()}
              style={{
                left: `${Math.max(132, Math.min((wrapperRef.current?.clientWidth || 1000) - 132, clickedLandmark.x))}px`,
                top: `${Math.max(88, clickedLandmark.y - 18)}px`,
              }}
              className="pointer-events-auto absolute z-30 -translate-x-1/2 -translate-y-full w-[236px] rounded-[12px] border border-[#B83F59] bg-[#FFF5F2] p-3 text-[#452637] shadow-[0_14px_34px_rgba(69,38,55,0.24)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <LandmarkMapSymbol
                    type={clickedLandmark.poiType}
                    size={18}
                    className="mt-0.5 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-editorial text-[13.5px] font-medium leading-snug text-[#452637]">
                      {clickedLandmark.text}
                    </div>
                    <div className="mt-0.5 text-[10.5px] font-medium text-[#6E4458]">
                      {clickedLandmark.corridorCode}
                      {clickedLandmark.segmentNumber ? ` · Seg ${clickedLandmark.segmentNumber}` : ''}
                    </div>
                    {clickedLandmark.detail && (
                      <div className="mt-1 text-[11px] leading-snug text-[#9A687A]">
                        {clickedLandmark.detail}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setClickedLandmark(null)}
                  aria-label="Close landmark card"
                  className="rounded p-0.5 text-[#9A687A] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 4. Close-Zoom Speed Tags */}
        {screenSpeedTags.map((tag) => (
          <div
            key={tag.id}
            style={{ left: `${tag.x}px`, top: `${tag.y}px` }}
            className="absolute -translate-x-1/2 -translate-y-full"
          >
            <div
              className={`rounded-[6px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums whitespace-nowrap shadow-xs ${
                tag.exceedance
                  ? 'border-[#FF4D61] bg-[#FFF0F2] text-[#C82841]'
                  : 'border-[#E3A7AF] bg-[#FFF5F2]/96 text-[#452637]'
              }`}
            >
              {tag.text}
            </div>
          </div>
        ))}

        {/* 5. Search / Filter Hover Preview Location Beacon (Zero aggressive camera jump) */}
        {previewOverlay && (
          <div
            style={{ left: `${previewOverlay.x}px`, top: `${previewOverlay.y}px` }}
            className="pointer-events-none absolute z-28 -translate-x-1/2 -translate-y-full flex flex-col items-center"
          >
            <div className="mb-1 rounded-[8px] border border-[#B83F59] bg-[#FFF5F2] px-2.5 py-1 text-[11px] font-semibold text-[#452637] shadow-md whitespace-nowrap">
              {previewOverlay.item.title}
            </div>
            <div className="h-2.5 w-px bg-[#B83F59]" />
            <span className="h-3 w-3 -mt-1 rotate-45 rounded-[2px] border-[1.5px] border-[#452637] bg-[#F5D9A6] shadow" />
          </div>
        )}

        {/* 6. Highlighted Search / Hotspot Focus Callout */}
        <AnimatePresence>
          {focusOverlay && (
            <div
              key="explore-focus-marker"
              style={{ left: `${focusOverlay.x}px`, top: `${focusOverlay.y}px` }}
              className="pointer-events-auto absolute z-30 -translate-x-1/2 -translate-y-full flex flex-col items-center"
            >
              <motion.div
                variants={reducedMotion ? undefined : TOOLTIP_VARIANTS}
                initial={reducedMotion ? { opacity: 1 } : 'initial'}
                animate={reducedMotion ? { opacity: 1 } : 'animate'}
                exit={reducedMotion ? { opacity: 0 } : 'exit'}
                className="max-w-[248px] rounded-[11px] border border-[#B83F59] bg-[#FFF5F2] px-3 py-2 text-[#452637] shadow-[0_14px_34px_rgba(69,38,55,0.24)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-editorial text-[13.5px] font-medium text-[#452637] truncate">
                      {focusOverlay.feature.title}
                    </div>
                    {focusOverlay.feature.subtitle && (
                      <div className="mt-0.5 text-[10.5px] text-[#6E4458] truncate">
                        {focusOverlay.feature.subtitle}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClearFocus}
                    aria-label="Clear focused location"
                    className="rounded p-0.5 text-[#9A687A] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </motion.div>
              <div className="h-3 w-px bg-[#B83F59]" />
              <span className="h-2.5 w-2.5 -mt-1 rotate-45 rounded-[1.5px] border border-[#452637] bg-[#F5D9A6] shadow" />
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* Top-Right Handcrafted Street / Satellite Surface Switcher (Matches Overview craftsmanship) */}
      <div className="pointer-events-auto absolute right-3 top-3 z-25 flex items-center gap-0.5 rounded-[12px] border border-[#E3A7AF] bg-[#FFF5F2]/97 p-1 shadow-[0_10px_28px_rgba(69,38,55,0.16)]">
        {[
          { id: 'street', label: 'Street' },
          { id: 'satellite', label: 'Satellite' },
        ].map((m) => {
          const active = mapMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              data-sparkle-variant={m.id === 'satellite' ? 'explore' : undefined}
              onClick={() => setMapMode(m.id)}
              aria-pressed={active}
              aria-label={`${m.label} map`}
              title={`${m.label} map`}
              className={`group st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-[9px] px-2 sm:px-2.5 py-1.5 text-[11.5px] font-semibold cursor-pointer whitespace-nowrap active:scale-[0.97] transition-all duration-150 ${
                active
                  ? 'bg-[#B83F59] text-[#FFF7F7] shadow-xs'
                  : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
              }`}
            >
              <SurfaceModeGlyph mode={m.id} active={active} />
              <span className="hidden sm:inline">{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Bottom-Right Essential Handcrafted Map Navigation Controls + Layers Popover */}
      <div className="pointer-events-auto absolute right-3 bottom-[68px] md:bottom-10 z-25 flex flex-col items-end gap-2">
        <ExploreLayersMenu open={layersOpen} onClose={() => setLayersOpen(false)} />

        <div
          role="toolbar"
          aria-label="Explore map navigation controls"
          className="flex flex-col items-center gap-0.5 rounded-[13px] border border-[#E3A7AF] bg-[#FFF5F2]/97 p-1 shadow-[0_12px_30px_rgba(69,38,55,0.18)]"
        >
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn({ duration: reducedMotion ? 0 : 240 })}
            title="Zoom in"
            aria-label="Zoom in"
            className="st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] text-[#452637] hover:bg-[#FFE5E5] hover:text-[#B83F59] active:scale-95 cursor-pointer transition-all"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut({ duration: reducedMotion ? 0 : 240 })}
            title="Zoom out"
            aria-label="Zoom out"
            className="st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] text-[#452637] hover:bg-[#FFE5E5] hover:text-[#B83F59] active:scale-95 cursor-pointer transition-all"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <div className="my-0.5 h-px w-5 bg-[#E3A7AF]/70" />

          <button
            type="button"
            onClick={() =>
              mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: reducedMotion ? 0 : 360 })
            }
            title={`Reset North (${mapBearing}°)`}
            aria-label="Reset North"
            className="st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] hover:bg-[#FFE5E5] active:scale-95 cursor-pointer transition-all"
          >
            <AtlasCompassIcon bearing={mapBearing} active={Math.abs(mapBearing) > 1} />
          </button>

          <div className="my-0.5 h-px w-5 bg-[#E3A7AF]/70" />

          <button
            type="button"
            onClick={() => setLayersOpen((o) => !o)}
            title="Map intelligence layers"
            aria-label="Map intelligence layers"
            aria-expanded={layersOpen}
            className={`st-focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] active:scale-95 cursor-pointer transition-all ${
              layersOpen
                ? 'bg-[#B83F59] text-[#FFF7F7]'
                : 'text-[#452637] hover:bg-[#FFE5E5]'
            }`}
          >
            <AtlasLayersIcon active={layersOpen} />
          </button>
        </div>
      </div>

      {/* Satellite Error / Retry Notice Banner */}
      {mapMode === 'satellite' && satState.error && (
        <div className="pointer-events-auto absolute left-1/2 top-3 z-25 -translate-x-1/2 flex max-w-[min(440px,calc(100%-32px))] items-center gap-2 rounded-[11px] border border-[#FFB547] bg-[#FFF7E6] px-3 py-1.5 text-[11.5px] text-[#92400E] shadow-lg">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
          <span className="truncate">{satState.error}</span>
          <button
            type="button"
            onClick={() => setSatState((p) => ({ ...p, retrySeq: p.retrySeq + 1 }))}
            className="inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-[#FFB547] px-2 py-0.5 text-[11px] font-bold text-[#452637] cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Compact Contextual 4-Tier Safety Legend (Shown cleanly only when helpful & never colliding with Comparison Tray) */}
      {showContextualLegend && (
        <div className="pointer-events-auto absolute bottom-4 left-[76px] z-15 hidden lg:flex items-center gap-3 rounded-[11px] border border-[#E3A7AF] bg-[#FFF5F2]/96 px-3 py-1.5 text-[11px] font-medium text-[#452637] shadow-[0_8px_22px_rgba(69,38,55,0.14)]">
          {[
            { key: 'PRIORITY_REVIEW', label: 'Priority' },
            { key: 'VERIFY_FIRST', label: 'Verify' },
            { key: 'MONITOR', label: 'Monitor' },
            { key: 'CANNOT_ASSESS', label: 'Unassessed' },
          ].map((item) => (
            <span key={item.key} className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: SAFETY_TIER_COLORS[item.key] }}
              />
              <span>{item.label}</span>
            </span>
          ))}
          {mapMode === 'satellite' && satState.status === 'loading' && (
            <>
              <span className="h-3 w-px bg-[#E3A7AF]" aria-hidden="true" />
              <span className="inline-flex items-center gap-1 text-[10.5px] text-[#6E4458] whitespace-nowrap">
                <Loader2 className="h-3 w-3 animate-spin text-[#B83F59]" />
                <span>Satellite…</span>
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
