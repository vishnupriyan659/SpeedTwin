/**
 * SpeedTwin Global Motion Design Tokens
 *
 * Calibrated for 70% cinematic geographical storytelling & 30% refined micro-interactions:
 * - Button feedback:              120–180 ms (150 ms)
 * - Hover transitions:            180–250 ms (210 ms)
 * - Dropdowns & popovers:         220–320 ms (260 ms)
 * - Panel & inspector transitions: 350–500 ms (420 ms)
 * - Module / page transitions:    450–650 ms (520 ms)
 * - Chart & data reveals:         700–1000 ms (840 ms)
 * - Geographical camera motion:   800–1200 ms (960 ms focus / 900 ms reset)
 *
 * Uses natural deceleration (cubic-bezier(0.22, 1, 0.36, 1) & cubic-bezier(0.16, 1, 0.3, 1))
 * with zero theatrical bounce or blocking delays.
 */

export const MODULE_ORDER = [
  'overview',
  'explore',
  'live-drive',
  'analytics',
  'strategy',
  'reports',
];

export function getModuleDirection(prevId, nextId) {
  const prevIdx = MODULE_ORDER.indexOf(prevId);
  const nextIdx = MODULE_ORDER.indexOf(nextId);
  if (prevIdx === -1 || nextIdx === -1 || prevIdx === nextIdx) return 1;
  return nextIdx > prevIdx ? 1 : -1;
}

export const MOTION_EASE = {
  /** Primary deceleration curve — crisp, confident settle */
  out: [0.16, 1, 0.3, 1],
  /** Refined cinematic ease-out curve for module, panel, and chart storytelling */
  gentle: [0.22, 1, 0.36, 1],
  /** Smooth symmetrical curve for continuous glides & indicator slides */
  inOut: [0.4, 0, 0.2, 1],
  /** Fast tactile exit curve */
  exit: [0.4, 0, 1, 1],
};

export const MOTION_DURATION = {
  press: 0.14,          // 140 ms (120–180 ms tactile button feedback)
  hover: 0.21,          // 210 ms (180–250 ms refined hover transitions)
  tooltip: 0.19,        // 190 ms (crisp spatial tooltip reveal)
  popover: 0.26,        // 260 ms (220–320 ms dropdowns & menus)
  panel: 0.42,          // 420 ms (350–500 ms inspector & workspace panels)
  section: 0.38,        // 380 ms (in-module section switching)
  page: 0.52,           // 520 ms (450–650 ms cinematic module transitions)
  pageExit: 0.24,       // 240 ms (swift exit so incoming module feels responsive)
  chart: 0.86,          // 860 ms (700–1000 ms chart line & area storytelling)
  chartBar: 0.72,       // 720 ms (700–1000 ms distribution bar reveals)
  document: 0.46,       // 460 ms (restrained A4 engineering report entrance)
  geoFocusMs: 960,      // 960 ms (800–1200 ms MapLibre segment/corridor focus)
  geoResetMs: 900,      // 900 ms (800–1200 ms MapLibre fit/reset camera)
  geoExploreMs: 1050,   // 1050 ms (800–1200 ms Explore regional fly-to)
  routeTraceMs: 1150,   // 1150 ms (progressive real-geometry highway draw)
};

export const MOTION_TRANSITION = {
  hover: { duration: MOTION_DURATION.hover, ease: MOTION_EASE.gentle },
  press: { duration: MOTION_DURATION.press, ease: MOTION_EASE.out },
  tooltip: { duration: MOTION_DURATION.tooltip, ease: MOTION_EASE.out },
  popover: { duration: MOTION_DURATION.popover, ease: MOTION_EASE.gentle },
  panel: { duration: MOTION_DURATION.panel, ease: MOTION_EASE.gentle },
  section: { duration: MOTION_DURATION.section, ease: MOTION_EASE.gentle },
  page: { duration: MOTION_DURATION.page, ease: MOTION_EASE.gentle },
  tabSlide: { duration: 0.32, ease: MOTION_EASE.out },
  navGlide: { type: 'spring', stiffness: 420, damping: 34, mass: 0.85 },
  bar: { duration: MOTION_DURATION.chartBar, ease: MOTION_EASE.gentle },
  chart: { duration: MOTION_DURATION.chart, ease: MOTION_EASE.gentle },
  document: { duration: MOTION_DURATION.document, ease: MOTION_EASE.gentle },
};

/**
 * Directional page-to-page module transition variants (16px horizontal glide + smooth opacity).
 * Uses only transform + opacity for compositor-only 60fps execution.
 */
export const MODULE_TRANSITION_VARIANTS = {
  initial: (direction = 1) => ({
    opacity: 0,
    x: direction >= 0 ? 18 : -18,
  }),
  animate: {
    opacity: 1,
    x: 0,
    transition: {
      duration: MOTION_DURATION.page,
      ease: MOTION_EASE.gentle,
    },
  },
  exit: (direction = 1) => ({
    opacity: 0,
    x: direction >= 0 ? -14 : 14,
    transition: {
      duration: MOTION_DURATION.pageExit,
      ease: MOTION_EASE.inOut,
    },
  }),
};

/**
 * Directional internal section transition (Analytics / Strategy / Reports tabs).
 */
export const SECTION_TRANSITION_VARIANTS = {
  initial: (direction = 1) => ({
    opacity: 0,
    x: direction >= 0 ? 14 : -14,
  }),
  animate: {
    opacity: 1,
    x: 0,
    transition: {
      duration: MOTION_DURATION.section,
      ease: MOTION_EASE.gentle,
    },
  },
  exit: (direction = 1) => ({
    opacity: 0,
    x: direction >= 0 ? -10 : 10,
    transition: {
      duration: 0.2,
      ease: MOTION_EASE.inOut,
    },
  }),
};

export const POPOVER_VARIANTS = {
  initial: { opacity: 0, y: -7, scale: 0.972 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: MOTION_TRANSITION.popover,
  },
  exit: {
    opacity: 0,
    y: -5,
    scale: 0.98,
    transition: { duration: 0.16, ease: MOTION_EASE.exit },
  },
};

export const TOOLTIP_VARIANTS = {
  initial: { opacity: 0, scale: 0.96, y: 5 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: MOTION_TRANSITION.tooltip,
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: 3,
    transition: { duration: 0.13, ease: MOTION_EASE.exit },
  },
};

export const STAGGER_ITEM = {
  initial: { opacity: 0, y: 10 },
  animate: (index = 0) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.36,
      delay: Math.min(index * 0.055, 0.32),
      ease: MOTION_EASE.gentle,
    },
  }),
};
