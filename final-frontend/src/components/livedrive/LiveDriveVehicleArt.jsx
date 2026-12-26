import React from 'react';

/**
 * Handcrafted Top-Down Miniature Vehicle Illustrations for SpeedTwin Live Drive
 *
 * Provides lightweight pure SVG artwork for BOTH:
 * 1. MapLibre navigation vehicle markers (vertical North-up orientation, reactive brake lights)
 * 2. CustomNavigationCursor (horizontal +X orientation, nose hotspot locked at (0, 0),
 *    steering front wheel(s), headlight acknowledgement cones, click flash, speed lines)
 *
 * Supported vehicle categories (matching VEHICLE_CATEGORIES + optional auto_rickshaw):
 * - passenger_car    : Elegant miniature two-door coupe
 * - two_wheeler      : Detailed motorcycle with helmeted rider
 * - auto_rickshaw    : Recognisable yellow and black three-wheeler
 * - light_commercial : Compact delivery van (LCV)
 * - bus              : Elongated passenger transit bus with miniature side windows
 * - heavy_truck      : Detailed articulated heavy tractor cabin + cargo compartment
 */

export function normalizeVehicleCategory(category) {
  const raw = String(category || 'passenger_car').trim().toLowerCase();
  if (raw === 'two_wheeler' || raw === 'motorcycle' || raw === 'bike') return 'two_wheeler';
  if (raw === 'auto_rickshaw' || raw === 'auto' || raw === 'three_wheeler') return 'auto_rickshaw';
  if (raw === 'light_commercial' || raw === 'lcv' || raw === 'van') return 'light_commercial';
  if (raw === 'bus' || raw === 'transit_bus') return 'bus';
  if (raw === 'heavy_truck' || raw === 'truck' || raw === 'hgv') return 'heavy_truck';
  return 'passenger_car';
}

/**
 * Return vertical (North-up) handcrafted SVG markup and container dimensions
 * for the active MapLibre navigation vehicle marker.
 * Every variant exposes `.st-nav-brake-halo`, `.st-nav-brake-lens`, and `.st-nav-brake-strip`
 * so `updateCarMarkerBraking(el, isBraking)` works uniformly with zero React re-renders.
 */
