import React, { useLayoutEffect, useRef } from 'react';
import {
  INTRO_TIMING,
  CORRIDOR_WORLD_LENGTH,
  clamp01,
  lerp,
  smoothstep,
  smootherstep,
  easeInOutCubic,
  highwayX,
  computeHighwayDistance,
} from './introTimeline.js';

/**
 * Lightweight 2D Canvas Fallback for devices where WebGL is unsupported or unavailable.
 * Shares the exact single master clock (`startTimeMs`) from OpeningSequence so switching
 * from WebGL mid-playback continues seamlessly at the exact current timestamp (never restarts!).
 * Synchronously redraws on resize to prevent blank canvas frames.
 */
export default function IntroFallbackCanvas({ startTimeMs, onProgress, onComplete }) {
  const canvasRef = useRef(null);
  const onProgressRef = useRef(onProgress);
  const onCompleteRef = useRef(onComplete);
  onProgressRef.current = onProgress;
  onCompleteRef.current = onComplete;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    let resizeRaf = 0;
    let disposed = false;
    let completed = false;
    const originMs = typeof startTimeMs === 'number' ? startTimeMs : performance.now();
    let lastT = Math.min(INTRO_TIMING.TOTAL_SEC, Math.max(0, (performance.now() - originMs) / 1000));

    const horizonDots = Array.from({ length: 20 }, (_, idx) => {
      const side = idx % 2 === 0 ? -1 : 1;
      const spread = 0.1 + ((idx * 17) % 100) / 240;
      return {
        xFrac: 0.5 + side * spread,
        yOffset: ((idx * 13) % 12) - 7,
        r: 1.3 + (idx % 3) * 0.55,
        warm: idx % 3 !== 0,
      };
    });

    const drawFrameAt = (t, emitProgress) => {
      if (disposed) return;
      lastT = t;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);

      const roadFade = 1 - smootherstep(2.15, 3.25, t);
      const aerialAlpha = smoothstep(2.2, 3.4, t);
      const revealP = easeInOutCubic(clamp01((t - 2.25) / 1.85));
      const riskMix = smootherstep(2.75, 3.95, t);
      const centerClear = smootherstep(4.02, 4.92, t);

      // Deep charcoal graphite backdrop so asphalt highway pops unmistakably
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, '#141517');
      bgGrad.addColorStop(0.42, '#222427');
      bgGrad.addColorStop(1, '#171819');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // SCENE 1 (0–2.15s): Visually dominant charcoal asphalt highway at vehicle eye level
      if (roadFade > 0.01) {
        const distS = computeHighwayDistance(t);
        const horizonY = h * 0.42;
        const curveOffset = Math.sin(distS * 0.016) * w * 0.055;

        ctx.save();
        ctx.globalAlpha = roadFade;

        // Subtle distant horizon lights
        for (let i = 0; i < horizonDots.length; i++) {
          const d = horizonDots[i];
          ctx.fillStyle = d.warm ? 'rgba(255, 214, 158, 0.34)' : 'rgba(227, 228, 229, 0.28)';
          ctx.beginPath();
          ctx.arc(w * d.xFrac + curveOffset * 0.35, horizonY + d.yOffset, d.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Paved concrete/stone outer shoulder strips
        ctx.fillStyle = '#27282B';
        ctx.beginPath();
        ctx.moveTo(w * 0.04, h);
        ctx.lineTo(w * 0.5 + curveOffset - w * 0.032, horizonY);
        ctx.lineTo(w * 0.5 + curveOffset + w * 0.032, horizonY);
        ctx.lineTo(w * 0.96, h);
        ctx.closePath();
        ctx.fill();

        // Neutral weathered charcoal asphalt carriageway
        const roadGrad = ctx.createLinearGradient(0, horizonY, 0, h);
        roadGrad.addColorStop(0, '#1C1D1F');
        roadGrad.addColorStop(0.45, '#2B2C2F');
        roadGrad.addColorStop(1, '#1E2022');
        ctx.fillStyle = roadGrad;
        ctx.beginPath();
        ctx.moveTo(w * 0.1, h);
        ctx.lineTo(w * 0.5 + curveOffset - w * 0.024, horizonY);
        ctx.lineTo(w * 0.5 + curveOffset + w * 0.024, horizonY);
        ctx.lineTo(w * 0.9, h);
        ctx.closePath();
        ctx.fill();

        // Realistic cool-white headlight pool illuminating charcoal asphalt ahead
        const hlGrad = ctx.createRadialGradient(
          w * 0.5 + curveOffset * 0.25,
          h * 0.96,
          16,
          w * 0.5 + curveOffset * 0.45,
          lerp(horizonY, h, 0.52),
          h * 0.62
        );
        hlGrad.addColorStop(0, 'rgba(245, 245, 243, 0.28)');
        hlGrad.addColorStop(0.45, 'rgba(195, 198, 202, 0.11)');
        hlGrad.addColorStop(1, 'rgba(23, 24, 25, 0)');
        ctx.fillStyle = hlGrad;
        ctx.beginPath();
        ctx.moveTo(w * 0.1, h);
        ctx.lineTo(w * 0.5 + curveOffset - w * 0.028, horizonY);
        ctx.lineTo(w * 0.5 + curveOffset + w * 0.028, horizonY);
        ctx.lineTo(w * 0.9, h);
        ctx.closePath();
        ctx.fill();

        // High-contrast dashed centerline, continuous white edge lines & roadside reflectors
        const strips = 28;
        for (let i = 0; i < strips; i++) {
          const p0 = i / strips;
          const p1 = (i + 1) / strips;
          const y0 = lerp(horizonY, h, p0 * p0);
          const y1 = lerp(horizonY, h, p1 * p1);
          const cx0 = w * 0.5 + curveOffset * (1 - p0 * p0);
          const cx1 = w * 0.5 + curveOffset * (1 - p1 * p1);
          const hw0 = lerp(w * 0.019, w * 0.37, p0 * p0);
          const hw1 = lerp(w * 0.019, w * 0.37, p1 * p1);

          // Continuous white edge markings
          ctx.strokeStyle = `rgba(245, 245, 243, ${0.58 * p1 + 0.12})`;
          ctx.lineWidth = Math.max(1.2, p1 * 3.0);
          ctx.beginPath();
          ctx.moveTo(cx0 - hw0, y0);
          ctx.lineTo(cx1 - hw1, y1);
          ctx.moveTo(cx0 + hw0, y0);
          ctx.lineTo(cx1 + hw1, y1);
          ctx.stroke();

          // Dashed centerline
          const phase = (distS * 0.15 + (1 - p0) * 9.2) % 1;
          if (phase < 0.38) {
            ctx.strokeStyle = `rgba(245, 245, 243, ${0.78 * p1 + 0.15})`;
            ctx.lineWidth = Math.max(1.4, p1 * 4.2);
            ctx.beginPath();
            ctx.moveTo(cx0, y0);
            ctx.lineTo(cx1, y1);
            ctx.stroke();
          }

          // Roadside reflective delineator markers (white left / amber right)
          if (phase > 0.68 && phase < 0.78 && p1 > 0.14) {
            const refR = Math.max(1.5, p1 * 3.2);
            ctx.fillStyle = `rgba(245, 245, 243, ${0.75 * p1})`;
            ctx.beginPath();
            ctx.arc(cx1 - hw1 * 1.12, y1 - p1 * 8, refR, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = `rgba(255, 181, 71, ${0.78 * p1})`;
            ctx.beginPath();
            ctx.arc(cx1 + hw1 * 1.12, y1 - p1 * 8, refR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // SCENES 2–4 (2.15–8.60s): Aerial cartography + connected NH-332 corridor (shifted clear of center in Scene 3)
      if (aerialAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = aerialAlpha * lerp(1, 0.78, centerClear);

        const driftY = lerp(0, h * 0.08, clamp01((t - 3.6) / 5.0));
        const lateralShiftX = lerp(0, -w * 0.24, smootherstep(3.85, 4.85, t));

        // Dual-tier cartographic contour curves
        ctx.strokeStyle = 'rgba(130, 134, 140, 0.16)';
        ctx.lineWidth = 1.1;
        for (let c = 0; c < 9; c++) {
          const baseY = h * (0.08 + c * 0.11) + driftY * 0.55;
          ctx.beginPath();
          for (let x = 0; x <= w; x += 28) {
            const wave =
              Math.sin(x * 0.0045 + c * 1.15) * 26 +
              Math.cos(x * 0.0022 - c * 0.7) * 18;
            if (x === 0) ctx.moveTo(x, baseY + wave);
            else ctx.lineTo(x, baseY + wave);
          }
          ctx.stroke();
        }

        const mapSpan = Math.min(w * 0.72, h * 0.86);
        const startY = h * 0.5 + mapSpan * 0.52 + driftY;
        const endY = h * 0.5 - mapSpan * 0.52 + driftY;
        const xScale = (mapSpan / CORRIDOR_WORLD_LENGTH) * 1.38;

        // Smooth curved surrounding feeder roads
        ctx.strokeStyle = 'rgba(126, 130, 136, 0.24)';
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        const feederFracs = [0.14, 0.28, 0.44, 0.58, 0.72, 0.86];
        for (let f = 0; f < feederFracs.length; f++) {
          const uf = feederFracs[f];
          const sf = uf * CORRIDOR_WORLD_LENGTH;
          const ox = w * 0.5 + lateralShiftX + highwayX(-sf) * xScale;
          const oy = lerp(startY, endY, uf);
          const dir = f % 2 === 0 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.quadraticCurveTo(
            ox + dir * w * 0.15,
            oy - h * 0.04 * dir,
            ox + dir * w * 0.3,
            oy - h * 0.11
          );
          ctx.stroke();
        }

        // Continuously connected NH-332 corridor (Electric Lime reveal -> Monitor/Verify/Priority safety semantics)
        const pts = 72;
        const glideU = (t * 0.2) % 1;
        for (let i = 0; i < pts; i++) {
          const u0 = i / pts;
          const u1 = (i + 1) / pts;
          if (u0 > revealP + 0.03) break;
          const s0 = u0 * CORRIDOR_WORLD_LENGTH;
          const s1 = u1 * CORRIDOR_WORLD_LENGTH;
          const x0 = w * 0.5 + lateralShiftX + highwayX(-s0) * xScale;
          const x1 = w * 0.5 + lateralShiftX + highwayX(-s1) * xScale;
          const y0 = lerp(startY, endY, u0);
          const y1 = lerp(startY, endY, u1);

          let stroke = riskMix > 0.15 ? '#32D296' : '#C2F75B';
          if (riskMix > 0.15) {
            if ((u0 > 0.2 && u0 < 0.33) || (u0 > 0.61 && u0 < 0.73)) {
              stroke = '#FF5267';
            } else if ((u0 > 0.41 && u0 < 0.55) || (u0 > 0.75 && u0 < 0.86)) {
              stroke = '#FFB547';
            }
          }

          const glideBoost = Math.exp(-Math.pow((u0 - glideU) / 0.09, 2));

          ctx.strokeStyle = stroke;
          ctx.globalAlpha = aerialAlpha * (0.2 + glideBoost * 0.16) * lerp(1, 0.78, centerClear);
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          ctx.globalAlpha = aerialAlpha * (0.84 + glideBoost * 0.16) * lerp(1, 0.78, centerClear);
          ctx.lineWidth = 3.6;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (emitProgress) {
        onProgressRef.current?.(t);
      }
    };

    const syncSize = (shouldRedraw) => {
      if (disposed || !canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const nextW = Math.round(w * dpr);
      const nextH = Math.round(h * dpr);
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (shouldRedraw) {
          drawFrameAt(lastT, false);
        }
      }
    };

    syncSize(false);
    drawFrameAt(lastT, true);

    const onResize = () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        syncSize(true);
      });
    };
    window.addEventListener('resize', onResize);

    const tick = () => {
      if (disposed) return;
      const elapsedSec = (performance.now() - originMs) / 1000;
      const clampedT = Math.min(INTRO_TIMING.TOTAL_SEC, Math.max(0, elapsedSec));
      drawFrameAt(clampedT, true);

      if (elapsedSec >= INTRO_TIMING.TOTAL_SEC) {
        if (!completed) {
          completed = true;
          onCompleteRef.current?.();
        }
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      window.removeEventListener('resize', onResize);
    };
  }, [startTimeMs]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full block"
    />
  );
}
