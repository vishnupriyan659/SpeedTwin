import React, { useEffect, useRef, useState, useCallback } from 'react';
import { SpeedTwinMark } from './SpeedTwinBrandMark.jsx';
import { SpeedTwinWordmark } from './SpeedTwinWordmark.jsx';
import { useReducedMotionPref } from './MotionPrimitives.jsx';
import { useAppStore } from '../store/useAppStore.js';
import {
  alignSourceOrientation,
  emitCoupeCursorHandoff,
  getLastIntroPointer,
  interpolatePolylines,
  isOverviewMapReadyForHandoff,
  sampleProjectedCorridor,
  setIntroRoadHandoffReady,
  startIntroPointerTracking,
} from '../utils/introSpatialBridge.js';
import {
  COCONUT_PALMS,
  PADDY_FIELDS,
  SHADE_TREES,
  VILLAGE_BUILDINGS,
  drawCoconutPalm,
  drawCrossingPedestrian,
  drawCulvertBridgeParapets,
  drawDistantBirds,
  drawElectricityLine,
  drawIrrigationChannel,
  drawMilestoneStone,
  drawPaddyField,
  drawRoadsideTeaShop,
  drawRoundedRect,
  drawShadeTree,
  drawShoulderCyclist,
  drawTiledVillageHouse,
  drawVillageSchool,
} from './intro/tamilNaduDiorama.js';

/**
 * In-memory per-page-load guard (NEVER sessionStorage / localStorage):
 * - Resets automatically to `false` on every fresh app open and every full browser refresh.
 * - Persists as `true` across internal module switches, route transitions, highway switches,
 *   map mode switches, and React re-renders so the introduction never replays mid-session.
 */
let introPlayedThisPageLoad = false;

// Choreographed 7.32-second single-road, single-wordmark continuous timeline:
// 1. Miniature Tamil Nadu world + school crossing safety story (0.00–4.85s)
// 2. Single continuous highway morphs directly to exact live MapLibre projection (4.85–6.24s)
//    while the surrounding diorama dissolves into the real geographical basemap (5.25–6.45s)
//    and the real map's corridor overlay stays hidden (ZERO duplicate/competing road!)
// 3. During the final map reveal (5.60s), the strawberry floating header enters smoothly (320ms)
//    and the single SpeedTwin wordmark begins its synchronized 800ms docking glide (5.65–6.45s)
// 4. Atomic single-frame road handoff at 6.26s (morphT === 1.000 pixel-identical lock)
// 5. Atomic single-frame wordmark dock at 6.45s — strictly BEFORE remaining dashboard controls enter
// 6. Remaining workspace controls & illustrated landmarks enter at 6.50s; coupe hands off by 7.08s
const TOTAL_DURATION_MS = 7320;
const ROAD_HANDOFF_MS = 6260;
const CHROME_REVEAL_MS = 5600;
const WORDMARK_FLIGHT_START_SEC = 5.65;
const WORDMARK_FLIGHT_DURATION_SEC = 0.8; // 800ms (within 700–900ms target)
const WORDMARK_DOCK_MS = 6450;
const WORKSPACE_HANDOFF_MS = 6500;
const COUPE_HANDOFF_MS = 7080;

const SAMPLES = 120;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / Math.max(0.0001, e1 - e0));
  return t * t * (3 - 2 * t);
};
const smootherstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / Math.max(0.0001, e1 - e0));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/**
 * Refined continuous deceleration curve (gentle launch, silky long settle, strictly zero bounce)
 */
const easeWordmarkFlight = (t) => {
  const u = clamp01(t);
  // Smooth cubic-in blended into quintic-out deceleration
  const c = u < 0.32 ? (u / 0.32) * (u / 0.32) * 0.22 : 0.22 + (1 - Math.pow(1 - (u - 0.32) / 0.68, 3.2)) * 0.78;
  return clamp01(c);
};

/**
 * Smooth S-curved Tamil Nadu highway spine in world space (x: -680..740)
 */
function roadPoint(s) {
  const x = lerp(-680, 740, s);
  const y =
    110 * Math.sin(s * Math.PI * 1.45 - 0.55) +
    36 * Math.cos(s * Math.PI * 2.2 + 0.3) +
    18;
  return { x, y };
}

function roadTangentAngle(s) {
  const eps = 0.002;
  const p1 = roadPoint(Math.max(0, s - eps));
  const p2 = roadPoint(Math.min(1, s + eps));
  return Math.atan2(p2.y - p1.y, p2.x - p1.x);
}

function illustratedBandColor(s) {
  if (s < 0.34) return '#35E5AA';
  if (s < 0.48) return '#FFB547';
  if (s < 0.62) return '#FF4D61';
  if (s < 0.76) return '#FFB547';
  return '#35E5AA';
}

/**
 * Choreographed coupe motion for the Tamil Nadu school-crossing road safety story:
 * - 0.0–2.55s: Smooth sunlit cruise past culvert bridge, tea shop & cyclist
 * - 2.55–4.35s: Visibly decelerates approaching the school zebra crossing (s ≈ 0.50),
 *               illuminating red brake lights and yielding cleanly while the schoolchild crosses
 * - 4.35–7.2s: Calm controlled continuation once the pedestrian reaches the opposite shoulder
 */
function computeCoupeMotion(sec) {
  if (sec <= 2.55) {
    const s = 0.14 + (sec / 2.55) * 0.295;
    return { s, braking: 0, speed: 0.11 };
  }
  if (sec <= 4.35) {
    const u = (sec - 2.55) / 1.8;
    const eased = 1 - Math.pow(1 - u, 2.8);
    const s = 0.435 + eased * 0.068;
    const braking = Math.sin(clamp01((sec - 2.65) / 1.65) * Math.PI);
    return { s, braking, speed: lerp(0.11, 0.008, u) };
  }
  const u = clamp01((sec - 4.35) / 2.95);
  const easedResume = u * u * (3 - 2 * u);
  const s = 0.503 + easedResume * 0.155;
  return { s, braking: 0, speed: lerp(0.012, 0.068, Math.min(1, u * 2.2)) };
}

