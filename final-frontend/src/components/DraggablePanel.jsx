import React, { useState, useRef, useEffect, useCallback } from 'react';
import { emitPanelLayoutChange } from '../utils/mapSafeViewport.js';
import { hidePortalTooltip } from './PortalTooltip.jsx';

const SNAP_THRESHOLD = 20;
const DRAG_ACTIVATION_PX = 3;

// Shared stacking order manager across all Overview floating panels (keeps active/dragged panel on top,
// strictly below slide-over drawers & modals at z-50).
let activePanelOrder = ['nav', 'corridor', 'profile', 'toolbar'];
const stackListeners = new Set();

function promotePanel(panelId) {
  if (!panelId) return;
  const next = activePanelOrder.filter((id) => id !== panelId);
  next.push(panelId);
  activePanelOrder = next;
  stackListeners.forEach((fn) => fn());
}

function getPanelZIndex(panelId, baseZ = 31) {
  const idx = activePanelOrder.indexOf(panelId);
  if (idx < 0) return baseZ;
  return baseZ + idx;
}

function clampPosition(pos, bounds, panelSize) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const width = panelSize.width || 280;
  const height = panelSize.height || 64;

  const minX = bounds.minLeft ?? 12;
  const maxX = Math.max(minX, vw - width - (bounds.minRight ?? 12));
  const minY = bounds.minTop ?? 12;
  const maxY = Math.max(minY, vh - height - (bounds.minBottom ?? 12));

  return {
    x: Math.round(Math.min(maxX, Math.max(minX, pos.x))),
    y: Math.round(Math.min(maxY, Math.max(minY, pos.y))),
  };
}

function snapPosition(pos, bounds, panelSize) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const width = panelSize.width || 280;
  const height = panelSize.height || 64;

  const minX = bounds.minLeft ?? 12;
  const maxX = Math.max(minX, vw - width - (bounds.minRight ?? 12));
  const centerX = Math.round((vw - width) / 2);
  const minY = bounds.minTop ?? 12;
  const maxY = Math.max(minY, vh - height - (bounds.minBottom ?? 12));
  const centerY = Math.round((vh - height) / 2);

  let { x, y } = clampPosition(pos, bounds, panelSize);

  if (Math.abs(x - minX) <= SNAP_THRESHOLD) x = minX;
  else if (Math.abs(x - maxX) <= SNAP_THRESHOLD) x = maxX;
  else if (bounds.snapCenterX && Math.abs(x - centerX) <= SNAP_THRESHOLD) x = centerX;

  if (Math.abs(y - minY) <= SNAP_THRESHOLD) y = minY;
  else if (Math.abs(y - maxY) <= SNAP_THRESHOLD) y = maxY;
  else if (bounds.snapCenterY && Math.abs(y - centerY) <= SNAP_THRESHOLD) y = centerY;

  return { x: Math.round(x), y: Math.round(y) };
}

