/**
 * SpeedTwin Live Drive Procedural PBR Textures
 *
 * 100% procedural Canvas textures (zero external 404 image assets) calibrated for
 * photorealistic grazing-angle highway rendering:
 * - High-resolution weathered Indian rural/national highway asphalt (albedo + bump + roughness)
 * - Natural muted Tamil Nadu red-earth / scrub terrain (avoids artificial neon greenery)
 * - Perspective-aligned virtual road speed markings (60 / 50 / 40 / 35 / 30 km/h)
 * - Architectural facades, chevron curve signs, speed-breaker stripes, railway barriers
 */

import * as THREE from 'three';

function createSeededNoise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Photorealistic 2-lane Indian highway asphalt albedo + roughness + bump maps.
 * U goes across road width [0..1] (shoulders + 2 lanes), V repeats every 16m along road.
 */
export function createAsphaltTextureSet(maxAnisotropy = 8) {
  const w = 1024;
  const h = 1024;
  const rng = createSeededNoise(90211);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d');

  // 1. Base paved shoulder + asphalt tarmac
  ctx.fillStyle = '#3b3e42';
  ctx.fillRect(0, 0, w, h);

  // Outer dusty shoulder strips (0..9% and 91..100% of total width)
  const shoulderW = Math.round(w * 0.095);
  const leftGrad = ctx.createLinearGradient(0, 0, shoulderW, 0);
  leftGrad.addColorStop(0, '#6a5b4a');
  leftGrad.addColorStop(0.65, '#585046');
  leftGrad.addColorStop(1, '#3b3e42');
  ctx.fillStyle = leftGrad;
  ctx.fillRect(0, 0, shoulderW, h);

  const rightGrad = ctx.createLinearGradient(w - shoulderW, 0, w, 0);
  rightGrad.addColorStop(0, '#3b3e42');
  rightGrad.addColorStop(0.35, '#585046');
  rightGrad.addColorStop(1, '#6a5b4a');
  ctx.fillStyle = rightGrad;
  ctx.fillRect(w - shoulderW, 0, shoulderW, h);

  // Subtle dark longitudinal wheel-track polish in left & right travel lanes
  const tracks = [0.23, 0.37, 0.63, 0.77];
  tracks.forEach((u) => {
    const cx = w * u;
    const g = ctx.createLinearGradient(cx - 56, 0, cx + 56, 0);
    g.addColorStop(0, 'rgba(20, 22, 25, 0)');
    g.addColorStop(0.5, 'rgba(18, 20, 24, 0.28)');
    g.addColorStop(1, 'rgba(20, 22, 25, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 56, 0, 112, h);
  });

  // 2. Multi-scale mineral aggregate noise (albedo + bump)
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 42000; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const sz = 1 + rng() * 2.3;
    const shade = Math.floor(38 + rng() * 44);
    ctx.fillStyle = `rgba(${shade}, ${shade + 1}, ${shade + 3}, ${0.28 + rng() * 0.35})`;
    ctx.fillRect(x, y, sz, sz);

    const bShade = Math.floor(85 + rng() * 95);
    bctx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
    bctx.fillRect(x, y, sz, sz);
  }

  // Subtle bitumen micro-patches & tar seams for authentic realism
  ctx.strokeStyle = 'rgba(22, 24, 27, 0.36)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 18; i++) {
    let px = shoulderW + rng() * (w - shoulderW * 2);
    let py = rng() * h;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let s = 0; s < 6; s++) {
      px += (rng() - 0.5) * 26;
      py += 18 + rng() * 32;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // 3. Crisp weathered Indian highway markings
  // Continuous outer white carriageway edge lines
  const edgeOffset = Math.round(w * 0.118);
  ctx.fillStyle = 'rgba(238, 241, 244, 0.88)';
  ctx.fillRect(edgeOffset, 0, 14, h);
  ctx.fillRect(w - edgeOffset - 14, 0, 14, h);

  // Dashed center highway lane divider (2 crisp dashes per 16m tile)
  const centerX = Math.round(w * 0.5) - 7;
  ctx.fillStyle = 'rgba(244, 246, 248, 0.92)';
  ctx.fillRect(centerX, 64, 14, 280);
  ctx.fillRect(centerX, 576, 14, 280);

  // Subtle weathering speckles across painted markings so they look genuinely driven-on
  for (let i = 0; i < 1200; i++) {
    const x = rng() > 0.5 ? centerX + rng() * 14 : (rng() > 0.5 ? edgeOffset : w - edgeOffset - 14) + rng() * 14;
    const y = rng() * h;
    ctx.fillStyle = 'rgba(55, 58, 62, 0.32)';
    ctx.fillRect(x, y, 2.2, 2.2);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(16, maxAnisotropy);
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * Natural muted semi-arid Indian roadside terrain (dry ochre soil, muted olive scrub,
 * gravel verges — explicitly avoids cartoonish neon green grass).
 */
export function createTerrainTexture(maxAnisotropy = 8) {
  const size = 512;
  const rng = createSeededNoise(77312);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Warm muted dry soil base
  ctx.fillStyle = '#5c5446';
  ctx.fillRect(0, 0, size, size);

  // Organic earthen patches (laterite soil, dry grass, pale gravel)
  const tones = [
    'rgba(104, 88, 68, 0.24)',
    'rgba(82, 84, 64, 0.22)',
    'rgba(116, 98, 76, 0.18)',
    'rgba(70, 68, 56, 0.24)',
  ];
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = tones[Math.floor(rng() * tones.length)];
    const x = rng() * size;
    const y = rng() * size;
    const rx = 18 + rng() * 58;
    const ry = 14 + rng() * 48;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine soil grain
  for (let i = 0; i < 16000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = 72 + Math.floor(rng() * 44);
    ctx.fillStyle = `rgba(${v + 8}, ${v + 2}, ${v - 8}, 0.28)`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 90);
  tex.anisotropy = Math.min(16, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Perspective-aligned virtual road-surface recommended speed marking texture.
 * Rendered directly onto the asphalt ahead of each segment so drivers immediately read
 * the upcoming speed limit anchored to the road geometry.
 */
const SPEED_MARKING_CACHE = new Map();

export function getRoadSpeedMarkingTexture(speedKmh, tierColorHex, maxAnisotropy = 8) {
  const key = `${speedKmh}-${tierColorHex}`;
  if (SPEED_MARKING_CACHE.has(key)) return SPEED_MARKING_CACHE.get(key);

  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Subtle forward chevrons leading into the zone
  ctx.strokeStyle = tierColorHex;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.72;
  for (let i = 0; i < 2; i++) {
    const yBase = 470 - i * 44;
    ctx.beginPath();
    ctx.moveTo(155, yBase);
    ctx.lineTo(256, yBase - 42);
    ctx.lineTo(357, yBase);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Outer luminous navigation ring
  ctx.beginPath();
  ctx.arc(256, 210, 152, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6, 16, 22, 0.72)';
  ctx.fill();
  ctx.lineWidth = 22;
  ctx.strokeStyle = tierColorHex;
  ctx.stroke();

  // Crisp inner white highway-sign border
  ctx.beginPath();
  ctx.arc(256, 210, 132, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke();

  // Bold speed numeral
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 132px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(speedKmh), 256, 198);

  // Sub-unit KM/H
  ctx.fillStyle = tierColorHex;
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('KM/H', 256, 286);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(16, maxAnisotropy);
  tex.needsUpdate = true;
  SPEED_MARKING_CACHE.set(key, tex);
  return tex;
}

/**
 * Yellow-and-black diagonal hazard stripe texture for physical speed breakers
 */
export function createSpeedBreakerTexture(maxAnisotropy = 8) {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1f2226';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#f5c22c';
  const stripeW = 44;
  for (let x = -h; x < w + h; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW - 36, h);
    ctx.lineTo(x - 36, h);
    ctx.closePath();
    ctx.fill();
  }

  // Slight tire wear in wheel paths
  ctx.fillStyle = 'rgba(20, 20, 22, 0.25)';
  ctx.fillRect(w * 0.16, 0, w * 0.16, h);
  ctx.fillRect(w * 0.68, 0, w * 0.16, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(16, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Red-and-white striped boom barrier texture for railway crossings
 */
export function createBarrierStripeTexture() {
  const w = 256;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f4f6f8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#d92638';
  for (let x = 0; x < w; x += 48) {
    ctx.fillRect(x, 0, 24, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-contrast yellow/black highway curve chevron board texture
 */
export function createChevronSignTexture(directionSign = 1) {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f4be1f';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#14171a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Bold chevron arrow pointing into curve direction
  ctx.fillStyle = '#14171a';
  ctx.beginPath();
  if (directionSign >= 0) {
    ctx.moveTo(32, 18);
    ctx.lineTo(68, 18);
    ctx.lineTo(104, 64);
    ctx.lineTo(68, 110);
    ctx.lineTo(32, 110);
    ctx.lineTo(68, 64);
  } else {
    ctx.moveTo(96, 18);
    ctx.lineTo(60, 18);
    ctx.lineTo(24, 64);
    ctx.lineTo(60, 110);
    ctx.lineTo(96, 110);
    ctx.lineTo(60, 64);
  }
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Architectural building facade texture with realistic stucco + recessed dark glass windows
 */
export function createFacadeTexture(wallColor = '#d9d3c7', accentColor = '#2d5663', rows = 2, cols = 5) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal architectural band
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, w, 26);
  ctx.fillRect(0, h - 18, w, 18);

  // Subtle concrete weathering
  ctx.fillStyle = 'rgba(30, 28, 24, 0.06)';
  for (let i = 0; i < 60; i++) {
    ctx.fillRect((i * 73) % w, (i * 41) % h, 28, 6);
  }

  // Recessed windows with frames & sky reflection gradient
  const padX = 28;
  const padY = 44;
  const cellW = (w - padX * 2) / cols;
  const cellH = (h - padY - 30) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = padX + c * cellW + 10;
      const wy = padY + r * cellH + 8;
      const ww = cellW - 20;
      const wh = cellH - 18;

      // Shadowed recessed frame
      ctx.fillStyle = '#333b42';
      ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

      // Tinted glass reflection
      const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      g.addColorStop(0, '#506f82');
      g.addColorStop(0.55, '#2b404d');
      g.addColorStop(1, '#1d2b34');
      ctx.fillStyle = g;
      ctx.fillRect(wx, wy, ww, wh);

      // Mullion divider
      ctx.fillStyle = '#cfd5d9';
      ctx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
      // Sunshade chajja ledge above Indian buildings
      ctx.fillStyle = '#9aa1a6';
      ctx.fillRect(wx - 5, wy - 7, ww + 10, 5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean Indian highway gantry / roadside signboard texture
 */
export function createSignboardTexture(title, subtitle, bgColor = '#14532d', textColor = '#ffffff') {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = textColor;
  ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, w / 2, subtitle ? 64 : 82);

  if (subtitle) {
    ctx.font = '600 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText(subtitle, w / 2, 118);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
