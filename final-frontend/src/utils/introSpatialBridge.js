import { getSegmentColour } from '../adapters/previewDataAdapter.js';

/**
 * Spatial Bridge between the Miniature-World Introduction & Live MapLibre Overview
 *
 * - Reads the real MapLibre GL JS instance and calls `map.project()` on genuine
 *   corridor segment coordinates (STRICTLY read-only — never mutates corridor data).
 * - Resamples both illustrated and real routes into compatible N-point arc-length sequences
 *   while preserving endpoint orientation and exact road safety colours.
 * - Tracks live pointer coordinates during intro playback and dispatches a seamless
 *   coupe-to-cursor handoff event for CustomNavigationCursor.
 */

const COUPE_HANDOFF_EVENT = 'speedtwin:coupe-cursor-handoff';

let activeMapBridge = {
  map: null,
  wrapperEl: null,
  isStyleReady: () => false,
};

// 'initializing' | 'recovering' | 'loading' | 'ready' | 'fallback-2d'
let overviewMapReadiness = 'initializing';
const readinessListeners = new Set();

// Single-owner highway visibility gate during the intro:
// false while OpeningSequence owns the continuous illustrated -> morphed highway,
// atomically flips to true on the exact frame morphT reaches 1.0 (or on Skip/Escape/reducedMotion).
let introRoadHandoffReady = false;
const roadHandoffListeners = new Set();

let lastPointerState = {
  x: -1,
  y: -1,
  hasPointer: false,
  isFinePointer: false,
  updatedAt: 0,
};

let pointerTrackerRefCount = 0;
let pointerMoveHandler = null;

export function setIntroRoadHandoffReady(ready) {
  const next = Boolean(ready);
  if (introRoadHandoffReady === next) return;
  introRoadHandoffReady = next;
  roadHandoffListeners.forEach((fn) => {
    try {
      fn(introRoadHandoffReady);
    } catch {
      // Ignore subscriber error
    }
  });
}

export function isIntroRoadHandoffReady() {
  return introRoadHandoffReady;
}

export function subscribeIntroRoadHandoff(fn) {
  if (typeof fn !== 'function') return () => {};
  roadHandoffListeners.add(fn);
  fn(introRoadHandoffReady);
  return () => roadHandoffListeners.delete(fn);
}

export function setOverviewMapReadiness(nextStatus) {
  if (!nextStatus || overviewMapReadiness === nextStatus) return;
  overviewMapReadiness = nextStatus;
  readinessListeners.forEach((fn) => {
    try {
      fn(overviewMapReadiness);
    } catch {
      // Ignore subscriber error
    }
  });
}

export function getOverviewMapReadiness() {
  return overviewMapReadiness;
}

export function isOverviewMapReadyForHandoff() {
  return overviewMapReadiness === 'ready' || overviewMapReadiness === 'fallback-2d';
}

export function subscribeOverviewMapReadiness(fn) {
  if (typeof fn !== 'function') return () => {};
  readinessListeners.add(fn);
  fn(overviewMapReadiness);
  return () => readinessListeners.delete(fn);
}

export function registerOverviewMapInstance(map, wrapperEl, isStyleReadyFn = () => true) {
  activeMapBridge = {
    map: map || null,
    wrapperEl: wrapperEl || null,
    isStyleReady: typeof isStyleReadyFn === 'function' ? isStyleReadyFn : () => true,
  };
}

export function unregisterOverviewMapInstance(map) {
  if (!map || activeMapBridge.map === map) {
    activeMapBridge = {
      map: null,
      wrapperEl: null,
      isStyleReady: () => false,
    };
  }
}

export function getOverviewMapBridge() {
  return activeMapBridge;
}

/**
 * Parse a #RRGGBB hex string into [r, g, b].
 */
