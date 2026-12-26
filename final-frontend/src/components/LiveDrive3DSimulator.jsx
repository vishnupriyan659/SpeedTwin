import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Map as MapIcon,
  Radio,
  Box,
} from 'lucide-react';
import { buildLiveDriveRoute, RISK_TIERS } from '../engine/liveDriveRoute.js';
import { LiveDriveEngine } from '../engine/LiveDriveEngine.js';
import { LiveDriveCanvasFallbackEngine } from '../engine/LiveDriveCanvasFallbackEngine.js';
import { getWebGLCapabilities, scheduleAfterWebGLCooldown } from '../utils/webglContextGuard.js';
import { SpeedTwinMark } from './SpeedTwinBrandMark.jsx';

const CAMERA_MODES = [
  { id: 'chase', label: 'Chase' },
  { id: 'driver', label: 'Driver' },
  { id: 'aerial', label: 'Aerial' },
];

const PACE_OPTIONS = [
  { value: 0.75, label: '0.75×' },
  { value: 1.0, label: '1×' },
  { value: 1.5, label: '1.5×' },
];

const RISK_ACCENT_HEX = {
  green: '#35E5AA',
  yellow: '#FFB547',
  orange: '#FF8A3D',
  red: '#FF4D61',
};

/**
 * Lightweight SVG Corridor Mini-Map Inset (Zero extra WebGL2 context!)
 * Projects the real OpenStreetMap corridor geometry & colour-coded risk segments
 * with the live vehicle position indicator.
 */
