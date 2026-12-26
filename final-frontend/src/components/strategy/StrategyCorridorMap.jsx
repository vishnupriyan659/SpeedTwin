import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import {
  Map as MapIcon,
  Satellite,
  Scan,
  Plus,
  Minus,
  Compass,
  Layers,
  Eye,
  AlertTriangle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import {
  CONCEPT_BY_ID,
  INTERVENTION_CATEGORY_MAP,
  formatINRCompact,
} from '../../adapters/strategyAdapter.js';
import {
  resolveActiveSatelliteProvider,
} from '../../adapters/tileTextureLoader.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { getHighlightedRiskColor } from '../../utils/segmentHighlightColor.js';
import { useAppStore } from '../../store/useAppStore.js';
import CategoryIcon from './CategoryIcon.jsx';
import CorridorSvgFallbackMap from '../shared/CorridorSvgFallbackMap.jsx';
import { FitSurveyButton, CloseInstrumentButton } from './StrategyControls.jsx';
import {
  buildOsmRasterStreetStyle,
  createSafeMapLibreInstance,
} from '../../utils/mapLifecycleManager.js';

function applyLightBasemapPolish(map, satelliteActive) {
  const layers = map.getStyle()?.layers || [];
  layers.forEach((layer) => {
    const id = layer.id || '';
    if (id.startsWith('st-str-')) return;
    try {
      if (layer.type === 'fill-extrusion') {
        map.setLayoutProperty(id, 'visibility', 'none');
        return;
      }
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
      // Ignore paint differences on external tiles
    }
  });
}

function findSatelliteInsertBeforeId(map) {
  const styleLayers = map.getStyle()?.layers || [];
  // Place satellite raster above all basemap polygons, roads, bridges, and buildings,
  // and cleanly below readable text labels and all Strategy corridor/intervention overlays.
  const firstTextLabel = styleLayers.find(
    (l) =>
      l.type === 'symbol' &&
      l.id &&
      !l.id.startsWith('st-str-') &&
      l.layout &&
      'text-field' in l.layout
  );
  if (firstTextLabel?.id) return firstTextLabel.id;
  const firstStrategyOverlay = styleLayers.find((l) => l.id && l.id.startsWith('st-str-'));
  return firstStrategyOverlay?.id;
}

export default function StrategyCorridorMap({
  strategyData,
  corridorDrafts = [],
  heightClass = 'h-full',
  title = 'Corridor Engineering Map',
  contextNote = 'Solid line: existing risk classification · Dashed overlay: proposed draft',
  isOpen = true,
  fitTriggerSeq = 0,
  onClose = null,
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
  const activeCorridorRef = useRef(null);

  const reducedMotion = useReducedMotionPref();
  const [mapReady, setMapReady] = useState(false);
  const [mapInitError, setMapInitError] = useState(null);
  const [styleReadySeq, setStyleReadySeq] = useState(0);
  const [satState, setSatState] = useState({
    status: 'idle', // 'idle' | 'loading' | 'loaded' | 'error'
    provider: null,
    attribution: null,
    notice: null,
    error: null,
    retrySeq: 0,
  });

  const selectedSegmentId = useAppStore((s) => s.strategy.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.strategy.hoveredSegmentId);
  const activePreviewConceptId = useAppStore((s) => s.strategy.activePreviewConceptId);
  const mapMode = useAppStore((s) => s.strategy.mapMode);
  const mapLayerView = useAppStore((s) => s.strategy.mapLayerView);
  const highlightedCategoryId = useAppStore((s) => s.strategy.highlightedCategoryId);
  const mapFocusSeq = useAppStore((s) => s.strategy.mapFocusSeq);
  const mapFocusTargetId = useAppStore((s) => s.strategy.mapFocusTargetId);

  const setStrategySelectedSegment = useAppStore((s) => s.setStrategySelectedSegment);
  const setStrategyHoveredSegment = useAppStore((s) => s.setStrategyHoveredSegment);
  const setStrategyMapMode = useAppStore((s) => s.setStrategyMapMode);
  const setStrategyMapLayerView = useAppStore((s) => s.setStrategyMapLayerView);

  const showProposals = mapLayerView === 'proposed';

  const stateRef = useRef({});
  stateRef.current = {
    mapMode,
    corridorId: strategyData?.corridor?.id || null,
    corridorCenter: strategyData?.corridor?.center || [79.65, 11.93],
  };

  // Map segmentId -> drafts on that segment
  const draftsBySegment = useMemo(() => {
    const map = new Map();
    corridorDrafts.forEach((d) => {
      const list = map.get(d.segmentId) || [];
      list.push(d);
      map.set(d.segmentId, list);
    });
    return map;
  }, [corridorDrafts]);

  const segmentsGeoJson = useMemo(() => {
    const idMap = new Map();
    const hasSelection = Boolean(selectedSegmentId);
    const features = (strategyData?.segments || []).map((seg, idx) => {
      const featureId = idx + 1;
      idMap.set(seg.id, featureId);
      const segDrafts = draftsBySegment.get(seg.id) || [];
      const matchesHighlightCat =
        !highlightedCategoryId || segDrafts.some((d) => d.categoryId === highlightedCategoryId);
      const dimmedBySelection = hasSelection && seg.id !== selectedSegmentId;
      const dimmedByCat = Boolean(highlightedCategoryId && !matchesHighlightCat);
      const baseRiskColor = DECISION_META[seg.decision]?.color || '#A3AAB8';
      return {
        type: 'Feature',
        id: featureId,
        properties: {
          segmentId: seg.id,
          segmentNumber: seg.segmentNumber,
          riskColor: baseRiskColor,
          hoverRiskColor: getHighlightedRiskColor(baseRiskColor),
          dimmed: dimmedBySelection || dimmedByCat ? 1 : 0,
        },
        geometry: {
          type: 'LineString',
          coordinates: seg.coordinates,
        },
      };
    });
    idToNumRef.current = idMap;
    return { type: 'FeatureCollection', features };
  }, [strategyData?.segments, selectedSegmentId, draftsBySegment, highlightedCategoryId]);

  // Dashed geographical overlay GeoJSON ONLY for drafted or currently previewed proposals
  const proposedLinesGeoJson = useMemo(() => {
    if (!showProposals) return { type: 'FeatureCollection', features: [] };
    const features = [];
    const previewConcept = activePreviewConceptId ? CONCEPT_BY_ID[activePreviewConceptId] : null;

    (strategyData?.segments || []).forEach((seg, idx) => {
      const segDrafts = draftsBySegment.get(seg.id) || [];
      const isPreviewTarget = Boolean(previewConcept && seg.id === selectedSegmentId);

      if (segDrafts.length === 0 && !isPreviewTarget) return;

      let chosenCategory = null;
      if (isPreviewTarget) {
        chosenCategory = INTERVENTION_CATEGORY_MAP[previewConcept.categoryId];
      } else if (highlightedCategoryId) {
        const matched = segDrafts.find((d) => d.categoryId === highlightedCategoryId);
        if (!matched) return;
        chosenCategory = INTERVENTION_CATEGORY_MAP[matched.categoryId];
      } else {
        chosenCategory = INTERVENTION_CATEGORY_MAP[segDrafts[segDrafts.length - 1].categoryId];
      }

      features.push({
        type: 'Feature',
        id: idx + 1,
        properties: {
          segmentId: seg.id,
          proposalColor: chosenCategory?.color || '#38BDF8',
          isPreview: isPreviewTarget ? 1 : 0,
        },
        geometry: {
          type: 'LineString',
          coordinates: seg.coordinates,
        },
      });
    });

    return { type: 'FeatureCollection', features };
  }, [
    showProposals,
    strategyData?.segments,
    draftsBySegment,
    activePreviewConceptId,
    selectedSegmentId,
    highlightedCategoryId,
  ]);

  // Distinct proposed-intervention point markers at segment midpoints
  const proposedMarkersGeoJson = useMemo(() => {
    if (!showProposals) return { type: 'FeatureCollection', features: [] };
    const features = [];
    const previewConcept = activePreviewConceptId ? CONCEPT_BY_ID[activePreviewConceptId] : null;

    (strategyData?.segments || []).forEach((seg, idx) => {
      const segDrafts = draftsBySegment.get(seg.id) || [];
      const isPreviewTarget = Boolean(previewConcept && seg.id === selectedSegmentId);
      if (segDrafts.length === 0 && !isPreviewTarget) return;
      if (!seg.gpsMid) return;

      let chosenCategory = null;
      let count = segDrafts.length;
      if (isPreviewTarget) {
        chosenCategory = INTERVENTION_CATEGORY_MAP[previewConcept.categoryId];
        count = Math.max(1, count);
      } else if (highlightedCategoryId) {
        const matched = segDrafts.find((d) => d.categoryId === highlightedCategoryId);
        if (!matched) return;
        chosenCategory = INTERVENTION_CATEGORY_MAP[matched.categoryId];
      } else {
        chosenCategory = INTERVENTION_CATEGORY_MAP[segDrafts[segDrafts.length - 1].categoryId];
      }

      features.push({
        type: 'Feature',
        id: idx + 1,
        properties: {
          segmentId: seg.id,
          segmentNumber: seg.segmentNumber,
          color: chosenCategory?.color || '#38BDF8',
          code: chosenCategory?.code || 'PLAN',
          count,
          isPreview: isPreviewTarget ? 1 : 0,
        },
        geometry: {
          type: 'Point',
          coordinates: seg.gpsMid,
        },
      });
    });

    return { type: 'FeatureCollection', features };
  }, [
    showProposals,
    strategyData?.segments,
    draftsBySegment,
    activePreviewConceptId,
    selectedSegmentId,
    highlightedCategoryId,
  ]);

  const landmarksGeoJson = useMemo(() => {
    const features = (strategyData?.landmarks || []).map((lm, idx) => ({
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
  }, [strategyData?.landmarks]);

  const fitCorridorBounds = useCallback(
    (animate = true) => {
      const map = mapRef.current;
      const bbox = strategyData?.corridor?.bbox;
      if (!map || !bbox) return;
      map.fitBounds(
        [
          [bbox[0], bbox[1]],
          [bbox[2], bbox[3]],
        ],
        {
          padding: { top: 48, right: 48, bottom: 48, left: 48 },
          duration: animate && !reducedMotion ? 620 : 0,
          maxZoom: 14.2,
        }
      );
    },
    [strategyData?.corridor?.bbox, reducedMotion]
  );

  const mountSatelliteLayer = useCallback((map, provider, visible, forceReload = false) => {
    if (!map || !provider?.tileUrlTemplate) return;

    const needsReplace =
      forceReload ||
      mountedSatTemplateRef.current !== provider.tileUrlTemplate ||
      !map.getSource('st-str-sat-src');

    if (needsReplace) {
      if (map.getLayer('st-str-sat-layer')) map.removeLayer('st-str-sat-layer');
      if (map.getSource('st-str-sat-src')) map.removeSource('st-str-sat-src');

      map.addSource('st-str-sat-src', {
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
          id: 'st-str-sat-layer',
          type: 'raster',
          source: 'st-str-sat-src',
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
    } else if (map.getLayer('st-str-sat-layer')) {
      map.setLayoutProperty('st-str-sat-layer', 'visibility', visible ? 'visible' : 'none');
    }
  }, []);

  const syncSourcesAndLayers = useCallback(
    (map) => {
      if (!map) return;

      // Always keep approved light Street Map until genuine satellite tiles load
      applyLightBasemapPolish(map, false);

      // Base existing corridor risk segments (preserved underneath proposals)
      if (!map.getSource('st-str-segments')) {
        map.addSource('st-str-segments', { type: 'geojson', data: segmentsGeoJson });
      } else {
        map.getSource('st-str-segments').setData(segmentsGeoJson);
      }

      if (!map.getLayer('st-str-risk-line')) {
        map.addLayer({
          id: 'st-str-risk-line',
          type: 'line',
          source: 'st-str-segments',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'case',
              ['boolean', ['feature-state', 'hovered'], false],
              ['get', 'hoverRiskColor'],
              ['boolean', ['feature-state', 'selected'], false],
              ['get', 'hoverRiskColor'],
              ['get', 'riskColor'],
            ],
            'line-width': [
              'case',
              ['boolean', ['feature-state', 'hovered'], false],
              8.2,
              ['boolean', ['feature-state', 'selected'], false],
              7.6,
              5.0,
            ],
            'line-opacity': ['case', ['==', ['get', 'dimmed'], 1], 0.36, 0.96],
            'line-width-transition': { duration: 170, delay: 0 },
            'line-opacity-transition': { duration: 170, delay: 0 },
            'line-color-transition': { duration: 170, delay: 0 },
          },
        });
      }

      // Dashed geographical overlay for Proposed Interventions (sits cleanly over risk line)
      if (!map.getSource('st-str-proposals')) {
        map.addSource('st-str-proposals', { type: 'geojson', data: proposedLinesGeoJson });
      } else {
        map.getSource('st-str-proposals').setData(proposedLinesGeoJson);
      }

      if (!map.getLayer('st-str-proposals-dash')) {
        map.addLayer({
          id: 'st-str-proposals-dash',
          type: 'line',
          source: 'st-str-proposals',
          layout: { 'line-cap': 'butt', 'line-join': 'round' },
          paint: {
            'line-color': ['get', 'proposalColor'],
            'line-width': 5.8,
            'line-opacity': 0.98,
            'line-dasharray': [2.2, 1.6],
          },
        });
      }

      // Existing infrastructure landmarks (revealed crisply on map)
      if (!map.getSource('st-str-landmarks')) {
        map.addSource('st-str-landmarks', { type: 'geojson', data: landmarksGeoJson });
      } else {
        map.getSource('st-str-landmarks').setData(landmarksGeoJson);
      }

      if (!map.getLayer('st-str-landmarks-dots')) {
        map.addLayer({
          id: 'st-str-landmarks-dots',
          type: 'circle',
          source: 'st-str-landmarks',
          paint: {
            'circle-radius': 4,
            'circle-color': [
              'match',
              ['get', 'type'],
              'school',
              '#FFB547',
              'hospital',
              '#FF4D61',
              'junction',
              '#35E5AA',
              '#38BDF8',
            ],
            'circle-stroke-color': '#031B23',
            'circle-stroke-width': 1.4,
          },
        });
      }

      // Proposed intervention circular markers with crisp halo
      if (!map.getSource('st-str-proposal-markers')) {
        map.addSource('st-str-proposal-markers', { type: 'geojson', data: proposedMarkersGeoJson });
      } else {
        map.getSource('st-str-proposal-markers').setData(proposedMarkersGeoJson);
      }

      if (!map.getLayer('st-str-proposal-markers-ring')) {
        map.addLayer({
          id: 'st-str-proposal-markers-ring',
          type: 'circle',
          source: 'st-str-proposal-markers',
          paint: {
            'circle-radius': ['case', ['==', ['get', 'isPreview'], 1], 11, 9],
            'circle-color': ['get', 'color'],
            'circle-opacity': 0.28,
            'circle-stroke-color': ['get', 'color'],
            'circle-stroke-width': 1.5,
          },
        });
      }

      if (!map.getLayer('st-str-proposal-markers-core')) {
        map.addLayer({
          id: 'st-str-proposal-markers-core',
          type: 'circle',
          source: 'st-str-proposal-markers',
          paint: {
            'circle-radius': 5.5,
            'circle-color': ['get', 'color'],
            'circle-stroke-color': '#031B23',
            'circle-stroke-width': 2,
          },
        });
      }

      styleReadyRef.current = true;
      setMapReady(true);
    },
    [segmentsGeoJson, proposedLinesGeoJson, proposedMarkersGeoJson, landmarksGeoJson]
  );

  // Initialize persistent MapLibre v5 WebGL1 instance with OSM raster street basemap & safe disposal
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return undefined;

    let didInitialFit = false;
    let resizeRaf = 0;
    let ro = null;

    const handle = createSafeMapLibreInstance({
      container: el,
      mapOptions: {
        style: buildOsmRasterStreetStyle(),
        center: strategyData?.corridor?.center || [79.65, 11.93],
        zoom: 12.2,
        minZoom: 5.5,
        maxZoom: 18.8,
        attributionControl: false,
        pitchWithRotate: false,
      },
      fallbackStyle: buildOsmRasterStreetStyle,
      onFatalError: (msg) => {
        setMapInitError(msg || 'WebGL is unavailable in this browser.');
        setMapReady(false);
      },
      onContextLost: () => {
        styleReadyRef.current = false;
      },
      onContextRestored: (map) => {
        try {
          if (map.isStyleLoaded?.()) syncSourcesAndLayers(map);
          map.resize();
        } catch {
          // Ignore restore error
        }
      },
      onCreated: (map) => {
        mapRef.current = map;
        setMapInitError(null);

        map.on('sourcedata', (e) => {
          if (e.sourceId !== 'st-str-sat-src') return;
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

        const handleHover = (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const canvasEl = map.getCanvas?.();
          if (canvasEl) canvasEl.classList.add('st-map-segment-hover');
          const segId = f.properties?.segmentId;
          if (segId) setStrategyHoveredSegment(segId);
        };

        const handleLeave = () => {
          const canvasEl = map.getCanvas?.();
          if (canvasEl) canvasEl.classList.remove('st-map-segment-hover');
          setStrategyHoveredSegment(null);
        };

        const handleClick = (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const segId = f.properties?.segmentId;
          if (segId) {
            setStrategySelectedSegment(segId, { focusMap: true });
          }
        };

        map.on('mousemove', 'st-str-risk-line', handleHover);
        map.on('mouseleave', 'st-str-risk-line', handleLeave);
        map.on('mousemove', 'st-str-proposal-markers-core', handleHover);
        map.on('mouseleave', 'st-str-proposal-markers-core', handleLeave);
        map.on('click', 'st-str-risk-line', handleClick);
        map.on('click', 'st-str-proposal-markers-core', handleClick);

        map.on('dragstart', () => {
          document.documentElement.classList.add('st-map-dragging');
        });
        map.on('dragend', () => {
          document.documentElement.classList.remove('st-map-dragging');
        });

        ro = new ResizeObserver(() => {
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
      },
      onStyleLoad: (map) => {
        mountedSatTemplateRef.current = null;
        satTileCountRef.current = 0;
        syncSourcesAndLayers(map);
        setStyleReadySeq((n) => n + 1);
        if (!didInitialFit) {
          didInitialFit = true;
          activeCorridorRef.current = stateRef.current.corridorId;
          fitCorridorBounds(false);
        }
      },
      onError: (map, e) => {
        if (e?.sourceId === 'st-str-sat-src') {
          if (satTileCountRef.current === 0 && stateRef.current.mapMode === 'satellite') {
            if (map.getLayer('st-str-sat-layer')) {
              map.setLayoutProperty('st-str-sat-layer', 'visibility', 'none');
            }
            applyLightBasemapPolish(map, false);
            setSatState((prev) => ({
              ...prev,
              status: 'error',
              error: 'Unable to load satellite imagery. Showing Street Map.',
            }));
          }
        }
      },
    });

    return () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (satTimeoutRef.current) {
        clearTimeout(satTimeoutRef.current);
        satTimeoutRef.current = null;
      }
      ro?.disconnect();
      document.documentElement.classList.remove('st-map-dragging');
      styleReadyRef.current = false;
      mountedSatTemplateRef.current = null;
      handle.cleanup();
      mapRef.current = null;
    };
    // Initialize map once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync live GeoJSON updates without re-mounting MapLibre
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    map.getSource('st-str-segments')?.setData(segmentsGeoJson);
    map.getSource('st-str-proposals')?.setData(proposedLinesGeoJson);
    map.getSource('st-str-proposal-markers')?.setData(proposedMarkersGeoJson);
    map.getSource('st-str-landmarks')?.setData(landmarksGeoJson);

    if (strategyData?.corridor?.id && activeCorridorRef.current !== strategyData.corridor.id) {
      activeCorridorRef.current = strategyData.corridor.id;
      prevHoverIdRef.current = null;
      prevSelectedIdRef.current = null;
      fitCorridorBounds(true);
    }
  }, [
    segmentsGeoJson,
    proposedLinesGeoJson,
    proposedMarkersGeoJson,
    landmarksGeoJson,
    strategyData?.corridor?.id,
    fitCorridorBounds,
  ]);

  // Resolve and toggle verified Satellite imagery asynchronously (reusing shared loader)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return undefined;

    if (mapMode !== 'satellite') {
      if (satTimeoutRef.current) {
        clearTimeout(satTimeoutRef.current);
        satTimeoutRef.current = null;
      }
      if (map.getLayer('st-str-sat-layer')) {
        map.setLayoutProperty('st-str-sat-layer', 'visibility', 'none');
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
        if (map.getLayer('st-str-sat-layer')) {
          map.setLayoutProperty('st-str-sat-layer', 'visibility', 'none');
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
          if (map.getLayer('st-str-sat-layer')) {
            map.setLayoutProperty('st-str-sat-layer', 'visibility', 'none');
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

  // Lightweight feature-state hover sync
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getSource('st-str-segments')) return;
    if (prevHoverIdRef.current !== null) {
      try {
        map.setFeatureState(
          { source: 'st-str-segments', id: prevHoverIdRef.current },
          { hovered: false }
        );
      } catch {
        // Ignore stale feature id
      }
    }
    const nextNum = hoveredSegmentId ? idToNumRef.current.get(hoveredSegmentId) ?? null : null;
    if (nextNum !== null) {
      try {
        map.setFeatureState({ source: 'st-str-segments', id: nextNum }, { hovered: true });
      } catch {
        // Ignore transient state
      }
    }
    prevHoverIdRef.current = nextNum;
  }, [hoveredSegmentId, segmentsGeoJson]);

  // Lightweight feature-state selection sync
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getSource('st-str-segments')) return;
    if (prevSelectedIdRef.current !== null) {
      try {
        map.setFeatureState(
          { source: 'st-str-segments', id: prevSelectedIdRef.current },
          { selected: false }
        );
      } catch {
        // Ignore stale feature id
      }
    }
    const nextNum = selectedSegmentId ? idToNumRef.current.get(selectedSegmentId) ?? null : null;
    if (nextNum !== null) {
      try {
        map.setFeatureState({ source: 'st-str-segments', id: nextNum }, { selected: true });
      } catch {
        // Ignore transient state
      }
    }
    prevSelectedIdRef.current = nextNum;
  }, [selectedSegmentId, segmentsGeoJson]);

  // Gently reduce prominence of unrelated segments during hover or selection
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getLayer('st-str-risk-line')) return;
    const hasHover = Boolean(hoveredSegmentId);
    map.setPaintProperty('st-str-risk-line', 'line-opacity', [
      'case',
      ['boolean', ['feature-state', 'hovered'], false],
      1,
      ['boolean', ['feature-state', 'selected'], false],
      1,
      ['==', ['get', 'dimmed'], 1],
      0.34,
      hasHover ? 0.48 : 0.96,
    ]);
  }, [hoveredSegmentId, selectedSegmentId, segmentsGeoJson]);

  // Controlled smooth camera focus (620ms) ONLY on deliberate selection / View Location
  useEffect(() => {
    if (!mapFocusSeq || !mapFocusTargetId) return;
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const seg = strategyData?.segments?.find((s) => s.id === mapFocusTargetId);
    if (!seg?.gpsMid) return;
    map.easeTo({
      center: seg.gpsMid,
      zoom: Math.max(map.getZoom(), 14.5),
      duration: reducedMotion ? 0 : 620,
      essential: true,
    });
  }, [mapFocusSeq, mapFocusTargetId, strategyData?.segments, reducedMotion]);

  // Resize MapLibre cleanly whenever the single persistent split-view pane opens
  useEffect(() => {
    if (!isOpen) return undefined;
    const map = mapRef.current;
    if (!map) return undefined;
    const t1 = setTimeout(() => {
      try {
        map.resize();
      } catch {
        // Ignore transient resize
      }
    }, 60);
    const t2 = setTimeout(() => {
      try {
        map.resize();
      } catch {
        // Ignore transient resize
      }
    }, 340);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isOpen]);

  // External Fit trigger from parent Strategy studio
  useEffect(() => {
    if (!fitTriggerSeq) return;
    fitCorridorBounds(true);
  }, [fitTriggerSeq, fitCorridorBounds]);

  const activeSegment = useMemo(() => {
    const targetId = hoveredSegmentId || selectedSegmentId;
    if (!targetId) return null;
    return strategyData?.segments?.find((s) => s.id === targetId) || null;
  }, [strategyData?.segments, hoveredSegmentId, selectedSegmentId]);

  const activeSegDrafts = activeSegment ? draftsBySegment.get(activeSegment.id) || [] : [];
  const previewConcept =
    activePreviewConceptId && activeSegment?.id === selectedSegmentId
      ? CONCEPT_BY_ID[activePreviewConceptId]
      : null;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[20px] border border-[#E3A7AF] bg-[#FFFDFB] shadow-[0_12px_32px_rgba(69,38,55,0.08)]">
      {/* Map Header Bar: Clean Engineering Controls + Existing/Proposed + Street/Satellite */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3A7AF]/75 bg-[#FFF5F2] px-3.5 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <h3 className="font-serif text-[15px] font-semibold text-[#452637] truncate">{title}</h3>
            <span className="font-mono text-[11px] text-[#6E4458] tabular-nums whitespace-nowrap">
              {strategyData?.corridor?.code} · {corridorDrafts.length} drafted
            </span>
          </div>
          <p className="truncate text-[10.5px] text-[#6E4458]">{contextNote}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <FitSurveyButton onClick={() => fitCorridorBounds(true)} label="Fit" />

          {/* Existing Conditions vs Proposed Interventions Switcher */}
          <div
            role="group"
            aria-label="Toggle existing conditions or proposed interventions"
            className="flex items-center gap-0.5 rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] p-0.5"
          >
            {[
              { id: 'existing', label: 'Existing', icon: Eye },
              { id: 'proposed', label: 'Proposed', icon: Layers },
            ].map((v) => {
              const Icon = v.icon;
              const active = mapLayerView === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setStrategyMapLayerView(v.id)}
                  className={`st-interactive st-focus-ring inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                    active ? 'bg-[#B83F59] text-[#FFFDFB]' : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>

          {/* Street / Satellite Switcher */}
          <div className="flex items-center gap-0.5 rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] p-0.5">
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
                  onClick={() => setStrategyMapMode(m.id)}
                  className={`st-interactive st-focus-ring inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                    active ? 'bg-[#452637] text-[#FFFDFB]' : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {onClose && <CloseInstrumentButton onClick={onClose} ariaLabel="Hide corridor map" />}
        </div>
      </div>

      {/* Geospatial Viewport */}
      <div className={`st-map-canvas-wrap relative flex-1 w-full ${heightClass} bg-[#EDF2F0]`}>
        {mapInitError ? (
          <CorridorSvgFallbackMap
            segments={(strategyData?.segments || []).map((seg) => {
              const segDrafts = draftsBySegment.get(seg.id) || [];
              const matchesHighlightCat =
                !highlightedCategoryId ||
                segDrafts.some((d) => d.categoryId === highlightedCategoryId);
              const dimmed =
                Boolean(selectedSegmentId && seg.id !== selectedSegmentId) ||
                Boolean(highlightedCategoryId && !matchesHighlightCat);
              return {
                id: seg.id,
                coordinates: seg.coordinates,
                color: DECISION_META[seg.decision]?.color || '#A3AAB8',
                dimmed,
              };
            })}
            proposedLines={proposedLinesGeoJson.features.map((f) => ({
              segmentId: f.properties?.segmentId,
              color: f.properties?.proposalColor,
              coordinates: f.geometry?.coordinates || [],
            }))}
            landmarks={strategyData?.landmarks || []}
            hoveredSegmentId={hoveredSegmentId}
            selectedSegmentId={selectedSegmentId}
            onHoverSegment={setStrategyHoveredSegment}
            onSelectSegment={(segId) => setStrategySelectedSegment(segId, { focusMap: true })}
          />
        ) : (
          <>
            <div ref={containerRef} className="h-full w-full" />
            {!mapReady && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#FCE5E4]/65 text-xs font-medium text-[#452637]">
                Initialising Strategy geospatial workspace…
              </div>
            )}
          </>
        )}

        {/* Floating Geographical Tooltip / Selection Card */}
        {activeSegment && (
          <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[290px] rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2.5 text-xs text-[#452637] shadow-[0_14px_34px_rgba(69,38,55,0.2)]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-serif text-sm font-semibold tabular-nums text-[#452637]">
                Segment {activeSegment.segmentNumber}
              </span>
              <span
                className="text-[10.5px] font-semibold"
                style={{ color: DECISION_META[activeSegment.decision]?.color }}
              >
                {DECISION_META[activeSegment.decision]?.label}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[#6E4458]">
              {activeSegment.roadContext} · {activeSegment.startKm.toFixed(2)}–
              {activeSegment.endKm.toFixed(2)} km
            </div>

            {previewConcept && showProposals && (
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-dashed border-[#0284C7]/60 bg-[#E0F2FE] px-2 py-1.5 text-[11px] text-[#0C4A6E]">
                <span style={{ color: previewConcept.categoryColor }}>
                  <CategoryIcon categoryId={previewConcept.categoryId} className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[9.5px] uppercase tracking-wider text-[#0284C7]">
                    Previewing concept
                  </div>
                  <div className="truncate font-semibold">{previewConcept.title}</div>
                </div>
              </div>
            )}

            {activeSegDrafts.length > 0 && showProposals && (
              <div className="mt-2 space-y-1 border-t border-[#E3A7AF]/60 pt-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9A687A]">
                  Proposed Drafts ({activeSegDrafts.length})
                </div>
                {activeSegDrafts.slice(0, 3).map((d) => {
                  const cat = INTERVENTION_CATEGORY_MAP[d.categoryId];
                  return (
                    <div
                      key={d.draftId}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span style={{ color: cat?.color }}>
                          <CategoryIcon categoryId={d.categoryId} className="h-3 w-3 shrink-0" />
                        </span>
                        <span className="truncate text-[#452637]">{d.title}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#6E4458] tabular-nums">
                        {formatINRCompact(d.indicativeCostINR, 'Unpriced')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Map Controls Rail */}
        <div className="absolute right-2.5 top-2.5 z-10 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn({ duration: reducedMotion ? 0 : 220 })}
            aria-label="Zoom in map"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] shadow-md hover:bg-[#FFE5E5] hover:text-[#B83F59] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut({ duration: reducedMotion ? 0 : 220 })}
            aria-label="Zoom out map"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] shadow-md hover:bg-[#FFE5E5] hover:text-[#B83F59] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitCorridorBounds(true)}
            aria-label="Fit entire corridor"
            title="Fit full corridor"
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] shadow-md hover:bg-[#FFE5E5] hover:text-[#B83F59] cursor-pointer"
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
            className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] shadow-md hover:bg-[#FFE5E5] hover:text-[#B83F59] cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Discreet Satellite Retry Notification (when imagery fails; Street Map retained) */}
        {mapMode === 'satellite' && satState.error && (
          <div className="pointer-events-auto absolute left-1/2 top-2.5 z-20 -translate-x-1/2 flex max-w-[min(420px,calc(100%-88px))] items-center gap-2 rounded-xl border border-[#FFB547] bg-[#FFF7E6] px-3 py-1.5 text-[11px] text-[#92400E] shadow-xl">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
            <span className="truncate">{satState.error}</span>
            <button
              type="button"
              onClick={() => setSatState((p) => ({ ...p, retrySeq: p.retrySeq + 1 }))}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FFB547] px-2 py-0.5 text-[10.5px] font-bold text-[#452637] cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Distinct Legend Separating Existing Risk vs Proposed Categories + Imagery Attribution */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E3A7AF] bg-[#FFF5F2]/96 px-2.5 py-1.5 text-[10px] text-[#452637] shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-[#9A687A] uppercase">Existing:</span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#FF4D61]" />
              Priority
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#FFB547]" />
              Verify first
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#35E5AA]" />
              Monitor
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {showProposals && (
              <>
                <span className="font-semibold text-[#9A687A] uppercase">Proposed (dashed):</span>
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-3 rounded-sm bg-[#38BDF8]" />
                  Speed
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-3 rounded-sm bg-[#60A5FA]" />
                  Design
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-3 rounded-sm bg-[#A78BFA]" />
                  Enforce
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-3 rounded-sm bg-[#D4A373]" />
                  Signage
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-3 rounded-sm bg-[#818CF8]" />
                  Night
                </span>
              </>
            )}
            <span className="hidden sm:inline h-3 w-px bg-[#E3A7AF]" aria-hidden="true" />
            <span className="inline-flex items-center gap-1 text-[9.5px] text-[#6E4458]">
              {mapMode === 'satellite' && satState.status === 'loading' ? (
                <>
                  <Loader2 className="h-2.5 w-2.5 animate-spin text-[#B83F59]" />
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
    </div>
  );
}
