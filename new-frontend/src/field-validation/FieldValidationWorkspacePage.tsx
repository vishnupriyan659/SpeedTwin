import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FlaskConical,
  HardDrive,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
  UploadCloud,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  connectivityManager,
  ConnectivitySnapshot,
  estimateBrowserStorage,
  OfflineStorageEstimate,
  OfflineFieldObservationRecord,
  captureOfflineFieldObservation,
  getUserOfflineObservations,
  removeUserOfflineObservation,
  syncPendingOfflineObservations,
  SyncExecutionResult,
  getSavedPackagesWithFreshness,
} from '../offline';
import {
  createBackendFieldExperiment,
  transitionBackendFieldExperiment,
  uploadBackendGpsBatch,
  fetchPhase5Dashboard,
  fetchPhase5AblationStudy,
  exportAnonymisedPhase5Report,
} from './fieldValidationClient';
import { useAppStore } from '../store/useAppStore.js';

const FIELD_CORRIDOR_OPTIONS = [
  { slug: 'nh332-koliyanur-valavanur-tn', code: 'NH-332', label: 'NH-332: Koliyanur to Valavanur (Primary Rural Pilot)', start: [79.512, 11.9301] },
  { slug: 'sh58-chengalpattu-thirukazhukundram-tn', code: 'SH-58', label: 'SH-58: Chengalpattu to Thirukazhukundram (Primary Rural Pilot)', start: [80.012, 12.662] },
  { slug: 'cit-kundrathur-sriperumbudur', code: 'CIT-KDR', label: 'CIT Kundrathur to Sriperumbudur (Accessible Pilot)', start: [80.0431, 12.9715] },
  { slug: 'ambattur-tiruvallur', code: 'AMB-TLR', label: 'Ambattur to Tiruvallur (Supplementary Route)', start: [80.1548, 13.1143] },
];

