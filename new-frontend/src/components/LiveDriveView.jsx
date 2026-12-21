import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  Box,
  Bus,
  Check,
  ChevronDown,
  Compass,
  CornerUpRight,
  Cross,
  Crosshair,
  Footprints,
  GitFork,
  GraduationCap,
  Layers,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Minus,
  Navigation,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Route,
  SkipBack,
  SkipForward,
  Square,
  TrainFront,
  TriangleAlert,
  Volume2,
  VolumeX,
  X,
  Languages,
  Moon,
  History,
  CheckCircle2,
} from 'lucide-react';
import {
  DRIVER_RISK_META,
  NAV_BASEMAP_STYLES,
  VEHICLE_CATEGORIES,
  buildCorridorNavRoute,
  computeDriverGuidanceForSegment,
  computeNavigationState,
  matchGpsToNavRoute,
  resolveRouteThroughAdapter,
  speakNavigationWarning,
  startLiveNavGps,
} from '../engine/liveDriveNavRoute.js';
import { MOTION_DURATION, MOTION_EASE, POPOVER_VARIANTS } from '../motion/motionTokens.js';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { useAppStore } from '../store/useAppStore.js';
import LiveDriveNavMap from './LiveDriveNavMap.jsx';
import LiveDrive3DSimulator from './LiveDrive3DSimulator.jsx';
import LiveDriveJourneyPlanner from './LiveDriveJourneyPlanner.jsx';

const RISK_LEGEND_ITEMS = [
  DRIVER_RISK_META.normal,
  DRIVER_RISK_META.caution,
  DRIVER_RISK_META.elevated,
  DRIVER_RISK_META.high,
  DRIVER_RISK_META.unavailable,
];

function HazardIcon({ kind, className = 'h-4 w-4' }) {
  if (kind === 'school') return <GraduationCap className={className} />;
  if (kind === 'hospital') return <Cross className={className} />;
  if (kind === 'junction') return <GitFork className={className} />;
  if (kind === 'bus_stop') return <Bus className={className} />;
  if (kind === 'pedestrian') return <Footprints className={className} />;
  if (kind === 'sharp_curve') return <CornerUpRight className={className} />;
  if (kind === 'railway_crossing') return <TrainFront className={className} />;
  return <TriangleAlert className={className} />;
}

/**
 * Play a subtle, clean two-tone automotive hazard alert chime via Web Audio API.
 */
function playHazardChime(audioCtxRef, riskId) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const isUrgent = riskId === 'high' || riskId === 'elevated';
    const freqs = isUrgent ? [660, 880] : [523.25, 659.25];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.2);
    });
  } catch {
    // Ignore audio context autoplay restrictions silently
  }
}