function readStoredPosition(storageKey) {
  if (!storageKey || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.x === 'number' &&
      Number.isFinite(parsed.x) &&
      typeof parsed?.y === 'number' &&
      Number.isFinite(parsed.y)
    ) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeStoredPosition(storageKey, pos) {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(pos));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Independent Pointer-Events Draggable Panel
 *
 * - Direct zero-latency pointer tracking via `setPointerCapture` + direct GPU `translate3d`
 * - Strict 3px movement threshold + post-drag click suppression so buttons never misfire
 * - Never triggers on interactive children (buttons, links, inputs, text fields)
 * - Stops pointer/wheel propagation so the MapLibre canvas underneath never moves
 * - Brings dragged/focused panel cleanly above sibling floating panels
 * - Magnetic edge snapping, localStorage persistence, viewport resize clamping
 * - Double-click grip handle or press Home to reset; arrow keys move with keyboard
 * - Exposes `data-st-floating-panel={panelId}` for dynamic map safe-viewport calculation
 */
export default function DraggablePanel({
  panelId = 'panel',
  storageKey,
  getDefaultPosition,
  bounds = { minLeft: 12, minRight: 12, minTop: 12, minBottom: 12, snapCenterX: false },
  className = '',
  baseZIndex = 31,
  ariaLabel = 'Movable panel',
  children,
}) {
  const panelRef = useRef(null);
  const dragStateRef = useRef(null);
  const dragVelocityRef = useRef({ vx: 0, vy: 0 });
  const suppressClickUntilRef = useRef(0);
  const snapTimerRef = useRef(null);
  const lastMeasuredSizeRef = useRef({ width: 0, height: 0 });
  const resizeEmitTimerRef = useRef(null);

  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const defaultFnRef = useRef(getDefaultPosition);
  defaultFnRef.current = getDefaultPosition;

  const [isDragging, setIsDragging] = useState(false);
  const [snapping, setSnapping] = useState(false);
  const [zIndex, setZIndex] = useState(() => getPanelZIndex(panelId, baseZIndex));
  const [position, setPosition] = useState(() => {
    const stored = readStoredPosition(storageKey);
    if (stored) return stored;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    if (typeof getDefaultPosition === 'function') {
      return getDefaultPosition(vw, vh, { width: 320, height: 180 });
    }
    return { x: 84, y: 74 };
  });

  const positionRef = useRef(position);
  positionRef.current = position;

  // Sync stacking order across sibling floating panels
  useEffect(() => {
    const syncZ = () => setZIndex(getPanelZIndex(panelId, baseZIndex));
    stackListeners.add(syncZ);
    syncZ();
    return () => {
      stackListeners.delete(syncZ);
    };
  }, [panelId, baseZIndex]);

  const applyDomTransform = useCallback((pos) => {
    if (panelRef.current) {
      panelRef.current.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
    }
  }, []);

  const reclampToViewport = useCallback(() => {
    if (dragStateRef.current) return;
    const el = panelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const size = { width: rect.width, height: rect.height };
    setPosition((prev) => {
      const next = clampPosition(prev, boundsRef.current, size);
      if (next.x === prev.x && next.y === prev.y) return prev;
      positionRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    const el = panelRef.current;
    if (!el || typeof window === 'undefined') return undefined;

    const stored = readStoredPosition(storageKey);
    const rect = el.getBoundingClientRect();
    const size = { width: rect.width, height: rect.height };

    if (size.width > 0 && size.height > 0) {
      if (!stored && typeof defaultFnRef.current === 'function') {
        const computed = defaultFnRef.current(window.innerWidth, window.innerHeight, size);
        const clamped = clampPosition(computed, boundsRef.current, size);
        setPosition((prev) => {
          if (clamped.x === prev.x && clamped.y === prev.y) return prev;
          positionRef.current = clamped;
          return clamped;
        });
      } else {
        setPosition((prev) => {
          const clamped = clampPosition(prev, boundsRef.current, size);
          if (clamped.x === prev.x && clamped.y === prev.y) return prev;
          positionRef.current = clamped;
          return clamped;
        });
      }
    }

    const onResize = () => reclampToViewport();
    window.addEventListener('resize', onResize);

    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        reclampToViewport();
        const r = el.getBoundingClientRect();
        const prev = lastMeasuredSizeRef.current;
        if (Math.abs(r.width - prev.width) > 6 || Math.abs(r.height - prev.height) > 6) {
          lastMeasuredSizeRef.current = { width: r.width, height: r.height };
          if (resizeEmitTimerRef.current) clearTimeout(resizeEmitTimerRef.current);
          resizeEmitTimerRef.current = setTimeout(() => {
            emitPanelLayoutChange({ reason: 'resize', panelId });
          }, 140);
        }
      });
      ro.observe(el);
    }

    return () => {
      window.removeEventListener('resize', onResize);
      if (ro) ro.disconnect();
      if (resizeEmitTimerRef.current) clearTimeout(resizeEmitTimerRef.current);
    };
  }, [panelId, storageKey, reclampToViewport]);

  const resetPosition = useCallback(() => {
    const el = panelRef.current;
    const rect = el?.getBoundingClientRect() || { width: 320, height: 180 };
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const fallback =
      typeof defaultFnRef.current === 'function'
        ? defaultFnRef.current(vw, vh, { width: rect.width, height: rect.height })
        : { x: 84, y: 74 };
    const clamped = clampPosition(fallback, boundsRef.current, {
      width: rect.width,
      height: rect.height,
    });
    promotePanel(panelId);
    setSnapping(true);
    positionRef.current = clamped;
    setPosition(clamped);
    writeStoredPosition(storageKey, clamped);
    if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    snapTimerRef.current = setTimeout(() => {
      setSnapping(false);
      emitPanelLayoutChange({ reason: 'reset', panelId });
    }, 210);
  }, [panelId, storageKey]);

  const handleDragPointerDown = useCallback(
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (
        e.target?.closest?.(
          'button, a, input, select, textarea, [role="tab"], [role="option"], [data-no-drag="true"]'
        )
      ) {
        return;
      }

      e.stopPropagation();
      e.preventDefault();

      const el = panelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();

      promotePanel(panelId);
      hidePortalTooltip();

      // Anchor exact rendered coordinates so there is ZERO jump when dragging starts
      const originX = Math.round(rect.left);
      const originY = Math.round(rect.top);
      positionRef.current = { x: originX, y: originY };

      dragStateRef.current = {
        pointerId: e.pointerId,
        handleEl: e.currentTarget,
        startX: e.clientX,
        startY: e.clientY,
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        originX,
        originY,
        width: rect.width,
        height: rect.height,
        hasMoved: false,
      };
      dragVelocityRef.current = { vx: 0, vy: 0 };

      setSnapping(false);
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture failure on unsupported environments
      }
    },
    [panelId]
  );

  const handleDragPointerMove = useCallback(
    (e) => {
      const state = dragStateRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      e.stopPropagation();

      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;

      if (!state.hasMoved) {
        if (Math.hypot(dx, dy) < DRAG_ACTIVATION_PX) return;
        state.hasMoved = true;
        setIsDragging(true);
        document.documentElement.classList.add('st-panel-dragging');
      }

      const stepVx = e.clientX - state.lastClientX;
      const stepVy = e.clientY - state.lastClientY;
      state.lastClientX = e.clientX;
      state.lastClientY = e.clientY;
      dragVelocityRef.current.vx = dragVelocityRef.current.vx * 0.55 + stepVx * 0.45;
      dragVelocityRef.current.vy = dragVelocityRef.current.vy * 0.55 + stepVy * 0.45;

      const next = clampPosition(
        { x: state.originX + dx, y: state.originY + dy },
        boundsRef.current,
        { width: state.width, height: state.height }
      );
      positionRef.current = next;
      // Direct GPU transform mutation during pointermove guarantees zero lag
      applyDomTransform(next);
    },
    [applyDomTransform]
  );

  const finishDrag = useCallback(
    (e) => {
      const state = dragStateRef.current;
      if (!state || (e && state.pointerId !== e.pointerId)) return;
      dragStateRef.current = null;

      try {
        state.handleEl?.releasePointerCapture?.(state.pointerId);
      } catch {
        // Ignore
      }

      document.documentElement.classList.remove('st-panel-dragging');
      dragVelocityRef.current = { vx: 0, vy: 0 };

      if (!state.hasMoved) {
        setIsDragging(false);
        return;
      }

      e?.stopPropagation?.();
      suppressClickUntilRef.current = performance.now() + 90;
      setIsDragging(false);

      const snapped = snapPosition(positionRef.current, boundsRef.current, {
        width: state.width,
        height: state.height,
      });
      positionRef.current = snapped;
      setSnapping(true);
      setPosition(snapped);
      applyDomTransform(snapped);
      writeStoredPosition(storageKey, snapped);

      if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
      snapTimerRef.current = setTimeout(() => {
        setSnapping(false);
        emitPanelLayoutChange({ reason: 'dragEnd', panelId });
      }, 200);
    },
    [applyDomTransform, panelId, storageKey]
  );

  useEffect(() => {
    return () => {
      document.documentElement.classList.remove('st-panel-dragging');
      if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    };
  }, []);

  const handleDragKeyDown = useCallback(
    (e) => {
      const step = e.shiftKey ? 64 : 24;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else if (e.key === 'Home') {
        e.preventDefault();
        resetPosition();
        return;
      } else {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      promotePanel(panelId);
      hidePortalTooltip();
      const el = panelRef.current;
      const rect = el?.getBoundingClientRect() || { width: 320, height: 180 };
      const next = clampPosition(
        { x: positionRef.current.x + dx, y: positionRef.current.y + dy },
        boundsRef.current,
        { width: rect.width, height: rect.height }
      );
      positionRef.current = next;
      setPosition(next);
      writeStoredPosition(storageKey, next);
      emitPanelLayoutChange({ reason: 'dragEnd', panelId });
    },
    [panelId, resetPosition, storageKey]
  );

  const handleClickCapture = useCallback((e) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  const dragHandleProps = {
    'data-panel-drag-handle': 'true',
    role: 'group',
    tabIndex: 0,
    'aria-label': `${ariaLabel}. Drag to reposition, double-click to reset, or use arrow keys.`,
    onPointerDown: handleDragPointerDown,
    onPointerMove: handleDragPointerMove,
    onPointerUp: finishDrag,
    onPointerCancel: finishDrag,
    onLostPointerCapture: finishDrag,
    onKeyDown: handleDragKeyDown,
    onDoubleClick: (e) => {
      if (
        e.target?.closest?.(
          'button, a, input, select, textarea, [role="tab"], [data-no-drag="true"]'
        )
      ) {
        return;
      }
      e.stopPropagation();
      resetPosition();
    },
    style: { touchAction: 'none' },
  };

  return (
    <div
      ref={panelRef}
      data-st-floating-panel={panelId}
      role="region"
      aria-label={ariaLabel}
      onPointerDownCapture={() => promotePanel(panelId)}
      onClickCapture={handleClickCapture}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        zIndex,
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
        transition: snapping ? 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)' : 'none',
        willChange: isDragging ? 'transform' : 'auto',
      }}
      className={`${isDragging ? 'select-none' : ''} ${className}`}
    >
      {typeof children === 'function'
        ? children({ dragHandleProps, isDragging, resetPosition, dragVelocityRef })
        : children}
    </div>
  );
}