export function getNavVehicleMarkerSpec(vehicleCategory = 'passenger_car') {
  const kind = normalizeVehicleCategory(vehicleCategory);

  switch (kind) {
    case 'two_wheeler':
      return {
        width: 44,
        height: 66,
        svg: `
          <svg width="44" height="66" viewBox="0 0 44 66" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow: visible;">
            <defs>
              <linearGradient id="stNavMotoBeam" x1="22" y1="0" x2="22" y2="19" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#F5D9A6" stop-opacity="0"/>
                <stop offset="100%" stop-color="#F5D9A6" stop-opacity="0.68"/>
              </linearGradient>
              <linearGradient id="stNavMotoTank" x1="16" y1="22" x2="28" y2="38" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFF7F4"/>
                <stop offset="55%" stop-color="#F5D9A6"/>
                <stop offset="100%" stop-color="#E3A7AF"/>
              </linearGradient>
            </defs>

            <!-- Single focused forward headlamp cone -->
            <path d="M22 15L14 1H30L22 15Z" fill="url(#stNavMotoBeam)"/>

            <!-- Ground contact shadow -->
            <ellipse cx="22.8" cy="36.5" rx="9.5" ry="20.5" fill="#452637" fill-opacity="0.22"/>

            <!-- Twin chrome/dark exhaust mufflers -->
            <rect x="14.6" y="42" width="2.5" height="12.5" rx="1.2" fill="#6E4458" stroke="#452637" stroke-width="0.9"/>
            <rect x="26.9" y="42" width="2.5" height="12.5" rx="1.2" fill="#6E4458" stroke="#452637" stroke-width="0.9"/>

            <!-- Front and rear motorcycle tyres -->
            <rect x="19.6" y="13.5" width="4.8" height="11.5" rx="2.3" fill="#2A1622" stroke="#452637" stroke-width="0.9"/>
            <rect x="19.1" y="45.5" width="5.8" height="12.5" rx="2.7" fill="#2A1622" stroke="#452637" stroke-width="0.9"/>

            <!-- Front mudguard & fork crown -->
            <rect x="19.9" y="15.2" width="4.2" height="6.2" rx="2" fill="#B83F59" stroke="#452637" stroke-width="0.9"/>

            <!-- Wide handlebar, grips & compact wing mirrors -->
            <path d="M11.8 24.4C15.4 21.8 28.6 21.8 32.2 24.4" stroke="#452637" stroke-width="2.4" stroke-linecap="round"/>
            <rect x="9.6" y="23.2" width="3.8" height="2.2" rx="1" fill="#2A1622"/>
            <rect x="30.6" y="23.2" width="3.8" height="2.2" rx="1" fill="#2A1622"/>
            <ellipse cx="12.2" cy="20.4" rx="2.2" ry="1.4" fill="#FFFDFB" stroke="#452637" stroke-width="1"/>
            <ellipse cx="31.8" cy="20.4" rx="2.2" ry="1.4" fill="#FFFDFB" stroke="#452637" stroke-width="1"/>

            <!-- Headlight housing -->
            <ellipse cx="22" cy="18.2" rx="3.1" ry="2.2" fill="#F5D9A6" stroke="#452637" stroke-width="1.15"/>

            <!-- Sculpted teardrop fuel tank & seat tail -->
            <path d="M17.2 25.4C17.2 22.8 26.8 22.8 26.8 25.4L25.8 35.6C24.4 37.2 19.6 37.2 18.2 35.6L17.2 25.4Z" fill="url(#stNavMotoTank)" stroke="#452637" stroke-width="1.4"/>
            <rect x="18.6" y="36.2" width="6.8" height="14.8" rx="3.2" fill="#3B1E2E" stroke="#452637" stroke-width="1.2"/>

            <!-- Helmeted rider (arms reaching handlebars, tailored jacket shoulders, full-face helmet + visor) -->
            <path d="M14.2 33.4C14.8 28.4 13.4 26.2 12.2 24.6M29.8 33.4C29.2 28.4 30.6 26.2 31.8 24.6" stroke="#B83F59" stroke-width="3.2" stroke-linecap="round"/>
            <path d="M14.2 33.4C14.8 28.4 13.4 26.2 12.2 24.6M29.8 33.4C29.2 28.4 30.6 26.2 31.8 24.6" stroke="#452637" stroke-width="1" stroke-linecap="round"/>
            <ellipse cx="22" cy="35.6" rx="8.1" ry="5.1" fill="#B83F59" stroke="#452637" stroke-width="1.45"/>
            <!-- Helmet dome -->
            <circle cx="22" cy="33.8" r="5.3" fill="#FFFDFB" stroke="#452637" stroke-width="1.5"/>
            <!-- Racing stripe on helmet -->
            <rect x="21" y="29" width="2" height="9.4" rx="1" fill="#F5D9A6"/>
            <!-- Curved dark visor facing forward -->
            <path d="M17.9 31.4C19.4 29.2 24.6 29.2 26.1 31.4C24.4 30.6 19.6 30.6 17.9 31.4Z" fill="#452637"/>

            <!-- Rear brake light glow & tail lens -->
            <ellipse class="st-nav-brake-halo" cx="22" cy="54.2" rx="5.5" ry="3.4" fill="#FF3B5C" opacity="0"/>
            <rect class="st-nav-brake-lens" x="19.4" y="51.2" width="5.2" height="2.4" rx="1.1" fill="#C93B54" stroke="#452637" stroke-width="0.9"/>
            <rect class="st-nav-brake-strip" x="20.4" y="50.2" width="3.2" height="1.1" rx="0.5" fill="#B83F59" opacity="0.4"/>
          </svg>
        `,
      };

    case 'auto_rickshaw':
      return {
        width: 48,
        height: 68,
        svg: `
          <svg width="48" height="68" viewBox="0 0 48 68" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow: visible;">
            <defs>
              <linearGradient id="stNavAutoBeam" x1="24" y1="0" x2="24" y2="18" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#F5D9A6" stop-opacity="0"/>
                <stop offset="100%" stop-color="#F5D9A6" stop-opacity="0.64"/>
              </linearGradient>
              <linearGradient id="stNavAutoCanopy" x1="14" y1="26" x2="34" y2="54" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#2E2228"/>
                <stop offset="100%" stop-color="#45333C"/>
              </linearGradient>
            </defs>

            <!-- Single central front headlamp beam -->
            <path d="M24 14L14 1H34L24 14Z" fill="url(#stNavAutoBeam)"/>

            <!-- Ground shadow -->
            <ellipse cx="24.8" cy="39" rx="13.5" ry="20.5" fill="#452637" fill-opacity="0.22"/>

            <!-- Three-wheeler tyres: 1 single front wheel, 2 rear wheels -->
            <rect x="21.5" y="13.5" width="5" height="8.5" rx="2.2" fill="#23161D"/>
            <rect x="10.4" y="45" width="3.8" height="9.2" rx="1.6" fill="#23161D"/>
            <rect x="33.8" y="45" width="3.8" height="9.2" rx="1.6" fill="#23161D"/>

            <!-- Side mirrors -->
            <path d="M14.2 26.5L10.4 27.6V29.2L14.2 28.8Z" fill="#F8C94C" stroke="#2D1D25" stroke-width="1"/>
            <path d="M33.8 26.5L37.6 27.6V29.2L33.8 28.8Z" fill="#F8C94C" stroke="#2D1D25" stroke-width="1"/>

            <!-- Classic tapered yellow lower body -->
            <path d="M20.2 16.5C22 14.8 26 14.8 27.8 16.5L34.4 26.2C35.2 27.6 35.6 30.2 35.6 33.4V51.8C35.6 54.4 33.8 56.2 31.2 56.2H16.8C14.2 56.2 12.4 54.4 12.4 51.8V33.4C12.4 30.2 12.8 27.6 13.6 26.2L20.2 16.5Z" fill="#F8C94C" stroke="#2D1D25" stroke-width="1.65" stroke-linejoin="round"/>

            <!-- Curved front windscreen -->
            <path d="M16.2 24.4C18.6 22 29.4 22 31.8 24.4L30.8 29.2C28.4 28.4 19.6 28.4 17.2 29.2L16.2 24.4Z" fill="#3D2634" stroke="#2D1D25" stroke-width="1.1"/>
            <path d="M18.6 25.2L23.5 24.5L22.2 27.8L18.2 28Z" fill="#FFFDFB" fill-opacity="0.26"/>

            <!-- Recognisable black soft-top canopy roof with yellow front brow & folded ribs -->
            <rect x="14.2" y="29.4" width="19.6" height="23.4" rx="4.2" fill="url(#stNavAutoCanopy)" stroke="#23161D" stroke-width="1.2"/>
            <line x1="15.6" y1="36.5" x2="32.4" y2="36.5" stroke="#F8C94C" stroke-opacity="0.45" stroke-width="1.1" stroke-linecap="round"/>
            <line x1="15.6" y1="44.2" x2="32.4" y2="44.2" stroke="#F8C94C" stroke-opacity="0.45" stroke-width="1.1" stroke-linecap="round"/>

            <!-- Single central round headlamp -->
            <circle cx="24" cy="17.2" r="2.6" fill="#FFF9E6" stroke="#2D1D25" stroke-width="1"/>

            <!-- Rear brake light glow & tail lenses -->
            <ellipse class="st-nav-brake-halo" cx="16.8" cy="57" rx="4.2" ry="2.8" fill="#FF3B5C" opacity="0"/>
            <ellipse class="st-nav-brake-halo" cx="31.2" cy="57" rx="4.2" ry="2.8" fill="#FF3B5C" opacity="0"/>
            <rect class="st-nav-brake-lens" x="14.8" y="54.4" width="4.4" height="2.2" rx="1" fill="#C93B54" stroke="#2D1D25" stroke-width="0.8"/>
            <rect class="st-nav-brake-lens" x="28.8" y="54.4" width="4.4" height="2.2" rx="1" fill="#C93B54" stroke="#2D1D25" stroke-width="0.8"/>
            <rect class="st-nav-brake-strip" x="21" y="53.6" width="6" height="1.4" rx="0.7" fill="#B83F59" opacity="0.4"/>
          </svg>
        `,
      };

    case 'light_commercial':
      return {
        width: 54,
        height: 80,
        svg: `
          <svg width="54" height="80" viewBox="0 0 54 80" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow: visible;">
            <defs>
              <linearGradient id="stNavLcvBeam" x1="27" y1="0" x2="27" y2="19" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#F5D9A6" stop-opacity="0"/>
                <stop offset="100%" stop-color="#F5D9A6" stop-opacity="0.62"/>
              </linearGradient>
              <linearGradient id="stNavLcvBody" x1="14" y1="14" x2="40" y2="66" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFFDFB"/>
                <stop offset="100%" stop-color="#F8E2D8"/>
              </linearGradient>
            </defs>

            <!-- Forward headlamp cones -->
            <path d="M16 15L9 1H23L20 15H16Z" fill="url(#stNavLcvBeam)"/>
            <path d="M38 15L45 1H31L34 15H38Z" fill="url(#stNavLcvBeam)"/>

            <!-- Ground shadow -->
            <ellipse cx="27.8" cy="43" rx="15.8" ry="26.5" fill="#452637" fill-opacity="0.22"/>

            <!-- 4 Van Tyres -->
            <rect x="10.8" y="21.5" width="4" height="9.8" rx="1.6" fill="#2A1622"/>
            <rect x="39.2" y="21.5" width="4" height="9.8" rx="1.6" fill="#2A1622"/>
            <rect x="10.8" y="50.5" width="4" height="9.8" rx="1.6" fill="#2A1622"/>
            <rect x="39.2" y="50.5" width="4" height="9.8" rx="1.6" fill="#2A1622"/>

            <!-- Utility wing mirrors -->
            <path d="M13.5 23.2L9.2 24.4V27.2L13.5 26.8Z" fill="#FFFDFB" stroke="#452637" stroke-width="1.2"/>
            <path d="M40.5 23.2L44.8 24.4V27.2L40.5 26.8Z" fill="#FFFDFB" stroke="#452637" stroke-width="1.2"/>

            <!-- Compact Delivery Van Chassis -->
            <rect x="13.5" y="14" width="27" height="52.5" rx="6.5" fill="url(#stNavLcvBody)" stroke="#452637" stroke-width="1.75"/>

            <!-- Short Forward Cab Windshield -->
            <path d="M16.4 21.8C19 19.4 35 19.4 37.6 21.8L36.5 28.4C33.8 27.6 20.2 27.6 17.5 28.4L16.4 21.8Z" fill="#452637" stroke="#452637" stroke-width="1"/>
            <path d="M18.8 22.6L25.4 21.8L23.8 26.4L18.4 26.6Z" fill="#FFFDFB" fill-opacity="0.22"/>

            <!-- Cab-to-Cargo Bulkhead & Ribbed Delivery Roof -->
            <line x1="15.2" y1="32.5" x2="38.8" y2="32.5" stroke="#B83F59" stroke-width="1.4" stroke-opacity="0.55"/>
            <rect x="16.2" y="34.8" width="21.6" height="27.2" rx="2.6" fill="#FFF7F4" stroke="#E3A7AF" stroke-width="1.15"/>
            <!-- Subtle roof ribs + strawberry logistics stripe -->
            <line x1="20.4" y1="37.2" x2="20.4" y2="59.6" stroke="#E3A7AF" stroke-width="1.1" stroke-linecap="round"/>
            <line x1="27" y1="37.2" x2="27" y2="59.6" stroke="#B83F59" stroke-opacity="0.45" stroke-width="1.8" stroke-linecap="round"/>
            <line x1="33.6" y1="37.2" x2="33.6" y2="59.6" stroke="#E3A7AF" stroke-width="1.1" stroke-linecap="round"/>
            <!-- Rear twin barn-door seam -->
            <line x1="27" y1="62.2" x2="27" y2="66.2" stroke="#452637" stroke-width="1.2"/>

            <!-- Front headlamps -->
            <rect x="15.8" y="14.6" width="5.2" height="2.4" rx="1" fill="#F5D9A6" stroke="#452637" stroke-width="0.9"/>
            <rect x="33" y="14.6" width="5.2" height="2.4" rx="1" fill="#F5D9A6" stroke="#452637" stroke-width="0.9"/>

            <!-- Rear brake light glow & lenses -->
            <ellipse class="st-nav-brake-halo" cx="18.2" cy="66.8" rx="4.6" ry="3.2" fill="#FF3B5C" opacity="0"/>
            <ellipse class="st-nav-brake-halo" cx="35.8" cy="66.8" rx="4.6" ry="3.2" fill="#FF3B5C" opacity="0"/>
            <rect class="st-nav-brake-lens" x="15.8" y="64.2" width="4.8" height="2.2" rx="0.9" fill="#C93B54" stroke="#452637" stroke-width="0.8"/>
            <rect class="st-nav-brake-lens" x="33.4" y="64.2" width="4.8" height="2.2" rx="0.9" fill="#C93B54" stroke="#452637" stroke-width="0.8"/>
            <rect class="st-nav-brake-strip" x="23.2" y="63.4" width="7.6" height="1.5" rx="0.7" fill="#B83F59" opacity="0.4"/>
          </svg>
        `,
      };

    case 'bus':
      return {
        width: 56,
        height: 98,
        svg: `
          <svg width="56" height="98" viewBox="0 0 56 98" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow: visible;">
            <defs>
              <linearGradient id="stNavBusBeam" x1="28" y1="0" x2="28" y2="18" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#F5D9A6" stop-opacity="0"/>
                <stop offset="100%" stop-color="#F5D9A6" stop-opacity="0.62"/>
              </linearGradient>
              <linearGradient id="stNavBusRoof" x1="15" y1="14" x2="41" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFFDFB"/>
                <stop offset="55%" stop-color="#FFEAE8"/>
                <stop offset="100%" stop-color="#F6CED4"/>
              </linearGradient>
            </defs>

            <!-- Forward headlamp cones -->
            <path d="M16.5 14L9 0H23.5L20.5 14H16.5Z" fill="url(#stNavBusBeam)"/>
            <path d="M39.5 14L47 0H32.5L35.5 14H39.5Z" fill="url(#stNavBusBeam)"/>

            <!-- Ground contact shadow -->
            <ellipse cx="29" cy="52" rx="16.2" ry="36.5" fill="#452637" fill-opacity="0.22"/>

            <!-- 6 Coach Tyres (front steer + twin rear axle) -->
            <rect x="11.2" y="22.5" width="3.8" height="10" rx="1.6" fill="#2A1622"/>
            <rect x="41" y="22.5" width="3.8" height="10" rx="1.6" fill="#2A1622"/>
            <rect x="11.2" y="59" width="3.8" height="9.2" rx="1.6" fill="#2A1622"/>
            <rect x="41" y="59" width="3.8" height="9.2" rx="1.6" fill="#2A1622"/>
            <rect x="11.2" y="70" width="3.8" height="9.2" rx="1.6" fill="#2A1622"/>
            <rect x="41" y="70" width="3.8" height="9.2" rx="1.6" fill="#2A1622"/>

            <!-- Elongated coach wing mirrors -->
            <path d="M14 17.5L9.4 15.2L9.8 18.4L14 19.8Z" fill="#FFFDFB" stroke="#452637" stroke-width="1.15" stroke-linejoin="round"/>
            <path d="M42 17.5L46.6 15.2L46.2 18.4L42 19.8Z" fill="#FFFDFB" stroke="#452637" stroke-width="1.15" stroke-linejoin="round"/>

            <!-- Elongated Passenger Bus Body -->
            <rect x="14" y="13" width="28" height="72" rx="6" fill="url(#stNavBusRoof)" stroke="#452637" stroke-width="1.8"/>

            <!-- Panoramic Front Coach Windshield -->
            <path d="M16.2 17.4C19 15.6 37 15.6 39.8 17.4L38.8 23.2C36 22.4 20 22.4 17.2 23.2L16.2 17.4Z" fill="#452637"/>
            <path d="M18.6 18.2L26 17.4L24.5 21.4L18.2 21.8Z" fill="#FFFDFB" fill-opacity="0.24"/>

            <!-- Miniature Side Passenger Windows (visible along upper bevel rails) -->
            <rect x="15.3" y="25.5" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>
            <rect x="15.3" y="36" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>
            <rect x="15.3" y="46.5" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>
            <rect x="15.3" y="57" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>
            <rect x="15.3" y="67.5" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>

            <rect x="38.6" y="25.5" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>
            <rect x="38.6" y="36" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>
            <rect x="38.6" y="46.5" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>
            <rect x="38.6" y="57" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>
            <rect x="38.6" y="67.5" width="2.1" height="8.5" rx="0.8" fill="#452637" opacity="0.82"/>

            <!-- Roof Transit Livery Band, Escape Hatch & AC Pod -->
            <rect x="26.4" y="24.5" width="3.2" height="54" rx="1.6" fill="#B83F59" opacity="0.32"/>
            <rect x="21" y="28.5" width="14" height="8" rx="2.2" fill="#FFFDFB" stroke="#452637" stroke-opacity="0.48" stroke-width="1"/>
            <rect x="20" y="44" width="16" height="17" rx="3.5" fill="#F5D9A6" stroke="#452637" stroke-opacity="0.58" stroke-width="1.2"/>
            <line x1="22.8" y1="48" x2="33.2" y2="48" stroke="#452637" stroke-opacity="0.45" stroke-width="1"/>
            <line x1="22.8" y1="52.5" x2="33.2" y2="52.5" stroke="#452637" stroke-opacity="0.45" stroke-width="1"/>
            <line x1="22.8" y1="57" x2="33.2" y2="57" stroke="#452637" stroke-opacity="0.45" stroke-width="1"/>
            <rect x="21.5" y="67.5" width="13" height="7.2" rx="2" fill="#FFFDFB" stroke="#452637" stroke-opacity="0.45" stroke-width="1"/>

            <!-- Rear glass -->
            <rect x="18.2" y="79.5" width="19.6" height="3.2" rx="1.4" fill="#452637"/>

            <!-- Front headlamps -->
            <rect x="16.4" y="13.5" width="5.2" height="2.2" rx="0.9" fill="#F5D9A6" stroke="#452637" stroke-width="0.9"/>
            <rect x="34.4" y="13.5" width="5.2" height="2.2" rx="0.9" fill="#F5D9A6" stroke="#452637" stroke-width="0.9"/>

            <!-- Rear brake light glow & tail lenses -->
            <ellipse class="st-nav-brake-halo" cx="18.5" cy="85.4" rx="4.8" ry="3.2" fill="#FF3B5C" opacity="0"/>
            <ellipse class="st-nav-brake-halo" cx="37.5" cy="85.4" rx="4.8" ry="3.2" fill="#FF3B5C" opacity="0"/>
            <rect class="st-nav-brake-lens" x="16" y="83" width="5" height="2.2" rx="0.9" fill="#C93B54" stroke="#452637" stroke-width="0.8"/>
            <rect class="st-nav-brake-lens" x="35" y="83" width="5" height="2.2" rx="0.9" fill="#C93B54" stroke="#452637" stroke-width="0.8"/>
            <rect class="st-nav-brake-strip" x="23.4" y="82.6" width="9.2" height="1.5" rx="0.7" fill="#B83F59" opacity="0.42"/>
          </svg>
        `,
      };

    case 'heavy_truck':
      return {
        width: 58,
        height: 102,
        svg: `
          <svg width="58" height="102" viewBox="0 0 58 102" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow: visible;">
            <defs>
              <linearGradient id="stNavTruckBeam" x1="29" y1="0" x2="29" y2="18" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#F5D9A6" stop-opacity="0"/>
                <stop offset="100%" stop-color="#F5D9A6" stop-opacity="0.64"/>
              </linearGradient>
              <linearGradient id="stNavTruckCab" x1="16" y1="13" x2="42" y2="35" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#F5D9A6"/>
                <stop offset="100%" stop-color="#E8B78C"/>
              </linearGradient>
              <linearGradient id="stNavTruckCargo" x1="14" y1="39" x2="44" y2="88" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFFDFB"/>
                <stop offset="100%" stop-color="#F5E5E0"/>
              </linearGradient>
            </defs>

            <!-- Forward headlamp cones -->
            <path d="M17 14L10 0H24L21 14H17Z" fill="url(#stNavTruckBeam)"/>
            <path d="M41 14L48 0H34L37 14H41Z" fill="url(#stNavTruckBeam)"/>

            <!-- Ground contact shadow -->
            <ellipse cx="30" cy="54" rx="17.2" ry="38.5" fill="#452637" fill-opacity="0.24"/>

            <!-- Multi-axle Heavy Tyres (steer axle + drive axle + tandem trailer axles) -->
            <rect x="11.5" y="19" width="4.2" height="9.6" rx="1.6" fill="#2A1622"/>
            <rect x="42.3" y="19" width="4.2" height="9.6" rx="1.6" fill="#2A1622"/>
            <rect x="10.8" y="49" width="4.2" height="9.2" rx="1.6" fill="#2A1622"/>
            <rect x="43" y="49" width="4.2" height="9.2" rx="1.6" fill="#2A1622"/>
            <rect x="10.8" y="64" width="4.2" height="9.2" rx="1.6" fill="#2A1622"/>
            <rect x="43" y="64" width="4.2" height="9.2" rx="1.6" fill="#2A1622"/>
            <rect x="10.8" y="75" width="4.2" height="9.2" rx="1.6" fill="#2A1622"/>
            <rect x="43" y="75" width="4.2" height="9.2" rx="1.6" fill="#2A1622"/>

            <!-- Oversized Heavy Truck Wing Mirrors -->
            <path d="M15.4 17.5L10.2 18.8V22.4L15.4 21.8Z" fill="#FFFDFB" stroke="#452637" stroke-width="1.2"/>
            <path d="M42.6 17.5L47.8 18.8V22.4L42.6 21.8Z" fill="#FFFDFB" stroke="#452637" stroke-width="1.2"/>

            <!-- Articulated Fifth-Wheel Chassis Connector -->
            <rect x="23" y="34" width="12" height="7" rx="1.5" fill="#452637"/>

            <!-- Tractor Cabin -->
            <rect x="15.4" y="13" width="27.2" height="22" rx="5" fill="url(#stNavTruckCab)" stroke="#452637" stroke-width="1.75"/>
            <!-- Cab Windshield -->
            <path d="M17.8 18C20.5 16 37.5 16 40.2 18L39.2 23.6C36.4 22.8 21.6 22.8 18.8 23.6L17.8 18Z" fill="#452637"/>
            <path d="M20.2 18.8L27.4 18L26 21.8L19.8 22Z" fill="#FFFDFB" fill-opacity="0.24"/>
            <!-- Aero Roof Wind Deflector -->
            <path d="M18.8 26.2H39.2L37.4 32.4H20.6L18.8 26.2Z" fill="#FFF7F4" stroke="#452637" stroke-opacity="0.55" stroke-width="1.1"/>

            <!-- Heavy Cargo Container Compartment -->
            <rect x="13.8" y="39" width="30.4" height="50" rx="3" fill="url(#stNavTruckCargo)" stroke="#452637" stroke-width="1.8"/>
            <!-- Corrugated cargo ribs -->
            <line x1="16.5" y1="45.5" x2="41.5" y2="45.5" stroke="#E3A7AF" stroke-width="1.2"/>
            <line x1="16.5" y1="53.5" x2="41.5" y2="53.5" stroke="#E3A7AF" stroke-width="1.2"/>
            <line x1="16.5" y1="61.5" x2="41.5" y2="61.5" stroke="#E3A7AF" stroke-width="1.2"/>
            <line x1="16.5" y1="69.5" x2="41.5" y2="69.5" stroke="#E3A7AF" stroke-width="1.2"/>
            <line x1="16.5" y1="77.5" x2="41.5" y2="77.5" stroke="#E3A7AF" stroke-width="1.2"/>
            <!-- Subtle SpeedTwin berry corner chevron trim on trailer -->
            <rect x="16.2" y="41.2" width="25.6" height="2.4" rx="1" fill="#B83F59" opacity="0.65"/>
            <rect x="16.2" y="83.4" width="25.6" height="2.4" rx="1" fill="#F5D9A6" stroke="#452637" stroke-opacity="0.35" stroke-width="0.7"/>

            <!-- Front headlamps -->
            <rect x="17.5" y="13.5" width="5.2" height="2.2" rx="0.9" fill="#FFFDF8" stroke="#452637" stroke-width="0.9"/>
            <rect x="35.3" y="13.5" width="5.2" height="2.2" rx="0.9" fill="#FFFDF8" stroke="#452637" stroke-width="0.9"/>

            <!-- Rear trailer brake light glow & tail lenses -->
            <ellipse class="st-nav-brake-halo" cx="19" cy="89.4" rx="5" ry="3.2" fill="#FF3B5C" opacity="0"/>
            <ellipse class="st-nav-brake-halo" cx="39" cy="89.4" rx="5" ry="3.2" fill="#FF3B5C" opacity="0"/>
            <rect class="st-nav-brake-lens" x="16" y="86.8" width="5.6" height="2.2" rx="0.9" fill="#C93B54" stroke="#452637" stroke-width="0.8"/>
            <rect class="st-nav-brake-lens" x="36.4" y="86.8" width="5.6" height="2.2" rx="0.9" fill="#C93B54" stroke="#452637" stroke-width="0.8"/>
            <rect class="st-nav-brake-strip" x="24" y="86.6" width="10" height="1.6" rx="0.7" fill="#B83F59" opacity="0.45"/>
          </svg>
        `,
      };

    case 'passenger_car':
    default:
      return {
        width: 52,
        height: 76,
        svg: `
          <svg width="52" height="76" viewBox="0 0 52 76" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow: visible;">
            <defs>
              <linearGradient id="stNavCarHeadBeam" x1="26" y1="0" x2="26" y2="21" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#F5D9A6" stop-opacity="0"/>
                <stop offset="100%" stop-color="#F5D9A6" stop-opacity="0.62"/>
              </linearGradient>
              <linearGradient id="stNavCarBody" x1="14" y1="16" x2="38" y2="62" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFFDFB"/>
                <stop offset="52%" stop-color="#FFE8E6"/>
                <stop offset="100%" stop-color="#F6CED4"/>
              </linearGradient>
              <linearGradient id="stNavCarRoof" x1="18" y1="27" x2="34" y2="51" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFF7F4"/>
                <stop offset="100%" stop-color="#F5D9A6" stop-opacity="0.48"/>
              </linearGradient>
              <linearGradient id="stNavCarGlass" x1="26" y1="22" x2="26" y2="54" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#5D3549"/>
                <stop offset="100%" stop-color="#381D2C"/>
              </linearGradient>
            </defs>

            <!-- Subtle forward champagne headlight cone -->
            <path d="M16 17L9 2H23L20 17H16Z" fill="url(#stNavCarHeadBeam)"/>
            <path d="M36 17L43 2H29L32 17H36Z" fill="url(#stNavCarHeadBeam)"/>

            <!-- Ground contact shadow -->
            <ellipse cx="26.8" cy="41.5" rx="14.5" ry="23.5" fill="#452637" fill-opacity="0.22"/>
            <ellipse cx="26" cy="40.5" rx="12.6" ry="21.2" fill="#452637" fill-opacity="0.16"/>

            <!-- Fine four tyres tucked in arches -->
            <rect x="11.2" y="21.5" width="3.8" height="9.2" rx="1.6" fill="#2E1824"/>
            <rect x="37" y="21.5" width="3.8" height="9.2" rx="1.6" fill="#2E1824"/>
            <rect x="11.2" y="47.5" width="3.8" height="9.2" rx="1.6" fill="#2E1824"/>
            <rect x="37" y="47.5" width="3.8" height="9.2" rx="1.6" fill="#2E1824"/>

            <!-- Side wing mirrors -->
            <path d="M13.5 31.2L9.8 32.8C9.2 33.1 9.2 34.4 9.9 34.6L13.6 34.4V31.2Z" fill="#FFFDFB" stroke="#452637" stroke-width="1.15" stroke-linejoin="round"/>
            <path d="M38.5 31.2L42.2 32.8C42.8 33.1 42.8 34.4 42.1 34.6L38.4 34.4V31.2Z" fill="#FFFDFB" stroke="#452637" stroke-width="1.15" stroke-linejoin="round"/>

            <!-- Sculpted passenger car chassis -->
            <path
              d="M17.2 15.8C19.6 13.6 32.4 13.6 34.8 15.8C37.2 18 38.4 23.4 38.4 29.8V48.8C38.4 55.2 37.3 59.6 34.8 61.4C32.2 63.2 19.8 63.2 17.2 61.4C14.7 59.6 13.6 55.2 13.6 48.8V29.8C13.6 23.4 14.8 18 17.2 15.8Z"
              fill="url(#stNavCarBody)"
              stroke="#452637"
              stroke-width="1.75"
            />

            <!-- Hood contour crease lines -->
            <path d="M19.2 18.2L20.4 26.2M32.8 18.2L31.6 26.2" stroke="#B83F59" stroke-opacity="0.28" stroke-width="1.1" stroke-linecap="round"/>

            <!-- Front windshield -->
            <path
              d="M16.8 27.6C18.8 25.3 33.2 25.3 35.2 27.6L33.8 34.5C31.6 33.4 20.4 33.4 18.2 34.5L16.8 27.6Z"
              fill="url(#stNavCarGlass)"
              stroke="#452637"
              stroke-width="1.1"
              stroke-linejoin="round"
            />
            <path d="M19.4 28.4L25.2 27.4L23.5 32.1L19.1 32.4L19.4 28.4Z" fill="#FFFDFB" fill-opacity="0.22"/>

            <!-- Cabin roof panel -->
            <rect x="18.3" y="34.6" width="15.4" height="14.2" rx="4.2" fill="url(#stNavCarRoof)" stroke="#452637" stroke-opacity="0.45" stroke-width="1.1"/>
            <rect x="20.4" y="36.8" width="11.2" height="5.2" rx="2.2" fill="#452637" fill-opacity="0.14"/>

            <!-- Rear glass -->
            <path
              d="M18.4 49.4C20.8 50.2 31.2 50.2 33.6 49.4L34.7 54.4C32.4 55.9 19.6 55.9 17.3 54.4L18.4 49.4Z"
              fill="url(#stNavCarGlass)"
              stroke="#452637"
              stroke-width="1.05"
              stroke-linejoin="round"
            />

            <!-- Front warm champagne headlamps -->
            <path d="M16.2 17.2C17.4 15.8 19.2 15.4 20.8 15.6L19.8 18.2L16.2 17.2Z" fill="#F5D9A6" stroke="#452637" stroke-width="0.9"/>
            <path d="M35.8 17.2C34.6 15.8 32.8 15.4 31.2 15.6L32.2 18.2L35.8 17.2Z" fill="#F5D9A6" stroke="#452637" stroke-width="0.9"/>

            <!-- Rear brake light glow halos (only illuminated when decelerating) -->
            <ellipse class="st-nav-brake-halo" cx="18.2" cy="61.8" rx="4.6" ry="3.2" fill="#FF3B5C" opacity="0"/>
            <ellipse class="st-nav-brake-halo" cx="33.8" cy="61.8" rx="4.6" ry="3.2" fill="#FF3B5C" opacity="0"/>

            <!-- Rear taillight lenses -->
            <rect class="st-nav-brake-lens" x="16.1" y="59.4" width="4.8" height="2.2" rx="1" fill="#C93B54" stroke="#452637" stroke-width="0.8"/>
            <rect class="st-nav-brake-lens" x="31.1" y="59.4" width="4.8" height="2.2" rx="1" fill="#C93B54" stroke="#452637" stroke-width="0.8"/>
            <rect class="st-nav-brake-strip" x="22.8" y="55.4" width="6.4" height="1.4" rx="0.7" fill="#B83F59" opacity="0.4"/>
          </svg>
        `,
      };
  }
}