function formatDistanceRemaining(meters) {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '--';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

/**
 * SpeedTwin Live Drive — Permanent Daytime Light-Theme GPS Navigation Interface
 *
 * Inspired by Google Maps daytime navigation:
 * - Soft off-white map with crisp white roads, subtle grey borders, light grey buildings,
 *   pastel green vegetation, natural blue water, and prominent 5-tier segmented safety route
 * - White floating HUD panels with dark navy typography, subtle shadows, and mint brand accents
 * - Preserves Demo Drive, Live GPS, segment transitions, hazard alerts, speed advisories,
 *   playback controls, corridor/route selection, and optional secondary 3D simulator view
 */
export default function LiveDriveView({ bundle, isFullscreen, onToggleFullscreen }) {
  const reducedMotion = useReducedMotionPref();
  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const storeNightCaution = useAppStore((s) => s.navigation?.nightCautionEnabled);

  // Optional secondary 3D simulator toggle (default false => Daytime MapLibre GPS Navigation)
  const [show3DSimulator, setShow3DSimulator] = useState(false);

  // Navigation mode & lifecycle ('demo' = Simulated Demo | 'replay' = Recorded Journey Replay | 'gps' = Live GPS)
  const [navMode, setNavMode] = useState('demo');
  const [navActive, setNavActive] = useState(true);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1); // 1 | 2 | 5
  const [demoDistM, setDemoDistM] = useState(0);
  const [demoSpeedKmh, setDemoSpeedKmh] = useState(52);
  const [journeyCompleted, setJourneyCompleted] = useState(false);

  // V10 Destination routing, vehicle category, bilingual audio & night caution
  const [vehicleCategory, setVehicleCategory] = useState('passenger_car');
  const [audioLanguage, setAudioLanguage] = useState('en'); // 'en' | 'ta'
  const [nightCautionActive, setNightCautionActive] = useState(() => {
    const hr = new Date().getHours();
    return Boolean(storeNightCaution) || hr >= 18 || hr < 6;
  });

  useEffect(() => {
    if (storeNightCaution) {
      setNightCautionActive(true);
    }
  }, [storeNightCaution]);
  const [customRoutes, setCustomRoutes] = useState([]);
  const [selectedCustomRouteIdx, setSelectedCustomRouteIdx] = useState(0);

  // Route selection state (corridor-agnostic: direction + optional start/end segment sub-range)
  const [direction, setDirection] = useState('forward'); // 'forward' | 'reverse'
  const [startSegNum, setStartSegNum] = useState(null);
  const [endSegNum, setEndSegNum] = useState(null);
  const [resolvedRoute, setResolvedRoute] = useState(null);

  // Permanent daytime map style ('daytime' default; optional 'satellite' imagery — no dark mode)
  const [basemapId, setBasemapId] = useState('daytime'); // 'daytime' | 'satellite'
  const [cameraPreset, setCameraPreset] = useState('navigation'); // 'navigation' | 'topdown' | 'overview'
  const [orientationMode, setOrientationMode] = useState('heading'); // 'heading' | 'north'
  const [followEnabled, setFollowEnabled] = useState(true);
  const [mapBearing, setMapBearing] = useState(0);
  const [cameraAction, setCameraAction] = useState({ type: null, seq: 0 });

  // Alerting & floating panels
  const [alertDistanceMeters, setAlertDistanceMeters] = useState(220); // 150 | 220 | 350
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [routePanelOpen, setRoutePanelOpen] = useState(false);
  const [layersPanelOpen, setLayersPanelOpen] = useState(false);
  const [legendExpanded, setLegendExpanded] = useState(false);

  // Live GPS telemetry state (strictly real browser geolocation — zero fabricated data)
  const [gpsState, setGpsState] = useState({
    status: 'idle', // 'idle' | 'acquiring' | 'locked' | 'off_corridor' | 'denied' | 'error'
    errorType: null, // 'PERMISSION_DENIED' | 'EMBEDDED_RESTRICTION' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'INSECURE_CONTEXT'
    rawCoord: null,
    matchedDistM: null,
    headingDeg: null,
    speedKmh: null, // null -> rendered honestly as "Unavailable"
    accuracyMeters: null,
    lowAccuracy: false,
    offCorridorMeters: null,
    message: '',
    detail: '',
  });

  // Refs for smooth 60fps Demo Drive loop, live GPS watcher & chime deduplication
  const demoDistRef = useRef(0);
  const demoSpeedRef = useRef(52);
  const routeRef = useRef(null);
  const audioCtxRef = useRef(null);
  const lastAlertIdRef = useRef(null);
  const gpsWatchStopRef = useRef(null);

  // Build synchronous baseline route immediately when corridor changes
  const syncRoute = useMemo(() => {
    if (!bundle) return null;
    return buildCorridorNavRoute(bundle, {
      direction,
      startSegmentNumber: startSegNum,
      endSegmentNumber: endSegNum,
    });
  }, [bundle, direction, startSegNum, endSegNum]);

  // Also resolve through configurable routing service adapter (supports future arbitrary O/D routing)
  useEffect(() => {
    let cancelled = false;
    if (!bundle) return;
    resolveRouteThroughAdapter({
      bundle,
      direction,
      startSegmentNumber: startSegNum,
      endSegmentNumber: endSegNum,
    }).then((r) => {
      if (!cancelled && r) {
        setResolvedRoute(r);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bundle, direction, startSegNum, endSegNum]);

  const activeCustomRoute = customRoutes[selectedCustomRouteIdx] || null;
  const corridorRoute = resolvedRoute?.id === syncRoute?.id ? resolvedRoute : syncRoute;
  const route = activeCustomRoute || corridorRoute;
  routeRef.current = route;

  // Reset sub-range & progress when switching corridor
  const prevCorridorIdRef = useRef(bundle?.corridor?.id);
  useEffect(() => {
    if (!bundle?.corridor?.id) return;
    if (prevCorridorIdRef.current !== bundle.corridor.id) {
      prevCorridorIdRef.current = bundle.corridor.id;
      setDirection('forward');
      setStartSegNum(null);
      setEndSegNum(null);
      demoDistRef.current = 0;
      setDemoDistM(0);
      setJourneyCompleted(false);
      setNavActive(true);
      setFollowEnabled(true);
      setCameraPreset('navigation');
    }
  }, [bundle?.corridor?.id]);

  // Reset demo distance cleanly when route direction or sub-range changes
  useEffect(() => {
    if (!route) return;
    demoDistRef.current = 0;
    setDemoDistM(0);
    setJourneyCompleted(false);
    lastAlertIdRef.current = null;
  }, [route?.id]);

  // Continuous 60fps Demo Drive / Recorded Journey Replay loop (strictly stopped when navMode === 'gps' or paused)
  useEffect(() => {
    if (show3DSimulator || (navMode !== 'demo' && navMode !== 'replay') || !navActive || !demoPlaying || !route) {
      return undefined;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now) => {
      const dtSec = Math.min(0.06, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const activeRoute = routeRef.current;
      if (!activeRoute) return;

      const navSnap = computeNavigationState(activeRoute, demoDistRef.current, alertDistanceMeters);
      const segAdvisory = navSnap?.currentSegment?.preliminaryAdvisoryKmh;
      const hazAdvisory = navSnap?.activeHazardAlert?.upcomingAdvisoryKmh;
      const targetBaseKmh =
        hazAdvisory && navSnap.activeHazardAlert.distanceAheadM < 130
          ? Math.max(28, hazAdvisory)
          : segAdvisory
            ? Math.max(32, Math.min(68, segAdvisory))
            : 58;

      demoSpeedRef.current += (targetBaseKmh - demoSpeedRef.current) * Math.min(1, dtSec * 2.2);
      const metersPerSec = (demoSpeedRef.current / 3.6) * playbackRate;
      const nextDist = demoDistRef.current + metersPerSec * dtSec;

      if (nextDist >= activeRoute.totalLengthM) {
        demoDistRef.current = activeRoute.totalLengthM;
        setDemoDistM(activeRoute.totalLengthM);
        setDemoSpeedKmh(0);
        setDemoPlaying(false);
        setJourneyCompleted(true);
        return;
      }

      demoDistRef.current = nextDist;
      setDemoDistM(nextDist);
      setDemoSpeedKmh(Math.round(demoSpeedRef.current));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [show3DSimulator, navMode, navActive, demoPlaying, playbackRate, route?.id, alertDistanceMeters]);

  // Cleanly stop any active navigator.geolocation.watchPosition session
  const stopGpsTracking = useCallback(() => {
    if (gpsWatchStopRef.current) {
      gpsWatchStopRef.current();
      gpsWatchStopRef.current = null;
    }
    setGpsState({
      status: 'idle',
      errorType: null,
      rawCoord: null,
      matchedDistM: null,
      headingDeg: null,
      speedKmh: null,
      accuracyMeters: null,
      lowAccuracy: false,
      offCorridorMeters: null,
      message: '',
      detail: '',
    });
  }, []);

  // Directly trigger navigator.geolocation.watchPosition() inside the user click gesture
  // (Live GPS button or Retry GPS button) and immediately halt simulated Demo Drive motion.
  const startGpsTracking = useCallback(() => {
    if (gpsWatchStopRef.current) {
      gpsWatchStopRef.current();
      gpsWatchStopRef.current = null;
    }

    setNavMode('gps');
    setNavActive(true);
    setDemoPlaying(false);
    setFollowEnabled(true);
    setCameraPreset('navigation');
    lastAlertIdRef.current = null;

    setGpsState({
      status: 'acquiring',
      errorType: null,
      rawCoord: null,
      matchedDistM: null,
      headingDeg: null,
      speedKmh: null,
      accuracyMeters: null,
      lowAccuracy: false,
      offCorridorMeters: null,
      message: 'Acquiring live GPS...',
      detail: 'Waiting for genuine browser location fix.',
    });

    gpsWatchStopRef.current = startLiveNavGps({
      onFix: (fix) => {
        const activeRoute = routeRef.current;
        const match = activeRoute ? matchGpsToNavRoute(activeRoute, fix.lon, fix.lat) : null;

        if (match?.isOnCorridor) {
          setGpsState({
            status: 'locked',
            errorType: null,
            rawCoord: [fix.lon, fix.lat],
            matchedDistM: match.distAlongM,
            headingDeg: fix.headingDeg,
            speedKmh: fix.speedKmh,
            accuracyMeters: fix.accuracyMeters,
            lowAccuracy: fix.lowAccuracy,
            offCorridorMeters: match.offCorridorMeters,
            message: fix.lowAccuracy
              ? `Live GPS · Low accuracy (±${fix.accuracyMeters} m)`
              : `Live GPS locked · ±${fix.accuracyMeters} m`,
            detail: `Matched to ${activeRoute.corridorCode}`,
          });
        } else {
          const kmAway = match ? (match.offCorridorMeters / 1000).toFixed(1) : null;
          setGpsState({
            status: 'off_corridor',
            errorType: null,
            rawCoord: [fix.lon, fix.lat],
            matchedDistM: null,
            headingDeg: fix.headingDeg,
            speedKmh: fix.speedKmh,
            accuracyMeters: fix.accuracyMeters,
            lowAccuracy: fix.lowAccuracy,
            offCorridorMeters: match?.offCorridorMeters ?? null,
            message: `Outside assessed corridor · ±${fix.accuracyMeters} m`,
            detail:
              kmAway && activeRoute
                ? `${kmAway} km from ${activeRoute.corridorCode}`
                : 'No assessed corridor at current coordinates',
          });
        }
      },
      onError: (err) => {
        setGpsState({
          status: err.permissionDenied ? 'denied' : 'error',
          errorType: err.errorType || 'POSITION_UNAVAILABLE',
          rawCoord: null,
          matchedDistM: null,
          headingDeg: null,
          speedKmh: null,
          accuracyMeters: null,
          lowAccuracy: false,
          offCorridorMeters: null,
          message: err.title || err.message || 'Location unavailable',
          detail: err.detail || 'Unable to read browser location.',
        });
      },
    });
  }, []);

  // Ensure GPS watch is cleared if entering 3D simulator or unmounting
  useEffect(() => {
    if (show3DSimulator) {
      stopGpsTracking();
    }
  }, [show3DSimulator, stopGpsTracking]);

  useEffect(() => {
    return () => {
      if (gpsWatchStopRef.current) {
        gpsWatchStopRef.current();
        gpsWatchStopRef.current = null;
      }
    };
  }, []);

  // Derive active distance, pose, segment, and upcoming hazard state
  // Strictly isolate Live GPS from Demo Drive so simulated coordinates or advisories NEVER leak!
  const isLiveGpsMode = navMode === 'gps';
  const isPlaybackMode = navMode === 'demo' || navMode === 'replay';
  const isLiveGpsOnCorridor =
    isLiveGpsMode && gpsState.status === 'locked' && gpsState.matchedDistM !== null;
  const isLiveGpsOffCorridor =
    isLiveGpsMode && gpsState.status === 'off_corridor' && gpsState.rawCoord !== null;
  const isLiveGpsDeniedOrError =
    isLiveGpsMode && (gpsState.status === 'denied' || gpsState.status === 'error');
  const isLiveGpsAcquiring = isLiveGpsMode && gpsState.status === 'acquiring';
  const hasActiveCorridorTelemetry = isPlaybackMode || isLiveGpsOnCorridor;

  const activeDistM = isLiveGpsOnCorridor ? gpsState.matchedDistM : isPlaybackMode ? demoDistM : 0;

  const navState = useMemo(
    () => computeNavigationState(route, activeDistM, alertDistanceMeters),
    [route, activeDistM, alertDistanceMeters]
  );

  // Next genuine turn instruction (for destination routes with turn steps)
  const upcomingTurn = useMemo(() => {
    if (!route?.turnInstructions?.length) return null;
    const nextStep = route.turnInstructions.find((st) => st.distM > activeDistM + 15);
    if (!nextStep) return null;
    return {
      ...nextStep,
      distanceAheadM: Math.max(0, Math.round(nextStep.distM - activeDistM)),
    };
  }, [route, activeDistM]);

  // Subtle audio chime + optional English/Tamil voice warning when entering a new upcoming hazard zone
  const activeAlert =
    navActive && hasActiveCorridorTelemetry ? navState?.activeHazardAlert : null;
  useEffect(() => {
    if (!soundEnabled || !navActive) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }
    if (!activeAlert) {
      lastAlertIdRef.current = null;
      return;
    }
    if (soundEnabled && lastAlertIdRef.current !== activeAlert.id) {
      lastAlertIdRef.current = activeAlert.id;
      playHazardChime(audioCtxRef, activeAlert.riskId);
      speakNavigationWarning(activeAlert, audioLanguage);
    }
  }, [activeAlert?.id, soundEnabled, audioLanguage, navActive]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (audioCtxRef.current && typeof audioCtxRef.current.close === 'function') {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  // Camera imperative helper
  const triggerCameraAction = useCallback((type) => {
    setCameraAction((prev) => ({ type, seq: prev.seq + 1 }));
  }, []);

  const handleManualInteract = useCallback(() => {
    setFollowEnabled(false);
  }, []);

  const handleRecenter = useCallback(() => {
    setFollowEnabled(true);
    if (cameraPreset === 'overview') {
      setCameraPreset('navigation');
    } else {
      triggerCameraAction('recenter');
    }
  }, [cameraPreset, triggerCameraAction]);

  const handleToggleCompass = useCallback(() => {
    setOrientationMode((prev) => (prev === 'heading' ? 'north' : 'heading'));
    setFollowEnabled(true);
  }, []);

  const handleRouteOverview = useCallback(() => {
    setFollowEnabled(false);
    setCameraPreset('overview');
    triggerCameraAction('overview');
  }, [triggerCameraAction]);

  // Demo Drive navigation jump helpers
  const handleRestartDemo = useCallback(() => {
    demoDistRef.current = 0;
    setDemoDistM(0);
    setDemoSpeedKmh(52);
    setNavActive(true);
    setDemoPlaying(true);
    setFollowEnabled(true);
    if (cameraPreset === 'overview') setCameraPreset('navigation');
    lastAlertIdRef.current = null;
  }, [cameraPreset]);

  const handleJumpHazard = useCallback(
    (dir) => {
      if (!route?.hazards?.length) return;
      const cur = demoDistRef.current;
      let targetHazard = null;

      if (dir === 'next') {
        targetHazard = route.hazards.find((h) => h.distM > cur + 45) || route.hazards[0];
      } else {
        const earlier = route.hazards.filter((h) => h.distM < cur - 190);
        targetHazard = earlier.length
          ? earlier[earlier.length - 1]
          : route.hazards[route.hazards.length - 1];
      }

      if (targetHazard) {
        const approachDist = Math.max(
          0,
          targetHazard.distM - Math.min(165, alertDistanceMeters - 20)
        );
        demoDistRef.current = approachDist;
        setDemoDistM(approachDist);
        setNavActive(true);
        setFollowEnabled(true);
        if (cameraPreset === 'overview') setCameraPreset('navigation');
      }
    },
    [route, alertDistanceMeters, cameraPreset]
  );

  const handleReturnToDemo = useCallback(() => {
    stopGpsTracking();
    setNavMode('demo');
    setNavActive(true);
    setDemoPlaying(true);
    setFollowEnabled(true);
    setCameraPreset('navigation');
  }, [stopGpsTracking]);

  // Optional secondary 3D simulator view preserved from earlier build
  if (show3DSimulator) {
    return (
      <LiveDrive3DSimulator
        bundle={bundle}
        onBackToNavMap={() => setShow3DSimulator(false)}
      />
    );
  }

  // Telemetry formatting (strict honesty & terminology rules: NEVER "SAFE", ALWAYS "ADVISORY",
  // NEVER present experimental benchmark as legal speed limit, and NEVER leak simulated telemetry into Live GPS)
  const currentSeg = hasActiveCorridorTelemetry ? navState?.currentSegment : null;
  const activeRisk = currentSeg?.driverRisk || DRIVER_RISK_META.unavailable;

  const driverGuidance = useMemo(
    () =>
      hasActiveCorridorTelemetry
        ? computeDriverGuidanceForSegment(currentSeg, vehicleCategory, {
            isNightTime: nightCautionActive,
          })
        : null,
    [hasActiveCorridorTelemetry, currentSeg, vehicleCategory, nightCautionActive]
  );

  const activeVehMeta =
    VEHICLE_CATEGORIES.find((v) => v.id === vehicleCategory) || VEHICLE_CATEGORIES[1];

  const displayedSpeedText = isPlaybackMode
    ? navActive
      ? `${demoSpeedKmh}`
      : '0'
    : gpsState.speedKmh !== null
      ? `${gpsState.speedKmh}`
      : 'Unavailable';

  const isSpeedNumeric = displayedSpeedText !== 'Unavailable';
  const remainingMinutesEst = useMemo(() => {
    if (!navState?.remainingM) return null;
    const speedBasis = isPlaybackMode ? Math.max(28, demoSpeedKmh || 45) : Math.max(30, gpsState.speedKmh || 42);
    return Math.max(1, Math.round((navState.remainingM / 1000 / speedBasis) * 60));
  }, [navState?.remainingM, isPlaybackMode, demoSpeedKmh, gpsState.speedKmh]);

  const vehicleHeading = isLiveGpsMode
    ? gpsState.headingDeg !== null
      ? gpsState.headingDeg
      : isLiveGpsOnCorridor
        ? navState?.bearingDeg || 0
        : 0
    : navState?.bearingDeg || 0;

  const liveVehicleCoord = isLiveGpsMode
    ? isLiveGpsOnCorridor
      ? gpsState.rawCoord || navState?.coord || null
      : null
    : navState?.coord || null;

  // Shared light-theme floating panel classes (crisp white, subtle navy border, soft daytime elevation shadow)
  const floatingCard =
    'border border-[#0F2740]/12 bg-white/95 text-[#0B1F33] shadow-[0_8px_24px_rgba(15,39,64,0.12)] backdrop-blur-md';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#F4F6F4] text-[#0B1F33] select-none">
      {/* 1. FULLSCREEN PERMANENT LIGHT-THEME MAPLIBRE DAYTIME NAVIGATION MAP */}
      <LiveDriveNavMap
        route={route}
        alternativeRoutes={customRoutes}
        onSelectAlternativeRoute={(routeId) => {
          const idx = customRoutes.findIndex((r) => r.id === routeId);
          if (idx >= 0) setSelectedCustomRouteIdx(idx);
        }}
        vehicleCoord={liveVehicleCoord}
        vehicleHeading={vehicleHeading}
        vehicleDistM={hasActiveCorridorTelemetry ? activeDistM : 0}
        currentSegmentId={currentSeg?.id || null}
        upcomingHazards={navActive && hasActiveCorridorTelemetry ? navState?.upcomingHazards || [] : []}
        offCorridorCoord={isLiveGpsOffCorridor ? gpsState.rawCoord : null}
        basemapId={basemapId}
        cameraPreset={cameraPreset}
        orientationMode={orientationMode}
        followEnabled={followEnabled}
        cameraAction={cameraAction}
        onManualInteract={handleManualInteract}
        onBearingChange={setMapBearing}
      />

      {/* 2. TOP HUD BAR: TOP-LEFT (Back, Highway & Direction Cue) | TOP-CENTRE (Hazard Alert) | TOP-RIGHT (Demo/Live GPS) */}
      <div className="pointer-events-none absolute inset-x-0 top-2.5 sm:top-3.5 z-20 flex flex-col gap-2 px-2.5 sm:px-4">
        <div className="flex items-start justify-between gap-2">
          {/* TOP LEFT: Back button + Current highway + Direction cue */}
          <div className="pointer-events-auto flex flex-col items-start gap-1.5 min-w-0 max-w-[60%] sm:max-w-[44%]">
            <div className="flex items-center gap-1.5 max-w-full">
              <button
                type="button"
                onClick={() => setActiveNav('overview')}
                aria-label="Back to Overview map"
                className={`st-interactive flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors hover:border-[#10B981]/60 hover:text-[#047857] cursor-pointer ${floatingCard}`}
              >
                <ArrowLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setRoutePanelOpen((o) => !o);
                  setLayersPanelOpen(false);
                }}
                className={`st-interactive inline-flex h-9 min-w-0 items-center gap-1.5 rounded-xl px-2.5 sm:px-3 text-left transition-colors hover:border-[#1A73E8]/50 cursor-pointer ${floatingCard}`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#20D99A] ring-2 ring-[#20D99A]/25" />
                <span className="font-display text-xs sm:text-sm font-extrabold tracking-tight text-[#0B1F33] shrink-0">
                  {route?.corridorCode || bundle?.corridor?.code || 'NH-332'}
                </span>
                <span className="hidden md:inline text-[#0F2740]/20">·</span>
                <span className="hidden md:inline truncate text-[11px] font-semibold text-[#334E68]">
                  {route ? `${route.sourceLabel} → ${route.destinationLabel}` : bundle?.corridor?.name}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#627D98]" />
              </button>
            </div>

            {/* Clean Direction / Turn Instruction Strip (derived honestly from road geometry & routing steps) */}
            {navActive && hasActiveCorridorTelemetry && (
              <div className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[#10B981]/30 bg-white/95 px-2.5 py-1 text-[11px] font-bold text-[#0B1F33] shadow-[0_6px_18px_rgba(15,39,64,0.10)] backdrop-blur-md">
                <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md bg-[#1A73E8]/12 text-[#1A73E8]">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </span>
                <span className="truncate">
                  {upcomingTurn
                    ? `${upcomingTurn.instruction} · in ${formatDistanceRemaining(upcomingTurn.distanceAheadM)}`
                    : navState?.directionCue || 'Follow route'}
                </span>
              </div>
            )}

            {/* Night Caution Banner (when evening/night or NightSight caution active) */}
            {nightCautionActive && (
              <div className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[#6366F1]/35 bg-[#EEF2FF]/95 px-2.5 py-1 text-[10.5px] font-bold text-[#3730A3] shadow-sm backdrop-blur-md">
                <Moon className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" />
                <span className="truncate">Night Visibility Caution · Keep speed within headlight stopping distance</span>
              </div>
            )}
          </div>

          {/* TOP RIGHT: Explicit 3-Mode Switcher (Demo / Replay / Live GPS) + Honest Mode Banner */}
          <div className="pointer-events-auto flex flex-col items-end gap-1.5 shrink-0">
            <div
              role="group"
              aria-label="Navigation mode switcher"
              className={`flex items-center rounded-xl p-0.5 ${floatingCard}`}
            >
              <button
                type="button"
                onClick={() => {
                  stopGpsTracking();
                  setNavMode('demo');
                  setJourneyCompleted(false);
                }}
                className={`st-interactive inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors cursor-pointer ${
                  navMode === 'demo'
                    ? 'bg-[#10B981]/14 text-[#047857]'
                    : 'text-[#627D98] hover:text-[#0B1F33]'
                }`}
              >
                <Navigation className="h-3 w-3" />
                <span>Demo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopGpsTracking();
                  setNavMode('replay');
                  setJourneyCompleted(false);
                }}
                className={`st-interactive inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors cursor-pointer ${
                  navMode === 'replay'
                    ? 'bg-[#7C3AED]/14 text-[#6D28D9]'
                    : 'text-[#627D98] hover:text-[#0B1F33]'
                }`}
              >
                <History className="h-3 w-3" />
                <span>Replay</span>
              </button>
              <button
                type="button"
                onClick={startGpsTracking}
                className={`st-interactive inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors cursor-pointer ${
                  navMode === 'gps'
                    ? 'bg-[#1A73E8]/14 text-[#1A73E8]'
                    : 'text-[#627D98] hover:text-[#0B1F33]'
                }`}
              >
                <Radio className="h-3 w-3" />
                <span>Live GPS</span>
              </button>
            </div>

            {/* Clear Mode / GPS Status Badge */}
            {navMode === 'demo' ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#D97706]/30 bg-[#FFFBEB]/95 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[#9A6700] shadow-sm backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
                <span>SIMULATED DEMONSTRATION MODE · {activeVehMeta.shortLabel}</span>
              </div>
            ) : navMode === 'replay' ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#7C3AED]/30 bg-[#F5F3FF]/95 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[#6D28D9] shadow-sm backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-[#7C3AED]" />
                <span>RECORDED JOURNEY REPLAY · {activeVehMeta.shortLabel}</span>
              </div>
            ) : (
              <div
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-[10px] font-bold shadow-sm backdrop-blur-md ${
                  gpsState.status === 'locked'
                    ? 'border-[#10B981]/35 bg-[#ECFDF5]/95 text-[#047857]'
                    : gpsState.status === 'off_corridor'
                      ? 'border-[#1A73E8]/35 bg-[#EBF3FE]/95 text-[#1A73E8]'
                      : gpsState.status === 'denied' || gpsState.status === 'error'
                        ? 'border-[#E11D48]/35 bg-[#FFF1F2]/95 text-[#BE123C]'
                        : 'border-[#D97706]/35 bg-[#FFFBEB]/95 text-[#9A6700]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    gpsState.status === 'locked'
                      ? 'bg-[#10B981]'
                      : gpsState.status === 'off_corridor'
                        ? 'bg-[#1A73E8]'
                        : gpsState.status === 'denied' || gpsState.status === 'error'
                          ? 'bg-[#E11D48]'
                          : 'bg-[#F59E0B] animate-pulse'
                  }`}
                />
                <span>LIVE GPS MODE · {gpsState.message || 'Active'}</span>
              </div>
            )}
          </div>
        </div>

        {/* TOP CENTRE: COLOURFUL, CLEAR UPCOMING HAZARD WARNING (Or Live GPS Status Banner) */}
        <div className="flex justify-center px-1">
          {isLiveGpsDeniedOrError ? (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-[#FF4757]/40 bg-white/98 px-3.5 py-2.5 text-xs shadow-[0_10px_30px_rgba(190,18,60,0.16)] backdrop-blur-md max-w-lg">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFE4E6] text-[#E11D48]">
                <TriangleAlert className="h-4 w-4" />
              </div>
              <div className="flex-1 min-w-[200px] text-left">
                <div className="font-bold text-[#BE123C]">{gpsState.message}</div>
                <div className="mt-0.5 text-[11px] leading-snug text-[#475569]">
                  {gpsState.detail || 'Simulated coordinates and speed advisories are disabled.'}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={startGpsTracking}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1A73E8] px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#1557B0] transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Retry GPS</span>
                </button>
                <button
                  type="button"
                  onClick={handleReturnToDemo}
                  className="rounded-lg border border-[#0F2740]/15 bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-bold text-[#0B1F33] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                >
                  Demo Drive
                </button>
              </div>
            </div>
          ) : isLiveGpsOffCorridor ? (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-[#1A73E8]/35 bg-white/98 px-3.5 py-2.5 text-xs shadow-[0_10px_28px_rgba(15,39,64,0.14)] backdrop-blur-md max-w-lg">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EBF3FE] text-[#1A73E8]">
                <Radio className="h-4 w-4" />
              </div>
              <div className="text-left">
                <div className="font-bold text-[#0B1F33]">Outside assessed corridor</div>
                <div className="text-[11px] text-[#475569]">
                  Live location ({gpsState.rawCoord[1].toFixed(5)}, {gpsState.rawCoord[0].toFixed(5)}) · Accuracy ±
                  {gpsState.accuracyMeters} m{gpsState.detail ? ` · ${gpsState.detail}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRouteOverview}
                  className="rounded-lg border border-[#0F2740]/15 bg-[#F1F5F9] px-2.5 py-1 text-[11px] font-bold text-[#0B1F33] hover:bg-[#E2E8F0] cursor-pointer"
                >
                  View Corridor
                </button>
                <button
                  type="button"
                  onClick={handleReturnToDemo}
                  className="rounded-lg bg-[#10B981] px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-[#059669] cursor-pointer"
                >
                  Demo Drive
                </button>
              </div>
            </div>
          ) : activeAlert ? (
            (() => {
              const alertRisk = DRIVER_RISK_META[activeAlert.riskId] || DRIVER_RISK_META.caution;
              const isMappedGeometry = activeAlert.dataOrigin === 'mapped_geometry';
              return (
                <div
                  style={{ borderColor: alertRisk.color }}
                  className="pointer-events-auto flex items-center gap-3 rounded-2xl border-2 bg-white/98 px-3.5 py-2 shadow-[0_12px_30px_rgba(15,39,64,0.16)] backdrop-blur-md max-w-[92vw] sm:max-w-lg transition-all"
                >
                  <div
                    style={{ backgroundColor: alertRisk.color }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                  >
                    <HazardIcon kind={activeAlert.kind} className="h-4.5 w-4.5" />
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-[13px] font-extrabold text-[#0B1F33]">
                      <span className="truncate">{activeAlert.title}</span>
                      <span
                        style={{
                          backgroundColor: alertRisk.softBg,
                          color: alertRisk.textColor,
                        }}
                        className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums"
                      >
                        {activeAlert.distanceAheadM} m
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#334E68]">
                      {activeAlert.upcomingAdvisoryKmh != null ? (
                        <span>
                          Upcoming advisory{' '}
                          <strong className="font-extrabold text-[#0B1F33] tabular-nums">
                            {activeAlert.upcomingAdvisoryKmh} km/h
                          </strong>
                        </span>
                      ) : (
                        <span>{activeAlert.label || 'Caution advised ahead'}</span>
                      )}
                      <span className="text-[#0F2740]/20">·</span>
                      <span className="text-[10px] font-bold tracking-wide uppercase text-[#627D98]">
                        {isMappedGeometry || activeAlert.dataOrigin === 'CONNECTED_BACKEND'
                          ? 'Mapped OSM hazard'
                          : 'Demo preview alert'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : null}
        </div>
      </div>

      {/* 3. V10 DESTINATION JOURNEY SETUP & CORRIDOR PANEL */}
      <AnimatePresence>
        {routePanelOpen && (
          <LiveDriveJourneyPlanner
            corridors={corridors}
            activeCorridorId={activeCorridorId}
            selectCorridor={selectCorridor}
            bundle={bundle}
            direction={direction}
            setDirection={setDirection}
            startSegNum={startSegNum}
            setStartSegNum={setStartSegNum}
            endSegNum={endSegNum}
            setEndSegNum={setEndSegNum}
            vehicleCategory={vehicleCategory}
            setVehicleCategory={setVehicleCategory}
            customRoutes={customRoutes}
            selectedCustomRouteIdx={selectedCustomRouteIdx}
            onCustomRoutesCalculated={(routes) => {
              setCustomRoutes(routes);
              setSelectedCustomRouteIdx(0);
              setJourneyCompleted(false);
              setFollowEnabled(false);
              setCameraPreset('overview');
            }}
            onSelectCustomRouteIndex={(idx) => setSelectedCustomRouteIdx(idx)}
            onClearCustomRoute={() => {
              setCustomRoutes([]);
              setSelectedCustomRouteIdx(0);
            }}
            onStartLiveGps={() => startGpsTracking()}
            onStartReplay={() => {
              stopGpsTracking();
              setNavMode('replay');
              setNavActive(true);
              setDemoPlaying(true);
              setFollowEnabled(true);
              setCameraPreset('navigation');
            }}
            onStartDemoDrive={() => {
              stopGpsTracking();
              setNavMode('demo');
              setNavActive(true);
              setDemoPlaying(true);
              setFollowEnabled(true);
              setCameraPreset('navigation');
            }}
            onViewOverview={handleRouteOverview}
            onClose={() => setRoutePanelOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* 4. RIGHT-SIDE VERTICAL FLOATING NAVIGATION CONTROL RAIL (Crisp White Controls) */}
      <div className="pointer-events-auto absolute right-2.5 sm:right-4 top-1/2 z-20 -translate-y-1/2 flex flex-col items-end gap-1.5">
        {/* Map & Camera Options Popover (Permanent Light Map + Satellite Imagery — NO dark theme!) */}
        <AnimatePresence>
          {layersPanelOpen && (
            <motion.div
              key="livedrive-layers-panel"
              variants={reducedMotion ? undefined : POPOVER_VARIANTS}
              initial={reducedMotion ? false : 'initial'}
              animate="animate"
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: MOTION_DURATION.popover, ease: MOTION_EASE.gentle }
              }
              className={`mb-1 w-60 rounded-2xl p-3 text-xs space-y-3 ${floatingCard}`}
            >
            <div className="flex items-center justify-between">
              <span className="font-display font-extrabold text-[#0B1F33]">Map & Navigation</span>
              <button
                type="button"
                onClick={() => setLayersPanelOpen(false)}
                className="text-[#627D98] hover:text-[#0B1F33] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Map Type (Daytime Street Map vs Satellite Imagery — zero dark map / zero theme switch) */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#627D98]">
                Map Detail
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.values(NAV_BASEMAP_STYLES).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setBasemapId(st.id)}
                    className={`rounded-lg border py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                      basemapId === st.id
                        ? 'border-[#1A73E8]/50 bg-[#EBF3FE] text-[#1A73E8]'
                        : 'border-[#0F2740]/10 bg-[#F8FAFC] text-[#334E68] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3 Camera Presets */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#627D98]">
                Camera View
              </div>
              <div className="grid grid-cols-1 gap-1">
                {[
                  { id: 'navigation', label: 'Navigation perspective (3D)' },
                  { id: 'topdown', label: 'Top-down route' },
                  { id: 'overview', label: 'Full corridor overview' },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setCameraPreset(preset.id);
                      setFollowEnabled(preset.id !== 'overview');
                    }}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      cameraPreset === preset.id
                        ? 'border-[#10B981]/50 bg-[#ECFDF5] text-[#047857]'
                        : 'border-[#0F2740]/10 bg-[#F8FAFC] text-[#334E68] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <span>{preset.label}</span>
                    {cameraPreset === preset.id && <Check className="h-3.5 w-3.5 text-[#10B981]" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Configurable Hazard Alert Distance */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#627D98]">
                Hazard Alert Distance
              </div>
              <div className="grid grid-cols-3 gap-1">
                {[150, 220, 350].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setAlertDistanceMeters(m)}
                    className={`rounded-lg border py-1 text-[11px] font-bold tabular-nums cursor-pointer ${
                      alertDistanceMeters === m
                        ? 'border-[#D97706]/45 bg-[#FFFBEB] text-[#9A6700]'
                        : 'border-[#0F2740]/10 bg-[#F8FAFC] text-[#627D98] hover:text-[#0B1F33]'
                    }`}
                  >
                    {m} m
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Secondary 3D Simulator Toggle */}
            <div className="border-t border-[#0F2740]/10 pt-2">
              <button
                type="button"
                onClick={() => {
                  setLayersPanelOpen(false);
                  setShow3DSimulator(true);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#0F2740]/12 bg-[#F8FAFC] py-1.5 text-[11px] font-bold text-[#334E68] hover:bg-[#F1F5F9] hover:text-[#0B1F33] transition-colors cursor-pointer"
              >
                <Box className="h-3.5 w-3.5 text-[#1A73E8]" />
                <span>Open Optional 3D Sim Mode</span>
              </button>
            </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Right Control Stack */}
        <div className="flex flex-col gap-1.5">
          {/* Re-centre Vehicle (Highlighted in Google Blue when auto-follow paused) */}
          <button
            type="button"
            onClick={handleRecenter}
            title={followEnabled ? 'Following vehicle' : 'Re-centre on vehicle'}
            aria-label="Re-centre vehicle"
            className={`st-interactive flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border transition-all cursor-pointer ${
              !followEnabled
                ? 'border-[#1A73E8] bg-[#1A73E8] text-white shadow-[0_6px_18px_rgba(26,115,232,0.36)] ring-2 ring-[#1A73E8]/30 scale-105'
                : `${floatingCard} text-[#10B981] hover:border-[#10B981]/50`
            }`}
          >
            <Crosshair className="h-4.5 w-4.5" />
          </button>

          {/* Zoom In / Zoom Out */}
          <div className={`flex flex-col overflow-hidden rounded-xl ${floatingCard}`}>
            <button
              type="button"
              onClick={() => triggerCameraAction('zoomIn')}
              title="Zoom in"
              aria-label="Zoom in"
              className="st-interactive flex h-9 w-9 sm:h-9.5 sm:w-10 items-center justify-center border-b border-[#0F2740]/10 text-[#0B1F33] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => triggerCameraAction('zoomOut')}
              title="Zoom out"
              aria-label="Zoom out"
              className="st-interactive flex h-9 w-9 sm:h-9.5 sm:w-10 items-center justify-center text-[#0B1F33] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <Minus className="h-4 w-4" />
            </button>
          </div>

          {/* Compass (Toggles Heading-Up vs North-Up and rotates live with map bearing) */}
          <button
            type="button"
            onClick={handleToggleCompass}
            title={
              orientationMode === 'heading'
                ? 'Heading-Up (Click for North-Up)'
                : 'North-Up (Click for Heading-Up)'
            }
            aria-label="Toggle compass orientation mode"
            className={`st-interactive flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              orientationMode === 'north'
                ? 'border border-[#1A73E8]/45 bg-[#EBF3FE] text-[#1A73E8] shadow-[0_6px_18px_rgba(15,39,64,0.12)]'
                : `${floatingCard} text-[#0B1F33] hover:bg-[#F8FAFC]`
            }`}
          >
            <Compass
              className="h-4.5 w-4.5 transition-transform duration-100"
              style={{ transform: `rotate(${-mapBearing}deg)` }}
            />
          </button>

          {/* Map Detail & Camera Presets */}
          <button
            type="button"
            onClick={() => {
              setLayersPanelOpen((o) => !o);
              setRoutePanelOpen(false);
            }}
            title="Map detail, camera view & alert settings"
            aria-label="Open map layers and navigation settings"
            className={`st-interactive flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              layersPanelOpen
                ? 'border border-[#10B981]/50 bg-[#ECFDF5] text-[#047857] shadow-[0_6px_18px_rgba(15,39,64,0.12)]'
                : `${floatingCard} text-[#0B1F33] hover:bg-[#F8FAFC]`
            }`}
          >
            <Layers className="h-4 w-4" />
          </button>

          {/* Sound Toggle (Hazard Chime + Voice) */}
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? 'Mute voice & hazard chimes' : 'Enable voice & hazard alerts'}
            aria-label={soundEnabled ? 'Mute voice and hazard chimes' : 'Enable voice and hazard alerts'}
            className={`st-interactive flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              soundEnabled
                ? 'border border-[#10B981]/45 bg-[#ECFDF5] text-[#047857] shadow-[0_6px_18px_rgba(15,39,64,0.12)]'
                : `${floatingCard} text-[#627D98] hover:text-[#0B1F33]`
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {/* English / Tamil Voice Language Toggle */}
          <button
            type="button"
            onClick={() => setAudioLanguage((l) => (l === 'en' ? 'ta' : 'en'))}
            title={audioLanguage === 'en' ? 'Switch audio warnings to Tamil (தமிழ்)' : 'Switch audio warnings to English'}
            aria-label="Toggle English or Tamil audio warnings"
            className={`st-interactive flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl text-[10.5px] font-extrabold transition-colors cursor-pointer ${
              audioLanguage === 'ta'
                ? 'border border-[#1A73E8]/45 bg-[#EBF3FE] text-[#1A73E8] shadow-sm'
                : `${floatingCard} text-[#334E68] hover:text-[#0B1F33]`
            }`}
          >
            {audioLanguage === 'ta' ? 'தமி' : 'EN'}
          </button>

          {/* Night Caution Toggle (Integrates NightSight caution into Live Drive) */}
          <button
            type="button"
            onClick={() => setNightCautionActive((n) => !n)}
            title={nightCautionActive ? 'Disable NightSight caution banner' : 'Enable NightSight visibility caution'}
            aria-label="Toggle nighttime visibility caution"
            className={`st-interactive flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              nightCautionActive
                ? 'border border-[#6366F1]/45 bg-[#EEF2FF] text-[#4338CA] shadow-sm'
                : `${floatingCard} text-[#627D98] hover:text-[#0B1F33]`
            }`}
          >
            <Moon className="h-4 w-4" />
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen navigation'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className={`st-interactive flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl transition-colors hover:border-[#10B981]/50 hover:text-[#047857] cursor-pointer ${floatingCard}`}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* 5. BOTTOM DRIVER TELEMETRY & CONTROLS DOCK (Clean White Floating Card, Prominent Speed, Surrounding Map Clearly Visible) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-2.5 sm:bottom-3.5 z-20 flex flex-col items-center gap-1.5 px-2.5 sm:px-4">
        {/* Compact Risk Legend Pill + Floating Re-centre CTA when panned */}
        <div className="pointer-events-auto flex w-full max-w-3xl items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLegendExpanded((v) => !v)}
              className={`sm:hidden inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-bold text-[#0B1F33] cursor-pointer ${floatingCard}`}
            >
              <MapIcon className="h-3 w-3 text-[#10B981]" />
              <span>Risk key</span>
            </button>

            <div
              className={`${
                legendExpanded ? 'flex' : 'hidden sm:flex'
              } flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl px-2.5 py-1 text-[10px] font-bold text-[#334E68] ${floatingCard}`}
            >
              {RISK_LEGEND_ITEMS.map((item) => (
                <span key={item.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0 ring-1 ring-[#0F2740]/20"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.shortLabel}</span>
                </span>
              ))}
            </div>
          </div>

          <AnimatePresence>
            {!followEnabled && (
              <motion.button
                key="live-drive-recenter-pill"
                type="button"
                onClick={handleRecenter}
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.95 }}
                transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
                className="st-interactive inline-flex items-center gap-1.5 rounded-xl bg-[#1A73E8] px-3 py-1.5 text-[11px] font-bold text-white shadow-[0_6px_18px_rgba(26,115,232,0.34)] hover:bg-[#1557B0] transition-colors cursor-pointer"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Re-centre</span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Main White Floating Driver Telemetry Card */}
        <div
          className={`pointer-events-auto w-full max-w-3xl rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 ${floatingCard}`}
        >
          {/* Route Progress Micro-Bar */}
          {hasActiveCorridorTelemetry && (
            <div className="mb-2 h-1 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className="h-full rounded-full bg-[#10B981] transition-all duration-150"
                style={{ width: `${Math.min(100, navState?.progressPct || 0)}%` }}
              />
            </div>
          )}

          {journeyCompleted && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#10B981]/35 bg-[#ECFDF5] px-3 py-1.5 text-xs font-bold text-[#047857]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                <span>Arrived at {route?.destinationLabel || 'Destination'}</span>
              </span>
              <button
                type="button"
                onClick={handleRestartDemo}
                className="rounded-lg bg-[#10B981] px-2.5 py-0.5 text-[11px] text-white cursor-pointer"
              >
                Replay
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
            {/* Prominent Speed Trio: Current Speed | Verified/OSM Posted | Driver Guidance (Suppressed when unverified) */}
            <div className="flex items-center gap-2 sm:gap-2.5">
              {/* 1. Current Vehicle Speed */}
              <div className="flex flex-col items-center justify-center rounded-xl border border-[#0F2740]/12 bg-[#F1F5F9] px-2.5 py-1.5 min-w-[70px] sm:min-w-[82px]">
                <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#627D98]">
                  {navMode === 'demo' ? 'Sim Speed' : navMode === 'replay' ? 'Replay' : 'GPS Speed'}
                </span>
                <span
                  className={`font-display font-extrabold leading-tight tabular-nums ${
                    isSpeedNumeric
                      ? 'text-2xl sm:text-[26px] text-[#0B1F33]'
                      : 'text-[11px] sm:text-xs text-[#627D98] py-1.5'
                  }`}
                >
                  {displayedSpeedText}
                </span>
                {isSpeedNumeric && (
                  <span className="text-[9px] font-bold uppercase text-[#627D98]">km/h</span>
                )}
              </div>

              {/* 2. Verified Posted vs OSM Recorded Limit (Clearly separated — never pretends OSM/benchmark is legal!) */}
              <div className="flex flex-col items-center justify-center rounded-xl border-2 border-[#0F2740]/16 bg-white px-2.5 py-1.5 min-w-[68px] sm:min-w-[78px]">
                <span className="text-[8.5px] font-extrabold uppercase tracking-wider text-[#627D98]">
                  {driverGuidance?.verifiedPostedLimitKmh !== null &&
                  driverGuidance?.verifiedPostedLimitKmh !== undefined
                    ? 'Verified Limit'
                    : 'OSM Recorded'}
                </span>
                <span
                  className={`font-display font-extrabold leading-tight tabular-nums ${
                    (driverGuidance?.verifiedPostedLimitKmh ?? driverGuidance?.osmRecordedSpeedKmh) !== null &&
                    (driverGuidance?.verifiedPostedLimitKmh ?? driverGuidance?.osmRecordedSpeedKmh) !== undefined
                      ? 'text-xl sm:text-2xl text-[#0B1F33]'
                      : 'text-[10.5px] text-[#627D98] py-1.5'
                  }`}
                >
                  {driverGuidance?.verifiedPostedLimitKmh ??
                    driverGuidance?.osmRecordedSpeedKmh ??
                    (hasActiveCorridorTelemetry ? 'Unverified' : '--')}
                </span>
                {(driverGuidance?.verifiedPostedLimitKmh ?? driverGuidance?.osmRecordedSpeedKmh) !== null &&
                  (driverGuidance?.verifiedPostedLimitKmh ?? driverGuidance?.osmRecordedSpeedKmh) !== undefined && (
                    <span className="text-[8.5px] font-bold uppercase text-[#627D98]">
                      {driverGuidance?.verifiedPostedLimitKmh ? 'legal' : 'osm tag'}
                    </span>
                  )}
              </div>

              {/* 3. Driver Guidance — Suppresses numerical target cleanly when evidence is insufficient */}
              <div
                style={{
                  borderColor: driverGuidance?.numericalGuidanceSuppressed ? '#CBD5E1' : activeRisk.border,
                  backgroundColor: driverGuidance?.numericalGuidanceSuppressed ? '#F8FAFC' : activeRisk.softBg,
                }}
                title={driverGuidance?.suppressionReason || driverGuidance?.cautionMessage || ''}
                className="flex flex-col items-center justify-center rounded-xl border px-2.5 py-1.5 min-w-[78px] sm:min-w-[92px]"
              >
                <span
                  style={{
                    color: driverGuidance?.numericalGuidanceSuppressed ? '#475569' : activeRisk.textColor,
                  }}
                  className="text-[8.5px] font-extrabold uppercase tracking-wider"
                >
                  {driverGuidance?.numericalGuidanceSuppressed ? 'Caution Only' : 'Advisory'}
                </span>
                <span
                  className={`font-display font-extrabold leading-tight tabular-nums ${
                    !driverGuidance?.numericalGuidanceSuppressed &&
                    driverGuidance?.advisorySpeedKmh !== null &&
                    driverGuidance?.advisorySpeedKmh !== undefined
                      ? 'text-xl sm:text-2xl text-[#0B1F33]'
                      : 'text-[10.5px] text-[#475569] py-1.5'
                  }`}
                >
                  {driverGuidance?.numericalGuidanceSuppressed
                    ? 'Suppressed'
                    : driverGuidance?.advisorySpeedKmh !== null &&
                        driverGuidance?.advisorySpeedKmh !== undefined
                      ? driverGuidance.advisorySpeedKmh
                      : hasActiveCorridorTelemetry
                        ? 'Caution'
                        : '--'}
                </span>
                {!driverGuidance?.numericalGuidanceSuppressed &&
                  driverGuidance?.advisorySpeedKmh !== null &&
                  driverGuidance?.advisorySpeedKmh !== undefined && (
                    <span style={{ color: activeRisk.textColor }} className="text-[8.5px] font-extrabold">
                      km/h · {activeVehMeta.shortLabel}
                    </span>
                  )}
              </div>
            </div>

            {/* Active Road Segment + Plain Caution + ETA & Remaining Distance */}
            <div className="min-w-[140px] flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  style={{
                    backgroundColor: isLiveGpsOffCorridor
                      ? '#1A73E8'
                      : isLiveGpsDeniedOrError
                        ? '#E11D48'
                        : activeRisk.color,
                  }}
                  className="h-2.5 w-2.5 rounded-full shrink-0 ring-1 ring-[#0F2740]/20"
                />
                <span className="text-xs sm:text-sm font-extrabold text-[#0B1F33] truncate">
                  {currentSeg
                    ? `Seg ${currentSeg.segmentNumber} · ${currentSeg.roadContext}`
                    : isLiveGpsOffCorridor
                      ? 'Off-route / Outside assessed corridor'
                      : isLiveGpsDeniedOrError
                        ? gpsState.message
                        : isLiveGpsAcquiring
                          ? 'Acquiring live GPS...'
                          : 'Route Ready'}
                </span>
              </div>

              {driverGuidance?.numericalGuidanceSuppressed && (
                <div className="mt-0.5 text-[10.5px] font-semibold text-[#92400E] truncate">
                  {driverGuidance.cautionMessage}
                </div>
              )}

              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#475569]">
                {isLiveGpsOffCorridor ? (
                  <>
                    <span className="font-bold text-[#1A73E8] tabular-nums">
                      GPS ±{gpsState.accuracyMeters} m · Reroute ready
                    </span>
                    <span className="text-[#0F2740]/20">·</span>
                    <span className="font-semibold text-[#0B1F33] tabular-nums">
                      {gpsState.rawCoord[1].toFixed(4)}, {gpsState.rawCoord[0].toFixed(4)}
                    </span>
                  </>
                ) : isLiveGpsDeniedOrError ? (
                  <span className="font-medium text-[#627D98]">
                    Live GPS inactive · No simulated data displayed
                  </span>
                ) : isLiveGpsAcquiring ? (
                  <span className="font-medium text-[#627D98]">
                    Waiting for genuine device GPS coordinates
                  </span>
                ) : (
                  <>
                    <span style={{ color: activeRisk.textColor }} className="font-extrabold">
                      {activeRisk.label}
                    </span>
                    {isLiveGpsOnCorridor && gpsState.accuracyMeters !== null && (
                      <>
                        <span className="text-[#0F2740]/20">·</span>
                        <span className="font-bold text-[#047857] tabular-nums">
                          GPS ±{gpsState.accuracyMeters} m
                        </span>
                      </>
                    )}
                    <span className="text-[#0F2740]/20">·</span>
                    <span className="font-bold text-[#0B1F33] tabular-nums">
                      {formatDistanceRemaining(navState?.remainingM)} left
                    </span>
                    {remainingMinutesEst !== null && (
                      <>
                        <span className="text-[#0F2740]/20">·</span>
                        <span className="font-bold text-[#1A73E8] tabular-nums">
                          ETA ~{remainingMinutesEst} min
                        </span>
                      </>
                    )}
                    <span className="hidden md:inline text-[#0F2740]/20">·</span>
                    <span className="hidden md:inline font-semibold text-[#627D98] tabular-nums">
                      {Math.round(navState?.progressPct || 0)}%
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Plan Trip + Start / End Navigation Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setRoutePanelOpen((o) => !o);
                  setLayersPanelOpen(false);
                }}
                className="st-interactive inline-flex h-9 items-center gap-1 rounded-xl border border-[#1A73E8]/35 bg-[#EBF3FE] px-2.5 text-xs font-extrabold text-[#1A73E8] hover:bg-[#DBEAFE] transition-colors cursor-pointer"
              >
                <Route className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Plan Trip</span>
              </button>
              {navActive ? (
                <button
                  type="button"
                  onClick={() => {
                    setNavActive(false);
                    setDemoPlaying(false);
                    if (navMode === 'gps') {
                      stopGpsTracking();
                    }
                    handleRouteOverview();
                  }}
                  className="st-interactive inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#FF4757]/40 bg-[#FFF1F2] px-3 text-xs font-extrabold text-[#BE123C] hover:bg-[#FFE4E6] transition-colors cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>End</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (navMode === 'gps') {
                      startGpsTracking();
                      return;
                    }
                    setNavActive(true);
                    setJourneyCompleted(false);
                    setFollowEnabled(true);
                    setCameraPreset('navigation');
                    if (route && demoDistRef.current >= route.totalLengthM - 10) {
                      demoDistRef.current = 0;
                      setDemoDistM(0);
                    }
                    setDemoPlaying(true);
                  }}
                  className="st-interactive inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#059669] transition-colors cursor-pointer"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>Start</span>
                </button>
              )}
            </div>
          </div>

          {/* Demo / Replay Playback Controls Bar (Clean Light Surface) */}
          {isPlaybackMode && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#0F2740]/10 pt-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!navActive) {
                      setNavActive(true);
                      setFollowEnabled(true);
                      setCameraPreset('navigation');
                      setDemoPlaying(true);
                    } else {
                      setDemoPlaying((p) => !p);
                    }
                  }}
                  className="st-interactive inline-flex h-7 items-center gap-1 rounded-lg bg-[#ECFDF5] border border-[#10B981]/35 px-2.5 text-[11px] font-extrabold text-[#047857] hover:bg-[#D1FAE5] transition-colors cursor-pointer"
                >
                  {demoPlaying && navActive ? (
                    <>
                      <Pause className="h-3 w-3" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3" />
                      <span>{demoDistM > 5 ? 'Resume' : 'Start'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleRestartDemo}
                  title="Restart route from beginning"
                  className="st-interactive inline-flex h-7 items-center gap-1 rounded-lg border border-[#0F2740]/12 bg-[#F8FAFC] px-2 text-[11px] font-bold text-[#334E68] hover:bg-[#F1F5F9] hover:text-[#0B1F33] cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span className="hidden xs:inline">Restart</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleJumpHazard('prev')}
                  title="Previous hazard zone"
                  className="st-interactive inline-flex h-7 items-center gap-1 rounded-lg border border-[#0F2740]/12 bg-[#F8FAFC] px-2 text-[11px] font-bold text-[#334E68] hover:bg-[#F1F5F9] hover:text-[#0B1F33] cursor-pointer"
                >
                  <SkipBack className="h-3 w-3" />
                  <span className="hidden md:inline">Prev hazard</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleJumpHazard('next')}
                  title="Next hazard zone"
                  className="st-interactive inline-flex h-7 items-center gap-1 rounded-lg border border-[#0F2740]/12 bg-[#F8FAFC] px-2 text-[11px] font-bold text-[#334E68] hover:bg-[#F1F5F9] hover:text-[#0B1F33] cursor-pointer"
                >
                  <SkipForward className="h-3 w-3" />
                  <span className="hidden sm:inline">Next hazard</span>
                </button>
              </div>

              {/* Playback Speed Multipliers: 1x | 2x | 5x */}
              <div className="flex items-center gap-1">
                <span className="hidden sm:inline mr-1 text-[10px] font-bold text-[#627D98]">
                  Demo pace
                </span>
                {[1, 2, 5].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    className={`st-interactive h-7 min-w-[30px] rounded-lg px-2 text-[11px] font-extrabold tabular-nums transition-colors cursor-pointer ${
                      playbackRate === rate
                        ? 'bg-[#1A73E8] text-white shadow-sm'
                        : 'border border-[#0F2740]/12 bg-[#F8FAFC] text-[#475569] hover:text-[#0B1F33]'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
