import maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-csp-worker.js?url';
import {
  acquireWebGLSlot,
  getAdaptivePixelRatio,
  getWebGLCapabilities,
  hasWebGL1Api,
  recordWebGLFault,
  registerWebGLCapabilitiesFromContext,
  releaseWebGLSlot,
  resetWebGLFaults,
  scheduleAfterWebGLCooldown,
} from './webglContextGuard.js';

/**
 * Centralized MapLibre GL JS 5.24.1 WebGL1 Lifecycle Manager
 *
 * Ensures stable, WebGL1-only MapLibre initialization across every SpeedTwin module:
 * - Explicitly configures `canvasContextAttributes: { contextType: 'webgl' }`
 *   so no active map ever requests a WebGL2 context.
 * - Uses OpenStreetMap raster street tiles as the primary street basemap architecture.
 * - Zero throwaway WebGL capability probe contexts and zero mandatory WebGL2 checks.
 * - No permanent caching of transient WebGL failures.
 * - Cooldown wait after outgoing map teardown so GPU resources reclaim cleanly.
 * - Container dimension guard (>= 32x32 via ResizeObserver).
 * - Bounded, controlled retries on transient GPU/WebGL hiccups.
 * - Deterministic teardown via disposeMapLibreSafely().
 */

if (typeof window !== 'undefined' && typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
}

export const OSM_RASTER_TILES = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];

/**
 * Explicit WebGL1 context attributes required for every MapLibre 5.24.1 instance.
 * Guarantees MapLibre calls canvas.getContext('webgl', ...) and never requests 'webgl2'.
 */
export const WEBGL1_CONTEXT_ATTRIBUTES = Object.freeze({
  contextType: 'webgl',
  antialias: false,
  powerPreference: 'default',
  failIfMajorPerformanceCaveat: false,
  preserveDrawingBuffer: false,
});

/**
 * Primary OpenStreetMap raster street basemap style for MapLibre GL JS 5.24.1.
 * Layer IDs intentionally do NOT start with 'st-' so all SpeedTwin corridor overlays
 * and satellite raster layers stack cleanly above 'osm-raster'.
 */
