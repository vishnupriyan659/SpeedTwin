import React from 'react';
import { SpeedTwinWordmark } from './SpeedTwinWordmark.jsx';

/**
 * SpeedTwin Original Brand Emblem
 *
 * Refined dual-carriageway digital-twin highway mark:
 * - variant="blossom" (Deep Berry #452637 + Raspberry #B83F59 + Champagne #F5D9A6 for Overview & Intro)
 * - variant="dark" (preserved for untouched secondary modules)
 */
export function SpeedTwinMark({
  size = 24,
  className = '',
  animateDraw = false,
  variant = 'dark',
}) {
  const palette =
    variant === 'blossom'
      ? {
          frame: '#B83F59',
          primary: '#452637',
          secondary: '#B83F59',
          sweep: '#F5D9A6',
          bridge: '#F5D9A6',
          waypointFill: '#FFF7E8',
        }
      : {
          frame: '#46484F',
          primary: '#F4F1EA',
          secondary: '#C9B896',
          sweep: '#C9B896',
          bridge: '#C9B896',
          waypointFill: '#0F1012',
        };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 overflow-visible ${className}`}
    >
      {/* Subtle cartographic precision corner brackets */}
      <path
        d="M2.25 7.2V3.25H6.2M21.8 24.75H25.75V20.8"
        stroke={palette.frame}
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.72"
      />

      {/* Physical Highway Continuous S-Curve */}
      <path
        d="M5.4 23.6C5.6 16.0 14.3 15.8 15.8 4.4"
        stroke={palette.primary}
        strokeWidth="2.55"
        strokeLinecap="round"
        style={
          animateDraw
            ? {
                strokeDasharray: 34,
                strokeDashoffset: 0,
              }
            : undefined
        }
      />

      {/* Digital Twin Parallel Mirror Spline */}
      <path
        d="M12.0 23.6C12.5 17.2 20.8 16.6 22.6 4.4"
        stroke={palette.secondary}
        strokeWidth="2.0"
        strokeLinecap="round"
        strokeOpacity="0.96"
      />

      {/* Travelling Directional Champagne Route Sweep on Hover */}
      <path
        d="M5.4 23.6C5.6 16.0 14.3 15.8 15.8 4.4"
        stroke={palette.sweep}
        strokeWidth="2.45"
        strokeLinecap="round"
        strokeDasharray="48"
        strokeDashoffset="48"
        className="st-brand-route-sweep"
      />

      {/* Twin-Bridge Synchronization Link & Survey Waypoints */}
      <path
        d="M11.3 14.1L17.7 13.6"
        stroke={palette.bridge}
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d="M11.3 14.1L17.7 13.6"
        stroke={palette.primary}
        strokeWidth="1.05"
        strokeOpacity="0.65"
        strokeLinecap="round"
      />
      <circle
        cx="11.1"
        cy="14.15"
        r="2.25"
        fill={palette.waypointFill}
        stroke={palette.primary}
        strokeWidth="1.55"
        className="transition-transform duration-200 ease-out origin-center group-hover:scale-115"
      />
      <circle
        cx="17.85"
        cy="13.55"
        r="1.7"
        fill={palette.secondary}
        stroke={palette.waypointFill}
        strokeWidth="0.65"
      />
    </svg>
  );
}

/**
 * SpeedTwin Editorial Wordmark Lockup
 *
 * - variant="blossom" (Overview & Intro): Renders the handcrafted bespoke SpeedTwinWordmark SVG
 *   with shared vector geometry across cinematic intro and floating header.
 * - variant="dark": Preserved cleanly for untouched secondary modules.
 */
export function SpeedTwinLockup({
  size = 22,
  showWordmark = true,
  justLanded = false,
  wordmarkClassName = '',
  className = '',
  variant = 'dark',
}) {
  const isBlossom = variant === 'blossom';

  return (
    <span className={`inline-flex items-center gap-2 select-none whitespace-nowrap ${className}`}>
      <SpeedTwinMark size={size} variant={variant} />
      {showWordmark &&
        (isBlossom ? (
          <SpeedTwinWordmark
            variant="header"
            justLanded={justLanded}
            className={wordmarkClassName}
          />
        ) : (
          <span
            className={`inline-flex items-baseline gap-0 font-display font-bold leading-none tracking-[-0.03em] text-[#F4F1EA] ${wordmarkClassName || 'text-[16px]'}`}
          >
            <span>Speed</span>
            <span className="text-[#C9B896]">Twin</span>
          </span>
        ))}
    </span>
  );
}

export default SpeedTwinLockup;
