import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '../store/useAppStore.js';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_TRANSITION,
  POPOVER_VARIANTS,
} from '../motion/motionTokens.js';

/**
 * Respects both OS prefers-reduced-motion and SpeedTwin's in-app reducedMotionOverride toggle.
 */
export function useReducedMotionPref() {
  const override = useAppStore((s) => s.reducedMotionOverride);
  const [osReduced, setOsReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setOsReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return override || osReduced;
}

/**
 * Tracks browser tab visibility and mirrors it onto document.documentElement[data-tab-hidden]
 * so ambient animations pause automatically when the tab is hidden.
 */
export function useDocumentVisible() {
  const [visible, setVisible] = useState(() => {
    if (typeof document === 'undefined') return true;
    return !document.hidden;
  });

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const sync = () => {
      const isVisible = !document.hidden;
      setVisible(isVisible);
      document.documentElement.dataset.tabHidden = isVisible ? 'false' : 'true';
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  return visible;
}

/**
 * Smooth, zero-jitter numerical counter for telemetry, speeds, budgets, and percentages.
 * Supports optional initial count-up on mount (animateOnMount) and custom formatting.
 * Uses rAF with ease-out quart deceleration and cleans up cleanly on unmount.
 */
export function AnimatedNumber({
  value,
  decimals = 0,
  duration = 460,
  prefix = '',
  suffix = '',
  fallback = '--',
  className = '',
  animateOnMount = false,
  formatter = null,
}) {
  const reduced = useReducedMotionPref();
  const isNumeric = typeof value === 'number' && Number.isFinite(value);
  const [display, setDisplay] = useState(() => {
    if (!isNumeric) return null;
    if (animateOnMount && !reduced) return 0;
    return value;
  });
  const prevRef = useRef(
    !isNumeric ? null : animateOnMount && !reduced ? 0 : value
  );

  useEffect(() => {
    if (!isNumeric) {
      prevRef.current = null;
      setDisplay(null);
      return undefined;
    }

    if (reduced) {
      prevRef.current = value;
      setDisplay(value);
      return undefined;
    }

    const from = prevRef.current === null ? (animateOnMount ? 0 : value) : prevRef.current;
    const to = value;

    if (from === to) {
      prevRef.current = to;
      setDisplay(to);
      return undefined;
    }

    const start = performance.now();
    let rafId = 0;

    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      // Ease-out quart for crisp, calm deceleration
      const eased = 1 - Math.pow(1 - t, 4);
      const current = from + (to - from) * eased;
      setDisplay(current);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = to;
        setDisplay(to);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      prevRef.current = to;
    };
  }, [value, isNumeric, duration, reduced, animateOnMount]);

  if (!isNumeric || display === null) {
    return <span className={`tabular-nums ${className}`}>{fallback}</span>;
  }

  const formatted = formatter
    ? formatter(display)
    : decimals > 0
      ? display.toFixed(decimals)
      : String(Math.round(display));

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

/**
 * Compositor-friendly horizontal progress/evidence/distribution bar animated via scaleX transform.
 */
export function AnimatedProgressBar({
  percent = 0,
  color = '#35DFC0',
  heightClass = 'h-1.5',
  delay = 0,
  duration = MOTION_DURATION.chartBar,
  trackClass = 'bg-white/8',
}) {
  const reduced = useReducedMotionPref();
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const scaleTarget = clamped / 100;

  return (
    <div className={`${heightClass} w-full overflow-hidden rounded-full ${trackClass}`}>
      <motion.div
        initial={reduced ? false : { scaleX: 0 }}
        animate={{ scaleX: scaleTarget }}
        transition={
          reduced
            ? { duration: 0 }
            : { duration, delay, ease: MOTION_EASE.gentle }
        }
        style={{
          transformOrigin: 'left center',
          backgroundColor: color,
        }}
        className="h-full w-full rounded-full will-change-transform"
      />
    </div>
  );
}

/**
 * Restrained cinematic card/panel reveal using only transform + opacity.
 */
export function CinematicReveal({
  delay = 0,
  y = 12,
  duration = MOTION_DURATION.panel,
  className = '',
  children,
}) {
  const reduced = useReducedMotionPref();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced ? { duration: 0 } : { duration, delay, ease: MOTION_EASE.gentle }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Shared animated dropdown/popover wrapper with crisp scale+fade entrance (260ms).
 */
export function PopoverSurface({ open, className = '', children }) {
  const reduced = useReducedMotionPref();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={reduced ? undefined : POPOVER_VARIANTS}
          initial={reduced ? { opacity: 1 } : 'initial'}
          animate={reduced ? { opacity: 1 } : 'animate'}
          exit={reduced ? { opacity: 0 } : 'exit'}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Restrained dark-teal skeleton placeholder matching the right-side inspector geometry
 * during corridor dataset switching (replaces abrupt empty states or spinners).
 */
export function InspectorSkeleton() {
  return (
    <aside
      aria-label="Loading corridor information"
      className="hidden md:flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[#07252E]/90 p-4 text-[#F4F8FA] shadow-xl"
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="h-2.5 w-28 rounded-full st-skeleton" />
          <div className="h-6 w-44 rounded-lg st-skeleton" />
          <div className="h-3 w-36 rounded-md st-skeleton" />
        </div>

        <div className="h-px w-full bg-white/8" />

        <div className="grid grid-cols-2 gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-11 rounded-xl st-skeleton" />
          ))}
        </div>

        <div className="h-px w-full bg-white/8" />

        <div className="space-y-2.5">
          <div className="h-2.5 w-36 rounded-full st-skeleton" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-12 rounded-xl st-skeleton" />
          ))}
        </div>
      </div>

      <div className="space-y-2 border-t border-white/8 pt-3.5">
        <div className="flex justify-between">
          <div className="h-2.5 w-32 rounded-full st-skeleton" />
          <div className="h-2.5 w-10 rounded-full st-skeleton" />
        </div>
        <div className="h-1.5 w-full rounded-full st-skeleton" />
      </div>
    </aside>
  );
}

/**
 * Refined status / error toast notification with subtle enter/exit motion.
 */
export function StatusBanner({ visible, tone = 'error', className = '', children }) {
  const reduced = useReducedMotionPref();
  const toneClasses =
    tone === 'success'
      ? 'border-[#35DFC0]/40 bg-[#05292E]/95 text-[#D8FFF1]'
      : tone === 'warning'
        ? 'border-[#FFB547]/45 bg-[#1F170B]/96 text-[#FFD89A]'
        : 'border-[#FF4D61]/45 bg-[#2A1116]/96 text-[#FFD4D3]';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: -10, scale: 0.975 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -7, scale: 0.985 }}
          transition={reduced ? { duration: 0 } : MOTION_TRANSITION.popover}
          className={`rounded-xl border px-3.5 py-2 text-xs shadow-2xl backdrop-blur-md ${toneClasses} ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