export function parseHexRgb(hex) {
  if (typeof hex !== 'string') return [163, 170, 184];
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return [163, 170, 184];
  const num = Number.parseInt(clean, 16);
  if (Number.isNaN(num)) return [163, 170, 184];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function lerpHexColor(hexA, hexB, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Compute MapLibre `st-segments-core` exact rendered road stroke width (px) at zoom.
 * Matches CorridorMap.jsx zoom stops: 11 -> 5.2, 14 -> 7.5, 17 -> 11.0, 19 -> 14.0.
 */
export function computeMapRoadWidthPx(zoom) {
  const z = Number.isFinite(zoom) ? zoom : 13.2;
  if (z <= 11) return 5.2;
  if (z <= 14) return 5.2 + ((z - 11) / 3) * (7.5 - 5.2);
  if (z <= 17) return 7.5 + ((z - 14) / 3) * (11.0 - 7.5);
  if (z <= 19) return 11.0 + ((z - 17) / 2) * (14.0 - 11.0);
  return 14.0;
}

/**
 * Resample any 2D polyline [{ x, y, color? }, ...] into exactly `sampleCount + 1`
 * arc-length evenly spaced points while preserving per-vertex safety colours.
 */
export function resamplePolyline(rawPoints, sampleCount = 120) {
  if (!Array.isArray(rawPoints) || rawPoints.length < 2) return [];
  const count = Math.max(2, Math.floor(sampleCount));

  // Filter non-finite points & build cumulative arc-length table
  const valid = rawPoints.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (valid.length < 2) return [];

  const cum = new Float64Array(valid.length);
  cum[0] = 0;
  for (let i = 1; i < valid.length; i++) {
    const dx = valid[i].x - valid[i - 1].x;
    const dy = valid[i].y - valid[i - 1].y;
    cum[i] = cum[i - 1] + Math.hypot(dx, dy);
  }
  const totalLen = cum[valid.length - 1];
  if (totalLen < 1e-3) return [];

  const resampled = new Array(count + 1);
  let segIdx = 0;

  for (let k = 0; k <= count; k++) {
    const targetDist = (k / count) * totalLen;
    while (segIdx < valid.length - 2 && cum[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const d0 = cum[segIdx];
    const d1 = cum[segIdx + 1];
    const span = Math.max(1e-6, d1 - d0);
    const localT = Math.max(0, Math.min(1, (targetDist - d0) / span));
    const p0 = valid[segIdx];
    const p1 = valid[segIdx + 1];

    resampled[k] = {
      x: p0.x + (p1.x - p0.x) * localT,
      y: p0.y + (p1.y - p0.y) * localT,
      color: localT < 0.5 ? p0.color || p1.color || '#35E5AA' : p1.color || p0.color || '#35E5AA',
    };
  }

  return resampled;
}

/**
 * Preserve natural directional alignment between the illustrated highway and the real
 * projected highway without ever reversing or altering real corridor geometry.
 * If the real corridor runs right-to-left (or bottom-to-top) compared to the illustrated
 * path, re-indexes the illustrated path so point-to-point morphing never crosses over itself.
 */
export function alignSourceOrientation(sourcePts, targetPts) {
  if (!sourcePts?.length || !targetPts?.length) return sourcePts || [];
  const s0 = sourcePts[0];
  const s1 = sourcePts[sourcePts.length - 1];
  const t0 = targetPts[0];
  const t1 = targetPts[targetPts.length - 1];

  const directCost =
    Math.hypot(s0.x - t0.x, s0.y - t0.y) + Math.hypot(s1.x - t1.x, s1.y - t1.y);
  const reverseCost =
    Math.hypot(s0.x - t1.x, s0.y - t1.y) + Math.hypot(s1.x - t0.x, s1.y - t0.y);

  if (reverseCost + 12 < directCost) {
    return [...sourcePts].reverse();
  }
  return sourcePts;
}

/**
 * Interpolate point-by-point between two equal-length resampled polylines,
 * smoothly transforming coordinates and safety colours.
 */
export function interpolatePolylines(fromPts, toPts, t) {
  if (!fromPts?.length || !toPts?.length) return fromPts || [];
  const n = Math.min(fromPts.length, toPts.length);
  const clamped = Math.max(0, Math.min(1, t));
  const out = new Array(n);

  for (let i = 0; i < n; i++) {
    const a = fromPts[i];
    const b = toPts[i];
    out[i] = {
      x: a.x + (b.x - a.x) * clamped,
      y: a.y + (b.y - a.y) * clamped,
      color: a.color && b.color ? lerpHexColor(a.color, b.color, clamped) : b.color || a.color,
    };
  }
  return out;
}

/**
 * Project the genuine selected corridor geometry through MapLibre's live `map.project()`
 * into viewport screen coordinates, resampled to `sampleCount + 1` points with exact
 * road safety classification colours preserved per segment.
 *
 * Strictly read-only — never modifies corridor coordinates or assessment data.
 */
export function sampleProjectedCorridor(bundle, sampleCount = 120, overrideBridge = null) {
  const bridge = overrideBridge || activeMapBridge;
  const map = bridge?.map;
  const segments = bundle?.segments;

  if (!map || typeof map.project !== 'function' || !Array.isArray(segments) || !segments.length) {
    return { ready: false, points: [], targetWidthPx: 7.5 };
  }

  const styleReady = typeof bridge.isStyleReady === 'function' ? bridge.isStyleReady() : true;
  if (!styleReady) {
    return { ready: false, points: [], targetWidthPx: 7.5 };
  }

  const containerEl =
    bridge.wrapperEl || (typeof map.getContainer === 'function' ? map.getContainer() : null);
  const mapRect =
    containerEl && typeof containerEl.getBoundingClientRect === 'function'
      ? containerEl.getBoundingClientRect()
      : { left: 0, top: 0, width: 1280, height: 800 };

  if (mapRect.width < 40 || mapRect.height < 40) {
    return { ready: false, points: [], targetWidthPx: 7.5 };
  }

  // Sort strictly by authentic segmentNumber to preserve start -> end ordering
  const orderedSegments = [...segments].sort(
    (a, b) => (a.segmentNumber || 0) - (b.segmentNumber || 0)
  );

  const rawProjected = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const seg of orderedSegments) {
    const coords = seg?.coordinates;
    if (!Array.isArray(coords) || coords.length === 0) continue;
    const color = getSegmentColour(seg, 'decision', false);

    for (const coord of coords) {
      if (!Array.isArray(coord) || coord.length < 2) continue;
      const lng = Number(coord[0]);
      const lat = Number(coord[1]);
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

      let projected;
      try {
        projected = map.project([lng, lat]);
      } catch {
        continue;
      }
      if (!projected || !Number.isFinite(projected.x) || !Number.isFinite(projected.y)) continue;

      const sx = projected.x + mapRect.left;
      const sy = projected.y + mapRect.top;

      // Skip near-identical overlapping seam vertices between adjacent segments
      const prev = rawProjected[rawProjected.length - 1];
      if (prev && Math.hypot(sx - prev.x, sy - prev.y) < 0.35) {
        prev.color = color;
        continue;
      }

      rawProjected.push({ x: sx, y: sy, color });
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
  }

  if (rawProjected.length < 2) {
    return { ready: false, points: [], targetWidthPx: 7.5 };
  }

  const spanPx = Math.hypot(maxX - minX, maxY - minY);
  if (!Number.isFinite(spanPx) || spanPx < 18) {
    return { ready: false, points: [], targetWidthPx: 7.5 };
  }

  const points = resamplePolyline(rawProjected, sampleCount);
  if (points.length < 2) {
    return { ready: false, points: [], targetWidthPx: 7.5 };
  }

  const zoom = typeof map.getZoom === 'function' ? map.getZoom() : 13.2;

  return {
    ready: true,
    points,
    zoom,
    targetWidthPx: computeMapRoadWidthPx(zoom),
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
      spanPx,
    },
  };
}

/**
 * Lightweight passive pointer tracker during the intro so Stage E knows the live
 * desktop cursor position for the miniature coupe -> CustomNavigationCursor handoff.
 */
export function startIntroPointerTracking() {
  if (typeof window === 'undefined') return () => {};
  const isFine = Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches);
  lastPointerState.isFinePointer = isFine;

  if (pointerTrackerRefCount === 0) {
    pointerMoveHandler = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
      lastPointerState = {
        x: e.clientX,
        y: e.clientY,
        hasPointer: true,
        isFinePointer: true,
        updatedAt: performance.now(),
      };
    };
    window.addEventListener('pointermove', pointerMoveHandler, { passive: true });
  }
  pointerTrackerRefCount++;

  return () => {
    pointerTrackerRefCount = Math.max(0, pointerTrackerRefCount - 1);
    if (pointerTrackerRefCount === 0 && pointerMoveHandler) {
      window.removeEventListener('pointermove', pointerMoveHandler);
      pointerMoveHandler = null;
    }
  };
}

export function getLastIntroPointer() {
  return { ...lastPointerState };
}

export function emitCoupeCursorHandoff({ x, y, angleDeg }) {
  if (typeof window === 'undefined') return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  window.dispatchEvent(
    new CustomEvent(COUPE_HANDOFF_EVENT, {
      detail: {
        x,
        y,
        angleDeg: Number.isFinite(angleDeg) ? angleDeg : -30,
      },
    })
  );
}

export function subscribeCoupeCursorHandoff(handler) {
  if (typeof window === 'undefined' || typeof handler !== 'function') return () => {};
  const wrapped = (e) => {
    if (e?.detail) handler(e.detail);
  };
  window.addEventListener(COUPE_HANDOFF_EVENT, wrapped);
  return () => window.removeEventListener(COUPE_HANDOFF_EVENT, wrapped);
}
