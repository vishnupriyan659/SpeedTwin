/**
 * SpeedTwin WebGL1 Lifecycle Coordinator & Context Slot Manager
 *
 * - Designed for MapLibre GL JS 5.24.1 using WebGL1 (`contextType: 'webgl'`).
 * - Zero mandatory WebGL2 checks or WebGL2 compatibility blockers.
 * - Zero throwaway WebGL capability probe contexts (never calls canvas.getContext()
 *   just to probe support).
 * - Never permanently caches transient WebGL initialization failures.
 * - Coordinates single-slot WebGL context release cooldowns between modules so outgoing
 *   MapLibre instances finish GPU reclamation before the incoming map initializes.
 * - Caps devicePixelRatio safely to protect GPU framebuffer VRAM across high-DPI displays.
 */

let realContextCapabilities = null;
let recentFaultTimestamps = [];
let lastReleaseTimestamp = 0;
const activeOwners = new Set();
const releaseListeners = new Set();

const FAULT_WINDOW_MS = 30_000;
const SOFTWARE_RENDERER_RE =
  /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Microsoft Basic|Disabled/i;

function pruneOldFaults(now = Date.now()) {
  if (recentFaultTimestamps.length === 0) return;
  recentFaultTimestamps = recentFaultTimestamps.filter((ts) => now - ts < FAULT_WINDOW_MS);
}

/**
 * Pure API presence check for WebGL1 (does NOT require WebGL2 and never allocates a canvas).
 */
export function hasWebGL1Api() {
  return (
    typeof window !== 'undefined' &&
    typeof window.WebGLRenderingContext === 'function'
  );
}

function classifyCapabilitiesFromContext(gl) {
  if (!gl) return null;

  const isWebGL2 =
    typeof window !== 'undefined' &&
    typeof window.WebGL2RenderingContext === 'function' &&
    gl instanceof window.WebGL2RenderingContext;

  let rendererStr = '';
  try {
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const param = debugExt ? debugExt.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    rendererStr = String(gl.getParameter(param) || '');
  } catch {
    rendererStr = '';
  }

  let maxTextureSize = 2048;
  try {
    maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
  } catch {
    maxTextureSize = 2048;
  }

  let maxAnisotropy = 4;
  try {
    const anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
    if (anisoExt) {
      maxAnisotropy = Math.min(
        8,
        Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 4
      );
    }
  } catch {
    maxAnisotropy = 4;
  }

  const isSoftware = SOFTWARE_RENDERER_RE.test(rendererStr);
  const tier = isSoftware ? 'software' : maxTextureSize >= 8192 ? 'high' : 'standard';

  return {
    supported: true,
    webgl1: !isWebGL2,
    webgl2: isWebGL2,
    isSoftware,
    tier,
    renderer: rendererStr || 'WebGL1',
    maxTextureSize,
    maxAnisotropy,
  };
}

/**
 * Record real WebGL capabilities directly from an already-created live MapLibre context.
 * Never caches failure states.
 */
export function registerWebGLCapabilitiesFromContext(gl) {
  if (!gl) return realContextCapabilities;
  const info = classifyCapabilitiesFromContext(gl);
  if (info && info.supported) {
    realContextCapabilities = info;
    recentFaultTimestamps = [];
  }
  return realContextCapabilities;
}

/**
 * Lightweight, side-effect-free WebGL1 capability check:
 * - Zero offscreen canvas creation or throwaway getContext() probes.
 * - Never requires WebGL2RenderingContext.
 * - Never permanently caches transient failures.
 */
export function getWebGLCapabilities({ forceRefresh = false } = {}) {
  if (forceRefresh) {
    realContextCapabilities = null;
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      supported: false,
      webgl1: false,
      webgl2: false,
      isSoftware: true,
      tier: 'unavailable',
      renderer: 'SSR',
      maxTextureSize: 0,
      maxAnisotropy: 1,
    };
  }

  if (realContextCapabilities) {
    return realContextCapabilities;
  }

  const hasWebGL = hasWebGL1Api();
  return {
    supported: hasWebGL,
    webgl1: hasWebGL,
    webgl2: false,
    isSoftware: false,
    tier: hasWebGL ? 'standard' : 'unavailable',
    renderer: hasWebGL ? 'WebGL1' : 'Unavailable',
    maxTextureSize: 4096,
    maxAnisotropy: 4,
  };
}