/**
 * Horizontal (+X) handcrafted top-down miniature vehicle SVG rendered inside CustomNavigationCursor.
 * Pinpoint hotspot is locked precisely at (0, 0) (nose tip at x = 0, y = 0).
 * Accepts the cursor's existing refs so zero-lag rAF movement, front-wheel steering, headlight
 * acknowledgement cones, click flash, speed lines, and tail brake tint work identically for every vehicle!
 */
export function CursorVehicleSvg({
  vehicleCategory = 'passenger_car',
  svgRef,
  flWheelRef,
  frWheelRef,
  speedLinesRef,
  hoodGlintRef,
  leftBeamRef,
  rightBeamRef,
  leftHeadRef,
  rightHeadRef,
  leftLensRef,
  rightLensRef,
  leftTailRef,
  rightTailRef,
  leftBrakeHaloRef,
  rightBrakeHaloRef,
  windscreenGlintRef,
}) {
  const kind = normalizeVehicleCategory(vehicleCategory);

  const sharedSvgStyle = {
    position: 'absolute',
    left: '-44px',
    top: '-11px',
    overflow: 'visible',
    pointerEvents: 'none',
    transform: 'scale(1)',
    transformOrigin: '44px 11px',
    transition: 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1)',
  };

  if (kind === 'two_wheeler') {
    return (
      <svg
        ref={svgRef}
        data-cursor-vehicle="two_wheeler"
        width="48"
        height="22"
        viewBox="-44 -11 48 22"
        fill="none"
        style={sharedSvgStyle}
      >
        <ellipse cx="-14.5" cy="1.8" rx="12.8" ry="4.4" fill="rgba(69, 38, 55, 0.2)" />
        <g ref={speedLinesRef} style={{ opacity: 0, pointerEvents: 'none' }}>
          <path d="M-28.5 -3.4H-34" stroke="#F58B91" strokeWidth="1" strokeLinecap="round" />
          <path d="M-29.2 0H-35.8" stroke="#F5D9A6" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M-28.5 3.4H-34" stroke="#F58B91" strokeWidth="1" strokeLinecap="round" />
        </g>

        {/* Focused motorcycle headlight cone */}
        <path
          ref={leftBeamRef}
          d="M-2.4 -1.4L5.8 -4.4V0.2L-2.4 0Z"
          fill="#FFF9EC"
          style={{ opacity: 0, transition: 'opacity 110ms ease-out' }}
        />
        <path
          ref={rightBeamRef}
          d="M-2.4 1.4L5.8 4.4V-0.2L-2.4 0Z"
          fill="#FFF9EC"
          style={{ opacity: 0, transition: 'opacity 110ms ease-out' }}
        />

        {/* Steering front tyre */}
        <g ref={flWheelRef} style={{ transformOrigin: '-4.8px 0px' }}>
          <rect x="-8.4" y="-1.7" width="7.2" height="3.4" rx="1.6" fill="#2A1622" />
          <rect x="-6.6" y="-1.1" width="3.8" height="2.2" rx="1" fill="#B83F59" />
        </g>
        <g ref={frWheelRef} style={{ display: 'none' }} />

        {/* Rear tyre & twin exhaust pipes */}
        <rect x="-27.8" y="-2.1" width="7.8" height="4.2" rx="2" fill="#2A1622" />
        <rect x="-26.2" y="-4.1" width="7.4" height="1.5" rx="0.7" fill="#6E4458" stroke="#452637" strokeWidth="0.6" />
        <rect x="-26.2" y="2.6" width="7.4" height="1.5" rx="0.7" fill="#6E4458" stroke="#452637" strokeWidth="0.6" />

        {/* Handlebar, grips & compact mirrors */}
        <path d="M-8.8 -7.4C-7.2 -4.8 -7.2 4.8 -8.8 7.4" stroke="#452637" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="-9.6" y="-8.4" width="1.6" height="2.6" rx="0.7" fill="#2A1622" />
        <rect x="-9.6" y="5.8" width="1.6" height="2.6" rx="0.7" fill="#2A1622" />
        <ellipse cx="-6.6" cy="-6.2" rx="1.1" ry="1.6" fill="#FFFDFB" stroke="#452637" strokeWidth="0.7" />
        <ellipse cx="-6.6" cy="6.2" rx="1.1" ry="1.6" fill="#FFFDFB" stroke="#452637" strokeWidth="0.7" />

        {/* Teardrop tank & seat */}
        <path d="M-9.2 -3.3C-7.2 -3.1 -7.2 3.1 -9.2 3.3L-16.8 2.6C-18 1.7 -18 -1.7 -16.8 -2.6L-9.2 -3.3Z" fill="#F5D9A6" stroke="#452637" strokeWidth="0.95" />
        <path ref={hoodGlintRef} d="M-10.2 -1.4H-14.8" stroke="#FFFDF6" strokeWidth="0.9" strokeLinecap="round" style={{ opacity: 0 }} />
        <rect x="-24.6" y="-2.5" width="8.6" height="5" rx="2.2" fill="#3D1E2E" stroke="#452637" strokeWidth="0.8" />

        {/* Helmeted Rider (arms, shoulders & helmet with visor) */}
        <path d="M-15.4 -5.4C-12.4 -5.2 -10.8 -6 -8.8 -7M-15.4 5.4C-12.4 5.2 -10.8 6 -8.8 7" stroke="#B83F59" strokeWidth="2.1" strokeLinecap="round" />
        <ellipse cx="-16.4" cy="0" rx="3.8" ry="5.6" fill="#B83F59" stroke="#452637" strokeWidth="0.95" />
        <circle cx="-15.2" cy="0" r="3.6" fill="#FFFDFB" stroke="#452637" strokeWidth="1" />
        <rect x="-18.4" y="-0.75" width="6.2" height="1.5" rx="0.7" fill="#F5D9A6" />
        <path d="M-13.2 -2.6C-11.8 -1.4 -11.8 1.4 -13.2 2.6C-12.7 1.3 -12.7 -1.3 -13.2 -2.6Z" fill="#452637" />

        {/* Headlight & Tail Light */}
        <path ref={leftHeadRef} d="M-4.6 -1.6L-3.2 -0.6" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <path ref={rightHeadRef} d="M-4.6 1.6L-3.2 0.6" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <circle ref={leftLensRef} cx="-4.2" cy="-0.4" r="0.9" fill="#F5D9A6" />
        <circle ref={rightLensRef} cx="-4.2" cy="0.4" r="0.9" fill="#F5D9A6" />
        <ellipse ref={leftBrakeHaloRef} cx="-26.2" cy="-0.6" rx="2.4" ry="1.8" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <ellipse ref={rightBrakeHaloRef} cx="-26.2" cy="0.6" rx="2.4" ry="1.8" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <path ref={leftTailRef} d="M-25.2 -1.7V0" stroke="#D92D48" strokeWidth="1.4" strokeLinecap="round" />
        <path ref={rightTailRef} d="M-25.2 0V1.7" stroke="#D92D48" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'auto_rickshaw') {
    return (
      <svg
        ref={svgRef}
        data-cursor-vehicle="auto_rickshaw"
        width="48"
        height="22"
        viewBox="-44 -11 48 22"
        fill="none"
        style={sharedSvgStyle}
      >
        <ellipse cx="-14.5" cy="1.8" rx="13.5" ry="6.8" fill="rgba(69, 38, 55, 0.21)" />
        <g ref={speedLinesRef} style={{ opacity: 0, pointerEvents: 'none' }}>
          <path d="M-29.5 -3.8H-34.5" stroke="#F8C94C" strokeWidth="1.05" strokeLinecap="round" />
          <path d="M-30 0H-36" stroke="#F5D9A6" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M-29.5 3.8H-34.5" stroke="#F8C94C" strokeWidth="1.05" strokeLinecap="round" />
        </g>

        <path ref={leftBeamRef} d="M-2 -1.6L5.2 -4.8V0L-2 0Z" fill="#FFF9EC" style={{ opacity: 0, transition: 'opacity 110ms ease-out' }} />
        <path ref={rightBeamRef} d="M-2 1.6L5.2 4.8V0L-2 0Z" fill="#FFF9EC" style={{ opacity: 0, transition: 'opacity 110ms ease-out' }} />

        {/* Single steering front wheel + two rear wheels */}
        <g ref={flWheelRef} style={{ transformOrigin: '-4px 0px' }}>
          <rect x="-6.8" y="-1.7" width="5.2" height="3.4" rx="1.4" fill="#23161D" />
        </g>
        <g ref={frWheelRef} style={{ display: 'none' }} />
        <rect x="-25.5" y="-7.8" width="5" height="2" rx="0.8" fill="#23161D" />
        <rect x="-25.5" y="5.8" width="5" height="2" rx="0.8" fill="#23161D" />

        {/* Mirrors */}
        <path d="M-9.5 -5.8L-10.8 -7.8L-11.8 -7.3L-10.8 -5.6Z" fill="#F8C94C" stroke="#2D1D25" strokeWidth="0.7" />
        <path d="M-9.5 5.8L-10.8 7.8L-11.8 7.3L-10.8 5.6Z" fill="#F8C94C" stroke="#2D1D25" strokeWidth="0.7" />

        {/* Tapered yellow three-wheeler body */}
        <path
          d="M-28.4 -4.6C-28.4 -6.1 -27 -7 -25.2 -7H-12.5C-10 -7 -8.4 -6.4 -7.4 -5.6L-2.2 -1.9C-1.2 -1.1 -1.2 1.1 -2.2 1.9L-7.4 5.6C-8.4 6.4 -10 7 -12.5 7H-25.2C-27 7 -28.4 6.1 -28.4 4.6V-4.6Z"
          fill="#F8C94C"
          stroke="#2D1D25"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path ref={hoodGlintRef} d="M-5.8 -1.6L-3.2 -0.6" stroke="#FFFDF6" strokeWidth="1" strokeLinecap="round" style={{ opacity: 0 }} />

        {/* Windscreen & Classic Black Canopy Roof */}
        <path d="M-11.2 -4.8C-9.4 -4.4 -8 -2.8 -7.8 -1.2V1.2C-8 2.8 -9.4 4.4 -11.2 4.8L-12.2 3.8V-3.8L-11.2 -4.8Z" fill="#3D2634" />
        <rect x="-26.8" y="-5.4" width="14.2" height="10.8" rx="2.6" fill="#2E2228" stroke="#1E1419" strokeWidth="0.8" />
        <line x1="-22.2" y1="-4.6" x2="-22.2" y2="4.6" stroke="#F8C94C" strokeOpacity="0.45" strokeWidth="0.8" />
        <line x1="-17.2" y1="-4.6" x2="-17.2" y2="4.6" stroke="#F8C94C" strokeOpacity="0.45" strokeWidth="0.8" />

        {/* Single central headlamp & twin rear brake lamps */}
        <path ref={leftHeadRef} d="M-3.4 -1.4L-2.1 -0.5" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <path ref={rightHeadRef} d="M-3.4 1.4L-2.1 0.5" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <circle ref={leftLensRef} cx="-2.8" cy="-0.4" r="0.7" fill="#F5D9A6" />
        <circle ref={rightLensRef} cx="-2.8" cy="0.4" r="0.7" fill="#F5D9A6" />
        <ellipse ref={leftBrakeHaloRef} cx="-29" cy="-3.1" rx="2.2" ry="1.8" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <ellipse ref={rightBrakeHaloRef} cx="-29" cy="3.1" rx="2.2" ry="1.8" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <path ref={leftTailRef} d="M-28.2 -4.4V-1.8" stroke="#D92D48" strokeWidth="1.35" strokeLinecap="round" />
        <path ref={rightTailRef} d="M-28.2 1.8V4.4" stroke="#D92D48" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'light_commercial') {
    return (
      <svg
        ref={svgRef}
        data-cursor-vehicle="light_commercial"
        width="48"
        height="22"
        viewBox="-44 -11 48 22"
        fill="none"
        style={sharedSvgStyle}
      >
        <ellipse cx="-16.5" cy="1.8" rx="16" ry="7.6" fill="rgba(69, 38, 55, 0.21)" />
        <g ref={speedLinesRef} style={{ opacity: 0, pointerEvents: 'none' }}>
          <path d="M-33.5 -4.2H-38.5" stroke="#F58B91" strokeWidth="1.05" strokeLinecap="round" />
          <path d="M-34.2 0H-40" stroke="#F5D9A6" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M-33.5 4.2H-38.5" stroke="#F58B91" strokeWidth="1.05" strokeLinecap="round" />
        </g>

        <path ref={leftBeamRef} d="M-1.8 -3.6L5 -6.8V-1.5L-1.8 -2.3Z" fill="#FFF9EC" style={{ opacity: 0, transition: 'opacity 110ms ease-out' }} />
        <path ref={rightBeamRef} d="M-1.8 3.6L5 6.8V1.5L-1.8 2.3Z" fill="#FFF9EC" style={{ opacity: 0, transition: 'opacity 110ms ease-out' }} />

        {/* Steering front tyres + rear tyres */}
        <g ref={flWheelRef} style={{ transformOrigin: '-7.2px -7.4px' }}>
          <rect x="-9.8" y="-8.6" width="5.2" height="2" rx="0.8" fill="#2A1622" />
        </g>
        <g ref={frWheelRef} style={{ transformOrigin: '-7.2px 7.4px' }}>
          <rect x="-9.8" y="6.6" width="5.2" height="2" rx="0.8" fill="#2A1622" />
        </g>
        <rect x="-28.2" y="-8.6" width="5.4" height="2" rx="0.8" fill="#2A1622" />
        <rect x="-28.2" y="6.6" width="5.4" height="2" rx="0.8" fill="#2A1622" />

        {/* Utility side mirrors */}
        <path d="M-7.2 -6.8L-8.4 -9L-9.6 -8.6L-8.6 -6.6Z" fill="#FFFDFB" stroke="#452637" strokeWidth="0.75" />
        <path d="M-7.2 6.8L-8.4 9L-9.6 8.6L-8.6 6.6Z" fill="#FFFDFB" stroke="#452637" strokeWidth="0.75" />

        {/* Compact Delivery Van Body */}
        <rect x="-32.2" y="-7.1" width="31" height="14.2" rx="3.4" fill="#FFFDFB" stroke="#452637" strokeWidth="1.05" />
        {/* Cab Windshield */}
        <path d="M-9.2 -5.4C-6.8 -5.1 -5.2 -3.5 -4.8 -1.5V1.5C-5.2 3.5 -6.8 5.1 -9.2 5.4L-10.2 4.2V-4.2L-9.2 -5.4Z" fill="#452637" />
        <path ref={hoodGlintRef} d="M-4.6 -3L-2.4 -2.2" stroke="#FFFDF6" strokeWidth="1" strokeLinecap="round" style={{ opacity: 0 }} />

        {/* Bulkhead + Ribbed Cargo Roof */}
        <line x1="-12.2" y1="-6.4" x2="-12.2" y2="6.4" stroke="#B83F59" strokeWidth="0.9" opacity="0.6" />
        <rect x="-30.4" y="-5.6" width="16.8" height="11.2" rx="1.6" fill="#FFF5F2" stroke="#E3A7AF" strokeWidth="0.75" />
        <line x1="-29" y1="-2.8" x2="-15" y2="-2.8" stroke="#E3A7AF" strokeWidth="0.7" />
        <line x1="-29" y1="0" x2="-15" y2="0" stroke="#F58B91" strokeWidth="1.15" />
        <line x1="-29" y1="2.8" x2="-15" y2="2.8" stroke="#E3A7AF" strokeWidth="0.7" />

        {/* Headlights & Rear Brake Lights */}
        <path ref={leftHeadRef} d="M-2.2 -5.2L-1.4 -3.2" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <path ref={rightHeadRef} d="M-2.2 5.2L-1.4 3.2" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <circle ref={leftLensRef} cx="-1.9" cy="-4.2" r="0.6" fill="#F5D9A6" />
        <circle ref={rightLensRef} cx="-1.9" cy="4.2" r="0.6" fill="#F5D9A6" />
        <ellipse ref={leftBrakeHaloRef} cx="-32.8" cy="-3.6" rx="2.4" ry="1.9" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <ellipse ref={rightBrakeHaloRef} cx="-32.8" cy="3.6" rx="2.4" ry="1.9" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <path ref={leftTailRef} d="M-31.9 -5V-2.2" stroke="#D92D48" strokeWidth="1.35" strokeLinecap="round" />
        <path ref={rightTailRef} d="M-31.9 2.2V5" stroke="#D92D48" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'bus') {
    return (
      <svg
        ref={svgRef}
        data-cursor-vehicle="bus"
        width="48"
        height="22"
        viewBox="-44 -11 48 22"
        fill="none"
        style={sharedSvgStyle}
      >
        <ellipse cx="-20.5" cy="1.8" rx="19.8" ry="7.6" fill="rgba(69, 38, 55, 0.22)" />
        <g ref={speedLinesRef} style={{ opacity: 0, pointerEvents: 'none' }}>
          <path d="M-40.8 -4H-44.8" stroke="#F58B91" strokeWidth="1" strokeLinecap="round" />
          <path d="M-41.2 0H-46" stroke="#F5D9A6" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M-40.8 4H-44.8" stroke="#F58B91" strokeWidth="1" strokeLinecap="round" />
        </g>

        <path ref={leftBeamRef} d="M-1.5 -3.8L5.2 -7V-1.6L-1.5 -2.4Z" fill="#FFF9EC" style={{ opacity: 0, transition: 'opacity 110ms ease-out' }} />
        <path ref={rightBeamRef} d="M-1.5 3.8L5.2 7V1.6L-1.5 2.4Z" fill="#FFF9EC" style={{ opacity: 0, transition: 'opacity 110ms ease-out' }} />

        {/* 6 Bus Tyres */}
        <g ref={flWheelRef} style={{ transformOrigin: '-7.5px -7.4px' }}>
          <rect x="-10" y="-8.6" width="5" height="1.9" rx="0.8" fill="#2A1622" />
        </g>
        <g ref={frWheelRef} style={{ transformOrigin: '-7.5px 7.4px' }}>
          <rect x="-10" y="6.7" width="5" height="1.9" rx="0.8" fill="#2A1622" />
        </g>
        <rect x="-30.4" y="-8.6" width="4.4" height="1.9" rx="0.8" fill="#2A1622" />
        <rect x="-30.4" y="6.7" width="4.4" height="1.9" rx="0.8" fill="#2A1622" />
        <rect x="-36.2" y="-8.6" width="4.4" height="1.9" rx="0.8" fill="#2A1622" />
        <rect x="-36.2" y="6.7" width="4.4" height="1.9" rx="0.8" fill="#2A1622" />

        {/* Coach side mirrors */}
        <path d="M-3.8 -6.6L-2.2 -8.8L-4.2 -8.6L-5.2 -6.6Z" fill="#FFFDFB" stroke="#452637" strokeWidth="0.7" />
        <path d="M-3.8 6.6L-2.2 8.8L-4.2 8.6L-5.2 6.6Z" fill="#FFFDFB" stroke="#452637" strokeWidth="0.7" />

        {/* Elongated Bus Chassis */}
        <rect x="-39.8" y="-7.1" width="38.8" height="14.2" rx="3" fill="#FFE8E6" stroke="#452637" strokeWidth="1.05" />
        {/* Panoramic Front Windshield */}
        <path d="M-5.6 -5.6C-3.8 -5.2 -2.6 -3.6 -2.4 -1.6V1.6C-2.6 3.6 -3.8 5.2 -5.6 5.6L-6.4 4.6V-4.6L-5.6 -5.6Z" fill="#452637" />
        <path ref={hoodGlintRef} d="M-4.2 -3.4L-2.8 -1.8" stroke="#FFFDF6" strokeWidth="0.9" strokeLinecap="round" style={{ opacity: 0 }} />

        {/* Miniature Side Window Strips */}
        {[-12, -18, -24, -30, -35.8].map((wx) => (
          <React.Fragment key={wx}>
            <rect x={wx} y="-6.2" width="4.4" height="1.15" rx="0.4" fill="#452637" opacity="0.8" />
            <rect x={wx} y="5.05" width="4.4" height="1.15" rx="0.4" fill="#452637" opacity="0.8" />
          </React.Fragment>
        ))}

        {/* Roof Stripe, AC Pod & Escape Hatches */}
        <rect x="-36.5" y="-1" width="29" height="2" rx="1" fill="#F58B91" opacity="0.72" />
        <rect x="-15.5" y="-3.6" width="5.2" height="7.2" rx="1.2" fill="#FFFDFB" stroke="#452637" strokeWidth="0.6" />
        <rect x="-27.8" y="-4" width="9.4" height="8" rx="1.8" fill="#F5D9A6" stroke="#452637" strokeWidth="0.75" />
        <rect x="-36.4" y="-3.4" width="5.2" height="6.8" rx="1.2" fill="#FFFDFB" stroke="#452637" strokeWidth="0.6" />
        <rect x="-39" y="-4.8" width="1.5" height="9.6" rx="0.6" fill="#452637" />

        {/* Headlights & Rear Brake Lights */}
        <path ref={leftHeadRef} d="M-1.6 -5.2L-1.1 -3.2" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <path ref={rightHeadRef} d="M-1.6 5.2L-1.1 3.2" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <circle ref={leftLensRef} cx="-1.5" cy="-4.2" r="0.58" fill="#F5D9A6" />
        <circle ref={rightLensRef} cx="-1.5" cy="4.2" r="0.58" fill="#F5D9A6" />
        <ellipse ref={leftBrakeHaloRef} cx="-40.4" cy="-3.8" rx="2.4" ry="1.9" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <ellipse ref={rightBrakeHaloRef} cx="-40.4" cy="3.8" rx="2.4" ry="1.9" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <path ref={leftTailRef} d="M-39.5 -5.2V-2.4" stroke="#D92D48" strokeWidth="1.35" strokeLinecap="round" />
        <path ref={rightTailRef} d="M-39.5 2.4V5.2" stroke="#D92D48" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'heavy_truck') {
    return (
      <svg
        ref={svgRef}
        data-cursor-vehicle="heavy_truck"
        width="48"
        height="22"
        viewBox="-44 -11 48 22"
        fill="none"
        style={sharedSvgStyle}
      >
        <ellipse cx="-21" cy="1.8" rx="20.4" ry="8" fill="rgba(69, 38, 55, 0.23)" />
        <g ref={speedLinesRef} style={{ opacity: 0, pointerEvents: 'none' }}>
          <path d="M-41.8 -4.2H-45.5" stroke="#F58B91" strokeWidth="1" strokeLinecap="round" />
          <path d="M-42.2 0H-46.5" stroke="#F5D9A6" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M-41.8 4.2H-45.5" stroke="#F58B91" strokeWidth="1" strokeLinecap="round" />
        </g>

        <path ref={leftBeamRef} d="M-1.4 -3.8L5.2 -7.2V-1.6L-1.4 -2.4Z" fill="#FFF9EC" style={{ opacity: 0, transition: 'opacity 110ms ease-out' }} />
        <path ref={rightBeamRef} d="M-1.4 3.8L5.2 7.2V1.6L-1.4 2.4Z" fill="#FFF9EC" style={{ opacity: 0, transition: 'opacity 110ms ease-out' }} />

        {/* Multi-Axle Tyres */}
        <g ref={flWheelRef} style={{ transformOrigin: '-6px -7.4px' }}>
          <rect x="-8.4" y="-8.6" width="4.8" height="2" rx="0.8" fill="#2A1622" />
        </g>
        <g ref={frWheelRef} style={{ transformOrigin: '-6px 7.4px' }}>
          <rect x="-8.4" y="6.6" width="4.8" height="2" rx="0.8" fill="#2A1622" />
        </g>
        <rect x="-23.5" y="-8.8" width="4.4" height="2" rx="0.8" fill="#2A1622" />
        <rect x="-23.5" y="6.8" width="4.4" height="2" rx="0.8" fill="#2A1622" />
        <rect x="-32" y="-8.8" width="4.4" height="2" rx="0.8" fill="#2A1622" />
        <rect x="-32" y="6.8" width="4.4" height="2" rx="0.8" fill="#2A1622" />
        <rect x="-37.5" y="-8.8" width="4.4" height="2" rx="0.8" fill="#2A1622" />
        <rect x="-37.5" y="6.8" width="4.4" height="2" rx="0.8" fill="#2A1622" />

        {/* Oversized Truck Mirrors */}
        <path d="M-4.6 -6.6L-5.6 -9.1L-7.2 -8.8L-6.2 -6.6Z" fill="#FFFDFB" stroke="#452637" strokeWidth="0.75" />
        <path d="M-4.6 6.6L-5.6 9.1L-7.2 8.8L-6.2 6.6Z" fill="#FFFDFB" stroke="#452637" strokeWidth="0.75" />

        {/* Coupling Bridge */}
        <rect x="-15.4" y="-3.2" width="4.6" height="6.4" rx="0.8" fill="#452637" />

        {/* Tractor Cab */}
        <rect x="-12.2" y="-6.8" width="11.2" height="13.6" rx="2.6" fill="#F5D9A6" stroke="#452637" strokeWidth="1.05" />
        <path d="M-5.2 -5.4C-3.4 -5 -2.4 -3.4 -2.2 -1.4V1.4C-2.4 3.4 -3.4 5 -5.2 5.4L-6 4.4V-4.4L-5.2 -5.4Z" fill="#452637" />
        <path ref={hoodGlintRef} d="M-3.8 -3L-2.4 -1.6" stroke="#FFFDF6" strokeWidth="0.9" strokeLinecap="round" style={{ opacity: 0 }} />
        <rect x="-10.8" y="-4.6" width="3.8" height="9.2" rx="1" fill="#FFF7F4" stroke="#452637" strokeWidth="0.65" />

        {/* Ribbed Cargo Compartment */}
        <rect x="-40.8" y="-7.6" width="26.2" height="15.2" rx="1.6" fill="#FFFDFB" stroke="#452637" strokeWidth="1.05" />
        <rect x="-17.2" y="-6.4" width="1.6" height="12.8" rx="0.5" fill="#B83F59" opacity="0.7" />
        {[-21.2, -25.4, -29.6, -33.8, -37.6].map((rx) => (
          <line key={rx} x1={rx} y1="-6.4" x2={rx} y2="6.4" stroke="#E3A7AF" strokeWidth="0.75" />
        ))}

        {/* Headlights & Rear Trailer Brake Lights */}
        <path ref={leftHeadRef} d="M-1.5 -5.2L-1 -3.2" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <path ref={rightHeadRef} d="M-1.5 5.2L-1 3.2" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
        <circle ref={leftLensRef} cx="-1.4" cy="-4.2" r="0.58" fill="#F5D9A6" />
        <circle ref={rightLensRef} cx="-1.4" cy="4.2" r="0.58" fill="#F5D9A6" />
        <ellipse ref={leftBrakeHaloRef} cx="-41.4" cy="-3.9" rx="2.5" ry="2" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <ellipse ref={rightBrakeHaloRef} cx="-41.4" cy="3.9" rx="2.5" ry="2" fill="#FF3B5C" style={{ opacity: 0, transition: 'opacity 100ms ease-out' }} />
        <path ref={leftTailRef} d="M-40.5 -5.4V-2.4" stroke="#D92D48" strokeWidth="1.4" strokeLinecap="round" />
        <path ref={rightTailRef} d="M-40.5 2.4V5.4" stroke="#D92D48" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  // Default: EXACT approved commissioned two-door sports coupe (~31px long x 17px wide)
  return (
    <svg
      ref={svgRef}
      data-cursor-vehicle="passenger_car"
      width="42"
      height="20"
      viewBox="-38 -10 42 20"
      fill="none"
      style={{
        position: 'absolute',
        left: '-38px',
        top: '-10px',
        overflow: 'visible',
        pointerEvents: 'none',
        transform: 'scale(1)',
        transformOrigin: '38px 10px',
        transition: 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      {/* Lightweight SVG grounding shadow (zero CSS drop-shadow filter) */}
      <ellipse cx="-15.4" cy="1.8" rx="14.6" ry="7.2" fill="rgba(69, 38, 55, 0.21)" />

      {/* Delicate rear acceleration speed lines (visible ONLY during brisk motion) */}
      <g ref={speedLinesRef} style={{ opacity: 0, pointerEvents: 'none' }}>
        <path d="M-31.8 -3.8H-36.8" stroke="#F58B91" strokeWidth="1.05" strokeLinecap="round" />
        <path d="M-32.4 0H-38.4" stroke="#F5D9A6" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M-31.8 3.8H-36.8" stroke="#F58B91" strokeWidth="1.05" strokeLinecap="round" />
      </g>

      {/* Subtle headlight acknowledgement cones */}
      <path
        ref={leftBeamRef}
        d="M-2.2 -3.3L4.8 -6.6V-1.5L-2.2 -2.2Z"
        fill="#FFF9EC"
        style={{ opacity: 0, transition: 'opacity 110ms ease-out' }}
      />
      <path
        ref={rightBeamRef}
        d="M-2.2 3.3L4.8 6.6V1.5L-2.2 2.2Z"
        fill="#FFF9EC"
        style={{ opacity: 0, transition: 'opacity 110ms ease-out' }}
      />

      {/* 4 Sculpted Tyres (front pair steers via GPU CSS transform) */}
      <g ref={flWheelRef} style={{ transformOrigin: '-7.6px -6.8px' }}>
        <rect x="-10.1" y="-8.1" width="5.0" height="2.0" rx="0.85" fill="#2A1622" />
        <line x1="-8.7" y1="-7.1" x2="-6.5" y2="-7.1" stroke="#A38292" strokeWidth="0.42" strokeLinecap="round" opacity="0.6" />
      </g>
      <g ref={frWheelRef} style={{ transformOrigin: '-7.6px 6.8px' }}>
        <rect x="-10.1" y="6.1" width="5.0" height="2.0" rx="0.85" fill="#2A1622" />
        <line x1="-8.7" y1="7.1" x2="-6.5" y2="7.1" stroke="#A38292" strokeWidth="0.42" strokeLinecap="round" opacity="0.6" />
      </g>
      <rect x="-25.8" y="-8.2" width="5.2" height="2.1" rx="0.85" fill="#2A1622" />
      <line x1="-24.3" y1="-7.15" x2="-22.1" y2="-7.15" stroke="#A38292" strokeWidth="0.42" strokeLinecap="round" opacity="0.55" />
      <rect x="-25.8" y="6.1" width="5.2" height="2.1" rx="0.85" fill="#2A1622" />
      <line x1="-24.3" y1="7.15" x2="-22.1" y2="7.15" stroke="#A38292" strokeWidth="0.42" strokeLinecap="round" opacity="0.55" />

      {/* Tapered Aerodynamic Side Mirrors */}
      <path d="M-11.2 -6.1L-12.5 -8.1L-13.6 -7.7L-12.6 -5.9Z" fill="#F58B91" stroke="#452637" strokeWidth="0.75" strokeLinejoin="round" />
      <path d="M-11.2 6.1L-12.5 8.1L-13.6 7.7L-12.6 5.9Z" fill="#F58B91" stroke="#452637" strokeWidth="0.75" strokeLinejoin="round" />

      {/* Sculpted Front Splitter Lip */}
      <path d="M-1.5 -3.4C-0.5 -2.2 -0.3 -1.1 -0.3 0C-0.3 1.1 -0.5 2.2 -1.5 3.4" stroke="#B83F59" strokeWidth="1.05" strokeLinecap="round" />

      {/* Two-Door Sports Coupe Body */}
      <path
        d="M-30.2 -3.9C-30.4 -5.5 -28.6 -6.7 -26.0 -6.9C-23.2 -7.1 -20.8 -6.4 -18.2 -6.0C-15.6 -5.7 -12.6 -6.0 -9.6 -6.5C-6.4 -6.8 -3.0 -5.4 -1.3 -2.6C-0.8 -1.8 -0.7 -0.9 -0.7 0C-0.7 0.9 -0.8 1.8 -1.3 2.6C-3.0 5.4 -6.4 6.8 -9.6 6.5C-12.6 6.0 -15.6 5.7 -18.2 6.0C-20.8 6.4 -23.2 7.1 -26.0 6.9C-28.6 6.7 -30.4 5.5 -30.2 3.9L-29.8 0L-30.2 -3.9Z"
        fill="#F5D9A6"
        stroke="#452637"
        strokeWidth="1.05"
        strokeLinejoin="round"
      />

      {/* Strawberry Racing Stripe */}
      <path d="M-29.4 -1.15H-1.9V1.15H-29.4V-1.15Z" fill="#F58B91" opacity="0.88" />
      <path d="M-29.4 0H-2.0" stroke="#FFF4F4" strokeWidth="0.38" opacity="0.72" />

      {/* Bonnet Contours */}
      <path d="M-9.8 -3.6C-7.2 -3.2 -4.6 -2.4 -2.5 -1.6" stroke="#B83F59" strokeWidth="0.58" strokeLinecap="round" opacity="0.65" />
      <path d="M-9.8 3.6C-7.2 3.2 -4.6 2.4 -2.5 1.6" stroke="#B83F59" strokeWidth="0.58" strokeLinecap="round" opacity="0.65" />
      <path
        ref={hoodGlintRef}
        d="M-8.2 -2.6C-6.2 -2.2 -4.2 -1.7 -2.6 -1.1"
        stroke="#FFFDF6"
        strokeWidth="1.05"
        strokeLinecap="round"
        style={{ opacity: 0, pointerEvents: 'none' }}
      />

      {/* Curved Panoramic Front Windscreen + Subtle Specular Reflection */}
      <path d="M-14.0 -4.5C-11.2 -4.3 -9.4 -3.1 -8.8 -1.4V1.4C-9.4 3.1 -11.2 4.3 -14.0 4.5L-15.2 3.4V-3.4L-14.0 -4.5Z" fill="#452637" />
      <path
        ref={windscreenGlintRef}
        d="M-11.4 -3.1C-10.3 -2.5 -9.8 -1.5 -9.7 -0.4"
        stroke="#FFF6EE"
        strokeWidth="0.78"
        strokeLinecap="round"
        style={{ opacity: 0.62, transition: 'opacity 120ms ease-out' }}
      />

      {/* Side Coupe Door Windows */}
      <path d="M-15.5 -4.1L-20.2 -3.7V-3.0L-15.5 -3.3V-4.1Z" fill="#452637" opacity="0.88" />
      <path d="M-15.5 4.1L-20.2 3.7V3.0L-15.5 3.3V4.1Z" fill="#452637" opacity="0.88" />

      {/* Tapered Two-Door Coupe Roof Panel */}
      <path d="M-21.0 -3.1C-19.2 -3.4 -17.0 -3.4 -15.2 -3.1V3.1C-17.0 3.4 -19.2 3.4 -21.0 3.1V-3.1Z" fill="#F5D9A6" stroke="#452637" strokeWidth="0.68" strokeLinejoin="round" />
      <rect x="-20.8" y="-0.95" width="5.4" height="1.9" fill="#F58B91" opacity="0.85" />

      {/* Fastback Rear Windscreen */}
      <path d="M-21.3 -3.1L-26.0 -2.3C-26.6 -1.6 -26.8 -0.8 -26.8 0C-26.8 0.8 -26.6 1.6 -26.0 2.3L-21.3 3.1V-3.1Z" fill="#452637" />
      <path d="M-24.6 -1.5C-25.2 -0.9 -25.4 -0.3 -25.4 0.4" stroke="#FFE5E5" strokeWidth="0.45" strokeLinecap="round" opacity="0.45" />

      {/* Slim Swept Headlights */}
      <path ref={leftHeadRef} d="M-4.3 -4.6L-1.9 -2.8" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
      <path ref={rightHeadRef} d="M-4.3 4.6L-1.9 2.8" stroke="#FFFDF8" strokeWidth="1.25" strokeLinecap="round" />
      <circle ref={leftLensRef} cx="-2.4" cy="-3.2" r="0.55" fill="#F5D9A6" />
      <circle ref={rightLensRef} cx="-2.4" cy="3.2" r="0.55" fill="#F5D9A6" />

      {/* Subtle Brake-Light Glow Halos (visible on pointerdown click) */}
      <ellipse
        ref={leftBrakeHaloRef}
        cx="-30.8"
        cy="-2.95"
        rx="2.6"
        ry="2.0"
        fill="#FF3B5C"
        style={{ opacity: 0, transition: 'opacity 100ms ease-out' }}
      />
      <ellipse
        ref={rightBrakeHaloRef}
        cx="-30.8"
        cy="2.95"
        rx="2.6"
        ry="2.0"
        fill="#FF3B5C"
        style={{ opacity: 0, transition: 'opacity 100ms ease-out' }}
      />

      {/* Small Red Sports Tail Lights */}
      <path ref={leftTailRef} d="M-29.7 -4.2V-1.7" stroke="#D92D48" strokeWidth="1.35" strokeLinecap="round" />
      <path ref={rightTailRef} d="M-29.7 1.7V4.2" stroke="#D92D48" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}
