import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as turf from '@turf/turf';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Download,
  HardDrive,
  Languages,
  Navigation,
  Play,
  Pause,
  Radio,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  UploadCloud,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { connectivityManager, ConnectivitySnapshot } from '../connectivityManager';
import {
  OfflineFieldObservationRecord,
  OfflinePackageMetadataRecord,
  OfflineStorageEstimate,
  SyncHistoryRecord,
  estimateBrowserStorage,
} from '../indexedDbManager';
import {
  DownloadProgress,
  RURAL_OFFLINE_CORRIDOR_PRESETS,
  downloadOfflineJourneyPackage,
  estimateCorridorPackageSize,
  getSavedPackagesWithFreshness,
  openSavedJourneyPackage,
  removeSavedJourneyPackage,
} from '../offlinePackageManager';
import {
  OfflineMatchResult,
  matchOfflineGpsToPackage,
  startBrowserOfflineGpsWatch,
} from '../offlineMapMatchingEngine';
import {
  OfflineGuidanceOutput,
  evaluateOfflinePredictiveGuidance,
} from '../offlineWarningEngine';
import {
  GuidanceLanguage,
  inspectOfflineVoiceAvailability,
  setVoiceGuidanceMuted,
  speakOfflineGuidance,
} from '../offlineVoiceGuidance';
import {
  SyncExecutionResult,
  captureOfflineFieldObservation,
  getUserOfflineObservations,
  getUserSyncHistory,
  removeUserOfflineObservation,
  syncPendingOfflineObservations,
} from '../offlineSyncManager';
import { setActiveJourneyGuard, subscribeSwStatus, applyPendingSwUpdate, SwStatusSnapshot } from '../swRegistration';
import { evaluatePackageFreshness } from '../freshnessPolicy';
import { OfflineRouteCanvasFallback } from './OfflineRouteCanvasFallback';
import { useAppStore } from '../../store/useAppStore.js';

interface Props {
  activeRouteId?: string | null;
  onClose?: () => void;
}

