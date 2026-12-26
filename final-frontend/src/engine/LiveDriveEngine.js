/**
 * SpeedTwin Photorealistic 3D Driver's-Eye Live Drive Engine (Three.js WebGL)
 *
 * Renders the authentic curved highway extending continuously toward the horizon:
 * - Forward-facing driver's-eye perspective (fixed natural FOV 54°, never auto-zooms!)
 * - Continuous curved asphalt ribbon with high-anisotropy procedural PBR texture
 * - Highly visible semi-transparent full-width coloured road-surface risk overlays
 *   (GREEN / YELLOW / ORANGE / RED) with illuminated side boundaries & transverse
 *   segment gates while keeping asphalt grain and white lane markings clearly visible
 * - Perspective-aligned virtual recommended speed markings directly on upcoming segments
 * - Composite 3D landmarks anchored at exact corridor chainage with projected screen labels
 * - Smooth continuous driving motion (Live GPS synchronized OR realistic Demo Drive)
 * - Software WebGL safe pacing (afterDraw fenceSync) & zero GC in the animation loop
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createAsphaltTextureSet,
  createLiveDriveTexturePool,
  createTerrainTexture,
} from './liveDriveTextures.js';
import {
  buildAllRouteLandmarks,
  buildRoadsideInfrastructure,
} from './liveDriveLandmarks.js';
import { computeAdvanceIntelligence } from './liveDriveRoute.js';
import {
  acquireWebGLSlot,
  getAdaptivePixelRatio,
  getWebGLCapabilities,
  recordWebGLFault,
  registerWebGLCapabilitiesFromContext,
  releaseWebGLSlot,
} from '../utils/webglContextGuard.js';

let liveDriveOwnerSeq = 0;

// Pre-allocated math helpers outside render loop (zero per-frame GC)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _toLandmark = new THREE.Vector3();
const _vehPos = new THREE.Vector3();
const _vehAhead = new THREE.Vector3();

/**
 * Handcrafted composite 3D Champagne Sports Coupe hero vehicle.
 * Uses metallic champagne lacquer, deep-berry tinted cabin glass,
 * strawberry side accent strips, rotating alloy wheels, warm headlamps,
 * reactive crimson brake lights, and a grounded contact shadow plane.
 */
