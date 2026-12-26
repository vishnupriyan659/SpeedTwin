import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Moon, RotateCcw, X } from 'lucide-react';
import {
  DRIVER_RISK_META,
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
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import { isBackendConfigured, speedtwinApi } from '../services/speedtwinApiClient.js';
import { syncPendingOfflineObservations } from '../offline/offlineSyncManager.ts';
import { useAppStore } from '../store/useAppStore.js';
import LiveDriveNavMap from './LiveDriveNavMap.jsx';
import LiveDriveJourneyPlanner from './LiveDriveJourneyPlanner.jsx';
import LiveDriveSpeedConsole from './livedrive/LiveDriveSpeedConsole.jsx';
import {
  AudioWavesIcon,
  CameraPerspectiveIcon,
  CompassDialIcon,
  FitRouteIcon,
  FoldedRouteMapIcon,
  FullscreenFrameIcon,
  IllustratedHazardEmblem,
  MoreInstrumentsIcon,
  NavDirectionSignIcon,
  RecenterPointerIcon,
  SatelliteLayersIcon,
  ZoomIcon,
} from './livedrive/LiveDriveIcons.jsx';

const LiveDrive3DSimulator = FEATURE_FLAGS.ENABLE_LIVE_DRIVE_3D_SIMULATOR
  ? React.lazy(() => import('./LiveDrive3DSimulator.jsx'))
  : null;

const EMPTY_HAZARDS = [];

const RISK_LEGEND_ITEMS = [
  DRIVER_RISK_META.normal,
  DRIVER_RISK_META.caution,
  DRIVER_RISK_META.elevated,
  DRIVER_RISK_META.high,
  DRIVER_RISK_META.unavailable,
];

/**
 * Play a subtle two-tone automotive hazard alert chime via Web Audio API.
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
      gain.gain.exponentialRampToValueAtTime(0.075, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.2);
    });
  } catch {
    // Ignore autoplay restrictions silently
  }
}

function formatDistanceRemaining(meters) {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '--';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

/**
 * SpeedTwin Live Drive — Handcrafted Automotive Navigation Experience
 *
 * - Full-screen MapLibre GL JS 5.24.1 WebGL1 navigation canvas (OSM raster + verified satellite + 2D fallback)
 * - Four refined automotive HUD elements:
 *   A. Top-left Journey Identity card (active road & direction -> draggable Journey Planner)
 *   B. Top-centre Overhead Navigation Sign (single prioritized instruction, hazard, or GPS status)
 *   C. Top-right Integrated Driving Mode selector (Demo · Replay · Live GPS)
 *   D. Bottom Miniature Vehicle Instrument Console (speedometer gauge, limit sign, advisory, progress strip, playback)
 * - Single uninterruptible simulation clock with tab-return recovery and zero disabled 3D simulator entry points
 */
export default function LiveDriveView({ bundle, isFullscreen, onToggleFullscreen }) {
  const reducedMotion = useReducedMotionPref();
  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const storeNightCaution = useAppStore((s) => s.navigation?.nightCautionEnabled);
  const vehicleCategory = useAppStore((s) => s.navigation?.vehicleCategory || 'passenger_car');
  const updateNavigationState = useAppStore((s) => s.updateNavigationState);
  const setVehicleCategory = useCallback(
    (next) => {
      updateNavigationState({ vehicleCategory: next });
    },
    [updateNavigationState]
  );

  // Guarded 3D simulator state — strictly unreachable while ENABLE_LIVE_DRIVE_3D_SIMULATOR is false
  const [show3DSimulator, setShow3DSimulator] = useState(false);
  const is3DSimulatorActive = Boolean(
    FEATURE_FLAGS.ENABLE_LIVE_DRIVE_3D_SIMULATOR && show3DSimulator && LiveDrive3DSimulator
  );

  // Navigation mode & lifecycle ('demo' | 'replay' | 'gps')
  const [navMode, setNavMode] = useState('demo');
  const [navActive, setNavActive] = useState(true);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1); // 1 | 2 | 5
  const [demoDistM, setDemoDistM] = useState(0);
  const [demoSpeedKmh, setDemoSpeedKmh] = useState(52);
  const [isBraking, setIsBraking] = useState(false);
  const [journeyCompleted, setJourneyCompleted] = useState(false);
  const [journeySummary, setJourneySummary] = useState(null);

  // Bilingual audio & night caution (vehicleCategory synced in Zustand store above)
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

  // Route selection state
  const [direction, setDirection] = useState('forward'); // 'forward' | 'reverse'
  const [startSegNum, setStartSegNum] = useState(null);
  const [endSegNum, setEndSegNum] = useState(null);
  const [resolvedRoute, setResolvedRoute] = useState(null);

  // Basemap, camera & interaction state (independent of vehicle playback clock!)
  const [basemapId, setBasemapId] = useState('daytime'); // 'daytime' | 'satellite'
  const [cameraPreset, setCameraPreset] = useState('navigation'); // 'navigation' | 'topdown' | 'overview'
  const [orientationMode, setOrientationMode] = useState('heading'); // 'heading' | 'north'
  const [followEnabled, setFollowEnabled] = useState(true);
  const [mapBearing, setMapBearing] = useState(0);
  const [cameraAction, setCameraAction] = useState({ type: null, seq: 0 });

  // Alerting & contextual panels
  const [alertDistanceMeters, setAlertDistanceMeters] = useState(220); // 150 | 220 | 350
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [routePanelOpen, setRoutePanelOpen] = useState(false);
  const [optionsPanelOpen, setOptionsPanelOpen] = useState(false);

  // Genuine Live GPS telemetry state (zero fabricated fixes)
  const [gpsState, setGpsState] = useState({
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

  // Mutable refs powering the SINGLE uninterruptible playback clock
  const demoDistRef = useRef(0);
  const demoSpeedRef = useRef(52);
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const alertDistRef = useRef(alertDistanceMeters);
  alertDistRef.current = alertDistanceMeters;
  const routeRef = useRef(null);
  const audioCtxRef = useRef(null);
  const lastAlertIdRef = useRef(null);
  const gpsWatchStopRef = useRef(null);
  const backendSessionCodeRef = useRef(null);
  const lastBackendSyncAtRef = useRef(0);
  const lastRerouteAtRef = useRef(0);
  const encounteredHazardsRef = useRef(new Set());
  const tripElapsedSecRef = useRef(0);
  const brakingRef = useRef(false);

  // Automatic background sync of queued offline observations whenever connectivity returns
  useEffect(() => {
    const onOnline = () => {
      if (isBackendConfigured()) {
        const userId = useAppStore.getState().auth?.user?.id || 'anonymous-device';
        syncPendingOfflineObservations({ ownerUserId: userId }).catch(() => {});
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  // Build synchronous corridor route
  const syncRoute = useMemo(() => {
    if (!bundle) return null;
    return buildCorridorNavRoute(bundle, {
      direction,
      startSegmentNumber: startSegNum,
      endSegmentNumber: endSegNum,
    });
  }, [bundle, direction, startSegNum, endSegNum]);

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
      demoSpeedRef.current = 52;
      tripElapsedSecRef.current = 0;
      encounteredHazardsRef.current.clear();
      setDemoDistM(0);
      setDemoSpeedKmh(52);
      setIsBraking(false);
      setJourneyCompleted(false);
      setJourneySummary(null);
      setNavActive(true);
      setDemoPlaying(true);
      setFollowEnabled(true);
      setCameraPreset('navigation');
    }
  }, [bundle?.corridor?.id]);

  // Reset progress cleanly ONLY when the selected route identity itself changes
  useEffect(() => {
    if (!route) return;
    demoDistRef.current = 0;
    demoSpeedRef.current = 52;
    tripElapsedSecRef.current = 0;
    encounteredHazardsRef.current.clear();
    setDemoDistM(0);
    setDemoSpeedKmh(52);
    setIsBraking(false);
    setJourneyCompleted(false);
    setJourneySummary(null);
    lastAlertIdRef.current = null;
  }, [route?.id]);

  const isPlaybackMode = navMode === 'demo' || navMode === 'replay';
  const isActivelyPlaying = Boolean(
    isPlaybackMode && navActive && demoPlaying && !journeyCompleted && !is3DSimulatorActive && route
  );

  // SINGLE continuous 60fps Demo / Replay playback clock.
  // Independent of panels, map style, camera preset, followEnabled, audio, language, or alert distance.
  // Recovers smoothly after tab switches via visibilitychange timestamp reset.
  useEffect(() => {
    if (!isActivelyPlaying) {
      setIsBraking(false);
      brakingRef.current = false;
      return undefined;
    }

    let rafId = 0;
    let active = true;
    let lastTs = performance.now();

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        lastTs = performance.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const tick = (now) => {
      if (!active) return;
      const dtSec = Math.min(0.06, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const activeRoute = routeRef.current;
      if (!activeRoute) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const navSnap = computeNavigationState(activeRoute, demoDistRef.current, alertDistRef.current);
      if (navSnap?.activeHazardAlert?.id) {
        encounteredHazardsRef.current.add(navSnap.activeHazardAlert.id);
      }

      const segAdvisory = navSnap?.currentSegment?.preliminaryAdvisoryKmh;
      const hazAdvisory = navSnap?.activeHazardAlert?.upcomingAdvisoryKmh;
      const approachingHazard =
        Boolean(hazAdvisory) && (navSnap?.activeHazardAlert?.distanceAheadM ?? 999) < 150;
      const targetBaseKmh = approachingHazard
        ? Math.max(28, hazAdvisory)
        : segAdvisory
          ? Math.max(32, Math.min(68, segAdvisory))
          : 58;

      const prevSpeed = demoSpeedRef.current;
      demoSpeedRef.current += (targetBaseKmh - demoSpeedRef.current) * Math.min(1, dtSec * 2.2);

      // Genuine deceleration check for miniature car rear brake lights
      const nextBraking =
        targetBaseKmh < prevSpeed - 3.2 || (approachingHazard && demoSpeedRef.current > targetBaseKmh + 1.5);
      if (nextBraking !== brakingRef.current) {
        brakingRef.current = nextBraking;
        setIsBraking(nextBraking);
      }

      const rate = playbackRateRef.current || 1;
      const metersPerSec = (demoSpeedRef.current / 3.6) * rate;
      const nextDist = demoDistRef.current + metersPerSec * dtSec;
      tripElapsedSecRef.current += dtSec;

      if (nextDist >= activeRoute.totalLengthM) {
        demoDistRef.current = activeRoute.totalLengthM;
        setDemoDistM(activeRoute.totalLengthM);
        setDemoSpeedKmh(0);
        setIsBraking(false);
        brakingRef.current = false;
        setDemoPlaying(false);
        setJourneyCompleted(true);
        setJourneySummary({
          distanceKm: activeRoute.totalLengthKm,
          hazardsPassed: Math.max(encounteredHazardsRef.current.size, activeRoute.hazards?.length || 0),
          elapsedSec: Math.round(tripElapsedSecRef.current),
        });
        return;
      }

      demoDistRef.current = nextDist;
      setDemoDistM(nextDist);
      setDemoSpeedKmh(Math.round(demoSpeedRef.current));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isActivelyPlaying, route?.id]);

  // Cleanly stop any active geolocation watch & close backend navigation session
  const stopGpsTracking = useCallback(() => {
    if (gpsWatchStopRef.current) {
      gpsWatchStopRef.current();
      gpsWatchStopRef.current = null;
    }
    if (backendSessionCodeRef.current && isBackendConfigured()) {
      const code = backendSessionCodeRef.current;
      backendSessionCodeRef.current = null;
      speedtwinApi.navigation.stopSession(code).catch(() => {});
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

  // Trigger real browser navigator.geolocation.watchPosition() inside user gesture
  const startGpsTracking = useCallback(() => {
    if (gpsWatchStopRef.current) {
      gpsWatchStopRef.current();
      gpsWatchStopRef.current = null;
    }
    if (backendSessionCodeRef.current && isBackendConfigured()) {
      const oldCode = backendSessionCodeRef.current;
      backendSessionCodeRef.current = null;
      speedtwinApi.navigation.stopSession(oldCode).catch(() => {});
    }

    setNavMode('gps');
    setNavActive(true);
    setDemoPlaying(false);
    setJourneyCompleted(false);
    setFollowEnabled(true);
    setCameraPreset('navigation');
    lastAlertIdRef.current = null;

    // Start consented V11 backend navigation session when a calculated route is active
    const initialRoute = routeRef.current;
    if (isBackendConfigured() && initialRoute?.backendRouteId && navigator.onLine) {
      speedtwinApi.navigation
        .startSession({
          routeId: initialRoute.backendRouteId,
          mode: 'LIVE_GPS_MODE',
          vehicleCategory,
          consentGranted: true,
          preferredLanguage: audioLanguage === 'ta' ? 'ta' : 'en',
          voiceGuidanceEnabled: soundEnabled,
        })
        .then((res) => {
          if (res.ok && res.data?.session?.sessionCode) {
            backendSessionCodeRef.current = res.data.session.sessionCode;
          }
        })
        .catch(() => {});
    }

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
      message: 'Acquiring live GPS…',
      detail: 'Waiting for genuine browser location fix.',
    });

    gpsWatchStopRef.current = startLiveNavGps({
      onFix: (fix) => {
        const activeRoute = routeRef.current;
        const match = activeRoute ? matchGpsToNavRoute(activeRoute, fix.lon, fix.lat) : null;

        // Throttled live backend telemetry & automatic off-route rerouting (when online)
        const now = Date.now();
        const sessCode = backendSessionCodeRef.current;
        if (
          sessCode &&
          isBackendConfigured() &&
          navigator.onLine &&
          now - lastBackendSyncAtRef.current >= 2500
        ) {
          lastBackendSyncAtRef.current = now;
          speedtwinApi.navigation
            .updateSession(sessCode, {
              latitude: fix.lat,
              longitude: fix.lon,
              speedKmh: fix.speedKmh,
              headingDeg: fix.headingDeg,
              accuracyMeters: fix.accuracyMeters,
              autoReroute: true,
            })
            .then((res) => {
              if (!res.ok || !res.data) return;
              if (res.data.arrivalDetected) {
                speedtwinApi.navigation.completeSession(sessCode).catch(() => {});
                backendSessionCodeRef.current = null;
              } else if (
                res.data.rerouteRecommended &&
                !res.data.rerouteTriggered &&
                now - lastRerouteAtRef.current >= 10000
              ) {
                lastRerouteAtRef.current = now;
                speedtwinApi.navigation
                  .rerouteSession(sessCode, { latitude: fix.lat, longitude: fix.lon })
                  .catch(() => {});
              }
            })
            .catch(() => {});
        }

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
              ? `Low accuracy (±${fix.accuracyMeters} m)`
              : `Locked · ±${fix.accuracyMeters} m`,
            detail: navigator.onLine
              ? `Matched to ${activeRoute.corridorCode}`
              : `Offline local match · ${activeRoute.corridorCode}`,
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
            message: `Outside corridor · ±${fix.accuracyMeters} m`,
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
  }, [vehicleCategory, audioLanguage, soundEnabled]);

  useEffect(() => {
    if (is3DSimulatorActive) {
      stopGpsTracking();
    }
  }, [is3DSimulatorActive, stopGpsTracking]);

  useEffect(() => {
    return () => {
      if (gpsWatchStopRef.current) {
        gpsWatchStopRef.current();
        gpsWatchStopRef.current = null;
      }
    };
  }, []);

  // Derive active distance, pose, segment & hazard state (strict GPS/Demo isolation)
  const isLiveGpsMode = navMode === 'gps';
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

  const upcomingTurn = useMemo(() => {
    if (!route?.turnInstructions?.length) return null;
    const nextStep = route.turnInstructions.find((st) => st.distM > activeDistM + 15);
    if (!nextStep) return null;
    return {
      ...nextStep,
      distanceAheadM: Math.max(0, Math.round(nextStep.distM - activeDistM)),
    };
  }, [route, activeDistM]);

  // Chime & bilingual voice guidance for newly entered hazard zone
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

  // Camera imperative helpers (never touch demoPlaying or playback clock)
  const triggerCameraAction = useCallback((type) => {
    setCameraAction((prev) => ({ type, seq: prev.seq + 1 }));
  }, []);

  const handleManualInteract = useCallback(() => {
    setFollowEnabled(false);
  }, []);

  const handleBearingChange = useCallback((nextBearing) => {
    const rounded = Math.round(nextBearing || 0);
    setMapBearing((prev) => (prev === rounded ? prev : rounded));
  }, []);

  const handleSelectAlternativeRoute = useCallback(
    (routeId) => {
      const idx = customRoutes.findIndex((r) => r.id === routeId);
      if (idx >= 0) setSelectedCustomRouteIdx(idx);
    },
    [customRoutes]
  );

  const handleRecenter = useCallback(() => {
    setFollowEnabled(true);
    if (cameraPreset === 'overview') {
      setCameraPreset('navigation');
    } else {
      triggerCameraAction('recenter');
    }
  }, [cameraPreset, triggerCameraAction]);

  const handleTogglePerspective = useCallback(() => {
    setCameraPreset((prev) => {
      const next = prev === 'navigation' ? 'topdown' : 'navigation';
      return next;
    });
    setFollowEnabled(true);
  }, []);

  const handleToggleCompass = useCallback(() => {
    setOrientationMode((prev) => (prev === 'heading' ? 'north' : 'heading'));
    setFollowEnabled(true);
  }, []);

  const handleFitRoute = useCallback(() => {
    setFollowEnabled(false);
    setCameraPreset('overview');
    triggerCameraAction('overview');
  }, [triggerCameraAction]);

  // Clean Restart releasing previous run progress & starting fresh
  const handleRestartDemo = useCallback(() => {
    demoDistRef.current = 0;
    demoSpeedRef.current = 52;
    tripElapsedSecRef.current = 0;
    encounteredHazardsRef.current.clear();
    lastAlertIdRef.current = null;
    brakingRef.current = false;
    setDemoDistM(0);
    setDemoSpeedKmh(52);
    setIsBraking(false);
    setJourneyCompleted(false);
    setJourneySummary(null);
    setNavActive(true);
    setDemoPlaying(true);
    setFollowEnabled(true);
    if (cameraPreset === 'overview') setCameraPreset('navigation');
  }, [cameraPreset]);

  const handleJumpToHazard = useCallback(
    (targetHazard) => {
      if (!targetHazard) return;
      const approachDist = Math.max(
        0,
        targetHazard.distM - Math.min(165, alertDistanceMeters - 20)
      );
      demoDistRef.current = approachDist;
      setDemoDistM(approachDist);
      setJourneyCompleted(false);
      setJourneySummary(null);
      setNavActive(true);
      setFollowEnabled(true);
      if (cameraPreset === 'overview') setCameraPreset('navigation');
    },
    [alertDistanceMeters, cameraPreset]
  );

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
      handleJumpToHazard(targetHazard);
    },
    [route, handleJumpToHazard]
  );

  const handleJumpToHazardById = useCallback(
    (hazardId) => {
      const target = route?.hazards?.find((h) => h.id === hazardId);
      if (target) handleJumpToHazard(target);
    },
    [route, handleJumpToHazard]
  );

  const handleReturnToDemo = useCallback(() => {
    stopGpsTracking();
    setNavMode('demo');
    setNavActive(true);
    setJourneyCompleted(false);
    setDemoPlaying(true);
    setFollowEnabled(true);
    setCameraPreset('navigation');
  }, [stopGpsTracking]);

  const handleTogglePlayPause = useCallback(() => {
    if (journeyCompleted) {
      handleRestartDemo();
      return;
    }
    if (!navActive) {
      setNavActive(true);
      setFollowEnabled(true);
      if (cameraPreset === 'overview') setCameraPreset('navigation');
      setDemoPlaying(true);
    } else {
      setDemoPlaying((p) => !p);
    }
  }, [journeyCompleted, handleRestartDemo, navActive, cameraPreset]);

  const handleStartOrEndJourney = useCallback(() => {
    if (navActive) {
      setNavActive(false);
      setDemoPlaying(false);
      setIsBraking(false);
      brakingRef.current = false;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (navMode === 'gps') {
        stopGpsTracking();
      }
      handleFitRoute();
    } else {
      if (navMode === 'gps') {
        startGpsTracking();
        return;
      }
      setNavActive(true);
      setJourneyCompleted(false);
      setJourneySummary(null);
      setFollowEnabled(true);
      setCameraPreset('navigation');
      if (route && demoDistRef.current >= route.totalLengthM - 10) {
        demoDistRef.current = 0;
        demoSpeedRef.current = 52;
        tripElapsedSecRef.current = 0;
        encounteredHazardsRef.current.clear();
        setDemoDistM(0);
      }
      setDemoPlaying(true);
    }
  }, [navActive, navMode, stopGpsTracking, handleFitRoute, startGpsTracking, route]);

  // Driver telemetry & guidance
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

  const remainingMinutesEst = useMemo(() => {
    if (!navState?.remainingM) return null;
    const speedBasis = isPlaybackMode
      ? Math.max(28, demoSpeedKmh || 45)
      : Math.max(30, gpsState.speedKmh || 42);
    return Math.max(1, Math.round((navState.remainingM / 1000 / speedBasis) * 60));
  }, [navState?.remainingM, isPlaybackMode, demoSpeedKmh, gpsState.speedKmh]);

  // Preserved gated 3D simulator mount (never runs while feature flag is false)
  if (is3DSimulatorActive) {
    return (
      <Suspense fallback={null}>
        <LiveDrive3DSimulator
          bundle={bundle}
          onBackToNavMap={() => setShow3DSimulator(false)}
          onSwitchToLiveGps={() => {
            setShow3DSimulator(false);
            startGpsTracking();
          }}
        />
      </Suspense>
    );
  }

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

  const floatingSurface =
    'border border-[#E3A7AF] bg-[#FFFDFB]/96 text-[#452637] shadow-[0_10px_28px_rgba(69,38,55,0.14)]';

  // Single prioritized content for Top-Centre Overhead Navigation Sign
  const directionText = upcomingTurn
    ? `${upcomingTurn.instruction}`
    : navState?.directionCue || 'Follow route';
  const directionSubtext = upcomingTurn
    ? `In ${formatDistanceRemaining(upcomingTurn.distanceAheadM)}`
    : navState?.distanceToNextSegmentM !== null && navState?.nextSegment
      ? `Next segment in ${formatDistanceRemaining(navState.distanceToNextSegmentM)}`
      : route
        ? `${route.sourceLabel} to ${route.destinationLabel}`
        : '';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#FCE5E4] text-[#452637] select-none">
      {/* FULLSCREEN PERSISTENT MAPLIBRE 5.24.1 WEBGL1 NAVIGATION CANVAS */}
      <LiveDriveNavMap
        route={route}
        alternativeRoutes={customRoutes}
        onSelectAlternativeRoute={handleSelectAlternativeRoute}
        vehicleCoord={liveVehicleCoord}
        vehicleHeading={vehicleHeading}
        vehicleDistM={hasActiveCorridorTelemetry ? activeDistM : 0}
        vehicleCategory={vehicleCategory}
        isBraking={isBraking}
        currentSegmentId={currentSeg?.id || null}
        upcomingHazards={
          navActive && hasActiveCorridorTelemetry
            ? navState?.upcomingHazards || EMPTY_HAZARDS
            : EMPTY_HAZARDS
        }
        offCorridorCoord={isLiveGpsOffCorridor ? gpsState.rawCoord : null}
        basemapId={basemapId}
        cameraPreset={cameraPreset}
        orientationMode={orientationMode}
        followEnabled={followEnabled}
        cameraAction={cameraAction}
        onManualInteract={handleManualInteract}
        onBearingChange={handleBearingChange}
        onSelectHazard={isPlaybackMode ? handleJumpToHazardById : undefined}
      />

      {/* TOP AUTOMOTIVE HUD BAR (Clear of persistent left FloatingNavDock on desktop) */}
      <div className="pointer-events-none absolute inset-x-0 top-2.5 sm:top-3.5 z-20 px-2.5 md:pl-[84px] md:pr-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(210px,1fr)_minmax(290px,460px)_minmax(210px,1fr)] items-start gap-2.5">
          {/* A. TOP-LEFT: Compact Floating Journey Identity & Planner Trigger */}
          <div className="pointer-events-auto flex items-center gap-1.5 min-w-0 justify-self-start max-w-full">
            <button
              type="button"
              onClick={() => setActiveNav('overview')}
              aria-label="Back to Overview"
              className={`st-interactive md:hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl hover:bg-[#FFE5E5] cursor-pointer ${floatingSurface}`}
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setRoutePanelOpen((o) => !o);
                setOptionsPanelOpen(false);
              }}
              aria-expanded={routePanelOpen}
              aria-label="Open journey planner"
              data-sparkle-variant="live"
              className={`st-interactive st-focus-ring group flex h-10 min-w-0 max-w-[132px] sm:max-w-full items-center gap-2 sm:gap-2.5 rounded-2xl px-2.5 sm:px-3 text-left transition-colors hover:bg-[#FFF5F2] cursor-pointer ${floatingSurface} ${
                routePanelOpen ? 'ring-2 ring-[#B83F59]/35 border-[#B83F59]' : ''
              }`}
            >
              <FoldedRouteMapIcon className="h-5 w-5 shrink-0 text-[#452637] transition-transform duration-200 group-hover:scale-105" />
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-sign text-[14px] sm:text-[14.5px] font-bold tracking-[0.04em] text-[#B83F59] truncate sm:shrink-0">
                    {route?.corridorCode || bundle?.corridor?.code || 'NH-332'}
                  </span>
                  <span className="hidden sm:inline text-[#E3A7AF]" aria-hidden="true">·</span>
                  <span className="hidden sm:inline truncate font-serif text-[13.5px] font-semibold text-[#452637]">
                    {route ? `${route.sourceLabel} → ${route.destinationLabel}` : bundle?.corridor?.name}
                  </span>
                </div>
              </div>
            </button>
          </div>

          {/* B. TOP-CENTRE: Floating Overhead Navigation Sign (Single Prioritized Hazard / Turn / GPS Banner) */}
          <div className="pointer-events-none col-span-2 lg:col-span-1 order-3 lg:order-2 flex justify-center">
            <AnimatePresence mode="wait">
              {isLiveGpsDeniedOrError ? (
                <motion.div
                  key="nav-sign-gps-error"
                  initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 0.18 }}
                  className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-[#FF4D61]/60 bg-[#FFFDFB]/97 px-4 py-2.5 text-xs shadow-[0_14px_34px_rgba(69,38,55,0.18)] max-w-[460px]"
                >
                  <IllustratedHazardEmblem kind="caution" className="h-7 w-7 shrink-0" />
                  <div className="min-w-[170px] flex-1 text-left">
                    <div className="font-serif text-[14px] font-semibold text-[#B83F59]">
                      {gpsState.message}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[#6E4458]">
                      {gpsState.detail || 'Simulated coordinates are disabled while Live GPS is selected.'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={startGpsTracking}
                      className="st-interactive inline-flex h-8 items-center gap-1 rounded-xl bg-[#B83F59] px-2.5 text-[11px] font-bold text-[#FFFDFB] hover:bg-[#9E334B] cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Retry GPS</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleReturnToDemo}
                      className="st-interactive h-8 rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-2.5 text-[11px] font-bold text-[#452637] hover:bg-[#FFE5E5] cursor-pointer whitespace-nowrap"
                    >
                      Demo
                    </button>
                  </div>
                </motion.div>
              ) : isLiveGpsOffCorridor ? (
                <motion.div
                  key="nav-sign-gps-off"
                  initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 0.18 }}
                  className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-[#E3A7AF] bg-[#FFFDFB]/97 px-4 py-2.5 text-xs shadow-[0_14px_34px_rgba(69,38,55,0.16)] max-w-[460px]"
                >
                  <div className="min-w-[170px] flex-1 text-left">
                    <div className="font-serif text-[14px] font-semibold text-[#452637]">
                      Outside assessed corridor
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#6E4458] tabular-nums">
                      {gpsState.rawCoord[1].toFixed(4)}, {gpsState.rawCoord[0].toFixed(4)} · ±{gpsState.accuracyMeters} m
                      {gpsState.detail ? ` · ${gpsState.detail}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleFitRoute}
                      className="st-interactive h-8 rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-2.5 text-[11px] font-bold text-[#452637] hover:bg-[#FFE5E5] cursor-pointer whitespace-nowrap"
                    >
                      View corridor
                    </button>
                    <button
                      type="button"
                      onClick={handleReturnToDemo}
                      className="st-interactive h-8 rounded-xl bg-[#B83F59] px-2.5 text-[11px] font-bold text-[#FFFDFB] hover:bg-[#9E334B] cursor-pointer whitespace-nowrap"
                    >
                      Demo
                    </button>
                  </div>
                </motion.div>
              ) : activeAlert ? (
                (() => {
                  const alertRisk = DRIVER_RISK_META[activeAlert.riskId] || DRIVER_RISK_META.caution;
                  const proxRatio = Math.max(
                    0,
                    Math.min(1, 1 - (activeAlert.distanceAheadM || 0) / Math.max(1, alertDistanceMeters))
                  );
                  return (
                    <motion.div
                      key={`hazard-${activeAlert.id}`}
                      initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="pointer-events-auto relative w-full max-w-[440px] overflow-hidden rounded-2xl border-[1.5px] bg-[#FFFDFB]/98 px-3.5 py-2.5 shadow-[0_14px_34px_rgba(69,38,55,0.18)]"
                      style={{ borderColor: alertRisk.color }}
                    >
                      <div className="flex items-center gap-3">
                        <IllustratedHazardEmblem kind={activeAlert.kind} className="h-9 w-9 shrink-0" />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-serif text-[15px] font-semibold text-[#452637] truncate">
                              {activeAlert.title}
                            </span>
                            <span className="shrink-0 font-mono text-[13.5px] font-extrabold text-[#B83F59] tabular-nums">
                              {activeAlert.distanceAheadM} m
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[#6E4458]">
                            {activeAlert.upcomingAdvisoryKmh != null ? (
                              <span>
                                Advisory{' '}
                                <strong className="font-mono font-bold text-[#452637] tabular-nums">
                                  {activeAlert.upcomingAdvisoryKmh} km/h
                                </strong>
                              </span>
                            ) : (
                              <span className="truncate">{activeAlert.label || 'Caution ahead'}</span>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>
                              {activeAlert.dataOrigin === 'mapped_geometry' ||
                              activeAlert.dataOrigin === 'CONNECTED_BACKEND'
                                ? 'Mapped OSM hazard'
                                : 'Corridor preview'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Restrained proximity fill strip along bottom edge of sign */}
                      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#F5E0E1]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.round(proxRatio * 100)}%`,
                            backgroundColor: alertRisk.color,
                            transition: reducedMotion ? 'none' : 'width 140ms linear',
                          }}
                        />
                      </div>
                    </motion.div>
                  );
                })()
              ) : navActive && hasActiveCorridorTelemetry ? (
                <motion.div
                  key={`cue-${directionText}`}
                  initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
                  className={`pointer-events-auto flex w-full max-w-[420px] items-center gap-2.5 rounded-2xl px-3.5 py-2 ${floatingSurface}`}
                >
                  <NavDirectionSignIcon cue={directionText} className="h-7 w-7 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-serif text-[14px] font-semibold text-[#452637] truncate">
                      {directionText}
                    </div>
                    {(directionSubtext || nightCautionActive) && (
                      <div className="flex items-center gap-1.5 text-[11px] text-[#6E4458] truncate">
                        {directionSubtext && <span className="truncate">{directionSubtext}</span>}
                        {nightCautionActive && (
                          <>
                            {directionSubtext && <span aria-hidden="true">·</span>}
                            <span className="inline-flex items-center gap-1 font-semibold text-[#B83F59] shrink-0">
                              <Moon className="h-3 w-3" />
                              Night caution
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          {/* C. TOP-RIGHT: Refined Integrated Driving Mode Selector (Demo · Replay · Live GPS) */}
          <div className="pointer-events-auto order-2 lg:order-3 flex flex-col items-end gap-1 justify-self-end shrink-0">
            <div
              role="group"
              aria-label="Driving mode"
              className={`flex items-center gap-0.5 rounded-2xl p-1 ${floatingSurface}`}
            >
              {[
                { id: 'demo', label: 'Demo' },
                { id: 'replay', label: 'Replay' },
                { id: 'gps', label: 'Live GPS' },
              ].map((m) => {
                const active = navMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (m.id === 'gps') {
                        startGpsTracking();
                      } else {
                        stopGpsTracking();
                        setNavMode(m.id);
                        setJourneyCompleted(false);
                        setNavActive(true);
                        if (!demoPlaying && demoDistRef.current < (route?.totalLengthM || 1) - 10) {
                          setDemoPlaying(true);
                        }
                      }
                    }}
                    data-sparkle-variant="live"
                    className={`st-interactive st-focus-ring h-8 rounded-xl px-2.5 sm:px-3 text-[11.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#452637] text-[#F5D9A6] shadow-xs'
                        : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {/* Quiet unboxed mode / GPS caption */}
            <div className="px-1.5 text-[10.5px] font-semibold text-[#452637]/85 drop-shadow-[0_1px_1px_rgba(255,253,251,0.9)] whitespace-nowrap">
              {navMode === 'demo'
                ? `Simulated demo · ${activeVehMeta.shortLabel}`
                : navMode === 'replay'
                  ? `Journey replay · ${activeVehMeta.shortLabel}`
                  : `Live GPS · ${gpsState.message || 'Active'}`}
            </div>
          </div>
        </div>
      </div>

      {/* FLOATING DRAGGABLE & COLLAPSIBLE JOURNEY PLANNER */}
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
              setJourneySummary(null);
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
              setJourneyCompleted(false);
              setDemoPlaying(true);
              setFollowEnabled(true);
              setCameraPreset('navigation');
            }}
            onStartDemoDrive={() => {
              stopGpsTracking();
              setNavMode('demo');
              setNavActive(true);
              setJourneyCompleted(false);
              setDemoPlaying(true);
              setFollowEnabled(true);
              setCameraPreset('navigation');
            }}
            onViewOverview={handleFitRoute}
            onClose={() => setRoutePanelOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* GROUPED HANDCRAFTED MAP & CAMERA CONTROLS (Compact, Uncrowded Right Cluster) */}
      <div className="pointer-events-auto absolute right-2 sm:right-4 top-[170px] sm:top-1/2 z-20 sm:-translate-y-1/2 flex items-start sm:items-center gap-2">
        {/* Contextual Navigation Options Popover (NO disabled 3D simulator button!) */}
        <AnimatePresence>
          {optionsPanelOpen && (
            <motion.div
              key="livedrive-options-popover"
              variants={reducedMotion ? undefined : POPOVER_VARIANTS}
              initial={reducedMotion ? false : 'initial'}
              animate="animate"
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: MOTION_DURATION.popover, ease: MOTION_EASE.gentle }
              }
              className={`w-[248px] rounded-[20px] p-3.5 text-xs space-y-3 ${floatingSurface}`}
            >
              <div className="flex items-center justify-between border-b border-[#E3A7AF]/55 pb-2">
                <span className="font-serif text-[14.5px] font-semibold text-[#452637]">
                  Map & Guidance
                </span>
                <button
                  type="button"
                  onClick={() => setOptionsPanelOpen(false)}
                  aria-label="Close map options"
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-[#6E4458] hover:bg-[#FFE5E5] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Voice Language */}
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-[#6E4458]">Voice guidance language</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'en', label: 'English' },
                    { id: 'ta', label: 'தமிழ் (Tamil)' },
                  ].map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setAudioLanguage(lang.id)}
                      className={`rounded-xl border py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                        audioLanguage === lang.id
                          ? 'border-[#452637] bg-[#452637] text-[#F5D9A6]'
                          : 'border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] hover:bg-[#FFE5E5]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hazard Alert Lead Distance */}
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-[#6E4458]">Hazard warning distance</div>
                <div className="grid grid-cols-3 gap-1">
                  {[150, 220, 350].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setAlertDistanceMeters(m)}
                      className={`rounded-xl border py-1.5 font-mono text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                        alertDistanceMeters === m
                          ? 'border-[#452637] bg-[#F5D9A6] text-[#452637]'
                          : 'border-[#E3A7AF] bg-[#FFF5F2] text-[#6E4458] hover:bg-[#FFE5E5]'
                      }`}
                    >
                      {m} m
                    </button>
                  ))}
                </div>
              </div>

              {/* Orientation + Night Caution + Fullscreen */}
              <div className="space-y-1.5 border-t border-[#E3A7AF]/50 pt-2.5">
                <button
                  type="button"
                  onClick={handleToggleCompass}
                  className="flex w-full items-center justify-between rounded-xl border border-[#E3A7AF]/75 bg-[#FFF5F2] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#452637] hover:bg-[#FFE5E5] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <CompassDialIcon bearing={mapBearing} northLocked={orientationMode === 'north'} className="h-4 w-4" />
                    <span>Orientation</span>
                  </span>
                  <span className="font-bold text-[#B83F59]">
                    {orientationMode === 'heading' ? 'Heading-up' : 'North-up'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setNightCautionActive((n) => !n)}
                  className="flex w-full items-center justify-between rounded-xl border border-[#E3A7AF]/75 bg-[#FFF5F2] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#452637] hover:bg-[#FFE5E5] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Moon className="h-3.5 w-3.5 text-[#B83F59]" />
                    <span>Night caution</span>
                  </span>
                  <span className="font-bold text-[#B83F59]">{nightCautionActive ? 'On' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="flex w-full items-center justify-between rounded-xl border border-[#E3A7AF]/75 bg-[#FFF5F2] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#452637] hover:bg-[#FFE5E5] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <FullscreenFrameIcon isFullscreen={isFullscreen} className="h-4 w-4 text-[#B83F59]" />
                    <span>{isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</span>
                  </span>
                </button>
              </div>

              {/* Compact Route Risk Key */}
              <div className="border-t border-[#E3A7AF]/50 pt-2">
                <div className="mb-1.5 text-[10.5px] font-semibold text-[#6E4458]">Route risk colours</div>
                <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10.5px] text-[#452637]">
                  {RISK_LEGEND_ITEMS.map((item) => (
                    <span key={item.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span>{item.shortLabel}</span>
                    </span>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Compact Grouped Control Capsules */}
        <div className="flex flex-col gap-2">
          {/* Group 1: Re-centre / Follow Vehicle */}
          <button
            type="button"
            onClick={handleRecenter}
            title={followEnabled ? 'Following vehicle' : 'Re-centre on vehicle'}
            aria-label="Re-centre on vehicle"
            data-sparkle-variant="live"
            className={`st-interactive st-focus-ring flex h-8.5 w-8.5 sm:h-10 sm:w-10 items-center justify-center rounded-2xl transition-all cursor-pointer ${
              !followEnabled
                ? 'border border-[#452637] bg-[#B83F59] text-[#FFFDFB] shadow-[0_8px_20px_rgba(184,63,89,0.34)]'
                : `${floatingSurface} text-[#452637] hover:bg-[#FFE5E5] hover:text-[#B83F59]`
            }`}
          >
            <RecenterPointerIcon following={followEnabled} className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
          </button>

          {/* Group 2: Zoom In / Out + Fit Full Route */}
          <div className={`flex flex-col overflow-hidden rounded-2xl ${floatingSurface}`}>
            <button
              type="button"
              onClick={() => triggerCameraAction('zoomIn')}
              title="Zoom in"
              aria-label="Zoom in"
              className="st-interactive st-focus-ring flex h-8 w-8.5 sm:h-9.5 sm:w-10 items-center justify-center border-b border-[#E3A7AF]/55 text-[#452637] hover:bg-[#FFE5E5] cursor-pointer"
            >
              <ZoomIcon kind="in" className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>
            <button
              type="button"
              onClick={() => triggerCameraAction('zoomOut')}
              title="Zoom out"
              aria-label="Zoom out"
              className="st-interactive st-focus-ring flex h-8 w-8.5 sm:h-9.5 sm:w-10 items-center justify-center border-b border-[#E3A7AF]/55 text-[#452637] hover:bg-[#FFE5E5] cursor-pointer"
            >
              <ZoomIcon kind="out" className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>
            <button
              type="button"
              onClick={handleFitRoute}
              title="Fit complete route"
              aria-label="Fit complete route"
              className={`st-interactive st-focus-ring flex h-8 w-8.5 sm:h-9.5 sm:w-10 items-center justify-center transition-colors cursor-pointer ${
                cameraPreset === 'overview'
                  ? 'bg-[#FFE5E5] text-[#B83F59]'
                  : 'text-[#452637] hover:bg-[#FFE5E5]'
              }`}
            >
              <FitRouteIcon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>
          </div>

          {/* Group 3: Satellite / Perspective / Audio / Options */}
          <div className={`flex flex-col overflow-hidden rounded-2xl ${floatingSurface}`}>
            <button
              type="button"
              onClick={() => setBasemapId((b) => (b === 'satellite' ? 'daytime' : 'satellite'))}
              title={basemapId === 'satellite' ? 'Switch to Street Map' : 'Switch to Satellite Imagery'}
              aria-label="Toggle Street or Satellite map"
              className={`st-interactive st-focus-ring flex h-8 w-8.5 sm:h-9.5 sm:w-10 items-center justify-center border-b border-[#E3A7AF]/55 transition-colors cursor-pointer ${
                basemapId === 'satellite'
                  ? 'bg-[#452637] text-[#F5D9A6]'
                  : 'text-[#452637] hover:bg-[#FFE5E5]'
              }`}
            >
              <SatelliteLayersIcon active={basemapId === 'satellite'} className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>

            <button
              type="button"
              onClick={handleTogglePerspective}
              title={
                cameraPreset === 'navigation'
                  ? 'Switch to Top-down view'
                  : 'Switch to Navigation perspective'
              }
              aria-label="Switch camera perspective"
              className={`st-interactive st-focus-ring flex h-8 w-8.5 sm:h-9.5 sm:w-10 items-center justify-center border-b border-[#E3A7AF]/55 transition-colors cursor-pointer ${
                cameraPreset === 'topdown'
                  ? 'bg-[#FFE5E5] text-[#B83F59]'
                  : 'text-[#452637] hover:bg-[#FFE5E5]'
              }`}
            >
              <CameraPerspectiveIcon mode={cameraPreset === 'topdown' ? 'topdown' : 'navigation'} className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              title={soundEnabled ? 'Mute voice & hazard chimes' : 'Enable voice & hazard chimes'}
              aria-label={soundEnabled ? 'Mute audio warnings' : 'Enable audio warnings'}
              className={`st-interactive st-focus-ring flex h-8 w-8.5 sm:h-9.5 sm:w-10 items-center justify-center border-b border-[#E3A7AF]/55 transition-colors cursor-pointer ${
                soundEnabled
                  ? 'bg-[#FFE5E5] text-[#B83F59]'
                  : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
              }`}
            >
              <AudioWavesIcon enabled={soundEnabled} className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setOptionsPanelOpen((o) => !o);
                setRoutePanelOpen(false);
              }}
              title="Voice language, orientation & display options"
              aria-label="Open navigation options"
              aria-expanded={optionsPanelOpen}
              className={`st-interactive st-focus-ring flex h-8 w-8.5 sm:h-9.5 sm:w-10 items-center justify-center transition-colors cursor-pointer ${
                optionsPanelOpen
                  ? 'bg-[#452637] text-[#F5D9A6]'
                  : 'text-[#452637] hover:bg-[#FFE5E5]'
              }`}
            >
              <MoreInstrumentsIcon open={optionsPanelOpen} className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>
          </div>
        </div>
      </div>

      {/* D. BOTTOM DRIVING INSTRUMENT CONSOLE (with clean Return-to-Follow cue above when panned) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-2 sm:bottom-3.5 z-20 flex flex-col items-center gap-2 px-2.5 md:pl-[84px] md:pr-4">
        <AnimatePresence>
          {!followEnabled && (
            <motion.button
              key="live-drive-return-to-vehicle"
              type="button"
              onClick={handleRecenter}
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.18 }}
              data-sparkle-variant="live"
              className="pointer-events-auto st-interactive inline-flex items-center gap-2 rounded-2xl border border-[#452637] bg-[#452637] px-3.5 py-1.5 text-xs font-bold text-[#F5D9A6] shadow-[0_10px_24px_rgba(69,38,55,0.28)] hover:bg-[#5B3449] transition-colors cursor-pointer"
            >
              <RecenterPointerIcon following={false} className="h-4 w-4" />
              <span>Return to vehicle</span>
            </motion.button>
          )}
        </AnimatePresence>

        <LiveDriveSpeedConsole
          route={route}
          navMode={navMode}
          navActive={navActive}
          isActivelyPlaying={isActivelyPlaying}
          playbackRate={playbackRate}
          onSetPlaybackRate={setPlaybackRate}
          demoDistM={demoDistM}
          demoSpeedKmh={demoSpeedKmh}
          isBraking={isBraking}
          gpsState={gpsState}
          navState={navState}
          currentSeg={currentSeg}
          activeRisk={activeRisk}
          driverGuidance={driverGuidance}
          activeVehMeta={activeVehMeta}
          hasActiveCorridorTelemetry={hasActiveCorridorTelemetry}
          isPlaybackMode={isPlaybackMode}
          isLiveGpsOffCorridor={isLiveGpsOffCorridor}
          isLiveGpsDeniedOrError={isLiveGpsDeniedOrError}
          isLiveGpsAcquiring={isLiveGpsAcquiring}
          isLiveGpsOnCorridor={isLiveGpsOnCorridor}
          remainingMinutesEst={remainingMinutesEst}
          journeyCompleted={journeyCompleted}
          journeySummary={journeySummary}
          onTogglePlayPause={handleTogglePlayPause}
          onRestart={handleRestartDemo}
          onJumpHazard={handleJumpHazard}
          onJumpToHazardById={handleJumpToHazardById}
          onStartOrEnd={handleStartOrEndJourney}
          onOpenPlanner={() => {
            setRoutePanelOpen(true);
            setOptionsPanelOpen(false);
          }}
          reducedMotion={reducedMotion}
        />
      </div>
    </div>
  );
}
