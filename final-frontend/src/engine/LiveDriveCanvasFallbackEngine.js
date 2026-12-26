/**
 * SpeedTwin Canvas 2D Perspective Live Drive Fallback Engine
 *
 * Activates automatically whenever browser WebGL is disabled or unavailable
 * (e.g., sandboxed iframes with GL_VENDOR = Disabled).
 *
 * Implements the exact same runtime contract as LiveDriveEngine:
 *   loadRoute(route), setPlaying(bool), setCameraMode(mode),
 *   setPaceMultiplier(mult), jumpToDistance(sMeters), dispose()
 * and emits identical telemetry & projected landmark overlays.
 *
 * Renders a smooth forward-facing perspective Tamil Nadu highway using
 * authentic OSM corridor curvature, Indian left-hand lane discipline,
 * segment safety-tier edge colour coding, painted school zebra crossings,
 * coconut palms, blue Tamil Nadu bus shelters, yellow-top kilometre milestones,
 * and the SpeedTwin champagne hero vehicle.
 */

import { computeAdvanceIntelligence } from './liveDriveRoute.js';

const TIER_COLORS = {
  green: '#35E5AA',
  yellow: '#FACC15',
  orange: '#FFB547',
  red: '#FF4D61',
  unassessed: '#A3AAB8',
};

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class LiveDriveCanvasFallbackEngine {
  constructor(container, { onTelemetry, onLandmarkProjections } = {}) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.onLandmarkProjections = onLandmarkProjections;

    this.disposed = false;
    this.frameId = 0;
    this.route = null;
    this.mode = 'demo';
    this.isPlaying = true;
    this.cameraMode = 'chase'; // 'chase' | 'driver' | 'aerial'
    this.paceMultiplier = 1.0;

    this.currentS = 0;
    this.currentSpeedKmh = 54;
    this.prevSpeedKmh = 54;
    this.elapsedSec = 0;
    this.lastFrameTime = performance.now();
    this.lastTelemetryEmit = 0;

    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.ctx = this.canvas.getContext('2d');
    this.container.appendChild(this.canvas);

    this.width = Math.max(320, container.clientWidth || 960);
    this.height = Math.max(240, container.clientHeight || 600);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.syncSize();

    this.resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => this.syncSize())
        : null;
    this.resizeObserver?.observe(container);

    this.startLoop();
  }

  syncSize() {
    if (this.disposed || !this.container) return;
    const w = Math.max(320, Math.round(this.container.clientWidth || 960));
    const h = Math.max(240, Math.round(this.container.clientHeight || 600));
    if (w === this.width && h === this.height && this.canvas.width === Math.round(w * this.dpr)) {
      return;
    }
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  loadRoute(route) {
    this.route = route;
    if (!route) return;
    this.currentS = route.demoStartM || 0;
    const intel = computeAdvanceIntelligence(route, this.currentS, 54);
    this.currentSpeedKmh = intel?.currentSegment?.recommendedSpeedKmh || 54;
    this.prevSpeedKmh = this.currentSpeedKmh;
    this.emitTelemetryNow(true);
  }

  setPlaying(flag) {
    this.isPlaying = Boolean(flag);
  }

  setCameraMode(mode) {
    this.cameraMode = mode || 'chase';
  }

  setPaceMultiplier(mult) {
    this.paceMultiplier = Math.max(0.25, Math.min(4.0, Number(mult) || 1.0));
  }

  jumpToDistance(sMeters) {
    if (!this.route) return;
    this.currentS = clamp(Number(sMeters) || 0, 0, Math.max(0, this.route.totalLengthM - 10));
    this.emitTelemetryNow(true);
  }

  emitTelemetryNow(force = false) {
    if (!this.route || !this.onTelemetry) return;
    const now = performance.now();
    if (!force && now - this.lastTelemetryEmit < 120) return;
    this.lastTelemetryEmit = now;

    const pt = this.route.sampleAt(this.currentS);
    const intel = computeAdvanceIntelligence(this.route, this.currentS, this.currentSpeedKmh);
    if (!intel) return;

    this.onTelemetry({
      sMeters: this.currentS,
      totalLengthM: this.route.totalLengthM,
      progressPct: Math.min(100, (this.currentS / Math.max(1, this.route.totalLengthM)) * 100),
      currentSpeedKmh: Math.round(this.currentSpeedKmh),
      headingDeg: Math.round(pt.headingDeg),
      gpsCoord: [pt.lon, pt.lat],
      ...intel,
    });
  }

  step(dt) {
    if (!this.route) return;
    this.elapsedSec += dt;

    const intel = computeAdvanceIntelligence(this.route, this.currentS, this.currentSpeedKmh);
    let targetSpeedKmh = intel?.currentSegment?.recommendedSpeedKmh || 60;
    if (intel?.currentSegment?.tierId === 'green') {
      targetSpeedKmh = 62;
    }
    if (intel?.speedWarning && intel.speedWarning.distanceMeters < 145) {
      targetSpeedKmh = Math.min(targetSpeedKmh, intel.speedWarning.targetSpeedKmh + 2);
    }

    if (this.isPlaying) {
      this.currentSpeedKmh = damp(this.currentSpeedKmh, targetSpeedKmh, 2.4, dt);
      const metersPerSec = (this.currentSpeedKmh / 3.6) * this.paceMultiplier;
      this.currentS += metersPerSec * dt;
      if (this.currentS >= this.route.totalLengthM - 45) {
        this.currentS = this.route.demoStartM || 0;
      }
    }

    this.prevSpeedKmh = this.currentSpeedKmh;
    this.emitTelemetryNow(false);
  }

  /**
   * Transform a world point (aheadS, lateralOffsetM, elevationM) relative to ego vehicle
   * into camera-relative coordinates (rx, ry, rz) and 2D screen coordinates.
   */
  projectPoint(egoPt, aheadS, lateralM, elevationM, cam) {
    const sampleS = clamp(aheadS, 0, this.route.totalLengthM);
    const pt = this.route.sampleAt(sampleS);
    const wx = pt.x + pt.rx * lateralM;
    const wz = pt.z + pt.rz * lateralM;

    const dx = wx - cam.x;
    const dz = wz - cam.z;

    // Camera basis: forward = (egoPt.tx, egoPt.tz), right = (egoPt.rx, egoPt.rz)
    const forward = dx * egoPt.tx + dz * egoPt.tz;
    const right = dx * egoPt.rx + dz * egoPt.rz;
    if (forward <= 1.2) return null;

    const scale = cam.focal / forward;
    const sx = cam.cx + right * scale;
    const sy = cam.horizonY + (cam.height - elevationM) * scale;
    return { sx, sy, scale, forward };
  }

  getSegmentAt(sMeters) {
    const segs = this.route?.segments;
    if (!segs || !segs.length) return null;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (sMeters >= seg.startM && sMeters <= seg.endM) return seg;
    }
    return segs[segs.length - 1];
  }

  drawCoconutPalm(ctx, sx, sy, scale, swaySeed) {
    const trunkH = 7.4 * scale;
    if (trunkH < 5) return;
    const sway = Math.sin(this.elapsedSec * 1.4 + swaySeed) * (0.28 * scale);
    const topX = sx + sway;
    const topY = sy - trunkH;

    // Curved trunk
    ctx.strokeStyle = '#6E5544';
    ctx.lineWidth = Math.max(1.2, 0.36 * scale);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + sway * 0.45, sy - trunkH * 0.55, topX, topY);
    ctx.stroke();

    // Palm fronds
    const frondLen = 2.6 * scale;
    ctx.strokeStyle = '#3B7A4B';
    ctx.lineWidth = Math.max(1, 0.24 * scale);
    const angles = [-2.5, -1.9, -1.1, -0.45, 0.35, 1.05];
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i];
      const ex = topX + Math.cos(a) * frondLen;
      const ey = topY + Math.sin(a) * frondLen * 0.62 + frondLen * 0.26;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo((topX + ex) * 0.5, topY - frondLen * 0.22, ex, ey);
      ctx.stroke();
    }
  }

  drawMilestone(ctx, sx, sy, scale, kmLabel) {
    const h = 1.05 * scale;
    const w = 0.52 * scale;
    if (h < 3) return;
    ctx.fillStyle = '#FFF9F7';
    ctx.fillRect(sx - w * 0.5, sy - h, w, h);
    ctx.fillStyle = '#F5B82E';
    ctx.fillRect(sx - w * 0.5, sy - h, w, h * 0.36);
    if (h > 11 && kmLabel) {
      ctx.fillStyle = '#452637';
      ctx.font = `700 ${Math.max(8, Math.round(h * 0.32))}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(kmLabel, sx, sy - h * 0.2);
    }
  }

  drawLandmarkProp(ctx, lm, proj) {
    const { sx, sy, scale } = proj;
    if (scale < 1.2) return;

    if (lm.kind === 'bus_stop') {
      const w = 4.2 * scale;
      const h = 2.8 * scale;
      ctx.fillStyle = '#2B5B84';
      ctx.fillRect(sx - w * 0.5, sy - h, w, h * 0.26);
      ctx.fillStyle = '#FFF5F2';
      ctx.fillRect(sx - w * 0.45, sy - h * 0.74, w * 0.9, h * 0.74);
      ctx.fillStyle = '#452637';
      ctx.fillRect(sx - w * 0.34, sy - h * 0.28, w * 0.68, h * 0.14);
      return;
    }

    if (lm.kind === 'school') {
      const w = 7.4 * scale;
      const h = 4.0 * scale;
      ctx.fillStyle = '#FFF5EA';
      ctx.fillRect(sx - w * 0.5, sy - h, w, h);
      ctx.fillStyle = '#B83F59';
      ctx.fillRect(sx - w * 0.53, sy - h - h * 0.18, w * 1.06, h * 0.22);
      ctx.fillStyle = '#F5D9A6';
      ctx.fillRect(sx - w * 0.36, sy - h * 0.65, w * 0.2, h * 0.26);
      ctx.fillRect(sx + w * 0.16, sy - h * 0.65, w * 0.2, h * 0.26);
      return;
    }

    if (lm.kind === 'hospital') {
      const w = 6.8 * scale;
      const h = 4.6 * scale;
      ctx.fillStyle = '#FFF9F7';
      ctx.fillRect(sx - w * 0.5, sy - h, w, h);
      ctx.fillStyle = '#E11D48';
      const cw = Math.max(2, 0.55 * scale);
      ctx.fillRect(sx - cw * 0.5, sy - h * 0.78, cw, cw * 3);
      ctx.fillRect(sx - cw * 1.5, sy - h * 0.78 + cw, cw * 3, cw);
      return;
    }

    // Standard Tamil Nadu village / junction structure
    const w = 4.8 * scale;
    const h = 3.0 * scale;
    ctx.fillStyle = '#F8E3DC';
    ctx.fillRect(sx - w * 0.5, sy - h, w, h);
    ctx.fillStyle = '#C96A5B';
    ctx.beginPath();
    ctx.moveTo(sx - w * 0.56, sy - h);
    ctx.lineTo(sx, sy - h * 1.34);
    ctx.lineTo(sx + w * 0.56, sy - h);
    ctx.closePath();
    ctx.fill();
  }

  drawHeroVehicle(ctx, w, h, isBraking) {
    if (this.cameraMode === 'driver') {
      // Subtle champagne bonnet rim at bottom of windshield
      ctx.save();
      const grad = ctx.createLinearGradient(0, h - 78, 0, h);
      grad.addColorStop(0, '#F1D1A3');
      grad.addColorStop(1, '#CFA573');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(w * 0.22, h);
      ctx.quadraticCurveTo(w * 0.5, h - 54, w * 0.78, h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(69, 38, 55, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      return;
    }

    const bob = this.isPlaying ? Math.sin(this.elapsedSec * 11) * 1.6 : 0;
    const cx = w * 0.5;
    const baseY = (this.cameraMode === 'aerial' ? h * 0.76 : h * 0.84) + bob;
    const carW = this.cameraMode === 'aerial' ? 76 : 112;
    const carH = this.cameraMode === 'aerial' ? 38 : 54;

    ctx.save();
    // Contact shadow
    ctx.fillStyle = 'rgba(42, 24, 34, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 6, carW * 0.56, carH * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rear tires
    ctx.fillStyle = '#2B1D26';
    ctx.fillRect(cx - carW * 0.44, baseY - carH * 0.26, carW * 0.16, carH * 0.34);
    ctx.fillRect(cx + carW * 0.28, baseY - carH * 0.26, carW * 0.16, carH * 0.34);

    // Metallic champagne coupe lower body
    const bodyGrad = ctx.createLinearGradient(cx, baseY - carH, cx, baseY);
    bodyGrad.addColorStop(0, '#F7DFB8');
    bodyGrad.addColorStop(0.55, '#E7C18E');
    bodyGrad.addColorStop(1, '#C59A69');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(cx - carW * 0.46, baseY - carH * 0.68, carW * 0.92, carH * 0.54, 11);
    ctx.fill();

    // Cabin greenhouse
    ctx.fillStyle = '#452637';
    ctx.beginPath();
    ctx.moveTo(cx - carW * 0.34, baseY - carH * 0.64);
    ctx.lineTo(cx - carW * 0.23, baseY - carH * 1.04);
    ctx.lineTo(cx + carW * 0.23, baseY - carH * 1.04);
    ctx.lineTo(cx + carW * 0.34, baseY - carH * 0.64);
    ctx.closePath();
    ctx.fill();

    // Champagne roof highlight
    ctx.fillStyle = '#F5D9A6';
    ctx.fillRect(cx - carW * 0.21, baseY - carH * 1.06, carW * 0.42, 4);

    // Reactive raspberry/crimson tail lamps
    ctx.fillStyle = isBraking ? '#FF3B57' : '#B83F59';
    ctx.shadowColor = isBraking ? '#FF4D61' : 'transparent';
    ctx.shadowBlur = isBraking ? 14 : 0;
    ctx.fillRect(cx - carW * 0.42, baseY - carH * 0.53, carW * 0.18, 6);
    ctx.fillRect(cx + carW * 0.24, baseY - carH * 0.53, carW * 0.18, 6);
    ctx.shadowBlur = 0;

    // Indian rear license plate accent
    ctx.fillStyle = '#FFF9F7';
    ctx.fillRect(cx - carW * 0.12, baseY - carH * 0.41, carW * 0.24, 8);
    ctx.restore();
  }

  render() {
    const ctx = this.ctx;
    if (!ctx || !this.route) return;

    const w = this.width;
    const h = this.height;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const horizonY =
      this.cameraMode === 'aerial' ? h * 0.32 : this.cameraMode === 'driver' ? h * 0.45 : h * 0.42;

    // 1. Coastal Tamil Nadu daytime sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, '#5A8DB8');
    skyGrad.addColorStop(0.55, '#9BC3DF');
    skyGrad.addColorStop(1, '#F6E7DC');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, horizonY + 2);

    // Warm sun glow
    const sunX = w * 0.72;
    const sunY = horizonY * 0.42;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 130);
    sunGrad.addColorStop(0, 'rgba(255, 245, 218, 0.85)');
    sunGrad.addColorStop(0.45, 'rgba(245, 217, 166, 0.28)');
    sunGrad.addColorStop(1, 'rgba(245, 217, 166, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, horizonY);

    // Distant Eastern Ghats rolling silhouette
    ctx.fillStyle = '#B8C4BC';
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    for (let x = 0; x <= w; x += 48) {
      const ridge =
        Math.sin(x * 0.008 + this.currentS * 0.0005) * 16 +
        Math.cos(x * 0.019) * 8 +
        14;
      ctx.lineTo(x, horizonY - ridge);
    }
    ctx.lineTo(w, horizonY);
    ctx.closePath();
    ctx.fill();

    // 2. Rural Tamil Nadu sunlit fields ground plane
    const groundGrad = ctx.createLinearGradient(0, horizonY, 0, h);
    groundGrad.addColorStop(0, '#B9CCA0');
    groundGrad.addColorStop(0.3, '#97B57E');
    groundGrad.addColorStop(1, '#799962');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizonY, w, h - horizonY);

    // Camera parameters (Indian left-hand lane offset = -2.05m)
    const egoPt = this.route.sampleAt(this.currentS);
    const laneOffset = -2.05;
    const camBack = this.cameraMode === 'driver' ? -1.4 : this.cameraMode === 'aerial' ? 14.5 : 8.5;
    const camHeight = this.cameraMode === 'driver' ? 1.55 : this.cameraMode === 'aerial' ? 8.2 : 3.2;

    const cam = {
      x: egoPt.x + egoPt.rx * laneOffset - egoPt.tx * camBack,
      z: egoPt.z + egoPt.rz * laneOffset - egoPt.tz * camBack,
      height: camHeight,
      horizonY,
      cx: w * 0.5,
      focal: w * 0.62,
    };

    // 3. Draw highway slices back-to-front (210m down to 2m ahead)
    const maxDist = 210;
    const stepM = 4.5;
    const halfRoadW = 4.6;
    const shoulderW = 6.1;

    const slices = [];
    for (let d = maxDist; d >= 2; d -= stepM) {
      const s = this.currentS + d;
      if (s > this.route.totalLengthM) continue;
      const seg = this.getSegmentAt(s);
      const pL = this.projectPoint(egoPt, s, -halfRoadW, 0, cam);
      const pR = this.projectPoint(egoPt, s, halfRoadW, 0, cam);
      const pSL = this.projectPoint(egoPt, s, -shoulderW, 0, cam);
      const pSR = this.projectPoint(egoPt, s, shoulderW, 0, cam);
      const pC = this.projectPoint(egoPt, s, 0, 0, cam);
      if (pL && pR && pSL && pSR && pC) {
        slices.push({ s, d, seg, pL, pR, pSL, pSR, pC });
      }
    }

    for (let i = 0; i < slices.length - 1; i++) {
      const far = slices[i];
      const near = slices[i + 1];
      const tierColor = TIER_COLORS[near.seg?.tierId] || '#35E5AA';

      // Earthy Tamil Nadu red-laterite road shoulders
      ctx.fillStyle = Math.floor(near.s / 12) % 2 === 0 ? '#C6A387' : '#BD997C';
      ctx.beginPath();
      ctx.moveTo(far.pSL.sx, far.pSL.sy);
      ctx.lineTo(far.pSR.sx, far.pSR.sy);
      ctx.lineTo(near.pSR.sx, near.pSR.sy);
      ctx.lineTo(near.pSL.sx, near.pSL.sy);
      ctx.closePath();
      ctx.fill();

      // Main asphalt carriageway
      ctx.fillStyle = Math.floor(near.s / 9) % 2 === 0 ? '#433842' : '#4A3E49';
      ctx.beginPath();
      ctx.moveTo(far.pL.sx, far.pL.sy);
      ctx.lineTo(far.pR.sx, far.pR.sy);
      ctx.lineTo(near.pR.sx, near.pR.sy);
      ctx.lineTo(near.pL.sx, near.pL.sy);
      ctx.closePath();
      ctx.fill();

      // Translucent safety-tier ribbon wash
      ctx.fillStyle = tierColor;
      ctx.globalAlpha = 0.16;
      ctx.fill();
      ctx.globalAlpha = 1;

      // Crisp edge rails coloured by segment safety tier
      ctx.strokeStyle = tierColor;
      ctx.lineWidth = Math.max(1.2, near.pL.scale * 0.22);
      ctx.beginPath();
      ctx.moveTo(far.pL.sx, far.pL.sy);
      ctx.lineTo(near.pL.sx, near.pL.sy);
      ctx.moveTo(far.pR.sx, far.pR.sy);
      ctx.lineTo(near.pR.sx, near.pR.sy);
      ctx.stroke();

      // White dashed centre divider
      if (Math.floor(near.s / 7) % 2 === 0) {
        ctx.strokeStyle = 'rgba(255, 249, 247, 0.88)';
        ctx.lineWidth = Math.max(1, near.pC.scale * 0.16);
        ctx.beginPath();
        ctx.moveTo(far.pC.sx, far.pC.sy);
        ctx.lineTo(near.pC.sx, near.pC.sy);
        ctx.stroke();
      }
    }

    // 4. Roadside scenery (coconut palms, kilometre milestones) & route landmarks back-to-front
    const props = [];

    // Coconut palms every 28m on alternating sides
    const firstPalmS = Math.floor((this.currentS + 10) / 28) * 28;
    for (let s = firstPalmS; s < this.currentS + 190; s += 28) {
      if (s < this.currentS + 6 || s > this.route.totalLengthM) continue;
      props.push({ type: 'palm', s, lateral: -9.8, seed: s * 0.13 });
      props.push({ type: 'palm', s: s + 14, lateral: 10.2, seed: s * 0.17 + 1 });
    }

    // Yellow-top Indian kilometre milestones every 120m along left verge
    const firstMs = Math.floor((this.currentS + 10) / 120) * 120;
    for (let s = firstMs; s < this.currentS + 185; s += 120) {
      if (s < this.currentS + 6 || s > this.route.totalLengthM) continue;
      props.push({ type: 'milestone', s, lateral: -6.4, kmLabel: `${(s / 1000).toFixed(1)}` });
    }

    // Authentic OSM landmarks from route
    const projectedLabels = [];
    for (const lm of this.route.landmarks || []) {
      const dist = lm.s - this.currentS;
      if (dist < 8 || dist > 200) continue;
      const side = lm.side || (lm.kind === 'bus_stop' ? -1 : 1);
      props.push({ type: 'landmark', s: lm.s, lateral: side * 8.6, lm });
    }

    props.sort((a, b) => b.s - a.s);

    for (const p of props) {
      const proj = this.projectPoint(egoPt, p.s, p.lateral, 0, cam);
      if (!proj) continue;
      if (p.type === 'palm') {
        this.drawCoconutPalm(ctx, proj.sx, proj.sy, proj.scale, p.seed);
      } else if (p.type === 'milestone') {
        this.drawMilestone(ctx, proj.sx, proj.sy, proj.scale, p.kmLabel);
      } else if (p.type === 'landmark') {
        // Painted white zebra crossing on road for schools
        if (p.lm.kind === 'school') {
          const zL = this.projectPoint(egoPt, p.s, -halfRoadW + 0.5, 0, cam);
          const zR = this.projectPoint(egoPt, p.s, halfRoadW - 0.5, 0, cam);
          if (zL && zR) {
            ctx.strokeStyle = 'rgba(255, 249, 247, 0.9)';
            ctx.lineWidth = Math.max(2, zL.scale * 0.55);
            ctx.setLineDash([Math.max(4, zL.scale * 0.7), Math.max(3, zL.scale * 0.45)]);
            ctx.beginPath();
            ctx.moveTo(zL.sx, zL.sy);
            ctx.lineTo(zR.sx, zR.sy);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
        this.drawLandmarkProp(ctx, p.lm, proj);

        const distMeters = Math.round(p.s - this.currentS);
        const labelY = proj.sy - Math.max(24, 4.2 * proj.scale);
        if (
          distMeters >= 12 &&
          distMeters <= 190 &&
          proj.sx > 48 &&
          proj.sx < w - 48 &&
          labelY > 56 &&
          labelY < h - 135
        ) {
          projectedLabels.push({
            id: p.lm.id,
            kind: p.lm.kind,
            label: p.lm.label,
            riskTier: p.lm.riskTier,
            distanceMeters: distMeters,
            x: Math.round(proj.sx),
            y: Math.round(labelY),
          });
        }
      }
    }

    // 5. Hero Champagne Coupe vehicle
    const isBraking = this.currentSpeedKmh < this.prevSpeedKmh - 0.15;
    this.drawHeroVehicle(ctx, w, h, isBraking);

    ctx.restore();

    if (this.onLandmarkProjections) {
      projectedLabels.sort((a, b) => a.distanceMeters - b.distanceMeters);
      const placed = [];
      for (const item of projectedLabels) {
        const overlaps = placed.some(
          (o) => Math.abs(o.x - item.x) < 130 && Math.abs(o.y - item.y) < 36
        );
        if (!overlaps) {
          placed.push(item);
          if (placed.length >= 3) break;
        }
      }
      this.onLandmarkProjections(placed);
    }
  }

  startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this.step(dt);
      this.render();
      this.frameId = window.requestAnimationFrame(tick);
    };
    this.frameId = window.requestAnimationFrame(tick);
  }

  dispose() {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    this.resizeObserver?.disconnect();
    if (this.canvas.parentNode === this.container) {
      this.container.removeChild(this.canvas);
    }
  }
}
