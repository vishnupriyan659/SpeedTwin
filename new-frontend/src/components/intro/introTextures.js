import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * High-Detail Charcoal Highway Asphalt Procedural Texture Suite (zero external assets):
 * - albedoMap (SRGBColorSpace): clearly distinguishable neutral charcoal bitumen aggregate,
 *   authentic worn tire-track polish lanes, and realistic micro-mineral grain
 * - roughnessMap (linear): realistic dry aggregate contrasted with subtle damp surface sheen
 * - bumpMap (linear): crisp micro-mineral aggregate relief for grazing headlight reflections
 */
export function createIntroAsphaltTextures(maxAnisotropy = 4) {
  const size = 512;
  const rand = mulberry32(519307);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  // Clearly readable neutral weathered charcoal asphalt base (contrasts cleanly against deep graphite terrain)
  aCtx.fillStyle = '#323438';
  aCtx.fillRect(0, 0, size, size);

  // Authentic longitudinal wheel-track wear & carriageway crown shading
  const laneGrad = aCtx.createLinearGradient(0, 0, size, 0);
  laneGrad.addColorStop(0.0, 'rgba(32, 33, 36, 0.45)');
  laneGrad.addColorStop(0.2, 'rgba(66, 68, 72, 0.34)');
  laneGrad.addColorStop(0.32, 'rgba(34, 35, 38, 0.46)');
  laneGrad.addColorStop(0.5, 'rgba(70, 72, 76, 0.32)');
  laneGrad.addColorStop(0.68, 'rgba(34, 35, 38, 0.46)');
  laneGrad.addColorStop(0.8, 'rgba(66, 68, 72, 0.34)');
  laneGrad.addColorStop(1.0, 'rgba(32, 33, 36, 0.45)');
  aCtx.fillStyle = laneGrad;
  aCtx.fillRect(0, 0, size, size);

  // Subtle longitudinal asphalt rolling streaks for realistic forward motion feel
  for (let s = 0; s < 38; s++) {
    const sx = rand() * size;
    const sw = 2 + rand() * 8;
    const bright = rand() > 0.5;
    aCtx.fillStyle = bright ? 'rgba(96, 98, 102, 0.08)' : 'rgba(20, 21, 23, 0.12)';
    aCtx.fillRect(sx, 0, sw, size);
  }

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  // Realistic asphalt roughness baseline (~0.72) with smoother polished tire tracks (~0.38)
  rCtx.fillStyle = 'rgb(190, 190, 190)';
  rCtx.fillRect(0, 0, size, size);

  const rLaneGrad = rCtx.createLinearGradient(0, 0, size, 0);
  rLaneGrad.addColorStop(0.0, 'rgba(218, 218, 218, 0.5)');
  rLaneGrad.addColorStop(0.32, 'rgba(96, 96, 96, 0.58)');
  rLaneGrad.addColorStop(0.5, 'rgba(176, 176, 176, 0.35)');
  rLaneGrad.addColorStop(0.68, 'rgba(96, 96, 96, 0.58)');
  rLaneGrad.addColorStop(1.0, 'rgba(218, 218, 218, 0.5)');
  rCtx.fillStyle = rLaneGrad;
  rCtx.fillRect(0, 0, size, size);

  // Restrained damp surface reflection patches (realistic nocturnal highway sheen)
  for (let i = 0; i < 28; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rx = 16 + rand() * 42;
    const ry = 42 + rand() * 98;
    const wetness = 48 + Math.floor(rand() * 44);
    const alpha = 0.22 + rand() * 0.28;

    for (const oy of [-size, 0, size]) {
      for (const ox of [-size, 0, size]) {
        const cx = px + ox;
        const cy = py + oy;
        if (cx + rx < 0 || cx - rx > size || cy + ry < 0 || cy - ry > size) continue;
        rCtx.save();
        rCtx.translate(cx, cy);
        rCtx.scale(1, ry / rx);
        const g = rCtx.createRadialGradient(0, 0, 2, 0, 0, rx);
        g.addColorStop(0, `rgba(${wetness}, ${wetness}, ${wetness}, ${alpha})`);
        g.addColorStop(0.65, `rgba(${wetness + 30}, ${wetness + 30}, ${wetness + 30}, ${alpha * 0.4})`);
        g.addColorStop(1, 'rgba(190, 190, 190, 0)');
        rCtx.fillStyle = g;
        rCtx.beginPath();
        rCtx.arc(0, 0, rx, 0, Math.PI * 2);
        rCtx.fill();
        rCtx.restore();
      }
    }
  }

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');
  const bImg = bCtx.createImageData(size, size);
  const aImg = aCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);

  const aData = aImg.data;
  const rData = rImg.data;
  const bData = bImg.data;

  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    const g1 = rand();
    const g2 = rand();
    const pebble = g1 > 0.85 ? 24 + g2 * 26 : g1 < 0.15 ? -14 - g2 * 12 : (g1 - 0.5) * 20;

    aData[idx] = Math.max(0, Math.min(255, aData[idx] + pebble * 0.96));
    aData[idx + 1] = Math.max(0, Math.min(255, aData[idx + 1] + pebble * 0.98));
    aData[idx + 2] = Math.max(0, Math.min(255, aData[idx + 2] + pebble * 1.0));

    const roughNoise = g1 > 0.93 ? -38 : (g2 - 0.5) * 24;
    const rv = Math.max(38, Math.min(242, rData[idx] + roughNoise));
    rData[idx] = rv;
    rData[idx + 1] = rv;
    rData[idx + 2] = rv;

    const bv = Math.max(0, Math.min(255, 128 + pebble * 2.8));
    bData[idx] = bv;
    bData[idx + 1] = bv;
    bData[idx + 2] = bv;
    bData[idx + 3] = 255;
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const configureTex = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.max(1, maxAnisotropy);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    albedoMap: configureTex(albedoCanvas, true),
    roughnessMap: configureTex(roughCanvas, false),
    bumpMap: configureTex(bumpCanvas, false),
  };
}
