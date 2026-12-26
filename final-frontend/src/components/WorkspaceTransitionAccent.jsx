import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotionPref } from './MotionPrimitives.jsx';

const ACCENT_DURATION_MS = {
  overview: 460,
  explore: 440,
  'live-drive': 420,
  analytics: 460,
  strategy: 450,
  reports: 450,
  home: 380,
};

/**
 * Lightweight, non-blocking workspace transition signature accents (380–460ms).
 *
 * - Strictly `pointer-events: none`, GPU-composited (`transform` / `opacity` / `stroke-dashoffset`).
 * - Never blocks interaction, never remounts maps, never interrupts Live Drive playback,
 *   and never fires during the initial cinematic intro.
 * - Completely skipped under `prefers-reduced-motion`.
 */
export default function WorkspaceTransitionAccent({ activeNav, introComplete }) {
  const reducedMotion = useReducedMotionPref();
  const prevNavRef = useRef(activeNav);
  const [activeTransition, setActiveTransition] = useState(null);

  useEffect(() => {
    if (!introComplete) {
      prevNavRef.current = activeNav;
      return undefined;
    }

    if (prevNavRef.current === activeNav) return undefined;
    prevNavRef.current = activeNav;

    if (reducedMotion) {
      setActiveTransition(null);
      return undefined;
    }

    const duration = ACCENT_DURATION_MS[activeNav] || 420;
    const seq = Date.now();
    setActiveTransition({ id: activeNav, seq, duration });

    const timer = window.setTimeout(() => {
      setActiveTransition((curr) => (curr && curr.seq === seq ? null : curr));
    }, duration + 40);

    return () => window.clearTimeout(timer);
  }, [activeNav, introComplete, reducedMotion]);

  if (!activeTransition || reducedMotion) return null;

  const { id, seq } = activeTransition;

  return (
    <div
      key={`${id}-${seq}`}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[55] overflow-hidden select-none"
    >
      {/* OVERVIEW: Progressive champagne road illumination */}
      {id === 'overview' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="h-full w-full st-ws-accent-fade"
        >
          <path
            d="M -60 720 C 310 645, 580 515, 860 540 C 1105 562, 1290 430, 1500 350"
            fill="none"
            stroke="#F5D9A6"
            strokeWidth="12"
            strokeLinecap="round"
            opacity="0.34"
            className="st-ws-road-glow"
          />
          <path
            d="M -60 720 C 310 645, 580 515, 860 540 C 1105 562, 1290 430, 1500 350"
            fill="none"
            stroke="#FFFDF6"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeDasharray="18 22"
            className="st-ws-road-glow"
          />
        </svg>
      )}

      {/* EXPLORE: Unfolding cartographic map-panel creases */}
      {id === 'explore' && (
        <div className="relative h-full w-full st-ws-accent-fade">
          <div className="st-ws-map-fold-left absolute inset-y-0 left-0 w-1/3 border-r border-[#F5D9A6]/75 bg-gradient-to-r from-[#FFF6F3]/42 to-transparent" />
          <div className="st-ws-map-fold-mid absolute inset-y-0 left-1/3 w-1/3 border-r border-[#F5D9A6]/65 bg-gradient-to-b from-[#FCE9C5]/24 to-transparent" />
          <div className="st-ws-map-fold-right absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l from-[#FFF6F3]/42 to-transparent" />
        </div>
      )}

      {/* LIVE DRIVE: Subtle forward lane-mark movement along horizon */}
      {id === 'live-drive' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="h-full w-full st-ws-accent-fade"
        >
          <g className="st-ws-livedrive-lanes">
            <line
              x1="720"
              y1="560"
              x2="720"
              y2="890"
              stroke="#F5D9A6"
              strokeWidth="4"
              strokeDasharray="24 26"
              strokeLinecap="round"
              opacity="0.72"
            />
            <line
              x1="600"
              y1="570"
              x2="420"
              y2="900"
              stroke="#FFB3B8"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.5"
            />
            <line
              x1="840"
              y1="570"
              x2="1020"
              y2="900"
              stroke="#FFB3B8"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.5"
            />
          </g>
        </svg>
      )}

      {/* ANALYTICS: Smooth speed-profile line drawing into position */}
      {id === 'analytics' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="h-full w-full st-ws-accent-fade"
        >
          <line
            x1="120"
            y1="260"
            x2="1320"
            y2="260"
            stroke="#E3A7AF"
            strokeWidth="1"
            strokeDasharray="6 8"
            opacity="0.5"
          />
          <path
            d="M 110 296 C 280 282, 380 202, 540 226 C 690 248, 790 156, 960 184 C 1110 208, 1210 152, 1340 166"
            fill="none"
            stroke="#B83F59"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.55"
            className="st-ws-speed-curve"
          />
          <path
            d="M 110 296 C 280 282, 380 202, 540 226 C 690 248, 790 156, 960 184 C 1110 208, 1210 152, 1340 166"
            fill="none"
            stroke="#F5D9A6"
            strokeWidth="6.5"
            strokeLinecap="round"
            opacity="0.28"
            className="st-ws-speed-curve"
          />
        </svg>
      )}

      {/* STRATEGY: Subtle engineering blueprint hairline alignment reveal */}
      {id === 'strategy' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="h-full w-full st-ws-blueprint-reveal"
        >
          {/* Architectural registration guides */}
          <line x1="96" y1="68" x2="1344" y2="68" stroke="#B83F59" strokeWidth="1" opacity="0.28" />
          <line x1="96" y1="832" x2="1344" y2="832" stroke="#B83F59" strokeWidth="1" opacity="0.24" />
          <line x1="120" y1="48" x2="120" y2="852" stroke="#B83F59" strokeWidth="1" opacity="0.24" />
          <line x1="1320" y1="48" x2="1320" y2="852" stroke="#B83F59" strokeWidth="1" opacity="0.24" />
          {/* Blueprint corner crosshairs */}
          <g stroke="#B83F59" strokeWidth="1.4" opacity="0.52">
            <path d="M 110 68 H 130 M 120 58 V 78" />
            <path d="M 1310 68 H 1330 M 1320 58 V 78" />
            <path d="M 110 832 H 130 M 120 822 V 842" />
            <path d="M 1310 832 H 1330 M 1320 822 V 842" />
          </g>
        </svg>
      )}

      {/* REPORTS: Refined document-slide champagne reflection */}
      {id === 'reports' && (
        <div className="relative h-full w-full overflow-hidden">
          <div
            className="st-ws-report-glint absolute inset-y-0 -left-1/3 w-1/3"
            style={{
              background:
                'linear-gradient(108deg, rgba(255,253,248,0) 0%, rgba(245,217,166,0.34) 48%, rgba(255,253,250,0.52) 55%, rgba(255,253,248,0) 100%)',
            }}
          />
        </div>
      )}

      {/* HOME: Warm champagne top-edge settle glint */}
      {id === 'home' && (
        <div
          className="st-ws-home-settle absolute inset-x-0 top-0 h-[3px]"
          style={{
            background:
              'linear-gradient(90deg, rgba(245,217,166,0) 10%, rgba(245,217,166,0.92) 50%, rgba(245,217,166,0) 90%)',
          }}
        />
      )}
    </div>
  );
}