function createChampagneSportsCoupe() {
  const root = new THREE.Group();
  const disposables = [];
  const trackGeo = (g) => {
    disposables.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposables.push(m);
    return m;
  };

  // Materials
  const bodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf1d1a3, // Champagne gold lacquer
      metalness: 0.42,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb83f59, // SpeedTwin raspberry accent stripe
      metalness: 0.25,
      roughness: 0.35,
    })
  );
  const darkChassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x261722, // Deep berry underbody
      metalness: 0.2,
      roughness: 0.72,
    })
  );
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x2a1826,
      metalness: 0.15,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    })
  );
  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b171d,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  const alloyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6cfa8,
      metalness: 0.75,
      roughness: 0.25,
    })
  );
  const headLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff6dc,
      emissive: 0xffe8b5,
      emissiveIntensity: 1.3,
      roughness: 0.15,
    })
  );
  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff3b58,
      emissive: 0xff2b4a,
      emissiveIntensity: 0.65,
      roughness: 0.2,
    })
  );

  // Soft contact shadow canvas texture
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d');
  const grad = sCtx.createRadialGradient(64, 128, 12, 64, 128, 62);
  grad.addColorStop(0, 'rgba(26, 12, 22, 0.56)');
  grad.addColorStop(0.65, 'rgba(26, 12, 22, 0.24)');
  grad.addColorStop(1, 'rgba(26, 12, 22, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 256);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  disposables.push(shadowTex);

  const shadowGeo = trackGeo(new THREE.PlaneGeometry(2.55, 4.95));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.048;
  shadowMesh.renderOrder = 6;
  root.add(shadowMesh);

  // Vehicle body group (pivots gently on suspension pitch/roll)
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // 1. Dark lower diffuser / chassis skirt (+Z is forward)
  const skirtGeo = trackGeo(new THREE.BoxGeometry(1.76, 0.22, 4.18));
  const skirtMesh = new THREE.Mesh(skirtGeo, darkChassisMat);
  skirtMesh.position.set(0, 0.34, 0);
  skirtMesh.castShadow = true;
  bodyGroup.add(skirtMesh);

  // 2. Main sculpted lower body shell
  const mainBodyGeo = trackGeo(new THREE.BoxGeometry(1.84, 0.44, 4.24));
  const mainBodyMesh = new THREE.Mesh(mainBodyGeo, bodyMat);
  mainBodyMesh.position.set(0, 0.62, 0.02);
  mainBodyMesh.castShadow = true;
  mainBodyMesh.receiveShadow = true;
  bodyGroup.add(mainBodyMesh);

  // 3. Gently sloped aerodynamic hood
  const hoodGeo = trackGeo(new THREE.BoxGeometry(1.66, 0.16, 1.48));
  const hoodMesh = new THREE.Mesh(hoodGeo, bodyMat);
  hoodMesh.position.set(0, 0.87, 1.15);
  hoodMesh.rotation.x = 0.065;
  hoodMesh.castShadow = true;
  bodyGroup.add(hoodMesh);

  // 4. Tapered cabin greenhouse
  const cabinGeo = trackGeo(new THREE.BoxGeometry(1.44, 0.46, 1.92));
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.position.set(0, 1.07, -0.22);
  cabinMesh.castShadow = true;
  bodyGroup.add(cabinMesh);

  // 5. Champagne roof crown cap
  const roofGeo = trackGeo(new THREE.BoxGeometry(1.36, 0.08, 1.44));
  const roofMesh = new THREE.Mesh(roofGeo, bodyMat);
  roofMesh.position.set(0, 1.31, -0.26);
  roofMesh.castShadow = true;
  bodyGroup.add(roofMesh);

  // 6. Subtle rear deck lip spoiler
  const spoilerGeo = trackGeo(new THREE.BoxGeometry(1.68, 0.07, 0.28));
  const spoilerMesh = new THREE.Mesh(spoilerGeo, trimMat);
  spoilerMesh.position.set(0, 0.89, -1.94);
  spoilerMesh.rotation.x = -0.14;
  bodyGroup.add(spoilerMesh);

  // 7. Raspberry side accent stripes (left & right)
  const stripeGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.08, 3.65));
  const leftStripe = new THREE.Mesh(stripeGeo, trimMat);
  leftStripe.position.set(-0.925, 0.56, 0.02);
  const rightStripe = new THREE.Mesh(stripeGeo, trimMat);
  rightStripe.position.set(0.925, 0.56, 0.02);
  bodyGroup.add(leftStripe, rightStripe);

  // 8. Front grille + warm headlamps (+Z front)
  const grilleGeo = trackGeo(new THREE.BoxGeometry(1.16, 0.18, 0.06));
  const grilleMesh = new THREE.Mesh(grilleGeo, darkChassisMat);
  grilleMesh.position.set(0, 0.54, 2.13);
  bodyGroup.add(grilleMesh);

  const headGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.12, 0.08));
  const headL = new THREE.Mesh(headGeo, headLightMat);
  headL.position.set(-0.66, 0.68, 2.13);
  const headR = new THREE.Mesh(headGeo, headLightMat);
  headR.position.set(0.66, 0.68, 2.13);
  bodyGroup.add(headL, headR);

  // 9. Rear full-width reactive crimson light bar + twin lamps (-Z rear)
  const tailBarGeo = trackGeo(new THREE.BoxGeometry(1.62, 0.09, 0.07));
  const tailBar = new THREE.Mesh(tailBarGeo, brakeLightMat);
  tailBar.position.set(0, 0.72, -2.11);
  bodyGroup.add(tailBar);

  // 10. Side wing mirrors
  const mirrorGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.09, 0.14));
  const mirrorL = new THREE.Mesh(mirrorGeo, bodyMat);
  mirrorL.position.set(-0.94, 0.94, 0.48);
  const mirrorR = new THREE.Mesh(mirrorGeo, bodyMat);
  mirrorR.position.set(0.94, 0.94, 0.48);
  bodyGroup.add(mirrorL, mirrorR);

  // 4 Rotating wheel assemblies
  const wheelRadius = 0.34;
  const tireGeo = trackGeo(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.24, 18));
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.255, 14));
  hubGeo.rotateZ(Math.PI / 2);

  const wheelOffsets = [
    [-0.86, wheelRadius, 1.32],
    [0.86, wheelRadius, 1.32],
    [-0.86, wheelRadius, -1.32],
    [0.86, wheelRadius, -1.32],
  ];
  const wheels = [];
  for (const [wx, wy, wz] of wheelOffsets) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const hub = new THREE.Mesh(hubGeo, alloyMat);
    wGroup.add(tire, hub);
    root.add(wGroup);
    wheels.push(wGroup);
  }

  return {
    root,
    bodyGroup,
    wheels,
    brakeLightMat,
    wheelRadius,
    disposables,
  };
}

export function checkWebGLSupport() {
  const caps = getWebGLCapabilities();
  return {
    supported: Boolean(caps?.supported),
    isSoftware: Boolean(caps?.isSoftware),
    tier: caps?.tier || 'unavailable',
  };
}

/**
 * Build a continuous curved road ribbon BufferGeometry between sStart and sEnd
 */