/**
 * Compute adaptive pixel ratio capped to protect GPU framebuffer memory across
 * high-DPI laptops, integrated GPUs, and software renderers.
 */
export function getAdaptivePixelRatio(caps = getWebGLCapabilities()) {
  if (typeof window === 'undefined') return 1;
  pruneOldFaults();
  const dpr = window.devicePixelRatio || 1;
  if (!caps?.supported || caps.isSoftware || recentFaultTimestamps.length > 0) return 1;
  return Math.min(dpr, 1.5);
}

/**
 * Record a transient WebGL context loss / initialization failure in a rolling window.
 * Never permanently locks out future map initialization attempts.
 */
export function recordWebGLFault() {
  const now = Date.now();
  pruneOldFaults(now);
  recentFaultTimestamps.push(now);
}

export function getRecentWebGLFaultCount() {
  pruneOldFaults();
  return recentFaultTimestamps.length;
}

export function resetWebGLFaults() {
  recentFaultTimestamps = [];
}

/**
 * Track active WebGL context owners and enforce a brief release settle window
 * so outgoing MapLibre contexts finish GPU reclamation before the next initializes.
 */
export function acquireWebGLSlot(ownerId) {
  activeOwners.add(ownerId);
}

export function releaseWebGLSlot(ownerId) {
  if (activeOwners.delete(ownerId)) {
    lastReleaseTimestamp = performance.now();
    if (activeOwners.size === 0) {
      releaseListeners.forEach((fn) => {
        try {
          fn();
        } catch {
          // Ignore listener error
        }
      });
    }
  }
}

export function getActiveWebGLOwnerCount() {
  return activeOwners.size;
}

/**
 * Schedule `callback` only after:
 * 1. Any outgoing module has released its WebGL slot (bounded wait max 320ms), AND
 * 2. Any recent WebGL teardown cooldown has settled.
 * Returns a cancel function.
 */
export function scheduleAfterWebGLCooldown(callback, { cooldownMs = 110, maxOwnerWaitMs = 320 } = {}) {
  let cancelled = false;
  let timerId = 0;
  let ownerWaitTimerId = 0;
  let rafId = 0;
  let onReleased = null;

  pruneOldFaults();
  const extraFaultBackoff = recentFaultTimestamps.length > 0 ? 120 : 0;
  const effectiveCooldown = cooldownMs + extraFaultBackoff;

  const runAfterRaf = () => {
    if (cancelled) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      if (!cancelled) callback();
    });
  };

  const scheduleCooldownPhase = () => {
    if (cancelled) return;
    const elapsed =
      lastReleaseTimestamp > 0 ? performance.now() - lastReleaseTimestamp : effectiveCooldown;
    const remaining = Math.max(0, effectiveCooldown - elapsed);

    if (remaining > 4) {
      timerId = window.setTimeout(() => {
        timerId = 0;
        runAfterRaf();
      }, remaining);
    } else {
      runAfterRaf();
    }
  };

  if (activeOwners.size > 0) {
    onReleased = () => {
      if (onReleased) {
        releaseListeners.delete(onReleased);
        onReleased = null;
      }
      if (ownerWaitTimerId) {
        window.clearTimeout(ownerWaitTimerId);
        ownerWaitTimerId = 0;
      }
      scheduleCooldownPhase();
    };
    releaseListeners.add(onReleased);
    ownerWaitTimerId = window.setTimeout(() => {
      ownerWaitTimerId = 0;
      if (onReleased) {
        releaseListeners.delete(onReleased);
        onReleased = null;
      }
      scheduleCooldownPhase();
    }, maxOwnerWaitMs);
  } else {
    scheduleCooldownPhase();
  }

  return () => {
    cancelled = true;
    if (onReleased) {
      releaseListeners.delete(onReleased);
      onReleased = null;
    }
    if (ownerWaitTimerId) window.clearTimeout(ownerWaitTimerId);
    if (timerId) window.clearTimeout(timerId);
    if (rafId) window.cancelAnimationFrame(rafId);
  };
}
