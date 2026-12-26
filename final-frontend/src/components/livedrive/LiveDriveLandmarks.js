/**
 * Lightweight Illustrated SVG Roadside Landmarks & Miniature Passenger Car Marker
 * for SpeedTwin Live Drive (MapLibre GL JS 5.24.1 WebGL1 — zero extra WebGL contexts).
 *
 * - Renders miniature architectural SVG landmarks ONLY where genuine mapped/corridor
 *   evidence exists (schools, hospitals, bus stops, village junctions, pedestrian crossings,
 *   bridges, railway crossings, speed breakers, sharp curves).
 * - Places landmarks laterally beside the highway so they never cover the route ribbon,
 *   vehicle marker, or upcoming manoeuvre.
 * - Includes screen-space collision avoidance & progressive approach/fade-out scaling.
 */

import {
  getNavVehicleMarkerSpec,
  normalizeVehicleCategory,
} from './LiveDriveVehicleArt.jsx';

const EARTH_RADIUS_M = 6371000;

/**
 * Offset a WGS84 coordinate laterally perpendicular to the local road bearing.
 * side = +1 (right of direction of travel) or -1 (left).
 */
export function offsetCoordLaterally(coord, bearingDeg = 0, offsetMeters = 28, side = 1) {
  if (!Array.isArray(coord) || coord.length < 2) return coord;
  const [lon, lat] = coord;
  const perpRad = (((bearingDeg + (side >= 0 ? 90 : -90) + 360) % 360) * Math.PI) / 180;
  const dLat = (offsetMeters * Math.cos(perpRad)) / EARTH_RADIUS_M;
  const latRad = (lat * Math.PI) / 180;
  const dLon = (offsetMeters * Math.sin(perpRad)) / (EARTH_RADIUS_M * Math.max(0.2, Math.cos(latRad)));
  return [lon + (dLon * 180) / Math.PI, lat + (dLat * 180) / Math.PI];
}

/**
 * Build the handcrafted miniature top-down vehicle DOM element for the active
 * navigation vehicle (independent of the mouse cursor).
 * Supports dynamic vehicle categories and reactive rear brake lights via `el.dataset.braking`.
 */
export function createMiniatureCarMarkerElement(vehicleCategory = 'passenger_car') {
  const kind = normalizeVehicleCategory(vehicleCategory);
  const spec = getNavVehicleMarkerSpec(kind);

  const el = document.createElement('div');
  el.className = 'st-nav-car-marker';
  el.style.width = `${spec.width}px`;
  el.style.height = `${spec.height}px`;
  el.style.pointerEvents = 'none';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.dataset.braking = 'false';
  el.dataset.vehicleCategory = kind;
  el.innerHTML = spec.svg;
  return el;
}

/**
 * Update the active road navigation marker SVG immediately when the user switches vehicle
 * category, preserving current braking state, position, and heading without interrupting playback.
 */
export function updateVehicleMarkerCategory(el, vehicleCategory = 'passenger_car') {
  if (!el) return;
  const kind = normalizeVehicleCategory(vehicleCategory);
  if (el.dataset.vehicleCategory === kind) return;

  const wasBraking = el.dataset.braking === 'true';
  const spec = getNavVehicleMarkerSpec(kind);
  el.dataset.vehicleCategory = kind;
  el.dataset.braking = 'false'; // force brake sync below after SVG swap
  el.style.width = `${spec.width}px`;
  el.style.height = `${spec.height}px`;
  el.innerHTML = spec.svg;
  updateCarMarkerBraking(el, wasBraking);
}

/**
 * Update reactive brake-light illumination on the active vehicle marker without React re-renders.
 */
