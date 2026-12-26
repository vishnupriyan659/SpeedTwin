/**
 * SpeedTwin V11 — Phase 4: Production Service Worker Lifecycle & Update Manager
 *
 * - Registers `/sw.js` cleanly in production/preview builds
 * - Emits update-available notifications without forcing reload during an active journey
 * - Supports safe deferred activation once the active journey finishes
 */

export interface SwStatusSnapshot {
  supported: boolean;
  registered: boolean;
  controlling: boolean;
  updateAvailable: boolean;
  cacheVersion: string | null;
  error: string | null;
}

type SwListener = (snap: SwStatusSnapshot) => void;

let activeJourneyInProgress = false;
let waitingWorker: ServiceWorker | null = null;
const listeners = new Set<SwListener>();

let state: SwStatusSnapshot = {
  supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  registered: false,
  controlling: typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller),
  updateAvailable: false,
  cacheVersion: null,
  error: null,
};

function notify() {
  const copy = { ...state };
  listeners.forEach((fn) => {
    try {
      fn(copy);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function setActiveJourneyGuard(inProgress: boolean) {
  activeJourneyInProgress = Boolean(inProgress);
}

export function subscribeSwStatus(fn: SwListener): () => void {
  listeners.add(fn);
  fn({ ...state });
  return () => listeners.delete(fn);
}

export function getSwStatus(): SwStatusSnapshot {
  return { ...state };
}

export function applyPendingSwUpdate(): boolean {
  if (activeJourneyInProgress) {
    return false;
  }
  if (waitingWorker) {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    return true;
  }
  return false;
}

export async function registerSpeedTwinServiceWorker(): Promise<SwStatusSnapshot> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    state = { ...state, supported: false };
    notify();
    return { ...state };
  }

  // Keep Vite dev mode predictable; activate SW in production/preview or when explicitly enabled
  const shouldRegister = Boolean(import.meta.env?.PROD) || String(import.meta.env?.VITE_ENABLE_SW_DEV || '') === 'true';
  if (!shouldRegister) {
    state = { ...state, supported: true, registered: false, error: null };
    notify();
    return { ...state };
  }

  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    state.registered = true;
    state.controlling = Boolean(navigator.serviceWorker.controller);

    if (reg.waiting) {
      waitingWorker = reg.waiting;
      state.updateAvailable = true;
    }

    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          waitingWorker = installing;
          state.updateAvailable = true;
          notify();
        }
      });
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      state.controlling = Boolean(navigator.serviceWorker.controller);
      notify();
      // Never force reload during an active navigation journey!
      if (!activeJourneyInProgress && state.updateAvailable) {
        state.updateAvailable = false;
        window.location.reload();
      }
    });

    notify();
    return { ...state };
  } catch (err: any) {
    state = { ...state, error: err?.message || 'Service Worker registration failed.' };
    notify();
    return { ...state };
  }
}
