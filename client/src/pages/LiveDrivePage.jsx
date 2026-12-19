import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Navigation,
  Play,
  Pause,
  Square,
  Crosshair,
  AlertTriangle,
  Volume2,
  VolumeX,
  Radio,
  ShieldCheck,
  Sparkles,
  Download,
  Trash2,
  X,
  CheckCircle2
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer
} from 'recharts';
import { liveApi, v9Api, getAnonymousSessionId } from '../api/client.js';
import {
  listOfflineCorridorPacks,
  lookupOfflineRuralAdvisory,
  queueConsentedOfflineGpsPoint
} from '../utils/offlineSafetyDb.js';

// Smooth marker interpolation helper (visual presentation only — never fabricates stored observations)
function lerpCoord(from, to, t) {
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

function playGentleHazardTone() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 660;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignore audio context block
  }
}

// Simulated NH-332 Koliyanur-Valavanur trajectory for indoor stage backup ONLY (explicitly labelled SYNTHETIC_DEMO)
const SYNTHETIC_NH332_WAYPOINTS = [
  { lng: 79.5515, lat: 11.9258, speedMs: 17.8, heading: 290 },
  { lng: 79.5495, lat: 11.9263, speedMs: 17.2, heading: 288 },
  { lng: 79.5476, lat: 11.9268, speedMs: 16.4, heading: 287 },
  { lng: 79.5460, lat: 11.9272, speedMs: 15.0, heading: 292 },
  { lng: 79.5448, lat: 11.9278, speedMs: 14.4, heading: 300 },
  { lng: 79.5438, lat: 11.9284, speedMs: 13.8, heading: 295 },
  { lng: 79.5422, lat: 11.9291, speedMs: 15.6, heading: 290 },
  { lng: 79.5404, lat: 11.9298, speedMs: 16.9, heading: 290 }
];

