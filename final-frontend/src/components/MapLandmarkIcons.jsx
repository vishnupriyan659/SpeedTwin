import React from 'react';

/**
 * Midnight Indigo & Champagne Illustrated Geographical Landmark Metadata
 *
 * Each landmark type has its own distinctive miniature SVG silhouette (never identical circular badges):
 * - School: miniature gable schoolhouse silhouette with warm roof & indigo facade
 * - Hospital: architectural medical shield plaque with crisp cross
 * - Junction: highway diamond interchange sign with branching arrows
 * - Pedestrian / Crossing: zebra crosswalk signpost pennant
 * - Bus stop: compact transit stop shelter sign
 * - Start / End: highway origin kilometer-stone & terminus milestone diamond
 */
export const LANDMARK_STYLE_META = {
  school: {
    label: 'School zone',
    accent: '#FFB547',
    stroke: '#343451',
    timelineDot: '#FFB547',
  },
  college: {
    label: 'College / Campus',
    accent: '#FFB547',
    stroke: '#343451',
    timelineDot: '#FFB547',
  },
  hospital: {
    label: 'Hospital',
    accent: '#FF4D61',
    stroke: '#343451',
    timelineDot: '#FF4D61',
  },
  junction: {
    label: 'Highway junction',
    accent: '#E6C990',
    stroke: '#343451',
    timelineDot: '#E6C990',
  },
  pedestrian: {
    label: 'Pedestrian crossing',
    accent: '#F8F5EE',
    stroke: '#343451',
    timelineDot: '#D2D0DF',
  },
  crossing: {
    label: 'Pedestrian crossing',
    accent: '#F8F5EE',
    stroke: '#343451',
    timelineDot: '#D2D0DF',
  },
  bus_stop: {
    label: 'Bus stop',
    accent: '#E6C990',
    stroke: '#343451',
    timelineDot: '#D2D0DF',
  },
  speed_breaker: {
    label: 'Speed breaker',
    accent: '#FFB547',
    stroke: '#343451',
    timelineDot: '#FFB547',
  },
  traffic_signal: {
    label: 'Traffic signal',
    accent: '#FF4D61',
    stroke: '#343451',
    timelineDot: '#FF4D61',
  },
  roundabout: {
    label: 'Roundabout',
    accent: '#E6C990',
    stroke: '#343451',
    timelineDot: '#E6C990',
  },
  start: {
    label: 'Corridor origin',
    accent: '#E6C990',
    stroke: '#343451',
    timelineDot: '#E6C990',
  },
  end: {
    label: 'Corridor destination',
    accent: '#F8F5EE',
    stroke: '#343451',
    timelineDot: '#F8F5EE',
  },
  default: {
    label: 'Landmark',
    accent: '#E6C990',
    stroke: '#343451',
    timelineDot: '#D2D0DF',
  },
};

export function getLandmarkMeta(type) {
  return LANDMARK_STYLE_META[type] || LANDMARK_STYLE_META.default;
}

/**
 * Distinct Illustrated Map Landmark SVG Symbols (No uniform circular enclosures!)
 *
 * Designed to stand clearly on both natural Street Map and Satellite imagery with
 * crisp Midnight Indigo outlines and selective Champagne / semantic detailing.
 */
