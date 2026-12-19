import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { motion, AnimatePresence } from 'motion/react';
import { getHighlightedRiskColor } from '../../utils/segmentHighlightColor.js';
import {
  GraduationCap,
  Cross,
  GitFork,
  Bus,
  Footprints,
  CornerUpRight,
  Map as MapIcon,
  Satellite,
  Plus,
  Minus,
  Compass,
  Scan,
  Globe2,
  Layers,
  AlertTriangle,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { DECISION_META, getSegmentColour } from '../../adapters/previewDataAdapter.js';
import {
  TAMIL_NADU_VIEW,
  computeCombinedBounds,
} from '../../adapters/exploreNetworkAdapter.js';
import {
  STREET_STYLE_URL,
  resolveActiveSatelliteProvider,
} from '../../adapters/tileTextureLoader.js';
import { MOTION_DURATION, MOTION_EASE, TOOLTIP_VARIANTS } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { useAppStore } from '../../store/useAppStore.js';
import ExploreLayersMenu from './ExploreLayersMenu.jsx';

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
    if (id.startsWith('st-exp-')) return;
    try {
      if (layer.type === 'background') {
        map.setPaintProperty(id, 'background-color', satelliteActive ? '#031C24' : '#F3F6F4');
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

function PoiVectorIcon({ type }) {
  const cls = 'h-3 w-3 shrink-0';
  if (type === 'school') return <GraduationCap className={`${cls} text-[#FFB547]`} />;
  if (type === 'hospital') return <Cross className={`${cls} text-[#FF4D61]`} />;
  if (type === 'junction') return <GitFork className={`${cls} text-[#35DFC0]`} />;
  if (type === 'bus_stop') return <Bus className={`${cls} text-[#5294FF]`} />;
  if (type === 'sharp_curve') return <CornerUpRight className={`${cls} text-[#FFB547]`} />;
  return <Footprints className={`${cls} text-[#CFE0E4]`} />;
}

function isPoiLayerEnabled(poiType, layers) {
  if (poiType === 'school') return layers.schools;
  if (poiType === 'hospital') return layers.hospitals;
  if (poiType === 'junction') return layers.junctions;
  if (poiType === 'pedestrian') return layers.pedestrianCrossings;
  if (poiType === 'bus_stop') return layers.busStops;
  return false;
}

function isSegmentDecisionVisible(decision, layers) {
  if (decision === 'PRIORITY_REVIEW') return layers.priorityReview;
  if (decision === 'VERIFY_FIRST') return layers.verifyFirst;
  if (decision === 'MONITOR') return layers.monitor;
  if (decision === 'CANNOT_ASSESS') return layers.unassessed;
  return true;
}

/**
 * SpeedTwin Explore Interactive Tamil Nadu Map
 *
 * Persistent MapLibre GL JS engine supporting network-level discovery,
 * zoom-dependent progressive disclosure, feature-state hover highlighting,
 * signature corridor illumination, and verified Street/Satellite switching.
 */
export default function ExploreMap({
  corridors,
  filteredCorridors,
  cameraRequest,
  onSelectCorridor,
  onClearFocus,
}) {
  const wrapperRef = useRef(null);
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const styleReadyRef = useRef(false);
  const mountedSatTemplateRef = useRef(null);
  const satTileCountRef = useRef(0);
  const satTimeoutRef = useRef(null);
  const prevHoverNumRef = useRef(null);
  const entranceRafRef = useRef(null);
  const selectTraceRafRef = useRef(null);
  const didInitialEntranceRef = useRef(false);

  const reducedMotion = useReducedMotionPref();
  const mapMode = useAppStore((s) => s.explore.mapMode);
  const setMapMode = useAppStore((s) => s.setExploreMapMode);
  const selectedCorridorId = useAppStore((s) => s.explore.selectedCorridorId);
  const hoveredCorridorId = useAppStore((s) => s.explore.hoveredCorridorId);
  const setHoveredCorridor = useAppStore((s) => s.setExploreHoveredCorridor);
  const focusedFeature = useAppStore((s) => s.explore.focusedFeature);
  const layers = useAppStore((s) => s.explore.layers);
  const filters = useAppStore((s) => s.explore.filters);
  const savedCamera = useAppStore((s) => s.explore.savedCamera);
  const setSavedCamera = useAppStore((s) => s.setExploreSavedCamera);
  const sidebarOpen = useAppStore((s) => s.explore.sidebarOpen);

  const [mapZoom, setMapZoom] = useState(savedCamera?.zoom || TAMIL_NADU_VIEW.zoom);
  const [mapBearing, setMapBearing] = useState(savedCamera?.bearing || 0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [styleReadySeq, setStyleReadySeq] = useState(0);
  const [entranceDone, setEntranceDone] = useState(false);
  const [screenItems, setScreenItems] = useState([]);
  const [focusOverlay, setFocusOverlay] = useState(null);
  const [mapError, setMapError] = useState(null);
  const [satState, setSatState] = useState({
    status: 'idle',
    provider: null,
    error: null,
    notice: null,
    retrySeq: 0,
  });

  // Stable numeric ID lookup per corridor for zero-rebuild feature-state hover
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

  const stateRef = useRef({});
  stateRef.current = {
    corridors,
    filteredCorridors,
    filteredIdSet,
    selectedCorridorId,
    selectedCorridor,
    hoveredCorridorId,
    focusedFeature,
    layers,
    filters,
    mapMode,
    corridorNumIdMap,
    sidebarOpen,
  };

  // --- GEOJSON BUILDERS (Never rebuilt on hover!) ---
  const buildCorridorsOverviewGeoJson = useCallback(() => {
    const st = stateRef.current;
    return {
      type: 'FeatureCollection',
      features: st.corridors.map((c) => {
        const numId = st.corridorNumIdMap.get(c.id) || 1;
        const isFilteredIn = st.filteredIdSet.has(c.id);
        const isSelected = st.selectedCorridorId === c.id;
        return {
          type: 'Feature',
          id: numId,
          properties: {
            corridorId: c.id,
            code: c.code,
            name: c.name,
            highwayClass: c.highwayClass,
            isFilteredIn,
            isSelected,
            accentColor: c.highwayClass === 'NH' ? '#35E5AA' : '#4BA8FF',
            hoverAccentColor: getHighlightedRiskColor(c.highwayClass === 'NH' ? '#35E5AA' : '#4BA8FF'),
          },
          geometry: c.corridorLine.geometry,
        };
      }),
    };
  }, []);

  const buildAllSegmentsGeoJson = useCallback(() => {
    const st = stateRef.current;
    const features = [];
    const preset = st.filters?.ruralPreset || 'all';

    st.corridors.forEach((c) => {
      const isFilteredIn = st.filteredIdSet.has(c.id);
      if (!isFilteredIn && st.selectedCorridorId !== c.id) return;
      const isOtherDimmed = Boolean(st.selectedCorridorId && st.selectedCorridorId !== c.id);

      c.segments.forEach((seg) => {
        if (!isSegmentDecisionVisible(seg.decision, st.layers)) return;

        let matchesRuralPreset = true;
        if (preset === 'school_frontages') matchesRuralPreset = seg.ruralTags.schoolFrontage;
        else if (preset === 'village_approaches') matchesRuralPreset = seg.ruralTags.villageApproach;
        else if (preset === 'uncontrolled_junctions') {
          matchesRuralPreset = seg.ruralTags.uncontrolledJunction;
        } else if (preset === 'pedestrian_zones') matchesRuralPreset = seg.ruralTags.pedestrianZone;
        else if (preset === 'sharp_bends') matchesRuralPreset = seg.ruralTags.sharpBend;
        else if (preset === 'benchmark_exceedances') {
          matchesRuralPreset = seg.ruralTags.benchmarkExceedance;
        } else if (preset === 'field_verification') {
          matchesRuralPreset = seg.ruralTags.fieldVerification;
        }

        const segBaseColor = getSegmentColour(seg, 'decision', false);
        features.push({
          type: 'Feature',
          properties: {
            id: seg.id,
            corridorId: c.id,
            segmentNumber: seg.segmentNumber,
            decision: seg.decision,
            color: segBaseColor,
            hoverColor: getHighlightedRiskColor(segBaseColor),
            isSelectedCorridor: st.selectedCorridorId === c.id,
            isOtherDimmed,
            isPresetMuted: preset !== 'all' && !matchesRuralPreset,
            isPresetHighlighted: preset !== 'all' && matchesRuralPreset,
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
    const features = [];
    st.corridors.forEach((c) => {
      if (!st.filteredIdSet.has(c.id) && st.selectedCorridorId !== c.id) return;
      c.safetyZones.forEach((z) => {
        if (!isSegmentDecisionVisible(z.severity, st.layers)) return;
        features.push({
          ...z.polygon,
          properties: {
            id: z.id,
            corridorId: c.id,
            color: DECISION_META[z.severity]?.color || '#FFB547',
            isSelectedCorridor: st.selectedCorridorId === c.id,
          },
        });
      });
    });
    return { type: 'FeatureCollection', features };
  }, []);

  const buildEndpointsGeoJson = useCallback(() => {
    const st = stateRef.current;
    const features = [];
    const targetCorridors = st.selectedCorridor
      ? [st.selectedCorridor]
      : st.filteredCorridors;

    targetCorridors.forEach((c) => {
      features.push(
        {
          type: 'Feature',
          properties: {
            corridorId: c.id,
            label: c.startLabel,
            kind: 'start',
            color: '#35DFC0',
          },
          geometry: { type: 'Point', coordinates: c.startCoord },
        },
        {
          type: 'Feature',
          properties: {
            corridorId: c.id,
            label: c.endLabel,
            kind: 'end',
            color: '#4BA8FF',
          },
          geometry: { type: 'Point', coordinates: c.endCoord },
        }
      );
    });
    return { type: 'FeatureCollection', features };
  }, []);

  // --- INTELLIGENT ZOOM-DEPENDENT COLLISION-FREE SCREEN PROJECTION ---
  const recomputeOverlays = useCallback(() => {
    const map = mapRef.current;
    const st = stateRef.current;
    if (!map) return;

    const canvas = map.getCanvas();
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const zoom = map.getZoom();

    // 1. Focus feature overlay (search selection or rural hotspot)
    if (st.focusedFeature?.coords) {
      const fpt = map.project(st.focusedFeature.coords);
      if (fpt.x >= -20 && fpt.x <= w + 20 && fpt.y >= -20 && fpt.y <= h + 20) {
        setFocusOverlay({
          x: fpt.x,
          y: fpt.y,
          feature: st.focusedFeature,
        });
      } else {
        setFocusOverlay(null);
      }
    } else {
      setFocusOverlay(null);
    }

    const candidates = [];
    const visibleCorridors = st.filteredCorridors;

    // Tier 1 & 2: State Level (< 9.2) & District Level (9.2 - 11.7) => Corridor Cluster Markers
    if (zoom < 11.8) {
      visibleCorridors.forEach((c) => {
        const pt = map.project(c.centerGps);
        const isSel = st.selectedCorridorId === c.id;
        const isHov = st.hoveredCorridorId === c.id;
        candidates.push({
          id: `cluster-${c.id}`,
          kind: 'corridor-cluster',
          priority: isSel ? 110 : isHov ? 105 : 95,
          corridor: c,
          detailed: zoom >= 8.6,
          x: pt.x,
          y: pt.y,
        });
      });
    } else {
      // Tier 3 & 4: Corridor Level (>= 11.8) & Close Zoom (>= 13.8)
      const activeCorridors = st.selectedCorridor ? [st.selectedCorridor] : visibleCorridors;

      activeCorridors.forEach((c) => {
        // Start & Destination markers cleanly visible when inspecting a corridor
        const startPt = map.project(c.startCoord);
        const endPt = map.project(c.endCoord);
        candidates.push(
          {
            id: `ep-start-${c.id}`,
            kind: 'endpoint',
            accent: '#35DFC0',
            text: `Start · ${c.startLabel}`,
            priority: 94,
            x: startPt.x,
            y: startPt.y,
          },
          {
            id: `ep-end-${c.id}`,
            kind: 'endpoint',
            accent: '#4BA8FF',
            text: `End · ${c.endLabel}`,
            priority: 94,
            x: endPt.x,
            y: endPt.y,
          }
        );

        // Infrastructure POIs (zoom-gated: schools/hospitals/junctions >= 11.8, crossings/bus >= 13.4)
        c.landmarks.forEach((lm) => {
          if (!isPoiLayerEnabled(lm.type, st.layers)) return;
          const isPrimaryPoi =
            lm.type === 'school' || lm.type === 'hospital' || lm.type === 'junction';
          if (!isPrimaryPoi && zoom < 13.2) return;

          const pt = map.project(lm.gpsPos);
          candidates.push({
            id: `poi-${lm.id}`,
            kind: 'poi',
            poiType: lm.type,
            corridorId: c.id,
            segmentNumber: lm.segmentNumber,
            text: lm.label,
            detail: lm.detail,
            priority: lm.type === 'school' || lm.type === 'hospital' ? 84 : isPrimaryPoi ? 76 : 64,
            showTextPreferred: zoom >= 13.5,
            x: pt.x,
            y: pt.y,
          });
        });

        // Sharp Curves derived from authentic OSM centerline geometry (shown >= 12.8)
        if (st.layers.sharpCurves && zoom >= 12.8) {
          c.segments
            .filter((s) => s.isSharpCurve)
            .slice(0, 8)
            .forEach((seg) => {
              const pt = map.project(seg.gpsMid);
              candidates.push({
                id: `curve-${seg.id}`,
                kind: 'poi',
                poiType: 'sharp_curve',
                corridorId: c.id,
                segmentNumber: seg.segmentNumber,
                text: `Curve ${seg.curvatureDeg}°`,
                detail: `${c.code} Seg ${seg.segmentNumber} · OSM centerline bend`,
                priority: 62,
                showTextPreferred: zoom >= 14.3,
                x: pt.x,
                y: pt.y,
              });
            });
        }

        // Speed Intelligence Labels (Posted Limits / Preliminary Benchmarks — shown at close zoom >= 13.6)
        if ((st.layers.postedLimits || st.layers.preliminaryBenchmarks) && zoom >= 13.6) {
          const step = zoom >= 15 ? 3 : 6;
          c.segments.forEach((seg, idx) => {
            if (idx % step !== 0) return;
            const posted = st.layers.postedLimits ? seg.recordedPostedLimitKmh : null;
            const bench = st.layers.preliminaryBenchmarks ? seg.preliminaryBenchmarkKmh : null;
            if (posted === null && bench === null) return;
            const pt = map.project(seg.gpsMid);
            const parts = [];
            if (posted !== null) parts.push(`Limit ${posted}`);
            if (bench !== null) parts.push(`Bench ${bench}`);
            candidates.push({
              id: `speed-${seg.id}`,
              kind: 'speed-tag',
              corridorId: c.id,
              segmentId: seg.id,
              text: `${parts.join(' · ')} km/h`,
              exceedance: seg.isBenchmarkExceedance,
              priority: 58,
              x: pt.x,
              y: pt.y,
            });
          });
        }
      });
    }

    candidates.sort((a, b) => b.priority - a.priority);

    const accepted = [];
    const boxes = [];
    const pad = 8;

    for (const item of candidates) {
      if (item.x < 20 || item.x > w - 20 || item.y < 24 || item.y > h - 20) continue;

      let bw = 132;
      let bh = 28;
      if (item.kind === 'corridor-cluster') {
        bw = item.detailed ? 196 : 148;
        bh = item.detailed ? 48 : 34;
      } else if (item.kind === 'poi') {
        bw = item.showTextPreferred ? Math.min(180, item.text.length * 6.5 + 32) : 26;
        bh = 26;
      } else if (item.kind === 'speed-tag') {
        bw = Math.min(150, item.text.length * 6.2 + 20);
        bh = 22;
      } else if (item.kind === 'endpoint') {
        bw = Math.min(168, item.text.length * 6.5 + 24);
        bh = 24;
      }

      const box = {
        left: item.x - bw / 2 - pad,
        right: item.x + bw / 2 + pad,
        top: item.y - bh - 12 - pad,
        bottom: item.y + pad,
      };

      const collides = boxes.some(
        (b) => !(box.right < b.left || box.left > b.right || box.bottom < b.top || box.top > b.bottom)
      );

      if (collides) {
        if (item.kind === 'poi') {
          const iconBox = {
            left: item.x - 14,
            right: item.x + 14,
            top: item.y - 28,
            bottom: item.y + 4,
          };
          const iconCollides = boxes.some(
            (b) =>
              !(
                iconBox.right < b.left ||
                iconBox.left > b.right ||
                iconBox.bottom < b.top ||
                iconBox.top > b.bottom
              )
          );
          if (!iconCollides) {
            boxes.push(iconBox);
            accepted.push({ ...item, showText: false });
          }
        }
        continue;
      }

      boxes.push(box);
      accepted.push({
        ...item,
        showText: item.kind === 'poi' ? Boolean(item.showTextPreferred) : true,
      });
    }

    setScreenItems(accepted);
  }, []);

  // --- MOUNT VERIFIED SATELLITE LAYER ---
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

  // --- INJECT PERMANENT EXPLORE NETWORK LAYERS ---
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
            'fill-opacity': ['case', ['get', 'isSelectedCorridor'], 0.2, 0.11],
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
            'line-width': 1.8,
            'line-dasharray': [2, 2],
            'line-opacity': 0.85,
          },
        });
      }

      // 2. Network Corridor Overview Centerlines (visible from State zoom -> Corridor zoom)
      if (!map.getSource('st-exp-corridors')) {
        map.addSource('st-exp-corridors', {
          type: 'geojson',
          data: buildCorridorsOverviewGeoJson(),
        });
      }

      // State/District-level corridor ribbon (pure colour emphasis, zero casings/halos)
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
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                7.2,
                ['get', 'isSelected'],
                6.5,
                4.5,
              ],
              10,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                10.0,
                ['get', 'isSelected'],
                9.0,
                6.2,
              ],
              12,
              [
                'case',
                ['boolean', ['feature-state', 'hover'], false],
                11.8,
                ['get', 'isSelected'],
                10.6,
                7.4,
              ],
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

      // 3. Segment-Level Risk Classification Stack (fades in smoothly from zoom 10.6 -> 11.8)
      if (!map.getSource('st-exp-segments')) {
        map.addSource('st-exp-segments', {
          type: 'geojson',
          data: buildAllSegmentsGeoJson(),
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
            'line-color': [
              'case',
              ['get', 'isSelectedCorridor'],
              ['get', 'hoverColor'],
              ['get', 'color'],
            ],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              10.5,
              ['case', ['get', 'isPresetHighlighted'], 8.0, ['get', 'isSelectedCorridor'], 7.2, 5.2],
              14,
              ['case', ['get', 'isPresetHighlighted'], 12.6, ['get', 'isSelectedCorridor'], 11.2, 8.0],
              17,
              ['case', ['get', 'isPresetHighlighted'], 18.0, ['get', 'isSelectedCorridor'], 16.2, 11.8],
            ],
            'line-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              10.4,
              0.2,
              11.6,
              [
                'case',
                ['get', 'isOtherDimmed'],
                0.28,
                ['get', 'isPresetMuted'],
                0.26,
                0.96,
              ],
            ],
            'line-width-transition': { duration: 170, delay: 0 },
            'line-opacity-transition': { duration: 170, delay: 0 },
          },
        });
      }

      // 5. Corridor Start / End Geographic Dots
      if (!map.getSource('st-exp-endpoints')) {
        map.addSource('st-exp-endpoints', {
          type: 'geojson',
          data: buildEndpointsGeoJson(),
        });
      }
      if (!map.getLayer('st-exp-endpoints-dots')) {
        map.addLayer({
          id: 'st-exp-endpoints-dots',
          type: 'circle',
          source: 'st-exp-endpoints',
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4.5, 11, 6.5, 15, 7.5],
            'circle-color': ['get', 'color'],
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2.2,
          },
        });
      }

      // 6. Generous Invisible Corridor Click/Hover Hit Target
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

      styleReadyRef.current = true;
    },
    [
      buildAllSegmentsGeoJson,
      buildCorridorsOverviewGeoJson,
      buildEndpointsGeoJson,
      buildSafetyZonesGeoJson,
    ]
  );

  // --- INITIALIZE PERSISTENT MAPLIBRE ENGINE ---
  useEffect(() => {
    if (!mapContainerRef.current) return undefined;

    const initCam = savedCamera || TAMIL_NADU_VIEW;
    let map;
    try {
      map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: STREET_STYLE_URL,
        center: initCam.center,
        zoom: initCam.zoom,
        bearing: initCam.bearing || 0,
        pitch: initCam.pitch || 0,
        minZoom: 5.5,
        maxZoom: 18.8,
        maxPitch: 55,
        dragRotate: true,
        attributionControl: true,
        antialias: true,
      });
    } catch (err) {
      setMapError(err?.message || 'Unable to initialise WebGL MapLibre engine.');
      return undefined;
    }

    mapRef.current = map;

    const handleStyleLoad = () => {
      mountedSatTemplateRef.current = null;
      ensureExploreLayers(map);
      setStyleReadySeq((n) => n + 1);
      recomputeOverlays();

      // Cinematic first entrance into Tamil Nadu corridors (skipped if returning with savedCamera)
      if (!didInitialEntranceRef.current) {
        didInitialEntranceRef.current = true;
        if (!savedCamera && stateRef.current.corridors.length > 0) {
          const bounds = computeCombinedBounds(stateRef.current.corridors);
          if (!reducedMotion) {
            map.fitBounds(bounds, {
              padding: { top: 88, bottom: 96, left: 90, right: 90 },
              maxZoom: 9.2,
              duration: MOTION_DURATION.geoExploreMs,
              easing: (t) => 1 - Math.pow(1 - t, 3),
            });
          } else {
            map.fitBounds(bounds, {
              padding: { top: 88, bottom: 96, left: 90, right: 90 },
              maxZoom: 9.2,
              duration: 0,
            });
          }
        }
        setEntranceDone(true);
      }
    };

    map.on('style.load', handleStyleLoad);

    let usedFallback = false;
    map.on('error', (e) => {
      const msg = String(e?.error?.message || '');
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
        return;
      }
      if (!usedFallback && !styleReadyRef.current && msg.includes('openfreemap')) {
        usedFallback = true;
        map.setStyle(buildFallbackStreetStyle());
      }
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
      setMapZoom(Number(map.getZoom().toFixed(2)));
      setMapBearing(Math.round(map.getBearing()));
      recomputeOverlays();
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

    // Map hover & click on assessed corridors
    map.on('mousemove', 'st-exp-corridors-hit', (e) => {
      map.getCanvas().style.cursor = 'pointer';
      const cid = e.features?.[0]?.properties?.corridorId;
      if (cid && cid !== stateRef.current.hoveredCorridorId) {
        setHoveredCorridor(cid);
      }
    });
    map.on('mouseleave', 'st-exp-corridors-hit', () => {
      map.getCanvas().style.cursor = '';
      if (stateRef.current.hoveredCorridorId) {
        setHoveredCorridor(null);
      }
    });
    map.on('click', (e) => {
      if (!map.getLayer('st-exp-corridors-hit')) return;
      const hits = map.queryRenderedFeatures(e.point, { layers: ['st-exp-corridors-hit'] });
      if (hits.length > 0) {
        const cid = hits[0].properties?.corridorId;
        if (cid) {
          onSelectCorridor(cid);
          return;
        }
      }
      if (stateRef.current.selectedCorridorId || stateRef.current.focusedFeature) {
        onClearFocus();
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
          recomputeOverlays();
        } catch {
          // Ignore resize on destroyed instance
        }
      });
    });
    if (wrapperRef.current) ro.observe(wrapperRef.current);

    return () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (satTimeoutRef.current) clearTimeout(satTimeoutRef.current);
      if (entranceRafRef.current) cancelAnimationFrame(entranceRafRef.current);
      if (selectTraceRafRef.current) cancelAnimationFrame(selectTraceRafRef.current);
      ro.disconnect();
      styleReadyRef.current = false;
      map.remove();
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
    const probeCoord = selectedCorridor?.centerGps || corridors[0]?.centerGps || [79.558, 11.926];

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
  }, [mapMode, satState.retrySeq, corridors, selectedCorridor, mountSatelliteLayer]);

  // --- SYNC DATA SOURCES WHEN FILTERS / LAYERS / SELECTION CHANGE (NOT on hover!) ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    map.getSource('st-exp-corridors')?.setData(buildCorridorsOverviewGeoJson());
    map.getSource('st-exp-segments')?.setData(buildAllSegmentsGeoJson());
    map.getSource('st-exp-safety-zones')?.setData(buildSafetyZonesGeoJson());
    map.getSource('st-exp-endpoints')?.setData(buildEndpointsGeoJson());
    recomputeOverlays();
  }, [
    corridors,
    filteredCorridors,
    selectedCorridorId,
    layers,
    filters,
    focusedFeature,
    styleReadySeq,
    buildCorridorsOverviewGeoJson,
    buildAllSegmentsGeoJson,
    buildSafetyZonesGeoJson,
    buildEndpointsGeoJson,
    recomputeOverlays,
  ]);

  // --- LIGHTWEIGHT FEATURE-STATE HOVER HIGHLIGHTING (Zero GeoJSON Rebuilds!) ---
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

    // Gently dim unrelated corridors during hover or selection purely on the ribbon layer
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
          hasSel || hasHover ? 0.42 : 0.96,
        ],
        12.0,
        0,
      ]);
    }
    recomputeOverlays();
  }, [hoveredCorridorId, selectedCorridorId, corridorNumIdMap, styleReadySeq, recomputeOverlays]);

  // --- CAMERA COMMAND DISPATCHER (Always cancels previous camera animations cleanly) ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameraRequest?.seq) return;

    map.stop();
    const dur = reducedMotion ? 0 : cameraRequest.durationMs || MOTION_DURATION.geoFocusMs;
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    if (cameraRequest.type === 'fitAvailable') {
      const target = filteredCorridors.length ? filteredCorridors : corridors;
      const bounds = computeCombinedBounds(target);
      map.fitBounds(bounds, {
        padding: { top: 88, bottom: 92, left: 76, right: 76 },
        maxZoom: 12.6,
        bearing: 0,
        pitch: 0,
        duration: dur,
        easing: easeOutCubic,
      });
    } else if (cameraRequest.type === 'fitTamilNadu') {
      map.flyTo({
        center: TAMIL_NADU_VIEW.center,
        zoom: TAMIL_NADU_VIEW.zoom,
        bearing: 0,
        pitch: 0,
        duration: dur,
        easing: easeOutCubic,
      });
    } else if (cameraRequest.type === 'fitCorridor' && cameraRequest.bbox) {
      map.fitBounds(cameraRequest.bbox, {
        padding: { top: 82, bottom: 94, left: 72, right: 72 },
        maxZoom: 13.8,
        duration: dur,
        easing: easeOutCubic,
      });
    } else if (cameraRequest.type === 'flyToPoint' && cameraRequest.coords) {
      map.flyTo({
        center: cameraRequest.coords,
        zoom: cameraRequest.zoom || 15.2,
        duration: dur,
        easing: easeOutCubic,
      });
    }
  }, [cameraRequest, corridors, filteredCorridors, reducedMotion]);

  const zoomTierLabel =
    mapZoom < 8.6
      ? 'State view'
      : mapZoom < 11.8
        ? 'District view'
        : mapZoom < 13.8
          ? 'Corridor view'
          : 'Infrastructure view';

  if (mapError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#031C24] p-6">
        <div className="max-w-md rounded-2xl border border-[#FF4D61]/30 bg-[#082C35] p-6 text-center">
          <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-[#FF4D61]" />
          <div className="font-display text-sm font-bold text-[#F4F8FA]">
            WebGL Map Engine Unavailable
          </div>
          <p className="mt-1.5 text-xs text-[#A3B9BE]">{mapError}</p>
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className="relative h-full w-full overflow-hidden bg-[#031C24]">
      {/* Persistent MapLibre GL JS Canvas */}
      <div ref={mapContainerRef} className="h-full w-full" />

      {/* Collision-Free Zoom-Dependent Overlays */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
        {screenItems.map((item) => {
          if (item.kind === 'corridor-cluster') {
            const c = item.corridor;
            const isSel = selectedCorridorId === c.id;
            const isHov = hoveredCorridorId === c.id;
            return (
              <div
                key={item.id}
                style={{ left: `${item.x}px`, top: `${item.y}px` }}
                className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-full flex flex-col items-center transition-opacity duration-300 ${
                  entranceDone ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <button
                  type="button"
                  onMouseEnter={() => setHoveredCorridor(c.id)}
                  onMouseLeave={() => setHoveredCorridor(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCorridor(c.id);
                  }}
                  className={`st-interactive st-focus-ring rounded-xl border px-2.5 py-1.5 text-left backdrop-blur-md cursor-pointer transition-all duration-150 ${
                    isSel || isHov
                      ? 'border-[#5DF2BC] bg-[#04232D]/96 shadow-[0_10px_28px_rgba(3,20,28,0.52)] scale-[1.03]'
                      : 'border-white/22 bg-[#041E27]/92 shadow-lg hover:border-[#35DFC0]/80'
                  }`}
                >
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: c.highwayClass === 'NH' ? '#35E5AA' : '#4BA8FF',
                      }}
                    />
                    <span className="font-display text-xs font-extrabold text-[#F4F8FA]">
                      {c.code}
                    </span>
                    <span className="text-[11px] font-medium text-[#C5D8DD] tabular-nums">
                      {c.lengthKm} km
                    </span>
                    {c.metrics.priorityCount > 0 && (
                      <span className="text-[10px] font-semibold text-[#FF8A98] tabular-nums">
                        · {c.metrics.priorityCount} priority
                      </span>
                    )}
                  </div>
                  {item.detailed && (
                    <div className="mt-0.5 text-[10px] text-[#9EB5BC] whitespace-nowrap">
                      {c.startLabel} → {c.endLabel} · {c.district}
                    </div>
                  )}
                </button>
                <div className="h-3 w-px bg-[#041E27]/75" />
                <div className="h-2 w-2 -mt-1 rounded-full border-2 border-white bg-[#35E5AA] shadow" />
              </div>
            );
          }

          if (item.kind === 'endpoint') {
            return (
              <div
                key={item.id}
                style={{ left: `${item.x}px`, top: `${item.y}px` }}
                className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
              >
                <div className="flex items-center gap-1.5 rounded-md border border-white/20 bg-[#031C24]/92 px-2 py-0.5 text-[11px] font-semibold text-[#F4F8FA] shadow-md whitespace-nowrap">
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.accent }}
                  />
                  <span>{item.text}</span>
                </div>
                <div className="h-3 w-px bg-[#031C24]/65" />
              </div>
            );
          }

          if (item.kind === 'speed-tag') {
            return (
              <div
                key={item.id}
                style={{ left: `${item.x}px`, top: `${item.y}px` }}
                className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
              >
                <div
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums whitespace-nowrap shadow ${
                    item.exceedance
                      ? 'border-[#FF4D61]/60 bg-[#2A1016]/94 text-[#FFB3BC]'
                      : 'border-white/20 bg-[#041E27]/92 text-[#D6E6EA]'
                  }`}
                >
                  {item.text}
                </div>
                <div className="h-2 w-px bg-[#041E27]/60" />
              </div>
            );
          }

          // Infrastructure POI / OSM Sharp Curve Marker
          return (
            <div
              key={item.id}
              style={{ left: `${item.x}px`, top: `${item.y}px` }}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
            >
              <button
                type="button"
                title={`${item.text} — ${item.detail}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (item.corridorId) onSelectCorridor(item.corridorId);
                }}
                className="st-interactive flex items-center gap-1 rounded-md border border-white/22 bg-[#031C24]/94 px-1.5 py-0.5 text-[11px] font-medium text-[#F4F8FA] shadow-md hover:border-[#35DFC0] cursor-pointer whitespace-nowrap"
              >
                <PoiVectorIcon type={item.poiType} />
                {item.showText && <span>{item.text}</span>}
              </button>
              <div className="h-2.5 w-px bg-[#031C24]/55" />
            </div>
          );
        })}

        {/* Highlighted Search / Rural Hotspot Geographical Focus Callout */}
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
                className="max-w-[260px] rounded-xl border border-[#5DF2BC]/70 bg-[#031C24]/96 px-3 py-2 text-[#F4F8FA] shadow-2xl backdrop-blur-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display text-xs font-bold text-white truncate">
                      {focusOverlay.feature.title}
                    </div>
                    {focusOverlay.feature.subtitle && (
                      <div className="mt-0.5 text-[10px] text-[#A8C0C6] truncate">
                        {focusOverlay.feature.subtitle}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClearFocus}
                    aria-label="Clear focused location"
                    className="rounded p-0.5 text-[#8FA8AE] hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </motion.div>
              <div className="h-3.5 w-px bg-[#5DF2BC]" />
              <div className="relative flex h-4 w-4 -mt-1.5 items-center justify-center">
                <span className="h-3.5 w-3.5 rounded-full bg-[#5DF2BC]/30 ring-2 ring-[#5DF2BC]" />
                <span className="absolute h-1.5 w-1.5 rounded-full bg-white" />
              </div>
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* Top-Right Floating Map Controls + Layers Popover */}
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, x: 14 }}
        animate={{ opacity: 1, x: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.36, delay: 0.16, ease: MOTION_EASE.out }}
        className="pointer-events-auto absolute right-3 top-3 z-20 flex flex-col items-end gap-2"
      >
        {/* Street Map / Satellite Switcher */}
        <div className="flex items-center gap-0.5 rounded-xl border border-white/16 bg-[#031B23]/94 p-1 shadow-[0_10px_28px_rgba(2,14,20,0.48)] backdrop-blur-md">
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
                onClick={() => setMapMode(m.id)}
                className={`st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0C3643] text-[#5DF2BC] ring-1 ring-[#5DF2BC]/35'
                    : 'text-[#B2C6CC] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Vertical Map Tools Rail */}
        <div
          role="toolbar"
          aria-label="Explore geographical map controls"
          className="flex flex-col items-center gap-0.5 rounded-2xl border border-white/16 bg-[#031B23]/92 p-1 shadow-[0_12px_30px_rgba(2,14,20,0.5)] backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn({ duration: reducedMotion ? 0 : 260 })}
            title="Zoom in"
            aria-label="Zoom in"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-[#DCE9ED] hover:bg-[#0E3F4B] hover:text-[#5DF2BC] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut({ duration: reducedMotion ? 0 : 260 })}
            title="Zoom out"
            aria-label="Zoom out"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-[#DCE9ED] hover:bg-[#0E3F4B] hover:text-[#5DF2BC] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <div className="my-0.5 h-px w-5 bg-white/12" />

          <button
            type="button"
            onClick={() =>
              mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: reducedMotion ? 0 : 380 })
            }
            title={`Reset orientation to North (${mapBearing}°)`}
            aria-label="Reset North"
            className={`st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[#0E3F4B] hover:text-[#5DF2BC] cursor-pointer ${
              Math.abs(mapBearing) > 1 ? 'text-[#5DF2BC]' : 'text-[#DCE9ED]'
            }`}
          >
            <Compass
              className="h-3.5 w-3.5 transition-transform duration-150"
              style={{ transform: `rotate(${-mapBearing}deg)` }}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              const map = mapRef.current;
              if (!map) return;
              map.stop();
              const target = filteredCorridors.length ? filteredCorridors : corridors;
              map.fitBounds(computeCombinedBounds(target), {
                padding: { top: 88, bottom: 92, left: 76, right: 76 },
                maxZoom: 12.6,
                duration: reducedMotion ? 0 : 720,
              });
            }}
            title="Fit available assessed corridors"
            aria-label="Fit available corridors"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-[#DCE9ED] hover:bg-[#0E3F4B] hover:text-[#5DF2BC] cursor-pointer"
          >
            <Scan className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              const map = mapRef.current;
              if (!map) return;
              map.stop();
              map.flyTo({
                center: TAMIL_NADU_VIEW.center,
                zoom: TAMIL_NADU_VIEW.zoom,
                bearing: 0,
                pitch: 0,
                duration: reducedMotion ? 0 : 740,
              });
            }}
            title="Tamil Nadu state view"
            aria-label="Tamil Nadu state view"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-[#DCE9ED] hover:bg-[#0E3F4B] hover:text-[#5DF2BC] cursor-pointer"
          >
            <Globe2 className="h-3.5 w-3.5" />
          </button>

          <div className="my-0.5 h-px w-5 bg-white/12" />

          <button
            type="button"
            onClick={() => setLayersOpen((o) => !o)}
            title="Geographical intelligence layers"
            aria-label="Geographical intelligence layers"
            aria-expanded={layersOpen}
            className={`st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${
              layersOpen
                ? 'bg-[#35DFC0]/20 text-[#5DF2BC] ring-1 ring-[#5DF2BC]/35'
                : 'text-[#DCE9ED] hover:bg-[#0E3F4B] hover:text-[#5DF2BC]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Floating Geographical Intelligence Layers Popover */}
        <ExploreLayersMenu open={layersOpen} onClose={() => setLayersOpen(false)} />
      </motion.div>

      {/* Satellite Error / Notice Banner */}
      {mapMode === 'satellite' && satState.error && (
        <div className="pointer-events-auto absolute left-1/2 top-3 z-20 -translate-x-1/2 flex max-w-[min(460px,calc(100%-32px))] items-center gap-2 rounded-xl border border-[#FFB547]/50 bg-[#1F170B]/96 px-3 py-1.5 text-xs text-[#FFD89A] shadow-xl">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FFB547]" />
          <span className="truncate">{satState.error}</span>
          <button
            type="button"
            onClick={() => setSatState((p) => ({ ...p, retrySeq: p.retrySeq + 1 }))}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FFB547] px-2 py-0.5 text-[11px] font-bold text-[#1F170B] cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Compact Bottom-Left Map Legend & Scale Tier Indicator */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-10 hidden sm:flex items-center gap-3 rounded-xl border border-white/14 bg-[#031B23]/92 px-3 py-1.5 text-[11px] text-[#DCE9ED] shadow-lg backdrop-blur-md">
        <span className="font-medium text-[#5DF2BC] tabular-nums whitespace-nowrap">
          {zoomTierLabel} · Z{mapZoom.toFixed(1)}
        </span>
        <span className="h-3 w-px bg-white/14" aria-hidden="true" />
        <div className="flex items-center gap-2.5">
          {[
            { label: 'Priority', color: '#FF4D61' },
            { label: 'Verify first', color: '#FFB547' },
            { label: 'Monitor', color: '#35E5AA' },
            { label: 'Unassessed', color: '#A3AAB8' },
          ].map((item) => (
            <span key={item.label} className="flex items-center gap-1 whitespace-nowrap">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span>{item.label}</span>
            </span>
          ))}
        </div>
        {mapMode === 'satellite' && (
          <>
            <span className="h-3 w-px bg-white/14" aria-hidden="true" />
            <span className="inline-flex items-center gap-1 text-[10px] text-[#9EB5BC] whitespace-nowrap">
              {satState.status === 'loading' ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin text-[#35DFC0]" />
                  <span>Loading satellite...</span>
                </>
              ) : (
                <span>{satState.provider || 'Satellite'}</span>
              )}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
