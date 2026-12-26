import corridorGeometries from '../../data/corridorGeometries.json';

/**
 * SpeedTwin 8.6-Second Continuous Cinematic Introduction — Master Timeline & Real NH-332 Spline
 *
 *   Scene 1 (0.00–2.15s): Opening Highway — Visually dominant charcoal asphalt at vehicle eye level,
 *                         crisp dashed lane markings, continuous road edges, reflective markers & parallax.
 *   Scene 2 (2.15–4.10s): Aerial Transition — Smooth continuous camera lift into detailed aerial
 *                         cartography with connected NH-332 risk corridor (mint/amber/coral).
 *   Scene 3a (4.10–4.75s): Background Defocus & Darkening — Gently drift road clear of center text band,
 *                          defocus and darken geography BEFORE revealing the wordmark.
 *   Scene 3b (4.75–5.75s): Brand Reveal — Complete horizontal `// SpeedTwin` (+20% scale) reveals as one
 *                          mark, followed by refined tagline underneath.
 *   Scene 3c (5.75–7.25s): Brand Hold — Exact 1.50-second calm hold of complete brand composition.
 *   Scene 4 (7.25–8.45s): Coordinated 1.20-Second Dashboard Transition — Logo smoothly shrinks and
 *                         travels via dynamic FLIP into its exact navbar position while the dashboard
 *                         gradually becomes visible underneath with zero abrupt jump or duplicate logo.
 */

export const INTRO_TIMING = {
  SCENE_1_START: 0.0,
  SCENE_1_END: 2.15,
  SCENE_2_START: 2.15,
  SCENE_2_END: 4.1,
  BG_DEFOCUS_START: 3.95,
  BRAND_REVEAL_START: 4.22,
  TAGLINE_REVEAL_START: 4.72,
  HOLD_START: 5.3,
  PRE_EXIT_START: 7.05,
  SCENE_4_START: 7.2,
  FLIP_DURATION_SEC: 1.2,
  HANDOFF_SWAP_SEC: 8.42,
  TOTAL_SEC: 8.6,
  TOTAL_MS: 8600,
  FAILSAFE_MS: 10200,
};

export const BRAND_COLORS = {
  midnightDeep: '#021219',
  midnightSurface: '#031B23',
  mint: '#5DF2BC',
  riskMint: '#35E5AA',
  riskAmber: '#FFB547',
  riskCoral: '#FF4D61',
  textWhite: '#F5FAFA',
  textTagline: '#CFE2E7',
};

