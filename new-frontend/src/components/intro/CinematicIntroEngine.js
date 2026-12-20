import * as THREE from 'three';
import {
  INTRO_TIMING,
  CORRIDOR_WORLD_LENGTH,
  clamp01,
  lerp,
  smoothstep,
  smootherstep,
  easeInOutCubic,
  highwayX,
  highwayY,
  highwayDX,
  highwayDY,
  highwayCurvature,
  computeHighwayDistance,
  computeHighwaySpeed,
} from './introTimeline.js';
import { createIntroAsphaltTextures } from './introTextures.js';

// Module-scope reusable math helpers (zero per-frame GC allocation)
const _vA = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vCamPos = new THREE.Vector3();
const _vLookTarget = new THREE.Vector3();
const _vForward = new THREE.Vector3();
const _vLightAim = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function isSoftwareWebGLContext(gl) {
  try {
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Builds the continuous, uninterrupted curved NH-332 highway deck geometry.
 * UV.x = lateral [0..1] across 13.6m carriageway + paved shoulders; UV.y = linear distance s (meters).
 */
function buildHighwayGeometry() {
  const zStart = 24;
  const zEnd = -(CORRIDOR_WORLD_LENGTH + 40);
  const lengthSegs = 280;
  const widthSegs = 18;
  const halfWidth = 6.8;

  const vertCount = (lengthSegs + 1) * (widthSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  let ptr = 0;
  let uvPtr = 0;

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const z = lerp(zStart, zEnd, t);
    const cx = highwayX(z);
    const cy = highwayY(z);
    const dx = highwayDX(z);
    const len = Math.hypot(1, dx);
    const rx = 1 / len;
    const rz = dx / len;
    const s = -z;

    for (let j = 0; j <= widthSegs; j++) {
      const u = j / widthSegs;
      const lat = (u - 0.5) * 2 * halfWidth;
      const crown = -0.028 * Math.pow((u - 0.5) * 2, 2);

      positions[ptr] = cx + rx * lat;
      positions[ptr + 1] = cy + crown;
      positions[ptr + 2] = z + rz * lat;

      normals[ptr] = 0;
      normals[ptr + 1] = 1;
      normals[ptr + 2] = 0;
      ptr += 3;

      uvs[uvPtr] = u;
      uvs[uvPtr + 1] = s;
      uvPtr += 2;
    }
  }

  const row = widthSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < widthSegs; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = (i + 1) * row + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds sleek continuous low-profile roadside steel guardrails along both shoulders (±5.45m)
 * for unmistakable highway architecture, perspective depth, and roadside speed parallax in Scene 1.
 */
function buildGuardrailsGeometry() {
  const zStart = 16;
  const zEnd = -(CORRIDOR_WORLD_LENGTH - 20);
  const segs = 220;
  const railHeightBottom = 0.44;
  const railHeightTop = 0.68;

  const positions = [];
  const uvs = [];
  const indices = [];
  let vOffset = 0;

  for (const side of [-1, 1]) {
    const lat = side * 5.45;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const z = lerp(zStart, zEnd, t);
      const cx = highwayX(z);
      const cy = highwayY(z);
      const dx = highwayDX(z);
      const len = Math.hypot(1, dx);
      const rx = 1 / len;
      const rz = dx / len;
      const wx = cx + rx * lat;
      const wz = z + rz * lat;
      const s = -z;

      positions.push(wx, cy + railHeightBottom, wz);
      positions.push(wx, cy + railHeightTop, wz);
      uvs.push(0, s);
      uvs.push(1, s);
    }

    for (let i = 0; i < segs; i++) {
      const a = vOffset + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
    vOffset += (segs + 1) * 2;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

/**
 * Builds the continuous surrounding rural terrain plane.
 * Dual-tier topographic contour rings are evaluated analytically per-pixel in the fragment shader
 * with fwidth() anti-aliasing so they are silky-smooth cartographic curves (never jagged or cracked).
 */
function buildTerrainGeometry() {
  const zStart = 90;
  const zEnd = -(CORRIDOR_WORLD_LENGTH + 180);
  const lengthSegs = 120;
  const widthSegs = 48;
  const halfSpan = 380;

  const vertCount = (lengthSegs + 1) * (widthSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  let ptr = 0;
  let uvPtr = 0;

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const z = lerp(zStart, zEnd, t);
    const cx = highwayX(z);
    const cy = highwayY(z);
    const s = -z;

    for (let j = 0; j <= widthSegs; j++) {
      const u = j / widthSegs;
      const signed = (u - 0.5) * 2;
      const lat = Math.sign(signed) * Math.pow(Math.abs(signed), 1.45) * halfSpan;
      const wx = cx + lat;
      const absLat = Math.abs(lat);

      // Gentle authentic horizon ridge silhouettes far from the highway
      const ridgeBlend = smoothstep(28.0, 175.0, absLat);
      const ridgeY =
        (Math.sin(wx * 0.011 + s * 0.008) * 6.5 +
          Math.cos(wx * 0.023 - s * 0.014) * 3.2) *
        ridgeBlend;

      positions[ptr] = wx;
      positions[ptr + 1] = cy - 0.22 + ridgeY;
      positions[ptr + 2] = z;
      ptr += 3;

      uvs[uvPtr] = lat;
      uvs[uvPtr + 1] = s;
      uvPtr += 2;
    }
  }

  const row = widthSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < widthSegs; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = (i + 1) * row + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds smooth, softly anti-aliased curved secondary & collector road ribbons branching off NH-332
 * plus subtle rural connector arcs for richer aerial geographical detail (zero jagged 1px lines or cracks).
 */
function buildSmoothFeederRibbonsGeometry() {
  const positions = [];
  const uvs = [];
  const indices = [];
  let vOffset = 0;

  const feeders = [
    { s0: 42, side: -1, dirZ: -0.36, len: 210, arc: 24, width: 1.45 },
    { s0: 76, side: 1, dirZ: -0.22, len: 235, arc: -28, width: 1.7 },
    { s0: 112, side: -1, dirZ: 0.16, len: 225, arc: 20, width: 1.55 },
    { s0: 146, side: 1, dirZ: -0.42, len: 240, arc: 26, width: 1.85 },
    { s0: 184, side: -1, dirZ: -0.18, len: 230, arc: -22, width: 1.6 },
    { s0: 218, side: 1, dirZ: 0.24, len: 245, arc: 18, width: 1.65 },
    { s0: 254, side: -1, dirZ: -0.34, len: 220, arc: -18, width: 1.5 },
    { s0: 290, side: 1, dirZ: -0.12, len: 235, arc: 28, width: 1.75 },
    { s0: 328, side: -1, dirZ: 0.22, len: 215, arc: 16, width: 1.45 },
    { s0: 364, side: 1, dirZ: -0.28, len: 225, arc: -22, width: 1.55 },
  ];

  const steps = 32;
  const appendRibbon = (pts, halfWidth) => {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;

      positions.push(p.x - nx * halfWidth, p.y, p.z - nz * halfWidth);
      positions.push(p.x + nx * halfWidth, p.y, p.z + nz * halfWidth);
      uvs.push(0, p.u);
      uvs.push(1, p.u);
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const a = vOffset + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
    vOffset += pts.length * 2;
  };

  for (const f of feeders) {
    const z0 = -f.s0;
    const x0 = highwayX(z0);
    const y0 = highwayY(z0) + 0.16;

    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const dist = 5.4 + u * f.len;
      const wx = x0 + f.side * dist;
      const wz = z0 + dist * f.dirZ + Math.sin(u * Math.PI) * f.arc;
      pts.push({ x: wx, y: y0, z: wz, u });
    }
    appendRibbon(pts, f.width);
  }

  // Subtle parallel rural district bypass roads for authentic cartographic road density
  const collectors = [
    { side: -1, offset: 78, sStart: 40, sEnd: 350, sway: 24, width: 1.25 },
    { side: 1, offset: 92, sStart: 60, sEnd: 370, sway: -28, width: 1.3 },
    { side: 1, offset: 158, sStart: 85, sEnd: 340, sway: 20, width: 1.15 },
  ];
  for (const col of collectors) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const s = lerp(col.sStart, col.sEnd, u);
      const z = -s;
      const wx = highwayX(z) + col.side * (col.offset + Math.sin(u * Math.PI * 1.4) * col.sway);
      const wy = highwayY(z) + 0.14;
      pts.push({ x: wx, y: wy, z, u });
    }
    appendRibbon(pts, col.width);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

/**
 * Builds the continuous, unbroken aerial NH-332 risk-classified highway ribbon (Scene 2–3).
 * Smoothly overlays the connected NH-332 corridor with crisp cartographic casing and
 * SpeedTwin's exact mint, amber, and coral risk bands.
 */
function buildConnectedAerialCorridorGeometry() {
  const zStart = 12;
  const zEnd = -(CORRIDOR_WORLD_LENGTH + 20);
  const segs = 260;
  const halfWidth = 5.0;

  const positions = new Float32Array((segs + 1) * 2 * 3);
  const uvs = new Float32Array((segs + 1) * 2 * 2);
  const indices = [];

  let p = 0;
  let u = 0;
  for (let i = 0; i <= segs; i++) {
    const frac = i / segs;
    const z = lerp(zStart, zEnd, frac);
    const cx = highwayX(z);
    const cy = highwayY(z) + 0.24;
    const dx = highwayDX(z);
    const len = Math.hypot(1, dx);
    const rx = 1 / len;
    const rz = dx / len;
    const s = -z;

    positions[p++] = cx - rx * halfWidth;
    positions[p++] = cy;
    positions[p++] = z - rz * halfWidth;

    positions[p++] = cx + rx * halfWidth;
    positions[p++] = cy;
    positions[p++] = z + rz * halfWidth;

    uvs[u++] = 0;
    uvs[u++] = s;
    uvs[u++] = 1;
    uvs[u++] = s;
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b);
    indices.push(b, c, d);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

/**
 * Sky Dome Shader:
 * Deep midnight-teal night sky with restrained atmospheric horizon separation
 * so the dark charcoal highway silhouette and lane markings dominate the lower frame.
 */
function createSkyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAerialMix: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAerialMix;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 zenith = vec3(0.014, 0.015, 0.017);
        vec3 horizon = vec3(0.045, 0.048, 0.054);
        vec3 warmTrace = vec3(0.068, 0.070, 0.072) * exp(-pow((vDir.y - 0.02) / 0.055, 2.0)) * 0.34;

        vec3 sky = mix(horizon, zenith, pow(h, 0.44)) + warmTrace;
        vec3 aerialBg = vec3(0.018, 0.019, 0.021);
        gl_FragColor = vec4(mix(sky, aerialBg, uAerialMix), 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

/**
 * Visually Dominant Charcoal Highway Asphalt Shader:
 * - Clearly distinguishable neutral charcoal asphalt contrasted cleanly against dark midnight-teal terrain
 * - Crisp high-contrast white dashed centerline, continuous white edge lines & amber cat's-eye studs
 * - Realistic twin headlights casting a natural cool-white forward illumination pool across textured asphalt
 * - Smooth crossfade into dark geospatial corridor bed during Scene 2 aerial rise
 */
function createHighwayMaterial(asphaltTextures) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAlbedoMap: { value: asphaltTextures.albedoMap },
      uRoughnessMap: { value: asphaltTextures.roughnessMap },
      uBumpMap: { value: asphaltTextures.bumpMap },
      uHeadlightPower: { value: 1.0 },
      uLeftLightPos: { value: new THREE.Vector3(-0.88, 0.88, 0) },
      uRightLightPos: { value: new THREE.Vector3(0.88, 0.88, 0) },
      uLightDir: { value: new THREE.Vector3(0, -0.048, -1) },
      uTravelLightS: { value: 24.0 },
      uAerialMix: { value: 0.0 },
      uCamS: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAlbedoMap;
      uniform sampler2D uRoughnessMap;
      uniform sampler2D uBumpMap;
      uniform float uHeadlightPower;
      uniform vec3 uLeftLightPos;
      uniform vec3 uRightLightPos;
      uniform vec3 uLightDir;
      uniform float uTravelLightS;
      uniform float uAerialMix;
      uniform float uCamS;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;

      vec3 evalHeadlight(
        vec3 lightPos,
        vec3 lightDir,
        vec3 worldPos,
        vec3 N,
        vec3 V,
        vec3 albedo,
        float roughness,
        float retro
      ) {
        vec3 toFrag = worldPos - lightPos;
        float dist = length(toFrag);
        vec3 L = normalize(-toFrag);
        vec3 fwd = normalize(lightDir);

        float cosTheta = dot(normalize(toFrag), fwd);
        float wide = smoothstep(0.68, 0.95, cosTheta);
        float core = smoothstep(0.90, 0.99, cosTheta);
        float beam = wide * 0.72 + core * 0.95;

        // Realistic long-reach highway beam illuminating 4m to 95m ahead
        float atten = 1.0 / (1.0 + 0.00072 * dist * dist + 0.0125 * dist);
        float nearFade = smoothstep(0.5, 3.0, dist);
        float intensity = beam * atten * nearFade;

        // Physically plausible road grazing diffuse wrap so asphalt texture reads crisply at distance
        float NdotL = max(dot(N, L), 0.0);
        float roadWrap = pow(NdotL, 0.68) * 1.45 + 0.14;
        vec3 diffuse = albedo * roadWrap * (1.85 + retro * 4.2);

        vec3 H = normalize(L + V);
        float NdotH = max(dot(N, H), 0.0);
        float gloss = 1.0 - roughness;
        float specPow = mix(14.0, 96.0, gloss * gloss);
        float specStrength = mix(0.08, 0.58, pow(gloss, 1.8));
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float spec = pow(NdotH, specPow) * specStrength * (0.45 + 0.75 * fresnel);

        vec3 beamTint = mix(vec3(0.88, 0.93, 0.97), vec3(1.00, 0.98, 0.94), core);
        return beamTint * intensity * (diffuse + vec3(spec));
      }

      void main() {
        float u = vUv.x;
        float s = vUv.y;
        float lat = (u - 0.5) * 13.6;
        float absLat = abs(lat);

        vec2 texUv = vec2(u * 2.2, s * 0.16);
        vec3 asphaltTex = texture2D(uAlbedoMap, texUv).rgb;
        float roughness = texture2D(uRoughnessMap, texUv).r;
        float bC = texture2D(uBumpMap, texUv * 1.5).r;
        float bX = texture2D(uBumpMap, texUv * 1.5 + vec2(0.004, 0.0)).r;
        float bY = texture2D(uBumpMap, texUv * 1.5 + vec2(0.0, 0.004)).r;

        vec3 N = normalize(vNormalW + vec3((bC - bX) * 0.82, 0.0, (bC - bY) * 0.82));
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Distinct zones: main charcoal carriageway (|lat| <= 4.35), concrete/gravel shoulder (4.35..5.25), dark verge
        float onCarriageway = 1.0 - smoothstep(4.25, 4.48, absLat);
        float onShoulder = smoothstep(4.22, 4.42, absLat) * (1.0 - smoothstep(5.15, 5.45, absLat));
        float onRoadDeck = 1.0 - smoothstep(5.15, 5.55, absLat);

        // True neutral charcoal asphalt contrasted with neutral slate-stone shoulders & dark graphite verge
        vec3 charcoalAlbedo = asphaltTex * 1.15 + vec3(0.040, 0.042, 0.046);
        vec3 shoulderAlbedo = asphaltTex * 0.82 + vec3(0.056, 0.059, 0.064);
        vec3 vergeAlbedo = vec3(0.015, 0.016, 0.018);

        vec3 roadAlbedo = mix(vergeAlbedo, charcoalAlbedo, onCarriageway);
        roadAlbedo = mix(roadAlbedo, shoulderAlbedo, onShoulder * 0.85);
        roughness = mix(0.92, roughness, onRoadDeck);

        // Crisp high-contrast highway markings: dashed centerline + continuous white road edges + amber studs
        float dashPhase = fract(s / 9.2);
        float dashMask = smoothstep(0.0, 0.02, dashPhase) * (1.0 - smoothstep(0.37, 0.39, dashPhase));
        float centerLine = (1.0 - smoothstep(0.075, 0.125, absLat)) * dashMask;
        float edgeLines = 1.0 - smoothstep(0.075, 0.13, abs(absLat - 3.85));

        float studZ = abs(fract(s / 9.2 + 0.30) - 0.5) * 9.2;
        float catEye = exp(-studZ * studZ * 10.0) * exp(-absLat * absLat * 42.0);

        float paintMask = clamp(max(centerLine, edgeLines), 0.0, 1.0);
        vec3 paintColor = vec3(0.95, 0.95, 0.94);
        vec3 surfaceAlbedo = mix(roadAlbedo, paintColor, paintMask * 0.92);
        float surfaceRough = mix(roughness, 0.28, paintMask);

        // Neutral cool moonlight ambient illumination on charcoal asphalt so road dominates from frame 1
        float skyFresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
        vec3 moonAmb = surfaceAlbedo * vec3(0.74, 0.75, 0.77) * (0.72 + 0.55 * (1.0 - surfaceRough) * skyFresnel);
        // Subtle grazing sky sheen across damp asphalt wheel tracks
        moonAmb += vec3(0.068, 0.070, 0.074) * skyFresnel * (1.0 - surfaceRough) * 0.70 * onCarriageway;
        // High-visibility retroreflective lane markings readable well down the curve
        moonAmb += vec3(0.80, 0.81, 0.80) * paintMask * 0.28;
        // Subtle warm-amber centerline road stud glint
        moonAmb += vec3(1.0, 0.71, 0.28) * catEye * 0.65;

        vec3 lit = moonAmb;

        if (uHeadlightPower > 0.001) {
          float retro = paintMask * 1.45 + catEye * 2.4;
          lit += uHeadlightPower * evalHeadlight(
            uLeftLightPos, uLightDir, vWorldPos, N, V, surfaceAlbedo, surfaceRough, retro
          );
          lit += uHeadlightPower * evalHeadlight(
            uRightLightPos, uLightDir, vWorldPos, N, V, surfaceAlbedo, surfaceRough, retro
          );
        }

        // Restrained smooth Electric Lime travelling sheen along the uninterrupted asphalt surface
        float travelDelta = s - uTravelLightS;
        float travelWave = exp(-pow(travelDelta / 24.0, 2.0)) * onCarriageway;
        float glossReflect = 0.35 + 0.65 * (1.0 - surfaceRough);
        lit += vec3(0.42, 0.56, 0.16) * travelWave * glossReflect * 0.18 * (1.0 - uAerialMix * 0.85);

        // Gentle atmospheric distance perspective matching horizon (never obscuring near/mid road)
        float distFromCam = max(0.0, s - uCamS);
        float horizonBlend = 1.0 - exp(-pow(distFromCam * 0.0044, 1.95));
        vec3 horizonCol = mix(vec3(0.042, 0.045, 0.050), vec3(0.018, 0.019, 0.021), uAerialMix);
        vec3 col = mix(lit, horizonCol, clamp(horizonBlend * (1.0 - uAerialMix * 0.72), 0.0, 1.0));

        // Smooth crossfade into dark charcoal cartographic corridor bed in aerial perspective
        vec3 aerialBed = vec3(0.028, 0.030, 0.033) + vec3(0.075, 0.078, 0.082) * edgeLines * 0.24;
        col = mix(col, aerialBed, uAerialMix);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Low-Profile Steel Guardrail Shader (Scene 1 roadside parallax & architectural edge definition).
 */
function createGuardrailMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCamPos: { value: new THREE.Vector3() },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCamPos;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        if (uOpacity < 0.005) discard;
        float dist = length(vWorldPos - uCamPos);
        // Subtle corrugated W-beam highlight + distance falloff
        float ridge = 0.72 + 0.28 * sin(vUv.x * 9.42);
        float postBand = 1.0 - smoothstep(0.0, 0.07, abs(fract(vUv.y / 6.5) - 0.5));
        float lit = 1.0 / (0.45 + dist * 0.024);
        vec3 metal = vec3(0.28, 0.29, 0.31) * ridge * (0.38 + lit * 0.95);
        metal += vec3(0.22, 0.23, 0.25) * postBand * lit * 0.5;
        float distFade = 1.0 - smoothstep(90.0, 185.0, dist);
        gl_FragColor = vec4(metal, uOpacity * distFade * 0.88);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
  });
}

/**
 * Connected Aerial NH-332 Digital Intelligence Corridor Shader (Scenes 2–3):
 * - Stays 100% connected, smooth, and uninterrupted (zero cracks, zero splitting, zero harsh bloom)
 * - Crisp dark-navy cartographic casing + SpeedTwin risk palette (#35E5AA mint, #FFB547 amber, #FF4D61 coral)
 * - Smoothly dims across the central text band during Scene 3 (uCenterClear) so no road passes through the text
 */
function createConnectedAerialCorridorMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0.0 },
      uRevealS: { value: -40.0 },
      uTravelS: { value: 40.0 },
      uRiskMix: { value: 0.0 },
      uCenterClear: { value: 0.0 },
      uSoften: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 vClipPos;
      void main() {
        vUv = uv;
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vClipPos = clipPos;
        gl_Position = clipPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uRevealS;
      uniform float uTravelS;
      uniform float uRiskMix;
      uniform float uCenterClear;
      uniform float uSoften;
      varying vec2 vUv;
      varying vec4 vClipPos;

      void main() {
        if (uOpacity < 0.002) discard;

        float u = vUv.x;
        float s = vUv.y;
        float normS = clamp(s / 420.0, 0.0, 1.0);
        float cDist = abs(u - 0.5) * 2.0;

        // Crisp highway core + subtle dark cartographic casing + velvety halo
        // Widens smoothly in-shader during Scene 3 optical softening (zero CSS blur readback)
        float softSpread = uSoften * 0.28;
        float core = 1.0 - smoothstep(0.13 - uSoften * 0.08, 0.30 + softSpread, cDist);
        float casing = smoothstep(0.24, 0.34, cDist) * (1.0 - smoothstep(0.42, 0.52, cDist)) * (1.0 - uSoften * 0.7);
        float halo = exp(-cDist * cDist * mix(5.2, 2.4, uSoften)) * mix(0.34, 0.42, uSoften);

        float revealed = smoothstep(-28.0, 26.0, uRevealS - s);

        // Exact SpeedTwin road safety semantic classification colors + restrained Electric Lime scan reveal
        vec3 colLime    = vec3(0.761, 0.969, 0.357); // #C2F75B
        vec3 colMonitor = vec3(0.196, 0.824, 0.588); // #32D296
        vec3 colAmber   = vec3(1.000, 0.710, 0.278); // #FFB547
        vec3 colCoral   = vec3(1.000, 0.322, 0.404); // #FF5267

        float coral1 = smoothstep(0.18, 0.22, normS) * (1.0 - smoothstep(0.30, 0.34, normS));
        float amber1 = smoothstep(0.38, 0.42, normS) * (1.0 - smoothstep(0.54, 0.58, normS));
        float coral2 = smoothstep(0.60, 0.64, normS) * (1.0 - smoothstep(0.72, 0.76, normS));
        float amber2 = smoothstep(0.76, 0.80, normS) * (1.0 - smoothstep(0.87, 0.91, normS));

        vec3 riskCol = colMonitor;
        riskCol = mix(riskCol, colAmber, clamp(amber1 + amber2, 0.0, 1.0));
        riskCol = mix(riskCol, colCoral, clamp(coral1 + coral2, 0.0, 1.0));

        vec3 baseCol = mix(colLime, riskCol, uRiskMix);

        // Single smooth Electric Lime travelling illumination glide along the connected corridor
        float glide = exp(-pow((s - uTravelS) / 34.0, 2.0));
        vec3 shaded = baseCol * (0.84 + 0.26 * glide) + vec3(0.24, 0.34, 0.10) * glide * core;
        vec3 casingCol = vec3(0.016, 0.017, 0.019);
        vec3 finalCol = mix(shaded, casingCol, casing * 0.55 * (1.0 - core));

        // Screen-space center clearance mask during Scene 3 so NO visible road passes behind centered text
        vec2 ndc = vClipPos.xy / max(vClipPos.w, 0.0001);
        float centerEllip = length(vec2(ndc.x * 1.15, ndc.y * 2.55));
        float centerMask = mix(1.0, smoothstep(0.58, 1.28, centerEllip), uCenterClear);

        float endTaper = smoothstep(-10.0, 16.0, s) * (1.0 - smoothstep(400.0, 435.0, s));
        float alpha = (core * 0.94 + casing * 0.48 + halo) * endTaper * uOpacity * (0.24 + 0.76 * revealed) * centerMask;
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Smooth Anti-Aliased Secondary Rural Feeder Road Ribbon Shader (Scenes 2–3):
 * Clean soft slate-teal curved strips matching dark MapLibre styling, also cleared from text band in Scene 3.
 */
function createFeederRibbonsMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0.0 },
      uCenterClear: { value: 0.0 },
      uSoften: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 vClipPos;
      void main() {
        vUv = uv;
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vClipPos = clipPos;
        gl_Position = clipPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uCenterClear;
      uniform float uSoften;
      varying vec2 vUv;
      varying vec4 vClipPos;
      void main() {
        if (uOpacity < 0.002) discard;
        float across = abs(vUv.x - 0.5) * 2.0;
        float softStrip = 1.0 - smoothstep(0.20 - uSoften * 0.16, 0.92 + uSoften * 0.06, across);
        float lengthFade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));

        vec2 ndc = vClipPos.xy / max(vClipPos.w, 0.0001);
        float centerEllip = length(vec2(ndc.x * 1.12, ndc.y * 2.45));
        float centerMask = mix(1.0, smoothstep(0.54, 1.24, centerEllip), uCenterClear);

        float alpha = softStrip * lengthFade * uOpacity * mix(0.44, 0.30, uSoften) * centerMask;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(vec3(0.36, 0.38, 0.41), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Surrounding Midnight-Teal Landscape & Dual-Tier Analytical Topographic Contours Shader:
 * - Deep darker midnight-teal terrain in Scene 1 so the charcoal highway pops unmistakably
 * - Rich dual-tier fwidth() anti-aliased cartographic contour isolines + soft terrain relief in Scenes 2–3
 */
function createTerrainMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAerialMix: { value: 0.0 },
      uContourAlpha: { value: 0.0 },
      uCamS: { value: 0.0 },
      uSoften: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAerialMix;
      uniform float uContourAlpha;
      uniform float uCamS;
      uniform float uSoften;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float topoField(vec2 p) {
        float h = 0.0;
        h += sin(p.x * 0.013 + p.y * 0.0085) * 1.45;
        h += cos(p.x * 0.0075 - p.y * 0.0145 + 0.8) * 1.15;
        h += sin(p.x * 0.022 - p.y * 0.017) * 0.58;
        h += cos((p.x + p.y) * 0.0055) * 0.95;
        return h;
      }

      void main() {
        float lat = vUv.x;
        float s = vUv.y;
        float absLat = abs(lat);

        // Deep neutral charcoal terrain in Scene 1 for crisp figure-ground contrast with asphalt highway
        vec3 groundDark = vec3(0.012, 0.013, 0.015);
        vec3 aerialCharcoal = vec3(0.018, 0.019, 0.021);
        vec3 base = mix(groundDark, aerialCharcoal, uAerialMix);

        // Subtle cartographic relief shading (valleys vs ridges) in aerial view
        float rawElev = topoField(vWorldPos.xz);
        float reliefShade = smoothstep(-2.4, 2.4, rawElev);
        base += vec3(0.014, 0.015, 0.017) * reliefShade * uAerialMix;

        // Subtle dark embankment transition right beside highway shoulder
        float shoulderShadow = exp(-pow((absLat - 6.6) / 6.5, 2.0)) * (1.0 - uAerialMix);
        base *= (1.0 - shoulderShadow * 0.25);

        // Dual-tier per-pixel anti-aliased cartographic contour isolines (softens smoothly in Scene 3)
        if (uContourAlpha > 0.002) {
          float softExpand = uSoften * 2.2;
          float elevMinor = rawElev * 2.4;
          float fwMinor = max(fwidth(elevMinor), 0.001);
          float dMinor = abs(fract(elevMinor - 0.5) - 0.5) / fwMinor;
          float contourMinor = 1.0 - smoothstep(0.65, 1.75 + softExpand, dMinor);

          float elevMajor = rawElev * 0.8;
          float fwMajor = max(fwidth(elevMajor), 0.001);
          float dMajor = abs(fract(elevMajor - 0.5) - 0.5) / fwMajor;
          float contourMajor = 1.0 - smoothstep(0.65, 1.85 + softExpand, dMajor);

          float radialMask = smoothstep(8.0, 20.0, absLat) * (1.0 - smoothstep(170.0, 340.0, absLat));
          float softDim = mix(1.0, 0.58, uSoften);
          base += vec3(0.24, 0.25, 0.27) * contourMinor * radialMask * uContourAlpha * 0.22 * softDim;
          base += vec3(0.34, 0.36, 0.39) * contourMajor * radialMask * uContourAlpha * 0.28 * softDim;
        }

        // Smooth atmospheric horizon blend matching sky dome
        float distFromCam = max(0.0, s - uCamS);
        float horizonBlend = 1.0 - exp(-pow(distFromCam * 0.0046, 1.9));
        vec3 horizonCol = mix(vec3(0.042, 0.045, 0.050), vec3(0.018, 0.019, 0.021), uAerialMix);
        vec3 col = mix(base, horizonCol, clamp(horizonBlend * (1.0 - uAerialMix * 0.68), 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createSoftLightDotTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.28, 'rgba(255, 245, 228, 0.55)');
  g.addColorStop(0.65, 'rgba(210, 214, 218, 0.12)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class CinematicIntroEngine {
  constructor(container, { startTimeMs, onProgress, onComplete, onContextLost } = {}) {
    this.container = container;
    this.onProgress = onProgress;
    this.onComplete = onComplete;
    this.onContextLost = onContextLost;
    this.disposed = false;
    this.frameId = 0;
    this.resizeRafId = 0;
    this.startTimeMs = typeof startTimeMs === 'number' ? startTimeMs : performance.now();
    this.lastT = clamp01((performance.now() - this.startTimeMs) / INTRO_TIMING.TOTAL_MS) * INTRO_TIMING.TOTAL_SEC;
    this.completedFired = false;
    this.disposables = [];

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    this.width = width;
    this.height = height;

    // Single direct WebGLRenderer (no throwaway probe context churn; DPR capped <= 1.5 for GPU headroom alongside MapLibre)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.isSoftwareGl = isSoftwareWebGLContext(this.renderer.getContext());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this._onWebGLContextLost = (e) => {
      e.preventDefault();
      this.onContextLost?.();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this._onWebGLContextLost, false);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#141517');

    // Vehicle eye-level perspective camera
    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.2, 950);
    this.scene.add(this.camera);

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.asphaltTextures = createIntroAsphaltTextures(maxAniso);
    this.lightDotTex = createSoftLightDotTexture();
    this.disposables.push(
      this.asphaltTextures.albedoMap,
      this.asphaltTextures.roughnessMap,
      this.asphaltTextures.bumpMap,
      this.lightDotTex
    );

    this.buildSky();
    this.buildHighway();
    this.buildGuardrails();
    this.buildTerrain();
    this.buildRoadsideReflectors();
    this.buildDistantHorizonLights();
    this.buildAerialGeospatialLayer();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => {
      if (this.resizeRafId) window.cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = window.requestAnimationFrame(() => {
        this.resizeRafId = 0;
        this.handleResize();
      });
    });
    this.resizeObserver.observe(this.container);

    // Render synchronously at current master clock time (zero blank startup frame)
    this.renderFrameAt(this.lastT, true);
    this.scheduleNextFrame();
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(720, 28, 16);
    this.skyMat = createSkyMaterial();
    this.skyMesh = new THREE.Mesh(geo, this.skyMat);
    this.scene.add(this.skyMesh);
    this.disposables.push(geo, this.skyMat);
  }

  buildHighway() {
    const geo = buildHighwayGeometry();
    this.highwayMat = createHighwayMaterial(this.asphaltTextures);
    this.highwayMesh = new THREE.Mesh(geo, this.highwayMat);
    this.highwayMesh.frustumCulled = false;
    this.scene.add(this.highwayMesh);
    this.disposables.push(geo, this.highwayMat);
  }

  buildGuardrails() {
    const geo = buildGuardrailsGeometry();
    this.guardrailMat = createGuardrailMaterial();
    this.guardrailMesh = new THREE.Mesh(geo, this.guardrailMat);
    this.guardrailMesh.frustumCulled = false;
    this.scene.add(this.guardrailMesh);
    this.disposables.push(geo, this.guardrailMat);
  }

  buildTerrain() {
    const geo = buildTerrainGeometry();
    this.terrainMat = createTerrainMaterial();
    this.terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    this.terrainMesh.frustumCulled = false;
    this.scene.add(this.terrainMesh);
    this.disposables.push(geo, this.terrainMat);
  }

  buildRoadsideReflectors() {
    // Crisp roadside safety delineator posts spaced every 13m for convincing forward parallax
    const postGeo = new THREE.BoxGeometry(0.10, 0.96, 0.055);
    postGeo.translate(0, 0.48, 0);
    this.postMat = new THREE.MeshBasicMaterial({
      color: '#2B2C2F',
      transparent: true,
      opacity: 1.0,
    });

    const tabGeo = new THREE.BoxGeometry(0.14, 0.21, 0.065);
    tabGeo.translate(0, 0.80, 0);
    this.reflectorMat = new THREE.ShaderMaterial({
      uniforms: {
        uCamPos: { value: new THREE.Vector3() },
        uOpacity: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vInstCol;
        void main() {
          #ifdef USE_INSTANCING_COLOR
            vInstCol = instanceColor;
          #else
            vInstCol = vec3(1.0);
          #endif
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCamPos;
        uniform float uOpacity;
        varying vec3 vWorldPos;
        varying vec3 vInstCol;
        void main() {
          float dist = length(vWorldPos - uCamPos);
          float retro = smoothstep(160.0, 10.0, dist) * (1.0 / (0.18 + dist * 0.018));
          vec3 col = vInstCol * (0.42 + retro * 1.45);
          gl_FragColor = vec4(col, uOpacity);
        }
      `,
      transparent: true,
    });

    const spacing = 13;
    const zStart = 12;
    const zEnd = -CORRIDOR_WORLD_LENGTH;
    const pairs = Math.floor((zStart - zEnd) / spacing);
    const totalCount = pairs * 2;

    this.delineatorPosts = new THREE.InstancedMesh(postGeo, this.postMat, totalCount);
    this.delineatorTabs = new THREE.InstancedMesh(tabGeo, this.reflectorMat, totalCount);
    this.delineatorPosts.frustumCulled = false;
    this.delineatorTabs.frustumCulled = false;

    let idx = 0;
    for (let i = 0; i < pairs; i++) {
      const z = zStart - i * spacing;
      const cx = highwayX(z);
      const cy = highwayY(z);
      const dx = highwayDX(z);
      const yaw = Math.atan2(-dx, 1);
      const len = Math.hypot(1, dx);
      const rx = 1 / len;
      const rz = dx / len;

      for (const side of [-1, 1]) {
        const lat = side * 4.88;
        _vA.set(cx + rx * lat, cy - 0.04, z + rz * lat);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        _mat4.compose(_vA, _quat, _scale);

        this.delineatorPosts.setMatrixAt(idx, _mat4);
        this.delineatorTabs.setMatrixAt(idx, _mat4);

        _color.set(side > 0 ? '#FFB547' : '#F5F5F3');
        this.delineatorTabs.setColorAt(idx, _color);
        idx++;
      }
    }
    this.delineatorPosts.instanceMatrix.needsUpdate = true;
    this.delineatorTabs.instanceMatrix.needsUpdate = true;
    if (this.delineatorTabs.instanceColor) {
      this.delineatorTabs.instanceColor.needsUpdate = true;
    }

    this.scene.add(this.delineatorPosts, this.delineatorTabs);
    this.disposables.push(postGeo, tabGeo, this.postMat, this.reflectorMat);
  }

  buildDistantHorizonLights() {
    const count = 24;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    let seed = 4099;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const s = 68 + (i / count) * 330;
      const z = -s;
      const side = i % 2 === 0 ? -1 : 1;
      const offset = 32 + rand() * 145;
      positions[i * 3] = highwayX(z) + side * offset;
      positions[i * 3 + 1] = highwayY(z) + 2.4 + rand() * 5.2;
      positions[i * 3 + 2] = z;

      if (rand() > 0.42) {
        colors[i * 3] = 1.0;
        colors[i * 3 + 1] = 0.78;
        colors[i * 3 + 2] = 0.48;
      } else {
        colors[i * 3] = 0.86;
        colors[i * 3 + 1] = 0.88;
        colors[i * 3 + 2] = 0.90;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.horizonLightsMat = new THREE.PointsMaterial({
      size: 6.0,
      map: this.lightDotTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    this.horizonLights = new THREE.Points(geo, this.horizonLightsMat);
    this.horizonLights.frustumCulled = false;
    this.scene.add(this.horizonLights);
    this.disposables.push(geo, this.horizonLightsMat);
  }

  buildAerialGeospatialLayer() {
    const feederGeo = buildSmoothFeederRibbonsGeometry();
    this.feederMat = createFeederRibbonsMaterial();
    this.feederMesh = new THREE.Mesh(feederGeo, this.feederMat);
    this.feederMesh.frustumCulled = false;
    this.feederMesh.renderOrder = 4;
    this.scene.add(this.feederMesh);
    this.disposables.push(feederGeo, this.feederMat);

    const corridorGeo = buildConnectedAerialCorridorGeometry();
    this.aerialCorridorMat = createConnectedAerialCorridorMaterial();
    this.aerialCorridorMesh = new THREE.Mesh(corridorGeo, this.aerialCorridorMat);
    this.aerialCorridorMesh.frustumCulled = false;
    this.aerialCorridorMesh.renderOrder = 6;
    this.scene.add(this.aerialCorridorMesh);
    this.disposables.push(corridorGeo, this.aerialCorridorMat);
  }

  handleResize() {
    if (this.disposed || !this.container) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    if (width === this.width && height === this.height) return;

    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    // Immediately redraw current frame after buffer resize so zero blank frames appear
    this.renderFrameAt(this.lastT, false);
  }

  renderFrameAt(t, emitProgress = true) {
    if (this.disposed) return;
    this.lastT = t;

    // --- 1. CONTINUOUS 8.6-SECOND SCENE PROGRESSION ---
    // Scene 1 (0.00–2.15s): Dominant charcoal highway at vehicle eye level
    const headlightPower = 1.0 - smootherstep(2.25, 3.45, t);
    const speedMps = computeHighwaySpeed(t);
    const speedNorm = clamp01((speedMps - 22) / 36);

    // Scene 2 (2.15–4.10s): Smooth continuous camera lift into rich aerial cartography
    const aerialLift = smootherstep(2.0, 4.15, t);
    const aerialMix = smootherstep(2.35, 3.75, t);
    const contourAlpha = smootherstep(2.45, 3.85, t);

    // Connected NH-332 risk illumination progressively sweeps forward along the corridor
    const revealProgress = easeInOutCubic(clamp01((t - 2.25) / 1.85));
    const revealS = lerp(0.0, CORRIDOR_WORLD_LENGTH + 35.0, revealProgress);
    const riskMix = smootherstep(2.75, 3.95, t);

    // Scene 3 overlapping crossfade (3.92–4.92s): gently clear center text band & soften in-shader
    // while peripheral aerial road remains smoothly visible as the logo begins revealing at 4.22s
    const centerClear = smootherstep(4.02, 4.92, t);
    const soften = smootherstep(3.92, 4.82, t);
    const brandStageDim = lerp(1.0, 0.78, centerClear);

    const camS = computeHighwayDistance(t);
    const travelLightS = camS + 28.0 + Math.sin(t * 1.1) * 16.0 + revealProgress * 110.0;

    // --- 2. CONTINUOUS SINGLE-SHOT CAMERA CHOREOGRAPHY ---
    const camZ = -camS;
    const roadX = highwayX(camZ);
    const roadY = highwayY(camZ);
    const dx = highwayDX(camZ);
    const dy = highwayDY(camZ);
    const curv = highwayCurvature(camZ);

    // True vehicle driver eye level (~1.48m -> 1.62m) so the entire highway carriageway dominates Scene 1
    const groundHeight = lerp(1.48, 1.62, smootherstep(0.0, 2.15, t));

    // Aerial framing: gracefully drifts forward & pans laterally off-center before Scene 3b
    // so the glowing NH-332 road sweeps along the periphery instead of cutting through centered text
    const aerialDriftS = lerp(
      CORRIDOR_WORLD_LENGTH * 0.44,
      CORRIDOR_WORLD_LENGTH * 0.62,
      clamp01((t - 3.6) / 5.0)
    );
    const aerialFocusZ = -aerialDriftS;
    const lateralPan = lerp(0.0, 56.0, smootherstep(3.85, 4.85, t));
    const aerialFocusX = highwayX(aerialFocusZ) + lateralPan;
    const aerialFocusY = highwayY(aerialFocusZ);

    const aerialCamX = aerialFocusX + lerp(12.0, -4.0, clamp01((t - 3.6) / 5.0));
    const aerialCamY = aerialFocusY + lerp(142.0, 168.0, clamp01((t - 3.6) / 5.0));
    const aerialCamZ = aerialFocusZ + 46.0;

    const liftCurve = easeInOutCubic(aerialLift);
    _vCamPos.set(
      lerp(roadX, aerialCamX, liftCurve),
      lerp(roadY + groundHeight, aerialCamY, liftCurve),
      lerp(camZ, aerialCamZ, liftCurve)
    );

    const lookAheadZ = camZ - lerp(26.0, 42.0, speedNorm);
    const groundLookX = highwayX(lookAheadZ);
    const groundLookY = highwayY(lookAheadZ) + 0.52;

    _vLookTarget.set(
      lerp(groundLookX, aerialFocusX, liftCurve),
      lerp(groundLookY, aerialFocusY, liftCurve),
      lerp(lookAheadZ, aerialFocusZ, liftCurve)
    );

    // Subtle cinema FOV breathing (50 deg eye-level -> 55 deg acceleration -> 44 deg aerial)
    const groundFov = lerp(50.0, 55.0, smootherstep(0.35, 2.15, t) * (1.0 - smootherstep(2.15, 3.3, t)));
    const targetFov = lerp(groundFov, 44.0, liftCurve);
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(_vCamPos);
    _vForward.subVectors(_vLookTarget, _vCamPos).normalize();
    _vUp.set(0, 1, 0);
    _mat4.lookAt(_vCamPos, _vLookTarget, _vUp);
    this.camera.quaternion.setFromRotationMatrix(_mat4);

    // Subtle realistic banking into NH-332 curves during Scene 1
    const bankRoll = THREE.MathUtils.clamp(-curv * 64 * speedNorm * (1.0 - aerialLift), -0.032, 0.032);
    if (Math.abs(bankRoll) > 0.0002) {
      _quat.setFromAxisAngle(_vForward, bankRoll);
      this.camera.quaternion.premultiply(_quat);
    }

    // --- 3. UPDATE UNIFORMS ---
    const beamZ = camZ - 0.5;
    const bx = highwayX(beamZ);
    const by = highwayY(beamZ);
    const len = Math.hypot(1, dx);
    const rx = 1 / len;
    const rz = dx / len;
    _vLightAim.set(dx, dy - 0.048, -1).normalize();

    this.skyMat.uniforms.uAerialMix.value = aerialMix;

    this.highwayMat.uniforms.uHeadlightPower.value = headlightPower;
    this.highwayMat.uniforms.uLeftLightPos.value.set(bx - rx * 0.88, by + 0.88, beamZ - rz * 0.88);
    this.highwayMat.uniforms.uRightLightPos.value.set(bx + rx * 0.88, by + 0.88, beamZ + rz * 0.88);
    this.highwayMat.uniforms.uLightDir.value.copy(_vLightAim);
    this.highwayMat.uniforms.uTravelLightS.value = travelLightS;
    this.highwayMat.uniforms.uAerialMix.value = aerialMix;
    this.highwayMat.uniforms.uCamS.value = camS;

    this.terrainMat.uniforms.uAerialMix.value = aerialMix;
    this.terrainMat.uniforms.uContourAlpha.value = contourAlpha;
    this.terrainMat.uniforms.uCamS.value = camS;
    this.terrainMat.uniforms.uSoften.value = soften;

    // Roadside reflectors, guardrails & distant horizon lights fade naturally during Scene 2 lift
    const roadPropsAlpha = 1.0 - smootherstep(2.25, 3.25, t);
    this.delineatorPosts.visible = roadPropsAlpha > 0.01;
    this.delineatorTabs.visible = roadPropsAlpha > 0.01;
    this.guardrailMesh.visible = roadPropsAlpha > 0.01;
    this.horizonLights.visible = roadPropsAlpha > 0.01;
    if (roadPropsAlpha > 0.01) {
      this.postMat.opacity = roadPropsAlpha;
      this.reflectorMat.uniforms.uCamPos.value.copy(_vCamPos);
      this.reflectorMat.uniforms.uOpacity.value = roadPropsAlpha;
      this.guardrailMat.uniforms.uCamPos.value.copy(_vCamPos);
      this.guardrailMat.uniforms.uOpacity.value = roadPropsAlpha;
      this.horizonLightsMat.opacity = roadPropsAlpha * 0.56;
    }

    // Connected NH-332 risk corridor & smooth feeder road network (cleared from center text band in Scene 3)
    const aerialOpacity = smoothstep(2.2, 3.45, t) * brandStageDim;
    this.feederMesh.visible = aerialOpacity > 0.005;
    this.aerialCorridorMesh.visible = aerialOpacity > 0.005;
    if (aerialOpacity > 0.005) {
      this.feederMat.uniforms.uOpacity.value = aerialOpacity;
      this.feederMat.uniforms.uCenterClear.value = centerClear;
      this.feederMat.uniforms.uSoften.value = soften;
      this.aerialCorridorMat.uniforms.uOpacity.value = aerialOpacity;
      this.aerialCorridorMat.uniforms.uRevealS.value = revealS;
      this.aerialCorridorMat.uniforms.uTravelS.value = lerp(40.0, CORRIDOR_WORLD_LENGTH - 30.0, (t * 0.2) % 1.0);
      this.aerialCorridorMat.uniforms.uRiskMix.value = riskMix;
      this.aerialCorridorMat.uniforms.uCenterClear.value = centerClear;
      this.aerialCorridorMat.uniforms.uSoften.value = soften;
    }

    // --- 4. RENDER ---
    this.renderer.render(this.scene, this.camera);
    if (emitProgress) {
      this.onProgress?.(t);
    }
  }

  afterDraw(cb) {
    if (this.disposed) return;
    const gl = this.renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  scheduleNextFrame() {
    if (this.disposed) return;
    const tick = () => {
      if (this.disposed) return;
      const elapsedSec = (performance.now() - this.startTimeMs) / 1000;
      const clampedT = Math.min(INTRO_TIMING.TOTAL_SEC, elapsedSec);

      this.renderFrameAt(clampedT);

      if (elapsedSec >= INTRO_TIMING.TOTAL_SEC) {
        if (!this.completedFired) {
          this.completedFired = true;
          this.onComplete?.();
        }
        return;
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = window.requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = window.requestAnimationFrame(tick);
    }
  }

  stopLoop() {
    if (this.frameId) {
      window.cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
      this.frameId = 0;
    }
    if (this.resizeRafId) {
      window.cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = 0;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    this.stopLoop();
    this.resizeObserver?.disconnect();

    if (this.renderer?.domElement && this._onWebGLContextLost) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this._onWebGLContextLost);
    }

    this.disposables.forEach((item) => {
      try {
        item?.dispose?.();
      } catch {
        // Ignore duplicate disposal
      }
    });
    this.disposables = [];

    if (this.renderer) {
      const domEl = this.renderer.domElement;
      try {
        this.renderer.dispose();
        this.renderer.forceContextLoss();
      } catch {
        // Ignore context cleanup errors
      }
      if (domEl && domEl.parentNode === this.container) {
        this.container.removeChild(domEl);
      }
      this.renderer = null;
    }
  }
}
