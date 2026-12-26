/**
 * SpeedTwin Spatial Motion Architecture
 *
 * Calibrated animation tiers:
 * - Micro-interactions: 120–250ms
 * - Component transitions: 300–500ms
 * - Workspace transitions: 450–750ms
 * - Geographical camera choreography: 600–1200ms
 */

export const MOTION_EASE = {
  out: [0.16, 1, 0.3, 1],
  gentle: [0.22, 1, 0.36, 1],
  expo: [0.19, 1, 0.22, 1],
  inOut: [0.4, 0, 0.2, 1],
  exit: [0.4, 0, 1, 1],
};

export const MOTION_DURATION = {
  // Micro-interactions (120–250ms)
  press: 0.13,
  hover: 0.18,
  tooltip: 0.16,
  popover: 0.24,

  // Component transitions (300–500ms)
  sheet: 0.38,
  panel: 0.38,
  section: 0.34,
  document: 0.4,
  drawer: 0.42,
  reveal: 0.44,
  chartBar: 0.46,

  // Workspace transitions (450–750ms)
  page: 0.52,
  pageExit: 0.28,

  // Geographical camera transitions (ms)
  cameraFocusMs: 820,
  cameraResetMs: 860,
  corridorDrawMs: 1120,
  geoFocusMs: 820,
  geoResetMs: 860,
  geoExploreMs: 860,
  routeTraceMs: 1120,
};

export const MOTION_TRANSITION = {
  navGlide: {
    type: 'spring',
    stiffness: 420,
    damping: 34,
    mass: 0.72,
  },
  tabSlide: {
    type: 'spring',
    stiffness: 460,
    damping: 36,
    mass: 0.65,
  },
  profileNeedle: {
    type: 'spring',
    stiffness: 400,
    damping: 32,
    mass: 0.6,
  },
  popover: {
    duration: MOTION_DURATION.popover,
    ease: MOTION_EASE.out,
  },
  sheet: {
    duration: MOTION_DURATION.sheet,
    ease: MOTION_EASE.expo,
  },
  tooltip: {
    duration: MOTION_DURATION.tooltip,
    ease: MOTION_EASE.out,
  },
  pageEnter: {
    duration: MOTION_DURATION.page,
    ease: MOTION_EASE.expo,
  },
  pageExit: {
    duration: MOTION_DURATION.pageExit,
    ease: MOTION_EASE.inOut,
  },
};

export const MODULE_ORDER = [
  'home',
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

export const MODULE_TRANSITION_VARIANTS = {
  initial: (dir = 1) => ({
    opacity: 0,
    y: dir >= 0 ? 14 : -14,
    scale: 0.992,
  }),
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: MOTION_DURATION.page,
      ease: MOTION_EASE.expo,
    },
  },
  exit: (dir = 1) => ({
    opacity: 0,
    y: dir >= 0 ? -10 : 10,
    scale: 0.995,
    transition: {
      duration: MOTION_DURATION.pageExit,
      ease: MOTION_EASE.inOut,
    },
  }),
};

export const POPOVER_VARIANTS = {
  initial: { opacity: 0, y: 6, scale: 0.985 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: MOTION_TRANSITION.popover,
  },
  exit: {
    opacity: 0,
    y: 4,
    scale: 0.99,
    transition: { duration: 0.14, ease: MOTION_EASE.exit },
  },
};

export const TOOLTIP_VARIANTS = {
  initial: { opacity: 0, y: 5 },
  animate: {
    opacity: 1,
    y: 0,
    transition: MOTION_TRANSITION.tooltip,
  },
  exit: {
    opacity: 0,
    y: 3,
    transition: { duration: 0.12, ease: MOTION_EASE.exit },
  },
};

export const SECTION_TRANSITION_VARIANTS = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: MOTION_DURATION.section,
      ease: MOTION_EASE.out,
    },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: {
      duration: 0.18,
      ease: MOTION_EASE.inOut,
    },
  },
};

