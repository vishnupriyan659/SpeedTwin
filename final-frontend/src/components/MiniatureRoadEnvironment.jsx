import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { useAppStore } from '../store/useAppStore.js';

/**
 * Miniature Living World of Roads — Champagne Whimsy Roadside Micro-Environment
 *
 * Performance-hardened implementation:
 * - Caches container bounding rects (ZERO getBoundingClientRect() inside pointermove or rAF)
 * - Immediately pauses proximity sway & ambient coupe passes during map dragging/zooming
 *   (`st-map-interacting` / `st-map-dragging`) or hidden tab
 * - Runs rAF strictly on demand and terminates cleanly when settled
 */

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function isMapBusy() {
  if (typeof document === 'undefined') return false;
  if (document.hidden) return true;
  const cl = document.documentElement.classList;
  return cl.contains('st-map-interacting') || cl.contains('st-map-dragging');
}

export function MiniatureHeaderRoad({
  expanded = false,
  isDragging = false,
  dragVelocityRef = null,
}) {
  const reducedMotion = useReducedMotionPref();
  const activeNav = useAppStore((s) => s.activeNav);
  const introComplete = useAppStore((s) => s.introComplete);

  const containerRef = useRef(null);
  const treeRef = useRef(null);
  const grassLeftRef = useRef(null);
  const grassRightRef = useRef(null);
  const lampConeRef = useRef(null);
  const lampStarRef = useRef(null);
  const carGroupRef = useRef(null);
  const carGlintRef = useRef(null);

  const expandPulseUntilRef = useRef(0);
  const expandDirRef = useRef(1);
  const prevExpandedRef = useRef(expanded);

  useEffect(() => {
    if (prevExpandedRef.current !== expanded) {
      prevExpandedRef.current = expanded;
      expandDirRef.current = expanded ? 1 : -1;
      expandPulseUntilRef.current = performance.now() + 520;
    }
  }, [expanded]);

  const ambientEnabled = Boolean(!reducedMotion && activeNav === 'overview' && introComplete);

  useEffect(() => {
    if (!ambientEnabled || typeof window === 'undefined') return undefined;
    const isFine = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

    let cachedRect = containerRef.current?.getBoundingClientRect() || null;
    const refreshRect = () => {
      cachedRect = containerRef.current?.getBoundingClientRect() || null;
    };

    let pointerX = -9999;
    let pointerY = -9999;
    let pointerActive = false;

    let treeAngle = 0;
    let grassLeftAngle = 0;
    let grassRightAngle = 0;
    let lampGlow = 0;
    let rafId = 0;

    const applySway = () => {
      if (treeRef.current) {
        treeRef.current.setAttribute(
          'transform',
          `translate(68, 19.5) rotate(${treeAngle.toFixed(2)})`
        );
      }
      if (grassLeftRef.current) {
        grassLeftRef.current.setAttribute(
          'transform',
          `translate(44, 19.8) rotate(${grassLeftAngle.toFixed(2)})`
        );
      }
      if (grassRightRef.current) {
        grassRightRef.current.setAttribute(
          'transform',
          `translate(274, 19.8) rotate(${grassRightAngle.toFixed(2)})`
        );
      }
      if (lampConeRef.current) {
        lampConeRef.current.style.opacity = lampGlow.toFixed(3);
      }
      if (lampStarRef.current) {
        const starOp = clamp((lampGlow - 0.12) * 1.15, 0, 1);
        const sc = 0.65 + starOp * 0.45;
        lampStarRef.current.style.opacity = starOp.toFixed(3);
        lampStarRef.current.setAttribute(
          'transform',
          `translate(245, 5.2) scale(${sc.toFixed(2)}) rotate(${(starOp * 18).toFixed(1)})`
        );
      }
    };

    const tick = (now) => {
      rafId = 0;
      if (isMapBusy()) return;

      const rect = cachedRect;
      let targetTree = 0;
      let targetGrassL = 0;
      let targetGrassR = 0;
      let targetLamp = 0;

      if (dragVelocityRef?.current) {
        const vx = dragVelocityRef.current.vx || 0;
        const dragSway = clamp(-vx * 0.85, -13, 13);
        targetTree += dragSway;
        targetGrassL += dragSway * 1.25;
        targetGrassR += dragSway * 1.15;
      }

      const pulseRem = expandPulseUntilRef.current - now;
      if (pulseRem > 0) {
        const p = 1 - pulseRem / 520;
        const damped = Math.sin(p * Math.PI * 2.2) * (1 - p);
        targetTree += damped * 7.5 * expandDirRef.current;
        targetGrassL += damped * 10 * expandDirRef.current;
        targetGrassR -= damped * 8 * expandDirRef.current;
        targetLamp = Math.max(targetLamp, Math.sin(p * Math.PI) * 0.82);
      }

      if (isFine && pointerActive && rect && rect.width > 40) {
        const sx = rect.width / 328;
        const sy = rect.height / 24;

        const treeScreenX = rect.left + 68 * sx;
        const treeScreenY = rect.top + 12 * sy;
        const dTree = Math.hypot(pointerX - treeScreenX, pointerY - treeScreenY);
        if (dTree < 96) {
          const strength = 1 - dTree / 96;
          targetTree += (pointerX >= treeScreenX ? -1 : 1) * strength * strength * 12.5;
        }

        const glX = rect.left + 44 * sx;
        const glY = rect.top + 16 * sy;
        const dGl = Math.hypot(pointerX - glX, pointerY - glY);
        if (dGl < 82) {
          const s = 1 - dGl / 82;
          targetGrassL += (pointerX >= glX ? -1 : 1) * s * s * 16;
        }

        const grX = rect.left + 274 * sx;
        const grY = rect.top + 16 * sy;
        const dGr = Math.hypot(pointerX - grX, pointerY - grY);
        if (dGr < 82) {
          const s = 1 - dGr / 82;
          targetGrassR += (pointerX >= grX ? -1 : 1) * s * s * 16;
        }

        const lampX = rect.left + 245 * sx;
        const lampY = rect.top + 8 * sy;
        const dLamp = Math.hypot(pointerX - lampX, pointerY - lampY);
        if (dLamp < 112) {
          const s = 1 - dLamp / 112;
          targetLamp = Math.max(targetLamp, clamp(s * 1.25, 0, 1));
        }
      }

      treeAngle += (targetTree - treeAngle) * 0.16;
      grassLeftAngle += (targetGrassL - grassLeftAngle) * 0.2;
      grassRightAngle += (targetGrassR - grassRightAngle) * 0.2;
      lampGlow += (targetLamp - lampGlow) * 0.15;

      applySway();

      const stillMoving =
        Math.abs(targetTree - treeAngle) > 0.1 ||
        Math.abs(targetGrassL - grassLeftAngle) > 0.1 ||
        Math.abs(targetGrassR - grassRightAngle) > 0.1 ||
        Math.abs(targetLamp - lampGlow) > 0.015 ||
        Math.abs(treeAngle) > 0.1 ||
        Math.abs(grassLeftAngle) > 0.1 ||
        Math.abs(grassRightAngle) > 0.1 ||
        lampGlow > 0.015 ||
        pulseRem > 0 ||
        isDragging;

      if (stillMoving) {
        rafId = requestAnimationFrame(tick);
      } else {
        treeAngle = 0;
        grassLeftAngle = 0;
        grassRightAngle = 0;
        lampGlow = 0;
        applySway();
      }
    };

    const ensureLoop = () => {
      if (!rafId && !isMapBusy()) {
        rafId = requestAnimationFrame(tick);
      }
    };

    // Uses cachedRect ONLY — ZERO getBoundingClientRect() during pointermove!
    const onPointerMove = (e) => {
      if (isMapBusy()) return;
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      const rect = cachedRect;
      if (!rect) return;
      const x = e.clientX;
      const y = e.clientY;
      if (
        x >= rect.left - 120 &&
        x <= rect.right + 120 &&
        y >= rect.top - 110 &&
        y <= rect.bottom + 110
      ) {
        pointerX = x;
        pointerY = y;
        pointerActive = true;
        ensureLoop();
      } else if (pointerActive) {
        pointerActive = false;
        ensureLoop();
      }
    };

    const onPointerLeave = () => {
      if (!pointerActive) return;
      pointerActive = false;
      ensureLoop();
    };

    if (isDragging || expandPulseUntilRef.current > performance.now()) {
      ensureLoop();
    }

    window.addEventListener('resize', refreshRect, { passive: true });
    window.addEventListener('speedtwin:panel-layout-change', refreshRect);
    if (isFine) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      document.addEventListener('mouseleave', onPointerLeave);
    }

    return () => {
      window.removeEventListener('resize', refreshRect);
      window.removeEventListener('speedtwin:panel-layout-change', refreshRect);
      if (isFine) {
        window.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('mouseleave', onPointerLeave);
      }
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [ambientEnabled, isDragging, expanded, dragVelocityRef]);

  // Ambient miniature champagne coupe pass every 24-36s (paused during map interaction / hidden tab)
  useEffect(() => {
    if (!ambientEnabled || typeof window === 'undefined') {
      if (carGroupRef.current) carGroupRef.current.style.opacity = '0';
      return undefined;
    }

    let timeoutId = 0;
    let rafId = 0;
    let cancelled = false;

    const scheduleNextPass = (isFirst = false) => {
      if (cancelled) return;
      const waitMs = isFirst
        ? 11000 + Math.random() * 2500
        : 24000 + Math.random() * 12000;
      timeoutId = window.setTimeout(runCarPass, waitMs);
    };

    const runCarPass = () => {
      if (cancelled) return;
      if (isMapBusy()) {
        scheduleNextPass(false);
        return;
      }

      const startAt = performance.now();
      const durationMs = 4600;

      const step = (now) => {
        rafId = 0;
        if (cancelled) return;
        if (isMapBusy()) {
          if (carGroupRef.current) carGroupRef.current.style.opacity = '0';
          if (carGlintRef.current) carGlintRef.current.style.opacity = '0';
          scheduleNextPass(false);
          return;
        }
        const t = clamp((now - startAt) / durationMs, 0, 1);
        const eased =
          t < 0.55
            ? (t / 0.55) * 0.46
            : 0.46 + Math.pow((t - 0.55) / 0.45, 0.84) * 0.54;

        const x = 14 + eased * 298;
        const alpha = clamp(t / 0.09, 0, 1) * clamp((1 - t) / 0.1, 0, 1);
        const vx = dragVelocityRef?.current?.vx || 0;
        const pitch = clamp(vx * 0.18, -4.5, 4.5);

        if (carGroupRef.current) {
          carGroupRef.current.setAttribute(
            'transform',
            `translate(${x.toFixed(1)}, 17.6) rotate(${pitch.toFixed(1)})`
          );
          carGroupRef.current.style.opacity = alpha.toFixed(3);
        }

        const lampDist = Math.abs(x - 245);
        const glint = clamp(1 - lampDist / 34, 0, 1);
        if (carGlintRef.current) {
          carGlintRef.current.style.opacity = (glint * 0.95).toFixed(3);
        }
        if (lampConeRef.current && glint > 0.05) {
          const cur = parseFloat(lampConeRef.current.style.opacity || '0') || 0;
          lampConeRef.current.style.opacity = Math.max(cur, glint * 0.72).toFixed(3);
        }

        if (t < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          if (carGroupRef.current) carGroupRef.current.style.opacity = '0';
          if (carGlintRef.current) carGlintRef.current.style.opacity = '0';
          scheduleNextPass(false);
        }
      };

      rafId = requestAnimationFrame(step);
    };

    scheduleNextPass(true);

    return () => {
      cancelled = true;
      if (timeoutId) window.clearTimeout(timeoutId);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [ambientEnabled, dragVelocityRef]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute -top-[18px] left-3 right-3 z-20 h-[22px] overflow-visible select-none"
    >
      <svg
        viewBox="0 0 328 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full overflow-visible"
      >
        <path d="M12 20.6H316" stroke="#452637" strokeWidth="2.8" strokeLinecap="round" opacity="0.88" />
        <path d="M16 20.6H312" stroke="#F5D9A6" strokeWidth="0.95" strokeLinecap="round" strokeDasharray="6 7" opacity="0.9" />
        <circle cx="28" cy="19.1" r="0.85" fill="#F5D9A6" opacity="0.85" />
        <circle cx="148" cy="19.1" r="0.85" fill="#F5D9A6" opacity="0.85" />
        <circle cx="298" cy="19.1" r="0.85" fill="#F5D9A6" opacity="0.85" />

        <g ref={grassLeftRef} transform="translate(44, 19.8)">
          <path d="M0 0C-1.4 -3.2 -2.6 -5.2 -3.6 -6.2M0 0C0.2 -3.5 0.8 -5.8 1.6 -7.2M0 0C2.2 -2.6 3.8 -4.0 5.0 -4.8" stroke="#5D9A7D" strokeWidth="1.05" strokeLinecap="round" />
          <circle cx="1.6" cy="-7.6" r="1.25" fill="#F5D9A6" stroke="#B83F59" strokeWidth="0.55" />
        </g>

        <g ref={treeRef} transform="translate(68, 19.5)">
          <path d="M0 0V-6.5" stroke="#5A3646" strokeWidth="1.45" strokeLinecap="round" />
          <circle cx="-3.6" cy="-8.6" r="3.4" fill="#7DB99A" stroke="#452637" strokeWidth="0.8" />
          <circle cx="3.2" cy="-8.2" r="3.1" fill="#6DA88A" stroke="#452637" strokeWidth="0.8" />
          <circle cx="0" cy="-11.2" r="4.0" fill="#8DC6A6" stroke="#452637" strokeWidth="0.85" />
          <circle cx="-1.3" cy="-12.3" r="1.35" fill="#FFF9EA" opacity="0.52" />
        </g>

        <g transform="translate(248, 19.6)">
          <path ref={lampConeRef} d="M-3.2 -13.6L-15 0.5H8.5L-1.8 -13.6Z" fill="url(#stLampConeGrad)" style={{ opacity: 0 }} />
          <path d="M0 0V-13.2C0 -15.4 -1.6 -16.2 -3.2 -15.4L-3.8 -14.8" stroke="#452637" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="-3.4" cy="-14.2" r="1.65" fill="#F5D9A6" stroke="#452637" strokeWidth="0.7" />
        </g>

        <g ref={lampStarRef} transform="translate(245, 5.2) scale(0.65)" style={{ opacity: 0 }}>
          <path d="M0 -4.2C0.5 -1.6 1.6 -0.5 4.2 0C1.6 0.5 0.5 1.6 0 4.2C-0.5 1.6 -1.6 0.5 -4.2 0C-1.6 -0.5 -0.5 -1.6 0 -4.2Z" fill="#FFF9EC" stroke="#B83F59" strokeWidth="0.65" />
        </g>

        <g ref={grassRightRef} transform="translate(274, 19.8)">
          <path d="M0 0C-1.8 -2.8 -3.0 -4.8 -4.0 -5.6M0 0C0.5 -3.4 1.2 -5.4 2.2 -6.5" stroke="#5D9A7D" strokeWidth="1.05" strokeLinecap="round" />
          <circle cx="-4.0" cy="-6.0" r="1.15" fill="#FFE5E5" stroke="#B83F59" strokeWidth="0.55" />
        </g>

        <g ref={carGroupRef} transform="translate(14, 17.6)" style={{ opacity: 0 }}>
          <path d="M8.8 -0.9L17 -3.2V0.8L8.8 0.3Z" fill="#FFF8E2" opacity="0.7" />
          <path d="M-8.2 1.2C-8.2 -0.8 -6.0 -2.4 -3.0 -2.6L1.8 -2.6C4.8 -2.4 7.8 -0.8 8.8 0.9C9.0 1.5 8.5 2.0 7.6 2.0H-7.2C-7.9 2.0 -8.2 1.7 -8.2 1.2Z" fill="#F5D9A6" stroke="#452637" strokeWidth="0.95" strokeLinejoin="round" />
          <path d="M-3.8 -2.4C-2.2 -4.2 1.2 -4.2 3.1 -2.3Z" fill="#452637" />
          <path d="M-7.2 0.2H7.6" stroke="#F58B91" strokeWidth="1.0" strokeLinecap="round" />
          <path ref={carGlintRef} d="M1.2 -1.9L5.8 -0.9" stroke="#FFFDF6" strokeWidth="1.25" strokeLinecap="round" style={{ opacity: 0 }} />
          <circle cx="-4.8" cy="2.1" r="1.55" fill="#2A1622" />
          <circle cx="-4.8" cy="2.1" r="0.55" fill="#F5D9A6" />
          <circle cx="4.6" cy="2.1" r="1.55" fill="#2A1622" />
          <circle cx="4.6" cy="2.1" r="0.55" fill="#F5D9A6" />
        </g>

        <defs>
          <linearGradient id="stLampConeGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFF8DE" stopOpacity="0.82" />
            <stop offset="65%" stopColor="#F5D9A6" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#F5D9A6" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

/**
 * Ultra-Sparse Corner Botanical Detail (cached bounding box, zero layout thrashing on pointermove)
 */
export function CornerBotanicalAccent({ className = '' }) {
  const reducedMotion = useReducedMotionPref();
  const activeNav = useAppStore((s) => s.activeNav);
  const wrapRef = useRef(null);
  const tuftRef = useRef(null);

  useEffect(() => {
    if (reducedMotion || activeNav !== 'overview' || typeof window === 'undefined') return undefined;
    const isFine = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    if (!isFine) return undefined;

    let cachedCenter = null;
    const refreshCenter = () => {
      const rect = wrapRef.current?.getBoundingClientRect();
      cachedCenter = rect ? { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 } : null;
    };
    refreshCenter();

    let angle = 0;
    let target = 0;
    let rafId = 0;

    const tick = () => {
      rafId = 0;
      if (isMapBusy()) return;
      angle += (target - angle) * 0.18;
      if (tuftRef.current) {
        tuftRef.current.setAttribute('transform', `translate(11, 13) rotate(${angle.toFixed(2)})`);
      }
      if (Math.abs(target - angle) > 0.12 || Math.abs(angle) > 0.12) {
        rafId = requestAnimationFrame(tick);
      } else {
        angle = 0;
        if (tuftRef.current) tuftRef.current.setAttribute('transform', 'translate(11, 13)');
      }
    };

    const onMove = (e) => {
      if (isMapBusy() || !cachedCenter) return;
      const dx = e.clientX - cachedCenter.x;
      const dy = e.clientY - cachedCenter.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < 7056) {
        const s = 1 - Math.sqrt(distSq) / 84;
        target = (dx >= 0 ? -1 : 1) * s * s * 16;
        if (!rafId) rafId = requestAnimationFrame(tick);
      } else if (target !== 0) {
        target = 0;
        if (!rafId) rafId = requestAnimationFrame(tick);
      }
    };

    window.addEventListener('resize', refreshCenter, { passive: true });
    window.addEventListener('speedtwin:panel-layout-change', refreshCenter);
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('resize', refreshCenter);
      window.removeEventListener('speedtwin:panel-layout-change', refreshCenter);
      window.removeEventListener('pointermove', onMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, activeNav]);

  return (
    <span
      ref={wrapRef}
      aria-hidden="true"
      className={`pointer-events-none absolute -top-[12px] right-4 z-10 h-[14px] w-[22px] overflow-visible select-none ${className}`}
    >
      <svg width="22" height="14" viewBox="0 0 22 14" fill="none" className="overflow-visible">
        <g ref={tuftRef} transform="translate(11, 13)">
          <path d="M0 0C-1.8 -3.6 -3.5 -6.2 -5.2 -7.4M0 0C0.4 -4.2 1.4 -7.0 2.8 -8.6M0 0C2.6 -3.0 4.6 -4.8 6.2 -5.4" stroke="#5D9A7D" strokeWidth="1.15" strokeLinecap="round" />
          <circle cx="2.8" cy="-9.1" r="1.45" fill="#F5D9A6" stroke="#B83F59" strokeWidth="0.65" />
        </g>
      </svg>
    </span>
  );
}

/**
 * Tiny Illustrated Highway Direction Signpost
 */
export function SettlingDirectionSign({ unfoldKey = 0, reducedMotion = false }) {
  const [settledKey, setSettledKey] = useState(unfoldKey);

  useEffect(() => {
    setSettledKey(unfoldKey);
  }, [unfoldKey]);

  return (
    <motion.span
      key={settledKey}
      aria-hidden="true"
      initial={reducedMotion ? false : { rotate: -10, scale: 0.9 }}
      animate={{ rotate: [-10, 5.5, -2.2, 0], scale: 1 }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : { duration: 0.52, ease: [0.16, 1, 0.3, 1] }
      }
      style={{ transformOrigin: '50% 92%' }}
      className="inline-flex h-[16px] w-[16px] shrink-0 items-center justify-center"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="M7.5 2.5V14.5" stroke="#452637" strokeWidth="1.35" strokeLinecap="round" />
        <path d="M2.6 4.2H11.6L14.2 6.5L11.6 8.8H2.6V4.2Z" fill="#2E7D5B" stroke="#452637" strokeWidth="1.05" strokeLinejoin="round" />
        <path d="M4.6 6.5H10.6" stroke="#F5D9A6" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
    </motion.span>
  );
}

export default MiniatureHeaderRoad;
