import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  MOTION_DURATION,
  MOTION_EASE,
  POPOVER_VARIANTS,
} from '../motion/motionTokens.js';
import { useAppStore } from '../store/useAppStore.js';

export function useReducedMotionPref() {
  const osReduced = useReducedMotion();
  const override = useAppStore((s) => s.reducedMotionOverride);
  return Boolean(osReduced || override);
}

export function useDocumentVisible() {
  const [visible, setVisible] = useState(
    typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true
  );

  useEffect(() => {
    const onVis = () => {
      const isVis = document.visibilityState !== 'hidden';
      setVisible(isVis);
      document.documentElement.dataset.tabHidden = isVis ? 'false' : 'true';
    };
    onVis();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  return visible;
}

/**
 * Masked editorial typography reveal (vertical slide out of crisp overflow mask).
 */
export function MaskedReveal({
  children,
  delay = 0,
  duration = MOTION_DURATION.reveal,
  className = '',
  revealKey,
}) {
  const reduced = useReducedMotionPref();
  return (
    <span className={`inline-block overflow-hidden align-top ${className}`}>
      <motion.span
        key={revealKey}
        initial={reduced ? false : { y: '105%', opacity: 0.2 }}
        animate={{ y: '0%', opacity: 1 }}
        transition={
          reduced
            ? { duration: 0 }
            : { duration, delay, ease: MOTION_EASE.expo }
        }
        className="inline-block will-change-transform"
      >
        {children}
      </motion.span>
    </span>
  );
}

/**
 * Interactive numerical transition with tabular numerals.
 */
export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 260,
  animateOnMount = false,
  className = '',
  fallback = '—',
}) {
  const reduced = useReducedMotionPref();
  const isNumeric = typeof value === 'number' && Number.isFinite(value);

  const [displayVal, setDisplayVal] = useState(() => {
    if (!isNumeric) return null;
    return animateOnMount && !reduced ? 0 : value;
  });

  const currentRef = useRef(isNumeric ? (animateOnMount && !reduced ? 0 : value) : null);
  const rafRef = useRef(null);

  useEffect(() => {
    if (!isNumeric) {
      currentRef.current = null;
      setDisplayVal(null);
      return undefined;
    }

    if (reduced) {
      currentRef.current = value;
      setDisplayVal(value);
      return undefined;
    }

    const from =
      typeof currentRef.current === 'number' && Number.isFinite(currentRef.current)
        ? currentRef.current
        : 0;
    const to = value;

    if (Math.abs(to - from) < 0.0001) {
      currentRef.current = to;
      setDisplayVal(to);
      return undefined;
    }

    const startTime = performance.now();
    const step = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + (to - from) * eased;
      currentRef.current = next;
      setDisplayVal(next);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        currentRef.current = to;
        setDisplayVal(to);
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [value, isNumeric, duration, reduced]);

  if (!isNumeric || displayVal === null) {
    return <span className={className}>{fallback}</span>;
  }

  const formatted =
    decimals > 0 ? displayVal.toFixed(decimals) : Math.round(displayVal).toLocaleString();

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

/**
 * Compositor-friendly horizontal scale bar animated via scaleX transform.
 */
export function AnimatedProgressBar({
  percent = 0,
  color = '#B83F59',
  heightClass = 'h-[3.5px]',
  delay = 0,
  duration = MOTION_DURATION.chartBar,
  trackClass = 'bg-[#F3BCC1]',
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
            : { duration, delay, ease: MOTION_EASE.expo }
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
 * Animated Popover surface (solid editorial backing, zero glassmorphism).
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

export function InspectorSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading corridor safety intelligence"
      className="flex h-full w-full flex-col justify-between bg-[#FFD5D5] p-5"
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="st-skeleton h-3 w-20 rounded" />
          <div className="st-skeleton h-6 w-48 rounded" />
          <div className="st-skeleton h-3 w-36 rounded" />
        </div>
        <div className="border-t border-[#E3A7AF] pt-4 space-y-2.5">
          <div className="st-skeleton h-2.5 w-full rounded" />
          <div className="st-skeleton h-8 w-full rounded" />
          <div className="st-skeleton h-8 w-full rounded" />
          <div className="st-skeleton h-8 w-full rounded" />
        </div>
      </div>
      <div className="border-t border-[#E3A7AF] pt-4">
        <div className="st-skeleton h-10 w-full rounded-[6px]" />
      </div>
    </div>
  );
}

export function StatusBanner({ visible, tone = 'info', children, className = '' }) {
  const reduced = useReducedMotionPref();
  const toneClass =
    tone === 'error'
      ? 'border-[#C62338] bg-[#FFD5D5] text-[#452637]'
      : tone === 'warning'
        ? 'border-[#C97B12] bg-[#FFE4CE] text-[#452637]'
        : tone === 'success'
          ? 'border-[#B83F59] bg-[#FFD5D5] text-[#452637]'
          : 'border-[#E3A7AF] bg-[#FFD5D5] text-[#452637]';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
          transition={
            reduced ? { duration: 0 } : { duration: 0.22, ease: MOTION_EASE.out }
          }
          className={`inline-flex items-center gap-2 rounded-[7px] border px-3 py-1.5 text-[12px] font-medium shadow-md ${toneClass} ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