export function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function easeInOutCubic(t) {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutCubic(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

/**
 * Project the real OpenStreetMap NH-332 highway centerline into a smooth continuous
 * 3D world corridor (420m long along -Z) so Scenes 1 & 2 drive directly along the real
 * NH-332 bends and elevate smoothly into an authentic aerial NH-332 view.
 */
const NH332_SPLINE = (() => {
  const raw = corridorGeometries?.corridors?.['nh-332']?.coordinates || [];
  const TOTAL_WORLD_LEN = 420.0;
  const SAMPLES = 256;

  if (raw.length < 4) {
    return { length: TOTAL_WORLD_LEN, xs: new Float32Array(SAMPLES + 1), samples: SAMPLES };
  }

  const lat0Rad = (raw[0][1] * Math.PI) / 180;
  const mPerDegLat = 111132.0;
  const mPerDegLon = 111320.0 * Math.cos(lat0Rad);

  const pts = raw.map(([lon, lat]) => ({
    e: (lon - raw[0][0]) * mPerDegLon,
    n: (lat - raw[0][1]) * mPerDegLat,
  }));

  const last = pts[pts.length - 1];
  const chordLen = Math.hypot(last.e, last.n) || 1;
  const ux = last.e / chordLen;
  const uy = last.n / chordLen;

  const projected = pts.map((p) => ({
    f: Math.max(0, Math.min(chordLen, p.e * ux + p.n * uy)),
    l: -p.e * uy + p.n * ux,
  }));

  const xs = new Float32Array(SAMPLES + 1);
  const scaleFactor = (TOTAL_WORLD_LEN / chordLen) * 1.42;

  let pIdx = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    const targetF = (i / SAMPLES) * chordLen;
    while (pIdx < projected.length - 2 && projected[pIdx + 1].f < targetF) {
      pIdx++;
    }
    const p0 = projected[pIdx];
    const p1 = projected[Math.min(projected.length - 1, pIdx + 1)];
    const segSpan = Math.max(1e-4, p1.f - p0.f);
    xs[i] = lerp(p0.l, p1.l, clamp01((targetF - p0.f) / segSpan)) * scaleFactor;
  }

  // Smooth Gaussian passes for silky highway curvature
  for (let pass = 0; pass < 4; pass++) {
    const copy = xs.slice();
    for (let i = 1; i < SAMPLES; i++) {
      xs[i] = copy[i - 1] * 0.25 + copy[i] * 0.5 + copy[i + 1] * 0.25;
    }
  }

  const startOffset = xs[4];
  for (let i = 0; i <= SAMPLES; i++) {
    xs[i] -= startOffset;
  }

  return { length: TOTAL_WORLD_LEN, xs, samples: SAMPLES };
})();

export const CORRIDOR_WORLD_LENGTH = NH332_SPLINE.length;

export function highwayX(z) {
  const s = -z;
  if (s <= 0) return NH332_SPLINE.xs[0];
  if (s >= NH332_SPLINE.length) return NH332_SPLINE.xs[NH332_SPLINE.samples];
  const f = (s / NH332_SPLINE.length) * NH332_SPLINE.samples;
  const idx = Math.floor(f);
  const frac = f - idx;
  return lerp(NH332_SPLINE.xs[idx], NH332_SPLINE.xs[Math.min(NH332_SPLINE.samples, idx + 1)], frac);
}

export function highwayY(z) {
  const s = Math.max(0, -z);
  return 0.45 * Math.sin(s * 0.012) + 0.18 * Math.cos(s * 0.022);
}

export function highwayDX(z) {
  const eps = 0.7;
  return (highwayX(z - eps) - highwayX(z + eps)) / (2 * eps);
}

export function highwayDY(z) {
  const eps = 0.7;
  return (highwayY(z - eps) - highwayY(z + eps)) / (2 * eps);
}

export function highwayCurvature(z) {
  const eps = 1.4;
  return (highwayDX(z - eps) - highwayDX(z + eps)) / (2 * eps);
}

/**
 * Continuous forward velocity along the highway (m/s):
 *   Scene 1 (0–2.15s): Confident forward acceleration from vehicle eye level (22 -> 58 m/s)
 *   Scene 2 (2.15–4.10s): Smooth lift deceleration into elevated aerial geography (58 -> 12 m/s)
 *   Scenes 3–4 (4.10–8.60s): Calm continuous aerial drift (12 -> 4.5 m/s)
 */
export function computeHighwaySpeed(t) {
  if (t <= 0) return 22.0;
  if (t < 2.15) {
    return lerp(22.0, 58.0, easeInOutCubic(t / 2.15));
  }
  if (t < 4.1) {
    return lerp(58.0, 12.0, smootherstep(2.15, 4.1, t));
  }
  return lerp(12.0, 4.5, smootherstep(4.1, 8.6, t));
}

const DIST_SAMPLES = 440;
const DIST_MAX_T = 8.8;
const DIST_LUT = new Float32Array(DIST_SAMPLES + 1);
(() => {
  let acc = 0;
  const dt = DIST_MAX_T / DIST_SAMPLES;
  DIST_LUT[0] = 0;
  for (let i = 1; i <= DIST_SAMPLES; i++) {
    const t0 = (i - 1) * dt;
    const t1 = i * dt;
    const tm = (t0 + t1) * 0.5;
    acc += (dt / 6) * (computeHighwaySpeed(t0) + 4 * computeHighwaySpeed(tm) + computeHighwaySpeed(t1));
    DIST_LUT[i] = acc;
  }
})();

export function computeHighwayDistance(t) {
  if (t <= 0) return 0;
  if (t >= DIST_MAX_T) return DIST_LUT[DIST_SAMPLES];
  const f = (t / DIST_MAX_T) * DIST_SAMPLES;
  const idx = Math.floor(f);
  const frac = f - idx;
  return lerp(DIST_LUT[idx], DIST_LUT[Math.min(DIST_SAMPLES, idx + 1)], frac);
}

/**
 * Exact horizontal brand lockup metrics mirroring DashboardNavigation.jsx
 * (`SpeedTwinLogo` 28x22 + `gap-2.5` (10px) + `19px Manrope Bold`),
 * scaled +20% larger (~64px desktop wordmark) while preserving identical navbar aspect ratio
 * so the 1.2s FLIP flight shrinks 1:1 into the real navbar logo.
 */
export function getHorizontalBrandMetrics(viewportWidth) {
  const vw = Math.max(320, viewportWidth || 1440);
  // +20% wordmark scale (~64px on 1440px desktop, cleanly responsive down to mobile)
  const scale = Math.min(3.38, Math.max(1.75, (vw * 0.0445) / 19));
  return {
    scale,
    wordmarkPx: 19 * scale,
    logoWidthPx: 28 * scale,
    logoHeightPx: 22 * scale,
    gapPx: 10 * scale,
    taglinePx: Math.min(16.5, Math.max(12.5, vw * 0.0114)),
  };
}
