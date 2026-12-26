import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { NAV_BASEMAP_STYLES, DRIVER_RISK_META } from '../engine/liveDriveNavRoute.js';
import { resolveActiveSatelliteProvider } from '../adapters/tileTextureLoader.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import {
  buildOsmRasterStreetStyle,
  createSafeMapLibreInstance,
} from '../utils/mapLifecycleManager.js';
import CorridorSvgFallbackMap from './shared/CorridorSvgFallbackMap.jsx';
import {
  createDestinationFinishElement,
  createLandmarkMarkerElement,
  createMiniatureCarMarkerElement,
  offsetCoordLaterally,
  updateCarMarkerBraking,
  updateVehicleMarkerCategory,
} from './livedrive/LiveDriveLandmarks.js';

const EMPTY_FC = { type: 'FeatureCollection', features: [] };

const SOURCE_IDS = {
  satellite: 'st-nav-satellite-src',
  alternatives: 'st-nav-alternatives-src',
  completed: 'st-nav-completed-src',
  segments: 'st-nav-segments-src',
  activeSegment: 'st-nav-active-seg-src',
  upcomingLine: 'st-nav-upcoming-line-src',
  boundaries: 'st-nav-boundaries-src',
  hazards: 'st-nav-hazards-src',
  endpoints: 'st-nav-endpoints-src',
};

const LAYER_IDS = {
  satellite: 'st-nav-satellite-layer',
  alternativesCasing: 'st-nav-alt-casing',
  alternativesCore: 'st-nav-alt-core',
  casing: 'st-nav-route-casing',
  completed: 'st-nav-route-completed',
  completedDashes: 'st-nav-route-completed-dashes',
  segments: 'st-nav-route-segments',
  activeGlow: 'st-nav-active-seg-glow',
  activeCore: 'st-nav-active-seg-core',
  chevrons: 'st-nav-route-chevrons',
  boundaries: 'st-nav-seg-boundaries',
  endpoints: 'st-nav-endpoints-circle',
  hazardsHalo: 'st-nav-hazards-halo',
  hazardsCore: 'st-nav-hazards-core',
};

