/**
 * Intelligent Safe-Area Viewport Framing for Overview Map
 *
 * Dynamically measures the live MapLibre container and all visible floating workspace panels
 * (`[data-st-floating-panel]`) via `getBoundingClientRect()` to compute valid, non-accumulating
 * MapLibre padding so the entire selected highway corridor — including both endpoints — displays
 * prominently inside open map space across desktop, AI Studio split-screen preview, narrow screens,
 * and fullscreen without ever triggering MapLibre's "Map cannot fit within canvas" warning.
 */

const PANEL_LAYOUT_EVENT = 'speedtwin:panel-layout-change';
export const MIN_VISUAL_CLEARANCE_PX = 32;
const MIN_VALID_CANVAS_PX = 120;

/**
 * Notify map viewport listeners when a floating panel finishes dragging, resets,
 * collapses/expands, or resizes.
 */
export function emitPanelLayoutChange(detail = {}) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PANEL_LAYOUT_EVENT, { detail }));
}

/**
 * Subscribe to floating panel layout events.
 */
export function subscribePanelLayoutChange(listener) {
  if (typeof window === 'undefined') return () => {};
  const handler = (e) => listener(e.detail || {});
  window.addEventListener(PANEL_LAYOUT_EVENT, handler);
  return () => window.removeEventListener(PANEL_LAYOUT_EVENT, handler);
}

/**
 * Compute an exact bounding box covering EVERY segment vertex plus both highway endpoints.
 * Guarantees neither start nor destination endpoint is clipped by simplified bounds.
 */
