import React from 'react';

/**
 * Handcrafted SVG Control Illustrations & Road-Safety Emblems for SpeedTwin Live Drive.
 * Built with consistent 1.6px–1.8px stroke weights, deep berry (#452637),
 * strawberry (#B83F59), champagne (#F5D9A6), and warm ivory (#FFFDFB).
 */

export function PlayPauseControlIcon({ playing = false, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.4" />
      {playing ? (
        <g>
          <rect x="8.2" y="7.4" width="2.8" height="9.2" rx="1.1" fill="currentColor" />
          <rect x="13" y="7.4" width="2.8" height="9.2" rx="1.1" fill="currentColor" />
        </g>
      ) : (
        <path
          d="M9.6 7.5L17.2 12L9.6 16.5V7.5Z"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function RecenterPointerIcon({ following = true, className = 'h-4.5 w-4.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="8.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray={following ? 'none' : '3.5 2.5'}
        strokeOpacity={following ? '0.36' : '0.85'}
      />
      <path d="M12 1.8V4.2M12 19.8V22.2M1.8 12H4.2M19.8 12H22.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <g className={`st-icon-pin-settle ${!following ? 'transition-transform duration-300' : ''}`}>
        <path
          d="M12 6.2L16.3 15.8L12 13.5L7.7 15.8L12 6.2Z"
          fill={following ? 'currentColor' : '#F5D9A6'}
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export function SatelliteLayersIcon({ active = false, className = 'h-4.5 w-4.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`${className} overflow-visible`} aria-hidden="true">
      {/* Top terrain / imagery plate */}
      <g className="st-icon-layers-top">
        <path
          d="M12 3.6L20.5 8.1L12 12.6L3.5 8.1L12 3.6Z"
          fill={active ? '#F5D9A6' : 'currentColor'}
          fillOpacity={active ? '0.9' : '0.16'}
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Miniature road line etched onto top layer */}
        <path d="M8.8 8.3C10.5 7.2 13.4 9.1 15.4 7.7" stroke={active ? '#452637' : 'currentColor'} strokeWidth="1.2" strokeLinecap="round" />
      </g>
      {/* Middle contour layer */}
      <path
        d="M4.2 12.2L12 16.4L19.8 12.2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="st-icon-layers-mid"
      />
      {/* Lower datum layer */}
      <path
        d="M5.4 16.2L12 19.8L18.6 16.2"
        stroke="currentColor"
        strokeOpacity="0.6"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="st-icon-layers-bot"
      />
    </svg>
  );
}

export function AudioWavesIcon({ enabled = false, className = 'h-4.5 w-4.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.5 9.6H8.2L13 5.6V18.4L8.2 14.4H4.5C3.95 14.4 3.5 13.95 3.5 13.4V10.6C3.5 10.05 3.95 9.6 4.5 9.6Z"
        fill="currentColor"
        fillOpacity={enabled ? '0.2' : '0.1'}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {enabled ? (
        <>
          <path
            d="M16.1 9.1C17.2 10.1 17.7 11.0 17.7 12C17.7 13.0 17.2 13.9 16.1 14.9"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path
            d="M18.6 6.7C20.3 8.2 21.1 9.9 21.1 12C21.1 14.1 20.3 15.8 18.6 17.3"
            stroke="currentColor"
            strokeOpacity="0.65"
            strokeWidth="1.55"
            strokeLinecap="round"
          />
        </>
      ) : (
        <path d="M16.2 9.4L20.8 14.6M20.8 9.4L16.2 14.6" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function CameraPerspectiveIcon({ mode = 'navigation', className = 'h-4.5 w-4.5' }) {
  const isNav = mode === 'navigation';
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {isNav ? (
        <>
          {/* Tilted 3D perspective road */}
          <path
            d="M8.4 4.5H15.6L20.4 19.5H3.6L8.4 4.5Z"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M12 6.8V9.2M12 11.4V14.4M12 16.6V18.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M3 4.5H21" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.2" strokeLinecap="round" />
        </>
      ) : (
        <>
          {/* Flat top-down road corridor */}
          <rect
            x="6.5"
            y="3.8"
            width="11"
            height="16.4"
            rx="2"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path d="M12 6.4V9.0M12 11.2V13.8M12 16.0V17.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function FoldedRouteMapIcon({ className = 'h-4.5 w-4.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.5 6.4L9 4.2L15 6.4L20.5 4.2V17.6L15 19.8L9 17.6L3.5 19.8V6.4Z"
        fill="#FFFDFB"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
      <path d="M9 4.2V17.6M15 6.4V19.8" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.3" />
      <path d="M6.2 14.6C8.2 11.2 11.2 13.6 13.4 10.6C14.8 8.8 16.2 9.4 17.8 8.2" stroke="#B83F59" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="6.2" cy="14.6" r="1.7" fill="#35E5AA" stroke="#452637" strokeWidth="1.1" />
      <circle cx="17.8" cy="8.2" r="1.7" fill="#B83F59" stroke="#FFFDFB" strokeWidth="1" />
    </svg>
  );
}

export function HazardStepIcon({ direction = 'next', className = 'h-4 w-4' }) {
  const isPrev = direction === 'prev';
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {/* Miniature road warning diamond */}
      <path
        d={isPrev ? 'M14.5 6.4L19.6 11.5L14.5 16.6L9.4 11.5L14.5 6.4Z' : 'M9.5 6.4L14.6 11.5L9.5 16.6L4.4 11.5L9.5 6.4Z'}
        fill="#F5D9A6"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <path d={isPrev ? 'M14.5 9.6V12.1M14.5 13.8V14' : 'M9.5 9.6V12.1M9.5 13.8V14'} stroke="#452637" strokeWidth="1.6" strokeLinecap="round" />
      {/* Directional step arrow */}
      <path
        d={isPrev ? 'M7.5 8.5L4.2 11.5L7.5 14.5' : 'M16.5 8.5L19.8 11.5L16.5 14.5'}
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FitRouteIcon({ className = 'h-4.5 w-4.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.5 8.5V5.5C4.5 4.95 4.95 4.5 5.5 4.5H8.5M15.5 4.5H18.5C19.05 4.5 19.5 4.95 19.5 5.5V8.5M19.5 15.5V18.5C19.5 19.05 19.05 19.5 18.5 19.5H15.5M8.5 19.5H5.5C4.95 19.5 4.5 19.05 4.5 18.5V15.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M8 15.5C9.5 12.2 14.5 11.8 16 8.5" stroke="#B83F59" strokeWidth="2" strokeLinecap="round" />
      <circle cx="8" cy="15.5" r="1.7" fill="#35E5AA" stroke="currentColor" strokeWidth="1.1" />
      <circle cx="16" cy="8.5" r="1.7" fill="#B83F59" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

export function ZoomIcon({ kind = 'in', className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1.35" />
      <path d="M8.2 12H15.8" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" />
      {kind === 'in' && <path d="M12 8.2V15.8" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" />}
    </svg>
  );
}

export function RestartLoopIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.4 10.2A7 7 0 1 1 6.8 16.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M4.2 6.2V10.5H8.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CompassDialIcon({ bearing = 0, northLocked = false, className = 'h-4.5 w-4.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.8" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.45" />
      <g className="st-icon-compass-needle">
        <g style={{ transform: `rotate(${-bearing}deg)`, transformOrigin: '12px 12px', transition: 'transform 120ms linear' }}>
          <path d="M12 5.2L14.4 12H9.6L12 5.2Z" fill="#B83F59" />
          <path d="M12 18.8L14.4 12H9.6L12 18.8Z" fill={northLocked ? '#452637' : '#D9B6BD'} />
          <circle cx="12" cy="12" r="1.4" fill="#FFFDFB" stroke="#452637" strokeWidth="1" />
        </g>
      </g>
    </svg>
  );
}

export function MoreInstrumentsIcon({ open = false, className = 'h-4.5 w-4.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4.5 7.5H19.5M4.5 12H19.5M4.5 16.5H19.5" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx={open ? '15.2' : '9.2'} cy="7.5" r="2.2" fill={open ? '#F5D9A6' : 'currentColor'} stroke="currentColor" strokeWidth="1.3" />
      <circle cx={open ? '8.8' : '15.2'} cy="12" r="2.2" fill={open ? '#F5D9A6' : 'currentColor'} stroke="currentColor" strokeWidth="1.3" />
      <circle cx={open ? '13.4' : '10.6'} cy="16.5" r="2.2" fill={open ? '#F5D9A6' : 'currentColor'} stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

export function FullscreenFrameIcon({ isFullscreen = false, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {isFullscreen ? (
        <path
          d="M9 4.5V9H4.5M15 4.5V9H19.5M19.5 15H15V19.5M4.5 15H9V19.5"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M4.5 9V5.5C4.5 4.95 4.95 4.5 5.5 4.5H9M15 4.5H18.5C19.05 4.5 19.5 4.95 19.5 5.5V9M19.5 15V18.5C19.5 19.05 19.05 19.5 18.5 19.5H15M9 19.5H5.5C4.95 19.5 4.5 19.05 4.5 18.5V15"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function CheckeredFinishIcon({ className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M5.5 4V20.5" stroke="#452637" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="6.5" y="4.5" width="12.5" height="9" rx="1.6" fill="#FFFDFB" stroke="#452637" strokeWidth="1.5" />
      <rect x="6.8" y="4.8" width="3.1" height="3" fill="#452637" />
      <rect x="13" y="4.8" width="3.1" height="3" fill="#452637" />
      <rect x="9.9" y="7.8" width="3.1" height="3" fill="#B83F59" />
      <rect x="16.1" y="7.8" width="2.7" height="3" fill="#452637" />
      <rect x="6.8" y="10.8" width="3.1" height="2.4" fill="#452637" />
      <rect x="13" y="10.8" width="3.1" height="2.4" fill="#F5D9A6" />
    </svg>
  );
}

/**
 * Handcrafted Overhead Highway Direction Sign Arrow.
 */
export function NavDirectionSignIcon({ cue = '', className = 'h-7 w-7' }) {
  const lower = String(cue || '').toLowerCase();
  const isArrive = lower.includes('arriv');
  const isRight = lower.includes('right');
  const isLeft = lower.includes('left');

  if (isArrive) {
    return <CheckeredFinishIcon className={className} />;
  }

  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <rect x="2" y="2" width="24" height="24" rx="7" fill="#FFFDFB" stroke="#E3A7AF" strokeWidth="1.4" />
      {isRight ? (
        <>
          <path d="M10.5 21V13.5C10.5 11.2 12.3 9.5 14.6 9.5H19" stroke="#452637" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M15.8 6.4L19.4 9.5L15.8 12.6" stroke="#B83F59" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : isLeft ? (
        <>
          <path d="M17.5 21V13.5C17.5 11.2 15.7 9.5 13.4 9.5H9" stroke="#452637" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M12.2 6.4L8.6 9.5L12.2 12.6" stroke="#B83F59" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <path d="M14 21V7.6" stroke="#452637" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M9.6 11.5L14 7.1L18.4 11.5" stroke="#B83F59" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/**
 * Handcrafted Road-Safety Hazard Emblem for Navigation Sign & Progress Strip.
 */
export function IllustratedHazardEmblem({ kind = 'caution', className = 'h-7 w-7' }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      {/* Classic Indian/International triangular road sign plate */}
      <path
        d="M16 3.2L29 26.2C29.45 27 28.88 28 27.95 28H4.05C3.12 28 2.55 27 3 26.2L16 3.2Z"
        fill="#FFFDFB"
        stroke="#B83F59"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      {kind === 'school' ? (
        /* Miniature schoolhouse roof & bell silhouette */
        <g>
          <path d="M16 11.5L21.5 15.5V23.2H10.5V15.5L16 11.5Z" fill="#F5D9A6" stroke="#452637" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M14.4 23.2V19.4H17.6V23.2" fill="#FFFDFB" stroke="#452637" strokeWidth="1.2" />
          <circle cx="16" cy="15.8" r="1.2" fill="#B83F59" />
        </g>
      ) : kind === 'hospital' ? (
        /* Medical pavilion cross */
        <path d="M14.2 13.5H17.8V17.1H21.4V20.7H17.8V24.3H14.2V20.7H10.6V17.1H14.2V13.5Z" fill="#B83F59" stroke="#452637" strokeWidth="1.1" strokeLinejoin="round" />
      ) : kind === 'bus_stop' ? (
        /* Sheltered bus bay */
        <g>
          <path d="M10.5 15.6H21.5M12 15.6V23.2M20 15.6V23.2" stroke="#452637" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="13.2" y="18.2" width="5.6" height="3.2" rx="0.8" fill="#F5D9A6" stroke="#452637" strokeWidth="1.2" />
        </g>
      ) : kind === 'junction' ? (
        /* Village T / Y road fork */
        <g stroke="#452637" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 24V12.5" />
          <path d="M16 18.2L21 15" />
          <path d="M16 18.2L11 15" />
        </g>
      ) : kind === 'pedestrian' ? (
        /* Zebra crossing bars + walking figure */
        <g>
          <circle cx="16" cy="13.2" r="1.6" fill="#452637" />
          <path d="M16 15.2V19.5M16 16.8L13.5 18.6M16 16.8L18.6 18.4M16 19.5L14 23M16 19.5L18.3 23" stroke="#452637" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M10.5 24.4H12.8M14.8 24.4H17.2M19.2 24.4H21.5" stroke="#B83F59" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      ) : kind === 'sharp_curve' ? (
        /* Curved bend arrow */
        <g stroke="#452637" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12.5 23.6V19C12.5 16.8 14.2 15.4 16.8 15.4H19.4" />
          <path d="M17.2 13L19.8 15.4L17.2 17.8" stroke="#B83F59" />
        </g>
      ) : kind === 'speed_breaker' ? (
        /* Calming road hump */
        <g>
          <path d="M9.5 22.8H12.2C13.6 19.2 18.4 19.2 19.8 22.8H22.5" fill="#F5D9A6" stroke="#452637" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ) : kind === 'railway_crossing' ? (
        /* Railway gate bars */
        <g stroke="#452637" strokeWidth="1.6" strokeLinecap="round">
          <path d="M10.5 23.2L21.5 15.2M21.5 23.2L10.5 15.2" />
          <path d="M10 23.6H22" stroke="#B83F59" strokeWidth="1.8" />
        </g>
      ) : (
        /* Exclamation mark */
        <g>
          <path d="M16 12.2V19.2" stroke="#452637" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="16" cy="22.8" r="1.4" fill="#B83F59" />
        </g>
      )}
    </svg>
  );
}