function normalizeAngleDelta(deg) {
  let d = deg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

// OSM raster street style is centrally provided by buildOsmRasterStreetStyle in mapLifecycleManager.js

/**
 * Refine OpenFreeMap Liberty vector layers into a crisp Google Maps daytime navigation look:
 * - Soft off-white geographical background (#F4F6F4)
 * - Clearly visible white roads (#FFFFFF) with subtle grey borders (#C6D0DB)
 * - Light grey building footprints (#E4E8EC / #CFD6DE)
 * - Pastel green agricultural fields, parks, and vegetation (#D9ECD6 / #CEE7CC)
 * - Natural blue water bodies (#A9D5FA)
 * - Preserves village names, road names, and small professional location icons untouched.
 */
function applyGoogleDaytimeMapPolish(map) {
  const safePaint = (layerId, prop, val) => {
    try {
      if (map.getLayer(layerId)) {
        map.setPaintProperty(layerId, prop, val);
      }
    } catch {
      // Ignore optional layer differences safely
    }
  };

  // Soft off-white geographical base
  safePaint('background', 'background-color', '#F4F6F4');
  safePaint('landuse_residential', 'fill-color', '#EFEFED');
  safePaint('landuse_residential', 'fill-opacity', 0.55);

  // Pastel green agricultural fields, parks & vegetation
  safePaint('park', 'fill-color', '#D9ECD6');
  safePaint('park', 'fill-opacity', 0.8);
  safePaint('park', 'fill-outline-color', '#C3DFBF');
  safePaint('landcover_wood', 'fill-color', '#CFE7CB');
  safePaint('landcover_wood', 'fill-opacity', 0.62);
  safePaint('landcover_grass', 'fill-color', '#E0F1DC');
  safePaint('landcover_grass', 'fill-opacity', 0.58);

  // Natural daytime blue water bodies
  safePaint('water', 'fill-color', '#A9D5FA');
  safePaint('waterway', 'line-color', '#A9D5FA');

  // Light grey building footprints (keep 3D building extrusions disabled when terrain/extrusion flag is off)
  safePaint('building', 'fill-color', '#E4E8EC');
  safePaint('building', 'fill-outline-color', '#CFD6DE');
  if (map.getLayer('building-3d')) {
    try {
      if (FEATURE_FLAGS.ENABLE_MAP_3D_TERRAIN_AND_EXTRUSIONS) {
        map.setLayoutProperty('building-3d', 'visibility', 'visible');
        safePaint('building-3d', 'fill-extrusion-color', '#E4E8EC');
        safePaint('building-3d', 'fill-extrusion-opacity', 0.72);
      } else {
        map.setLayoutProperty('building-3d', 'visibility', 'none');
      }
    } catch {
      // Ignore optional layer differences safely
    }
  }

  // Pure white roads with subtle grey borders (eliminates yellow/orange road clash with route!)
  const whiteRoadFills = [
    'road_motorway',
    'road_motorway_link',
    'road_trunk_primary',
    'road_secondary_tertiary',
    'road_link',
    'road_minor',
    'road_service_track',
    'tunnel_motorway',
    'tunnel_motorway_link',
    'tunnel_trunk_primary',
    'tunnel_secondary_tertiary',
    'bridge_motorway',
    'bridge_motorway_link',
    'bridge_trunk_primary',
    'bridge_secondary_tertiary',
    'bridge_minor',
  ];
  const greyRoadCasings = [
    'road_motorway_casing',
    'road_motorway_link_casing',
    'road_trunk_primary_casing',
    'road_secondary_tertiary_casing',
    'road_link_casing',
    'road_minor_casing',
    'road_service_track_casing',
    'tunnel_motorway_casing',
    'tunnel_motorway_link_casing',
    'tunnel_trunk_primary_casing',
    'tunnel_secondary_tertiary_casing',
    'bridge_motorway_casing',
    'bridge_motorway_link_casing',
    'bridge_trunk_primary_casing',
    'bridge_secondary_tertiary_casing',
    'bridge_minor_casing',
  ];

  for (const id of whiteRoadFills) {
    safePaint(id, 'line-color', '#FFFFFF');
  }
  for (const id of greyRoadCasings) {
    safePaint(id, 'line-color', '#C5CFD9');
  }
}

/**
 * Draw crisp white directional chevron arrow with subtle dark outline onto an offscreen canvas
 * so directional cues remain clear across Green, Yellow, Orange, Red, and Grey segments in daylight.
 */
function createChevronImageData() {
  const size = 28;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Subtle navy under-stroke for daytime contrast on bright yellow/mint segments
  ctx.strokeStyle = 'rgba(11, 31, 51, 0.45)';
  ctx.lineWidth = 5.0;
  ctx.beginPath();
  ctx.moveTo(9, 7);
  ctx.lineTo(19, 14);
  ctx.lineTo(9, 21);
  ctx.stroke();

  // Crisp white chevron pointing right (MapLibre aligns +X along route direction)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineWidth = 2.9;
  ctx.beginPath();
  ctx.moveTo(9, 7);
  ctx.lineTo(19, 14);
  ctx.lineTo(9, 21);
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

/**
 * Build honest pulsing blue GPS dot for off-corridor live user location
 * (never fakes snapping onto NH-332 when the user is elsewhere).
 */
function createOffCorridorGpsElement() {
  const el = document.createElement('div');
  el.style.width = '40px';
  el.style.height = '40px';
  el.style.pointerEvents = 'none';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.innerHTML = `
    <svg width="40" height="40" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 3px 6px rgba(15, 39, 64, 0.28));">
      <circle cx="20" cy="20" r="18" fill="#1A73E8" fill-opacity="0.20"/>
      <circle cx="20" cy="20" r="9.5" fill="#1A73E8" stroke="#FFFFFF" stroke-width="3.5"/>
    </svg>
  `;
  return el;
}

/**
 * Compute dynamic GeoJSON FeatureCollections for the route:
 * - Completed route behind vehicle (muted)
 * - Colour-coded segments along the route (exact 5-tier risk palette)
 * - Active current segment halo
 * - Upcoming line for subtle directional chevrons
 * - Upcoming segment boundary ticks
 * - Upcoming hazards ahead of vehicle (never cluttering already passed hazards)
 * - Route origin & destination endpoints
 */
function buildRouteGeoJson(route, distM, currentSegmentId, upcomingHazards = []) {
  if (!route) {
    return {
      completed: EMPTY_FC,
      segments: EMPTY_FC,
      activeSegment: EMPTY_FC,
      upcomingLine: EMPTY_FC,
      boundaries: EMPTY_FC,
      hazards: EMPTY_FC,
      endpoints: EMPTY_FC,
    };
  }

  const clampedDist = Math.max(0, Math.min(route.totalLengthM, distM || 0));
  const pose = route.sampleAt(clampedDist);

  // 1. Completed polyline behind vehicle
  const completedCoords = [];
  if (clampedDist > 4) {
    for (let i = 0; i < route.samples.length; i++) {
      const s = route.samples[i];
      if (s.distM < clampedDist) {
        completedCoords.push(s.coord);
      } else {
        break;
      }
    }
    completedCoords.push(pose.coord);
  }

  const completed =
    completedCoords.length >= 2
      ? {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { role: 'completed' },
              geometry: { type: 'LineString', coordinates: completedCoords },
            },
          ],
        }
      : EMPTY_FC;

  // 2. Upcoming polyline for directional chevrons
  const upcomingCoords = [pose.coord];
  for (let i = 0; i < route.samples.length; i++) {
    if (route.samples[i].distM > clampedDist + 2) {
      upcomingCoords.push(route.samples[i].coord);
    }
  }
  const upcomingLine =
    upcomingCoords.length >= 2
      ? {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { role: 'upcoming' },
              geometry: { type: 'LineString', coordinates: upcomingCoords },
            },
          ],
        }
      : EMPTY_FC;

  // 3. Colour-coded segments & active segment
  const segmentFeatures = [];
  const activeFeatures = [];
  const boundaryFeatures = [];

  for (let i = 0; i < route.segments.length; i++) {
    const seg = route.segments[i];
    const color = seg.driverRisk?.color || DRIVER_RISK_META.unavailable.color;
    const isPassed = seg.endM <= clampedDist - 2;
    const isActive = seg.id === currentSegmentId;

    segmentFeatures.push({
      type: 'Feature',
      properties: {
        id: seg.id,
        segmentNumber: seg.segmentNumber,
        color,
        passed: isPassed ? 1 : 0,
        active: isActive ? 1 : 0,
      },
      geometry: {
        type: 'LineString',
        coordinates: seg.routeCoords,
      },
    });

    if (isActive) {
      activeFeatures.push({
        type: 'Feature',
        properties: {
          id: seg.id,
          color,
        },
        geometry: {
          type: 'LineString',
          coordinates: seg.routeCoords,
        },
      });
    }

    // Upcoming segment boundary ticks (only boundaries ahead of the vehicle)
    if (i > 0 && seg.startM > clampedDist + 8 && seg.routeCoords?.length > 0) {
      boundaryFeatures.push({
        type: 'Feature',
        properties: {
          segmentNumber: seg.segmentNumber,
          color,
        },
        geometry: {
          type: 'Point',
          coordinates: seg.routeCoords[0],
        },
      });
    }
  }

  // 4. Compact upcoming hazard markers (strictly upcoming hazards ahead)
  const hazardFeatures = (upcomingHazards || []).map((h) => {
    const riskColor = (DRIVER_RISK_META[h.riskId] || DRIVER_RISK_META.caution).color;
    return {
      type: 'Feature',
      properties: {
        id: h.id,
        kind: h.kind,
        title: h.title,
        color: riskColor,
        distanceAheadM: h.distanceAheadM,
      },
      geometry: {
        type: 'Point',
        coordinates: h.coord,
      },
    };
  });

  // 5. Route start & destination endpoints
  const startCoord = route.samples[0]?.coord;
  const endCoord = route.samples[route.samples.length - 1]?.coord;
  const endpointFeatures = [];
  if (startCoord) {
    endpointFeatures.push({
      type: 'Feature',
      properties: { role: 'start', color: '#20D99A' },
      geometry: { type: 'Point', coordinates: startCoord },
    });
  }
  if (endCoord) {
    endpointFeatures.push({
      type: 'Feature',
      properties: { role: 'end', color: '#2E8BFF' },
      geometry: { type: 'Point', coordinates: endCoord },
    });
  }

  return {
    completed,
    segments: { type: 'FeatureCollection', features: segmentFeatures },
    activeSegment: { type: 'FeatureCollection', features: activeFeatures },
    upcomingLine,
    boundaries: { type: 'FeatureCollection', features: boundaryFeatures },
    hazards: { type: 'FeatureCollection', features: hazardFeatures },
    endpoints: { type: 'FeatureCollection', features: endpointFeatures },
  };
}