function drawSportsCoupe(ctx, x, y, angle, braking, speed, scale = 1, alpha = 1) {
  if (alpha <= 0.01 || scale <= 0.05) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Soft sunlit ground shadow (offset south-east)
  ctx.save();
  ctx.translate(3, 4.8);
  ctx.fillStyle = 'rgba(69, 38, 55, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 11.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Warm daylight headlight beams ahead
  ctx.save();
  const beamGrad = ctx.createLinearGradient(18, 0, 44, 0);
  beamGrad.addColorStop(0, 'rgba(255, 249, 232, 0.56)');
  beamGrad.addColorStop(1, 'rgba(255, 249, 232, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(18, -6.2);
  ctx.lineTo(44, -12.5);
  ctx.lineTo(44, -1);
  ctx.lineTo(18, -2.4);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(18, 6.2);
  ctx.lineTo(44, 12.5);
  ctx.lineTo(44, 1);
  ctx.lineTo(18, 2.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Gentle rear speed lines while cruising
  if (speed > 0.065) {
    const lineAlpha = clamp01((speed - 0.065) / 0.04) * 0.52;
    ctx.save();
    ctx.globalAlpha = alpha * lineAlpha;
    ctx.strokeStyle = '#F5D9A6';
    ctx.lineWidth = 1.45;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-26, -5);
    ctx.lineTo(-37, -5);
    ctx.moveTo(-28, 0);
    ctx.lineTo(-42, 0);
    ctx.moveTo(-26, 5);
    ctx.lineTo(-37, 5);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle deceleration awareness ring when yielding at the school crossing
  if (braking > 0.08) {
    ctx.save();
    ctx.globalAlpha = alpha * braking * 0.3;
    ctx.strokeStyle = '#FF4D61';
    ctx.lineWidth = 1.55;
    ctx.beginPath();
    ctx.arc(0, 0, 26 + braking * 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4 Tyres
  ctx.fillStyle = '#2B1723';
  drawRoundedRect(ctx, 7.5, -11.4, 8.2, 3.1, 1.25);
  ctx.fill();
  drawRoundedRect(ctx, 7.5, 8.3, 8.2, 3.1, 1.25);
  ctx.fill();
  drawRoundedRect(ctx, -16.5, -11.6, 8.6, 3.2, 1.25);
  ctx.fill();
  drawRoundedRect(ctx, -16.5, 8.4, 8.6, 3.2, 1.25);
  ctx.fill();

  // Side mirrors
  ctx.fillStyle = '#F58B91';
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(6.5, -9.0);
  ctx.lineTo(4.2, -12.3);
  ctx.lineTo(2.4, -11.8);
  ctx.lineTo(4.2, -8.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(6.5, 9.0);
  ctx.lineTo(4.2, 12.3);
  ctx.lineTo(2.4, 11.8);
  ctx.lineTo(4.2, 8.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sculpted Champagne Coupe Body
  ctx.beginPath();
  ctx.moveTo(-21, -6.2);
  ctx.bezierCurveTo(-21.2, -9.2, -17.8, -10.4, -13.5, -10.3);
  ctx.bezierCurveTo(-6, -10.0, 3, -9.5, 10.5, -9.7);
  ctx.bezierCurveTo(16.2, -9.7, 21.2, -7.1, 22.4, -3.2);
  ctx.quadraticCurveTo(23.1, 0, 22.4, 3.2);
  ctx.bezierCurveTo(21.2, 7.1, 16.2, 9.7, 10.5, 9.7);
  ctx.bezierCurveTo(3, 9.5, -6, 10.0, -13.5, 10.3);
  ctx.bezierCurveTo(-17.8, 10.4, -21.2, 9.2, -21, 6.2);
  ctx.closePath();
  ctx.fillStyle = '#F5D9A6';
  ctx.fill();
  ctx.lineWidth = 1.45;
  ctx.strokeStyle = '#452637';
  ctx.stroke();

  // Signature Strawberry Racing Stripe
  ctx.fillStyle = '#F58B91';
  ctx.fillRect(-19.5, -1.95, 39.5, 3.9);
  ctx.fillStyle = 'rgba(255, 246, 244, 0.72)';
  ctx.fillRect(-19.5, -0.45, 39.5, 0.9);

  // Curved Panoramic Front Windscreen
  ctx.beginPath();
  ctx.moveTo(2.0, -7.1);
  ctx.quadraticCurveTo(9.2, -6.3, 10.8, 0);
  ctx.quadraticCurveTo(9.2, 6.3, 2.0, 7.1);
  ctx.lineTo(-0.2, 5.1);
  ctx.lineTo(-0.2, -5.1);
  ctx.closePath();
  ctx.fillStyle = '#452637';
  ctx.fill();

  // Windscreen sunlit highlight
  ctx.beginPath();
  ctx.moveTo(6.2, -4.9);
  ctx.quadraticCurveTo(8.5, -3.3, 8.9, -0.8);
  ctx.strokeStyle = 'rgba(255, 232, 232, 0.65)';
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Tapered Coupe Roof
  drawRoundedRect(ctx, -9.8, -5.1, 9.6, 10.2, 2.5);
  ctx.fillStyle = '#F5D9A6';
  ctx.fill();
  ctx.strokeStyle = '#452637';
  ctx.lineWidth = 1.05;
  ctx.stroke();
  ctx.fillStyle = '#F58B91';
  ctx.fillRect(-9.2, -1.65, 8.4, 3.3);

  // Rear Fastback Windscreen
  ctx.beginPath();
  ctx.moveTo(-10.2, -4.9);
  ctx.lineTo(-16.8, -3.5);
  ctx.quadraticCurveTo(-18.2, 0, -16.8, 3.5);
  ctx.lineTo(-10.2, 4.9);
  ctx.closePath();
  ctx.fillStyle = '#452637';
  ctx.fill();

  // Slim Headlights
  ctx.strokeStyle = '#FFFDF8';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(17.5, -7.0);
  ctx.lineTo(20.6, -4.5);
  ctx.moveTo(17.5, 7.0);
  ctx.lineTo(20.6, 4.5);
  ctx.stroke();

  // Tail Lights (glow brightly when yielding for crossing pedestrian)
  if (braking > 0.05) {
    ctx.save();
    ctx.globalAlpha = alpha * braking * 0.66;
    ctx.fillStyle = '#FF4D61';
    ctx.beginPath();
    ctx.arc(-22.5, -5.0, 6.4, 0, Math.PI * 2);
    ctx.arc(-22.5, 5.0, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = braking > 0.1 ? '#FF4D61' : '#C92F4A';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-20.4, -6.4);
  ctx.lineTo(-20.4, -2.5);
  ctx.moveTo(-20.4, 2.5);
  ctx.lineTo(-20.4, 6.4);
  ctx.stroke();

  ctx.restore();
}

function drawRoadDirectionSign(ctx, x, y, label) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(69, 38, 55, 0.16)';
  drawRoundedRect(ctx, -21 + 3, -10 + 4, 42, 18, 4);
  ctx.fill();
  ctx.fillStyle = '#2E7D5B';
  ctx.strokeStyle = '#FFF9EE';
  ctx.lineWidth = 1.4;
  drawRoundedRect(ctx, -21, -10, 42, 18, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FFF9EE';
  ctx.font = '700 8.5px "Barlow Condensed", "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -0.5);
  ctx.restore();
}

function drawColoredScreenPolyline(ctx, screenPts, widthPx, alpha = 1) {
  if (!screenPts?.length || screenPts.length < 2 || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = widthPx;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let runStart = 0;
  let runColor = screenPts[0].color || '#35E5AA';

  for (let i = 1; i < screenPts.length; i++) {
    const col = screenPts[i].color || runColor;
    const isLast = i === screenPts.length - 1;
    if (col !== runColor || isLast) {
      ctx.beginPath();
      ctx.moveTo(screenPts[runStart].x, screenPts[runStart].y);
      for (let j = runStart + 1; j <= i; j++) {
        ctx.lineTo(screenPts[j].x, screenPts[j].y);
      }
      ctx.strokeStyle = runColor;
      ctx.stroke();
      runStart = i;
      runColor = col;
    }
  }
  ctx.restore();
}

/**
 * Sunlit Pastel Tamil Nadu Miniature-World Cinematic Introduction (~8.8 seconds)
 *
 * Strictly ONE visible SpeedTwin wordmark throughout the entire intro & transition:
 * - While `!introWordmarkDocked`, OpeningSequence owns the sole SpeedTwin wordmark instance,
 *   while FloatingCorridorPanel reserves an empty slot of identical geometry (`134.33 x 23`).
 * - At 6.20s the empty floating header unfolds; at 6.65s we measure its exact live
 *   `getBoundingClientRect()` (honouring any saved draggable position & responsive layout).
 * - From 6.65s to 7.95s (1300ms) the wordmark glides with continuous refined deceleration,
 *   zero bounce, and full opacity directly onto the reserved slot.
 * - At 7.95s `setIntroWordmarkDocked(true)` atomically unmounts the flying wordmark and mounts
 *   the header wordmark in the exact same synchronous React commit, immediately running the
 *   champagne road-marking reflection before remaining workspace controls enter at 8.06s.
 */
export default function OpeningSequence({ onComplete }) {
  const reducedMotion = useReducedMotionPref();
  const [dismissed, setDismissed] = useState(() => introPlayedThisPageLoad);

  const introWordmarkDocked = useAppStore((s) => s.introWordmarkDocked);
  const setIntroChromeReveal = useAppStore((s) => s.setIntroChromeReveal);
  const setIntroWordmarkDocked = useAppStore((s) => s.setIntroWordmarkDocked);

  const overlayRef = useRef(null);
  const canvasRef = useRef(null);
  const wordmarkStageRef = useRef(null);
  const wordmarkClipRef = useRef(null);
  const wordmarkLockupRef = useRef(null);
  const wordmarkSvgRef = useRef(null);
  const skipBtnRef = useRef(null);

  const rafRef = useRef(null);
  const startTimeRef = useRef(null);
  const completedRef = useRef(introPlayedThisPageLoad);
  const roadHandoffFiredRef = useRef(introPlayedThisPageLoad);
  const chromeRevealFiredRef = useRef(introPlayedThisPageLoad);
  const handoffFiredRef = useRef(introPlayedThisPageLoad);
  const wordmarkDockedFiredRef = useRef(introPlayedThisPageLoad);
  const coupeHandoffFiredRef = useRef(introPlayedThisPageLoad);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const finishIntro = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    introPlayedThisPageLoad = true;
    roadHandoffFiredRef.current = true;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIntroRoadHandoffReady(true);
    setIntroChromeReveal(true);
    setIntroWordmarkDocked(true);
    setDismissed(true);
    if (!handoffFiredRef.current) {
      handoffFiredRef.current = true;
      onCompleteRef.current?.();
    }
    if (!coupeHandoffFiredRef.current) {
      coupeHandoffFiredRef.current = true;
      const ptr = getLastIntroPointer();
      if (ptr.isFinePointer && ptr.hasPointer) {
        window.setTimeout(() => {
          emitCoupeCursorHandoff({ x: ptr.x, y: ptr.y, angleDeg: -32 });
        }, 16);
      }
    }
  }, [setIntroChromeReveal, setIntroWordmarkDocked]);

  useEffect(() => {
    if (dismissed || reducedMotion) return undefined;
    return startIntroPointerTracking();
  }, [dismissed, reducedMotion]);

  useEffect(() => {
    if (dismissed || reducedMotion) {
      finishIntro();
    }
  }, [dismissed, reducedMotion, finishIntro]);

  useEffect(() => {
    if (dismissed || reducedMotion) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismissed, reducedMotion, finishIntro]);

  useEffect(() => {
    if (dismissed || reducedMotion || completedRef.current) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      finishIntro();
      return undefined;
    }

    let viewportW = window.innerWidth;
    let viewportH = window.innerHeight;

    const dioramaCanvas = document.createElement('canvas');
    const dioramaCtx = dioramaCanvas.getContext('2d');

    // Cached FLIP metrics — invalidated on resize so landing stays exact even if viewport changes
    let cachedFlipMetrics = null;
    let baseRestRect = null;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewportW = window.innerWidth;
      viewportH = window.innerHeight;
      canvas.width = Math.round(viewportW * dpr);
      canvas.height = Math.round(viewportH * dpr);
      canvas.style.width = `${viewportW}px`;
      canvas.style.height = `${viewportH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      dioramaCanvas.width = Math.round(viewportW * dpr);
      dioramaCanvas.height = Math.round(viewportH * dpr);
      if (dioramaCtx) {
        dioramaCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      cachedFlipMetrics = null;
      baseRestRect = null;
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // Precompute illustrated highway polyline & roadside furniture in world space
    const worldPts = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const s = i / SAMPLES;
      const p = roadPoint(s);
      worldPts.push({ x: p.x, y: p.y, s, color: illustratedBandColor(s) });
    }

    const bridgePt = roadPoint(0.25);
    const bridgeAngle = roadTangentAngle(0.25);
    const junctionPt = roadPoint(0.38);
    const teaShopPt = roadPoint(0.415);
    const teaShopAngle = roadTangentAngle(0.415);
    const crossingPt = roadPoint(0.545);
    const crossingAngle = roadTangentAngle(0.545);
    const schoolWorld = { x: crossingPt.x - 14, y: crossingPt.y - 114 };

    // Electricity poles spaced cleanly along the southern shoulder
    const polePts = [0.09, 0.21, 0.34, 0.47, 0.61, 0.75, 0.88].map((s) => {
      const p = roadPoint(s);
      const a = roadTangentAngle(s);
      return {
        x: p.x - Math.sin(a) * 32,
        y: p.y + Math.cos(a) * 32,
      };
    });

    // Authentic NH milestone stones along highway shoulder
    const milestones = [
      { s: 0.17, label: '14' },
      { s: 0.72, label: '15' },
    ].map(({ s, label }) => {
      const p = roadPoint(s);
      const a = roadTangentAngle(s);
      return {
        x: p.x + Math.sin(a) * 28,
        y: p.y - Math.cos(a) * 28,
        label,
      };
    });

    let cachedProjection = null;
    let coupeDepartureStart = null;

    const measureFlipTarget = () => {
      if (!wordmarkLockupRef.current) return { hasTarget: false };
      const landingOnHome = useAppStore.getState().activeNav === 'home';
      const destEl =
        (landingOnHome ? document.querySelector('[data-st-home-wordmark="true"]') : null) ||
        document.querySelector('[data-st-header-wordmark="true"]') ||
        document.querySelector('[data-st-home-wordmark="true"]');
      const destRect = destEl ? destEl.getBoundingClientRect() : null;

      // Capture un-transformed resting rect of the intro lockup once before any FLIP transform
      if (!baseRestRect) {
        const prevTransform = wordmarkLockupRef.current.style.transform;
        wordmarkLockupRef.current.style.transform = 'translate3d(0, 0, 0)';
        baseRestRect = wordmarkLockupRef.current.getBoundingClientRect();
        wordmarkLockupRef.current.style.transform = prevTransform;
      }

      if (
        destRect &&
        destRect.width > 40 &&
        destRect.height > 12 &&
        baseRestRect.width > 40 &&
        baseRestRect.height > 12
      ) {
        const srcCx = baseRestRect.left + baseRestRect.width * 0.5;
        const srcCy = baseRestRect.top + baseRestRect.height * 0.5;
        const destCx = destRect.left + destRect.width * 0.5;
        const destCy = destRect.top + destRect.height * 0.5;
        // Exact locked aspect ratio means height ratio === width ratio
        const targetScale = destRect.height / baseRestRect.height;
        return {
          hasTarget: true,
          dx: destCx - srcCx,
          dy: destCy - srcCy,
          scale: Math.max(0.18, Math.min(0.96, targetScale)),
        };
      }
      return { hasTarget: false };
    };

    // Ensure the underlying real map corridor stays hidden while OpeningSequence owns the highway
    if (!introPlayedThisPageLoad) {
      setIntroRoadHandoffReady(false);
    }

    let lastFrameNow = performance.now();
    let elapsedMs = 0;
    let ambientSec = 0;
    let mapWaitMs = 0;
    const MAX_MAP_WAIT_MS = 4500;

    const drawFrame = (now) => {
      if (completedRef.current) return;

      // Clamped delta-time protects the intro from jumping ahead during startup permission prompts or tab switches
      const rawDt = now - lastFrameNow;
      lastFrameNow = now;
      const dt = document.hidden ? 0 : Math.max(0, Math.min(50, rawDt));
      ambientSec += dt / 1000;

      const landingOnHome = useAppStore.getState().activeNav === 'home';

      // Continuously sample the LIVE MapLibre (or 2D fallback) corridor projection when landing on Overview
      if (!landingOnHome && elapsedMs >= 3200 && !roadHandoffFiredRef.current) {
        const bundle = useAppStore.getState().mapBundle;
        const sampled = sampleProjectedCorridor(bundle, SAMPLES);
        if (sampled.ready) {
          cachedProjection = sampled;
        }
      }

      // Gate the highway morph & spatial aperture only when landing directly on Overview map
      const mapReadyForReveal =
        landingOnHome || (isOverviewMapReadyForHandoff() && Boolean(cachedProjection?.ready));
      const shouldWaitForMap =
        !landingOnHome &&
        elapsedMs >= 4800 &&
        !roadHandoffFiredRef.current &&
        !mapReadyForReveal &&
        mapWaitMs < MAX_MAP_WAIT_MS;

      if (shouldWaitForMap) {
        mapWaitMs += dt;
      } else {
        elapsedMs += dt;
      }

      const elapsed = elapsedMs;
      const sec = Math.min(TOTAL_DURATION_MS / 1000, elapsed / 1000);
      const W = viewportW;
      const H = viewportH;

      // Atomic single-frame road handoff at exact 1:1 morphed alignment (6.30s):
      // Real MapLibre corridor turns ON in the exact frame OpeningSequence stops drawing its road!
      if (!roadHandoffFiredRef.current && elapsed >= ROAD_HANDOFF_MS) {
        roadHandoffFiredRef.current = true;
        setIntroRoadHandoffReady(true);
      }

      // Unfold the EMPTY strawberry floating header at its saved position (6.30s)
      if (!chromeRevealFiredRef.current && elapsed >= CHROME_REVEAL_MS) {
        chromeRevealFiredRef.current = true;
        setIntroChromeReveal(true);
      }

      // Atomic single-frame wordmark dock (8.00s) — ZERO duplicate frame, ZERO blank frame
      if (!wordmarkDockedFiredRef.current && elapsed >= WORDMARK_DOCK_MS) {
        wordmarkDockedFiredRef.current = true;
        setIntroWordmarkDocked(true);
      }

      // Remaining workspace controls & illustrated landmarks enter AFTER wordmark settles (8.10s)
      if (!handoffFiredRef.current && elapsed >= WORKSPACE_HANDOFF_MS) {
        handoffFiredRef.current = true;
        onCompleteRef.current?.();
      }

      // Keep palms, steam, birds & water gently alive using ambientSec even if holding for map tiles
      const animSec = Math.max(sec, ambientSec);

      // --- CONTINUOUS AERIAL CAMERA ---
      const coupe = computeCoupeMotion(sec);
      const carPt = roadPoint(coupe.s);
      const carAngle = roadTangentAngle(coupe.s);

      const rise1 = smoothstep(1.15, 3.55, sec);
      const riseA = smootherstep(3.55, 6.2, sec);

      const baseScale = Math.min(W / 1180, H / 720);
      const zoomFactor =
        lerp(2.72, 1.18, rise1) *
        lerp(1.0, 0.68, riseA) *
        Math.max(0.74, Math.min(1.22, baseScale));

      const camX = lerp(lerp(carPt.x + 26, crossingPt.x - 10, rise1), 8, riseA);
      const camY = lerp(lerp(carPt.y, crossingPt.y - 18, rise1), -64, riseA);

      // Subtle depth parallax vector for rooftops, palm crowns & utility poles
      const parallaxX = (crossingPt.x - camX) * 0.018;
      const parallaxY = (crossingPt.y - camY) * 0.018;

      const worldToScreen = (pt) => ({
        x: W * 0.5 + (pt.x - camX) * zoomFactor,
        y: H * 0.54 + (pt.y - camY) * zoomFactor,
      });

      // Stage timing curves — strictly ONE continuous road, ZERO overlap with MapLibre corridor:
      // 1. Road safety colours illuminate on the illustrated road (3.15–4.55s)
      // 2. Illustrated highway morphs smoothly to exact live MapLibre geometry (4.85–6.24s)
      // 3. Miniature diorama dissolves into the real geographical basemap (5.25–6.45s) while
      //    the underlying MapLibre corridor overlay remains hidden until exact lock at 6.26s
      // 4. Floating header enters (5.60s) and wordmark glides 800ms (5.65–6.45s) during final reveal
      const segReveal = smoothstep(3.15, 4.55, sec);
      const morphT = !landingOnHome && cachedProjection?.ready ? smootherstep(4.85, 6.24, sec) : 0;
      const sceneryAlpha = 1 - smoothstep(4.95, 6.02, sec);
      const spatialRevealT = smootherstep(5.15, 6.38, sec);
      const homeRoadFade = landingOnHome ? 1 - smoothstep(5.55, 6.26, sec) : 1;
      const roadHandoffAlpha = roadHandoffFiredRef.current ? 0 : homeRoadFade;

      // --- SINGLE PERSISTENT WORDMARK CHOREOGRAPHY ---
      const wmReveal = smootherstep(3.85, 4.75, sec);
      const rawFlightT = clamp01((sec - WORDMARK_FLIGHT_START_SEC) / WORDMARK_FLIGHT_DURATION_SEC);
      const flipT = easeWordmarkFlight(rawFlightT);

      // Measure live destination slot right as flight starts and refresh until the 320ms
      // header entrance settles (at ~5.95s) so landing coordinates are sub-pixel exact.
      if (
        sec >= WORDMARK_FLIGHT_START_SEC &&
        !wordmarkDockedFiredRef.current &&
        (!cachedFlipMetrics?.hasTarget || sec <= 6.02)
      ) {
        const measured = measureFlipTarget();
        if (measured.hasTarget || !cachedFlipMetrics) {
          cachedFlipMetrics = measured;
        }
      }

      if (wordmarkStageRef.current && !wordmarkDockedFiredRef.current) {
        if (rawFlightT > 0) {
          if (cachedFlipMetrics?.hasTarget) {
            // Strictly fully opaque throughout the entire 800ms docking glide
            wordmarkStageRef.current.style.opacity = '1';
          } else {
            // Narrow mobile viewport where desktop header slot is hidden: smooth settle out
            wordmarkStageRef.current.style.opacity = String(clamp01(1 - smoothstep(0.6, 1, rawFlightT)));
          }
        } else {
          wordmarkStageRef.current.style.opacity = String(wmReveal);
        }
      }

      if (wordmarkLockupRef.current && !wordmarkDockedFiredRef.current) {
        if (cachedFlipMetrics?.hasTarget && rawFlightT > 0) {
          const tx = cachedFlipMetrics.dx * flipT;
          const ty = cachedFlipMetrics.dy * flipT;
          const sc = lerp(1, cachedFlipMetrics.scale, flipT);
          wordmarkLockupRef.current.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
        } else {
          const riseY = (1 - wmReveal) * 18;
          wordmarkLockupRef.current.style.transform = `translate3d(0, ${riseY.toFixed(2)}px, 0)`;
        }
      }

      if (wordmarkSvgRef.current && !wordmarkDockedFiredRef.current) {
        const reveal = smootherstep(3.85, 4.7, sec);
        const roadTrace = smootherstep(4.15, 5.0, sec);
        const dotIn = smootherstep(4.5, 4.98, sec);
        const dotScale = lerp(0.35, 1.0, dotIn);
        wordmarkSvgRef.current.setIntroProgress({
          reveal,
          roadTrace,
          dotScale,
          dotOpacity: dotIn,
          shimmerT: 0,
        });
      }

      if (wordmarkClipRef.current) {
        wordmarkClipRef.current.style.overflow = rawFlightT > 0.001 ? 'visible' : 'hidden';
      }

      if (skipBtnRef.current) {
        skipBtnRef.current.style.opacity = String(1 - smoothstep(5.45, 5.95, sec));
      }
      if (overlayRef.current) {
        overlayRef.current.style.pointerEvents = sec < 6.0 ? 'auto' : 'none';
      }

      // --- RENDER MAIN FRAME ---
      ctx.clearRect(0, 0, W, H);

      // 1. SUNLIT TAMIL NADU MINIATURE DIORAMA LAYER (offscreen for clean corridor-anchored aperture mask)
      const dCtx = dioramaCtx || ctx;
      if (dioramaCtx) {
        dCtx.clearRect(0, 0, W, H);
      }

      if (spatialRevealT < 0.995) {
        const bgGrad = dCtx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, '#FFF5F2');
        bgGrad.addColorStop(0.52, '#FCE5E4');
        bgGrad.addColorStop(1, '#F8D4D6');
        dCtx.fillStyle = bgGrad;
        dCtx.fillRect(0, 0, W, H);

        const sunGrad = dCtx.createRadialGradient(
          W * 0.16,
          H * 0.12,
          20,
          W * 0.25,
          H * 0.22,
          Math.max(W, H) * 0.78
        );
        sunGrad.addColorStop(0, 'rgba(255, 245, 224, 0.84)');
        sunGrad.addColorStop(0.55, 'rgba(245, 217, 166, 0.22)');
        sunGrad.addColorStop(1, 'rgba(255, 179, 184, 0)');
        dCtx.fillStyle = sunGrad;
        dCtx.fillRect(0, 0, W, H);

        if (sceneryAlpha > 0.01) {
          dCtx.save();
          dCtx.globalAlpha = sceneryAlpha;
          dCtx.translate(W * 0.5, H * 0.54);
          dCtx.scale(zoomFactor, zoomFactor);
          dCtx.translate(-camX, -camY);

          // Soft pastel topographic contours
          dCtx.strokeStyle = 'rgba(218, 160, 168, 0.26)';
          dCtx.lineWidth = 1.4;
          for (let i = 0; i < 5; i++) {
            dCtx.beginPath();
            dCtx.ellipse(
              -80 + i * 32,
              10 - i * 16,
              420 + i * 135,
              220 + i * 74,
              -0.12,
              0,
              Math.PI * 2
            );
            dCtx.stroke();
          }

          // Layered Tamil Nadu agricultural paddy fields with subtle crop furrows
          for (const f of PADDY_FIELDS) {
            drawPaddyField(dCtx, f);
          }

          // Sunlit roadside irrigation water channel passing beneath culvert bridge
          drawIrrigationChannel(dCtx, bridgePt, bridgeAngle, animSec);

          // Village junction side road
          dCtx.save();
          dCtx.lineCap = 'round';
          dCtx.lineJoin = 'round';
          dCtx.beginPath();
          dCtx.moveTo(junctionPt.x, junctionPt.y);
          dCtx.quadraticCurveTo(
            junctionPt.x - 16,
            junctionPt.y + 115,
            junctionPt.x - 95,
            junctionPt.y + 280
          );
          dCtx.strokeStyle = '#E8C5C8';
          dCtx.lineWidth = 34;
          dCtx.stroke();
          dCtx.strokeStyle = '#533445';
          dCtx.lineWidth = 24;
          dCtx.stroke();
          dCtx.strokeStyle = 'rgba(245, 217, 166, 0.72)';
          dCtx.lineWidth = 1.6;
          dCtx.setLineDash([9, 10]);
          dCtx.stroke();
          dCtx.setLineDash([]);
          dCtx.restore();

          // Recognisable Government School with arched gate + yellow school bus
          drawVillageSchool(dCtx, schoolWorld.x, schoolWorld.y, animSec, parallaxX, parallaxY);

          // Roadside Tea Shop ("Tea Kadai") near junction with gently rising steam
          drawRoadsideTeaShop(
            dCtx,
            teaShopPt.x + Math.sin(teaShopAngle) * 56,
            teaShopPt.y - Math.cos(teaShopAngle) * 56,
            teaShopAngle,
            animSec
          );

          // Tiled-roof village houses
          for (const b of VILLAGE_BUILDINGS) {
            drawTiledVillageHouse(dCtx, b, parallaxX, parallaxY);
          }

          // Highway direction signs & authentic NH km milestone stones
          drawRoadDirectionSign(dCtx, -368, -48, 'NH-332');
          drawRoadDirectionSign(dCtx, junctionPt.x - 58, junctionPt.y + 42, 'SCHOOL');
          for (const ms of milestones) {
            drawMilestoneStone(dCtx, ms.x, ms.y, ms.label);
          }

          // Electricity poles with fine catenary overhead wires
          drawElectricityLine(dCtx, polePts, parallaxX, parallaxY);

          // Shade trees & gently swaying roadside coconut palms
          for (const t of SHADE_TREES) {
            drawShadeTree(dCtx, t, parallaxX, parallaxY);
          }
          for (const palm of COCONUT_PALMS) {
            drawCoconutPalm(dCtx, palm, animSec, parallaxX, parallaxY);
          }

          dCtx.restore();

          // Distant birds gliding softly across upper sky plane (0.35x parallax)
          drawDistantBirds(dCtx, W, H, camX, camY, animSec, sceneryAlpha);
        }

        // CORRIDOR-ANCHORED SPATIAL APERTURE REVEAL (expands outward from the aligned real highway)
        if (spatialRevealT > 0.002 && dioramaCtx) {
          const maxDiag = Math.hypot(W, H) * 0.92;
          dCtx.save();
          dCtx.globalCompositeOperation = 'destination-out';

          if (cachedProjection?.ready && cachedProjection.points.length >= 2) {
            const pts = cachedProjection.points;
            const corridorSpread = Math.pow(spatialRevealT, 1.35) * maxDiag * 1.45;
            const feather = Math.max(42, corridorSpread * 0.32);

            const anchors = [0, 0.25, 0.5, 0.75, 1];
            for (const frac of anchors) {
              const idx = Math.min(pts.length - 1, Math.round(frac * (pts.length - 1)));
              const pt = pts[idx];
              const outerR = Math.max(8, corridorSpread + feather);
              const innerR = Math.max(0, corridorSpread * 0.58);
              const grad = dCtx.createRadialGradient(pt.x, pt.y, innerR, pt.x, pt.y, outerR);
              grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
              grad.addColorStop(0.68, 'rgba(0, 0, 0, 0.85)');
              grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
              dCtx.fillStyle = grad;
              dCtx.beginPath();
              dCtx.arc(pt.x, pt.y, outerR, 0, Math.PI * 2);
              dCtx.fill();
            }

            dCtx.lineCap = 'round';
            dCtx.lineJoin = 'round';
            dCtx.strokeStyle = 'rgba(0, 0, 0, 1)';
            dCtx.lineWidth = Math.max(12, corridorSpread * 1.15);
            dCtx.beginPath();
            for (let i = 0; i < pts.length; i++) {
              if (i === 0) dCtx.moveTo(pts[i].x, pts[i].y);
              else dCtx.lineTo(pts[i].x, pts[i].y);
            }
            dCtx.stroke();
          } else {
            const r = Math.pow(spatialRevealT, 1.3) * maxDiag * 1.15;
            const grad = dCtx.createRadialGradient(
              W * 0.5,
              H * 0.5,
              Math.max(0, r * 0.55),
              W * 0.5,
              H * 0.5,
              Math.max(10, r + 90)
            );
            grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
            grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            dCtx.fillStyle = grad;
            dCtx.beginPath();
            dCtx.arc(W * 0.5, H * 0.5, r + 90, 0, Math.PI * 2);
            dCtx.fill();
          }

          if (spatialRevealT > 0.86) {
            const cleanAlpha = smoothstep(0.86, 0.99, spatialRevealT);
            dCtx.fillStyle = `rgba(0, 0, 0, ${cleanAlpha.toFixed(3)})`;
            dCtx.fillRect(0, 0, W, H);
          }

          dCtx.restore();
        }

        if (dioramaCtx) {
          ctx.drawImage(dioramaCanvas, 0, 0, W, H);
        }
      }

      // 2. HIGHWAY GEOMETRY — ILLUSTRATED WORLD SPACE -> SCREEN-SPACE MORPH OR HOME HANDOFF
      if (roadHandoffAlpha > 0.01) {
        if (morphT <= 0.001) {
          ctx.save();
          ctx.globalAlpha = roadHandoffAlpha;
          ctx.translate(W * 0.5, H * 0.54);
          ctx.scale(zoomFactor, zoomFactor);
          ctx.translate(-camX, -camY);

          const traceRoadPath = (startIdx = 0, endIdx = SAMPLES) => {
            ctx.beginPath();
            for (let i = startIdx; i <= endIdx; i++) {
              const p = worldPts[i];
              if (i === startIdx) ctx.moveTo(p.x, p.y);
              else ctx.lineTo(p.x, p.y);
            }
          };

          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          traceRoadPath();
          ctx.strokeStyle = 'rgba(218, 168, 174, 0.55)';
          ctx.lineWidth = 54;
          ctx.stroke();

          traceRoadPath();
          ctx.strokeStyle = '#452637';
          ctx.lineWidth = 40;
          ctx.stroke();

          traceRoadPath();
          ctx.strokeStyle = 'rgba(255, 244, 240, 0.45)';
          ctx.lineWidth = 34;
          ctx.stroke();

          traceRoadPath();
          ctx.strokeStyle = '#4B2B3D';
          ctx.lineWidth = 31;
          ctx.stroke();

          // Culvert bridge parapets flanking the highway above the irrigation channel
          drawCulvertBridgeParapets(ctx, bridgePt, bridgeAngle);

          // Moving champagne centreline markings
          traceRoadPath();
          ctx.strokeStyle = '#F5D9A6';
          ctx.lineWidth = 2.2;
          ctx.setLineDash([12, 13]);
          ctx.lineDashOffset = -sec * 20;
          ctx.stroke();
          ctx.setLineDash([]);

          // Shimmering road reflectors catching light (sequential champagne wave as Home Screen opens)
          const reflectorWave = smoothstep(4.35, 6.1, sec);
          for (let i = 6; i < SAMPLES; i += 6) {
            const rs = i / SAMPLES;
            const p = worldPts[i];
            const ang = roadTangentAngle(rs);
            const nx = -Math.sin(ang) * 16.5;
            const ny = Math.cos(ang) * 16.5;
            const nearCar = Math.max(0, 1 - Math.abs(rs - (coupe.s + 0.05)) * 11);
            const waveGlow =
              reflectorWave > 0.01
                ? Math.max(0, 1 - Math.abs(rs - reflectorWave) * 5.2)
                : 0;
            const shimmer =
              0.42 +
              0.34 * Math.sin(sec * 3.4 + i * 0.7) +
              nearCar * 0.45 +
              waveGlow * 0.65;
            ctx.fillStyle = `rgba(255, 246, 224, ${Math.min(1, shimmer).toFixed(2)})`;
            const rad = 1.65 + nearCar * 0.9 + waveGlow * 1.45;
            ctx.beginPath();
            ctx.arc(p.x + nx, p.y + ny, rad, 0, Math.PI * 2);
            ctx.arc(p.x - nx, p.y - ny, rad, 0, Math.PI * 2);
            ctx.fill();

            // Delicate 4-point champagne road-reflector sparkle during Home transition wave
            if (landingOnHome && waveGlow > 0.25) {
              const starR = 4.2 * waveGlow;
              ctx.save();
              ctx.globalAlpha = roadHandoffAlpha * waveGlow * 0.88;
              ctx.fillStyle = '#FFFDF6';
              for (const side of [1, -1]) {
                const sx = p.x + nx * side;
                const sy = p.y + ny * side;
                ctx.beginPath();
                ctx.moveTo(sx, sy - starR);
                ctx.lineTo(sx + starR * 0.26, sy - starR * 0.26);
                ctx.lineTo(sx + starR, sy);
                ctx.lineTo(sx + starR * 0.26, sy + starR * 0.26);
                ctx.lineTo(sx, sy + starR);
                ctx.lineTo(sx - starR * 0.26, sy + starR * 0.26);
                ctx.lineTo(sx - starR, sy);
                ctx.lineTo(sx - starR * 0.26, sy - starR * 0.26);
                ctx.closePath();
                ctx.fill();
              }
              ctx.restore();
            }
          }

          // Progressive road safety intelligence bands illuminating
          if (segReveal > 0.01) {
            const bands = [
              { a: 0.04, b: 0.34, color: '#35E5AA' },
              { a: 0.34, b: 0.48, color: '#FFB547' },
              { a: 0.48, b: 0.62, color: '#FF4D61' },
              { a: 0.62, b: 0.76, color: '#FFB547' },
              { a: 0.76, b: 0.96, color: '#35E5AA' },
            ];
            ctx.save();
            ctx.globalAlpha = segReveal * 0.92;
            ctx.lineCap = 'butt';
            for (const band of bands) {
              const bandSpan = lerp(
                band.a,
                band.b,
                clamp01((segReveal - band.a * 0.35) / 0.65)
              );
              const i0 = Math.floor(band.a * SAMPLES);
              const i1 = Math.min(SAMPLES, Math.ceil(bandSpan * SAMPLES));
              if (i1 <= i0) continue;
              traceRoadPath(i0, i1);
              ctx.strokeStyle = band.color;
              ctx.lineWidth = 10.5;
              ctx.stroke();
            }
            ctx.restore();
          }

          // Zebra pedestrian crossing at government school
          ctx.save();
          ctx.translate(crossingPt.x, crossingPt.y);
          ctx.rotate(crossingAngle);
          ctx.fillStyle = '#FFF9F4';
          for (let stripe = -12; stripe <= 12; stripe += 6) {
            drawRoundedRect(ctx, -9.5, stripe - 1.8, 19, 3.6, 1);
            ctx.fill();
          }
          ctx.restore();

          // Shoulder cyclist riding calmly along the left highway edge
          const cycS = clamp01(0.28 + sec * 0.032);
          const cycPt = roadPoint(cycS);
          const cycAng = roadTangentAngle(cycS);
          drawShoulderCyclist(
            ctx,
            cycPt.x - Math.sin(cycAng) * 18.5,
            cycPt.y + Math.cos(cycAng) * 18.5,
            cycAng,
            sec
          );

          // Storytelling moment: schoolchild safely crosses zebra stripes while coupe yields
          drawCrossingPedestrian(ctx, crossingPt, crossingAngle, sec);

          ctx.restore();
        } else if (cachedProjection?.ready) {
          const illustratedScreen = worldPts.map((p) => {
            const sp = worldToScreen(p);
            return { x: sp.x, y: sp.y, color: p.color };
          });
          const orientedFrom = alignSourceOrientation(illustratedScreen, cachedProjection.points);
          const morphedPts = interpolatePolylines(orientedFrom, cachedProjection.points, morphT);

          const startAsphaltW = 40 * zoomFactor;
          const startBandW = 10.5 * zoomFactor;
          const targetCoreW = cachedProjection.targetWidthPx;
          const asphaltAlpha = (1 - smoothstep(0.08, 0.72, morphT)) * roadHandoffAlpha;
          const coreWidth = lerp(Math.max(startBandW, targetCoreW * 1.35), targetCoreW, morphT);

          if (asphaltAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = asphaltAlpha;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            for (let i = 0; i < morphedPts.length; i++) {
              if (i === 0) ctx.moveTo(morphedPts[i].x, morphedPts[i].y);
              else ctx.lineTo(morphedPts[i].x, morphedPts[i].y);
            }
            ctx.strokeStyle = '#452637';
            ctx.lineWidth = lerp(startAsphaltW, targetCoreW + 3, morphT);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(245, 217, 166, 0.75)';
            ctx.lineWidth = Math.max(1.1, 2.2 * zoomFactor * (1 - morphT));
            ctx.setLineDash([10 * zoomFactor, 11 * zoomFactor]);
            ctx.lineDashOffset = -sec * 18;
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }

          const casingAlpha = smoothstep(0.35, 0.85, morphT) * 0.25 * roadHandoffAlpha;
          if (casingAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = casingAlpha;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            for (let i = 0; i < morphedPts.length; i++) {
              if (i === 0) ctx.moveTo(morphedPts[i].x, morphedPts[i].y);
              else ctx.lineTo(morphedPts[i].x, morphedPts[i].y);
            }
            ctx.strokeStyle = '#452637';
            ctx.lineWidth = coreWidth + 2.4;
            ctx.stroke();
            ctx.restore();
          }

          drawColoredScreenPolyline(ctx, morphedPts, coreWidth, roadHandoffAlpha * 0.98);
        }
      }

      // 3. CHAMPAGNE SPORTS COUPE -> SMOOTH HANDOFF TO LIVE POINTER CURSOR
      const coupeRoadScreen = worldToScreen(carPt);
      let coupeDrawX = coupeRoadScreen.x;
      let coupeDrawY = coupeRoadScreen.y;
      let coupeDrawAngle = carAngle;
      let coupeDrawScale = zoomFactor;
      let coupeDrawAlpha = 1;

      if (morphT > 0.001 && cachedProjection?.ready) {
        const illustratedScreen = worldPts.map((p) => {
          const sp = worldToScreen(p);
          return { x: sp.x, y: sp.y };
        });
        const orientedFrom = alignSourceOrientation(illustratedScreen, cachedProjection.points);
        const morphedPts = interpolatePolylines(orientedFrom, cachedProjection.points, morphT);
        const idx = Math.max(
          1,
          Math.min(morphedPts.length - 2, Math.round(coupe.s * (morphedPts.length - 1)))
        );
        const pCurr = morphedPts[idx];
        const pPrev = morphedPts[idx - 1];
        const pNext = morphedPts[idx + 1];
        coupeDrawX = pCurr.x;
        coupeDrawY = pCurr.y;
        coupeDrawAngle = Math.atan2(pNext.y - pPrev.y, pNext.x - pPrev.x);
        coupeDrawScale = lerp(zoomFactor, 0.72, morphT);
      }

      const cursorFlightT = smootherstep(6.28, 7.08, sec);
      if (cursorFlightT > 0.001) {
        if (!coupeDepartureStart) {
          coupeDepartureStart = {
            x: coupeDrawX,
            y: coupeDrawY,
            angle: coupeDrawAngle,
            scale: coupeDrawScale,
          };
        }

        const ptr = getLastIntroPointer();
        const canHandoffToPointer =
          ptr.isFinePointer &&
          ptr.hasPointer &&
          ptr.x >= 0 &&
          ptr.x <= W &&
          ptr.y >= 0 &&
          ptr.y <= H;

        if (canHandoffToPointer) {
          const startX = coupeDepartureStart.x;
          const startY = coupeDepartureStart.y;
          const endX = ptr.x;
          const endY = ptr.y;
          const ctrlX = (startX + endX) * 0.5;
          const ctrlY =
            Math.min(startY, endY) - Math.min(72, Math.hypot(endX - startX, endY - startY) * 0.16);

          const inv = 1 - cursorFlightT;
          coupeDrawX =
            inv * inv * startX + 2 * inv * cursorFlightT * ctrlX + cursorFlightT * cursorFlightT * endX;
          coupeDrawY =
            inv * inv * startY + 2 * inv * cursorFlightT * ctrlY + cursorFlightT * cursorFlightT * endY;

          const tanX = 2 * inv * (ctrlX - startX) + 2 * cursorFlightT * (endX - ctrlX);
          const tanY = 2 * inv * (ctrlY - startY) + 2 * cursorFlightT * (endY - ctrlY);
          const arcAngle =
            Math.hypot(tanX, tanY) > 1 ? Math.atan2(tanY, tanX) : coupeDepartureStart.angle;
          const angDiff = ((arcAngle - coupeDepartureStart.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          coupeDrawAngle = coupeDepartureStart.angle + angDiff * smoothstep(0, 0.35, cursorFlightT);
          coupeDrawScale = lerp(coupeDepartureStart.scale, 0.72, cursorFlightT);

          if (!coupeHandoffFiredRef.current && elapsed >= COUPE_HANDOFF_MS) {
            coupeHandoffFiredRef.current = true;
            emitCoupeCursorHandoff({
              x: endX,
              y: endY,
              angleDeg: (coupeDrawAngle * 180) / Math.PI,
            });
          }
          coupeDrawAlpha = coupeHandoffFiredRef.current
            ? 1 - smoothstep(7.08, 7.26, sec)
            : 1;
        } else {
          coupeDrawAlpha = 1 - smoothstep(6.28, 6.82, sec);
        }
      }

      drawSportsCoupe(
        ctx,
        coupeDrawX,
        coupeDrawY,
        coupeDrawAngle,
        coupe.braking,
        cursorFlightT > 0.05 ? 0.085 : coupe.speed,
        coupeDrawScale,
        coupeDrawAlpha
      );

      if (elapsed >= TOTAL_DURATION_MS) {
        finishIntro();
        return;
      }
      rafRef.current = requestAnimationFrame(drawFrame);
    };

    rafRef.current = requestAnimationFrame(drawFrame);

    return () => {
      window.removeEventListener('resize', resizeCanvas);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      // Explicitly dispose intro 2D backing buffers to free GPU/compositor memory after handoff
      dioramaCanvas.width = 0;
      dioramaCanvas.height = 0;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, [dismissed, reducedMotion, finishIntro, setIntroChromeReveal, setIntroWordmarkDocked]);

  if (dismissed || reducedMotion) return null;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-label="SpeedTwin sunlit miniature-world introduction"
      className="pointer-events-none fixed inset-0 z-[100] overflow-hidden bg-transparent select-none"
    >
      {/* Continuous High-DPI Tamil Nadu Miniature-World, Road Morph & Spatial Aperture Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />

      {/* SINGLE PERSISTENT SHARED WORDMARK LAYER:
          Unmounts synchronously on the exact frame `introWordmarkDocked` mounts the header lockup.
          Uses exact proportional geometry (19:8:107.33 scaled 3x) so FLIP landing is pixel-identical! */}
      {!introWordmarkDocked && (
        <div
          ref={wordmarkStageRef}
          aria-live="polite"
          style={{ opacity: 0 }}
          className="pointer-events-none fixed inset-x-0 top-[11%] sm:top-[12%] flex flex-col items-center px-6 text-center will-change-[opacity]"
        >
          <div ref={wordmarkClipRef} className="overflow-hidden py-2 px-4">
            <div
              ref={wordmarkLockupRef}
              className="inline-flex items-center will-change-transform origin-center"
              style={{
                gap: 'clamp(14px, 2.1vw, 24px)',
              }}
            >
              <SpeedTwinMark
                size={57}
                variant="blossom"
                className="h-[38px] w-[38px] sm:h-[50px] sm:w-[50px] lg:h-[57px] lg:w-[57px]"
              />
              <SpeedTwinWordmark
                ref={wordmarkSvgRef}
                variant="cinematic"
                animated={true}
                className="h-[46px] sm:h-[60px] lg:h-[69px] w-auto"
              />
            </div>
          </div>
        </div>
      )}

      {/* Subtle Blossom Pink Skip Button (Honours click & Escape immediately) */}
      <button
        ref={skipBtnRef}
        type="button"
        onClick={finishIntro}
        aria-label="Skip introduction"
        className="pointer-events-auto st-focus-ring fixed right-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-[9px] border border-[#E3A7AF] bg-[#FFD5D5]/95 px-3.5 py-1.5 font-display text-[12px] font-semibold text-[#452637] shadow-[0_8px_22px_rgba(69,38,55,0.14)] transition-colors hover:border-[#B83F59] hover:bg-[#FFB3B8] cursor-pointer"
      >
        <span>Skip</span>
      </button>
    </div>
  );
}