export function LandmarkMapSymbol({ type, size = 24, active = false, className = '' }) {
  const strokeWidth = active ? 1.55 : 1.3;

  if (type === 'school' || type === 'college') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Miniature architectural gable schoolhouse */}
        <path
          d="M12 3.2L20.4 9.6H18.4V19.6H5.6V9.6H3.6L12 3.2Z"
          fill="#343451"
          stroke="#F8F5EE"
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {/* Warm amber roof eaves accent */}
        <path
          d="M4.2 9.4L12 3.6L19.8 9.4"
          stroke="#FFB547"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Bell cupola & doorway */}
        <circle cx="12" cy="8.7" r="1.45" fill="#E6C990" />
        <path d="M10.1 19.4V13.8H13.9V19.4" fill="#E6C990" />
      </svg>
    );
  }

  if (type === 'hospital') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Architectural medical shield plaque */}
        <path
          d="M5.4 4.2H18.6C19.5 4.2 20.2 4.9 20.2 5.8V12.8C20.2 16.5 16.6 19.3 12 20.8C7.4 19.3 3.8 16.5 3.8 12.8V5.8C3.8 4.9 4.5 4.2 5.4 4.2Z"
          fill="#F8F5EE"
          stroke="#343451"
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {/* High-contrast medical cross */}
        <path
          d="M10.2 7.2H13.8V10.4H17V13.8H13.8V17H10.2V13.8H7V10.4H10.2V7.2Z"
          fill="#D93248"
        />
      </svg>
    );
  }

  if (type === 'junction') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Highway diamond interchange warning sign */}
        <path
          d="M12 2.4L21.6 12L12 21.6L2.4 12L12 2.4Z"
          fill="#E6C990"
          stroke="#343451"
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {/* Branching road arrows */}
        <path
          d="M12 17.6V11.6M12 11.6L8.2 7.8M12 11.6L15.8 7.8"
          stroke="#262640"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M8.2 10.3V7.8H10.7M15.8 10.3V7.8H13.3"
          stroke="#262640"
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (type === 'pedestrian' || type === 'crossing') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Triangular road crossing sign */}
        <path
          d="M12 3L21.2 19.2H2.8L12 3Z"
          fill="#343451"
          stroke="#E6C990"
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {/* Walking figure & zebra stripes */}
        <circle cx="12.3" cy="8.5" r="1.35" fill="#F8F5EE" />
        <path
          d="M11.7 10.7L10.3 14.5M12.2 11.3L14 13.1M11.6 13.4L13.3 15.6"
          stroke="#F8F5EE"
          strokeWidth="1.45"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M7.2 17.2H9.2M11 17.2H13M14.8 17.2H16.8" stroke="#E6C990" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (type === 'bus_stop') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Transit stop upright plaque + post */}
        <line x1="12" y1="18.2" x2="12" y2="21.8" stroke="#343451" strokeWidth="2.2" strokeLinecap="round" />
        <rect
          x="4.5"
          y="3.6"
          width="15"
          height="14.6"
          rx="3"
          fill="#3D3D60"
          stroke="#F8F5EE"
          strokeWidth={strokeWidth}
        />
        <rect x="7.2" y="6.2" width="9.6" height="5.2" rx="1.2" fill="#E6C990" />
        <circle cx="8.6" cy="14.2" r="1.25" fill="#F8F5EE" />
        <circle cx="15.4" cy="14.2" r="1.25" fill="#F8F5EE" />
      </svg>
    );
  }

  if (type === 'speed_breaker') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Triangular speed-calming hump warning sign */}
        <path
          d="M12 3.2L21.2 19.2H2.8L12 3.2Z"
          fill="#FFB547"
          stroke="#343451"
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        <path
          d="M6.4 16.4H8.6C9.5 16.4 10.2 13.4 12 13.4C13.8 13.4 14.5 16.4 15.4 16.4H17.6"
          stroke="#343451"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (type === 'traffic_signal') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Upright traffic signal housing */}
        <line x1="12" y1="19.2" x2="12" y2="22" stroke="#343451" strokeWidth="2.1" strokeLinecap="round" />
        <rect
          x="7.6"
          y="2.8"
          width="8.8"
          height="16.4"
          rx="3"
          fill="#343451"
          stroke="#F8F5EE"
          strokeWidth={strokeWidth}
        />
        <circle cx="12" cy="6.6" r="1.65" fill="#FF4D61" />
        <circle cx="12" cy="11" r="1.65" fill="#FFB547" />
        <circle cx="12" cy="15.4" r="1.65" fill="#35E5AA" />
      </svg>
    );
  }

  if (type === 'roundabout') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Circular roundabout sign */}
        <circle cx="12" cy="12" r="9.2" fill="#343451" stroke="#E6C990" strokeWidth={strokeWidth} />
        <path
          d="M12 6.8A5.2 5.2 0 0 1 16.9 10.2M16.6 14.5A5.2 5.2 0 0 1 10.2 16.9M7.2 13.8A5.2 5.2 0 0 1 9.5 7.4"
          stroke="#F8F5EE"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <circle cx="12" cy="12" r="1.7" fill="#E6C990" />
      </svg>
    );
  }

  if (type === 'start') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Highway origin kilometer stone */}
        <path
          d="M5.5 19.6V10.2C5.5 6.4 8.4 3.6 12 3.6C15.6 3.6 18.5 6.4 18.5 10.2V19.6H5.5Z"
          fill="#343451"
          stroke="#E6C990"
          strokeWidth="1.65"
          strokeLinejoin="round"
        />
        <path d="M5.8 11.4H18.2" stroke="#E6C990" strokeWidth="1.25" />
        <path d="M9.6 8.2L12 6.2L14.4 8.2" stroke="#F8F5EE" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="12" cy="15.4" r="1.6" fill="#E6C990" />
      </svg>
    );
  }

  if (type === 'end') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        {/* Highway terminus chequered flagstone */}
        <path
          d="M5.5 19.6V10.2C5.5 6.4 8.4 3.6 12 3.6C15.6 3.6 18.5 6.4 18.5 10.2V19.6H5.5Z"
          fill="#E6C990"
          stroke="#343451"
          strokeWidth="1.65"
          strokeLinejoin="round"
        />
        <rect x="8.8" y="8.4" width="3.2" height="3.2" fill="#343451" />
        <rect x="12" y="11.6" width="3.2" height="3.2" fill="#343451" />
        <rect x="12" y="8.4" width="3.2" height="3.2" fill="#F8F5EE" />
        <rect x="8.8" y="11.6" width="3.2" height="3.2" fill="#F8F5EE" />
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 3.4L19.8 12L12 20.6L4.2 12L12 3.4Z"
        fill="#3D3D60"
        stroke="#E6C990"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.2" fill="#E6C990" />
    </svg>
  );
}

/**
 * Compact inline glyph used in sidebar nearby landmark lists
 */
export function LandmarkGlyph({ type, size = 16, className = '' }) {
  return <LandmarkMapSymbol type={type} size={size} className={className} />;
}
