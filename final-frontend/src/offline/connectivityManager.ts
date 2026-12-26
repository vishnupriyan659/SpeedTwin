/**
 * SpeedTwin V11 — Phase 4: Reliable Network Connectivity Manager
 *
 * Does NOT rely solely on navigator.onLine. Combines browser events, bounded
 * /api/health checks, hysteresis, debouncing, bounded exponential backoff,
 * request cancellation, and battery-conscious visibility pausing.
 */

import { getApiBaseUrl } from '../services/speedtwinApiClient.js';

export type ConnectivityStatus =
  | 'ONLINE'
  | 'DEGRADED_CONNECTION'
  | 'OFFLINE'
  | 'RECONNECTING'
  | 'BACKEND_UNAVAILABLE'
  | 'PROVIDER_UNAVAILABLE'
  | 'OFFLINE_PACKAGE_READY'
  | 'OFFLINE_PACKAGE_EXPIRED';

export interface ConnectivitySnapshot {
  status: ConnectivityStatus;
  navigatorOnline: boolean;
  backendReachable: boolean;
  trafficProviderAvailable: boolean;
  hasValidOfflinePackage: boolean;
  hasExpiredOfflinePackage: boolean;
  lastSuccessfulContactAt: string | null;
  lastProbeLatencyMs: number | null;
  consecutiveFailures: number;
  nextRetryInMs: number | null;
  detail: string;
}

type Listener = (snapshot: ConnectivitySnapshot) => void;

export class ConnectivityManager {
  private listeners = new Set<Listener>();
  private state: ConnectivitySnapshot;
  private abortController: AbortController | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  private started = false;
  private baseBackoffMs = 4000;
  private maxBackoffMs = 60000;

  constructor() {
    const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.state = {
      status: navOnline ? 'ONLINE' : 'OFFLINE',
      navigatorOnline: navOnline,
      backendReachable: false,
      trafficProviderAvailable: false,
      hasValidOfflinePackage: false,
      hasExpiredOfflinePackage: false,
      lastSuccessfulContactAt: null,
      lastProbeLatencyMs: null,
      consecutiveFailures: 0,
      nextRetryInMs: null,
      detail: navOnline ? 'Awaiting initial backend health verification.' : 'Browser reports offline.',
    };
  }

  getSnapshot(): ConnectivitySnapshot {
    return { ...this.state };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  updatePackageAvailability(hasValid: boolean, hasExpired: boolean) {
    this.state.hasValidOfflinePackage = hasValid;
    this.state.hasExpiredOfflinePackage = hasExpired;
    this.recomputeStatus();
    this.emit();
  }

  start() {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    document.addEventListener('visibilitychange', this.handleVisibility);
    void this.probeHealth();
  }

  stop() {
    if (!this.started || typeof window === 'undefined') return;
    this.started = false;
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.abortController?.abort();
  }

  private handleOnline = () => {
    this.state.navigatorOnline = true;
    this.state.status = 'RECONNECTING';
    this.state.detail = 'Browser connectivity restored; verifying SpeedTwin backend...';
    this.emit();
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => void this.probeHealth(true), 450);
  };

  private handleOffline = () => {
    this.state.navigatorOnline = false;
    this.state.backendReachable = false;
    this.state.trafficProviderAvailable = false;
    this.abortController?.abort();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.state.nextRetryInMs = null;
    this.recomputeStatus('Internet connection unavailable. Active offline navigation uses saved packages only.');
    this.emit();
  };

  private handleVisibility = () => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void this.probeHealth();
    } else if (document.visibilityState === 'hidden' && this.retryTimer) {
      // Battery-conscious: pause retries while tab is backgrounded
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  };

  async probeHealth(force = false): Promise<ConnectivitySnapshot> {
    if (this.inFlight && !force) return this.getSnapshot();
    const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.state.navigatorOnline = navOnline;

    if (!navOnline) {
      this.state.backendReachable = false;
      this.recomputeStatus('Internet connection unavailable.');
      this.emit();
      return this.getSnapshot();
    }

    const baseUrl = getApiBaseUrl();
    const healthUrl = baseUrl ? `${baseUrl}/api/health` : '/api/health';

    this.inFlight = true;
    this.abortController?.abort();
    this.abortController = new AbortController();
    const timeout = setTimeout(() => this.abortController?.abort(), 4500);
    const t0 = performance.now();

    try {
      const resp = await fetch(healthUrl, {
        method: 'GET',
        cache: 'no-store',
        signal: this.abortController.signal,
        headers: { Accept: 'application/json' },
      });
      const latencyMs = Math.round(performance.now() - t0);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const json = await resp.json().catch(() => null);
      this.state.backendReachable = true;
      this.state.lastSuccessfulContactAt = new Date().toISOString();
      this.state.lastProbeLatencyMs = latencyMs;
      this.state.consecutiveFailures = 0;
      this.state.nextRetryInMs = null;
      this.state.trafficProviderAvailable = Boolean(json?.services?.tomtomConfigured);

      if (latencyMs > 2200) {
        this.state.status = 'DEGRADED_CONNECTION';
        this.state.detail = `High backend latency (${latencyMs} ms). Offline package readiness recommended.`;
      } else if (!this.state.trafficProviderAvailable) {
        this.state.status = 'PROVIDER_UNAVAILABLE';
        this.state.detail = 'SpeedTwin backend reachable, but live traffic provider is not configured.';
      } else {
        this.state.status = 'ONLINE';
        this.state.detail = `Connected to SpeedTwin backend (${latencyMs} ms).`;
      }
      this.emit();
    } catch (err: any) {
      this.state.backendReachable = false;
      this.state.consecutiveFailures += 1;
      const aborted = err?.name === 'AbortError';
      this.recomputeStatus(
        aborted
          ? 'Health probe timed out; backend currently unreachable.'
          : 'SpeedTwin backend unreachable (internet may be down or server offline).'
      );
      this.scheduleBoundedRetry();
      this.emit();
    } finally {
      clearTimeout(timeout);
      this.inFlight = false;
    }

    return this.getSnapshot();
  }

  private scheduleBoundedRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (!this.state.navigatorOnline) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    // Bounded exponential backoff (4s -> 8s -> 16s -> 32s -> max 60s)
    const exp = Math.min(4, Math.max(0, this.state.consecutiveFailures - 1));
    const delayMs = Math.min(this.maxBackoffMs, this.baseBackoffMs * Math.pow(2, exp));
    this.state.nextRetryInMs = delayMs;
    this.retryTimer = setTimeout(() => {
      void this.probeHealth();
    }, delayMs);
  }

  private recomputeStatus(detailOverride?: string) {
    if (!this.state.navigatorOnline) {
      if (this.state.hasValidOfflinePackage) {
        this.state.status = 'OFFLINE_PACKAGE_READY';
      } else if (this.state.hasExpiredOfflinePackage) {
        this.state.status = 'OFFLINE_PACKAGE_EXPIRED';
      } else {
        this.state.status = 'OFFLINE';
      }
      if (detailOverride) this.state.detail = detailOverride;
      return;
    }

    if (!this.state.backendReachable) {
      this.state.status = this.state.consecutiveFailures >= 2 ? 'BACKEND_UNAVAILABLE' : 'DEGRADED_CONNECTION';
      if (detailOverride) this.state.detail = detailOverride;
    }
  }

  private emit() {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // Isolate subscriber errors
      }
    }
  }
}

export const connectivityManager = new ConnectivityManager();
