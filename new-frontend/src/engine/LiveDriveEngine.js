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
  createTerrainTexture,
  getRoadSpeedMarkingTexture,
} from './liveDriveTextures.js';
import {
  buildAllRouteLandmarks,
  buildRoadsideInfrastructure,
} from './liveDriveLandmarks.js';
import { computeAdvanceIntelligence } from './liveDriveRoute.js';

// Pre-allocated math helpers outside render loop (zero per-frame GC)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _toLandmark = new THREE.Vector3();

function detectSoftwareWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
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
  constructor(container, { onTelemetry, onLandmarkProjections } = {}) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.onLandmarkProjections = onLandmarkProjections;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.disposed = false;
    this.frameId = 0;

    // Renderer configured per photorealistic PBR + software-WebGL standards
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // Scene & Horizon-matched Atmospheric Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd5e1ea);
    this.scene.fog = new THREE.FogExp2(0xd2dee7, 0.0021);

    // Procedural Studio RoomEnvironment for crisp PBR metallic & glass reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.55;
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
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 360;
      const d = 85;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Continuous Ground Terrain Plane (follows vehicle seamlessly so horizon never cuts off)
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.maxAniso = maxAniso;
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

    // Shared Asphalt PBR texture set
    this.asphaltSet = createAsphaltTextureSet(maxAniso);

    // Route-specific group & resource tracking
    this.routeGroup = new THREE.Group();
    this.scene.add(this.routeGroup);
    this.routeDisposables = [];
    this.segmentMaterialMap = new Map();
    this.landmarkAnchors = [];
    this.route = null;

    // Live Driving Simulation / GPS Synchronization State
    this.mode = 'demo'; // 'demo' | 'gps'
    this.isPlaying = true;
    this.vehicleType = 'car'; // 'car' (1.58m eye) | 'bike' (1.42m eye)
    this.paceMultiplier = 1.45; // Brisk realistic driving progression compared to slow demo video
    this.manualSpeedOverrideKmh = null; // Optional driver speed test slider

    this.currentS = 0;
    this.targetS = 0;
    this.currentSpeedKmh = 60;
    this.liveGpsState = null;

    // Smoothed camera pose
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camInitialized = false;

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
      // Anchored in the driving lane right after segment entry (and repeated on long segments)
      const markTex = getRoadSpeedMarkingTexture(
        seg.recommendedSpeedKmh,
        tier.colorHex,
        this.maxAniso
      );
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

    // 4. Composite 3D Landmarks anchored at exact geographical chainage
    const landmarksBuilt = buildAllRouteLandmarks(route, this.asphaltSet.map, this.maxAniso);
    this.routeGroup.add(landmarksBuilt.root);
    this.routeDisposables.push(...landmarksBuilt.disposables);
    this.landmarkAnchors = landmarksBuilt.labelAnchors;

    // 5. Restrained Photorealistic Roadside Infrastructure (InstancedMesh)
    const infraBuilt = buildRoadsideInfrastructure(route, this.maxAniso);
    this.routeGroup.add(infraBuilt.root);
    this.routeDisposables.push(...infraBuilt.disposables);

    // Initialize vehicle cleanly at compelling demo corridor stretch
    this.currentS = route.demoStartM;
    this.targetS = route.demoStartM;
    this.currentSpeedKmh = 60;
    this.camInitialized = false;
    this.snapCameraToCurrentS();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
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

  setPlaying(playing) {
    this.isPlaying = Boolean(playing);
  }

  setVehicleType(type) {
    this.vehicleType = type === 'bike' ? 'bike' : 'car';
  }

  setPaceMultiplier(mult) {
    this.paceMultiplier = Math.max(0.6, Math.min(2.4, Number(mult) || 1.45));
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
      // Position vehicle ~155m ahead of the landmark so driver approaches it smoothly with advance warning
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

  snapCameraToCurrentS() {
    if (!this.route) return;
    const eyeH = this.vehicleType === 'bike' ? 1.42 : 1.58;
    const laneOffset = -2.05; // Left-hand Indian driving lane
    const pt = this.route.sampleAt(this.currentS);
    const lookPt = this.route.sampleAt(Math.min(this.route.totalLengthM, this.currentS + 38));

    this.camPos.set(pt.x + pt.rx * laneOffset, eyeH, pt.z + pt.rz * laneOffset);
    this.camLook.set(lookPt.x + lookPt.rx * laneOffset * 0.72, eyeH - 0.34, lookPt.z + lookPt.rz * laneOffset * 0.72);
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

    // Update forward-facing driver's-eye camera smoothly along authentic curved road spline
    const eyeH = this.vehicleType === 'bike' ? 1.42 : 1.58;
    const laneOffset = -2.05;
    const pt = this.route.sampleAt(this.currentS);
    const lookPt = this.route.sampleAt(Math.min(this.route.totalLengthM, this.currentS + 38));

    // Subtle physically coherent road micro-vibration proportional to moving speed
    const speedNorm = Math.min(1, this.currentSpeedKmh / 65);
    const suspensionBob =
      this.isPlaying || this.mode === 'gps'
        ? Math.sin(this.elapsedSec * 11.5) * 0.012 * speedNorm +
          Math.sin(this.elapsedSec * 5.2) * 0.008 * speedNorm
        : 0;

    _camTargetPos.set(
      pt.x + pt.rx * laneOffset,
      eyeH + suspensionBob,
      pt.z + pt.rz * laneOffset
    );
    _camTargetLook.set(
      lookPt.x + lookPt.rx * laneOffset * 0.72,
      eyeH - 0.34 + suspensionBob * 0.5,
      lookPt.z + lookPt.rz * laneOffset * 0.72
    );

    if (!this.camInitialized) {
      this.camPos.copy(_camTargetPos);
      this.camLook.copy(_camTargetLook);
      this.camInitialized = true;
    } else {
      const k = 1 - Math.exp(-9.5 * dt);
      this.camPos.lerp(_camTargetPos, k);
      this.camLook.lerp(_camTargetLook, k);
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

      this.step(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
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
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    if (this.resizeRafId) {
      window.cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = 0;
    }
    this.resizeObserver?.disconnect();
    this.clearRouteScene();

    this.sky.geo.dispose();
    this.sky.mat.dispose();
    this.terrainGeo.dispose();
    this.terrainMat.dispose();
    this.terrainTex.dispose();
    this.asphaltSet.map.dispose();
    this.asphaltSet.bumpMap.dispose();
    this.envTex?.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