export const OfflineRuralNavPanel: React.FC<Props> = ({ activeRouteId = null, onClose }) => {
  const authUser = useAppStore((s: any) => s.auth?.user || null);
  const ownerUserId = authUser?.id || authUser?.email || 'anonymous-device';

  const [conn, setConn] = useState<ConnectivitySnapshot>(() => connectivityManager.getSnapshot());
  const [swStatus, setSwStatus] = useState<SwStatusSnapshot>(() => ({
    supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    registered: false,
    controlling: false,
    updateAvailable: false,
    cacheVersion: null,
    error: null,
  }));
  const [storageEst, setStorageEst] = useState<OfflineStorageEstimate | null>(null);

  // Package download & saved list state
  const [selectedPresetSlug, setSelectedPresetSlug] = useState<string>(RURAL_OFFLINE_CORRIDOR_PRESETS[0].slug);
  const [sizeEstimate, setSizeEstimate] = useState<{ estimatedSizeKb: number; segmentsCount: number; hazardsCount: number } | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const [savedPackages, setSavedPackages] = useState<Array<OfflinePackageMetadataRecord & { freshness: ReturnType<typeof evaluatePackageFreshness> }>>([]);

  // Active offline navigation session state
  const [loadedPackage, setLoadedPackage] = useState<Record<string, any> | null>(null);
  const [loadedIntegrity, setLoadedIntegrity] = useState<{ verified: boolean; corrupted: boolean; reason: string } | null>(null);
  const [navMode, setNavMode] = useState<'IDLE' | 'LIVE_GPS' | 'SIMULATED_DEMO'>('IDLE');
  const [simPlaying, setSimPlaying] = useState(false);
  const [simStepIndex, setSimStepIndex] = useState(0);
  const [matchResult, setMatchResult] = useState<OfflineMatchResult | null>(null);
  const [guidance, setGuidance] = useState<OfflineGuidanceOutput | null>(null);
  const [language, setLanguage] = useState<GuidanceLanguage>('ta-IN');
  const [muted, setMuted] = useState(false);
  const lifecycleRef = useRef<Record<string, { lastEmittedMs: number; lastDistanceAheadM: number; state: string }>>({});
  const prevMatchRef = useRef<OfflineMatchResult | null>(null);
  const gpsWatchStopRef = useRef<(() => void) | null>(null);

  // Offline field observation queue & sync state
  const [observations, setObservations] = useState<OfflineFieldObservationRecord[]>([]);
  const [syncHistory, setSyncHistory] = useState<SyncHistoryRecord[]>([]);
  const [obsType, setObsType] = useState('ROAD_SIGN_INSPECTION');
  const [obsValue, setObsValue] = useState('40');
  const [obsUnit, setObsUnit] = useState('km/h');
  const [obsNotes, setObsNotes] = useState('Offline rural inspection note');
  const [obsConsent, setObsConsent] = useState(false);
  const [obsIsDemo, setObsIsDemo] = useState(true);
  const [syncResult, setSyncResult] = useState<SyncExecutionResult | null>(null);
  const [obsError, setObsError] = useState<string | null>(null);

  const isOffline = !conn.navigatorOnline || conn.status === 'OFFLINE' || conn.status === 'OFFLINE_PACKAGE_READY' || conn.status === 'OFFLINE_PACKAGE_EXPIRED';

  const voiceAvailability = useMemo(() => inspectOfflineVoiceAvailability(language), [language]);

  const refreshLocalState = useCallback(async () => {
    const [pkgs, obs, hist, est] = await Promise.all([
      getSavedPackagesWithFreshness(ownerUserId, isOffline),
      getUserOfflineObservations(ownerUserId),
      getUserSyncHistory(ownerUserId),
      estimateBrowserStorage(),
    ]);
    setSavedPackages(pkgs);
    setObservations(obs);
    setSyncHistory(hist);
    setStorageEst(est);
    const hasValid = pkgs.some((p) => p.downloadState === 'READY' && !p.freshness.expired);
    const hasExpired = pkgs.some((p) => p.freshness.expired);
    connectivityManager.updatePackageAvailability(hasValid, hasExpired);
  }, [ownerUserId, isOffline]);

  useEffect(() => {
    connectivityManager.start();
    const unsubConn = connectivityManager.subscribe(setConn);
    const unsubSw = subscribeSwStatus(setSwStatus);
    void refreshLocalState();
    return () => {
      unsubConn();
      unsubSw();
    };
  }, [refreshLocalState]);

  // Estimate size whenever preset changes while online
  useEffect(() => {
    let active = true;
    void estimateCorridorPackageSize(selectedPresetSlug).then((est) => {
      if (active) setSizeEstimate(est);
    });
    return () => {
      active = false;
    };
  }, [selectedPresetSlug]);

  // Auto foreground sync when browser transitions back online and pending observations exist
  const prevOnlineRef = useRef(conn.navigatorOnline);
  useEffect(() => {
    if (!prevOnlineRef.current && conn.navigatorOnline && conn.backendReachable) {
      const pendingCount = observations.filter((o) => o.syncStatus === 'PENDING_SYNC' || o.syncStatus === 'SYNC_FAILED').length;
      if (pendingCount > 0) {
        void syncPendingOfflineObservations({ ownerUserId }).then((res) => {
          setSyncResult(res);
          void refreshLocalState();
        });
      }
    }
    prevOnlineRef.current = conn.navigatorOnline;
  }, [conn.navigatorOnline, conn.backendReachable, observations, ownerUserId, refreshLocalState]);

  useEffect(() => {
    setActiveJourneyGuard(navMode !== 'IDLE');
    return () => setActiveJourneyGuard(false);
  }, [navMode]);

  const handleDownloadPreset = async (slugOverride?: string) => {
    const slug = slugOverride || selectedPresetSlug;
    downloadAbortRef.current?.abort();
    const ctrl = new AbortController();
    downloadAbortRef.current = ctrl;
    try {
      const meta = await downloadOfflineJourneyPackage({
        corridorSlugOrCode: slug,
        ownerUserId,
        signal: ctrl.signal,
        onProgress: setDownloadProgress,
      });
      await refreshLocalState();
      const loaded = await openSavedJourneyPackage(meta.packageId);
      setLoadedPackage(loaded.pkg);
      setLoadedIntegrity(loaded.integrity);
    } catch {
      // Progress banner already displays cancellation or error
    }
  };

  const handleDownloadActiveRoute = async () => {
    if (!activeRouteId) return;
    downloadAbortRef.current?.abort();
    const ctrl = new AbortController();
    downloadAbortRef.current = ctrl;
    try {
      const meta = await downloadOfflineJourneyPackage({
        routeId: activeRouteId,
        ownerUserId,
        signal: ctrl.signal,
        onProgress: setDownloadProgress,
      });
      await refreshLocalState();
      const loaded = await openSavedJourneyPackage(meta.packageId);
      setLoadedPackage(loaded.pkg);
      setLoadedIntegrity(loaded.integrity);
    } catch {
      // Handled via progress state
    }
  };

  const handleCancelDownload = () => {
    downloadAbortRef.current?.abort();
  };

  const handleLoadSavedPackage = async (packageId: string) => {
    stopNavigation();
    const loaded = await openSavedJourneyPackage(packageId);
    setLoadedPackage(loaded.pkg);
    setLoadedIntegrity(loaded.integrity);
  };

  const handleDeletePackage = async (packageId: string) => {
    try {
      await removeSavedJourneyPackage(packageId, navMode !== 'IDLE' ? loadedPackage?.packageId || null : null);
      if (loadedPackage?.packageId === packageId) {
        setLoadedPackage(null);
        setLoadedIntegrity(null);
      }
      await refreshLocalState();
    } catch (err: any) {
      setObsError(err?.message || 'Unable to delete saved journey.');
    }
  };

  const processLocalFix = useCallback(
    (fix: Parameters<typeof matchOfflineGpsToPackage>[0]) => {
      if (!loadedPackage) return;
      const m = matchOfflineGpsToPackage(fix, loadedPackage, prevMatchRef.current);
      prevMatchRef.current = m;
      setMatchResult(m);

      const g = evaluateOfflinePredictiveGuidance(m, loadedPackage, lifecycleRef.current, fix.nowMs ?? Date.now());
      lifecycleRef.current = g.updatedLifecycle;
      setGuidance(g);

      if (g.activeAlerts.length > 0) {
        const top = g.activeAlerts[0];
        speakOfflineGuidance({
          alertId: top.alertId,
          englishText: top.englishText,
          tamilText: top.tamilText,
          preferredLang: language,
          priority: top.priority,
          isOffline,
          nowMs: fix.nowMs ?? Date.now(),
        });
      }
    },
    [loadedPackage, language, isOffline]
  );

  const stopNavigation = useCallback(() => {
    gpsWatchStopRef.current?.();
    gpsWatchStopRef.current = null;
    setSimPlaying(false);
    setNavMode('IDLE');
    setSimStepIndex(0);
    prevMatchRef.current = null;
    lifecycleRef.current = {};
    setMatchResult(null);
    setGuidance(null);
  }, []);

  const startLiveGpsOffline = () => {
    if (!loadedPackage || loadedIntegrity?.corrupted) return;
    stopNavigation();
    setNavMode('LIVE_GPS');
    const watcher = startBrowserOfflineGpsWatch((fix) => {
      processLocalFix(fix);
    });
    gpsWatchStopRef.current = watcher.stop;
  };

  const stepSimulatedAlongSavedRoute = useCallback(
    (nextStep: number, offRouteDeviation = false) => {
      if (!loadedPackage?.geometry?.coordinates?.length) return;
      const line = turf.lineString(loadedPackage.geometry.coordinates);
      const totalKm = Math.max(0.5, turf.length(line, { units: 'kilometers' }));
      const totalSteps = 25;
      const clampedStep = Math.min(totalSteps, Math.max(0, nextStep));
      const distKm = offRouteDeviation
        ? (Math.min(totalSteps, Math.max(0, nextStep - 1)) / totalSteps) * totalKm
        : (clampedStep / totalSteps) * totalKm;
      const pt = turf.along(line, distKm, { units: 'kilometers' }).geometry.coordinates;
      // Plausible wrong turn: ~155 m perpendicular off-route over 12 s (~46 km/h, does not trip >180 km/h jump guard)
      const lat = offRouteDeviation ? pt[1] + 0.0014 : pt[1];
      const lng = pt[0];
      const dtMs = offRouteDeviation ? 12000 : 6000;
      const baseTs = prevMatchRef.current?.timestampMs
        ? prevMatchRef.current.timestampMs + dtMs
        : Date.now();

      processLocalFix({
        latitude: lat,
        longitude: lng,
        accuracyMetres: 8,
        deviceSpeedKmh: 54,
        timestampMs: baseTs,
        nowMs: baseTs,
      });
      setSimStepIndex(clampedStep);
      if (clampedStep >= totalSteps) {
        setSimPlaying(false);
      }
    },
    [loadedPackage, processLocalFix]
  );

  const startSimulatedDemo = () => {
    if (!loadedPackage || loadedIntegrity?.corrupted) return;
    stopNavigation();
    setNavMode('SIMULATED_DEMO');
    setSimPlaying(false);
    stepSimulatedAlongSavedRoute(1, false);
  };

  useEffect(() => {
    if (navMode !== 'SIMULATED_DEMO' || !simPlaying) return undefined;
    const timer = setInterval(() => {
      setSimStepIndex((prev) => {
        const next = prev + 1;
        stepSimulatedAlongSavedRoute(next, false);
        return next;
      });
    }, 900);
    return () => clearInterval(timer);
  }, [navMode, simPlaying, stepSimulatedAlongSavedRoute]);

  const handleCaptureObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    setObsError(null);
    try {
      const coord = matchResult?.snappedCoordinate || loadedPackage?.geometry?.coordinates?.[0] || [79.52, 11.93];
      await captureOfflineFieldObservation({
        ownerUserId,
        corridorCode: loadedPackage?.routeId?.includes('sh-58') ? 'SH-58' : 'NH-332',
        stableSegmentCode: matchResult?.matchedSegmentCode || loadedPackage?.safetySegments?.[0]?.segmentCode || 'NH332-001',
        domain: obsType === 'ROAD_LIGHTING_EVIDENCE' ? 'NIGHT_SIGHT' : 'SIGN_AUDIT',
        observationType: obsType,
        latitude: coord[1],
        longitude: coord[0],
        gpsAccuracyMetres: 8,
        measurementValue: obsValue,
        measurementUnit: obsUnit,
        notes: obsNotes,
        consentGranted: obsConsent,
        isSimulatedDemo: obsIsDemo || navMode === 'SIMULATED_DEMO',
      });
      await refreshLocalState();
    } catch (err: any) {
      setObsError(err?.message || 'Failed to save offline observation.');
    }
  };

  const handleManualSync = async () => {
    const res = await syncPendingOfflineObservations({ ownerUserId });
    setSyncResult(res);
    await refreshLocalState();
  };

  const pendingObsCount = observations.filter((o) => o.syncStatus === 'PENDING_SYNC' || o.syncStatus === 'SYNC_FAILED').length;
  const loadedFreshness = loadedPackage
    ? evaluatePackageFreshness(loadedPackage, { isOffline, isActiveJourney: navMode !== 'IDLE' })
    : null;

  return (
    <div
      data-testid="offline-rural-nav-panel"
      className="mx-auto flex w-full max-w-6xl flex-col gap-5 rounded-2xl border border-[#5DF2BC]/25 bg-[#031B23] p-5 text-[#F5FAFA] shadow-2xl"
    >
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#5DF2BC]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#5DF2BC]">
              V11 Phase 4 — Offline-First Rural Navigation
            </span>
            <span
              data-testid="offline-connectivity-badge"
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isOffline
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
              }`}
            >
              {isOffline ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
              {conn.status}
            </span>
            {swStatus.registered && (
              <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-[11px] text-sky-200">
                PWA Shell Cached
              </span>
            )}
          </div>
          <h2 className="mt-1.5 text-lg font-bold tracking-tight">
            Offline Rural Safety Packages, Local Hazard Guidance & Field Sync
          </h2>
          <p className="text-xs text-[#A9C9C5]">{conn.detail}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {swStatus.updateAvailable && (
            <button
              type="button"
              onClick={() => applyPendingSwUpdate()}
              disabled={navMode !== 'IDLE'}
              className="rounded-lg border border-[#5DF2BC]/40 bg-[#5DF2BC]/15 px-3 py-1.5 text-xs font-semibold text-[#5DF2BC] disabled:opacity-40"
            >
              {navMode !== 'IDLE' ? 'Update Deferred (Active Journey)' : 'Apply App Update'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void connectivityManager.probeHealth(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Check Connection
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium hover:bg-white/10"
            >
              Close
            </button>
          )}
        </div>
      </div>

      {/* Permanent Simulated Mode Disclosure Banner */}
      {navMode === 'SIMULATED_DEMO' && (
        <div
          data-testid="simulated-journey-banner"
          className="flex items-center justify-between gap-3 rounded-xl border border-violet-400/50 bg-violet-500/20 px-4 py-2.5 text-xs font-semibold text-violet-100"
        >
          <span className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-violet-300" />
            SIMULATED JOURNEY — Deterministic GPS playback along saved ODbL 1.0 road geometry (NOT physical smartphone GPS; excluded from empirical validation)
          </span>
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN: Package Download + Saved Journeys + Storage */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Download New Journey */}
          <section className="rounded-xl border border-white/10 bg-[#062430] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#5DF2BC]">1. Download Rural Journey Package</h3>
              {storageEst?.supported && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#9AC0BC]">
                  <HardDrive className="h-3.5 w-3.5" />
                  {storageEst.usagePct ?? 0}% used
                </span>
              )}
            </div>

            <div className="mt-3 flex flex-col gap-2.5">
              <label className="text-xs text-[#BDD9D6]">
                Select Permitted Rural Corridor (OSM ODbL 1.0)
                <select
                  data-testid="offline-corridor-select"
                  value={selectedPresetSlug}
                  onChange={(e) => setSelectedPresetSlug(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#031B23] px-3 py-2 text-xs text-white"
                >
                  {RURAL_OFFLINE_CORRIDOR_PRESETS.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              {sizeEstimate && (
                <div className="rounded-lg border border-white/10 bg-[#031B23]/70 px-3 py-2 text-[11px] text-[#B8D7D4]">
                  Estimated download: <strong>{sizeEstimate.estimatedSizeKb} KB</strong> · {sizeEstimate.segmentsCount}{' '}
                  segments · {sizeEstimate.hazardsCount} mapped hazards (excludes prohibited third-party live traffic & tiles).
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="download-offline-journey-btn"
                  onClick={() => void handleDownloadPreset()}
                  disabled={downloadProgress?.phase === 'DOWNLOADING' || isOffline}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#5DF2BC] px-3 py-2 text-xs font-bold text-[#031B23] hover:bg-[#49DBA7] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Journey
                </button>
                {activeRouteId && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadActiveRoute()}
                    disabled={isOffline}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#5DF2BC]/40 bg-[#5DF2BC]/10 px-3 py-2 text-xs font-semibold text-[#5DF2BC] disabled:opacity-40"
                  >
                    Save Active Route
                  </button>
                )}
                {downloadProgress?.phase === 'DOWNLOADING' && (
                  <button
                    type="button"
                    onClick={handleCancelDownload}
                    className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200"
                  >
                    Cancel
                  </button>
                )}
              </div>

              {downloadProgress && (
                <div data-testid="offline-download-progress" className="rounded-lg border border-white/10 bg-[#031B23] p-2.5 text-xs">
                  <div className="flex justify-between text-[11px]">
                    <span>{downloadProgress.message}</span>
                    <span className="font-mono text-[#5DF2BC]">{downloadProgress.percent}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-[#5DF2BC] transition-all"
                      style={{ width: `${downloadProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Saved Journeys List */}
          <section className="rounded-xl border border-white/10 bg-[#062430] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#5DF2BC]">
                2. Saved Offline Journeys ({savedPackages.length})
              </h3>
              <span className="text-[11px] text-[#9CC2BD]">IndexedDB · SHA-256 Verified</span>
            </div>

            {savedPackages.length === 0 ? (
              <p className="mt-3 text-xs text-[#9CC2BD]">
                No offline journeys saved on this device yet. Download NH-332 or SH-58 while online.
              </p>
            ) : (
              <div className="mt-3 flex flex-col gap-2.5" data-testid="saved-offline-packages-list">
                {savedPackages.map((item) => {
                  const isLoaded = loadedPackage?.packageId === item.packageId;
                  return (
                    <div
                      key={item.packageId}
                      data-testid={`saved-package-${item.packageId}`}
                      className={`rounded-lg border p-3 text-xs ${
                        isLoaded ? 'border-[#5DF2BC]/60 bg-[#093242]' : 'border-white/10 bg-[#031B23]/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-white">
                            {item.originLabel} → {item.destinationLabel}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#A9C9C5]">
                            {item.totalDistanceKm} km · {item.segmentsCount} segs · {item.hazardsCount} hazards ·{' '}
                            {Math.max(1, Math.round(item.sizeBytes / 1024))} KB
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#84ADA9]">
                            Updated: {new Date(item.downloadedAt).toLocaleString()} · SHA-256: {item.integrityChecksum.slice(0, 10)}…
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            item.downloadState === 'CORRUPTED'
                              ? 'bg-rose-500/20 text-rose-300'
                              : item.freshness.expired
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {item.downloadState === 'CORRUPTED'
                            ? 'CORRUPTED'
                            : item.freshness.expired
                              ? 'EXPIRED'
                              : 'OFFLINE READY'}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          data-testid="open-saved-package-btn"
                          onClick={() => void handleLoadSavedPackage(item.packageId)}
                          className="rounded-md bg-[#5DF2BC]/20 px-2.5 py-1 text-[11px] font-semibold text-[#5DF2BC] hover:bg-[#5DF2BC]/30"
                        >
                          {isLoaded ? 'Loaded' : 'Open Saved Journey'}
                        </button>
                        {!isOffline && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadPreset(item.routeId.replace('corridor-offline-', ''))}
                            className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] text-white/85 hover:bg-white/10"
                          >
                            Refresh
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="delete-saved-package-btn"
                          onClick={() => void handleDeletePackage(item.packageId)}
                          className="ml-auto inline-flex items-center gap-1 rounded-md border border-rose-400/30 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {storageEst?.warning && (
              <p className="mt-3 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                {storageEst.warning}
              </p>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Offline Vector Navigation + Speed Intelligence + Hazards + Field Queue */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* Active Offline Navigation Runner */}
          <section className="rounded-xl border border-white/10 bg-[#062430] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#5DF2BC]">3. Offline Route Execution & Local Hazard Guidance</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="toggle-language-btn"
                  onClick={() => setLanguage((l) => (l === 'ta-IN' ? 'en-IN' : 'ta-IN'))}
                  className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#031B23] px-2.5 py-1 text-[11px]"
                >
                  <Languages className="h-3.5 w-3.5 text-[#5DF2BC]" />
                  {language === 'ta-IN' ? 'தமிழ் (ta-IN)' : 'English (en-IN)'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !muted;
                    setMuted(next);
                    setVoiceGuidanceMuted(next);
                  }}
                  className="rounded-md border border-white/15 bg-[#031B23] p-1.5 text-white/85"
                  title={muted ? 'Unmute audio' : 'Mute audio'}
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5 text-rose-300" /> : <Volume2 className="h-3.5 w-3.5 text-[#5DF2BC]" />}
                </button>
              </div>
            </div>

            {loadedIntegrity && (
              <div
                className={`mt-2 flex items-center gap-2 rounded-lg px-3 py-1.5 text-[11px] ${
                  loadedIntegrity.verified
                    ? 'bg-emerald-500/15 text-emerald-200'
                    : 'bg-rose-500/20 text-rose-200'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>{loadedIntegrity.reason}</span>
              </div>
            )}

            {loadedFreshness?.warningBanner && (
              <div className="mt-2 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[11px] text-amber-200">
                {loadedFreshness.warningBanner}
              </div>
            )}

            {/* Offline Vector Route Fallback */}
            <div className="mt-3">
              <OfflineRouteCanvasFallback
                geometryCoordinates={loadedPackage?.geometry?.coordinates || []}
                hazards={loadedPackage?.hazards || []}
                vehicleCoordinate={matchResult?.snappedCoordinate || null}
                progressPct={matchResult?.progressPct || 0}
                originLabel={loadedPackage?.origin?.label || 'Origin'}
                destinationLabel={loadedPackage?.destination?.label || 'Destination'}
                isOffRoute={matchResult?.matchStatus === 'OFF_ROUTE'}
              />
            </div>

            {/* Navigation Controls */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="start-offline-sim-btn"
                disabled={!loadedPackage || Boolean(loadedIntegrity?.corrupted)}
                onClick={startSimulatedDemo}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5DF2BC] px-3 py-1.5 text-xs font-bold text-[#031B23] disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                Start Simulated Offline Journey
              </button>
              <button
                type="button"
                disabled={!loadedPackage || Boolean(loadedIntegrity?.corrupted)}
                onClick={startLiveGpsOffline}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#5DF2BC]/40 bg-[#5DF2BC]/10 px-3 py-1.5 text-xs font-semibold text-[#5DF2BC] disabled:opacity-40"
              >
                <Navigation className="h-3.5 w-3.5" />
                Use Device GPS
              </button>
              {navMode === 'SIMULATED_DEMO' && (
                <>
                  <button
                    type="button"
                    data-testid="step-offline-sim-btn"
                    onClick={() => stepSimulatedAlongSavedRoute(simStepIndex + 1, false)}
                    className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-medium"
                  >
                    Step Forward ({simStepIndex}/25)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimPlaying((p) => !p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs"
                  >
                    {simPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {simPlaying ? 'Pause' : 'Auto-Run'}
                  </button>
                  <button
                    type="button"
                    data-testid="simulate-offroute-btn"
                    onClick={() => stepSimulatedAlongSavedRoute(simStepIndex + 1, true)}
                    className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs text-amber-200"
                  >
                    Test Off-Route Deviation
                  </button>
                </>
              )}
              {navMode !== 'IDLE' && (
                <button
                  type="button"
                  onClick={stopNavigation}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1.5 text-xs text-rose-200"
                >
                  <Square className="h-3 w-3" />
                  Stop
                </button>
              )}
            </div>

            {/* Active Offline Warning & Voice Status */}
            {guidance && (
              <div className="mt-3 flex flex-col gap-2.5">
                <div className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">
                  <div className="font-semibold">
                    {language === 'ta-IN' ? guidance.offlineStatusBanner.ta : guidance.offlineStatusBanner.en}
                  </div>
                  <div className="mt-0.5 text-[11px] text-sky-200/80">
                    Voice engine: {voiceAvailability.fallbackMode} — {voiceAvailability.note}
                  </div>
                </div>

                {guidance.activeAlerts.length > 0 && (
                  <div
                    data-testid="offline-active-alert-banner"
                    className="rounded-xl border border-amber-400/60 bg-amber-500/20 p-3"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>
                        {language === 'ta-IN'
                          ? guidance.activeAlerts[0].tamilText
                          : guidance.activeAlerts[0].englishText}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-amber-100/90">
                      {guidance.activeAlerts[0].alertReason} · Source: {guidance.activeAlerts[0].dataSource} · Provenance:{' '}
                      {guidance.activeAlerts[0].offlineProvenance}
                    </div>
                  </div>
                )}

                {/* Strict 6-Category Offline Speed Intelligence Grid */}
                <div
                  data-testid="offline-speed-intelligence-grid"
                  className="grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-[#031B23] p-3 text-[11px] sm:grid-cols-3"
                >
                  <div>
                    <div className="text-[#8EB5B1]">1. GPS Speed</div>
                    <div className="font-semibold text-white">
                      {guidance.speedIntelligence.currentDeviceGpsSpeedKmh != null
                        ? `${guidance.speedIntelligence.currentDeviceGpsSpeedKmh} km/h`
                        : 'Unavailable'}
                    </div>
                    <div className="text-[10px] text-[#7FA6A2]">{guidance.speedIntelligence.currentDeviceGpsSpeedSource}</div>
                  </div>
                  <div>
                    <div className="text-[#8EB5B1]">2. Verified Posted Limit</div>
                    <div className="font-semibold text-white">
                      {guidance.speedIntelligence.verifiedPostedSpeedLimitKmh != null
                        ? `${guidance.speedIntelligence.verifiedPostedSpeedLimitKmh} km/h`
                        : 'Unverified (Unknown)'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#8EB5B1]">3. Mapped OSM Tag</div>
                    <div className="font-semibold text-white">
                      {guidance.speedIntelligence.mappedOsmSpeedLimitKmh != null
                        ? `${guidance.speedIntelligence.mappedOsmSpeedLimitKmh} km/h (OSM)`
                        : 'Not tagged'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#8EB5B1]">4. Live Traffic Speed</div>
                    <div data-testid="offline-live-traffic-status" className="inline-flex items-center gap-1 font-semibold text-amber-300">
                      <CloudOff className="h-3 w-3" />
                      UNAVAILABLE OFFLINE
                    </div>
                  </div>
                  <div>
                    <div className="text-[#8EB5B1]">5. Experimental Benchmark</div>
                    <div className="font-semibold text-[#5DF2BC]">
                      {guidance.speedIntelligence.experimentalSafetyBenchmarkKmh != null
                        ? `${guidance.speedIntelligence.experimentalSafetyBenchmarkKmh} km/h (Advisory)`
                        : 'Qualitative caution'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#8EB5B1]">6. Match / Segment</div>
                    <div data-testid="offline-match-status" className="font-semibold text-white">
                      {matchResult?.matchStatus} ({matchResult?.matchedSegmentCode || '—'})
                    </div>
                  </div>
                </div>

                {/* Upcoming Saved Hazards */}
                {guidance.upcomingHazards.length > 0 && (
                  <div className="rounded-lg border border-white/10 bg-[#031B23] p-2.5 text-xs">
                    <div className="mb-1.5 text-[11px] font-semibold text-[#9BC1BD]">
                      Upcoming Saved Hazards ({guidance.upcomingHazards.length})
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {guidance.upcomingHazards.map((hz) => (
                        <div key={hz.hazardId} className="flex items-center justify-between text-[11px]">
                          <span>
                            <strong>{hz.hazardCategory}</strong> — {hz.name}
                          </span>
                          <span className="font-mono text-[#5DF2BC]">
                            {hz.distanceAheadM} m {hz.tthSec != null ? `(~${hz.tthSec}s)` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Offline Field Inspection Queue & Secure Sync */}
          <section className="rounded-xl border border-white/10 bg-[#062430] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#5DF2BC]">
                  4. Offline Field Evidence Queue & Automatic Sync
                </h3>
                <p className="text-[11px] text-[#9BC1BD]">
                  Pending uploads: <strong data-testid="pending-obs-count">{pendingObsCount}</strong> · Scoped to user:{' '}
                  <code className="text-white">{ownerUserId}</code>
                </p>
              </div>
              <button
                type="button"
                data-testid="sync-offline-obs-btn"
                onClick={() => void handleManualSync()}
                disabled={isOffline || pendingObsCount === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5DF2BC] px-3 py-1.5 text-xs font-bold text-[#031B23] disabled:opacity-40"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                Sync Pending ({pendingObsCount})
              </button>
            </div>

            <form onSubmit={handleCaptureObservation} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={obsType}
                onChange={(e) => setObsType(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white"
              >
                <option value="ROAD_SIGN_INSPECTION">Road Sign Evidence</option>
                <option value="SCHOOL_ZONE_VERIFICATION">School Location Verification</option>
                <option value="PEDESTRIAN_CROSSING_ASSESSMENT">Pedestrian Crossing</option>
                <option value="ROAD_LIGHTING_EVIDENCE">Road Lighting Observation</option>
                <option value="ROAD_GEOMETRY_SURVEY">Road Geometry Survey</option>
              </select>
              <input
                type="text"
                value={obsValue}
                onChange={(e) => setObsValue(e.target.value)}
                placeholder="Measurement (e.g. 40)"
                className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                value={obsUnit}
                onChange={(e) => setObsUnit(e.target.value)}
                placeholder="Unit (km/h, m, lux)"
                className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                data-testid="offline-obs-notes-input"
                value={obsNotes}
                onChange={(e) => setObsNotes(e.target.value)}
                placeholder="Safe off-carriageway reviewer notes..."
                className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white sm:col-span-3"
              />
              <label className="flex items-center gap-2 text-[11px] text-[#C5E0DD] sm:col-span-2">
                <input
                  type="checkbox"
                  data-testid="offline-obs-consent-checkbox"
                  checked={obsConsent}
                  onChange={(e) => setObsConsent(e.target.checked)}
                />
                I confirm explicit consent & safe off-carriageway/passenger capture (never while driving).
              </label>
              <label className="flex items-center gap-2 text-[11px] text-violet-200">
                <input
                  type="checkbox"
                  checked={obsIsDemo}
                  onChange={(e) => setObsIsDemo(e.target.checked)}
                />
                Isolated Demo Fixture
              </label>
              <button
                type="submit"
                data-testid="queue-offline-obs-btn"
                className="rounded-lg border border-[#5DF2BC]/45 bg-[#5DF2BC]/15 px-3 py-1.5 text-xs font-semibold text-[#5DF2BC] hover:bg-[#5DF2BC]/25 sm:col-span-3"
              >
                Queue Offline Field Observation Locally
              </button>
            </form>

            {obsError && (
              <div className="mt-2 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-200">
                {obsError}
              </div>
            )}

            {syncResult && (
              <div
                data-testid="offline-sync-result-banner"
                className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-100"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>{syncResult.message}</span>
              </div>
            )}

            {observations.length > 0 && (
              <div className="mt-3 flex flex-col gap-1.5" data-testid="offline-observations-list">
                {observations.slice(0, 6).map((obs) => (
                  <div
                    key={obs.clientObservationId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#031B23] px-3 py-1.5 text-[11px]"
                  >
                    <div>
                      <span className="font-semibold text-white">{obs.observationType}</span> ·{' '}
                      <span className="text-[#9AC0BC]">{obs.notes}</span>
                      {obs.isSimulatedDemo && (
                        <span className="ml-1.5 rounded bg-violet-500/25 px-1.5 py-0.5 text-[10px] text-violet-200">
                          DEMO ISOLATED
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        data-testid={`obs-status-${obs.syncStatus}`}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          obs.syncStatus === 'SYNCED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : obs.syncStatus === 'CONFLICT_DETECTED'
                              ? 'bg-amber-500/20 text-amber-300'
                              : obs.syncStatus === 'SYNC_FAILED'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {obs.syncStatus}
                      </span>
                      <button
                        type="button"
                        onClick={() => void removeUserOfflineObservation(obs.clientObservationId, ownerUserId).then(refreshLocalState)}
                        className="text-rose-300/80 hover:text-rose-200"
                        title="Delete local observation"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {syncHistory.length > 0 && (
              <div className="mt-2 text-[10px] text-[#84ADA9]">
                Last sync: {new Date(syncHistory[0].timestamp).toLocaleTimeString()} ({syncHistory[0].status}) —{' '}
                {syncHistory[0].notes}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export default OfflineRuralNavPanel;