export function updateCarMarkerBraking(el, isBraking) {
  if (!el) return;
  const next = isBraking ? 'true' : 'false';
  if (el.dataset.braking === next) return;
  el.dataset.braking = next;

  const halos = el.querySelectorAll('.st-nav-brake-halo');
  const lenses = el.querySelectorAll('.st-nav-brake-lens');
  const strip = el.querySelector('.st-nav-brake-strip');

  halos.forEach((h) => h.setAttribute('opacity', isBraking ? '0.68' : '0'));
  lenses.forEach((l) => l.setAttribute('fill', isBraking ? '#FF2E4D' : '#C93B54'));
  if (strip) {
    strip.setAttribute('fill', isBraking ? '#FF2E4D' : '#B83F59');
    strip.setAttribute('opacity', isBraking ? '0.96' : '0.4');
  }
}

/**
 * Build miniature architectural SVG markup for each genuinely supported landmark type.
 * Designed with soft isometric depth, layered warm shadows, ivory walls, and berry/champagne roofs.
 */
function buildLandmarkSvgArtwork(kind) {
  switch (kind) {
    case 'school':
      return `
        <svg width="46" height="44" viewBox="0 0 46 44" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="23" cy="37" rx="17" ry="4.5" fill="#452637" fill-opacity="0.18"/>
          <!-- Main schoolhouse walls -->
          <rect x="8" y="18" width="30" height="18" rx="2.5" fill="#FFFDFB" stroke="#452637" stroke-width="1.6"/>
          <!-- Pitched terracotta-strawberry roof -->
          <path d="M5.5 19L23 8.5L40.5 19H5.5Z" fill="#B83F59" stroke="#452637" stroke-width="1.6" stroke-linejoin="round"/>
          <!-- Bell gable & clock -->
          <rect x="19" y="11" width="8" height="7" rx="1.2" fill="#F5D9A6" stroke="#452637" stroke-width="1.3"/>
          <circle cx="23" cy="14.5" r="2" fill="#FFFDFB" stroke="#452637" stroke-width="1"/>
          <!-- Classroom windows & entrance -->
          <rect x="11.5" y="22.5" width="4.8" height="5" rx="1" fill="#F5D9A6" stroke="#452637" stroke-width="1.1"/>
          <rect x="29.7" y="22.5" width="4.8" height="5" rx="1" fill="#F5D9A6" stroke="#452637" stroke-width="1.1"/>
          <rect x="19.8" y="25" width="6.4" height="11" rx="1.2" fill="#FFE5E5" stroke="#452637" stroke-width="1.3"/>
          <!-- Small flag -->
          <path d="M23 8.5V3.5M23 3.8H28.5L27.2 5.6L28.5 7.4H23" stroke="#452637" stroke-width="1.2" fill="#F5D9A6"/>
        </svg>
      `;

    case 'hospital':
      return `
        <svg width="46" height="44" viewBox="0 0 46 44" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="23" cy="37" rx="16.5" ry="4.5" fill="#452637" fill-opacity="0.18"/>
          <rect x="9" y="12" width="28" height="24" rx="3" fill="#FFFDFB" stroke="#452637" stroke-width="1.6"/>
          <rect x="13" y="8" width="20" height="5" rx="1.6" fill="#FFE5E5" stroke="#452637" stroke-width="1.4"/>
          <!-- Crisp medical cross -->
          <path d="M20.8 15.5H25.2V18.8H28.5V23.2H25.2V26.5H20.8V23.2H17.5V18.8H20.8V15.5Z" fill="#B83F59" stroke="#452637" stroke-width="1.1" stroke-linejoin="round"/>
          <!-- Ground bay entrance -->
          <rect x="19.5" y="29.5" width="7" height="6.5" rx="1" fill="#F5D9A6" stroke="#452637" stroke-width="1.2"/>
        </svg>
      `;

    case 'bus_stop':
      return `
        <svg width="44" height="40" viewBox="0 0 44 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="22" cy="34" rx="15.5" ry="4" fill="#452637" fill-opacity="0.16"/>
          <!-- Shelter canopy -->
          <path d="M7 14.5L11 10.5H33L37 14.5H7Z" fill="#F5D9A6" stroke="#452637" stroke-width="1.5" stroke-linejoin="round"/>
          <!-- Shelter posts & back glass -->
          <rect x="10.5" y="14.5" width="23" height="17.5" fill="#FFFDFB" fill-opacity="0.92" stroke="#452637" stroke-width="1.5"/>
          <path d="M10.5 14.5V33M33.5 14.5V33" stroke="#452637" stroke-width="1.8" stroke-linecap="round"/>
          <!-- Bench -->
          <rect x="14" y="25.5" width="16" height="3.2" rx="1" fill="#B83F59" stroke="#452637" stroke-width="1.1"/>
          <!-- Sign post -->
          <circle cx="37.5" cy="18.5" r="3.2" fill="#B83F59" stroke="#FFFDFB" stroke-width="1.2"/>
        </svg>
      `;

    case 'junction':
      return `
        <svg width="42" height="40" viewBox="0 0 42 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="21" cy="34" rx="14" ry="4" fill="#452637" fill-opacity="0.16"/>
          <path d="M21 5L35 19L21 33L7 19L21 5Z" fill="#FFFDFB" stroke="#B83F59" stroke-width="2" stroke-linejoin="round"/>
          <path d="M21 11.5L28.5 19L21 26.5L13.5 19L21 11.5Z" fill="#F5D9A6" fill-opacity="0.45"/>
          <path d="M21 25V13.5M21 18.8L26 15.8M21 18.8L16 15.8" stroke="#452637" stroke-width="2.1" stroke-linecap="round"/>
        </svg>
      `;

    case 'pedestrian':
      return `
        <svg width="42" height="40" viewBox="0 0 42 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="21" cy="34" rx="14" ry="4" fill="#452637" fill-opacity="0.16"/>
          <rect x="7.5" y="7.5" width="27" height="24" rx="5" fill="#FFFDFB" stroke="#452637" stroke-width="1.6"/>
          <circle cx="21" cy="13.2" r="2.1" fill="#452637"/>
          <path d="M21 15.8V21.5M21 17.5L17.5 19.6M21 17.5L24.5 19.4M21 21.5L18.5 25.5M21 21.5L23.8 25.5" stroke="#452637" stroke-width="1.7" stroke-linecap="round"/>
          <path d="M12 28H15.5M19 28H23M26.5 28H30" stroke="#B83F59" stroke-width="2" stroke-linecap="round"/>
        </svg>
      `;

    case 'speed_breaker':
      return `
        <svg width="40" height="36" viewBox="0 0 40 36" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="20" cy="30.5" rx="13.5" ry="3.5" fill="#452637" fill-opacity="0.16"/>
          <path d="M20 5L34 28H6L20 5Z" fill="#FFFDFB" stroke="#B83F59" stroke-width="2" stroke-linejoin="round"/>
          <path d="M12.5 24H15.5C17 20 23 20 24.5 24H27.5" fill="#F5D9A6" stroke="#452637" stroke-width="1.8" stroke-linecap="round"/>
        </svg>
      `;

    case 'railway_crossing':
      return `
        <svg width="42" height="40" viewBox="0 0 42 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="21" cy="34" rx="14" ry="4" fill="#452637" fill-opacity="0.16"/>
          <rect x="8" y="8" width="26" height="24" rx="5" fill="#FFFDFB" stroke="#B83F59" stroke-width="1.8"/>
          <path d="M13 26L29 14M29 26L13 14" stroke="#452637" stroke-width="2.2" stroke-linecap="round"/>
          <path d="M12 27.5H30" stroke="#F5D9A6" stroke-width="2.2" stroke-linecap="round"/>
        </svg>
      `;

    case 'sharp_curve':
      return `
        <svg width="40" height="38" viewBox="0 0 40 38" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="20" cy="32.5" rx="13" ry="3.5" fill="#452637" fill-opacity="0.16"/>
          <rect x="7" y="7" width="26" height="22" rx="4.5" fill="#F5D9A6" stroke="#452637" stroke-width="1.6"/>
          <path d="M14 13L20.5 18L14 23" stroke="#452637" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M21 13L27.5 18L21 23" stroke="#B83F59" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      `;

    default:
      return `
        <svg width="40" height="38" viewBox="0 0 40 38" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="20" cy="32.5" rx="13" ry="3.5" fill="#452637" fill-opacity="0.16"/>
          <path d="M20 5L34 29H6L20 5Z" fill="#FFFDFB" stroke="#B83F59" stroke-width="2" stroke-linejoin="round"/>
          <path d="M20 13.5V21" stroke="#452637" stroke-width="2.3" stroke-linecap="round"/>
          <circle cx="20" cy="24.8" r="1.5" fill="#B83F59"/>
        </svg>
      `;
  }
}

