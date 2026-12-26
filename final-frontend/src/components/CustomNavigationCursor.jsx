import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { useAppStore } from '../store/useAppStore.js';
import { subscribeCoupeCursorHandoff } from '../utils/introSpatialBridge.js';
import { CursorVehicleSvg } from './livedrive/LiveDriveVehicleArt.jsx';

const CLICKABLE_SELECTOR =
  'button,a,select,input[type="range"],[role="button"],[role="tab"],[role="option"],[role="switch"],[role="radio"],label,[data-interactive="true"],.recharts-bar-rectangle,.recharts-scatter-symbol,.st-map-segment-hover';

const TEXT_INPUT_SELECTOR =
  'input[type="text"],input[type="email"],input[type="password"],input[type="search"],input[type="number"],input[type="url"],input[type="tel"],textarea,[contenteditable="true"]';

/**
 * High-Performance Commissioned Top-Down Sporty Two-Door Coupe Cursor
 *
 * - Exact 1:1 immediate pointer position tracking via requestAnimationFrame + direct translate3d
 *   (ZERO positional interpolation, ZERO spring lag, ZERO React re-renders on pointermove/click)
 * - Smooths ONLY the vehicle's rotational heading (and subtle front-wheel steering angle)
 * - Pinpoint hotspot locked precisely at front nose tip (0, 0) so click targets align 1:1
 * - Yields immediately to native cursors during map dragging, panel dragging, drag handles,
 *   text inputs, touchscreens, and prefers-reduced-motion
 */