export default function LiveDrivePage() {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const watchIdRef = useRef(null);
  const synthTimerRef = useRef(null);
  const animFrameRef = useRef(null);
  const displayedCoordRef = useRef(null);
  const recentAlertKeysRef = useRef(new Map());
  const prevStateRef = useRef(null);
  const prevMatchRef = useRef(null);
  const benchmarkHistRef = useRef([]);
  const lastApiCallRef = useRef(0);

  const [mapReady, setMapReady] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('IDLE'); // IDLE | LIVE | PAUSED | PERMISSION_DENIED | UNAVAILABLE | STALE | SYNTHETIC_DEMO
  const [gpsError, setGpsError] = useState(null);
  const [followVehicle, setFollowVehicle] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [alertLang, setAlertLang] = useState('EN_TA'); // EN_TA | EN | TA
  const [driveModeBanner, setDriveModeBanner] = useState('LIVE GPS MODE'); // LIVE GPS MODE | RECORDED JOURNEY REPLAY | SIMULATED DEMONSTRATION MODE
  const [lookAheadM, setLookAheadM] = useState(450);

  const [currentFix, setCurrentFix] = useState(null);
  const [livePayload, setLivePayload] = useState(null);
  const [nearbyRoads, setNearbyRoads] = useState([]);
  const [trailCoords, setTrailCoords] = useState([]);
  const [isSyntheticMode, setIsSyntheticMode] = useState(false);

  // Journey Consent & Recording state
  const [consentChecked, setConsentChecked] = useState(false);
  const [retentionDays, setRetentionDays] = useState(30);
  const [activeJourney, setActiveJourney] = useState(null);
  const [journeySummaryModal, setJourneySummaryModal] = useState(null);
  const [pastJourneys, setPastJourneys] = useState([]);
  const [speedGuardAlert, setSpeedGuardAlert] = useState(null);
  const [warningLeadInfo, setWarningLeadInfo] = useState(null);
  const [nightSightSolar, setNightSightSolar] = useState(null);
  const [offlinePacksCount, setOfflinePacksCount] = useState(0);
  const [offlineAdvisory, setOfflineAdvisory] = useState(null);

  // Initialize MapLibre
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors (ODbL 1.0)'
          }
        },
        layers: [
          {
            id: 'osm-base',
            type: 'raster',
            source: 'osm',
            paint: { 'raster-brightness-max': 0.72, 'raster-saturation': -0.3 }
          }
        ]
      },
      center: [79.546, 11.927],
      zoom: 15
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    map.on('load', () => {
      map.addSource('live-roads', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'live-roads-line',
        type: 'line',
        source: 'live-roads',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['case', ['==', ['get', 'isMatched'], true], '#06b6d4', '#334155'],
          'line-width': ['case', ['==', ['get', 'isMatched'], true], 7, 3],
          'line-opacity': 0.9
        }
      });

      map.addSource('gps-trail', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'gps-trail-line',
        type: 'line',
        source: 'gps-trail',
        paint: { 'line-color': '#10b981', 'line-width': 3.5, 'line-dasharray': [2, 1] }
      });

      setMapReady(true);
    });

    mapRef.current = map;
    return () => {
      stopAllTracking();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Load previous anonymous session journeys + NightSight solar context + IndexedDB offline safety packs
  useEffect(() => {
    liveApi.listJourneys().then((res) => setPastJourneys(res.journeys || [])).catch(() => {});
    v9Api
      .nightSightContext({ lat: 11.926, lng: 79.546 })
      .then((res) => setNightSightSolar(res.solar || null))
      .catch(() => {});
    listOfflineCorridorPacks()
      .then((packs) => setOfflinePacksCount(packs.length))
      .catch(() => {});
  }, []);

  // Stale GPS watchdog (> 18s without update while LIVE)
  useEffect(() => {
    if (gpsStatus !== 'LIVE') return undefined;
    const id = setInterval(() => {
      if (currentFix?.timestamp && Date.now() - currentFix.timestamp > 18000) {
        setGpsStatus('STALE');
      }
    }, 4000);
    return () => clearInterval(id);
  }, [gpsStatus, currentFix]);

  // Update MapLibre layers & smoothly animate vehicle marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const matchedKey = livePayload?.matchResult?.roadKey;
    map.getSource('live-roads')?.setData({
      type: 'FeatureCollection',
      features: nearbyRoads.map((r) => ({
        type: 'Feature',
        geometry: r.geometry,
        properties: {
          roadKey: r.roadKey,
          isMatched: matchedKey != null && r.roadKey === matchedKey
        }
      }))
    });

    if (trailCoords.length >= 2) {
      map.getSource('gps-trail')?.setData({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: trailCoords } }]
      });
    }
  }, [nearbyRoads, livePayload?.matchResult?.roadKey, trailCoords, mapReady]);

  const animateVehicleMarker = (targetCoord) => {
    const map = mapRef.current;
    if (!map) return;

    if (!markerRef.current) {
      const el = document.createElement('div');
      el.className =
        'w-5 h-5 rounded-full bg-cyan-400 border-2 border-white shadow-[0_0_16px_rgba(6,182,212,0.9)]';
      markerRef.current = new maplibregl.Marker({ element: el }).setLngLat(targetCoord).addTo(map);
      displayedCoordRef.current = targetCoord;
      if (followVehicle) map.easeTo({ center: targetCoord, zoom: Math.max(map.getZoom(), 15.3), duration: 400 });
      return;
    }

    const startCoord = displayedCoordRef.current || targetCoord;
    const startT = performance.now();
    const duration = 550;

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);

    const step = (now) => {
      const p = Math.min(1, (now - startT) / duration);
      const interp = lerpCoord(startCoord, targetCoord, p);
      displayedCoordRef.current = interp;
      markerRef.current?.setLngLat(interp);
      if (p < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      }
    };
    animFrameRef.current = requestAnimationFrame(step);

    if (followVehicle) {
      map.easeTo({ center: targetCoord, duration: 500 });
    }
  };

  const processIncomingFix = async (fix, syntheticFlag = false) => {
    setCurrentFix(fix);
    setTrailCoords((prev) => [...prev.slice(-180), [fix.longitude, fix.latitude]]);
    animateVehicleMarker([fix.longitude, fix.latitude]);

    // Throttle backend match-and-assess calls to >= 1200ms unless synthetic step
    const now = Date.now();
    if (!syntheticFlag && now - lastApiCallRef.current < 1200) return;
    lastApiCallRef.current = now;

    // Prune alert cooldown keys older than 45s
    const activeCooldownKeys = [];
    for (const [k, ts] of recentAlertKeysRef.current.entries()) {
      if (now - ts < 45000) activeCooldownKeys.push(k);
      else recentAlertKeysRef.current.delete(k);
    }

    try {
      const res = await liveApi.matchAndAssess({
        latitude: fix.latitude,
        longitude: fix.longitude,
        timestamp: fix.timestamp,
        accuracyMetres: fix.accuracyMetres,
        speedMs: fix.speedMs,
        headingDeg: fix.headingDeg,
        altitudeM: fix.altitudeM,
        prevState: prevStateRef.current,
        prevMatch: prevMatchRef.current,
        recentAlertKeys: activeCooldownKeys,
        lookAheadMetres: lookAheadM,
        isSynthetic: syntheticFlag
      });

      setLivePayload(res);
      setOfflineAdvisory(null);
      const curSpd = res.speedResult?.smoothedSpeedKmh ?? res.speedResult?.speedKmh ?? null;
      const pLim = res.roadAssessment?.postedSpeedLimit;
      const verifiedLim = ['AUTHORITY_VERIFIED_LIMIT', 'FIELD_VERIFIED_LIMIT'].includes(pLim?.provenanceClass)
        ? pLim?.maxspeedKmh
        : null;
      const advBench = res.roadAssessment?.benchmark?.candidateBenchmarkKmh ?? null;
      v9Api
        .checkAlert({
          currentSpeedKmh: curSpd,
          gpsAccuracyMetres: fix.accuracyMetres ?? 15,
          matchStatus: res.matchResult?.matchStatus || 'MATCHED',
          verifiedPostedLimitKmh: verifiedLim,
          osmRecordedLimitKmh: pLim?.maxspeedKmh ?? null,
          advisoryBenchmarkKmh: advBench
        })
        .then((sg) => {
          setSpeedGuardAlert(sg.alert || null);
          setWarningLeadInfo(sg.warningLead || null);
        })
        .catch(() => {});
      prevStateRef.current = {
        latitude: fix.latitude,
        longitude: fix.longitude,
        timestampMs: fix.timestamp,
        accuracyMetres: fix.accuracyMetres,
        smoothedSpeedKmh: res.speedResult?.smoothedSpeedKmh ?? null,
        measurementSource: res.speedResult?.measurementSource ?? 'UNAVAILABLE'
      };
      if (res.matchResult?.roadKey) {
        prevMatchRef.current = {
          roadKey: res.matchResult.roadKey,
          highwayName: res.matchResult.highwayName
        };
      }

      // Refresh nearby road polylines periodically
      if (nearbyRoads.length === 0 || Math.random() < 0.25) {
        liveApi
          .nearbyRoads(fix.latitude, fix.longitude, 900)
          .then((rb) => setNearbyRoads(rb.roads || []))
          .catch(() => {});
      }

      // Record new alerts cooldown & optional concise Web Speech / audio chime
      const newAlerts = res.hazards?.alerts || [];
      if (newAlerts.length > 0) {
        newAlerts.forEach((a) => recentAlertKeysRef.current.set(a.alertKey, now));
        if (audioEnabled) {
          playGentleHazardTone();
          try {
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
              const first = newAlerts[0];
              const utter = new SpeechSynthesisUtterance(
                alertLang === 'TA' && first.titleTa ? first.titleTa : first.title
              );
              utter.lang = alertLang === 'TA' ? 'ta-IN' : 'en-IN';
              utter.rate = 1.05;
              window.speechSynthesis.cancel();
              window.speechSynthesis.speak(utter);
            }
          } catch {
            // Ignore speech synthesis block
          }
        }
      }

      // Track benchmark history for journey summary
      benchmarkHistRef.current.push({
        benchmarkKmh: res.roadAssessment?.benchmark?.candidateBenchmarkKmh ?? null,
        verifiedLimitKmh:
          ['AUTHORITY_VERIFIED_LIMIT', 'FIELD_VERIFIED_LIMIT'].includes(
            res.roadAssessment?.postedSpeedLimit?.provenanceClass
          )
            ? res.roadAssessment?.postedSpeedLimit?.maxspeedKmh
            : null
      });

      // Flush any previously queued offline observations + persist current consented observation
      if (activeJourney?._id) {
        const obsPayload = {
          fix,
          speedResult: res.speedResult,
          matchResult: res.matchResult,
          roadAssessment: res.roadAssessment,
          alerts: newAlerts
        };
        try {
          const rawQ = window.localStorage.getItem('speedtwin_offline_obs_queue');
          const queued = rawQ ? JSON.parse(rawQ) : [];
          if (Array.isArray(queued) && queued.length > 0) {
            const remaining = [];
            for (const item of queued) {
              try {
                await liveApi.observeJourney(item.journeyId, item.obsPayload);
              } catch {
                remaining.push(item);
              }
            }
            window.localStorage.setItem('speedtwin_offline_obs_queue', JSON.stringify(remaining));
          }
          await liveApi.observeJourney(activeJourney._id, obsPayload);
        } catch {
          const rawQ = window.localStorage.getItem('speedtwin_offline_obs_queue');
          const queued = rawQ ? JSON.parse(rawQ) : [];
          queued.push({ journeyId: activeJourney._id, obsPayload });
          window.localStorage.setItem(
            'speedtwin_offline_obs_queue',
            JSON.stringify(queued.slice(-100))
          );
        }
      }
    } catch (err) {
      if (activeJourney?._id) {
        const rawQ = window.localStorage.getItem('speedtwin_offline_obs_queue');
        const queued = rawQ ? JSON.parse(rawQ) : [];
        queued.push({
          journeyId: activeJourney._id,
          obsPayload: {
            fix,
            speedResult: {
              speedKmh: fix.speedMs != null ? Math.round(fix.speedMs * 36) / 10 : null,
              measurementSource: fix.speedMs != null ? 'DEVICE_GPS' : 'UNAVAILABLE',
              qualityStatus: 'VALID',
              speedConfidence: 0.5
            },
            alerts: []
          }
        });
        window.localStorage.setItem(
          'speedtwin_offline_obs_queue',
          JSON.stringify(queued.slice(-100))
        );
      }
      lookupOfflineRuralAdvisory(fix.latitude, fix.longitude)
        .then((adv) => {
          if (adv) setOfflineAdvisory(adv);
        })
        .catch(() => {});
      if (activeJourney?._id) {
        queueConsentedOfflineGpsPoint(activeJourney._id, { fix }).catch(() => {});
      }
      setGpsError(
        `Network interruption (${err.response?.data?.error || err.message}); consented fixes queued locally.`
      );
    }
  };

  const startLiveGps = () => {
    stopAllTracking();
    setIsSyntheticMode(false);
    setDriveModeBanner('LIVE GPS MODE');
    setGpsError(null);

    if (!navigator.geolocation) {
      setGpsStatus('UNAVAILABLE');
      setGpsError('Browser Geolocation API is not supported on this device.');
      return;
    }

    setGpsStatus('LIVE');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsStatus('LIVE');
        setGpsError(null);
        processIncomingFix(
          {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            timestamp: pos.timestamp || Date.now(),
            accuracyMetres: pos.coords.accuracy ?? null,
            speedMs: pos.coords.speed ?? null,
            headingDeg: pos.coords.heading ?? null,
            altitudeM: pos.coords.altitude ?? null
          },
          false
        );
      },
      (err) => {
        if (err.code === 1) {
          setGpsStatus('PERMISSION_DENIED');
          setGpsError(
            'Location permission denied. Enable browser location access (HTTPS required on mobile) or use Synthetic Replay for stage demonstration.'
          );
        } else {
          setGpsStatus('UNAVAILABLE');
          setGpsError(err.message || 'GPS signal unavailable.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
  };

  const pauseTracking = () => {
    if (watchIdRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (synthTimerRef.current) {
      clearInterval(synthTimerRef.current);
      synthTimerRef.current = null;
    }
    setGpsStatus('PAUSED');
  };

  const stopAllTracking = () => {
    if (watchIdRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (synthTimerRef.current) {
      clearInterval(synthTimerRef.current);
      synthTimerRef.current = null;
    }
    setGpsStatus('IDLE');
  };

  const startSyntheticReplay = () => {
    stopAllTracking();
    setIsSyntheticMode(true);
    setDriveModeBanner('SIMULATED DEMONSTRATION MODE');
    setGpsStatus('SYNTHETIC_DEMO');
    setGpsError(null);
    setTrailCoords([]);
    benchmarkHistRef.current = [];

    let idx = 0;
    const emitStep = () => {
      const wp = SYNTHETIC_NH332_WAYPOINTS[idx % SYNTHETIC_NH332_WAYPOINTS.length];
      processIncomingFix(
        {
          latitude: wp.lat,
          longitude: wp.lng,
          timestamp: Date.now(),
          accuracyMetres: 9,
          speedMs: wp.speedMs,
          headingDeg: wp.heading
        },
        true
      );
      idx += 1;
    };
    emitStep();
    synthTimerRef.current = setInterval(emitStep, 2200);
  };

  const handleStartJourneyRecording = async () => {
    if (!isSyntheticMode && !consentChecked) {
      alert('Please review and check the explicit GPS consent box before recording real journey data.');
      return;
    }
    try {
      const res = await liveApi.startJourney({
        anonymousSessionId: getAnonymousSessionId(),
        consentGranted: isSyntheticMode ? true : consentChecked,
        mode: isSyntheticMode ? 'SYNTHETIC_DEMO' : 'REAL_GPS',
        retentionDays
      });
      setActiveJourney(res.journey);
      benchmarkHistRef.current = [];
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  const handleStopJourneyRecording = async () => {
    if (!activeJourney) return;
    try {
      const res = await liveApi.stopJourney(activeJourney._id, {
        benchmarkHistory: benchmarkHistRef.current
      });
      setActiveJourney(null);
      setJourneySummaryModal(res);
      const list = await liveApi.listJourneys();
      setPastJourneys(list.journeys || []);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  const handleDeleteJourney = async (journeyId) => {
    try {
      await liveApi.deleteJourney(journeyId);
      setPastJourneys((prev) => prev.filter((j) => j._id !== journeyId));
      if (journeySummaryModal?.journey?._id === journeyId) {
        setJourneySummaryModal(null);
      }
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  const spd = livePayload?.speedResult;
  const match = livePayload?.matchResult;
  const road = livePayload?.roadAssessment;
  const traffic = livePayload?.liveTraffic;
  const posted = road?.postedSpeedLimit;
  const bench = road?.benchmark;
  const alerts = livePayload?.hazards?.allNearbyHazards || [];

  const currentSpeed = spd?.smoothedSpeedKmh ?? spd?.speedKmh;
  const postedVal = posted?.maxspeedKmh;
  const benchVal = bench?.candidateBenchmarkKmh;

  const speedAboveBenchmark =
    currentSpeed != null && benchVal != null && currentSpeed > benchVal;
  const speedAboveVerifiedLimit =
    currentSpeed != null &&
    postedVal != null &&
    ['AUTHORITY_VERIFIED_LIMIT', 'FIELD_VERIFIED_LIMIT'].includes(posted?.provenanceClass) &&
    currentSpeed > postedVal;

  return (
    <div className="space-y-3">
      {/* Persistent Synthetic Banner */}
      {isSyntheticMode && (
        <div className="rounded-xl bg-purple-950/90 border border-purple-500/60 px-4 py-2 text-xs text-purple-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-purple-300 shrink-0" />
            <span>
              <strong>SYNTHETIC REPLAY MODE:</strong> Vehicle position and speeds are simulated along NH-332
              for stage demonstration—NOT real GPS telemetry. Excluded from real-world speed statistics.
            </span>
          </div>
          <button
            onClick={() => {
              stopAllTracking();
              setIsSyntheticMode(false);
              setLivePayload(null);
            }}
            className="underline font-semibold text-purple-200"
          >
            Reset to Real GPS
          </button>
        </div>
      )}

      {/* Top Live GPS Status & Controls */}
      <div className="rounded-xl bg-[#0B1220] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold border ${
              gpsStatus === 'LIVE'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : gpsStatus === 'SYNTHETIC_DEMO'
                  ? 'bg-purple-500/20 border-purple-400/50 text-purple-200'
                  : gpsStatus === 'PERMISSION_DENIED' || gpsStatus === 'UNAVAILABLE'
                    ? 'bg-red-500/15 border-red-500/40 text-red-300'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            GPS: {gpsStatus}
          </span>

          <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-cyan-300">
            {driveModeBanner}
          </span>

          <span className="text-slate-300 font-mono">
            Acc:{' '}
            {currentFix?.accuracyMetres != null
              ? `±${Math.round(currentFix.accuracyMetres)}m`
              : '—'}
          </span>

          <span className="text-slate-400 hidden sm:inline">
            Updated:{' '}
            {currentFix?.timestamp
              ? new Date(currentFix.timestamp).toLocaleTimeString()
              : 'Waiting'}
          </span>

          {livePayload?.cacheHit && (
            <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
              Cached OSM
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {gpsStatus !== 'LIVE' ? (
            <button
              onClick={startLiveGps}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              <Play className="w-3.5 h-3.5" /> Start Live GPS
            </button>
          ) : (
            <button
              onClick={pauseTracking}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
            >
              <Pause className="w-3.5 h-3.5" /> Pause
            </button>
          )}

          {(gpsStatus === 'LIVE' || gpsStatus === 'PAUSED' || gpsStatus === 'SYNTHETIC_DEMO') && (
            <button
              onClick={stopAllTracking}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
            >
              <Square className="w-3.5 h-3.5" /> Stop
            </button>
          )}

          <button
            onClick={startSyntheticReplay}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/50 text-purple-200 text-xs font-semibold"
          >
            <Sparkles className="w-3.5 h-3.5" /> Synthetic Replay
          </button>

          <button
            onClick={() => {
              setFollowVehicle((v) => !v);
              if (currentFix && mapRef.current) {
                mapRef.current.easeTo({ center: [currentFix.longitude, currentFix.latitude], zoom: 15.5 });
              }
            }}
            className={`p-1.5 rounded-lg border text-xs ${
              followVehicle
                ? 'bg-cyan-600/20 border-cyan-500/50 text-cyan-300'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
            title="Recenter / Follow Vehicle"
          >
            <Crosshair className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setAlertLang((l) => (l === 'EN_TA' ? 'TA' : l === 'TA' ? 'EN' : 'EN_TA'))}
            className="px-2 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-200 text-[11px] font-semibold"
            title="Switch Driver Warning Language (English / Tamil)"
          >
            {alertLang === 'EN_TA' ? 'EN + தமிழ்' : alertLang === 'TA' ? 'தமிழ்' : 'EN'}
          </button>

          <button
            onClick={() => setAudioEnabled((a) => !a)}
            className={`p-1.5 rounded-lg border text-xs ${
              audioEnabled
                ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
            title="Toggle Audio Hazard Chime"
          >
            {audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {gpsError && (
        <div className="rounded-lg bg-red-950/60 border border-red-500/40 px-3.5 py-2 text-xs text-red-200">
          {gpsError}
        </div>
      )}

      {/* SpeedTwin v9 SpeedGuard + NightSight + Offline IndexedDB Proactive Driver Strip */}
      <div className="rounded-xl bg-[#111C2E] border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`font-mono font-semibold px-2 py-0.5 rounded border ${
              speedGuardAlert?.alertClass === 'POSTED_LIMIT_EXCEEDED'
                ? 'bg-red-500/20 border-red-500/50 text-red-300'
                : speedGuardAlert?.alertClass === 'ADVISORY_BENCHMARK_EXCEEDED'
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                  : 'bg-slate-900 border-slate-700 text-emerald-300'
            }`}
          >
            SpeedGuard: {speedGuardAlert?.alertClass || (postedVal == null ? 'POSTED_LIMIT_UNKNOWN' : 'READY')}
          </span>
          <span className="text-slate-300">
            {speedGuardAlert?.reason ||
              'Physical roadside signs govern legal compliance; SpeedTwin provides preliminary context advisories.'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {warningLeadInfo?.recommendedWarningDistanceM && (
            <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 font-mono">
              Advance Lead: {warningLeadInfo.recommendedWarningDistanceM}m
            </span>
          )}
          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-mono">
            NightSight: {nightSightSolar?.actualCondition || 'DAY/NIGHT'}
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 font-mono">
            Offline Packs: {offlinePacksCount}
          </span>
        </div>
      </div>

      {offlineAdvisory && (
        <div className="rounded-xl bg-cyan-950/60 border border-cyan-500/40 px-3.5 py-2 text-xs text-cyan-100">
          <strong>INDEXEDDB OFFLINE RURAL SAFETY PACK ACTIVE:</strong> Matched{' '}
          <span className="font-mono">{offlineAdvisory.segmentCode}</span> ({offlineAdvisory.primaryContext}) ·
          Advisory Benchmark: <strong>{offlineAdvisory.advisoryBenchmarkKmh ?? '—'} km/h</strong> · Verified Posted:{' '}
          <strong>{offlineAdvisory.verifiedPostedLimitKmh ?? 'Unknown'}</strong>.
        </div>
      )}

      {/* Four-Speed Comparison HUD (Vehicle vs Traffic vs Posted vs Safe Benchmark) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* 1. Current Vehicle Speed */}
        <div
          className={`rounded-xl border p-4 bg-[#111C2E] ${
            speedAboveVerifiedLimit
              ? 'border-red-500'
              : speedAboveBenchmark
                ? 'border-amber-500'
                : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>1. CURRENT VEHICLE SPEED</span>
            <span className="font-mono px-1.5 py-0.5 rounded bg-slate-900 text-cyan-300">
              {spd?.measurementSource || 'UNAVAILABLE'}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-4xl font-bold font-mono text-slate-50">
              {currentSpeed != null ? currentSpeed : '—'}
            </span>
            <span className="text-sm text-slate-400">km/h</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            {spd?.note || 'Awaiting valid GPS fix. Missing speed is never shown as 0.'}
          </p>
        </div>

        {/* 2. Recorded Posted Speed Limit */}
        <div className="rounded-xl border border-slate-800 p-4 bg-[#111C2E]">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>2. RECORDED POSTED LIMIT</span>
            <span className="font-mono px-1.5 py-0.5 rounded bg-slate-900 text-amber-300">
              {posted?.provenanceClass || 'UNKNOWN_LIMIT'}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-4xl font-bold font-mono text-slate-50">
              {postedVal != null ? postedVal : '—'}
            </span>
            <span className="text-sm text-slate-400">{postedVal != null ? 'km/h' : 'Unknown'}</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            {posted?.explanation || 'No recorded posted speed limit on OSM for this road segment.'}
          </p>
        </div>

        {/* 3. Recommended Safe-Speed Benchmark */}
        <div className="rounded-xl border border-emerald-500/35 p-4 bg-[#111C2E]">
          <div className="flex items-center justify-between text-[11px] text-emerald-300">
            <span>3. SAFE-SPEED BENCHMARK</span>
            <span className="font-mono px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300">
              PRELIMINARY
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-4xl font-bold font-mono text-emerald-300">
              {benchVal != null ? benchVal : '—'}
            </span>
            <span className="text-sm text-emerald-400/80">km/h</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            {speedAboveBenchmark
              ? `Current speed (+${Math.round(currentSpeed - benchVal)} km/h) exceeds preliminary context safety benchmark.`
              : road
                ? `Context: ${road.primaryContext} · Completeness: ${Math.round(
                    (road.quickSummary?.evidenceCompleteness || 0) * 100
                  )}%`
                : 'Not a legally enforceable limit; reflects Safe System screening context.'}
          </p>
        </div>

        {/* 4. Current Live Traffic Speed */}
        <div className="rounded-xl border border-slate-800 p-4 bg-[#111C2E]">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>4. LIVE TRAFFIC FLOW</span>
            <span className="font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-300">
              {traffic?.congestionLevel || 'GREY'}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-4xl font-bold font-mono text-slate-50">
              {traffic?.available && traffic?.currentSpeedKmh != null ? traffic.currentSpeedKmh : '—'}
            </span>
            <span className="text-sm text-slate-400">
              {traffic?.available ? 'km/h' : 'Unavailable'}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            {traffic?.available
              ? `${traffic.congestionLabel} · Free-flow ${traffic.freeFlowSpeedKmh ?? '—'} km/h`
              : traffic?.message || 'Configure TOMTOM_API_KEY in .env for live traffic speeds.'}
          </p>
        </div>
      </div>

      {/* Main Map + Road Intelligence / Alerts / Journey Recording */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-3">
          {/* Matched Road Strip */}
          <div className="rounded-xl bg-[#0B1220] border border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-slate-400">Matched Road: </span>
              <strong className="text-slate-100">
                {match?.status === 'ROAD_MATCH_UNCERTAIN'
                  ? `ROAD_MATCH_UNCERTAIN (${match.highwayName || 'Ambiguous'})`
                  : match?.highwayName || 'Awaiting GPS / Road Match'}
              </strong>
              {match?.distM != null && (
                <span className="text-slate-400 ml-2 font-mono">
                  (snap {match.distM}m · conf {Math.round((match.confidence || 0) * 100)}%)
                </span>
              )}
            </div>
            {road?.quickSummary?.decisionClass && (
              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-amber-300">
                {road.quickSummary.decisionClass}
              </span>
            )}
          </div>

          {match?.status === 'ROAD_MATCH_UNCERTAIN' && match?.ambiguityReason && (
            <div className="rounded-lg bg-amber-950/50 border border-amber-500/40 px-3 py-2 text-xs text-amber-200">
              {match.ambiguityReason}
            </div>
          )}

          <div className="relative w-full h-[380px] sm:h-[440px] rounded-xl overflow-hidden border border-slate-800">
            <div ref={mapContainerRef} className="w-full h-full" />
          </div>
        </div>

        {/* Right Side: Upcoming Hazards + Consent Journey Controls */}
        <div className="lg:col-span-5 space-y-3">
          {/* Upcoming Mapped Hazards */}
          <div className="rounded-xl bg-[#0B1220] border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                Upcoming Mapped Hazards ({alerts.length})
              </h2>
              <select
                value={lookAheadM}
                onChange={(e) => setLookAheadM(Number(e.target.value))}
                className="bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-[11px] text-slate-300"
              >
                <option value={300}>Look-ahead: 300m</option>
                <option value={450}>Look-ahead: 450m</option>
                <option value={750}>Look-ahead: 750m</option>
              </select>
            </div>
            <p className="text-[10px] text-slate-500">
              Mapped OSM infrastructure &amp; verified hazards ahead along matched road only—does not
              detect live pedestrians, animals, or traffic.
            </p>
            {alerts.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">
                No mapped hazards within {lookAheadM}m ahead on current road.
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {alerts.map((a) => (
                  <div
                    key={a.alertKey}
                    className={`rounded-lg border p-2.5 text-xs flex items-center justify-between gap-2 ${
                      a.severity === 'HIGH'
                        ? 'bg-red-950/35 border-red-500/40 text-red-100'
                        : 'bg-amber-950/25 border-amber-500/35 text-amber-100'
                    }`}
                  >
                    <div>
                      <div className="font-semibold">
                        {alertLang === 'TA' && a.titleTa ? a.titleTa : a.title}
                      </div>
                      {alertLang === 'EN_TA' && a.titleTa && (
                        <div className="text-[10.5px] text-cyan-300 mt-0.5">{a.titleTa}</div>
                      )}
                      <div className="text-[10px] opacity-80">{a.alertType}</div>
                    </div>
                    <span className="font-mono font-bold text-sm shrink-0">
                      {a.distanceAheadM}m
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Consent-Gated Journey Observation Recorder */}
          <div className="rounded-xl bg-[#0B1220] border border-slate-800 p-4 space-y-3">
            <h2 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Consented Anonymous Journey Recording
            </h2>

            {!activeJourney ? (
              <>
                <label className="flex items-start gap-2 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 accent-emerald-400"
                  />
                  <span>
                    I explicitly consent to record anonymous GPS speed &amp; road-match observations
                    during this active session (no personal identity stored; deletable anytime).
                  </span>
                </label>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <select
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                    className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-300"
                  >
                    <option value={7}>Retain: 7 days</option>
                    <option value={30}>Retain: 30 days</option>
                    <option value={90}>Retain: 90 days</option>
                  </select>

                  <button
                    onClick={handleStartJourneyRecording}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    Start Journey Session
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-emerald-300">
                  <span>
                    Recording: <strong className="font-mono">{activeJourney.journeyCode}</strong>
                  </span>
                  <span className="font-mono text-[11px]">{activeJourney.mode}</span>
                </div>
                <button
                  onClick={handleStopJourneyRecording}
                  className="w-full px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold"
                >
                  Stop Journey &amp; Generate Summary
                </button>
              </div>
            )}

            {/* Past Session Journeys */}
            {pastJourneys.length > 0 && (
              <div className="border-t border-slate-800 pt-2.5 space-y-1.5">
                <div className="text-[11px] text-slate-400">Your Session Journeys ({pastJourneys.length})</div>
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {pastJourneys.map((j) => (
                    <div
                      key={j._id}
                      className="flex items-center justify-between text-[11px] bg-slate-900/80 rounded px-2.5 py-1.5"
                    >
                      <button
                        onClick={async () => {
                          const d = await liveApi.getJourney(j._id);
                          setJourneySummaryModal(d);
                        }}
                        className="text-left hover:text-cyan-300 font-mono"
                      >
                        {j.journeyCode} · {j.summary?.totalDistanceKm ?? 0} km ({j.mode})
                      </button>
                      <button
                        onClick={() => handleDeleteJourney(j._id)}
                        title="Delete Journey"
                        className="text-slate-400 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Journey Summary Modal (Section 21) */}
      {journeySummaryModal?.journey && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Journey Summary — {journeySummaryModal.journey.journeyCode}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {journeySummaryModal.journey.summary?.singleVehicleNotice}
                </p>
              </div>
              <button
                onClick={() => setJourneySummaryModal(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <SumBox
                label="Distance"
                val={`${journeySummaryModal.journey.summary?.totalDistanceKm ?? 0} km`}
              />
              <SumBox
                label="Duration"
                val={`${journeySummaryModal.journey.summary?.durationSeconds ?? 0} s`}
              />
              <SumBox
                label="Avg / Max Speed"
                val={`${journeySummaryModal.journey.summary?.avgSpeedKmh ?? '—'} / ${
                  journeySummaryModal.journey.summary?.maxReliableSpeedKmh ?? '—'
                } km/h`}
              />
              <SumBox
                label="Valid / Total Obs"
                val={`${journeySummaryModal.journey.summary?.validObservations ?? 0} / ${
                  journeySummaryModal.journey.summary?.totalObservations ?? 0
                }`}
              />
            </div>

            <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs space-y-1">
              <div>
                <strong>Roads Travelled:</strong>{' '}
                {(journeySummaryModal.journey.roadsTravelled || []).join(', ') || 'None matched'}
              </div>
              <div>
                <strong>Time Above Safety Benchmark:</strong>{' '}
                {journeySummaryModal.journey.summary?.timeAboveBenchmarkSec ?? 0}s ·{' '}
                <strong>Time Above Verified Limit:</strong>{' '}
                {journeySummaryModal.journey.summary?.timeAboveVerifiedLimitSec ?? 0}s ·{' '}
                <strong>GPS Match Coverage:</strong>{' '}
                {journeySummaryModal.journey.summary?.gpsCoveragePct ?? 0}%
              </div>
            </div>

            {(journeySummaryModal.observations || []).length > 1 && (
              <div className="h-44 bg-slate-950 rounded-lg border border-slate-800 p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={(journeySummaryModal.observations || []).map((o, i) => ({
                      idx: i + 1,
                      speedKmh: o.speedKmh
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="idx" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '11px' }} />
                    <Line type="monotone" dataKey="speedKmh" stroke="#06b6d4" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => handleDeleteJourney(journeySummaryModal.journey._id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/15 text-xs"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Journey
              </button>
              <a
                href={liveApi.exportJourneyCsvUrl(journeySummaryModal.journey._id)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" /> Export Journey CSV
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SumBox({ label, val }) {
  return (
    <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="font-mono font-bold text-slate-100 mt-0.5">{val}</div>
    </div>
  );
}
