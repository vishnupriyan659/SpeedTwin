import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotionPref } from './MotionPrimitives.jsx';

const SPARKLE_EVENT = 'speedtwin:sparkle-burst';
const MAX_CONCURRENT_BURSTS = 2;

/**
 * Handcrafted Four-Point Champagne SVG Star
 */
export function FourPointStar({
  size = 13,
  fill = '#F5D9A6',
  stroke = '#452637',
  strokeWidth = 1.05,
  className = '',
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none shrink-0 overflow-visible ${className}`}
    >
      <path
        d="M9 1C9.75 5.45 12.55 8.25 17 9C12.55 9.75 9.75 12.55 9 17C8.25 12.55 5.45 9.75 1 9C5.45 8.25 8.25 5.45 9 1Z"
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <circle cx="9" cy="9" r="1.8" fill="#FFFDF6" />
    </svg>
  );
}

/**
 * Handcrafted Road-Reflector & Champagne Reflection Presets
 * Crisp 3-5 element bursts, 360-440ms, zero CSS drop-shadow filters, compositor-only transforms.
 */
const SPARKLE_VARIANTS = {
  default: {
    durationMs: 410,
    flashStyle: 'champagne',
    particles: [
      { kind: 'star', dx: -24, dy: -20, size: 13, rot: 28, delayMs: 15, fill: '#F5D9A6' },
      { kind: 'star', dx: 26, dy: -17, size: 10.5, rot: -34, delayMs: 30, fill: '#FFF9EC' },
      { kind: 'diamond', dx: 20, dy: 19, size: 9.5, rot: 22, delayMs: 45 },
      { kind: 'stroke', dx: 30, dy: 2, size: 14, rot: 6, delayMs: 20 },
    ],
  },
  nav: {
    durationMs: 420,
    flashStyle: 'champagne',
    particles: [
      { kind: 'star', dx: -28, dy: -22, size: 14, rot: 34, delayMs: 15, fill: '#F5D9A6' },
      { kind: 'star', dx: 30, dy: -20, size: 12, rot: -36, delayMs: 30, fill: '#FFF9EC' },
      { kind: 'diamond', dx: 28, dy: 14, size: 10, rot: 24, delayMs: 45 },
      { kind: 'stroke', dx: -32, dy: 4, size: 13, rot: -8, delayMs: 25 },
      { kind: 'star', dx: 6, dy: -32, size: 8.5, rot: 22, delayMs: 40, fill: '#F5D9A6' },
    ],
  },
  highway: {
    durationMs: 430,
    flashStyle: 'champagne',
    particles: [
      { kind: 'stroke', dx: -34, dy: -5, size: 15, rot: -6, delayMs: 15 },
      { kind: 'stroke', dx: 34, dy: -4, size: 15, rot: 4, delayMs: 25 },
      { kind: 'diamond', dx: -22, dy: -19, size: 10.5, rot: 18, delayMs: 35 },
      { kind: 'diamond', dx: 24, dy: -18, size: 10.5, rot: -18, delayMs: 40 },
      { kind: 'star', dx: 36, dy: 10, size: 13.5, rot: 26, delayMs: 45, fill: '#F5D9A6' },
    ],
  },
  review: {
    durationMs: 430,
    flashStyle: 'champagne',
    particles: [
      { kind: 'stroke', dx: -22, dy: -4, size: 15, rot: 0, delayMs: 15 },
      { kind: 'stroke', dx: 26, dy: -9, size: 15, rot: -12, delayMs: 25 },
      { kind: 'star', dx: 38, dy: -14, size: 14.5, rot: 32, delayMs: 35, fill: '#F5D9A6' },
      { kind: 'diamond', dx: 32, dy: 13, size: 10, rot: 22, delayMs: 45 },
    ],
  },
  'play-tour': {
    durationMs: 420,
    flashStyle: 'headlight',
    particles: [
      { kind: 'star', dx: 34, dy: -16, size: 13.5, rot: 26, delayMs: 20, fill: '#FFF9EC' },
      { kind: 'star', dx: 36, dy: 12, size: 11.5, rot: -28, delayMs: 35, fill: '#F5D9A6' },
      { kind: 'diamond', dx: 22, dy: -22, size: 9.5, rot: 16, delayMs: 45 },
      { kind: 'stroke', dx: -26, dy: -6, size: 14, rot: 0, delayMs: 15 },
    ],
  },
  'mode-3d': {
    durationMs: 420,
    flashStyle: 'champagne',
    particles: [
      { kind: 'star', dx: 0, dy: -36, size: 14.5, rot: 24, delayMs: 15, fill: '#F5D9A6' },
      { kind: 'diamond', dx: -22, dy: -26, size: 10, rot: -20, delayMs: 30 },
      { kind: 'diamond', dx: 22, dy: -26, size: 10, rot: 20, delayMs: 40 },
      { kind: 'stroke', dx: -18, dy: -14, size: 13, rot: -65, delayMs: 25 },
    ],
  },
  'mode-surface': {
    durationMs: 400,
    flashStyle: 'champagne',
    particles: [
      { kind: 'star', dx: -24, dy: -16, size: 12.5, rot: 24, delayMs: 15, fill: '#F5D9A6' },
      { kind: 'star', dx: 25, dy: -14, size: 11.5, rot: -26, delayMs: 30, fill: '#FFF9EC' },
      { kind: 'diamond', dx: 0, dy: -28, size: 9.5, rot: 15, delayMs: 40 },
      { kind: 'stroke', dx: -22, dy: 14, size: 12.5, rot: -22, delayMs: 30 },
    ],
  },
  'zoom-in': {
    durationMs: 370,
    flashStyle: 'champagne',
    particles: [
      { kind: 'stroke', dx: -22, dy: -22, size: 12.5, rot: 45, delayMs: 15 },
      { kind: 'stroke', dx: 22, dy: 22, size: 12.5, rot: 45, delayMs: 25 },
      { kind: 'star', dx: 24, dy: -20, size: 12.5, rot: 28, delayMs: 30, fill: '#F5D9A6' },
      { kind: 'diamond', dx: -22, dy: 20, size: 9.5, rot: -24, delayMs: 40 },
    ],
  },
  'zoom-out': {
    durationMs: 370,
    flashStyle: 'champagne',
    particles: [
      { kind: 'stroke', dx: -24, dy: 0, size: 12.5, rot: 0, delayMs: 15 },
      { kind: 'stroke', dx: 24, dy: 0, size: 12.5, rot: 0, delayMs: 25 },
      { kind: 'star', dx: 0, dy: -26, size: 12, rot: -24, delayMs: 30, fill: '#F5D9A6' },
      { kind: 'diamond', dx: 0, dy: 24, size: 9.5, rot: 20, delayMs: 40 },
    ],
  },
  'step-prev': {
    durationMs: 360,
    flashStyle: 'champagne',
    particles: [
      { kind: 'stroke', dx: -28, dy: -5, size: 13, rot: 0, delayMs: 15 },
      { kind: 'star', dx: -30, dy: -14, size: 11.5, rot: -24, delayMs: 30, fill: '#F5D9A6' },
      { kind: 'diamond', dx: -18, dy: 16, size: 9, rot: -18, delayMs: 40 },
    ],
  },
  'step-next': {
    durationMs: 360,
    flashStyle: 'champagne',
    particles: [
      { kind: 'stroke', dx: 28, dy: -5, size: 13, rot: 0, delayMs: 15 },
      { kind: 'star', dx: 30, dy: -14, size: 11.5, rot: 24, delayMs: 30, fill: '#F5D9A6' },
      { kind: 'diamond', dx: 18, dy: 16, size: 9, rot: 18, delayMs: 40 },
    ],
  },
  'fit-route': {
    durationMs: 390,
    flashStyle: 'champagne',
    particles: [
      { kind: 'star', dx: -24, dy: -20, size: 12, rot: 24, delayMs: 15, fill: '#F5D9A6' },
      { kind: 'star', dx: 24, dy: -20, size: 12, rot: -24, delayMs: 25, fill: '#FFF9EC' },
      { kind: 'diamond', dx: -22, dy: 18, size: 9, rot: -20, delayMs: 35 },
      { kind: 'diamond', dx: 22, dy: 18, size: 9, rot: 20, delayMs: 45 },
    ],
  },
  'wordmark-arrival': {
    durationMs: 410,
    flashStyle: 'champagne',
    particles: [
      { kind: 'star', dx: 20, dy: -14, size: 12.5, rot: 26, delayMs: 15, fill: '#F5D9A6' },
      { kind: 'diamond', dx: 22, dy: 10, size: 8.5, rot: 18, delayMs: 35 },
      { kind: 'stroke', dx: -16, dy: -10, size: 11, rot: -22, delayMs: 25 },
    ],
  },
};

function resolveVariantKey(raw) {
  if (!raw) return 'default';
  if (
    raw === 'overview' ||
    raw === 'explore' ||
    raw === 'live-drive' ||
    raw === 'analytics' ||
    raw === 'strategy' ||
    raw === 'reports' ||
    raw === 'account' ||
    raw === 'nav'
  ) {
    return 'nav';
  }
  if (SPARKLE_VARIANTS[raw]) return raw;
  return 'default';
}

function buildParticleSvgMarkup(p) {
  const s = p.size;
  if (p.kind === 'star') {
    const fill = p.fill || '#F5D9A6';
    return `<svg width="${s}" height="${s}" viewBox="0 0 18 18" fill="none"><path d="M9 1C9.75 5.45 12.55 8.25 17 9C12.55 9.75 9.75 12.55 9 17C8.25 12.55 5.45 9.75 1 9C5.45 8.25 8.25 5.45 9 1Z" fill="${fill}" stroke="#452637" stroke-width="1.1" stroke-linejoin="round"/><circle cx="9" cy="9" r="1.8" fill="#FFFDF6"/></svg>`;
  }
  if (p.kind === 'diamond') {
    return `<svg width="${s}" height="${s}" viewBox="0 0 14 14" fill="none"><path d="M7 1.2L12.8 7L7 12.8L1.2 7L7 1.2Z" fill="#FFF9EC" stroke="#452637" stroke-width="1.35" stroke-linejoin="round"/><path d="M7 3.2L10.8 7L7 10.8L3.2 7L7 3.2Z" fill="#B83F59" opacity="0.88"/><circle cx="7" cy="7" r="1.4" fill="#FFFDF6"/></svg>`;
  }
  return `<svg width="${s}" height="7" viewBox="0 0 18 7" fill="none"><path d="M1.5 3.5H16.5" stroke="#452637" stroke-width="3.2" stroke-linecap="round" opacity="0.72"/><path d="M2 3.5H16" stroke="#F5D9A6" stroke-width="1.75" stroke-linecap="round"/></svg>`;
}

function buildCoreSvgMarkup(flashStyle) {
  if (flashStyle === 'headlight') {
    return `<svg width="34" height="22" viewBox="0 0 34 22" fill="none"><path d="M2 9.5L32 2.5V10.5L2 11.2Z" fill="#FFF7DF" stroke="#B83F59" stroke-width="0.7" opacity="0.9"/><path d="M2 12.5L32 19.5V11.5L2 10.8Z" fill="#F5D9A6" stroke="#B83F59" stroke-width="0.7" opacity="0.88"/></svg>`;
  }
  return `<svg width="14" height="14" viewBox="0 0 18 18" fill="none"><path d="M9 1C9.75 5.45 12.55 8.25 17 9C12.55 9.75 9.75 12.55 9 17C8.25 12.55 5.45 9.75 1 9C5.45 8.25 8.25 5.45 9 1Z" fill="#FFF9EC" stroke="#452637" stroke-width="1.15" stroke-linejoin="round"/><circle cx="9" cy="9" r="1.8" fill="#FFFDF6"/></svg>`;
}

/**
 * Programmatically dispatch a viewport-level road-inspired sparkle burst.
 */
export function triggerControlSparkle({ x, y, variant = 'default' }) {
  if (typeof window === 'undefined') return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  window.dispatchEvent(
    new CustomEvent(SPARKLE_EVENT, {
      detail: { x, y, variant },
    })
  );
}

function getSparklePortalTarget() {
  if (typeof document === 'undefined') return null;
  return document.fullscreenElement || document.body;
}

/**
 * Zero-Overhead Imperative GPU Sparkle Layer
 *
 * - Runs completely outside React's render tree (ZERO setState calls per click!)
 * - Schedules DOM creation in requestAnimationFrame so button onClick executes immediately first
 * - Hard cap of 2 concurrent bursts — rapid consecutive clicks evict older bursts cleanly
 * - Pure CSS compositor transforms + opacity (ZERO CSS drop-shadow filters, ZERO Framer Motion)
 * - Removes completed burst elements from the DOM automatically on completion
 */
export function SparkleLayer() {
  const reducedMotion = useReducedMotionPref();
  const [portalTarget, setPortalTarget] = useState(() => getSparklePortalTarget());
  const hostRef = useRef(null);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onFsChange = () => setPortalTarget(getSparklePortalTarget());
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined') return undefined;

    const activeBursts = [];
    let pendingSpawn = null;
    let pendingRaf = 0;
    let lastTriggerAt = 0;
    let lastTriggerX = 0;
    let lastTriggerY = 0;
    let downX = 0;
    let downY = 0;

    const removeBurstEntry = (entry) => {
      if (!entry) return;
      if (entry.timerId) {
        window.clearTimeout(entry.timerId);
        entry.timerId = 0;
      }
      if (entry.el && entry.el.parentNode) {
        entry.el.parentNode.removeChild(entry.el);
      }
      const idx = activeBursts.indexOf(entry);
      if (idx >= 0) activeBursts.splice(idx, 1);
    };

    const mountBurstDom = (x, y, rawVariant) => {
      const host = hostRef.current;
      if (!host || document.hidden) return;

      // Prevent overlapping sparkles from accumulating under rapid clicking
      while (activeBursts.length >= MAX_CONCURRENT_BURSTS) {
        removeBurstEntry(activeBursts[0]);
      }

      const key = resolveVariantKey(rawVariant);
      const spec = SPARKLE_VARIANTS[key] || SPARKLE_VARIANTS.default;

      const burstEl = document.createElement('div');
      burstEl.className = 'st-sparkle-burst';
      burstEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;

      // Core glint / headlight flash
      const coreEl = document.createElement('span');
      if (spec.flashStyle === 'headlight') {
        coreEl.className = 'st-sparkle-headlight';
        coreEl.style.left = '-4px';
        coreEl.style.top = '-11px';
      } else {
        coreEl.className = 'st-sparkle-core';
        coreEl.style.left = '-7px';
        coreEl.style.top = '-7px';
      }
      coreEl.innerHTML = buildCoreSvgMarkup(spec.flashStyle);
      burstEl.appendChild(coreEl);

      // Handcrafted vector particles (compositor-only transform + opacity)
      for (let i = 0; i < spec.particles.length; i++) {
        const p = spec.particles[i];
        const pEl = document.createElement('span');
        pEl.className = 'st-sparkle-particle';
        const halfW = p.size * 0.5;
        const halfH = p.kind === 'stroke' ? 3.5 : halfW;
        pEl.style.left = `${-halfW}px`;
        pEl.style.top = `${-halfH}px`;
        pEl.style.setProperty('--st-dx', `${p.dx}px`);
        pEl.style.setProperty('--st-dy', `${p.dy}px`);
        pEl.style.setProperty('--st-rot', `${p.rot}deg`);
        pEl.style.animationDuration = `${Math.max(240, spec.durationMs - (p.delayMs || 0))}ms`;
        pEl.style.animationDelay = `${p.delayMs || 0}ms`;
        pEl.innerHTML = buildParticleSvgMarkup(p);
        burstEl.appendChild(pEl);
      }

      host.appendChild(burstEl);

      const entry = { el: burstEl, timerId: 0 };
      entry.timerId = window.setTimeout(() => {
        removeBurstEntry(entry);
      }, spec.durationMs + 40);
      activeBursts.push(entry);
    };

    const scheduleSpawn = (x, y, variant = 'default') => {
      const now = performance.now();
      // Coalesce duplicate events (e.g. Enter/Space followed by click) within 90ms
      if (now - lastTriggerAt < 90 && Math.abs(x - lastTriggerX) < 36 && Math.abs(y - lastTriggerY) < 36) {
        return;
      }
      lastTriggerAt = now;
      lastTriggerX = x;
      lastTriggerY = y;

      // Always defer sparkle DOM insertion to the next animation frame so button onClick runs first!
      pendingSpawn = { x, y, variant };
      if (!pendingRaf) {
        pendingRaf = requestAnimationFrame(() => {
          pendingRaf = 0;
          const job = pendingSpawn;
          pendingSpawn = null;
          if (job) mountBurstDom(job.x, job.y, job.variant);
        });
      }
    };

    const resolveControlEl = (target) => {
      if (!target || typeof target.closest !== 'function') return null;
      if (target.closest('.maplibregl-canvas, .maplibregl-canvas-container')) return null;
      const inHandle = target.closest('[data-panel-drag-handle="true"]');
      const btn = target.closest('button, [role="tab"], [role="button"]');
      if (!btn) return null;
      if (inHandle && btn === inHandle) return null;
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') return null;
      if (btn.getAttribute('data-panel-drag-handle') === 'true') return null;
      if (btn.getAttribute('data-no-sparkle') === 'true') return null;
      return btn;
    };

    const onPointerDown = (e) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onCustomSparkle = (e) => {
      const { x, y, variant } = e.detail || {};
      if (Number.isFinite(x) && Number.isFinite(y)) {
        scheduleSpawn(x, y, variant);
      }
    };

    const onClickCapture = (e) => {
      const docClasses = document.documentElement.classList;
      if (docClasses.contains('st-panel-dragging') || docClasses.contains('st-map-dragging')) {
        return;
      }
      if (e.detail > 0 && (Math.abs(e.clientX - downX) > 7 || Math.abs(e.clientY - downY) > 7)) {
        return;
      }

      const btn = resolveControlEl(e.target);
      if (!btn) return;
      const variant =
        btn.getAttribute('data-sparkle-variant') ||
        btn.closest('[data-sparkle-variant]')?.getAttribute('data-sparkle-variant') ||
        'default';

      if (e.detail > 0 && (e.clientX !== 0 || e.clientY !== 0)) {
        scheduleSpawn(e.clientX, e.clientY, variant);
      } else {
        const rect = btn.getBoundingClientRect();
        scheduleSpawn(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, variant);
      }
    };

    const onKeyDownCapture = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const btn = resolveControlEl(e.target);
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const variant =
        btn.getAttribute('data-sparkle-variant') ||
        btn.closest('[data-sparkle-variant]')?.getAttribute('data-sparkle-variant') ||
        'default';
      scheduleSpawn(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, variant);
    };

    window.addEventListener(SPARKLE_EVENT, onCustomSparkle);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('keydown', onKeyDownCapture, true);

    return () => {
      window.removeEventListener(SPARKLE_EVENT, onCustomSparkle);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('keydown', onKeyDownCapture, true);
      if (pendingRaf) cancelAnimationFrame(pendingRaf);
      while (activeBursts.length > 0) {
        removeBurstEntry(activeBursts[0]);
      }
    };
  }, [reducedMotion]);

  if (reducedMotion || !portalTarget) return null;

  return createPortal(
    <div
      ref={hostRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9992] overflow-hidden"
      style={{ contain: 'layout style paint' }}
    />,
    portalTarget
  );
}

// Backwards-compatible named export alias
export const SparklePortalOverlay = SparkleLayer;

/**
 * Lightweight Inline Triggered Sparkle Burst (pure CSS compositor animation, auto-cleans)
 */
export function ChampagneSparkleBurst({
  burstKey,
  preset = 'default',
  reducedMotion = false,
  className = '',
}) {
  const [visibleKey, setVisibleKey] = useState(null);

  useEffect(() => {
    if (reducedMotion || !burstKey) {
      setVisibleKey(null);
      return undefined;
    }
    setVisibleKey(burstKey);
    const t = window.setTimeout(() => setVisibleKey(null), 460);
    return () => window.clearTimeout(t);
  }, [burstKey, reducedMotion]);

  if (reducedMotion || !visibleKey) return null;
  const spec = SPARKLE_VARIANTS[resolveVariantKey(preset)] || SPARKLE_VARIANTS.default;

  return (
    <span
      key={visibleKey}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-visible ${className}`}
    >
      {spec.particles.slice(0, 4).map((s, idx) => (
        <span
          key={idx}
          className="st-sparkle-particle"
          style={{
            left: '50%',
            top: '50%',
            marginLeft: -s.size / 2,
            marginTop: -s.size / 2,
            '--st-dx': `${s.dx * 0.75}px`,
            '--st-dy': `${s.dy * 0.75}px`,
            '--st-rot': `${s.rot}deg`,
            animationDuration: '420ms',
            animationDelay: `${s.delayMs || 0}ms`,
          }}
        >
          <FourPointStar size={s.size} />
        </span>
      ))}
    </span>
  );
}

/**
 * Subtle Wordmark Highlight Star (resting champagne diamond accent that glints on hover)
 */
export function WordmarkSparkle({ className = '' }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none inline-flex items-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:rotate-45 group-hover:scale-115 ${className}`}
    >
      <FourPointStar size={10} fill="#F5D9A6" stroke="#B83F59" strokeWidth={0.95} />
    </span>
  );
}