export default function CustomNavigationCursor() {
  const reducedMotion = useReducedMotionPref();
  const activeNav = useAppStore((s) => s.activeNav);
  const customCursorEnabled = useAppStore((s) => s.customCursorEnabled);
  const introComplete = useAppStore((s) => s.introComplete);
  const liveDriveVehicleCategory = useAppStore((s) => s.navigation?.vehicleCategory || 'passenger_car');
  const activeCursorVehicle = activeNav === 'live-drive' ? liveDriveVehicleCategory : 'passenger_car';

  const [isFinePointer, setIsFinePointer] = useState(false);

  const rootRef = useRef(null);
  const rotRef = useRef(null);
  const svgRef = useRef(null);
  const flWheelRef = useRef(null);
  const frWheelRef = useRef(null);
  const speedLinesRef = useRef(null);
  const hoodGlintRef = useRef(null);
  const leftBeamRef = useRef(null);
  const rightBeamRef = useRef(null);
  const leftHeadRef = useRef(null);
  const rightHeadRef = useRef(null);
  const leftLensRef = useRef(null);
  const rightLensRef = useRef(null);
  const leftTailRef = useRef(null);
  const rightTailRef = useRef(null);
  const leftBrakeHaloRef = useRef(null);
  const rightBrakeHaloRef = useRef(null);
  const windscreenGlintRef = useRef(null);

  const awaitingHandoffRef = useRef(!introComplete);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setIsFinePointer(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const enabled = Boolean(
    isFinePointer &&
      customCursorEnabled &&
      !reducedMotion &&
      (activeNav === 'home' ||
        activeNav === 'overview' ||
        activeNav === 'explore' ||
        activeNav === 'analytics' ||
        activeNav === 'strategy' ||
        activeNav === 'live-drive' ||
        activeNav === 'reports') &&
      introComplete
  );

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    if (enabled) {
      document.documentElement.dataset.stCarCursor = 'active';
    } else {
      delete document.documentElement.dataset.stCarCursor;
    }
    return () => {
      delete document.documentElement.dataset.stCarCursor;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;

    // Pure mutable frame state — ZERO React setState calls on pointermove / click / hover
    let pointerX = -120;
    let pointerY = -120;
    let lastRenderedX = -120;
    let lastRenderedY = -120;
    let lastDirX = -120;
    let lastDirY = -120;
    let posDirty = false;

    let currentAngle = -40;
    let targetAngle = -40;
    let steerAngle = 0;
    let speedOpacity = 0;
    let lastMoveAt = 0;

    let isVisible = false;
    let isInteractive = false;
    let isPressed = false;
    let isHeadlightFlashing = false;
    let lastTarget = null;
    let lastTargetHidden = false;
    let lastTargetClickable = false;

    let rafId = 0;
    let flashTimerId = 0;

    const setCursorVisibility = (nextVis) => {
      if (isVisible === nextVis) return;
      isVisible = nextVis;
      if (rootRef.current) {
        rootRef.current.style.opacity = nextVis ? '1' : '0';
      }
    };

    const syncInteractiveVisuals = () => {
      if (svgRef.current) {
        svgRef.current.style.transform = isPressed
          ? 'scale(0.92)'
          : isInteractive
            ? 'scale(1.06)'
            : 'scale(1)';
      }

      const beamOp = isHeadlightFlashing ? '0.9' : isInteractive ? '0.42' : '0';
      if (leftBeamRef.current) leftBeamRef.current.style.opacity = beamOp;
      if (rightBeamRef.current) rightBeamRef.current.style.opacity = beamOp;

      const headW = isHeadlightFlashing ? '1.5' : '1.25';
      if (leftHeadRef.current) leftHeadRef.current.setAttribute('stroke-width', headW);
      if (rightHeadRef.current) rightHeadRef.current.setAttribute('stroke-width', headW);

      const lensFill = isHeadlightFlashing ? '#FFFFFF' : '#F5D9A6';
      if (leftLensRef.current) leftLensRef.current.setAttribute('fill', lensFill);
      if (rightLensRef.current) rightLensRef.current.setAttribute('fill', lensFill);

      const tailColor = isPressed ? '#FF4D61' : '#D92D48';
      if (leftTailRef.current) leftTailRef.current.setAttribute('stroke', tailColor);
      if (rightTailRef.current) rightTailRef.current.setAttribute('stroke', tailColor);

      const brakeHaloOp = isPressed ? '0.84' : '0';
      if (leftBrakeHaloRef.current) leftBrakeHaloRef.current.style.opacity = brakeHaloOp;
      if (rightBrakeHaloRef.current) rightBrakeHaloRef.current.style.opacity = brakeHaloOp;

      if (windscreenGlintRef.current) {
        windscreenGlintRef.current.style.opacity = isHeadlightFlashing
          ? '0.96'
          : isInteractive
            ? '0.84'
            : '0.62';
      }
    };

    const applyFrameTransforms = () => {
      // Exact 1:1 immediate position (no interpolation / no delayed following)
      if (posDirty && rootRef.current) {
        rootRef.current.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0)`;
        lastRenderedX = pointerX;
        lastRenderedY = pointerY;
        posDirty = false;
      }

      if (rotRef.current) {
        rotRef.current.style.transform = `rotate(${currentAngle.toFixed(2)}deg)`;
      }

      const clampedSteer = Math.max(-16, Math.min(16, steerAngle));
      const steerTransform = `rotate(${clampedSteer.toFixed(1)}deg)`;
      if (flWheelRef.current) flWheelRef.current.style.transform = steerTransform;
      if (frWheelRef.current) frWheelRef.current.style.transform = steerTransform;

      if (speedLinesRef.current) {
        speedLinesRef.current.style.opacity = speedOpacity > 0.03 ? speedOpacity.toFixed(2) : '0';
      }
      if (hoodGlintRef.current) {
        const glint = Math.min(0.85, speedOpacity * 0.95);
        hoodGlintRef.current.style.opacity = glint > 0.03 ? glint.toFixed(2) : '0';
      }
    };

    const tick = (now) => {
      rafId = 0;
      if (document.hidden) return;

      // Smooth ONLY rotation & subtle front-wheel steer; position is strictly 1:1 immediate
      const diff = ((targetAngle - currentAngle + 540) % 360) - 180;
      const idleMs = now - lastMoveAt;

      if (idleMs > 65) {
        speedOpacity *= 0.68;
      } else {
        speedOpacity *= 0.86;
      }

      currentAngle += diff * 0.28;
      const targetSteer = Math.max(-16, Math.min(16, diff * 0.45));
      steerAngle += (targetSteer - steerAngle) * 0.36;

      const settled =
        !posDirty &&
        Math.abs(diff) < 0.25 &&
        Math.abs(steerAngle) < 0.25 &&
        speedOpacity < 0.03;

      if (settled) {
        currentAngle = targetAngle;
        steerAngle = 0;
        speedOpacity = 0;
        applyFrameTransforms();
        return;
      }

      applyFrameTransforms();
      rafId = requestAnimationFrame(tick);
    };

    const scheduleFrame = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const isOverNativeDragHandle = (target) => {
      if (!target || typeof target.closest !== 'function') return false;
      const handle = target.closest('[data-panel-drag-handle="true"]');
      if (!handle) return false;
      if (target.closest('button, a, input, [data-no-drag="true"]')) return false;
      return true;
    };

    const classifyTarget = (target) => {
      if (target === lastTarget) {
        return { hidden: lastTargetHidden, clickable: lastTargetClickable };
      }
      lastTarget = target;
      if (!target || typeof target.closest !== 'function') {
        lastTargetHidden = false;
        lastTargetClickable = false;
        return { hidden: false, clickable: false };
      }
      const isText = Boolean(target.closest(TEXT_INPUT_SELECTOR));
      const isHandle = !isText && isOverNativeDragHandle(target);
      lastTargetHidden = isText || isHandle;
      lastTargetClickable = !lastTargetHidden && Boolean(target.closest(CLICKABLE_SELECTOR));
      return { hidden: lastTargetHidden, clickable: lastTargetClickable };
    };

    const onPointerMove = (e) => {
      if (awaitingHandoffRef.current) return;
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') {
        setCursorVisibility(false);
        return;
      }

      // O(1) classList checks on documentElement — ZERO document.querySelector() calls
      const docClasses = document.documentElement.classList;
      if (docClasses.contains('st-map-dragging') || docClasses.contains('st-panel-dragging')) {
        setCursorVisibility(false);
        return;
      }

      const { hidden, clickable } = classifyTarget(e.target);
      if (hidden) {
        setCursorVisibility(false);
        return;
      }

      const x = e.clientX;
      const y = e.clientY;
      const prevX = pointerX;
      const prevY = pointerY;
      pointerX = x;
      pointerY = y;
      posDirty = x !== lastRenderedX || y !== lastRenderedY;

      // Update rotational heading only when pointer moves meaningfully (>3px) to prevent jitter
      const dirDx = x - lastDirX;
      const dirDy = y - lastDirY;
      if (dirDx * dirDx + dirDy * dirDy > 9) {
        targetAngle = (Math.atan2(dirDy, dirDx) * 180) / Math.PI;
        lastDirX = x;
        lastDirY = y;
        lastMoveAt = performance.now();
      } else if (lastDirX < 0) {
        lastDirX = x;
        lastDirY = y;
      }

      if (prevX >= 0) {
        const stepDistSq = (x - prevX) * (x - prevX) + (y - prevY) * (y - prevY);
        if (stepDistSq > 225) {
          speedOpacity = Math.min(0.85, (Math.sqrt(stepDistSq) - 13) / 26);
          lastMoveAt = performance.now();
        }
      }

      if (isInteractive !== clickable) {
        isInteractive = clickable;
        syncInteractiveVisuals();
      }

      setCursorVisibility(true);
      scheduleFrame();
    };

    const triggerHeadlightResponse = () => {
      if (!isHeadlightFlashing) {
        isHeadlightFlashing = true;
        syncInteractiveVisuals();
      }
      if (flashTimerId) window.clearTimeout(flashTimerId);
      flashTimerId = window.setTimeout(() => {
        flashTimerId = 0;
        isHeadlightFlashing = false;
        syncInteractiveVisuals();
      }, 220);
    };

    const onPointerDown = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      const docClasses = document.documentElement.classList;
      if (docClasses.contains('st-panel-dragging') || docClasses.contains('st-map-dragging')) return;
      const { hidden, clickable } = classifyTarget(e.target);
      if (hidden) return;

      isPressed = true;
      syncInteractiveVisuals();
      if (clickable) {
        triggerHeadlightResponse();
      }
    };

    const onPointerUp = () => {
      if (!isPressed) return;
      isPressed = false;
      syncInteractiveVisuals();
    };

    const onWindowLeave = () => {
      setCursorVisibility(false);
      if (isPressed) {
        isPressed = false;
        syncInteractiveVisuals();
      }
    };

    const unsubscribeHandoff = subscribeCoupeCursorHandoff(({ x, y, angleDeg }) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      awaitingHandoffRef.current = false;
      pointerX = x;
      pointerY = y;
      lastDirX = x;
      lastDirY = y;
      posDirty = true;
      currentAngle = angleDeg;
      targetAngle = angleDeg;
      steerAngle = 0;
      speedOpacity = 0;
      lastMoveAt = performance.now();
      setCursorVisibility(true);
      applyFrameTransforms();
    });

    const handoffUnlockTimer = window.setTimeout(() => {
      awaitingHandoffRef.current = false;
    }, 1150);

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('speedtwin:cursor-headlight', triggerHeadlightResponse);
    document.addEventListener('mouseleave', onWindowLeave);
    window.addEventListener('blur', onWindowLeave);

    return () => {
      unsubscribeHandoff();
      window.clearTimeout(handoffUnlockTimer);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('speedtwin:cursor-headlight', triggerHeadlightResponse);
      document.removeEventListener('mouseleave', onWindowLeave);
      window.removeEventListener('blur', onWindowLeave);
      if (rafId) cancelAnimationFrame(rafId);
      if (flashTimerId) window.clearTimeout(flashTimerId);
    };
  }, [enabled]);

  if (!enabled || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={rootRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        zIndex: 9999,
        pointerEvents: 'none',
        willChange: 'transform',
        opacity: 0,
        transform: 'translate3d(-120px, -120px, 0)',
        contain: 'layout style',
      }}
    >
      {/* Exact pinpoint hotspot dot locked at (0, 0) */}
      <span
        style={{
          position: 'absolute',
          left: '-1.75px',
          top: '-1.75px',
          width: '3.5px',
          height: '3.5px',
          borderRadius: '9999px',
          backgroundColor: '#FFF9EE',
          boxShadow: '0 0 0 1.15px #452637',
          pointerEvents: 'none',
        }}
      />

      {/* Rotational pivot anchored directly at front nose tip (0, 0) */}
      <div
        ref={rotRef}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transformOrigin: '0px 0px',
          pointerEvents: 'none',
          willChange: 'transform',
          transform: 'rotate(-40deg)',
        }}
      >
        {/* Dynamic handcrafted top-down miniature vehicle (restores approved sports coupe outside Live Drive) */}
        <CursorVehicleSvg
          vehicleCategory={activeCursorVehicle}
          svgRef={svgRef}
          flWheelRef={flWheelRef}
          frWheelRef={frWheelRef}
          speedLinesRef={speedLinesRef}
          hoodGlintRef={hoodGlintRef}
          leftBeamRef={leftBeamRef}
          rightBeamRef={rightBeamRef}
          leftHeadRef={leftHeadRef}
          rightHeadRef={rightHeadRef}
          leftLensRef={leftLensRef}
          rightLensRef={rightLensRef}
          leftTailRef={leftTailRef}
          rightTailRef={rightTailRef}
          leftBrakeHaloRef={leftBrakeHaloRef}
          rightBrakeHaloRef={rightBrakeHaloRef}
          windscreenGlintRef={windscreenGlintRef}
        />
      </div>
    </div>,
    document.body
  );
}