function buildRoadRibbonGeometry(route, sStart, sEnd, halfWidth, yOffset, stepM = 4, uvRepeatM = 16) {
  const span = Math.max(2, sEnd - sStart);
  const steps = Math.max(2, Math.ceil(span / stepM));

  const positions = new Float32Array((steps + 1) * 2 * 3);
  const normals = new Float32Array((steps + 1) * 2 * 3);
  const uvs = new Float32Array((steps + 1) * 2 * 2);
  const indices = new Uint32Array(steps * 6);

  for (let i = 0; i <= steps; i++) {
    const s = sStart + (span * i) / steps;
    const pt = route.sampleAt(s);
    const vCoord = s / uvRepeatM;

    const lx = pt.x - pt.rx * halfWidth;
    const lz = pt.z - pt.rz * halfWidth;
    const rx = pt.x + pt.rx * halfWidth;
    const rz = pt.z + pt.rz * halfWidth;

    const pOff = i * 6;
    positions[pOff] = lx;
    positions[pOff + 1] = yOffset;
    positions[pOff + 2] = lz;
    positions[pOff + 3] = rx;
    positions[pOff + 4] = yOffset;
    positions[pOff + 5] = rz;

    normals[pOff] = 0;
    normals[pOff + 1] = 1;
    normals[pOff + 2] = 0;
    normals[pOff + 3] = 0;
    normals[pOff + 4] = 1;
    normals[pOff + 5] = 0;

    const uOff = i * 4;
    uvs[uOff] = 0;
    uvs[uOff + 1] = vCoord;
    uvs[uOff + 2] = 1;
    uvs[uOff + 3] = vCoord;

    if (i < steps) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      const idxOff = i * 6;
      indices[idxOff] = a;
      indices[idxOff + 1] = b;
      indices[idxOff + 2] = d;
      indices[idxOff + 3] = a;
      indices[idxOff + 4] = d;
      indices[idxOff + 5] = c;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

/**
 * Build an illuminated edge rail ribbon along one side of a road segment
 */
function buildSideEdgeRibbon(route, sStart, sEnd, lateralCenter, halfStripWidth, yOffset, stepM = 4) {
  const span = Math.max(2, sEnd - sStart);
  const steps = Math.max(2, Math.ceil(span / stepM));

  const positions = new Float32Array((steps + 1) * 2 * 3);
  const indices = new Uint32Array(steps * 6);

  for (let i = 0; i <= steps; i++) {
    const s = sStart + (span * i) / steps;
    const pt = route.sampleAt(s);
    const lOff = lateralCenter - halfStripWidth;
    const rOff = lateralCenter + halfStripWidth;

    const pOff = i * 6;
    positions[pOff] = pt.x + pt.rx * lOff;
    positions[pOff + 1] = yOffset;
    positions[pOff + 2] = pt.z + pt.rz * lOff;
    positions[pOff + 3] = pt.x + pt.rx * rOff;
    positions[pOff + 4] = yOffset;
    positions[pOff + 5] = pt.z + pt.rz * rOff;

    if (i < steps) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      const idxOff = i * 6;
      indices[idxOff] = a;
      indices[idxOff + 1] = b;
      indices[idxOff + 2] = d;
      indices[idxOff + 3] = a;
      indices[idxOff + 4] = d;
      indices[idxOff + 5] = c;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

/**
 * Atmospheric photorealistic sky dome shader (natural daytime-golden coastal Tamil Nadu sky)
 */
function createSkyDome() {
  const skyGeo = new THREE.SphereGeometry(1400, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3a6f9e) },
      midColor: { value: new THREE.Color(0x8bb6d4) },
      horizonColor: { value: new THREE.Color(0xd5e1ea) },
      sunDir: { value: new THREE.Vector3(0.45, 0.34, -0.82).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.26, h));
        col = mix(col, topColor, smoothstep(0.22, 0.85, h));
        float sunAmt = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.92, 0.76) * pow(sunAmt, 24.0) * 0.28;
        col += vec3(1.0, 0.96, 0.86) * pow(sunAmt, 260.0) * 0.45;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return { mesh: new THREE.Mesh(skyGeo, skyMat), geo: skyGeo, mat: skyMat };
}

export class LiveDriveEngine {
  constructor(container, { onTelemetry, onLandmarkProjections, onContextLost } = {}) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.onLandmarkProjections = onLandmarkProjections;
    this.onContextLost = onContextLost;
    this.ownerId = `livedrive-three-${++liveDriveOwnerSeq}`;

    const glSupport = getWebGLCapabilities();
    if (!glSupport.supported) {
      throw new Error('WEBGL_UNAVAILABLE');
    }
    this.isSoftwareGl = Boolean(glSupport.isSoftware);
    this.disposed = false;
    this.frameId = 0;

    // Renderer configured with adaptive quality to protect GPU memory and prevent TDR crashes
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && glSupport.tier === 'high',
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: false,
      stencil: false,
    });
    acquireWebGLSlot(this.ownerId);
    try {
      registerWebGLCapabilitiesFromContext(this.renderer.getContext());
    } catch {
      // Ignore capability sync error
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(getAdaptivePixelRatio(glSupport));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // WebGL context loss/restore resilience + background tab pause
    this.contextLost = false;
    this.pageHidden = typeof document !== 'undefined' && document.hidden;
    this.handleContextLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
      recordWebGLFault();
      this.onContextLost?.();
    };
    this.handleContextRestored = () => {
      this.contextLost = false;
      this.lastFrameTime = performance.now();
    };
    this.handleVisibilityChange = () => {
      this.pageHidden = document.hidden;
      if (!this.pageHidden) {
        this.lastFrameTime = performance.now();
      }
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    document.addEventListener('visibilitychange', this.handleVisibilityChange, false);

    // Scene & Horizon-matched Atmospheric Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd5e1ea);
    this.scene.fog = new THREE.FogExp2(0xd2dee7, 0.0021);

    // Procedural Studio RoomEnvironment with FULL disposal of both RoomEnvironment & PMREM render target
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
    roomEnv.dispose();
    pmrem.dispose();

    // Forward-Facing Driver's-Eye Perspective Camera (Fixed natural FOV 54° — NEVER auto-zooms!)
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.25, 1800);
    this.renderer.setSize(width, height, false);

    // Sky Dome follows camera smoothly
    this.sky = createSkyDome();
    this.scene.add(this.sky.mesh);

    // Balanced Warm Sunlight + Cool Sky / Warm Earth Hemisphere Fill
    this.hemiLight = new THREE.HemisphereLight(0xbcdaf2, 0x7c6f5c, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff3de, 2.0);
    this.sunLight.position.set(80, 95, -110);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(512, 512);
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 260;
      const d = 55;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Continuous Ground Terrain Plane + per-engine pooled procedural textures
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.maxAniso = maxAniso;
    this.texturePool = createLiveDriveTexturePool(maxAniso);
    this.terrainTex = createTerrainTexture(maxAniso);
    this.terrainGeo = new THREE.PlaneGeometry(2400, 2400);
    this.terrainGeo.rotateX(-Math.PI / 2);
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: this.terrainTex,
      roughness: 0.96,
      metalness: 0.0,
    });
    this.terrainMesh = new THREE.Mesh(this.terrainGeo, this.terrainMat);
    this.terrainMesh.position.y = -0.06;
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    // Shared Asphalt PBR texture set (adaptive 512px / 256px)
    this.asphaltSet = createAsphaltTextureSet(maxAniso, this.isSoftwareGl);

    // Route-specific group & resource tracking
    this.routeGroup = new THREE.Group();
    this.scene.add(this.routeGroup);
    this.routeDisposables = [];
    this.segmentMaterialMap = new Map();
    this.landmarkAnchors = [];
    this.route = null;

    // Hero 3D Champagne Sports Coupe
    this.vehicle = createChampagneSportsCoupe();
    this.scene.add(this.vehicle.root);

    // Live Driving Simulation / GPS Synchronization State
    this.mode = 'demo'; // 'demo' | 'gps'
    this.cameraMode = 'chase'; // 'chase' | 'driver' | 'aerial'
    this.isPlaying = true;
    this.vehicleType = 'car'; // 'car' (1.58m eye) | 'bike' (1.42m eye)
    this.paceMultiplier = 1.0;
    this.manualSpeedOverrideKmh = null;

    this.currentS = 0;
    this.targetS = 0;
    this.currentSpeedKmh = 60;
    this.prevSpeedKmh = 60;
    this.brakeGlow = 0.65;
    this.wheelAngle = 0;
    this.liveGpsState = null;

    // Smoothed camera pose & dynamic FOV
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camInitialized = false;
    this.currentFov = 54;

    this.lastFrameTime = performance.now();
    this.lastTelemetryEmit = 0;
    this.elapsedSec = 0;

    // Responsive ResizeObserver
    this.resizeRafId = 0;
    this.resizeObserver = new ResizeObserver(() => {
      if (this.resizeRafId) window.cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = window.requestAnimationFrame(() => {
        this.resizeRafId = 0;
        this.handleResize();
      });
    });
    this.resizeObserver.observe(this.container);

    this.startLoop();
  }

  handleResize() {
    if (this.disposed || !this.container) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  clearRouteScene() {
    while (this.routeGroup.children.length > 0) {
      this.routeGroup.remove(this.routeGroup.children[0]);
    }
    this.routeDisposables.forEach((d) => {
      try {
        d.dispose();
      } catch {}
    });
    this.routeDisposables = [];
    this.segmentMaterialMap.clear();
    this.landmarkAnchors = [];
  }

  loadRoute(route) {
    this.clearRouteScene();
    this.route = route;
    if (!route) return;

    // 1. Continuous Photorealistic Curved Asphalt Highway Ribbon (11.2m width incl. shoulders)
    const roadGeo = buildRoadRibbonGeometry(route, 0, route.totalLengthM, 5.6, 0.0, 4, 16);
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.asphaltSet.map,
      bumpMap: this.asphaltSet.bumpMap,
      bumpScale: 0.04,
      roughness: 0.86,
      metalness: 0.04,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.routeGroup.add(roadMesh);
    this.routeDisposables.push(roadGeo, roadMat);

    // 2. Highly Visible Geographically Connected Coloured Road-Surface Segment Overlays
    // Covers the full 9.0m carriageway with controlled semi-transparent colour fill so
    // realistic asphalt grain and white lane markings remain crisp underneath, plus
    // bright glowing side boundaries and transverse threshold dividers!
    const thresholdBarGeo = new THREE.PlaneGeometry(9.4, 0.55);
    thresholdBarGeo.rotateX(-Math.PI / 2);
    this.routeDisposables.push(thresholdBarGeo);

    const speedMarkGeo = new THREE.PlaneGeometry(3.4, 3.4);
    speedMarkGeo.rotateX(-Math.PI / 2);
    this.routeDisposables.push(speedMarkGeo);

    for (const seg of route.segments) {
      const tier = seg.tier;

      // Full-carriageway semi-transparent coloured surface overlay
      const surfGeo = buildRoadRibbonGeometry(
        route,
        seg.startM + 0.35,
        Math.max(seg.startM + 1.5, seg.endM - 0.35),
        4.45,
        0.024,
        4,
        16
      );
      const surfMat = new THREE.MeshBasicMaterial({
        color: tier.roadHex,
        transparent: true,
        opacity: tier.overlayOpacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const surfMesh = new THREE.Mesh(surfGeo, surfMat);
      surfMesh.renderOrder = 2;
      this.routeGroup.add(surfMesh);

      // Illuminated left & right boundary ribbons along outer carriageway edges
      const leftEdgeGeo = buildSideEdgeRibbon(route, seg.startM, seg.endM, -4.45, 0.22, 0.036, 4);
      const rightEdgeGeo = buildSideEdgeRibbon(route, seg.startM, seg.endM, 4.45, 0.22, 0.036, 4);
      const edgeMat = new THREE.MeshBasicMaterial({
        color: tier.edgeHex,
        transparent: true,
        opacity: tier.edgeOpacity,
        depthWrite: false,
      });
      const leftEdgeMesh = new THREE.Mesh(leftEdgeGeo, edgeMat);
      const rightEdgeMesh = new THREE.Mesh(rightEdgeGeo, edgeMat);
      leftEdgeMesh.renderOrder = 3;
      rightEdgeMesh.renderOrder = 3;
      this.routeGroup.add(leftEdgeMesh, rightEdgeMesh);

      // Transverse glowing segment boundary gate line across road entry
      const entryPt = route.sampleAt(seg.startM + 0.3);
      const gateMat = new THREE.MeshBasicMaterial({
        color: tier.edgeHex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const gateMesh = new THREE.Mesh(thresholdBarGeo, gateMat);
      gateMesh.position.set(entryPt.x, 0.044, entryPt.z);
      gateMesh.rotation.y = Math.atan2(entryPt.tx, entryPt.tz);
      gateMesh.renderOrder = 4;
      this.routeGroup.add(gateMesh);

      this.routeDisposables.push(surfGeo, surfMat, leftEdgeGeo, rightEdgeGeo, edgeMat, gateMat);
      this.segmentMaterialMap.set(seg.id, { surfMat, edgeMat, gateMat });

      // 3. Perspective-Aligned Virtual Recommended Speed Markings directly on the road surface
      // Pooled per-engine (ZERO cross-context leaked CanvasTextures!)
      const markTex = this.texturePool.getSpeedMarking(seg.recommendedSpeedKmh, tier.colorHex);
      const markMat = new THREE.MeshBasicMaterial({
        map: markTex,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      this.routeDisposables.push(markMat);

      const markOffsets = seg.lengthM > 85 ? [14, seg.lengthM * 0.56] : [Math.min(14, seg.lengthM * 0.35)];
      for (const offset of markOffsets) {
        const ms = seg.startM + offset;
        const mPt = route.sampleAt(ms);
        const markMesh = new THREE.Mesh(speedMarkGeo, markMat);
        // Position centered in left Indian travel lane (-2.05m) so it aligns right in front of driver
        markMesh.position.set(mPt.x - mPt.rx * 2.05, 0.052, mPt.z - mPt.rz * 2.05);
        // Orient flat road text so driver reads it upright facing forward along (tx, tz)
        markMesh.rotation.y = Math.atan2(mPt.tx, mPt.tz) + Math.PI;
        markMesh.renderOrder = 5;
        this.routeGroup.add(markMesh);
      }
    }

    // 4. Composite 3D Landmarks anchored at exact geographical chainage (sharing pooled textures)
    const landmarksBuilt = buildAllRouteLandmarks(route, this.asphaltSet.map, this.maxAniso, this.texturePool);
    this.routeGroup.add(landmarksBuilt.root);
    this.routeDisposables.push(...landmarksBuilt.disposables);
    this.landmarkAnchors = landmarksBuilt.labelAnchors;

    // 5. Restrained Photorealistic Roadside Infrastructure (InstancedMesh, sharing pooled textures)
    const infraBuilt = buildRoadsideInfrastructure(route, this.maxAniso, this.texturePool);
    this.routeGroup.add(infraBuilt.root);
    this.routeDisposables.push(...infraBuilt.disposables);

    // Initialize vehicle cleanly at compelling demo corridor stretch
    this.currentS = route.demoStartM;
    this.targetS = route.demoStartM;
    this.currentSpeedKmh = 60;
    this.camInitialized = false;
    this.snapCameraToCurrentS();

    // Avoid synchronous renderer.compile() stall that can trigger GPU TDR resets on integrated GPUs
    this.emitTelemetryNow(true);
  }

  /**
   * Dynamically updates segment overlay colours when verified risk data changes
   * without recreating geometry.
   */
  updateSegmentRiskColors(updatedSegments) {
    if (!updatedSegments?.length) return;
    for (const seg of updatedSegments) {
      const handles = this.segmentMaterialMap.get(seg.id);
      if (!handles || !seg.tier) continue;
      handles.surfMat.color.setHex(seg.tier.roadHex);
      handles.surfMat.opacity = seg.tier.overlayOpacity;
      handles.edgeMat.color.setHex(seg.tier.edgeHex);
      handles.gateMat.color.setHex(seg.tier.edgeHex);
    }
  }

  setMode(mode) {
    this.mode = mode === 'gps' ? 'gps' : 'demo';
    this.emitTelemetryNow(true);
  }

  setCameraMode(mode) {
    const next = mode === 'driver' || mode === 'aerial' ? mode : 'chase';
    if (this.cameraMode === next) return;
    this.cameraMode = next;
    if (this.vehicle) {
      this.vehicle.root.visible = next !== 'driver';
    }
  }

  setPlaying(playing) {
    this.isPlaying = Boolean(playing);
  }

  setVehicleType(type) {
    this.vehicleType = type === 'bike' ? 'bike' : 'car';
  }

  setPaceMultiplier(mult) {
    this.paceMultiplier = Math.max(0.5, Math.min(2.4, Number(mult) || 1.0));
  }

  setManualSpeedOverride(speedKmh) {
    this.manualSpeedOverrideKmh =
      speedKmh === null || speedKmh === undefined ? null : Math.max(0, Math.min(110, Number(speedKmh)));
  }

  jumpToDistance(sMeters) {
    if (!this.route) return;
    this.currentS = Math.max(0, Math.min(this.route.totalLengthM - 10, sMeters));
    this.targetS = this.currentS;
    this.camInitialized = false;
    this.snapCameraToCurrentS();
    this.emitTelemetryNow(true);
  }

  jumpToNextHazard() {
    if (!this.route?.landmarks?.length) return;
    const next =
      this.route.landmarks.find((lm) => lm.s > this.currentS + 90) || this.route.landmarks[0];
    if (next) {
      this.jumpToDistance(Math.max(0, next.s - 155));
    }
  }

  applyLiveGpsFix(gpsPayload) {
    this.liveGpsState = gpsPayload;
    if (this.mode !== 'gps' || !this.route || !gpsPayload?.snapped) return;
    this.targetS = gpsPayload.snapped.sMeters;
    this.currentSpeedKmh = gpsPayload.speedKmh ?? 0;
    if (!this.camInitialized) {
      this.currentS = this.targetS;
      this.snapCameraToCurrentS();
    }
    this.emitTelemetryNow(true);
  }

  computeCameraTargets(pt, laneOffset, suspensionBob) {
    if (this.cameraMode === 'driver') {
      const eyeH = this.vehicleType === 'bike' ? 1.42 : 1.56;
      const lookPt = this.route.sampleAt(Math.min(this.route.totalLengthM, this.currentS + 38));
      _camTargetPos.set(pt.x + pt.rx * laneOffset, eyeH + suspensionBob, pt.z + pt.rz * laneOffset);
      _camTargetLook.set(
        lookPt.x + lookPt.rx * laneOffset * 0.72,
        eyeH - 0.34 + suspensionBob * 0.5,
        lookPt.z + lookPt.rz * laneOffset * 0.72
      );
      return;
    }

    if (this.cameraMode === 'aerial') {
      const backPt = this.route.sampleAt(Math.max(0, this.currentS - 13.5));
      const lookPt = this.route.sampleAt(Math.min(this.route.totalLengthM, this.currentS + 44));
      _camTargetPos.set(backPt.x + backPt.rx * (laneOffset * 0.6), 11.2, backPt.z + backPt.rz * (laneOffset * 0.6));
      _camTargetLook.set(lookPt.x + lookPt.rx * laneOffset * 0.4, 0.8, lookPt.z + lookPt.rz * laneOffset * 0.4);
      return;
    }

    // Default 'chase': sleek 3rd-person camera framing the Champagne Coupe and road safety ribbon ahead
    const backPt = this.route.sampleAt(Math.max(0, this.currentS - 6.6));
    const lookPt = this.route.sampleAt(Math.min(this.route.totalLengthM, this.currentS + 30));
    _camTargetPos.set(
      backPt.x + backPt.rx * laneOffset,
      2.62 + suspensionBob * 0.45,
      backPt.z + backPt.rz * laneOffset
    );
    _camTargetLook.set(
      lookPt.x + lookPt.rx * laneOffset * 0.78,
      1.12,
      lookPt.z + lookPt.rz * laneOffset * 0.78
    );
  }

  snapCameraToCurrentS() {
    if (!this.route) return;
    const laneOffset = -2.05;
    const pt = this.route.sampleAt(this.currentS);
    const aheadPt = this.route.sampleAt(Math.min(this.route.totalLengthM, this.currentS + 4.5));

    if (this.vehicle) {
      this.vehicle.root.visible = this.cameraMode !== 'driver';
      _vehPos.set(pt.x + pt.rx * laneOffset, 0.0, pt.z + pt.rz * laneOffset);
      _vehAhead.set(aheadPt.x + aheadPt.rx * laneOffset, 0.0, aheadPt.z + aheadPt.rz * laneOffset);
      this.vehicle.root.position.copy(_vehPos);
      this.vehicle.root.rotation.y = Math.atan2(_vehAhead.x - _vehPos.x, _vehAhead.z - _vehPos.z);
    }

    this.computeCameraTargets(pt, laneOffset, 0);
    this.camPos.copy(_camTargetPos);
    this.camLook.copy(_camTargetLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camInitialized = true;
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

  projectUpcomingLandmarks() {
    if (!this.onLandmarkProjections || !this.route) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w < 10 || h < 10) return;

    this.camera.getWorldDirection(_camForward);
    const projected = [];

    for (const lm of this.landmarkAnchors) {
      const distAlong = lm.s - this.currentS;
      if (distAlong < 12 || distAlong > 240) continue;

      _toLandmark.subVectors(lm.worldPos, this.camera.position);
      if (_toLandmark.dot(_camForward) <= 0) continue;

      _projVec.copy(lm.worldPos).project(this.camera);
      if (_projVec.z > 1 || _projVec.z < -1) continue;

      const sx = (_projVec.x * 0.5 + 0.5) * w;
      const sy = (-_projVec.y * 0.5 + 0.5) * h;

      if (sx < 44 || sx > w - 44 || sy < 52 || sy > h - 135) continue;

      projected.push({
        id: lm.id,
        kind: lm.kind,
        label: lm.label,
        riskTier: lm.riskTier,
        distanceMeters: Math.round(distAlong),
        x: Math.round(sx),
        y: Math.round(sy),
      });
    }

    // Keep maximum 3 closest unobtrusive labels & prevent horizontal overlaps
    projected.sort((a, b) => a.distanceMeters - b.distanceMeters);
    const placed = [];
    for (const item of projected) {
      const overlaps = placed.some(
        (p) => Math.abs(p.x - item.x) < 130 && Math.abs(p.y - item.y) < 36
      );
      if (!overlaps) {
        placed.push(item);
        if (placed.length >= 3) break;
      }
    }

    this.onLandmarkProjections(placed);
  }

  step(dt) {
    if (!this.route) return;
    this.elapsedSec += dt;

    if (this.mode === 'demo') {
      const intel = computeAdvanceIntelligence(this.route, this.currentS, this.currentSpeedKmh);
      let targetSpeedKmh = intel?.currentSegment?.recommendedSpeedKmh || 60;

      // Realistic driver behavior in Demo Mode:
      // Cruises slightly briskly on open road (62 km/h), naturally eases down as lower-speed zones
      // approach (~140m ahead) so drivers see smooth speed transitions 60 -> 50 -> 40 -> 30 km/h!
      if (this.manualSpeedOverrideKmh !== null) {
        targetSpeedKmh = this.manualSpeedOverrideKmh;
      } else {
        if (intel?.currentSegment?.tierId === 'green') {
          targetSpeedKmh = 62;
        }
        if (intel?.speedWarning && intel.speedWarning.distanceMeters < 145) {
          targetSpeedKmh = Math.min(targetSpeedKmh, intel.speedWarning.targetSpeedKmh + 2);
        }
      }

      if (this.isPlaying) {
        this.currentSpeedKmh = THREE.MathUtils.damp(this.currentSpeedKmh, targetSpeedKmh, 2.4, dt);
        // Convert km/h -> m/s and apply brisk forward pace multiplier
        const metersPerSec = (this.currentSpeedKmh / 3.6) * this.paceMultiplier;
        this.currentS += metersPerSec * dt;
        // Seamless loop back to demo start stretch after reaching corridor end
        if (this.currentS >= this.route.totalLengthM - 45) {
          this.currentS = this.route.demoStartM;
          this.camInitialized = false;
        }
      }
    } else if (this.mode === 'gps') {
      // Smoothly track real GPS corridor chainage without jarring snaps
      const diff = this.targetS - this.currentS;
      if (Math.abs(diff) > 120) {
        this.currentS = this.targetS;
        this.camInitialized = false;
      } else {
        this.currentS = THREE.MathUtils.damp(this.currentS, this.targetS, 4.5, dt);
      }
    }

    // Track deceleration for reactive brake lights and subtle braking pitch
    const accelKmhPerSec = (this.currentSpeedKmh - this.prevSpeedKmh) / Math.max(0.008, dt);
    this.prevSpeedKmh = this.currentSpeedKmh;
    const isBraking = accelKmhPerSec < -1.8;

    const laneOffset = -2.05;
    const pt = this.route.sampleAt(this.currentS);
    const aheadPt = this.route.sampleAt(Math.min(this.route.totalLengthM, this.currentS + 4.5));

    // Physically coherent road micro-vibration proportional to moving speed
    const speedNorm = Math.min(1, this.currentSpeedKmh / 65);
    const isMoving = this.isPlaying || this.mode === 'gps';
    const suspensionBob = isMoving
      ? Math.sin(this.elapsedSec * 11.5) * 0.012 * speedNorm +
        Math.sin(this.elapsedSec * 5.2) * 0.008 * speedNorm
      : 0;

    // Update hero Champagne Sports Coupe position, yaw, wheel rotation & brake lights
    if (this.vehicle) {
      this.vehicle.root.visible = this.cameraMode !== 'driver';
      _vehPos.set(pt.x + pt.rx * laneOffset, 0.0, pt.z + pt.rz * laneOffset);
      _vehAhead.set(aheadPt.x + aheadPt.rx * laneOffset, 0.0, aheadPt.z + aheadPt.rz * laneOffset);
      this.vehicle.root.position.copy(_vehPos);
      this.vehicle.root.rotation.y = Math.atan2(_vehAhead.x - _vehPos.x, _vehAhead.z - _vehPos.z);

      // Gentle suspension heave & braking nose dip
      this.vehicle.bodyGroup.position.y = suspensionBob * 0.65;
      const targetPitch = isBraking ? 0.016 : 0;
      this.vehicle.bodyGroup.rotation.x = THREE.MathUtils.damp(
        this.vehicle.bodyGroup.rotation.x,
        targetPitch,
        6.5,
        dt
      );

      // Spin 4 wheels proportionally to ground speed
      if (isMoving) {
        const metersPerSec = (this.currentSpeedKmh / 3.6) * this.paceMultiplier;
        this.wheelAngle += (metersPerSec * dt) / this.vehicle.wheelRadius;
        for (const w of this.vehicle.wheels) {
          w.rotation.x = this.wheelAngle;
        }
      }

      // Reactive brake lights glow brighter when decelerating toward hazard zones
      const targetBrakeGlow = isBraking ? 3.2 : 0.65;
      this.brakeGlow = THREE.MathUtils.damp(this.brakeGlow, targetBrakeGlow, 8.0, dt);
      this.vehicle.brakeLightMat.emissiveIntensity = this.brakeGlow;
    }

    // Update camera smoothly for chase / driver / aerial mode
    this.computeCameraTargets(pt, laneOffset, suspensionBob);

    if (!this.camInitialized) {
      this.camPos.copy(_camTargetPos);
      this.camLook.copy(_camTargetLook);
      this.camInitialized = true;
    } else {
      const k = 1 - Math.exp(-8.5 * dt);
      this.camPos.lerp(_camTargetPos, k);
      this.camLook.lerp(_camTargetLook, k);
    }

    // Subtle speed-adaptive FOV for natural sense of motion without distortion
    const baseFov = this.cameraMode === 'aerial' ? 48 : 54;
    const targetFov = baseFov + speedNorm * (this.cameraMode === 'aerial' ? 2.5 : 4.5);
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 3.5, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Keep sky dome, terrain plane, and directional shadow frustum centered around vehicle
    this.sky.mesh.position.copy(this.camPos);
    this.terrainMesh.position.x = Math.floor(this.camPos.x / 26) * 26;
    this.terrainMesh.position.z = Math.floor(this.camPos.z / 26) * 26;

    this.sunLight.position.set(this.camPos.x + 80, 95, this.camPos.z - 110);
    this.sunLight.target.position.set(this.camPos.x, 0, this.camPos.z);

    this.emitTelemetryNow(false);
    this.projectUpcomingLandmarks();
  }

  afterDraw(cb) {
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

  startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;

      if (!this.contextLost && !this.pageHidden) {
        this.step(dt);
        this.renderer.render(this.scene, this.camera);
      }

      if (this.pageHidden) {
        this.frameId = window.setTimeout(tick, 250);
      } else if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = window.requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = window.requestAnimationFrame(tick);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    if (this.resizeRafId) {
      window.cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = 0;
    }
    this.resizeObserver?.disconnect();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange, false);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.clearRouteScene();

    if (this.vehicle) {
      this.scene.remove(this.vehicle.root);
      this.vehicle.disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {}
      });
      this.vehicle = null;
    }

    this.sky.geo.dispose();
    this.sky.mat.dispose();
    this.terrainGeo.dispose();
    this.terrainMat.dispose();
    this.terrainTex.dispose();
    this.asphaltSet.map.dispose();
    this.asphaltSet.bumpMap.dispose();
    this.texturePool?.dispose?.();
    this.envRT?.dispose?.();
    this.scene.environment = null;

    let gl = null;
    try {
      gl = this.renderer.getContext();
    } catch {
      gl = null;
    }
    this.renderer.dispose();
    try {
      if (gl && typeof gl.isContextLost === 'function' && !gl.isContextLost()) {
        this.renderer.forceContextLoss?.();
      }
    } catch {
      // Ignore context loss helper errors
    }
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    releaseWebGLSlot(this.ownerId);
  }
}