/**
 * Create a lightweight DOM marker element for an illustrated roadside landmark.
 */
export function createLandmarkMarkerElement(hazard, onSelect) {
  const wrap = document.createElement('div');
  wrap.className = 'st-roadside-landmark';
  wrap.style.pointerEvents = 'auto';
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.alignItems = 'center';
  wrap.style.transition = 'opacity 220ms ease, transform 240ms cubic-bezier(0.16, 1, 0.3, 1)';
  wrap.style.willChange = 'transform, opacity';
  wrap.dataset.interactive = 'true';

  const shortLabel =
    hazard.kind === 'school'
      ? 'School'
      : hazard.kind === 'hospital'
        ? 'Hospital'
        : hazard.kind === 'bus_stop'
          ? 'Bus stop'
          : hazard.kind === 'junction'
            ? 'Junction'
            : hazard.kind === 'pedestrian'
              ? 'Crossing'
              : hazard.kind === 'speed_breaker'
                ? 'Hump'
                : hazard.kind === 'sharp_curve'
                  ? 'Curve'
                  : hazard.kind === 'railway_crossing'
                    ? 'Rail'
                    : 'Caution';

  wrap.innerHTML = `
    <div class="st-lm-card" style="display:flex;flex-direction:column;align-items:center;gap:2px;">
      <div style="filter:drop-shadow(0 6px 10px rgba(69,38,55,0.22));line-height:0;">
        ${buildLandmarkSvgArtwork(hazard.kind)}
      </div>
      <div class="st-lm-tag" style="display:inline-flex;align-items:center;gap:4px;padding:1.5px 6px;border-radius:6px;background:rgba(255,253,251,0.95);border:1px solid #E3A7AF;color:#452637;font-family:'DM Sans',sans-serif;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 3px 8px rgba(69,38,55,0.14);">
        <span>${shortLabel}</span>
        <span class="st-lm-dist" style="font-family:monospace;color:#B83F59;font-weight:800;"></span>
      </div>
    </div>
  `;

  if (typeof onSelect === 'function') {
    wrap.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelect(hazard.id);
    });
  }

  return wrap;
}

/**
 * Create miniature checkered finish-line medallion at route destination.
 */
export function createDestinationFinishElement() {
  const el = document.createElement('div');
  el.style.width = '34px';
  el.style.height = '34px';
  el.style.pointerEvents = 'none';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.innerHTML = `
    <svg width="34" height="34" viewBox="0 0 34 34" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 5px 10px rgba(69,38,55,0.28));">
      <circle cx="17" cy="17" r="14" fill="#FFFDFB" stroke="#452637" stroke-width="2.2"/>
      <circle cx="17" cy="17" r="10.5" fill="#FFE5E5" stroke="#B83F59" stroke-width="1.2"/>
      <path d="M12.5 10.5V23.5" stroke="#452637" stroke-width="1.8" stroke-linecap="round"/>
      <rect x="13.3" y="10.8" width="9.5" height="6.8" rx="1" fill="#FFFDFB" stroke="#452637" stroke-width="1.2"/>
      <rect x="13.6" y="11.1" width="3" height="3.1" fill="#452637"/>
      <rect x="19.6" y="11.1" width="2.9" height="3.1" fill="#452637"/>
      <rect x="16.6" y="14.2" width="3" height="3.1" fill="#B83F59"/>
    </svg>
  `;
  return el;
}