export default function FieldValidationWorkspacePage() {
  const authUser = useAppStore((s: any) => s.auth?.user || null);
  const ownerUserId = authUser?.id || authUser?.email || 'field-researcher-session';

  const [conn, setConn] = useState<ConnectivitySnapshot>(() => connectivityManager.getSnapshot());
  const [storageEst, setStorageEst] = useState<OfflineStorageEstimate | null>(null);
  const [savedPacksCount, setSavedPacksCount] = useState(0);

  // Experiment setup form
  const [expTitle, setExpTitle] = useState('NH-332 Rural Speed & Hazard Ground-Truth Pilot');
  const [corridorSlug, setCorridorSlug] = useState(FIELD_CORRIDOR_OPTIONS[0].slug);
  const [vehicleCategory, setVehicleCategory] = useState('CAR_LMV');
  const [observationFocus, setObservationFocus] = useState('SPEED_AND_HAZARD_VALIDATION');
  const [connectivityMode, setConnectivityMode] = useState<'ONLINE_FIELD' | 'OFFLINE_FIELD' | 'SIMULATED_BROWSER_TEST'>('ONLINE_FIELD');
  const [consentGranted, setConsentGranted] = useState(false);
  const [passengerConfirmed, setPassengerConfirmed] = useState(false);

  // Active recording state
  const [activeExpId, setActiveExpId] = useState<string | null>(null);
  const [recordingStatus, setRecordingStatus] = useState<'IDLE' | 'RECORDING' | 'PAUSED' | 'COMPLETED'>('IDLE');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [distanceM, setDistanceM] = useState(0);
  const [gpsSamples, setGpsSamples] = useState<Array<Record<string, any>>>([]);
  const [gpsQuality, setGpsQuality] = useState<string>('WAITING_FOR_FIX');
  const [qualityWarnings, setQualityWarnings] = useState<string[]>([]);
  const watchIdRef = useRef<number | null>(null);

  // Ground-truth evidence capture form
  const [obsType, setObsType] = useState('POSTED_SPEED_LIMIT');
  const [obsValue, setObsValue] = useState('50');
  const [obsUnit, setObsUnit] = useState('km/h');
  const [obsNotes, setObsNotes] = useState('Verified physical posted sign from passenger seat');
  const [attachmentMeta, setAttachmentMeta] = useState<{ fileName: string; mimeType: string; sizeBytes: number } | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [observations, setObservations] = useState<OfflineFieldObservationRecord[]>([]);
  const [syncResult, setSyncResult] = useState<SyncExecutionResult | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Empirical Dashboard & Ablation state
  const [dashboard, setDashboard] = useState<any>(null);
  const [ablation, setAblation] = useState<any>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);

  const selectedCorridor = FIELD_CORRIDOR_OPTIONS.find((c) => c.slug === corridorSlug) || FIELD_CORRIDOR_OPTIONS[0];
  const isOffline = !conn.navigatorOnline || conn.status === 'OFFLINE' || conn.status === 'OFFLINE_PACKAGE_READY';

  const refreshLocalAndRemote = useCallback(async () => {
    const [obs, est, packs] = await Promise.all([
      getUserOfflineObservations(ownerUserId),
      estimateBrowserStorage(),
      getSavedPackagesWithFreshness(ownerUserId, isOffline),
    ]);
    setObservations(obs);
    setStorageEst(est);
    setSavedPacksCount(packs.length);
  }, [ownerUserId, isOffline]);

  const loadValidationDashboard = useCallback(async () => {
    if (isOffline) return;
    setLoadingDash(true);
    try {
      const data = await fetchPhase5Dashboard();
      setDashboard(data);
    } catch {
      // Offline or backend unavailable — keep UI honest
    } finally {
      setLoadingDash(false);
    }
  }, [isOffline]);

  useEffect(() => {
    connectivityManager.start();
    const unsub = connectivityManager.subscribe(setConn);
    void refreshLocalAndRemote();
    void loadValidationDashboard();
    return () => unsub();
  }, [refreshLocalAndRemote, loadValidationDashboard]);

  // Elapsed recording timer
  useEffect(() => {
    if (recordingStatus !== 'RECORDING') return undefined;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recordingStatus]);

  const stopGpsWatch = () => {
    if (watchIdRef.current != null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  };

  const handleStartExperiment = async () => {
    setStatusError(null);
    if (!consentGranted || !passengerConfirmed) {
      setStatusError('Both explicit data-collection consent and passenger/off-carriageway safety confirmation are required.');
      return;
    }

    let expId = `LOCAL-EXP-${Date.now().toString(36).toUpperCase()}`;
    if (!isOffline) {
      try {
        const exp = await createBackendFieldExperiment({
          title: expTitle,
          corridorSlug: selectedCorridor.slug,
          corridorCode: selectedCorridor.code,
          vehicleCategory,
          observationFocus,
          connectivityMode,
          provenanceCategory: connectivityMode === 'SIMULATED_BROWSER_TEST' ? 'SIMULATED' : 'FIELD_OBSERVED',
          consentGranted: true,
          passengerSafetyConfirmed: true,
        });
        expId = exp.experimentId;
        await transitionBackendFieldExperiment(expId, 'start');
      } catch {
        // Offline-first fallback: continue locally and sync when connectivity returns
      }
    }

    setActiveExpId(expId);
    setRecordingStatus('RECORDING');
    setElapsedSec(0);
    setDistanceM(0);
    setGpsSamples([]);
    setQualityWarnings([]);

    if (connectivityMode !== 'SIMULATED_BROWSER_TEST' && typeof navigator !== 'undefined' && navigator.geolocation) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const acc = pos.coords.accuracy;
          const speedKmh = pos.coords.speed != null && Number.isFinite(pos.coords.speed) ? Number((pos.coords.speed * 3.6).toFixed(1)) : null;
          setGpsQuality(acc > 55 ? 'POSITION_UNCERTAIN' : acc > 25 ? 'GPS_DEGRADED' : 'GPS_RELIABLE');
          if (acc > 25) {
            setQualityWarnings((prev) => Array.from(new Set([...prev, `Degraded GPS accuracy (±${Math.round(acc)}m)`])).slice(-4));
          }
          setGpsSamples((prev) => [
            ...prev,
            {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracyMetres: acc,
              deviceSpeedKmh: speedKmh,
              headingDeg: pos.coords.heading,
              timestampMs: pos.timestamp || Date.now(),
              onlineState: isOffline ? 'OFFLINE' : 'ONLINE',
            },
          ]);
        },
        (err) => {
          setGpsQuality('GPS_UNAVAILABLE');
          setQualityWarnings((prev) =>
            Array.from(new Set([...prev, err.code === 1 ? 'GPS permission denied by browser.' : 'GPS signal temporarily unavailable.'])).slice(-4)
          );
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
      );
    } else {
      setGpsQuality(connectivityMode === 'SIMULATED_BROWSER_TEST' ? 'SIMULATED_TEST_GPS' : 'GPS_UNAVAILABLE');
    }
  };

  const handleSimulatedGpsSample = () => {
    const step = gpsSamples.length + 1;
    const lat = selectedCorridor.start[1] + step * 0.00025;
    const lng = selectedCorridor.start[0] + step * 0.0011;
    const sample = {
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      accuracyMetres: 7.5,
      deviceSpeedKmh: 52,
      headingDeg: 90,
      timestampMs: Date.now() + step * 5000,
      onlineState: isOffline ? 'OFFLINE' : 'ONLINE',
    };
    setGpsSamples((prev) => [...prev, sample]);
    setDistanceM((d) => d + 125);
    setGpsQuality('GPS_RELIABLE');
  };

  const handlePauseResume = async () => {
    if (!activeExpId) return;
    if (recordingStatus === 'RECORDING') {
      stopGpsWatch();
      setRecordingStatus('PAUSED');
      if (!isOffline && !activeExpId.startsWith('LOCAL-')) {
        await transitionBackendFieldExperiment(activeExpId, 'pause').catch(() => {});
      }
    } else if (recordingStatus === 'PAUSED') {
      setRecordingStatus('RECORDING');
      if (!isOffline && !activeExpId.startsWith('LOCAL-')) {
        await transitionBackendFieldExperiment(activeExpId, 'resume').catch(() => {});
      }
    }
  };

  const handleStopRecording = async () => {
    stopGpsWatch();
    setRecordingStatus('COMPLETED');
    if (activeExpId && !isOffline && !activeExpId.startsWith('LOCAL-')) {
      if (gpsSamples.length > 0) {
        await uploadBackendGpsBatch(activeExpId, gpsSamples).catch(() => {});
      }
      await transitionBackendFieldExperiment(activeExpId, 'stop').catch(() => {});
      void loadValidationDashboard();
    }
  };

  const handleQueueGroundTruthObservation = async () => {
    setStatusError(null);
    if (!consentGranted) {
      setStatusError('Explicit data-collection consent is required before queueing observations.');
      return;
    }
    const lastSample = gpsSamples[gpsSamples.length - 1];
    const lat = lastSample?.latitude ?? selectedCorridor.start[1];
    const lng = lastSample?.longitude ?? selectedCorridor.start[0];
    try {
      await captureOfflineFieldObservation({
        ownerUserId,
        corridorCode: selectedCorridor.code,
        stableSegmentCode: `${selectedCorridor.code}-FIELD-001`,
        domain:
          obsType === 'POSTED_SPEED_LIMIT'
            ? 'SPEED_INTELLIGENCE'
            : obsType === 'ROAD_LIGHTING_EVIDENCE'
              ? 'NIGHT_SIGHT'
              : obsType === 'ROAD_GEOMETRY_SURVEY'
                ? 'ROAD_AUDIT'
                : 'SIGN_AUDIT',
        observationType: obsType,
        latitude: lat,
        longitude: lng,
        gpsAccuracyMetres: lastSample?.accuracyMetres ?? 8,
        measurementValue: obsValue,
        measurementUnit: obsUnit,
        notes: obsNotes,
        consentGranted: true,
        isSimulatedDemo: connectivityMode === 'SIMULATED_BROWSER_TEST',
        attachmentMetadata: attachmentMeta,
      });
      setReviewOpen(false);
      await refreshLocalAndRemote();
    } catch (err: any) {
      setStatusError(err?.message || 'Unable to save observation.');
    }
  };

  const handleSyncNow = async () => {
    const res = await syncPendingOfflineObservations({ ownerUserId });
    setSyncResult(res);
    await refreshLocalAndRemote();
    void loadValidationDashboard();
  };

  const handleRunAblation = async () => {
    try {
      const data = await fetchPhase5AblationStudy();
      setAblation(data);
    } catch (err: any) {
      setStatusError(err?.message || 'Unable to run ablation study while offline.');
    }
  };

  const handleExportAnonymised = async (format: 'json' | 'csv') => {
    setExportMessage(null);
    try {
      const payload = await exportAnonymisedPhase5Report(format);
      const content = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
      const blob = new Blob([content], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `speedtwin_v11_phase5_anonymised_report.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setExportMessage(`Exported anonymised Phase 5 scientific report (${format.toUpperCase()}, zero raw GPS or PII).`);
    } catch (err: any) {
      setStatusError(err?.message || 'Export failed.');
    }
  };

  const pendingCount = observations.filter((o) => o.syncStatus === 'PENDING_SYNC' || o.syncStatus === 'SYNC_FAILED').length;

  return (
    <div data-testid="field-validation-workspace" className="min-h-[100dvh] w-full bg-[#031B23] px-4 py-5 text-[#F5FAFA]">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs hover:bg-white/10"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Dashboard
              </Link>
              <Link
                to="/offline"
                className="rounded-lg border border-[#5DF2BC]/30 bg-[#5DF2BC]/10 px-2.5 py-1 text-xs text-[#5DF2BC]"
              >
                Offline Packs ({savedPacksCount})
              </Link>
              <span
                data-testid="fv-connectivity-badge"
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isOffline ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {isOffline ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
                {conn.status}
              </span>
            </div>
            <h1 className="mt-2 text-lg font-bold tracking-tight">
              SpeedTwin V11 Phase 5 — Smartphone Field Validation & Scientific Evaluation Workspace
            </h1>
            <p className="text-xs text-[#A8C9C5]">
              Passenger-operated empirical data collection, non-destructive QC, offline sync, and 5-domain scientific validation.
            </p>
          </div>
          {storageEst?.supported && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#062430] px-3 py-1.5 text-xs text-[#B8D7D4]">
              <HardDrive className="h-3.5 w-3.5 text-[#5DF2BC]" />
              Offline Storage: {storageEst.usagePct ?? 0}% used
            </div>
          )}
        </div>

        {/* Mandatory Research Safety & Browser Limitation Banner */}
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-100">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <strong>Field Safety & Sensor Disclosure:</strong> Operate ONLY as a non-driving passenger or from a safe off-carriageway location.
              Never ask a driver to touch, photograph, or interact with a phone while moving, and never speed or create unsafe traffic manoeuvres.
              Mobile browser background GPS may pause when the screen locks; keep the screen awake on a passenger handset.
            </div>
          </div>
        </div>

        {connectivityMode === 'SIMULATED_BROWSER_TEST' && (
          <div data-testid="fv-simulated-badge" className="rounded-xl border border-violet-400/50 bg-violet-500/20 px-4 py-2 text-xs font-semibold text-violet-100">
            <Radio className="mr-1.5 inline h-4 w-4" />
            SIMULATED BROWSER EXPERIMENT MODE — Records are strictly quarantined as SIMULATED/DEMONSTRATION_FIXTURE and excluded from empirical field validation.
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT: Experiment Setup + Recording Controls + Evidence Capture */}
          <div className="flex flex-col gap-4 lg:col-span-6">
            <section className="rounded-xl border border-white/10 bg-[#062430] p-4">
              <h2 className="text-sm font-semibold text-[#5DF2BC]">1. Create & Run Field Experiment</h2>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  data-testid="fv-title-input"
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#031B23] px-3 py-1.5 text-xs text-white sm:col-span-2"
                  placeholder="Experiment Title"
                />
                <select
                  data-testid="fv-corridor-select"
                  value={corridorSlug}
                  onChange={(e) => setCorridorSlug(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white sm:col-span-2"
                >
                  {FIELD_CORRIDOR_OPTIONS.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <select
                  value={vehicleCategory}
                  onChange={(e) => setVehicleCategory(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="CAR_LMV">Passenger Car (LMV)</option>
                  <option value="TWO_WHEELER">Two-Wheeler (Pillion only)</option>
                  <option value="BUS_TRUCK">Bus / Heavy Vehicle</option>
                  <option value="PEDESTRIAN">Stationary Roadside Survey</option>
                </select>
                <select
                  data-testid="fv-mode-select"
                  value={connectivityMode}
                  onChange={(e) => setConnectivityMode(e.target.value as any)}
                  className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="ONLINE_FIELD">Online Field Experiment</option>
                  <option value="OFFLINE_FIELD">Offline Field Experiment</option>
                  <option value="SIMULATED_BROWSER_TEST">Simulated Browser GPS Test</option>
                </select>
                <select
                  value={observationFocus}
                  onChange={(e) => setObservationFocus(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white sm:col-span-2"
                >
                  <option value="SPEED_AND_HAZARD_VALIDATION">Speed Prediction & Hazard Warning Validation</option>
                  <option value="SIGNAGE_AND_POSTED_LIMIT_AUDIT">SignAudit & Verified Posted Speed Limits</option>
                  <option value="ROAD_DESIGN_AND_GEOMETRY_SURVEY">RoadAudit Geometry & Infrastructure Survey</option>
                  <option value="NIGHT_VISIBILITY_AUDIT">NightSight Visibility & Streetlight Inventory</option>
                </select>
              </div>

              <div className="mt-3 flex flex-col gap-1.5 text-[11px] text-[#CBE4E1]">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    data-testid="fv-consent-checkbox"
                    checked={consentGranted}
                    onChange={(e) => setConsentGranted(e.target.checked)}
                  />
                  I grant informed consent for pseudonymous GPS/field validation logging (30-day retention, deletable anytime).
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    data-testid="fv-safety-checkbox"
                    checked={passengerConfirmed}
                    onChange={(e) => setPassengerConfirmed(e.target.checked)}
                  />
                  I confirm a non-driving passenger or stationary roadside observer is operating this device safely.
                </label>
              </div>

              {/* Telemetry Readout */}
              <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-[#031B23] p-2.5 text-[11px] sm:grid-cols-4">
                <div>
                  <div className="text-[#8EB5B1]">GPS Quality</div>
                  <div data-testid="fv-gps-quality" className="font-semibold text-[#5DF2BC]">{gpsQuality}</div>
                </div>
                <div>
                  <div className="text-[#8EB5B1]">Duration</div>
                  <div className="font-mono font-semibold">{Math.floor(elapsedSec / 60)}m {elapsedSec % 60}s</div>
                </div>
                <div>
                  <div className="text-[#8EB5B1]">Distance</div>
                  <div className="font-mono font-semibold">{(distanceM / 1000).toFixed(2)} km</div>
                </div>
                <div>
                  <div className="text-[#8EB5B1]">Samples</div>
                  <div data-testid="fv-sample-count" className="font-mono font-semibold">{gpsSamples.length}</div>
                </div>
              </div>

              {qualityWarnings.length > 0 && (
                <div className="mt-2 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[11px] text-amber-200">
                  {qualityWarnings.join(' · ')}
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {recordingStatus === 'IDLE' || recordingStatus === 'COMPLETED' ? (
                  <button
                    type="button"
                    data-testid="fv-start-btn"
                    onClick={() => void handleStartExperiment()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#5DF2BC] px-3 py-1.5 text-xs font-bold text-[#031B23]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start Field Recording
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="fv-pause-btn"
                      onClick={() => void handlePauseResume()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold"
                    >
                      {recordingStatus === 'RECORDING' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {recordingStatus === 'RECORDING' ? 'Pause' : 'Resume'}
                    </button>
                    {connectivityMode === 'SIMULATED_BROWSER_TEST' && recordingStatus === 'RECORDING' && (
                      <button
                        type="button"
                        data-testid="fv-sim-gps-btn"
                        onClick={handleSimulatedGpsSample}
                        className="rounded-lg border border-violet-400/50 bg-violet-500/20 px-3 py-1.5 text-xs font-semibold text-violet-100"
                      >
                        Record Simulated GPS Sample
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="fv-stop-btn"
                      onClick={() => void handleStopRecording()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200"
                    >
                      <Square className="h-3 w-3" />
                      Stop & Save Session
                    </button>
                  </>
                )}
              </div>
            </section>

            {/* Independent Ground-Truth Evidence Capture */}
            <section className="rounded-xl border border-white/10 bg-[#062430] p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#5DF2BC]">2. Capture Ground-Truth Observation (Offline-Ready)</h2>
                <span className="text-[11px] text-[#9BC1BD]">
                  Pending Sync: <strong data-testid="fv-pending-count">{pendingCount}</strong>
                </span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  data-testid="fv-obs-type"
                  value={obsType}
                  onChange={(e) => setObsType(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white sm:col-span-3"
                >
                  <option value="POSTED_SPEED_LIMIT">Verified Legal Posted Speed-Limit Sign</option>
                  <option value="SCHOOL_ZONE_VERIFICATION">Independent School Zone / Crossing Hazard</option>
                  <option value="ROAD_SIGN_INSPECTION">Road Sign Condition & OCR Ground Truth</option>
                  <option value="ROAD_GEOMETRY_SURVEY">Road Geometry / Infrastructure Observation</option>
                  <option value="ROAD_LIGHTING_EVIDENCE">Night Streetlight / Calibrated Lux Observation</option>
                </select>
                <input
                  type="text"
                  value={obsValue}
                  onChange={(e) => setObsValue(e.target.value)}
                  placeholder="Value (e.g. 50)"
                  className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white"
                />
                <input
                  type="text"
                  value={obsUnit}
                  onChange={(e) => setObsUnit(e.target.value)}
                  placeholder="Unit (km/h, m, lux)"
                  className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white"
                />
                <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-white/25 bg-[#031B23] px-2 py-1.5 text-[11px] text-[#A9C9C5]">
                  {attachmentMeta ? attachmentMeta.fileName.slice(0, 16) : 'Optional Evidence Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setAttachmentMeta({ fileName: f.name, mimeType: f.type, sizeBytes: f.size });
                    }}
                  />
                </label>
                <input
                  type="text"
                  data-testid="fv-obs-notes"
                  value={obsNotes}
                  onChange={(e) => setObsNotes(e.target.value)}
                  placeholder="Reviewer notes (avoid faces/licence plates)..."
                  className="rounded-lg border border-white/15 bg-[#031B23] px-2.5 py-1.5 text-xs text-white sm:col-span-3"
                />
              </div>

              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="fv-review-obs-btn"
                  onClick={() => setReviewOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#5DF2BC]/45 bg-[#5DF2BC]/15 px-3 py-1.5 text-xs font-semibold text-[#5DF2BC]"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Review Before Saving
                </button>
                <button
                  type="button"
                  data-testid="fv-sync-btn"
                  disabled={isOffline || pendingCount === 0}
                  onClick={() => void handleSyncNow()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5DF2BC] px-3 py-1.5 text-xs font-bold text-[#031B23] disabled:opacity-40"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  Synchronise Pending ({pendingCount})
                </button>
              </div>

              {reviewOpen && (
                <div data-testid="fv-review-card" className="mt-3 rounded-lg border border-[#5DF2BC]/40 bg-[#031B23] p-3 text-xs">
                  <div className="font-semibold text-[#5DF2BC]">Confirm Ground-Truth Submission</div>
                  <p className="mt-1 text-[11px] text-[#C5DFDC]">
                    Corridor: <strong>{selectedCorridor.code}</strong> · Type: <strong>{obsType}</strong> · Value:{' '}
                    <strong>{obsValue} {obsUnit}</strong> · Status on upload: <strong>PENDING_REVIEW</strong> (requires an independent second reviewer to approve).
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      data-testid="fv-confirm-save-obs-btn"
                      onClick={() => void handleQueueGroundTruthObservation()}
                      className="rounded-md bg-[#5DF2BC] px-3 py-1 text-xs font-bold text-[#031B23]"
                    >
                      Save Observation
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewOpen(false)}
                      className="rounded-md border border-white/15 px-3 py-1 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {statusError && (
                <div className="mt-2 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-200">
                  <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                  {statusError}
                </div>
              )}

              {syncResult && (
                <div data-testid="fv-sync-banner" className="mt-2 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-100">
                  <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-emerald-300" />
                  {syncResult.message}
                </div>
              )}

              {observations.length > 0 && (
                <div className="mt-3 flex flex-col gap-1.5" data-testid="fv-observations-list">
                  {observations.slice(0, 6).map((o) => (
                    <div key={o.clientObservationId} className="flex items-center justify-between rounded-lg border border-white/10 bg-[#031B23] px-3 py-1.5 text-[11px]">
                      <span>
                        <strong>{o.observationType}</strong> ({o.measurementValue} {o.measurementUnit})
                      </span>
                      <div className="flex items-center gap-2">
                        <span data-testid={`fv-obs-status-${o.syncStatus}`} className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold">
                          {o.syncStatus}
                        </span>
                        <button
                          type="button"
                          onClick={() => void removeUserOfflineObservation(o.clientObservationId, ownerUserId).then(refreshLocalAndRemote)}
                          className="text-rose-300 hover:text-rose-200"
                          title="Delete own local observation"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* RIGHT: Empirical Validation Dashboard, 5 PS1 Domains, 10-Config Ablation & Anonymised Export */}
          <div className="flex flex-col gap-4 lg:col-span-6">
            <section className="rounded-xl border border-white/10 bg-[#062430] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#5DF2BC]">3. Scientific Validation & Evidence Separation Dashboard</h2>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    data-testid="fv-refresh-dashboard-btn"
                    onClick={() => void loadValidationDashboard()}
                    disabled={isOffline || loadingDash}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-[11px] hover:bg-white/10 disabled:opacity-40"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh
                  </button>
                  <button
                    type="button"
                    data-testid="fv-run-ablation-btn"
                    onClick={() => void handleRunAblation()}
                    disabled={isOffline}
                    className="inline-flex items-center gap-1 rounded-md border border-[#5DF2BC]/40 bg-[#5DF2BC]/10 px-2.5 py-1 text-[11px] text-[#5DF2BC] disabled:opacity-40"
                  >
                    <FlaskConical className="h-3 w-3" />
                    Run 10-Config Ablation
                  </button>
                  <button
                    type="button"
                    data-testid="fv-export-json-btn"
                    onClick={() => void handleExportAnonymised('json')}
                    disabled={isOffline}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-[11px] disabled:opacity-40"
                  >
                    <Download className="h-3 w-3" />
                    JSON
                  </button>
                  <button
                    type="button"
                    data-testid="fv-export-csv-btn"
                    onClick={() => void handleExportAnonymised('csv')}
                    disabled={isOffline}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-[11px] disabled:opacity-40"
                  >
                    <Download className="h-3 w-3" />
                    CSV
                  </button>
                </div>
              </div>

              {exportMessage && (
                <div data-testid="fv-export-banner" className="mt-2 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-[11px] text-emerald-100">
                  {exportMessage}
                </div>
              )}

              {dashboard ? (
                <div className="mt-3 flex flex-col gap-3" data-testid="fv-dashboard-content">
                  <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
                    <div className="rounded-lg border border-white/10 bg-[#031B23] p-2.5">
                      <div className="text-[#8EB5B1]">Real Field Experiments</div>
                      <div className="text-base font-bold text-[#5DF2BC]">{dashboard.counts.totalIndependentExperiments}</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-[#031B23] p-2.5">
                      <div className="text-[#8EB5B1]">Verified Field Obs</div>
                      <div className="text-base font-bold text-white">{dashboard.counts.totalVerifiedFieldObservations}</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-[#031B23] p-2.5">
                      <div className="text-[#8EB5B1]">Simulated (Isolated)</div>
                      <div className="text-base font-bold text-violet-300">{dashboard.counts.totalSimulatedOrDemoObservations}</div>
                    </div>
                  </div>

                  {/* Five PS1 Domains */}
                  <div className="rounded-lg border border-white/10 bg-[#031B23] p-3">
                    <div className="mb-2 text-xs font-semibold text-[#5DF2BC]">Five PS1 Road Safety Domains (No Fake Overall %)</div>
                    <div className="flex flex-col gap-1.5 text-[11px]">
                      {Object.values(dashboard.fivePs1Domains || {}).map((d: any) => (
                        <div key={d.name} className="flex items-center justify-between gap-2 border-b border-white/5 pb-1 last:border-b-0">
                          <span>{d.name}</span>
                          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                            {d.evaluationStatus} (n={d.empiricalSamples})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 5-Level Impact Measurement */}
                  <div className="rounded-lg border border-white/10 bg-[#031B23] p-3">
                    <div className="mb-1.5 text-xs font-semibold text-[#5DF2BC]">5-Level Real-World Impact Framework</div>
                    <div className="flex flex-col gap-1 text-[11px]">
                      {(dashboard.impactFramework?.levels || []).map((lv: any) => (
                        <div key={lv.level} className="flex items-center justify-between gap-2">
                          <span className="truncate">{lv.label}</span>
                          <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#B8D7D4]">{lv.status}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#9CC2BD]">
                  {isOffline
                    ? 'Scientific reporting dashboard refreshes automatically when online; offline recording & observation capture remain fully active.'
                    : 'Loading scientific validation dashboard...'}
                </p>
              )}

              {ablation && (
                <div data-testid="fv-ablation-results" className="mt-3 rounded-lg border border-[#5DF2BC]/30 bg-[#031B23] p-3 text-[11px]">
                  <div className="font-semibold text-[#5DF2BC]">
                    10-Configuration Reproducible Ablation ({ablation.resultCategory} · {ablation.totalRuntimeMs} ms)
                  </div>
                  <div className="mt-1.5 flex flex-col gap-1">
                    {(ablation.configurations || []).map((c: any) => (
                      <div key={c.configuration} className="flex items-center justify-between gap-2 border-b border-white/5 pb-0.5">
                        <span className="font-mono text-[10px]">{c.configuration}</span>
                        <span className="text-[#B8D7D4]">
                          {c.meanPriorityScore != null
                            ? `Mean Priority ${c.meanPriorityScore}`
                            : c.warningLeadTimeAdequacyRate != null
                              ? `Adequacy ${(c.warningLeadTimeAdequacyRate * 100).toFixed(1)}%`
                              : c.exactMatchParityPct != null
                                ? `Parity ${c.exactMatchParityPct}%`
                                : `Fixed-150m ${(c.fixed150mMeasured?.warningLeadTimeAdequacyRate * 100).toFixed(1)}%`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