export function computeCorridorFullBbox(bundle) {
  if (!bundle) return null;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  const includePt = (pt) => {
    if (!Array.isArray(pt) || pt.length < 2) return;
    const lng = Number(pt[0]);
    const lat = Number(pt[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
  };

  includePt(bundle.corridor?.startCoord);
  includePt(bundle.corridor?.endCoord);

  if (Array.isArray(bundle.segments)) {
    for (const seg of bundle.segments) {
      if (Array.isArray(seg?.coordinates)) {
        for (const pt of seg.coordinates) includePt(pt);
      }
    }
  }

  if (Number.isFinite(minLng) && Number.isFinite(maxLng) && maxLng > minLng && maxLat > minLat) {
    return [minLng, minLat, maxLng, maxLat];
  }
  return bundle.corridor?.bbox || null;
}

/**
 * Validate live MapLibre container and WebGL canvas dimensions before running any camera fit.
 * Syncs `map.resize()` if the container has changed dimensions since the last frame.
 */
export function measureValidMapCanvas(map, mapEl) {
  if (!map) return { valid: false, width: 0, height: 0 };

  const container = mapEl || (typeof map.getContainer === 'function' ? map.getContainer() : null);
  const containerRect = container?.getBoundingClientRect?.();
  const canvas = typeof map.getCanvas === 'function' ? map.getCanvas() : null;

  const containerW = containerRect?.width || 0;
  const containerH = containerRect?.height || 0;
  if (containerW < MIN_VALID_CANVAS_PX || containerH < MIN_VALID_CANVAS_PX) {
    return { valid: false, width: containerW, height: containerH };
  }

  const canvasW = canvas?.clientWidth || containerW;
  const canvasH = canvas?.clientHeight || containerH;

  if (
    typeof map.resize === 'function' &&
    (Math.abs(canvasW - containerW) > 2 || Math.abs(canvasH - containerH) > 2)
  ) {
    try {
      map.resize();
    } catch {
      // Ignore resize errors on disposed maps
    }
  }

  const finalW = Math.min(containerW, canvas?.clientWidth || containerW);
  const finalH = Math.min(containerH, canvas?.clientHeight || containerH);
  if (finalW < MIN_VALID_CANVAS_PX || finalH < MIN_VALID_CANVAS_PX) {
    return { valid: false, width: finalW, height: finalH };
  }

  return { valid: true, width: finalW, height: finalH };
}

/**
 * Collect visible floating panel bounding rects relative to the map container.
 * Strictly ignores hidden, zero-size, or offscreen elements so invisible expanded
 * panel bodies are never reserved in camera padding.
 */
export function getVisibleFloatingPanelRects(mapEl) {
  if (typeof document === 'undefined' || !mapEl) return [];
  const mapRect = mapEl.getBoundingClientRect();
  if (mapRect.width < MIN_VALID_CANVAS_PX || mapRect.height < MIN_VALID_CANVAS_PX) return [];

  const nodes = document.querySelectorAll('[data-st-floating-panel]');
  const panels = [];

  nodes.forEach((node) => {
    const rect = node.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return;
    }

    const left = Math.max(0, rect.left - mapRect.left);
    const top = Math.max(0, rect.top - mapRect.top);
    const right = Math.min(mapRect.width, rect.right - mapRect.left);
    const bottom = Math.min(mapRect.height, rect.bottom - mapRect.top);
    const width = right - left;
    const height = bottom - top;

    if (width < 8 || height < 8) return;

    panels.push({
      id: node.getAttribute('data-st-floating-panel') || 'panel',
      left,
      top,
      right,
      bottom,
      width,
      height,
      centerX: left + width * 0.5,
      centerY: top + height * 0.5,
    });
  });

  return panels;
}

/**
 * Strictly clamp padding against actual live container dimensions so MapLibre ALWAYS
 * receives a positive, generously usable projection box (eliminates "Map cannot fit
 * within canvas with the given bounds, padding, and/or offset").
 */
export function clampPaddingToCanvas(padding, width, height, minEdge = 16) {
  const W = Number.isFinite(width) ? width : 0;
  const H = Number.isFinite(height) ? height : 0;
  if (W < MIN_VALID_CANVAS_PX || H < MIN_VALID_CANVAS_PX) {
    return { top: 20, bottom: 20, left: 20, right: 20 };
  }

  let top = Math.max(0, Math.round(Number(padding?.top) || 0));
  let bottom = Math.max(0, Math.round(Number(padding?.bottom) || 0));
  let left = Math.max(0, Math.round(Number(padding?.left) || 0));
  let right = Math.max(0, Math.round(Number(padding?.right) || 0));

  // Reserve a healthy usable projection box (at least 38% of width & 36% of height, floor 180x150px)
  const minUsableW = Math.min(Math.max(180, Math.round(W * 0.38)), Math.max(96, Math.round(W - minEdge * 2)));
  const maxHorizPad = Math.max(0, Math.floor(W - minUsableW));
  if (left + right > maxHorizPad) {
    const scale = maxHorizPad / Math.max(1, left + right);
    left = Math.max(minEdge, Math.floor(left * scale));
    right = Math.max(minEdge, Math.floor(right * scale));
    if (left + right > maxHorizPad) {
      const half = Math.max(0, Math.floor(maxHorizPad / 2));
      left = Math.min(left, half);
      right = Math.min(right, maxHorizPad - left);
    }
  }

  const minUsableH = Math.min(Math.max(150, Math.round(H * 0.36)), Math.max(96, Math.round(H - minEdge * 2)));
  const maxVertPad = Math.max(0, Math.floor(H - minUsableH));
  if (top + bottom > maxVertPad) {
    const scale = maxVertPad / Math.max(1, top + bottom);
    top = Math.max(minEdge, Math.floor(top * scale));
    bottom = Math.max(minEdge, Math.floor(bottom * scale));
    if (top + bottom > maxVertPad) {
      const half = Math.max(0, Math.floor(maxVertPad / 2));
      top = Math.min(top, half);
      bottom = Math.min(bottom, maxVertPad - top);
    }
  }

  return { top, bottom, left, right };
}

/**
 * Compute unobstructed MapLibre viewport padding `{ top, bottom, left, right }`
 * strictly relative to the actual map container and visible floating panels.
 *
 * - Uses actual collapsed corridor panel dimensions (never reserves invisible expanded height/width).
 * - Applies optional `extraMargin` BEFORE clamping so segment focus padding never overflows.
 * - Strictly preserves >= 32px clearance wherever the viewport permits, and safely clamps on
 *   compact/split-screen viewports so MapLibre always has a usable positive box.
 */
export function computeSafeMapPadding(mapEl, options = {}) {
  const minClearance = Math.max(16, options.minClearance ?? MIN_VISUAL_CLEARANCE_PX);
  const extraMargin = Math.max(0, options.extraMargin ?? 0);
  const compactFallback = { top: 24, bottom: 24, left: 24, right: 24 };

  if (!mapEl) return compactFallback;
  const mapRect = mapEl.getBoundingClientRect();
  const W = options.canvasWidth ? Math.min(mapRect.width, options.canvasWidth) : mapRect.width;
  const H = options.canvasHeight ? Math.min(mapRect.height, options.canvasHeight) : mapRect.height;

  if (W < MIN_VALID_CANVAS_PX || H < MIN_VALID_CANVAS_PX) {
    return compactFallback;
  }

  // Mobile / ultra-compact split view (< 768px): compact top bar + bottom road profile
  if (W < 768) {
    return clampPaddingToCanvas(
      {
        top: Math.max(68, minClearance + 36) + extraMargin,
        bottom: Math.max(112, minClearance + 76) + extraMargin,
        left: Math.min(28, minClearance) + extraMargin,
        right: Math.min(28, minClearance) + extraMargin,
      },
      W,
      H,
      14
    );
  }

  const panels = getVisibleFloatingPanelRects(mapEl);

  // Fullscreen mode (no floating panels mounted): keep clean minimal visual breathing room
  if (panels.length === 0) {
    return clampPaddingToCanvas(
      {
        top: minClearance + 28 + extraMargin,
        bottom: minClearance + 16 + extraMargin,
        left: minClearance + 16 + extraMargin,
        right: minClearance + 16 + extraMargin,
      },
      W,
      H
    );
  }

  let top = minClearance;
  let bottom = minClearance;
  let left = minClearance;
  let right = minClearance;

  for (const p of panels) {
    const aspect = p.width / Math.max(1, p.height);
    const isSlimTopBar =
      (p.id === 'toolbar' && p.centerY < H * 0.34) ||
      (p.bottom <= H * 0.28 && p.height <= 96 && aspect >= 2.2);
    const isSlimBottomBar =
      (p.id === 'profile' && p.centerY > H * 0.64) ||
      (p.top >= H * 0.72 && p.height <= 135 && aspect >= 2.2);
    // Collapsed corridor header bar (height <= 76px) only occupies top clearance, NEVER left column width!
    const isCollapsedCorridorHeader =
      p.id === 'corridor' && p.height <= 80 && p.bottom <= H * 0.34;
    const isCollapsedCorridorFooter =
      p.id === 'corridor' && p.height <= 80 && p.top >= H * 0.66;

    if (isSlimTopBar || isCollapsedCorridorHeader) {
      top = Math.max(top, p.bottom + minClearance);
      continue;
    }

    if (isSlimBottomBar || isCollapsedCorridorFooter) {
      bottom = Math.max(bottom, H - p.top + minClearance);
      continue;
    }

    // Tall vertical floating panels (left navigation dock, or user-expanded corridor info panel)
    if (p.centerX <= W * 0.52) {
      left = Math.max(left, p.right + minClearance);
    } else {
      right = Math.max(right, W - p.left + minClearance);
    }
  }

  return clampPaddingToCanvas(
    {
      top: Math.ceil(top + extraMargin),
      bottom: Math.ceil(bottom + extraMargin),
      left: Math.ceil(left + extraMargin),
      right: Math.ceil(right + extraMargin),
    },
    W,
    H
  );
}

/**
 * Bulletproof MapLibre bounds framing helper.
 *
 * - Defers cleanly when container/canvas dimensions are invalid (< 120px).
 * - Resets any stale persistent camera padding (`map.setPadding(0)`) so padding never accumulates.
 * - Uses `cameraForBounds` pre-validation at `pitch: 0` (avoiding pitched-frustum rejections in 3D)
 *   with progressive relaxation and safe midpoint fallback so MapLibre NEVER logs
 *   "Map cannot fit within canvas with the given bounds, padding, and/or offset."
 * - Displays the complete highway prominently without excessive zooming out.
 */
export function safeFitMapBounds(map, bbox, mapEl, options = {}) {
  if (!map || !Array.isArray(bbox) || bbox.length < 4) return false;
  const [minLng, minLat, maxLng, maxLat] = bbox.map(Number);
  if (
    !Number.isFinite(minLng) ||
    !Number.isFinite(minLat) ||
    !Number.isFinite(maxLng) ||
    !Number.isFinite(maxLat)
  ) {
    return false;
  }

  const metrics = measureValidMapCanvas(map, mapEl);
  if (!metrics.valid) {
    return false;
  }

  const {
    pitch = 0,
    bearing = 0,
    duration = 0,
    curve = 1.0,
    maxZoom = 16.4,
    minZoom = 10.2,
    extraMargin = 0,
    minClearance = MIN_VISUAL_CLEARANCE_PX,
    easing,
    onBeforeMove,
  } = options;

  const easingFn = typeof easing === 'function' ? easing : (t) => 1 - Math.pow(1 - t, 3);

  const ZERO_PADDING = { top: 0, bottom: 0, left: 0, right: 0 };

  // Clear any previously accumulated persistent camera padding from earlier easeTo calls
  try {
    if (typeof map.setPadding === 'function') {
      map.setPadding(ZERO_PADDING);
    }
  } catch {
    // Ignore if unavailable
  }

  const basePad = computeSafeMapPadding(mapEl, {
    minClearance,
    extraMargin,
    canvasWidth: metrics.width,
    canvasHeight: metrics.height,
  });

  // Candidate padding tiers (strict safe padding -> 72% -> compact symmetric)
  const padCandidates = [
    basePad,
    clampPaddingToCanvas(
      {
        top: Math.round(basePad.top * 0.72),
        bottom: Math.round(basePad.bottom * 0.72),
        left: Math.round(basePad.left * 0.72),
        right: Math.round(basePad.right * 0.72),
      },
      metrics.width,
      metrics.height,
      12
    ),
    clampPaddingToCanvas(
      { top: 24, bottom: 24, left: 24, right: 24 },
      metrics.width,
      metrics.height,
      12
    ),
  ];

  // Validate bounds geometry span (prevent degenerate zero-area bounds)
  const spanLng = Math.abs(maxLng - minLng);
  const spanLat = Math.abs(maxLat - minLat);
  const safeBounds =
    spanLng < 0.0002 && spanLat < 0.0002
      ? [minLng - 0.002, minLat - 0.002, maxLng + 0.002, maxLat + 0.002]
      : [minLng, minLat, maxLng, maxLat];

  // Resolve exact camera via cameraForBounds (with mapPadding = 0 so availableWidth = metrics.width - fitPadding)
  let resolvedCam = null;

  if (typeof map.cameraForBounds === 'function') {
    for (const candidate of padCandidates) {
      const usableW = metrics.width - candidate.left - candidate.right;
      const usableH = metrics.height - candidate.top - candidate.bottom;
      if (usableW < 96 || usableH < 96) continue;
      try {
        const cam = map.cameraForBounds(safeBounds, {
          padding: candidate,
          bearing,
          maxZoom,
        });
        if (cam && cam.center && Number.isFinite(cam.zoom)) {
          resolvedCam = cam;
          break;
        }
      } catch {
        // Try next relaxed padding tier
      }
    }
  }

  onBeforeMove?.();

  if (resolvedCam) {
    // cameraForBounds already offsets `center` for `candidate` padding relative to ZERO_PADDING,
    // so moving with `padding: ZERO_PADDING` places the corridor dead-center in open map space
    // and guarantees mapPadding never accumulates across calls.
    const targetZoom = Math.min(
      maxZoom,
      Math.max(minZoom, resolvedCam.zoom + (pitch > 15 ? 0.25 : 0))
    );

    if (duration <= 0 && typeof map.jumpTo === 'function') {
      map.jumpTo({
        center: resolvedCam.center,
        zoom: targetZoom,
        pitch,
        bearing,
        padding: ZERO_PADDING,
      });
    } else if (curve > 1.05 && typeof map.flyTo === 'function') {
      map.flyTo({
        center: resolvedCam.center,
        zoom: targetZoom,
        pitch,
        bearing,
        padding: ZERO_PADDING,
        duration,
        curve,
        easing: easingFn,
      });
    } else {
      map.easeTo({
        center: resolvedCam.center,
        zoom: targetZoom,
        pitch,
        bearing,
        padding: ZERO_PADDING,
        duration,
        easing: easingFn,
      });
    }
    return true;
  }

  // Safe geometric midpoint fallback if container or bounds are extreme
  const midLng = (minLng + maxLng) * 0.5;
  const midLat = (minLat + maxLat) * 0.5;
  const fallbackZoom = Math.min(maxZoom, Math.max(minZoom, 12.6));
  map.easeTo({
    center: [midLng, midLat],
    zoom: fallbackZoom,
    pitch,
    bearing,
    padding: ZERO_PADDING,
    duration,
    easing: easingFn,
  });
  return true;
}

/**
 * Wait until all floating workspace panels AND the map container have mounted and settled into
 * stable final bounding rects (two consecutive identical frames or 380ms cap) before running camera fit.
 * Returns a cancel function.
 */
export function waitForStablePanelLayout(mapEl, onReady, options = {}) {
  const maxWaitMs = options.maxWaitMs ?? 380;
  let cancelled = false;
  let rafId = 0;
  let prevSig = '';
  let stableFrames = 0;
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const signature = () => {
    const mapRect = mapEl?.getBoundingClientRect?.();
    const mapReady =
      mapRect && mapRect.width >= MIN_VALID_CANVAS_PX && mapRect.height >= MIN_VALID_CANVAS_PX;
    if (!mapReady) return '';
    const panels = getVisibleFloatingPanelRects(mapEl);
    const panelSig = panels
      .map((p) => `${p.id}:${Math.round(p.left)},${Math.round(p.top)},${Math.round(p.width)},${Math.round(p.height)}`)
      .sort()
      .join('|');
    return `${Math.round(mapRect.width)}x${Math.round(mapRect.height)}#${panelSig}`;
  };

  const step = () => {
    if (cancelled) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const sig = signature();
    const hasValidContainer = sig.length > 0;

    if (hasValidContainer && sig === prevSig) {
      stableFrames += 1;
    } else {
      stableFrames = 0;
      prevSig = sig;
    }

    if ((hasValidContainer && stableFrames >= 2) || now - startedAt >= maxWaitMs) {
      onReady();
      return;
    }
    rafId = requestAnimationFrame(step);
  };

  rafId = requestAnimationFrame(step);

  return () => {
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
  };
}

/**
 * Sample both highway endpoints and dense corridor vertices to determine whether ANY part
 * of the route is obscured by a visible floating panel (including clearance) or
 * falls outside the visible map viewport.
 */
export function isRouteObscuredByPanels(map, bundle, mapEl, clearance = MIN_VISUAL_CLEARANCE_PX) {
  if (!map || !bundle?.segments?.length || !mapEl) return false;
  const mapRect = mapEl.getBoundingClientRect();
  if (mapRect.width < MIN_VALID_CANVAS_PX || mapRect.height < MIN_VALID_CANVAS_PX) return false;

  const panels = getVisibleFloatingPanelRects(mapEl);
  const segs = bundle.segments;
  const samplePoints = [];

  if (Array.isArray(bundle.corridor?.startCoord)) samplePoints.push(bundle.corridor.startCoord);
  if (Array.isArray(bundle.corridor?.endCoord)) samplePoints.push(bundle.corridor.endCoord);

  const stride = Math.max(1, Math.floor(segs.length / 18));
  for (let i = 0; i < segs.length; i += stride) {
    const coords = segs[i]?.coordinates;
    if (Array.isArray(coords) && coords.length > 0) {
      samplePoints.push(coords[Math.floor(coords.length / 2)]);
    }
  }
  const lastCoords = segs[segs.length - 1]?.coordinates;
  if (Array.isArray(lastCoords) && lastCoords.length > 0) {
    samplePoints.push(lastCoords[lastCoords.length - 1]);
  }

  const edgePad = Math.min(20, Math.round(clearance * 0.6));
  for (const pt of samplePoints) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    let projected;
    try {
      projected = map.project(pt);
    } catch {
      continue;
    }

    if (
      projected.x < edgePad ||
      projected.x > mapRect.width - edgePad ||
      projected.y < edgePad ||
      projected.y > mapRect.height - edgePad
    ) {
      return true;
    }

    for (const panel of panels) {
      if (
        projected.x >= panel.left - clearance * 0.5 &&
        projected.x <= panel.right + clearance * 0.5 &&
        projected.y >= panel.top - clearance * 0.5 &&
        projected.y <= panel.bottom + clearance * 0.5
      ) {
        return true;
      }
    }
  }

  return false;
}
