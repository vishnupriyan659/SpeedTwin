import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { NAV_BASEMAP_STYLES, DRIVER_RISK_META } from '../engine/liveDriveNavRoute.js';
import { SATELLITE_PROVIDER } from '../adapters/tileTextureLoader.js';

if (typeof window !== 'undefined' && typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
}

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

function buildFallbackDaytimeStyle() {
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
      {
        id: 'osm-fallback',
        type: 'raster',
        source: 'osmFallback',
        paint: { 'raster-saturation': -0.05, 'raster-brightness-min': 0.04 },
      },
    ],
  };
}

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

  // Light grey building footprints
  safePaint('building', 'fill-color', '#E4E8EC');
  safePaint('building', 'fill-outline-color', '#CFD6DE');
  safePaint('building-3d', 'fill-extrusion-color', '#E4E8EC');
  safePaint('building-3d', 'fill-extrusion-opacity', 0.72);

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
 * Build larger, premium Google Maps daytime blue directional navigation arrow
 * with crisp white outline, subtle forward heading glow, and realistic daytime shadow.
 */
function createVehicleArrowElement() {
  const el = document.createElement('div');
  el.style.width = '66px';
  el.style.height = '66px';
  el.style.pointerEvents = 'none';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.innerHTML = `
    <svg width="66" height="66" viewBox="0 0 66 66" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 6px 12px rgba(15, 39, 64, 0.34));">
      <!-- Soft forward heading cone -->
      <path d="M33 2L51 27H15L33 2Z" fill="url(#stDayBeamGrad)" opacity="0.48"/>
      <!-- Outer white medallion ring + vibrant navigation blue core -->
      <circle cx="33" cy="35" r="21.5" fill="url(#stDayBlueCore)" stroke="#FFFFFF" stroke-width="4.2"/>
      <!-- Crisp white directional navigation arrow -->
      <path d="M33 19.5L44 43.2L33 37.6L22 43.2L33 19.5Z" fill="#FFFFFF"/>
      <defs>
        <linearGradient id="stDayBeamGrad" x1="33" y1="2" x2="33" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#1A73E8" stop-opacity="0"/>
          <stop offset="100%" stop-color="#1A73E8" stop-opacity="0.72"/>
        </linearGradient>
        <linearGradient id="stDayBlueCore" x1="33" y1="13" x2="33" y2="57" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#2E8BFF"/>
          <stop offset="100%" stop-color="#1A73E8"/>
        </linearGradient>
      </defs>
    </svg>
  `;
  return el;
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
  const styleReadyRef = useRef(false);
  const currentBasemapRef = useRef(basemapId);
  const smoothedCamBearingRef = useRef(vehicleHeading || 0);
  const targetZoomRef = useRef(null);
  const cameraEaseUntilRef = useRef(0);
  const lastGeoJsonSyncRef = useRef({ time: 0, routeId: null, segId: null, distM: -1 });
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

    // 2. Optional Esri Satellite raster layer (placed below labels & route layers)
    if (styleCfg.isSatellite) {
      if (!map.getSource(SOURCE_IDS.satellite)) {
        map.addSource(SOURCE_IDS.satellite, {
          type: 'raster',
          tiles: [SATELLITE_PROVIDER.tileUrlTemplate],
          tileSize: 256,
          minzoom: 10,
          maxzoom: 18,
          attribution: SATELLITE_PROVIDER.attribution,
        });
      }
      if (!map.getLayer(LAYER_IDS.satellite)) {
        // Place below labels so street/village names stay readable over satellite imagery
        const styleLayers = map.getStyle()?.layers || [];
        const firstSymbol = styleLayers.find((l) => l.type === 'symbol')?.id;
        map.addLayer(
          {
            id: LAYER_IDS.satellite,
            type: 'raster',
            source: SOURCE_IDS.satellite,
            paint: {
              'raster-opacity': 0.94,
              'raster-contrast': 0.06,
              'raster-saturation': 0.04,
            },
          },
          firstSymbol
        );
      }
    } else if (map.getLayer(LAYER_IDS.satellite)) {
      map.removeLayer(LAYER_IDS.satellite);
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

    // 6. Muted completed route overlay behind vehicle (soft light slate in daytime mode)
    if (!map.getLayer(LAYER_IDS.completed)) {
      map.addLayer({
        id: LAYER_IDS.completed,
        type: 'line',
        source: SOURCE_IDS.completed,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#94A3B8',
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
          'line-opacity': 0.82,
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
    if (preset === 'navigation') {
      return {
        top: Math.round(h * 0.36),
        bottom: Math.round(h * 0.06),
        left: 0,
        right: 0,
      };
    }
    if (preset === 'topdown') {
      return {
        top: Math.round(h * 0.1),
        bottom: Math.round(h * 0.16),
        left: 0,
        right: 0,
      };
    }
    // Overview
    return {
      top: 96,
      bottom: w < 640 ? 210 : 175,
      left: w < 640 ? 32 : 56,
      right: w < 640 ? 58 : 74,
    };
  };

  // Mount persistent MapLibre GL JS instance ONCE
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialStyle =
      NAV_BASEMAP_STYLES[latestRef.current.basemapId]?.styleUrl ||
      NAV_BASEMAP_STYLES.daytime.styleUrl;

    const initialCenter = latestRef.current.vehicleCoord || [79.515, 11.933];
    const initialBearing =
      latestRef.current.orientationMode === 'heading' ? latestRef.current.vehicleHeading || 0 : 0;

    let map;
    try {
      map = new maplibregl.Map({
        container,
        style: initialStyle,
        center: initialCenter,
        zoom: 16.0,
        pitch: 52,
        bearing: initialBearing,
        maxPitch: 68,
        minZoom: 4,
        maxZoom: 19,
        antialias: true,
        attributionControl: false,
        dragRotate: true,
        touchZoomRotate: true,
        touchPitch: true,
      });
    } catch (err) {
      setMapError(err?.message || 'Unable to initialize MapLibre navigation canvas.');
      return;
    }

    mapRef.current = map;
    currentBasemapRef.current = latestRef.current.basemapId;
    smoothedCamBearingRef.current = initialBearing;

    // Professional white & electric-blue navigation arrow marker aligned to road pitch/heading
    const arrowEl = createVehicleArrowElement();
    const vehicleMarker = new maplibregl.Marker({
      element: arrowEl,
      rotationAlignment: 'map',
      pitchAlignment: 'map',
      anchor: 'center',
    })
      .setLngLat(initialCenter)
      .setRotation(latestRef.current.vehicleHeading || 0)
      .addTo(map);
    vehicleMarkerRef.current = vehicleMarker;

    // Off-corridor live GPS blue dot (added only when user is outside corridor)
    const gpsDotEl = createOffCorridorGpsElement();
    const offCorridorMarker = new maplibregl.Marker({
      element: gpsDotEl,
      anchor: 'center',
    });
    offCorridorMarkerRef.current = offCorridorMarker;

    map.on('style.load', () => {
      styleReadyRef.current = true;
      ensureNavLayers(map);
      // Apply initial below-centre padding immediately on load
      if (latestRef.current.cameraPreset === 'navigation' && latestRef.current.followEnabled) {
        map.jumpTo({
          center: latestRef.current.offCorridorCoord || latestRef.current.vehicleCoord || initialCenter,
          padding: getNavPadding(map, 'navigation'),
        });
      }
    });

    // Clean style fallback if OpenFreeMap vector style fails due to network block
    let fallbackApplied = false;
    map.on('error', (e) => {
      const msg = e?.error?.message || '';
      if (!fallbackApplied && !styleReadyRef.current && /fetch|network|style|failed/i.test(msg)) {
        fallbackApplied = true;
        map.setStyle(buildFallbackDaytimeStyle());
      }
    });

    // Detect genuine user manual interaction (pauses auto-follow & highlights Re-centre)
    const handleManualGesture = (e) => {
      if (e?.originalEvent) {
        latestRef.current.onManualInteract?.();
      }
    };
    map.on('dragstart', handleManualGesture);
    map.on('rotatestart', handleManualGesture);
    map.on('pitchstart', handleManualGesture);
    map.on('wheel', handleManualGesture);

    // Report live map bearing for the right-side Compass icon
    map.on('rotate', () => {
      latestRef.current.onBearingChange?.(map.getBearing());
    });
    map.on('move', () => {
      latestRef.current.onBearingChange?.(map.getBearing());
    });

    // Click handler on upcoming hazard markers
    map.on('click', LAYER_IDS.hazardsCore, (e) => {
      const feat = e.features?.[0];
      if (feat?.properties?.id) {
        latestRef.current.onSelectHazard?.(feat.properties.id);
      }
    });
    map.on('mouseenter', LAYER_IDS.hazardsCore, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', LAYER_IDS.hazardsCore, () => {
      map.getCanvas().style.cursor = '';
    });

    // Click handler on alternative routes to switch active route directly on map
    map.on('click', LAYER_IDS.alternativesCore, (e) => {
      const feat = e.features?.[0];
      if (feat?.properties?.routeId) {
        latestRef.current.onSelectAlternativeRoute?.(feat.properties.routeId);
      }
    });
    map.on('mouseenter', LAYER_IDS.alternativesCore, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', LAYER_IDS.alternativesCore, () => {
      map.getCanvas().style.cursor = '';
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
    ro.observe(container);

    return () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      ro.disconnect();
      vehicleMarker.remove();
      offCorridorMarker.remove();
      map.remove();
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
      // Same vector style URL (daytime <-> satellite): toggle raster layer cleanly while keeping all route overlays intact
      ensureNavLayers(map);
    } else {
      styleReadyRef.current = false;
      map.setStyle(nextCfg.styleUrl);
    }
  }, [basemapId]);

  // Sync GeoJSON sources (throttled lightly during continuous 60fps travel for smooth WebGL)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !route) return;

    const now = performance.now();
    const last = lastGeoJsonSyncRef.current;
    const routeChanged = last.routeId !== route.id;
    const segChanged = last.segId !== currentSegmentId;
    const movedEnough = Math.abs(vehicleDistM - last.distM) >= 6;
    const timeElapsed = now - last.time >= 120;

    if (!routeChanged && !segChanged && !(movedEnough && timeElapsed)) return;

    lastGeoJsonSyncRef.current = {
      time: now,
      routeId: route.id,
      segId: currentSegmentId,
      distM: vehicleDistM,
    };

    const data = buildRouteGeoJson(route, vehicleDistM, currentSegmentId, upcomingHazards);
    map.getSource(SOURCE_IDS.segments)?.setData(data.segments);
    map.getSource(SOURCE_IDS.completed)?.setData(data.completed);
    map.getSource(SOURCE_IDS.activeSegment)?.setData(data.activeSegment);
    map.getSource(SOURCE_IDS.upcomingLine)?.setData(data.upcomingLine);
    map.getSource(SOURCE_IDS.boundaries)?.setData(data.boundaries);
    map.getSource(SOURCE_IDS.hazards)?.setData(data.hazards);
    map.getSource(SOURCE_IDS.endpoints)?.setData(data.endpoints);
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
  }, [route, alternativeRoutes, vehicleDistM, currentSegmentId, upcomingHazards]);

  // Update vehicle navigation arrow marker & off-corridor live GPS indicator at full 60fps
  useEffect(() => {
    const map = mapRef.current;
    const vehicleMarker = vehicleMarkerRef.current;
    const offMarker = offCorridorMarkerRef.current;
    if (!map || !vehicleMarker || !offMarker) return;

    const arrowEl = vehicleMarker.getElement();

    if (offCorridorCoord) {
      // User has a genuine GPS fix outside the assessed corridor: show their actual location
      // with both the GPS pulse halo and the directional navigation arrow (never leave a simulated arrow on the corridor).
      arrowEl.style.display = '';
      arrowEl.style.opacity = '1';
      vehicleMarker.setLngLat(offCorridorCoord);
      vehicleMarker.setRotation(vehicleHeading || 0);
      offMarker.setLngLat(offCorridorCoord).addTo(map);
    } else if (vehicleCoord) {
      arrowEl.style.display = '';
      arrowEl.style.opacity = '1';
      vehicleMarker.setLngLat(vehicleCoord);
      vehicleMarker.setRotation(vehicleHeading || 0);
      offMarker.remove();
    } else {
      // Live GPS acquiring / denied / errored: hide marker completely so no simulated position appears
      arrowEl.style.display = 'none';
      offMarker.remove();
    }
  }, [vehicleCoord, vehicleHeading, offCorridorCoord]);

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
      (smoothedCamBearingRef.current + bearingDelta * 0.16 + 360) % 360;

    const targetPitch = cameraPreset === 'navigation' ? 52 : 0;
    const containerW = map.getContainer()?.clientWidth || 1024;
    const defaultZoom = offCorridorCoord
      ? 14.2
      : cameraPreset === 'navigation'
        ? containerW < 640
          ? 15.8
          : 16.3
        : 15.4;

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
          pitch: 16,
          bearing: 0,
          duration: 680,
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
      pitch: cameraPreset === 'navigation' ? 52 : 0,
      zoom: offCorridorCoord
        ? 14.2
        : cameraPreset === 'navigation'
          ? containerW < 640
            ? 15.8
            : 16.3
          : 15.4,
      padding: getNavPadding(map, cameraPreset),
      duration: 550,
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
        pitch: cameraPreset === 'navigation' ? 52 : 0,
        zoom: offCorridorCoord
          ? 14.2
          : cameraPreset === 'navigation'
            ? containerW < 640
              ? 15.8
              : 16.3
            : 15.4,
        padding: getNavPadding(map, cameraPreset),
        duration: 520,
      });
    }
  }, [cameraAction?.seq]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#F4F6F4]">
      <div ref={containerRef} className="h-full w-full" />

      {mapError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#F4F6F4]/95 p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-[#FF4757]/35 bg-white p-5 text-sm text-[#0B1F33] shadow-xl">
            <p className="font-bold text-[#BE123C]">Navigation map unavailable</p>
            <p className="mt-1.5 text-xs text-[#475569]">{mapError}</p>
          </div>
        </div>
      )}
    </div>
  );
}
