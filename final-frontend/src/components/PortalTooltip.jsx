import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotionPref } from './MotionPrimitives.jsx';

/**
 * Shared Portal Tooltip System
 *
 * - Mounted directly into `document.fullscreenElement || document.body` via `createPortal`
 * - Uses `position: fixed` with viewport-relative coordinates so it ALWAYS renders above every
 *   floating panel, never clips inside `overflow-hidden`, and completely avoids transform-created
 *   stacking-context traps
 * - Displays strictly ONE tooltip at a time and immediately replaces any previous tooltip with
 *   zero lingering exit animation when switching icons
 * - Automatically repositions/flips near viewport edges and recalculates after dock dragging
 * - Strictly `pointer-events: none`
 */

let currentTooltip = null;
const listeners = new Set();

function notifyListeners() {
  const snapshot = currentTooltip ? { ...currentTooltip } : null;
  listeners.forEach((fn) => fn(snapshot));
}

export function showPortalTooltip({ id, label, anchorEl, preferredSide = 'right' }) {
  if (!anchorEl || !label) return;
  currentTooltip = {
    id: String(id || label),
    label: String(label),
    anchorEl,
    preferredSide,
    seq: (currentTooltip?.seq || 0) + 1,
  };
  notifyListeners();
}

export function hidePortalTooltip(id) {
  if (!currentTooltip) return;
  if (id && currentTooltip.id !== String(id)) return;
  currentTooltip = null;
  notifyListeners();
}

export function repositionPortalTooltip() {
  if (!currentTooltip) return;
  notifyListeners();
}

function getPortalTarget() {
  if (typeof document === 'undefined') return null;
  return document.fullscreenElement || document.body;
}

export function PortalTooltipHost() {
  const reducedMotion = useReducedMotionPref();
  const [tooltip, setTooltip] = useState(null);
  const [coords, setCoords] = useState(null);
  const [portalTarget, setPortalTarget] = useState(() => getPortalTarget());
  const tipRef = useRef(null);

  useEffect(() => {
    const onState = (next) => {
      setTooltip(next);
      if (!next) setCoords(null);
    };
    listeners.add(onState);
    return () => {
      listeners.delete(onState);
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    let rafId = 0;
    const onFsChange = () => {
      setPortalTarget(getPortalTarget());
    };
    const onViewportChange = () => {
      if (!currentTooltip || rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (currentTooltip) notifyListeners();
      });
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tooltip?.anchorEl || typeof window === 'undefined') {
      setCoords(null);
      return;
    }

    if (!document.contains(tooltip.anchorEl)) {
      hidePortalTooltip(tooltip.id);
      return;
    }

    const anchorRect = tooltip.anchorEl.getBoundingClientRect();
    const tipEl = tipRef.current;
    const tipW = tipEl ? tipEl.offsetWidth : 120;
    const tipH = tipEl ? tipEl.offsetHeight : 30;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 12;
    const edgeMargin = 10;

    // Choose side with automatic viewport-edge flipping
    let side = tooltip.preferredSide || 'right';
    if (side === 'right' && anchorRect.right + gap + tipW > vw - edgeMargin) {
      side = 'left';
    } else if (side === 'left' && anchorRect.left - gap - tipW < edgeMargin) {
      side = 'right';
    }

    let left =
      side === 'left'
        ? anchorRect.left - gap - tipW
        : anchorRect.right + gap;

    // Final horizontal clamp inside viewport
    left = Math.max(edgeMargin, Math.min(vw - tipW - edgeMargin, Math.round(left)));

    // Vertically centered on anchor, clamped inside viewport
    let top = Math.round(anchorRect.top + anchorRect.height * 0.5 - tipH * 0.5);
    top = Math.max(edgeMargin, Math.min(vh - tipH - edgeMargin, top));

    setCoords((prev) =>
      prev && prev.left === left && prev.top === top && prev.side === side
        ? prev
        : { left, top, side }
    );
  }, [tooltip]);

  if (!tooltip || !portalTarget) return null;

  return createPortal(
    <div
      key={tooltip.id}
      ref={tipRef}
      role="tooltip"
      aria-live="polite"
      style={{
        position: 'fixed',
        left: coords ? `${coords.left}px` : '-9999px',
        top: coords ? `${coords.top}px` : '-9999px',
        zIndex: 9950,
        pointerEvents: 'none',
        opacity: coords ? 1 : 0,
        transition: reducedMotion ? 'none' : 'opacity 95ms ease-out',
      }}
      className="st-type-label flex h-[30px] items-center rounded-[8px] border border-[#B83F59]/55 bg-[#FFE8E8] px-3 text-[12px] text-[#452637] shadow-[0_10px_26px_rgba(69,38,55,0.22)] whitespace-nowrap select-none"
    >
      {tooltip.label}
    </div>,
    portalTarget
  );
}