/**
 * MapLibre GL JS Intelligent GPS Navigation Map
 *
 * - Persistent MapLibre instance with full 360° drag/touch rotate, pinch zoom, pitch
 * - Automatic layer restoration on every basemap switch (Dark / Street / Satellite)
 * - Thick zoom-interpolated segment-coloured route with casing, muted completed tail,
 *   active segment highlight, subtle directional chevrons, and upcoming hazard pins
 * - Professional white & electric-blue navigation arrow positioned slightly below screen centre
 * - Smooth automatic camera following, heading-up / north-up switching, and 3 camera presets
 */
export default function LiveDriveNavMap({
  route,
  alternativeRoutes = [],
  onSelectAlternativeRoute,
  vehicleCoord,
  vehicleHeading = 0,
  vehicleDistM = 0,
  vehicleCategory = 'passenger_car',
  isBraking = false,
  currentSegmentId = null,
  upcomingHazards = [],
  offCorridorCoord = null,
  basemapId = 'daytime',
  cameraPreset = 'navigation', // 'navigation' | 'topdown' | 'overview'
  orientationMode = 'heading', // 'heading' | 'north'
  followEnabled = true,
  cameraAction = null, // { type: 'zoomIn' | 'zoomOut' | 'recenter' | 'overview', seq: number }
  onManualInteract,
  onBearingChange,
  onSelectHazard,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const vehicleMarkerRef = useRef(null);
  const offCorridorMarkerRef = useRef(null);
  const finishMarkerRef = useRef(null);
  const landmarkMarkersRef = useRef(new Map());
  const styleReadyRef = useRef(false);
  const currentBasemapRef = useRef(basemapId);
  const smoothedCamBearingRef = useRef(vehicleHeading || 0);
  const smoothedCarHeadingRef = useRef(vehicleHeading || 0);
  const targetZoomRef = useRef(null);
  const cameraEaseUntilRef = useRef(0);
  const lastLandmarkSyncAtRef = useRef(0);
  const lastGeoJsonSyncRef = useRef({
    time: 0,
    routeId: null,
    segId: null,
    distM: -1,
    hazKey: '',
    altKey: '',
  });
  const mountedSatTemplateRef = useRef(null);
  const [styleReadySeq, setStyleReadySeq] = useState(0);
  const [mapError, setMapError] = useState(null);

  // Latest props ref so MapLibre callbacks never read stale closures
  const latestRef = useRef({});
  latestRef.current = {
    route,
    alternativeRoutes,
    onSelectAlternativeRoute,
    vehicleCoord,
    vehicleHeading,
    vehicleDistM,
    vehicleCategory,
    isBraking,
    currentSegmentId,
    upcomingHazards,
    offCorridorCoord,
    basemapId,
    cameraPreset,
    orientationMode,
    followEnabled,
    onManualInteract,
    onBearingChange,
    onSelectHazard,
  };

  /**
   * Ensure all navigation sources, chevron sprite, satellite layer (if active),
   * and colour-coded route layers exist cleanly on top of any MapLibre style.
   */
  const ensureNavLayers = (map) => {
    if (!map) return;
    const { basemapId: activeBase, route: r, vehicleDistM: dM, currentSegmentId: segId, upcomingHazards: haz } =
      latestRef.current;

    const styleCfg = NAV_BASEMAP_STYLES[activeBase] || NAV_BASEMAP_STYLES.daytime;

    // 0. Polish vector layers for clean Google Maps daytime navigation aesthetics
    applyGoogleDaytimeMapPolish(map);

    // 1. Register crisp white directional chevron sprite
    if (!map.hasImage('st-nav-chevron')) {
      const imgData = createChevronImageData();
      if (imgData) {
        map.addImage('st-nav-chevron', imgData, { pixelRatio: 2 });
      }
    }

    // 2. Keep satellite raster hidden here; verified provider is mounted asynchronously via resolveActiveSatelliteProvider()
    if (!styleCfg.isSatellite && map.getLayer(LAYER_IDS.satellite)) {
      try {
        map.setLayoutProperty(LAYER_IDS.satellite, 'visibility', 'none');
      } catch {
        // Ignore if style transitioning
      }
    }

    // 3. Build current GeoJSON snapshot
    const data = buildRouteGeoJson(r, dM, segId, haz);

    const upsertSource = (id, fc) => {
      const existing = map.getSource(id);
      if (existing) {
        existing.setData(fc);
      } else {
        map.addSource(id, { type: 'geojson', data: fc });
      }
    };

    const altFeatures = (latestRef.current.alternativeRoutes || [])
      .filter((ar) => ar?.lineFeature && ar.id !== r?.id)
      .map((ar) => ({
        type: 'Feature',
        properties: { routeId: ar.id },
        geometry: ar.lineFeature.geometry,
      }));

    upsertSource(SOURCE_IDS.alternatives, { type: 'FeatureCollection', features: altFeatures });
    upsertSource(SOURCE_IDS.segments, data.segments);
    upsertSource(SOURCE_IDS.completed, data.completed);
    upsertSource(SOURCE_IDS.activeSegment, data.activeSegment);
    upsertSource(SOURCE_IDS.upcomingLine, data.upcomingLine);
    upsertSource(SOURCE_IDS.boundaries, data.boundaries);
    upsertSource(SOURCE_IDS.hazards, data.hazards);
    upsertSource(SOURCE_IDS.endpoints, data.endpoints);

    // 3b. Alternative routes rendered neatly underneath the active route
    if (!map.getLayer(LAYER_IDS.alternativesCasing)) {
      map.addLayer({
        id: LAYER_IDS.alternativesCasing,
        type: 'line',
        source: SOURCE_IDS.alternatives,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#475569',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 7, 15, 11],
          'line-opacity': 0.55,
        },
      });
    }
    if (!map.getLayer(LAYER_IDS.alternativesCore)) {
      map.addLayer({
        id: LAYER_IDS.alternativesCore,
        type: 'line',
        source: SOURCE_IDS.alternatives,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#CBD5E1',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4.5, 15, 7.5],
          'line-opacity': 0.9,
        },
      });
    }

    // 4. Prominent contrasting dark-navy outer casing so all 5 risk colours stand out sharply on light roads & satellite
    if (!map.getLayer(LAYER_IDS.casing)) {
      map.addLayer({
        id: LAYER_IDS.casing,
        type: 'line',
        source: SOURCE_IDS.segments,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#0F2740',
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            11,
            11,
            13,
            14,
            15,
            17.5,
            17,
            21.5,
            19,
            26,
          ],
          'line-opacity': 0.92,
        },
      });
    }

    // 5. Colour-coded corridor segments (8-14px zoom-interpolated continuous navigation ribbon)
    if (!map.getLayer(LAYER_IDS.segments)) {
      map.addLayer({
        id: LAYER_IDS.segments,
        type: 'line',
        source: SOURCE_IDS.segments,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            11,
            6.5,
            13,
            8.5,
            15,
            11,
            17,
            14,
            19,
            16.5,
          ],
          'line-opacity': ['case', ['==', ['get', 'passed'], 1], 0.25, 0.96],
        },
      });
    }

    // 6. Muted completed route overlay behind vehicle + progressive champagne lane-marking dashes
    if (!map.getLayer(LAYER_IDS.completed)) {
      map.addLayer({
        id: LAYER_IDS.completed,
        type: 'line',
        source: SOURCE_IDS.completed,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#8A6776',
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            11,
            6.5,
            13,
            8.5,
            15,
            11,
            17,
            14,
            19,
            16.5,
          ],
          'line-opacity': 0.78,
        },
      });
    }

    if (!map.getLayer(LAYER_IDS.completedDashes)) {
      map.addLayer({
        id: LAYER_IDS.completedDashes,
        type: 'line',
        source: SOURCE_IDS.completed,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#F5D9A6',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.4, 15, 2.2, 17, 2.8],
          'line-dasharray': [2.2, 2.8],
          'line-opacity': 0.9,
        },
      });
    }

    // 7. Current active segment crisp daytime halo + bright highlight
    if (!map.getLayer(LAYER_IDS.activeGlow)) {
      map.addLayer({
        id: LAYER_IDS.activeGlow,
        type: 'line',
        source: SOURCE_IDS.activeSegment,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#1A73E8',
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12,
            14,
            15,
            19,
            17,
            23,
          ],
          'line-blur': 4,
          'line-opacity': 0.32,
        },
      });
    }

    if (!map.getLayer(LAYER_IDS.activeCore)) {
      map.addLayer({
        id: LAYER_IDS.activeCore,
        type: 'line',
        source: SOURCE_IDS.activeSegment,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12,
            9,
            15,
            12,
            17,
            15,
          ],
          'line-opacity': 1,
        },
      });
    }

    // 8. Subtle white directional chevrons along upcoming route
    if (!map.getLayer(LAYER_IDS.chevrons)) {
      map.addLayer({
        id: LAYER_IDS.chevrons,
        type: 'symbol',
        source: SOURCE_IDS.upcomingLine,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 74,
          'icon-image': 'st-nav-chevron',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.55, 16, 0.85, 18, 1.0],
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': 0.82,
        },
      });
    }

    // 9. Distinct upcoming segment boundary ticks
    if (!map.getLayer(LAYER_IDS.boundaries)) {
      map.addLayer({
        id: LAYER_IDS.boundaries,
        type: 'circle',
        source: SOURCE_IDS.boundaries,
        minzoom: 13.5,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 13.5, 2.2, 16.5, 3.6],
          'circle-color': '#03111C',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 1.2,
          'circle-opacity': 0.85,
        },
      });
    }

    // 10. Start & Destination endpoint dots
    if (!map.getLayer(LAYER_IDS.endpoints)) {
      map.addLayer({
        id: LAYER_IDS.endpoints,
        type: 'circle',
        source: SOURCE_IDS.endpoints,
        paint: {
          'circle-radius': 6.5,
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2.5,
        },
      });
    }

    // 11. Compact upcoming hazard markers ahead along the route
    if (!map.getLayer(LAYER_IDS.hazardsHalo)) {
      map.addLayer({
        id: LAYER_IDS.hazardsHalo,
        type: 'circle',
        source: SOURCE_IDS.hazards,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 11, 16, 15],
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.25,
        },
      });
    }

    if (!map.getLayer(LAYER_IDS.hazardsCore)) {
      map.addLayer({
        id: LAYER_IDS.hazardsCore,
        type: 'circle',
        source: SOURCE_IDS.hazards,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 5.5, 16, 7.5],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2.2,
        },
      });
    }
  };

  /**
   * Compute MapLibre camera padding so the navigation arrow sits neatly
   * slightly below the screen centre (~64-67% from top) in Navigation perspective,
   * revealing maximum upcoming highway ahead.
   */
  const getNavPadding = (map, preset) => {
    const h = map?.getContainer()?.clientHeight || 720;
    const w = map?.getContainer()?.clientWidth || 1024;
    const desktopLeft = w >= 768 ? 78 : 16;
    if (preset === 'navigation') {
      return {
        top: Math.round(h * 0.34),
        bottom: Math.round(h * 0.14),
        left: w >= 768 ? 44 : 0,
        right: 20,
      };
    }
    if (preset === 'topdown') {
      return {
        top: Math.round(h * 0.12),
        bottom: Math.round(h * 0.2),
        left: w >= 768 ? 44 : 0,
        right: 20,
      };
    }
    // Overview / Fit full route around floating dock, top sign & bottom console
    return {
      top: w < 640 ? 112 : 122,
      bottom: w < 640 ? 220 : 206,
      left: desktopLeft + 18,
      right: w < 640 ? 64 : 84,
    };
  };

  // Mount persistent MapLibre GL JS instance ONCE
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialCenter = latestRef.current.vehicleCoord || [79.515, 11.933];
    const initialBearing =
      latestRef.current.orientationMode === 'heading' ? latestRef.current.vehicleHeading || 0 : 0;

    let vehicleMarker = null;
    let offCorridorMarker = null;
    let finishMarker = null;
    let resizeRaf = 0;
    let ro = null;

    const handle = createSafeMapLibreInstance({
      container,
      mapOptions: {
        style: buildOsmRasterStreetStyle(),
        center: initialCenter,
        zoom: 15.6,
        pitch: 48,
        bearing: initialBearing,
        maxPitch: 64,
        minZoom: 4,
        maxZoom: 19,
        attributionControl: false,
        dragRotate: true,
        touchZoomRotate: true,
        touchPitch: true,
      },
      fallbackStyle: buildOsmRasterStreetStyle,
      onFatalError: (msg) => {
        setMapError(msg || 'Unable to initialize MapLibre navigation canvas.');
      },
      onContextLost: () => {
        styleReadyRef.current = false;
      },
      onContextRestored: (map) => {
        try {
          if (map.isStyleLoaded?.()) ensureNavLayers(map);
          map.resize();
        } catch {
          // Ignore restore error
        }
      },
      onCreated: (map) => {
        mapRef.current = map;
        setMapError(null);
        currentBasemapRef.current = latestRef.current.basemapId;
        smoothedCamBearingRef.current = initialBearing;
        smoothedCarHeadingRef.current = latestRef.current.vehicleHeading || 0;

        const carEl = createMiniatureCarMarkerElement(latestRef.current.vehicleCategory);
        vehicleMarker = new maplibregl.Marker({
          element: carEl,
          rotationAlignment: 'map',
          pitchAlignment: 'map',
          anchor: 'center',
        })
          .setLngLat(initialCenter)
          .setRotation(latestRef.current.vehicleHeading || 0)
          .addTo(map);
        vehicleMarkerRef.current = vehicleMarker;

        const gpsDotEl = createOffCorridorGpsElement();
        offCorridorMarker = new maplibregl.Marker({
          element: gpsDotEl,
          anchor: 'center',
        });
        offCorridorMarkerRef.current = offCorridorMarker;

        const finishEl = createDestinationFinishElement();
        finishMarker = new maplibregl.Marker({
          element: finishEl,
          anchor: 'center',
        });
        finishMarkerRef.current = finishMarker;

        const handleManualGesture = (e) => {
          if (e?.originalEvent) {
            latestRef.current.onManualInteract?.();
          }
        };
        map.on('dragstart', (e) => {
          document.documentElement.classList.add('st-map-dragging');
          handleManualGesture(e);
        });
        map.on('dragend', () => {
          document.documentElement.classList.remove('st-map-dragging');
        });
        map.on('rotatestart', handleManualGesture);
        map.on('pitchstart', handleManualGesture);
        map.on('wheel', handleManualGesture);

        let bearingRaf = 0;
        let lastReportedBearing = Math.round(map.getBearing());
        const scheduleBearingReport = () => {
          if (bearingRaf) return;
          bearingRaf = requestAnimationFrame(() => {
            bearingRaf = 0;
            if (mapRef.current !== map) return;
            const nextBearing = Math.round(map.getBearing());
            if (nextBearing !== lastReportedBearing) {
              lastReportedBearing = nextBearing;
              latestRef.current.onBearingChange?.(nextBearing);
            }
          });
        };

        map.on('rotate', scheduleBearingReport);
        map.on('move', scheduleBearingReport);
        map._stCancelBearingRaf = () => {
          if (bearingRaf) {
            cancelAnimationFrame(bearingRaf);
            bearingRaf = 0;
          }
        };

        map.on('click', LAYER_IDS.hazardsCore, (e) => {
          const feat = e.features?.[0];
          if (feat?.properties?.id) {
            latestRef.current.onSelectHazard?.(feat.properties.id);
          }
        });
        map.on('mouseenter', LAYER_IDS.hazardsCore, () => {
          map.getCanvas?.()?.classList.add('st-map-segment-hover');
        });
        map.on('mouseleave', LAYER_IDS.hazardsCore, () => {
          map.getCanvas?.()?.classList.remove('st-map-segment-hover');
        });

        map.on('click', LAYER_IDS.alternativesCore, (e) => {
          const feat = e.features?.[0];
          if (feat?.properties?.routeId) {
            latestRef.current.onSelectAlternativeRoute?.(feat.properties.routeId);
          }
        });
        map.on('mouseenter', LAYER_IDS.alternativesCore, () => {
          map.getCanvas?.()?.classList.add('st-map-segment-hover');
        });
        map.on('mouseleave', LAYER_IDS.alternativesCore, () => {
          map.getCanvas?.()?.classList.remove('st-map-segment-hover');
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
        ro.observe(container);
      },
      onStyleLoad: (map) => {
        styleReadyRef.current = true;
        mountedSatTemplateRef.current = null;
        ensureNavLayers(map);
        setStyleReadySeq((n) => n + 1);
        if (latestRef.current.cameraPreset === 'navigation' && latestRef.current.followEnabled) {
          map.jumpTo({
            center: latestRef.current.offCorridorCoord || latestRef.current.vehicleCoord || initialCenter,
            padding: getNavPadding(map, 'navigation'),
          });
        }
      },
    });

    return () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      mapRef.current?._stCancelBearingRaf?.();
      ro?.disconnect();
      document.documentElement.classList.remove('st-map-dragging');
      vehicleMarker?.remove();
      offCorridorMarker?.remove();
      finishMarker?.remove();
      landmarkMarkersRef.current.forEach((entry) => entry.marker.remove());
      landmarkMarkersRef.current.clear();
      mountedSatTemplateRef.current = null;
      handle.cleanup();
      mapRef.current = null;
      styleReadyRef.current = false;
    };
  }, []);

  // Switch basemap style cleanly while preserving every route & hazard layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentBasemapRef.current === basemapId) return;

    const prevCfg = NAV_BASEMAP_STYLES[currentBasemapRef.current] || NAV_BASEMAP_STYLES.daytime;
    const nextCfg = NAV_BASEMAP_STYLES[basemapId] || NAV_BASEMAP_STYLES.daytime;
    currentBasemapRef.current = basemapId;

    if (prevCfg.styleUrl === nextCfg.styleUrl && styleReadyRef.current) {
      // Same OSM raster base style (daytime <-> satellite): keep route overlays intact; satellite effect toggles imagery
      ensureNavLayers(map);
    } else {
      styleReadyRef.current = false;
      mountedSatTemplateRef.current = null;
      map.setStyle(buildOsmRasterStreetStyle());
    }
  }, [basemapId]);

  // Resolve and mount verified Satellite imagery provider consistently (MapTiler Satellite V2 -> Esri fallback)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return undefined;

    const styleCfg = NAV_BASEMAP_STYLES[basemapId] || NAV_BASEMAP_STYLES.daytime;
    if (!styleCfg.isSatellite) {
      if (map.getLayer(LAYER_IDS.satellite)) {
        try {
          map.setLayoutProperty(LAYER_IDS.satellite, 'visibility', 'none');
        } catch {
          // Ignore if style transitioning
        }
      }
      return undefined;
    }

    let cancelled = false;
    const probeCoord =
      latestRef.current.vehicleCoord ||
      latestRef.current.route?.coordinates?.[0] ||
      [79.558, 11.926];

    resolveActiveSatelliteProvider(probeCoord).then((res) => {
      if (cancelled || mapRef.current !== map || !styleReadyRef.current) return;
      const latestCfg = NAV_BASEMAP_STYLES[latestRef.current.basemapId] || NAV_BASEMAP_STYLES.daytime;
      if (!latestCfg.isSatellite) return;

      if (!res.ok || !res.provider) {
        if (map.getLayer(LAYER_IDS.satellite)) {
          try {
            map.setLayoutProperty(LAYER_IDS.satellite, 'visibility', 'none');
          } catch {
            // Ignore
          }
        }
        return;
      }

      const provider = res.provider;
      try {
        if (mountedSatTemplateRef.current !== provider.tileUrlTemplate) {
          if (map.getLayer(LAYER_IDS.satellite)) map.removeLayer(LAYER_IDS.satellite);
          if (map.getSource(SOURCE_IDS.satellite)) map.removeSource(SOURCE_IDS.satellite);
          map.addSource(SOURCE_IDS.satellite, {
            type: 'raster',
            tiles: [provider.tileUrlTemplate],
            tileSize: provider.tileSize || 256,
            minzoom: provider.minZoom || 10,
            maxzoom: provider.nativeMaxZoom || 18,
            attribution: provider.attribution,
          });
          mountedSatTemplateRef.current = provider.tileUrlTemplate;
        }

        if (!map.getLayer(LAYER_IDS.satellite)) {
          const styleLayers = map.getStyle()?.layers || [];
          const firstOverlay =
            styleLayers.find((l) => l.id && l.id.startsWith('st-nav-'))?.id ||
            styleLayers.find((l) => l.type === 'symbol')?.id;
          map.addLayer(
            {
              id: LAYER_IDS.satellite,
              type: 'raster',
              source: SOURCE_IDS.satellite,
              layout: { visibility: 'visible' },
              paint: {
                'raster-opacity': 1,
                'raster-contrast': 0.04,
                'raster-saturation': 0.04,
                'raster-fade-duration': 180,
              },
            },
            firstOverlay
          );
        } else {
          map.setLayoutProperty(LAYER_IDS.satellite, 'visibility', 'visible');
        }
      } catch {
        // Keep street map intact if raster mounting fails
      }
    });

    return () => {
      cancelled = true;
    };
  }, [basemapId, styleReadySeq]);

  // Sync GeoJSON sources selectively: static/segment sources only update when their data changes,
  // avoiding redundant MapLibre worker tile rebuilds & GPU texture uploads during continuous travel.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !route) return;

    const now = performance.now();
    const last = lastGeoJsonSyncRef.current;
    const routeChanged = last.routeId !== route.id;
    const segChanged = last.segId !== currentSegmentId;
    const hazKey = (upcomingHazards || []).map((h) => h.id).join('|');
    const hazChanged = last.hazKey !== hazKey;
    const altKey = (alternativeRoutes || []).map((ar) => ar?.id || '').join('|');
    const altChanged = last.altKey !== altKey;
    const movedEnough = Math.abs(vehicleDistM - last.distM) >= 20;
    const timeElapsed = now - last.time >= 300;
    const lineProgressChanged = movedEnough && timeElapsed;

    if (!routeChanged && !segChanged && !hazChanged && !altChanged && !lineProgressChanged) return;

    lastGeoJsonSyncRef.current = {
      time: lineProgressChanged || routeChanged ? now : last.time,
      routeId: route.id,
      segId: currentSegmentId,
      distM: lineProgressChanged || routeChanged ? vehicleDistM : last.distM,
      hazKey,
      altKey,
    };

    const data = buildRouteGeoJson(route, vehicleDistM, currentSegmentId, upcomingHazards);

    if (routeChanged || lineProgressChanged) {
      map.getSource(SOURCE_IDS.completed)?.setData(data.completed);
      map.getSource(SOURCE_IDS.upcomingLine)?.setData(data.upcomingLine);
    }
    if (routeChanged || segChanged) {
      map.getSource(SOURCE_IDS.segments)?.setData(data.segments);
      map.getSource(SOURCE_IDS.activeSegment)?.setData(data.activeSegment);
      map.getSource(SOURCE_IDS.boundaries)?.setData(data.boundaries);
    }
    if (routeChanged || hazChanged) {
      map.getSource(SOURCE_IDS.hazards)?.setData(data.hazards);
    }
    if (routeChanged) {
      map.getSource(SOURCE_IDS.endpoints)?.setData(data.endpoints);
    }
    if (routeChanged || altChanged) {
      const altFeatures = (alternativeRoutes || [])
        .filter((ar) => ar?.lineFeature && ar.id !== route?.id)
        .map((ar) => ({
          type: 'Feature',
          properties: { routeId: ar.id },
          geometry: ar.lineFeature.geometry,
        }));
      map.getSource(SOURCE_IDS.alternatives)?.setData({
        type: 'FeatureCollection',
        features: altFeatures,
      });
    }
  }, [route, alternativeRoutes, vehicleDistM, currentSegmentId, upcomingHazards]);

  // Update destination checkered finish-line marker whenever active route changes
  useEffect(() => {
    const map = mapRef.current;
    const finishMarker = finishMarkerRef.current;
    if (!map || !finishMarker) return;
    const endCoord = route?.samples?.[route.samples.length - 1]?.coord;
    if (endCoord) {
      finishMarker.setLngLat(endCoord).addTo(map);
    } else {
      finishMarker.remove();
    }
  }, [route?.id, styleReadySeq]);

  // Progressive illustrated SVG roadside landmarks (placed beside the road with screen-space collision avoidance)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !route || cameraPreset === 'overview') {
      landmarkMarkersRef.current.forEach((entry) => entry.marker.remove());
      landmarkMarkersRef.current.clear();
      return;
    }

    const now = performance.now();
    if (now - lastLandmarkSyncAtRef.current < 90) return;
    lastLandmarkSyncAtRef.current = now;

    // Show only genuine upcoming hazards within 520m ahead (and smoothly fade out within 12m behind)
    const visibleHazards = (upcomingHazards || [])
      .filter((h) => h.coord && h.distanceAheadM <= 520)
      .slice(0, 4);

    const activeIds = new Set(visibleHazards.map((h) => h.id));
    // Remove passed or distant landmark markers cleanly
    landmarkMarkersRef.current.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        entry.marker.remove();
        landmarkMarkersRef.current.delete(id);
      }
    });

    // Compute screen-space exclusion zone around the active navigation vehicle so landmarks never cover the car
    const placedBoxes = [];
    if (vehicleCoord) {
      try {
        const vp = map.project(vehicleCoord);
        placedBoxes.push({ x1: vp.x - 44, y1: vp.y - 54, x2: vp.x + 44, y2: vp.y + 54 });
      } catch {
        // Ignore projection during transition
      }
    }

    const boxesOverlap = (a, b) => !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);

    visibleHazards.forEach((haz, idx) => {
      const localSample = route.sampleAt ? route.sampleAt(haz.distM) : null;
      const roadBearing = localSample?.bearingDeg ?? vehicleHeading ?? 0;
      const preferredSide = idx % 2 === 0 ? 1 : -1;
      const lateralMeters = haz.kind === 'school' || haz.kind === 'hospital' ? 32 : 26;

      let chosenCoord = offsetCoordLaterally(haz.coord, roadBearing, lateralMeters, preferredSide);
      let screenBox = null;
      let collided = false;

      try {
        const pt1 = map.project(chosenCoord);
        const box1 = { x1: pt1.x - 36, y1: pt1.y - 40, x2: pt1.x + 36, y2: pt1.y + 22 };
        if (placedBoxes.some((b) => boxesOverlap(b, box1))) {
          // Try opposite roadside shoulder
          const altCoord = offsetCoordLaterally(haz.coord, roadBearing, lateralMeters + 6, -preferredSide);
          const pt2 = map.project(altCoord);
          const box2 = { x1: pt2.x - 36, y1: pt2.y - 40, x2: pt2.x + 36, y2: pt2.y + 22 };
          if (!placedBoxes.some((b) => boxesOverlap(b, box2))) {
            chosenCoord = altCoord;
            screenBox = box2;
          } else {
            collided = true;
          }
        } else {
          screenBox = box1;
        }
      } catch {
        collided = false;
      }

      if (screenBox) placedBoxes.push(screenBox);

      let entry = landmarkMarkersRef.current.get(haz.id);
      if (!entry) {
        const el = createLandmarkMarkerElement(haz, (id) => {
          latestRef.current.onSelectHazard?.(id);
        });
        const marker = new maplibregl.Marker({
          element: el,
          anchor: 'bottom',
        })
          .setLngLat(chosenCoord)
          .addTo(map);
        entry = { marker, el, coord: chosenCoord };
        landmarkMarkersRef.current.set(haz.id, entry);
      } else {
        entry.marker.setLngLat(chosenCoord);
      }

      // Progressive approach opacity & gentle depth scale
      const dist = Math.max(0, haz.distanceAheadM || 0);
      const proximityOpacity = collided
        ? 0
        : dist > 460
          ? Math.max(0, (520 - dist) / 60)
          : dist < 12
            ? Math.max(0.25, dist / 12)
            : 1;
      const scale = dist < 190 ? 1.04 : dist < 340 ? 0.94 : 0.84;

      entry.el.style.opacity = proximityOpacity.toFixed(2);
      const card = entry.el.querySelector('.st-lm-card');
      if (card) {
        card.style.transform = `scale(${scale.toFixed(2)})`;
      }
      const distSpan = entry.el.querySelector('.st-lm-dist');
      if (distSpan) {
        distSpan.textContent = dist > 0 ? `${dist} m` : 'Now';
      }
    });
  }, [route, upcomingHazards, vehicleDistM, vehicleCoord, vehicleHeading, cameraPreset]);

  // Update handcrafted miniature passenger car marker, smooth heading & reactive brake lights
  useEffect(() => {
    const map = mapRef.current;
    const vehicleMarker = vehicleMarkerRef.current;
    const offMarker = offCorridorMarkerRef.current;
    if (!map || !vehicleMarker || !offMarker) return;

    const carEl = vehicleMarker.getElement();
    const headingDelta = normalizeAngleDelta((vehicleHeading || 0) - smoothedCarHeadingRef.current);
    smoothedCarHeadingRef.current =
      Math.abs(headingDelta) > 65
        ? (vehicleHeading || 0)
        : (smoothedCarHeadingRef.current + headingDelta * 0.34 + 360) % 360;

    updateVehicleMarkerCategory(carEl, vehicleCategory);
    updateCarMarkerBraking(carEl, Boolean(isBraking));

    if (offCorridorCoord) {
      carEl.style.display = '';
      carEl.style.opacity = '1';
      vehicleMarker.setLngLat(offCorridorCoord);
      vehicleMarker.setRotation(smoothedCarHeadingRef.current);
      offMarker.setLngLat(offCorridorCoord).addTo(map);
    } else if (vehicleCoord) {
      carEl.style.display = '';
      carEl.style.opacity = '1';
      vehicleMarker.setLngLat(vehicleCoord);
      vehicleMarker.setRotation(smoothedCarHeadingRef.current);
      offMarker.remove();
    } else {
      carEl.style.display = 'none';
      offMarker.remove();
    }
  }, [vehicleCoord, vehicleHeading, offCorridorCoord, isBraking, vehicleCategory]);

  // Smooth automatic camera following along route / live GPS when followEnabled === true
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !followEnabled || cameraPreset === 'overview') return;
    if (performance.now() < cameraEaseUntilRef.current) return;

    const targetCenter = offCorridorCoord || vehicleCoord;
    if (!targetCenter) return;

    const targetBearing =
      orientationMode === 'heading' && !offCorridorCoord ? vehicleHeading || 0 : 0;

    // Smooth circular bearing interpolation so bends rotate organically around curves
    const bearingDelta = normalizeAngleDelta(targetBearing - smoothedCamBearingRef.current);
    smoothedCamBearingRef.current =
      (smoothedCamBearingRef.current + bearingDelta * 0.12 + 360) % 360;

    const targetPitch = cameraPreset === 'navigation' ? 48 : 0;
    const containerW = map.getContainer()?.clientWidth || 1024;
    const defaultZoom = offCorridorCoord
      ? 14.2
      : cameraPreset === 'navigation'
        ? containerW < 640
          ? 15.2
          : 15.65
        : 15.0;

    map.jumpTo({
      center: targetCenter,
      bearing: smoothedCamBearingRef.current,
      pitch: targetPitch,
      zoom: targetZoomRef.current ?? defaultZoom,
      padding: getNavPadding(map, cameraPreset),
    });
  }, [
    vehicleCoord,
    vehicleHeading,
    offCorridorCoord,
    followEnabled,
    cameraPreset,
    orientationMode,
  ]);

  // Smooth camera transition when switching Camera Presets (Navigation / Top-Down / Overview)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !route) return;

    targetZoomRef.current = null;

    if (cameraPreset === 'overview' && route.bbox) {
      cameraEaseUntilRef.current = performance.now() + 720;
      map.fitBounds(
        [
          [route.bbox[0], route.bbox[1]],
          [route.bbox[2], route.bbox[3]],
        ],
        {
          padding: getNavPadding(map, 'overview'),
          pitch: 10,
          bearing: 0,
          duration: 640,
        }
      );
      return;
    }

    const targetCenter = offCorridorCoord || vehicleCoord;
    if (!targetCenter) return;

    const targetBearing =
      orientationMode === 'heading' && !offCorridorCoord ? vehicleHeading || 0 : 0;
    smoothedCamBearingRef.current = targetBearing;

    const containerW = map.getContainer()?.clientWidth || 1024;
    cameraEaseUntilRef.current = performance.now() + 580;
    map.easeTo({
      center: targetCenter,
      bearing: targetBearing,
      pitch: cameraPreset === 'navigation' ? 48 : 0,
      zoom: offCorridorCoord
        ? 14.2
        : cameraPreset === 'navigation'
          ? containerW < 640
            ? 15.2
            : 15.65
          : 15.0,
      padding: getNavPadding(map, cameraPreset),
      duration: 520,
    });
  }, [cameraPreset, orientationMode, route?.id]);

  // Imperative camera actions from Right Control Rail (Zoom in, Zoom out, Re-centre, Overview)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameraAction?.seq) return;

    if (cameraAction.type === 'zoomIn') {
      const nextZoom = Math.min(18.5, map.getZoom() + 0.9);
      targetZoomRef.current = nextZoom;
      cameraEaseUntilRef.current = performance.now() + 280;
      map.zoomTo(nextZoom, { duration: 240 });
    } else if (cameraAction.type === 'zoomOut') {
      const nextZoom = Math.max(9.5, map.getZoom() - 0.9);
      targetZoomRef.current = nextZoom;
      cameraEaseUntilRef.current = performance.now() + 280;
      map.zoomTo(nextZoom, { duration: 240 });
    } else if (cameraAction.type === 'overview' && route?.bbox) {
      targetZoomRef.current = null;
      cameraEaseUntilRef.current = performance.now() + 700;
      map.fitBounds(
        [
          [route.bbox[0], route.bbox[1]],
          [route.bbox[2], route.bbox[3]],
        ],
        {
          padding: getNavPadding(map, 'overview'),
          pitch: 16,
          bearing: 0,
          duration: 650,
        }
      );
    } else if (cameraAction.type === 'recenter') {
      targetZoomRef.current = null;
      const targetCenter = offCorridorCoord || vehicleCoord;
      if (!targetCenter) return;
      const targetBearing =
        orientationMode === 'heading' && !offCorridorCoord ? vehicleHeading || 0 : 0;
      smoothedCamBearingRef.current = targetBearing;
      const containerW = map.getContainer()?.clientWidth || 1024;

      cameraEaseUntilRef.current = performance.now() + 560;
      map.easeTo({
        center: targetCenter,
        bearing: targetBearing,
        pitch: cameraPreset === 'navigation' ? 48 : 0,
        zoom: offCorridorCoord
          ? 14.2
          : cameraPreset === 'navigation'
            ? containerW < 640
              ? 15.2
              : 15.65
            : 15.0,
        padding: getNavPadding(map, cameraPreset),
        duration: 520,
      });
    }
  }, [cameraAction?.seq]);

  return (
    <div className="st-map-canvas-wrap relative h-full w-full overflow-hidden bg-[#FFF5F2]">
      <div ref={containerRef} className="h-full w-full" />

      {mapError && (
        <div className="absolute inset-0 z-20">
          <CorridorSvgFallbackMap
            segments={(route?.segments || []).map((seg, idx) => ({
              id: seg.id || `nav-seg-${idx}`,
              coordinates: seg.routeCoords || seg.coordinates || [],
              color: seg.driverRisk?.color || '#35E5AA',
            }))}
            landmarks={(upcomingHazards || []).map((hz) => ({
              label: hz.label,
              type: hz.kind,
              coordinates: hz.coord || hz.coordinates,
            }))}
            vehicleCoord={vehicleCoord || offCorridorCoord}
            vehicleHeading={vehicleHeading}
            selectedSegmentId={currentSegmentId}
            notice="Live 2D vector navigation · WebGL unavailable in browser"
          />
        </div>
      )}
    </div>
  );
}