export function buildOsmRasterStreetStyle() {
  return {
    version: 8,
    name: 'SpeedTwin OpenStreetMap Street',
    sources: {
      osm: {
        type: 'raster',
        tiles: OSM_RASTER_TILES,
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [
      {
        id: 'osm-bg',
        type: 'background',
        paint: { 'background-color': '#F5EFEA' },
      },
      {
        id: 'osm-raster',
        type: 'raster',
        source: 'osm',
        paint: {
          'raster-opacity': 1,
          'raster-saturation': -0.04,
          'raster-contrast': 0.02,
          'raster-fade-duration': 150,
        },
      },
    ],
  };
}

// Backward-compatible export alias
export const buildUniversalFallbackStreetStyle = buildOsmRasterStreetStyle;

export function isWebGLInitError(err) {
  if (!err) return false;
  if (err.name === 'GPUInitializationError') return true;
  const msg = String(err.message || err || '');
  return /Failed to initialize WebGL|webglcontextcreationerror|WebGL.*not supported/i.test(msg);
}

/**
 * Safely dispose a MapLibre instance without double-calling WEBGL_lose_context
 * and without calling canvas.getContext() on a detached canvas.
 */
export function disposeMapLibreSafely(map, ownerId = null) {
  if (!map) {
    if (ownerId) releaseWebGLSlot(ownerId);
    return;
  }
  let gl = null;
  try {
    gl = map.painter?.context?.gl || null;
  } catch {
    gl = null;
  }
  try {
    map.remove();
  } catch {
    // Ignore errors when map was partially initialized or already removed
  }
  // Only invoke loseContext as a safety net if MapLibre did not already lose it
  try {
    if (gl && typeof gl.isContextLost === 'function' && !gl.isContextLost()) {
      gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
    }
  } catch {
    // Ignore extension cleanup errors
  }
  if (ownerId) {
    releaseWebGLSlot(ownerId);
  }
}

/**
 * Create a MapLibre GL JS 5.24.1 WebGL1 instance with controlled lifecycle management:
 * - Explicitly sets `canvasContextAttributes.contextType = 'webgl'` (WebGL1 only)
 * - Pure WebGL1 API check (zero throwaway probe contexts, zero WebGL2 requirement)
 * - Post-teardown GPU cooldown window so outgoing contexts finish releasing first
 * - Container dimension guard (>= 32x32 via ResizeObserver)
 * - Adaptive pixelRatio cap to reduce GPU framebuffer VRAM pressure
 * - Bounded retry (max 2 retries) for transient initialization hiccups
 * - WebGL context-loss & context-restored lifecycle hooks
 */
export function createSafeMapLibreInstance({
  container,
  mapOptions,
  fallbackStyle,
  styleTimeoutMs = 7000,
  maxRetries = 2,
  retryDelaysMs = [280, 650],
  onCreated,
  onStyleLoad,
  onStyleFallback,
  onError,
  onFatalError,
  onContextLost,
  onContextRestored,
}) {
  const ownerId = `maplibre-${++mapOwnerSeq}`;
  let cancelled = false;
  let cancelCooldown = null;
  let initRafId = 0;
  let retryTimerId = 0;
  let styleWatchdogId = 0;
  let dimObserver = null;
  let map = null;
  let canvas = null;
  let styleLoaded = false;
  let fallbackTriggered = false;
  let contextLostHandler = null;
  let contextRestoredHandler = null;

  const clearStyleWatchdog = () => {
    if (styleWatchdogId) {
      window.clearTimeout(styleWatchdogId);
      styleWatchdogId = 0;
    }
  };

  const triggerFallbackStyle = (targetMap) => {
    if (cancelled || fallbackTriggered || styleLoaded || !targetMap) return;
    fallbackTriggered = true;
    clearStyleWatchdog();
    try {
      const styleObj =
        typeof fallbackStyle === 'function'
          ? fallbackStyle()
          : fallbackStyle || buildOsmRasterStreetStyle();
      targetMap.setStyle(styleObj);
      onStyleFallback?.(targetMap);
    } catch {
      // Ignore secondary fallback errors
    }
  };

  const attachMap = (created) => {
    map = created;
    styleLoaded = false;
    acquireWebGLSlot(ownerId);

    // Capture real hardware capabilities from this live WebGL1 context (zero throwaway probe)
    try {
      const gl = created.painter?.context?.gl;
      if (gl) registerWebGLCapabilitiesFromContext(gl);
    } catch {
      // Ignore capability inspection error
    }

    canvas = typeof created.getCanvas === 'function' ? created.getCanvas() : null;
    if (canvas) {
      contextLostHandler = (ev) => {
        ev.preventDefault();
        if (!cancelled) onContextLost?.(created, ev);
      };
      contextRestoredHandler = (ev) => {
        resetWebGLFaults();
        if (!cancelled) onContextRestored?.(created, ev);
      };
      canvas.addEventListener('webglcontextlost', contextLostHandler, false);
      canvas.addEventListener('webglcontextrestored', contextRestoredHandler, false);
    }

    created.on('style.load', () => {
      if (cancelled) return;
      styleLoaded = true;
      resetWebGLFaults();
      clearStyleWatchdog();
      onStyleLoad?.(created);
    });

    created.on('error', (e) => {
      if (cancelled) return;
      onError?.(created, e);

      const err = e?.error;
      if (isWebGLInitError(err)) {
        clearStyleWatchdog();
        recordWebGLFault();
        onFatalError?.(err?.message || 'WebGL graphics context could not be initialized.');
        return;
      }

      // Skip satellite or auxiliary tile source errors so street map remains intact
      if (e?.sourceId && /sat|osm/i.test(String(e.sourceId))) {
        return;
      }

      if (!styleLoaded && !fallbackTriggered) {
        const msg = String(err?.message || '');
        const status = err?.status;
        if (
          /fetch|network|style|failed|cors|timeout/i.test(msg) ||
          (typeof status === 'number' && status >= 400)
        ) {
          triggerFallbackStyle(created);
        }
      }
    });

    // Style load watchdog
    clearStyleWatchdog();
    styleWatchdogId = window.setTimeout(() => {
      if (!cancelled && !styleLoaded && map === created) {
        triggerFallbackStyle(created);
      }
    }, styleTimeoutMs);

    onCreated?.(created);
  };

  const attemptCreate = (attempt = 0) => {
    if (cancelled || map || !container) return;

    const rect = container.getBoundingClientRect();
    if (rect.width < 32 || rect.height < 32) {
      if (!dimObserver && typeof ResizeObserver !== 'undefined') {
        dimObserver = new ResizeObserver(() => {
          if (cancelled || map) return;
          const r = container.getBoundingClientRect();
          if (r.width >= 32 && r.height >= 32) {
            dimObserver?.disconnect();
            dimObserver = null;
            attemptCreate(attempt);
          }
        });
        dimObserver.observe(container);
      } else {
        initRafId = requestAnimationFrame(() => attemptCreate(attempt));
      }
      return;
    }

    // Pure JS WebGL1 API check (never requires WebGL2 and never allocates a probe context)
    if (!hasWebGL1Api()) {
      onFatalError?.('WebGL graphics acceleration is unavailable in this browser.');
      return;
    }

    const caps = getWebGLCapabilities();

    try {
      const resolvedStyle =
        mapOptions?.style && typeof mapOptions.style === 'object'
          ? mapOptions.style
          : buildOsmRasterStreetStyle();

      const created = new maplibregl.Map({
        ...mapOptions,
        style: resolvedStyle,
        container,
        pixelRatio: mapOptions?.pixelRatio ?? getAdaptivePixelRatio(caps),
        canvasContextAttributes: {
          ...WEBGL1_CONTEXT_ATTRIBUTES,
          ...(mapOptions?.canvasContextAttributes || {}),
          contextType: 'webgl',
        },
      });
      attachMap(created);
    } catch (err) {
      if (attempt < maxRetries) {
        const delay = retryDelaysMs[attempt] ?? 450;
        retryTimerId = window.setTimeout(() => {
          attemptCreate(attempt + 1);
        }, delay);
      } else {
        recordWebGLFault();
        const detail = err?.statusMessage
          ? `${err.message} (${err.statusMessage})`
          : err?.message || 'WebGL graphics context unavailable.';
        onFatalError?.(detail);
      }
    }
  };

  // Wait for any recently torn-down WebGL context to release before allocating the next one
  cancelCooldown = scheduleAfterWebGLCooldown(() => attemptCreate(0), { cooldownMs: 110 });

  return {
    getMap: () => map,
    cleanup: () => {
      cancelled = true;
      if (cancelCooldown) {
        cancelCooldown();
        cancelCooldown = null;
      }
      if (initRafId) cancelAnimationFrame(initRafId);
      if (retryTimerId) window.clearTimeout(retryTimerId);
      clearStyleWatchdog();
      if (dimObserver) {
        dimObserver.disconnect();
        dimObserver = null;
      }
      if (canvas && contextLostHandler) {
        canvas.removeEventListener('webglcontextlost', contextLostHandler, false);
      }
      if (canvas && contextRestoredHandler) {
        canvas.removeEventListener('webglcontextrestored', contextRestoredHandler, false);
      }
      if (map) {
        disposeMapLibreSafely(map, ownerId);
        map = null;
      } else {
        releaseWebGLSlot(ownerId);
      }
    },
  };
}

let mapOwnerSeq = 0;