function CorridorMiniMapInset({ route, currentS, onJumpDistance }) {
  const layout = useMemo(() => {
    if (!route?.points?.length) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    // Sample every 2nd point for fast SVG path generation
    const sampled = [];
    for (let i = 0; i < route.points.length; i += 2) {
      const p = route.points[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
      sampled.push(p);
    }

    const pad = 16;
    const w = 152;
    const h = 112;
    const spanX = Math.max(40, maxX - minX);
    const spanZ = Math.max(40, maxZ - minZ);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offsetX = (w - spanX * scale) * 0.5;
    const offsetZ = (h - spanZ * scale) * 0.5;

    const toSvg = (x, z) => [
      offsetX + (x - minX) * scale,
      offsetZ + (z - minZ) * scale,
    ];

    const segPaths = (route.segments || []).map((seg) => {
      const steps = Math.max(2, Math.min(18, Math.ceil(seg.lengthM / 35)));
      const coords = [];
      for (let k = 0; k <= steps; k++) {
        const s = seg.startM + (seg.lengthM * k) / steps;
        const pt = route.sampleAt(s);
        const [sx, sy] = toSvg(pt.x, pt.z);
        coords.push(`${k === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`);
      }
      return {
        id: seg.id,
        d: coords.join(' '),
        color: RISK_ACCENT_HEX[seg.tierId] || '#35E5AA',
        midM: seg.midM,
      };
    });

    return { w, h, toSvg, segPaths };
  }, [route]);

  if (!layout || !route) return null;
  const vehPt = route.sampleAt(currentS || 0);
  const [vx, vy] = layout.toSvg(vehPt.x, vehPt.z);

  return (
    <div className="rounded-[14px] border border-[#E3A7AF]/85 bg-[#FFF9F7]/95 p-2 shadow-[0_12px_30px_rgba(69,38,55,0.16)]">
      <div className="mb-1 flex items-center justify-between px-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[#84596C]">
        <span>Corridor Alignment</span>
        <span className="font-mono tabular-nums text-[#452637]">
          {((currentS || 0) / 1000).toFixed(1)} km
        </span>
      </div>
      <svg
        width={layout.w}
        height={layout.h}
        viewBox={`0 0 ${layout.w} ${layout.h}`}
        className="block rounded-[10px] bg-[#FFE5E5]/45"
        aria-label="Corridor mini-map showing vehicle position"
      >
        {/* Subtle backing casing */}
        {layout.segPaths.map((sp) => (
          <path
            key={`${sp.id}-bg`}
            d={sp.d}
            fill="none"
            stroke="#452637"
            strokeOpacity="0.22"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {/* Risk-coloured segments (clickable to jump) */}
        {layout.segPaths.map((sp) => (
          <path
            key={sp.id}
            d={sp.d}
            fill="none"
            stroke={sp.color}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="cursor-pointer"
            onClick={() => onJumpDistance?.(sp.midM)}
          />
        ))}
        {/* Live ego-vehicle position marker */}
        <circle cx={vx} cy={vy} r="6.5" fill="#B83F59" fillOpacity="0.24" />
        <circle cx={vx} cy={vy} r="3.6" fill="#B83F59" stroke="#FFF9F7" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

/**
 * Realistic 3D Indian Highway Live Drive Demonstration
 * Forward-facing Tamil Nadu corridor reconstruction with Indian left-hand lane discipline,
 * authentic roadside architecture & coconut palm scenery, minimal automotive instrument HUD,
 * compact SVG corridor mini-map, and clean 1-click switching to 2D Navigation / Live GPS.
 */
export default function LiveDrive3DSimulator({
  bundle,
  onBackToNavMap,
  onSwitchToLiveGps,
}) {
  const mountRef = useRef(null);
  const engineRef = useRef(null);
  const route = useMemo(() => buildLiveDriveRoute(bundle), [bundle]);

  const [playing, setPlaying] = useState(true);
  const [cameraMode, setCameraMode] = useState('chase');
  const [pace, setPace] = useState(1.0);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [miniMapVisible, setMiniMapVisible] = useState(true);
  const [telemetry, setTelemetry] = useState(null);
  const [landmarks, setLandmarks] = useState([]);
  const [renderBackend, setRenderBackend] = useState('webgl'); // 'webgl' | 'canvas2d'

  const routeRef = useRef(route);
  routeRef.current = route;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;
  const paceRef = useRef(pace);
  paceRef.current = pace;

  // Mount Three.js WebGL (or Canvas2D fallback) ONCE per simulator mount after GPU cooldown
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    let cancelled = false;
    let activeEngine = null;

    const callbacks = {
      onTelemetry: (d) => {
        if (!cancelled) setTelemetry(d);
      },
      onLandmarkProjections: (items) => {
        if (!cancelled) setLandmarks(items);
      },
    };

    const activateCanvasFallback = () => {
      if (cancelled) return;
      if (activeEngine) {
        try {
          activeEngine.dispose();
        } catch {
          // Ignore disposal error
        }
        activeEngine = null;
      }
      const fallback = new LiveDriveCanvasFallbackEngine(container, callbacks);
      activeEngine = fallback;
      engineRef.current = fallback;
      setRenderBackend('canvas2d');
      fallback.setCameraMode(cameraModeRef.current);
      fallback.setPaceMultiplier(paceRef.current);
      fallback.setPlaying(playingRef.current);
      if (routeRef.current) fallback.loadRoute(routeRef.current);
    };

    const cancelCooldown = scheduleAfterWebGLCooldown(
      () => {
        if (cancelled) return;
        const caps = getWebGLCapabilities();
        let engine = null;
        let usingCanvasFallback = false;

        if (caps.supported) {
          try {
            engine = new LiveDriveEngine(container, {
              ...callbacks,
              onContextLost: () => {
                // Seamlessly fall back to 2D perspective Canvas instead of leaving a dead canvas
                activateCanvasFallback();
              },
            });
          } catch {
            engine = null;
          }
        }

        if (!engine) {
          usingCanvasFallback = true;
          engine = new LiveDriveCanvasFallbackEngine(container, callbacks);
        }

        activeEngine = engine;
        engineRef.current = engine;
        setRenderBackend(usingCanvasFallback ? 'canvas2d' : 'webgl');
        engine.setCameraMode(cameraModeRef.current);
        engine.setPaceMultiplier(paceRef.current);
        engine.setPlaying(playingRef.current);
        if (routeRef.current) engine.loadRoute(routeRef.current);
      },
      { cooldownMs: 110 }
    );

    return () => {
      cancelled = true;
      cancelCooldown();
      if (activeEngine) {
        activeEngine.dispose();
        activeEngine = null;
      }
      engineRef.current = null;
    };
  }, []);

  // Load new corridor geometry into the existing engine without destroying its WebGL context
  useEffect(() => {
    if (route && engineRef.current) {
      engineRef.current.loadRoute(route);
    }
  }, [route]);

  useEffect(() => {
    engineRef.current?.setPlaying(playing);
  }, [playing]);

  useEffect(() => {
    engineRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    engineRef.current?.setPaceMultiplier(pace);
  }, [pace]);

  // Keyboard shortcuts: H toggles Zen HUD, Space toggles Play/Pause, C cycles camera
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((prev) => !prev);
      } else if (e.key === 'c' || e.key === 'C') {
        setCameraMode((prev) =>
          prev === 'chase' ? 'driver' : prev === 'driver' ? 'aerial' : 'chase'
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleScrub = useCallback(
    (e) => {
      if (!route || !engineRef.current) return;
      const pct = Number(e.target.value);
      engineRef.current.jumpToDistance((pct / 100) * route.totalLengthM);
    },
    [route]
  );

  const seg = telemetry?.currentSegment;
  const tier = seg?.tier || RISK_TIERS.green;
  const tierAccent = RISK_ACCENT_HEX[seg?.tierId] || '#35E5AA';
  const speedWarning = telemetry?.speedWarning;
  const corridorCode =
    bundle?.corridor?.highwayCode || bundle?.corridor?.shortCode || bundle?.corridor?.code || 'NH-332';
  const corridorName = bundle?.corridor?.name || 'Tamil Nadu Highway Corridor';
  const distanceKm = ((telemetry?.sMeters ?? 0) / 1000).toFixed(2);
  const totalKm = ((telemetry?.totalLengthM ?? route?.totalLengthM ?? 0) / 1000).toFixed(1);

  // Strictly honest legal posted limit lookup (never fabricated)
  const verifiedPostedLimit =
    seg?.recordedPostedLimitKmh ?? seg?.postedSpeedLimitKmh ?? null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#D5E1EA] select-none">
      {/* Full-Viewport 3D WebGL Canvas */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Projected 3D Landmark Callouts (Zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {landmarks.map((lm) => {
          const accent = RISK_ACCENT_HEX[lm.riskTier] || '#B83F59';
          return (
            <div
              key={lm.id}
              style={{
                transform: `translate3d(${lm.x}px, ${lm.y}px, 0) translate(-50%, -100%)`,
                borderColor: accent,
              }}
              className="absolute left-0 top-0 flex items-center gap-1.5 rounded-[10px] border bg-[#FFF9F7]/95 px-2.5 py-1 text-[11px] font-medium text-[#452637] shadow-[0_6px_18px_rgba(69,38,55,0.18)]"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: accent }}
              />
              <span className="max-w-[140px] truncate font-semibold">{lm.label}</span>
              <span className="font-mono text-[10px] font-bold tabular-nums text-[#6E4458]">
                {lm.distanceMeters}m
              </span>
            </div>
          );
        })}
      </div>

      {/* Top-Left: Corridor Identity & Honest Illustrative Label (clears persistent FloatingNavDock) */}
      <div className="pointer-events-auto absolute left-3.5 md:left-[80px] top-3.5 z-20 flex flex-col items-start gap-1.5">
        <div className="flex items-center gap-2.5 rounded-[14px] border border-[#E3A7AF] bg-[#FFF9F7]/96 px-3.5 py-2 shadow-[0_10px_26px_rgba(69,38,55,0.14)]">
          <SpeedTwinMark size={18} variant="blossom" />
          <div className="flex items-baseline gap-2">
            <span className="font-condensed text-xs font-bold uppercase tracking-[0.09em] text-[#B83F59]">
              {corridorCode}
            </span>
            <span className="text-[#E3A7AF]">·</span>
            <span className="font-serif text-[14.5px] font-semibold text-[#452637]">
              {corridorName}
            </span>
          </div>
        </div>

        <div className="rounded-[9px] border border-[#E3A7AF]/75 bg-[#FFF9F7]/90 px-2.5 py-1 text-[10px] font-medium text-[#6E4458] shadow-xs">
          {renderBackend === 'canvas2d'
            ? 'Illustrative perspective drive · OSM road alignment · Left-hand lane (Canvas mode)'
            : 'Illustrative 3D reconstruction · OSM road alignment · Left-hand lane'}
        </div>
      </div>

      {/* Top-Right: Clear Mode Switcher (3D Simulated Drive | 2D Map | Live GPS) + Zen HUD Toggle */}
      <div className="pointer-events-auto absolute right-3.5 top-3.5 z-20 flex flex-wrap items-center justify-end gap-2">
        <div
          role="group"
          aria-label="Live Drive view mode"
          className="inline-flex items-center rounded-[12px] border border-[#E3A7AF] bg-[#FFF9F7]/96 p-0.5 shadow-[0_8px_22px_rgba(69,38,55,0.12)]"
        >
          <button
            type="button"
            aria-pressed="true"
            className="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-[#B83F59] px-2.5 text-[11px] font-bold text-[#FFF5F2] shadow-xs cursor-default"
          >
            <Box className="h-3.5 w-3.5 text-[#F5D9A6]" />
            <span>3D Drive</span>
          </button>
          <button
            type="button"
            onClick={onBackToNavMap}
            className="st-interactive inline-flex h-8 items-center gap-1.5 rounded-[9px] px-2.5 text-[11px] font-semibold text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span>2D Map</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToLiveGps || onBackToNavMap}
            className="st-interactive inline-flex h-8 items-center gap-1.5 rounded-[9px] px-2.5 text-[11px] font-semibold text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637] cursor-pointer"
          >
            <Radio className="h-3.5 w-3.5 text-[#B83F59]" />
            <span>Live GPS</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMiniMapVisible((v) => !v)}
          title={miniMapVisible ? 'Hide corridor mini-map' : 'Show corridor mini-map'}
          className={`hidden sm:inline-flex h-9 items-center gap-1.5 rounded-[12px] border px-2.5 text-[11px] font-semibold shadow-[0_6px_18px_rgba(69,38,55,0.12)] transition cursor-pointer ${
            miniMapVisible
              ? 'border-[#B83F59]/60 bg-[#FFD5D5]/95 text-[#452637]'
              : 'border-[#E3A7AF] bg-[#FFF9F7]/95 text-[#6E4458] hover:text-[#452637]'
          }`}
        >
          <MapIcon className="h-3.5 w-3.5 text-[#B83F59]" />
          <span>Mini-map</span>
        </button>

        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          title="Toggle HUD (H)"
          className="inline-flex h-9 items-center gap-1.5 rounded-[12px] border border-[#E3A7AF] bg-[#FFF9F7]/95 px-3 text-[11px] font-semibold text-[#6E4458] shadow-[0_6px_18px_rgba(69,38,55,0.12)] transition hover:bg-[#FFD5D5] hover:text-[#452637] cursor-pointer"
        >
          {dockCollapsed ? (
            <Eye className="h-3.5 w-3.5 text-[#B83F59]" />
          ) : (
            <EyeOff className="h-3.5 w-3.5 text-[#B83F59]" />
          )}
          <span className="hidden sm:inline">{dockCollapsed ? 'Show HUD' : 'Zen View'}</span>
        </button>
      </div>

      {/* Advance Contextual Safety Cue (Explains WHY to slow down when approaching within 220m) */}
      {speedWarning && speedWarning.distanceMeters <= 220 && !dockCollapsed && (
        <div className="pointer-events-none absolute left-1/2 top-[72px] z-20 -translate-x-1/2">
          <div className="flex items-center gap-2.5 rounded-[14px] border-2 border-[#FFB547] bg-[#FFF9F7]/96 px-4 py-2 shadow-[0_12px_30px_rgba(69,38,55,0.18)]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" />
            <div className="text-xs text-[#452637]">
              <span className="font-bold">Ease to {speedWarning.targetSpeedKmh} km/h</span>
              <span className="mx-1.5 text-[#E3A7AF]">·</span>
              <span className="font-mono font-semibold tabular-nums text-[#6E4458]">
                {Math.round(speedWarning.distanceMeters)} m ahead
              </span>
              {speedWarning.reason && (
                <>
                  <span className="mx-1.5 text-[#E3A7AF]">·</span>
                  <span className="font-medium text-[#6E4458]">{speedWarning.reason}</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compact SVG Corridor Mini-Map Inset (Bottom-Left clear of FloatingNavDock) */}
      {miniMapVisible && !dockCollapsed && (
        <div className="pointer-events-auto hidden md:block absolute left-[80px] bottom-5 z-20">
          <CorridorMiniMapInset
            route={route}
            currentS={telemetry?.sMeters ?? 0}
            onJumpDistance={(s) => engineRef.current?.jumpToDistance(s)}
          />
        </div>
      )}

      {/* Minimal Automotive Instrument Cluster & Playback Bar (Unobstructed Road Ahead) */}
      <div className="pointer-events-auto absolute bottom-4 left-1/2 z-20 w-[min(94vw,760px)] -translate-x-1/2">
        {dockCollapsed ? (
          <div className="mx-auto flex w-fit items-center gap-3 rounded-[14px] border border-[#E3A7AF] bg-[#FFF9F7]/95 px-4 py-2 shadow-[0_12px_30px_rgba(69,38,55,0.16)]">
            <span className="font-mono text-base font-bold tabular-nums text-[#452637]">
              {telemetry?.currentSpeedKmh ?? 0} km/h
            </span>
            <span className="text-[#E3A7AF]">·</span>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#6E4458]">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: tierAccent }} />
              Advisory {seg?.recommendedSpeedKmh ?? '--'} km/h
            </span>
            <button
              type="button"
              onClick={() => setDockCollapsed(false)}
              aria-label="Expand 3D Drive controls"
              className="ml-1 flex h-7 w-7 items-center justify-center rounded-[9px] border border-[#E3A7AF] bg-[#FFD5D5] text-[#452637] hover:bg-[#FFB3B8] cursor-pointer"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="rounded-[18px] border border-[#E3A7AF] bg-[#FFF9F7]/96 px-4 py-3 text-[#452637] shadow-[0_18px_44px_rgba(69,38,55,0.18)]">
            {/* Top Row: Automotive Speed Trio + Camera & Playback Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* 3-Part Honest Automotive Instrument Trio */}
              <div className="flex items-center gap-3">
                {/* 1. Current Speed */}
                <div className="flex flex-col items-center rounded-[12px] border border-[#E3A7AF]/75 bg-[#FFE5E5]/70 px-3 py-1.5 min-w-[74px]">
                  <span className="text-[9px] font-bold uppercase tracking-[0.07em] text-[#84596C]">
                    Speed
                  </span>
                  <span className="font-mono text-2xl font-extrabold leading-none tabular-nums text-[#452637]">
                    {telemetry?.currentSpeedKmh ?? 0}
                  </span>
                  <span className="text-[9px] font-semibold text-[#6E4458]">km/h</span>
                </div>

                {/* 2. Legal Posted Limit (Strictly Honest — Unverified when absent) */}
                <div className="flex flex-col items-center rounded-[12px] border border-[#E3A7AF]/75 bg-[#FFF5F2] px-2.5 py-1.5 min-w-[72px]">
                  <span className="text-[9px] font-bold uppercase tracking-[0.07em] text-[#84596C]">
                    Posted
                  </span>
                  <span
                    className={`font-mono font-bold leading-tight tabular-nums ${
                      verifiedPostedLimit !== null
                        ? 'text-lg text-[#452637]'
                        : 'text-[11px] text-[#6E4458] py-1'
                    }`}
                  >
                    {verifiedPostedLimit !== null ? verifiedPostedLimit : 'Unverified'}
                  </span>
                  {verifiedPostedLimit !== null && (
                    <span className="text-[9px] font-semibold text-[#6E4458]">legal</span>
                  )}
                </div>

                {/* 3. Recommended Safe Advisory */}
                <div
                  className="flex flex-col items-center rounded-[12px] border px-2.5 py-1.5 min-w-[78px]"
                  style={{
                    borderColor: tierAccent,
                    backgroundColor: `${tierAccent}1A`,
                  }}
                >
                  <span className="text-[9px] font-bold uppercase tracking-[0.07em] text-[#452637]">
                    Advisory
                  </span>
                  <span className="font-mono text-lg font-extrabold leading-tight tabular-nums text-[#452637]">
                    {seg?.recommendedSpeedKmh ?? '--'}
                  </span>
                  <span className="text-[9px] font-semibold text-[#6E4458]">{tier.shortLabel}</span>
                </div>

                {/* Segment Context */}
                <div className="hidden lg:block min-w-0 pl-1">
                  <div className="max-w-[165px] truncate font-serif text-[13.5px] font-semibold text-[#452637]">
                    {seg?.name || seg?.roadContext || 'Corridor Segment'}
                  </div>
                  <div className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[#6E4458]">
                    {distanceKm} / {totalKm} km
                  </div>
                </div>
              </div>

              {/* Right: Camera, Pace, Play/Pause & Next Zone */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className="inline-flex items-center rounded-[10px] border border-[#E3A7AF] bg-[#FFE5E5] p-0.5"
                  role="group"
                  aria-label="Camera perspective"
                >
                  {CAMERA_MODES.map((m) => {
                    const active = cameraMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setCameraMode(m.id)}
                        className={`rounded-[8px] px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          active
                            ? 'bg-[#B83F59] text-[#FFF5F2] shadow-xs'
                            : 'text-[#6E4458] hover:text-[#452637]'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  className="inline-flex items-center rounded-[10px] border border-[#E3A7AF] bg-[#FFE5E5] p-0.5"
                  role="group"
                  aria-label="Simulation pace"
                >
                  {PACE_OPTIONS.map((opt) => {
                    const active = pace === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPace(opt.value)}
                        className={`rounded-[8px] px-1.5 py-1 font-mono text-[10.5px] font-semibold tabular-nums transition cursor-pointer ${
                          active
                            ? 'bg-[#F5D9A6] text-[#452637]'
                            : 'text-[#6E4458] hover:text-[#452637]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  aria-label={playing ? 'Pause 3D drive' : 'Resume 3D drive'}
                  className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#B83F59] text-[#FFF5F2] shadow-xs transition hover:bg-[#9E324A] cursor-pointer"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.jumpToNextHazard()}
                  title="Jump to next landmark / hazard"
                  className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-[#E3A7AF] bg-[#FFD5D5] px-2.5 text-[11px] font-semibold text-[#452637] transition hover:bg-[#FFB3B8] cursor-pointer"
                >
                  <SkipForward className="h-3.5 w-3.5 text-[#B83F59]" />
                  <span className="hidden sm:inline">Next Zone</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDockCollapsed(true)}
                  aria-label="Collapse controls"
                  className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#6E4458] transition hover:bg-[#FFD5D5] hover:text-[#452637] cursor-pointer"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Bottom Row: Corridor Progress Scrubber */}
            <div className="mt-2.5 flex items-center gap-3">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#84596C]">
                Chainage
              </span>
              <input
                type="range"
                min={0}
                max={99}
                step={0.5}
                value={telemetry?.progressPct ?? 0}
                onChange={handleScrub}
                aria-label="Corridor distance progress"
                className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-[#FFE5E5] accent-[#B83F59]"
              />
              <span className="font-mono text-[10.5px] font-bold tabular-nums text-[#6E4458]">
                {Math.round(telemetry?.progressPct ?? 0)}%
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
