/**
 * SpeedTwin Live Drive Procedural PBR Textures (Per-Engine Pooled & Disposable)
 *
 * 100% procedural Canvas textures (zero external 404 image assets) calibrated for
 * photorealistic grazing-angle highway rendering with strict GPU VRAM discipline:
 * - Adaptive texture sizes (512px asphalt, 256px terrain/markings/facades) to prevent
 *   GPU memory spikes and main-thread stalls on integrated GPUs
 * - Per-engine texture pool (ZERO module-global cross-context texture leaks!)
 * - Deterministic full disposal via pool.dispose() when LiveDriveEngine unmounts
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
 * Photorealistic 2-lane Indian highway asphalt albedo + bump maps.
 * Uses 512x512 (75% less VRAM than 1024x1024 while remaining razor-sharp with anisotropy).
 */
export function createAsphaltTextureSet(maxAnisotropy = 4, isSoftwareGl = false) {
  const w = isSoftwareGl ? 256 : 512;
  const h = isSoftwareGl ? 256 : 512;
  const scale = w / 1024;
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
  const halfTrack = Math.max(8, Math.round(56 * scale));
  tracks.forEach((u) => {
    const cx = w * u;
    const g = ctx.createLinearGradient(cx - halfTrack, 0, cx + halfTrack, 0);
    g.addColorStop(0, 'rgba(20, 22, 25, 0)');
    g.addColorStop(0.5, 'rgba(18, 20, 24, 0.28)');
    g.addColorStop(1, 'rgba(20, 22, 25, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - halfTrack, 0, halfTrack * 2, h);
  });

  // 2. Multi-scale mineral aggregate noise (bounded draw count for zero startup stall)
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  const grainCount = isSoftwareGl ? 2400 : 7500;
  for (let i = 0; i < grainCount; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const sz = Math.max(1, (1 + rng() * 1.8) * scale * 2);
    const shade = Math.floor(38 + rng() * 44);
    ctx.fillStyle = `rgba(${shade}, ${shade + 1}, ${shade + 3}, ${0.28 + rng() * 0.35})`;
    ctx.fillRect(x, y, sz, sz);

    const bShade = Math.floor(85 + rng() * 95);
    bctx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
    bctx.fillRect(x, y, sz, sz);
  }

  // Subtle bitumen micro-patches & tar seams
  ctx.strokeStyle = 'rgba(22, 24, 27, 0.36)';
  ctx.lineWidth = Math.max(1, 1.6 * scale * 1.4);
  for (let i = 0; i < 10; i++) {
    let px = shoulderW + rng() * (w - shoulderW * 2);
    let py = rng() * h;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let s = 0; s < 5; s++) {
      px += (rng() - 0.5) * 26 * scale;
      py += (18 + rng() * 32) * scale;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // 3. Crisp weathered Indian highway markings
  const edgeOffset = Math.round(w * 0.118);
  const lineW = Math.max(4, Math.round(14 * scale));
  ctx.fillStyle = 'rgba(238, 241, 244, 0.88)';
  ctx.fillRect(edgeOffset, 0, lineW, h);
  ctx.fillRect(w - edgeOffset - lineW, 0, lineW, h);

  const centerX = Math.round(w * 0.5) - Math.floor(lineW / 2);
  ctx.fillStyle = 'rgba(244, 246, 248, 0.92)';
  ctx.fillRect(centerX, Math.round(64 * scale), lineW, Math.round(280 * scale));
  ctx.fillRect(centerX, Math.round(576 * scale), lineW, Math.round(280 * scale));

  for (let i = 0; i < 320; i++) {
    const x =
      rng() > 0.5
        ? centerX + rng() * lineW
        : (rng() > 0.5 ? edgeOffset : w - edgeOffset - lineW) + rng() * lineW;
    const y = rng() * h;
    ctx.fillStyle = 'rgba(55, 58, 62, 0.32)';
    ctx.fillRect(x, y, 1.6, 1.6);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, maxAnisotropy);
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = Math.min(4, maxAnisotropy);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * Natural muted semi-arid Indian roadside terrain (256x256 compact VRAM tile).
 */
export function createTerrainTexture(maxAnisotropy = 4) {
  const size = 256;
  const rng = createSeededNoise(77312);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#5c5446';
  ctx.fillRect(0, 0, size, size);

  const tones = [
    'rgba(104, 88, 68, 0.24)',
    'rgba(82, 84, 64, 0.22)',
    'rgba(116, 98, 76, 0.18)',
    'rgba(70, 68, 56, 0.24)',
  ];
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = tones[Math.floor(rng() * tones.length)];
    const x = rng() * size;
    const y = rng() * size;
    const rx = 9 + rng() * 29;
    const ry = 7 + rng() * 24;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 3200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = 72 + Math.floor(rng() * 44);
    ctx.fillStyle = `rgba(${v + 8}, ${v + 2}, ${v - 8}, 0.28)`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 90);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Perspective-aligned virtual road-surface recommended speed marking texture (256x256).
 */
export function createRoadSpeedMarkingTexture(speedKmh, tierColorHex, maxAnisotropy = 4) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = tierColorHex;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.72;
  for (let i = 0; i < 2; i++) {
    const yBase = 235 - i * 22;
    ctx.beginPath();
    ctx.moveTo(78, yBase);
    ctx.lineTo(128, yBase - 21);
    ctx.lineTo(178, yBase);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.beginPath();
  ctx.arc(128, 105, 76, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6, 16, 22, 0.72)';
  ctx.fill();
  ctx.lineWidth = 11;
  ctx.strokeStyle = tierColorHex;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(128, 105, 66, 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 66px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(speedKmh), 128, 99);

  ctx.fillStyle = tierColorHex;
  ctx.font = '700 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('KM/H', 128, 143);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Yellow-and-black diagonal hazard stripe texture for physical speed breakers (256x64).
 */
export function createSpeedBreakerTexture(maxAnisotropy = 4) {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1f2226';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#f5c22c';
  const stripeW = 22;
  for (let x = -h; x < w + h; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW - 18, h);
    ctx.lineTo(x - 18, h);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(20, 20, 22, 0.25)';
  ctx.fillRect(w * 0.16, 0, w * 0.16, h);
  ctx.fillRect(w * 0.68, 0, w * 0.16, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Red-and-white striped boom barrier texture for railway crossings (128x32).
 */
export function createBarrierStripeTexture() {
  const w = 128;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f4f6f8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#d92638';
  for (let x = 0; x < w; x += 24) {
    ctx.fillRect(x, 0, 12, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-contrast yellow/black highway curve chevron board texture (128x128).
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
 * Architectural building facade texture with stucco + recessed dark glass windows (256x128).
 */
export function createFacadeTexture(wallColor = '#d9d3c7', accentColor = '#2d5663', rows = 2, cols = 5) {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, w, 13);
  ctx.fillRect(0, h - 9, w, 9);

  ctx.fillStyle = 'rgba(30, 28, 24, 0.06)';
  for (let i = 0; i < 32; i++) {
    ctx.fillRect((i * 37) % w, (i * 21) % h, 14, 3);
  }

  const padX = 14;
  const padY = 22;
  const cellW = (w - padX * 2) / cols;
  const cellH = (h - padY - 15) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = padX + c * cellW + 5;
      const wy = padY + r * cellH + 4;
      const ww = cellW - 10;
      const wh = cellH - 9;

      ctx.fillStyle = '#333b42';
      ctx.fillRect(wx - 1.5, wy - 1.5, ww + 3, wh + 3);

      const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      g.addColorStop(0, '#506f82');
      g.addColorStop(0.55, '#2b404d');
      g.addColorStop(1, '#1d2b34');
      ctx.fillStyle = g;
      ctx.fillRect(wx, wy, ww, wh);

      ctx.fillStyle = '#cfd5d9';
      ctx.fillRect(wx + ww * 0.5 - 0.75, wy, 1.5, wh);
      ctx.fillStyle = '#9aa1a6';
      ctx.fillRect(wx - 2.5, wy - 3.5, ww + 5, 2.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean Indian highway gantry / roadside signboard texture (256x80).
 */
export function createSignboardTexture(title, subtitle, bgColor = '#14532d', textColor = '#ffffff') {
  const w = 256;
  const h = 80;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  ctx.fillStyle = textColor;
  ctx.font = '800 27px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, w / 2, subtitle ? 32 : 41);

  if (subtitle) {
    ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText(subtitle, w / 2, 59);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Per-engine texture pool: shares textures cleanly within a single WebGLRenderer
 * context and disposes 100% of them on engine teardown (ZERO cross-context leaks!).
 */
export function createLiveDriveTexturePool(maxAnisotropy = 4) {
  const cache = new Map();
  const getOrCreate = (key, factory) => {
    if (cache.has(key)) return cache.get(key);
    const tex = factory();
    cache.set(key, tex);
    return tex;
  };

  return {
    getSpeedMarking(speedKmh, tierColorHex) {
      return getOrCreate(`speed:${speedKmh}:${tierColorHex}`, () =>
        createRoadSpeedMarkingTexture(speedKmh, tierColorHex, maxAnisotropy)
      );
    },
    getFacade(wallColor, accentColor, rows, cols) {
      return getOrCreate(`facade:${wallColor}:${accentColor}:${rows}:${cols}`, () => {
        const tex = createFacadeTexture(wallColor, accentColor, rows, cols);
        tex.anisotropy = Math.min(4, maxAnisotropy);
        return tex;
      });
    },
    getSignboard(title, subtitle, bgColor, textColor) {
      return getOrCreate(`sign:${title}:${subtitle}:${bgColor}:${textColor}`, () => {
        const tex = createSignboardTexture(title, subtitle, bgColor, textColor);
        tex.anisotropy = Math.min(4, maxAnisotropy);
        return tex;
      });
    },
    getSpeedBreaker() {
      return getOrCreate('speed-breaker', () => createSpeedBreakerTexture(maxAnisotropy));
    },
    getBarrierStripe() {
      return getOrCreate('barrier-stripe', () => {
        const tex = createBarrierStripeTexture();
        tex.anisotropy = Math.min(4, maxAnisotropy);
        return tex;
      });
    },
    getChevron(directionSign = 1) {
      const dir = directionSign >= 0 ? 1 : -1;
      return getOrCreate(`chevron:${dir}`, () => createChevronSignTexture(dir));
    },
    dispose() {
      for (const tex of cache.values()) {
        try {
          tex?.dispose?.();
        } catch {
          // Ignore duplicate disposal
        }
      }
      cache.clear();
    },
  };
}
