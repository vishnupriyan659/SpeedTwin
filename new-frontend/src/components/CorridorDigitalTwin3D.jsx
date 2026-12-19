import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as turf from '@turf/turf';
import {
  GraduationCap,
  Cross,
  GitFork,
  Bus,
  Footprints,
  AlertTriangle,
  RefreshCw,
  Map as MapIcon,
  X,
} from 'lucide-react';
import {
  DECISION_META,
  getSegmentColour,
} from '../adapters/previewDataAdapter.js';
import {
  loadGeoreferencedPolygonTexture,
  lonLatToUnitMercator,
} from '../adapters/tileTextureLoader.js';
import { useAppStore } from '../store/useAppStore.js';

// 1 Three.js world unit = 100 real-world meters (keeps NH-332 ~74 units, SH-58 ~104 units)
const WORLD_SCALE = 0.01;
const BASE_SLAB_THICKNESS = 1.65;
const LIFT_SLAB_THICKNESS = 0.52;
const LIFT_TARGET_HEIGHT = 2.45;

// Reusable scratch vectors (zero per-frame GC in animation loop)
const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _spherical = new THREE.Spherical();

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

function createLocalProjector(centerGps) {
  const [lon0, lat0] = centerGps;
  const metersPerDegLat = 111132.95;
  const metersPerDegLon = 111319.49 * Math.cos((lat0 * Math.PI) / 180);

  return {
    toXZ(lon, lat) {
      const x = (lon - lon0) * metersPerDegLon * WORLD_SCALE;
      const z = -(lat - lat0) * metersPerDegLat * WORLD_SCALE; // North = -Z
      return [x, z];
    },
  };
}

/**
 * Create a soft radial contact-shadow canvas texture so the floating corridor island
 * rests visually above the midnight teal dashboard void with realistic depth.
 */
function createContactShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(1, 10, 14, 0.72)');
  grad.addColorStop(0.55, 'rgba(1, 14, 20, 0.42)');
  grad.addColorStop(1, 'rgba(3, 28, 36, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Create a subtle layered geological earth/slate side-edge canvas texture for the
 * floating cutout thickness (looks architectural and grounded, never plastic).
 */
function createStrataSideTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#364A4C');
  grad.addColorStop(0.18, '#26383E');
  grad.addColorStop(0.55, '#14262E');
  grad.addColorStop(1, '#08161D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);

  // Subtle horizontal strata lines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fillRect(0, 22, 64, 2);
  ctx.fillRect(0, 56, 64, 3);
  ctx.fillRect(0, 92, 64, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Build an irregular flat-top geographical polygon geometry + matching side skirt
 * with exact georeferenced satellite UV coordinates.
 */
function buildTexturedGeoPolygon(ringCoords, projector, unitMercatorToUv, thickness) {
  // Strip closing duplicate vertex if present
  const pts =
    ringCoords.length > 2 &&
    ringCoords[0][0] === ringCoords[ringCoords.length - 1][0] &&
    ringCoords[0][1] === ringCoords[ringCoords.length - 1][1]
      ? ringCoords.slice(0, -1)
      : ringCoords;

  const shape = new THREE.Shape();
  const xzPoints = [];
  const mercPoints = [];

  for (let i = 0; i < pts.length; i++) {
    const [lon, lat] = pts[i];
    const [x, z] = projector.toXZ(lon, lat);
    xzPoints.push([x, z]);
    mercPoints.push(lonLatToUnitMercator(lon, lat));
    // Shape sits in XY; rotating by -PI/2 around X maps shape (x, y) -> world (x, 0, -y)
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }
  shape.closePath();

  // 1. Top surface mesh with exact georeferenced UV coordinates
  const topGeo = new THREE.ShapeGeometry(shape, 1);
  topGeo.rotateX(-Math.PI / 2);

  // Compute exact UVs per vertex from inverse projection or nearest ring interpolation?
  // Even more accurate: map directly from world (x, z) -> (lon, lat) -> unitMercator -> (u, v)!
  const posAttr = topGeo.attributes.position;
  const uvs = new Float32Array(posAttr.count * 2);

  // Precompute inverse constants from first/last points or pass projector directly!
  // Let's attach exact inverse on projector so every interior triangulated vertex has exact Mercator UV!
  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i);
    const wz = posAttr.getZ(i);
    const [lon, lat] = projector.toLonLat(wx, wz);
    const [mx, my] = lonLatToUnitMercator(lon, lat);
    const [u, v] = unitMercatorToUv(mx, my);
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  topGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  topGeo.computeVertexNormals();

  // 2. Vertical geological side skirt around the irregular outer boundary
  const sidePositions = [];
  const sideUvs = [];
  const sideIndices = [];
  let accumDist = 0;

  for (let i = 0; i < xzPoints.length; i++) {
    const [x0, z0] = xzPoints[i];
    const [x1, z1] = xzPoints[(i + 1) % xzPoints.length];
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    const u0 = accumDist * 0.25;
    const u1 = (accumDist + segLen) * 0.25;
    accumDist += segLen;

    const baseIdx = i * 4;
    // Top-left, top-right, bottom-left, bottom-right
    sidePositions.push(
      x0, 0, z0,
      x1, 0, z1,
      x0, -thickness, z0,
      x1, -thickness, z1
    );
    sideUvs.push(
      u0, 1,
      u1, 1,
      u0, 0,
      u1, 0
    );
    sideIndices.push(
      baseIdx, baseIdx + 2, baseIdx + 1,
      baseIdx + 1, baseIdx + 2, baseIdx + 3
    );
  }

  const sideGeo = new THREE.BufferGeometry();
  sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(sidePositions, 3));
  sideGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sideUvs, 2));
  sideGeo.setIndex(sideIndices);
  sideGeo.computeVertexNormals();

  // 3. Perimeter line points for illuminated decision border
  const perimeterPoints = xzPoints.map(([x, z]) => new THREE.Vector3(x, 0.04, z));
  if (perimeterPoints.length > 0) {
    perimeterPoints.push(perimeterPoints[0].clone());
  }

  return { topGeo, sideGeo, perimeterPoints };
}

/**
 * Build a flat continuous curved road ribbon BufferGeometry along exact OSM coordinates.
 */
function buildRoadRibbonGeometry(coords, projector, halfWidth, yOffset = 0.05) {
  if (!coords || coords.length < 2) return null;
  const pts = coords.map(([lon, lat]) => projector.toXZ(lon, lat));
  const positions = [];
  const indices = [];

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // Perpendicular normal in XZ plane
    const nx = -dz;
    const nz = dx;

    const [x, z] = pts[i];
    positions.push(
      x + nx * halfWidth, yOffset, z + nz * halfWidth,
      x - nx * halfWidth, yOffset, z - nz * halfWidth
    );

    if (i < pts.length - 1) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function disposeObject3D(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    }
  });
}

function PoiBadgeIcon({ type }) {
  const cls = 'h-3 w-3 shrink-0';
  if (type === 'school') return <GraduationCap className={`${cls} text-[#FFB547]`} />;
  if (type === 'hospital') return <Cross className={`${cls} text-[#FF4757]`} />;
  if (type === 'junction') return <GitFork className={`${cls} text-[#3478F6]`} />;
  if (type === 'bus_stop') return <Bus className={`${cls} text-[#35DFC0]`} />;
  return <Footprints className={`${cls} text-[#CBD5E1]`} />;
}

/**
 * Mode 3 — Interactive 3D Digital Twin (Three.js WebGL)
 *
 * - Floating irregular corridor-shaped satellite-textured geographical model with terrain thickness
 * - Complete 360° OrbitControls (left-rotate, right-pan, wheel-zoom, dblclick-focus, mobile touch)
 * - Signature Geographical Segment Pop-Up: elevates the actual adaptive buffer polygon with native
 *   Z18 satellite imagery, geological side skirt, soft shadow, illuminated decision boundary, and
 *   highlighted curved highway on the raised surface!
 * - Zero artificial trees, zero fake buildings, zero cuboids, zero globes.
 */
export default function CorridorDigitalTwin3D({ bundle }) {
  const wrapperRef = useRef(null);
  const canvasMountRef = useRef(null);

  const selectedSegmentId = useAppStore((s) => s.selectedSegmentId);
  const hoveredSegmentId = useAppStore((s) => s.hoveredSegmentId);
  const colourMode = useAppStore((s) => s.colourMode);
  const decisionFilter = useAppStore((s) => s.decisionFilter);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const showSafetyZones = useAppStore((s) => s.showSafetyZones);
  const showPois = useAppStore((s) => s.showPois);
  const showSchoolsHospitals = useAppStore((s) => s.showSchoolsHospitals);
  const showJunctions = useAppStore((s) => s.showJunctions);
  const labelMode = useAppStore((s) => s.labelMode);
  const labelFontSize = useAppStore((s) => s.labelFontSize);
  const autoRotate3D = useAppStore((s) => s.autoRotate3D);
  const reducedMotionOverride = useAppStore((s) => s.reducedMotionOverride);
  const cameraCommand = useAppStore((s) => s.cameraCommand);

  const selectSegment = useAppStore((s) => s.selectSegment);
  const deselectSegment = useAppStore((s) => s.deselectSegment);
  const setHoveredSegment = useAppStore((s) => s.setHoveredSegment);
  const setAutoRotate3D = useAppStore((s) => s.setAutoRotate3D);
  const setCameraState = useAppStore((s) => s.setCameraState);
  const setImageryStatus = useAppStore((s) => s.setImageryStatus);
  const setMapMode = useAppStore((s) => s.setMapMode);
  const retrySatelliteImagery = useAppStore((s) => s.retrySatelliteImagery);
  const imageryRetrySeq = useAppStore((s) => s.imageryStatus.retrySeq);

  const [screenOverlays, setScreenOverlays] = useState([]);
  const [hoverTooltip3D, setHoverTooltip3D] = useState(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [twinStatus, setTwinStatus] = useState({
    baseState: 'loading', // 'loading' | 'ready' | 'error'
    baseZoom: null,
    providerName: null,
    primaryNotice: null,
    liftState: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
    liftZoom: null,
    errorText: null,
  });

  const selectedSegment = useMemo(
    () => bundle?.segments?.find((s) => s.id === selectedSegmentId) || null,
    [bundle, selectedSegmentId]
  );

  const hoveredSegment = useMemo(
    () => bundle?.segments?.find((s) => s.id === hoveredSegmentId) || null,
    [bundle, hoveredSegmentId]
  );

  // Scene & animation state held in refs so React UI updates never recreate WebGL
  const engineRef = useRef({
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    corridorGroup: null,
    highwayGroup: null,
    safetyZonesGroup: null,
    hoverGroup: null,
    liftGroup: null,
    topMesh: null,
    topMat: null,
    cutoutBbox: null,
    hiResUpgraded: false,
    segmentMeshes: new Map(), // segId -> { coreMesh, casingMesh, hitMesh }
    projector: null,
    baseBoundsRadius: 42,
    liftY: 0,
    targetLiftY: 0,
    camTween: null, // { targetPos, targetLookAt }
    isSoftwareGl: false,
    strataTex: null,
    shadowTex: null,
    corridorAbort: null,
    liftAbort: null,
    baseSatelliteInfo: null,
  });

  const stateRef = useRef({});
  stateRef.current = {
    bundle,
    selectedSegment,
    selectedSegmentId,
    hoveredSegment,
    hoveredSegmentId,
    colourMode,
    decisionFilter,
    useSyntheticSpeedDemo,
    showSafetyZones,
    showPois,
    showSchoolsHospitals,
    showJunctions,
    labelMode,
    labelFontSize,
    autoRotate3D,
    reducedMotionOverride,
    selectSegment,
    deselectSegment,
    setHoveredSegment,
    setAutoRotate3D,
    setCameraState,
    setImageryStatus,
  };

  // Mount Three.js WebGLRenderer, Lighting, RoomEnvironment & OrbitControls ONCE
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = mount.clientWidth || 960;
    const height = mount.clientHeight || 600;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor('#031C24', 1);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#031C24');
    scene.fog = new THREE.FogExp2('#031C24', 0.0034);

    // Studio environment map via RoomEnvironment (zero external assets)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(36, width / Math.max(1, height), 0.2, 650);
    camera.position.set(0, 34, 42);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.enableRotate = true;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.screenSpacePanning = false; // Pan slides cleanly along terrain horizontal plane
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI * 0.465; // Prevent camera from ever dropping below terrain!
    controls.minDistance = 4.5;
    controls.maxDistance = 165;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 0.7;

    // 3-point warm/cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight('#E3F6FF', '#0A2530', 1.0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF6E5', 1.5);
    keyLight.position.set(35, 65, 32);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 5;
      keyLight.shadow.camera.far = 190;
      const d = 65;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#35DFC0', 0.35);
    rimLight.position.set(-45, 22, -38);
    scene.add(rimLight);

    const corridorGroup = new THREE.Group();
    const highwayGroup = new THREE.Group();
    const safetyZonesGroup = new THREE.Group();
    const hoverGroup = new THREE.Group();
    const liftGroup = new THREE.Group();
    scene.add(corridorGroup, highwayGroup, safetyZonesGroup, hoverGroup, liftGroup);

    const strataTex = createStrataSideTexture();
    const shadowTex = createContactShadowTexture();

    const eng = engineRef.current;
    eng.renderer = renderer;
    eng.scene = scene;
    eng.camera = camera;
    eng.controls = controls;
    eng.corridorGroup = corridorGroup;
    eng.highwayGroup = highwayGroup;
    eng.safetyZonesGroup = safetyZonesGroup;
    eng.hoverGroup = hoverGroup;
    eng.liftGroup = liftGroup;
    eng.isSoftwareGl = isSoftwareGl;
    eng.strataTex = strataTex;
    eng.shadowTex = shadowTex;

    // Cancel camera tween & pause auto-rotate immediately when user manually orbits/pans/zooms
    const onControlStart = () => {
      eng.camTween = null;
      if (stateRef.current.autoRotate3D) {
        stateRef.current.setAutoRotate3D(false);
      }
    };
    controls.addEventListener('start', onControlStart);

    // Raycasting for clicking / double-clicking / hovering highway segments on the 3D terrain
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = null;
    let lastHoverTime = 0;

    const getHitSegmentId = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hitTargets = [];
      eng.segmentMeshes.forEach(({ hitMesh }) => {
        if (hitMesh) hitTargets.push(hitMesh);
      });
      if (!hitTargets.length) return null;

      const hits = raycaster.intersectObjects(hitTargets, false);
      return hits[0]?.object?.userData?.segmentId || null;
    };

    const onPointerDown = (e) => {
      pointerDownPos = { x: e.clientX, y: e.clientY, button: e.button };
    };

    const onPointerMove = (e) => {
      const now = performance.now();
      if (now - lastHoverTime < 45) return;
      lastHoverTime = now;
      const segId = getHitSegmentId(e.clientX, e.clientY);
      renderer.domElement.style.cursor = segId ? 'pointer' : 'grab';
      if (segId !== stateRef.current.hoveredSegmentId) {
        stateRef.current.setHoveredSegment(segId);
      }
    };

    const onPointerUp = (e) => {
      if (!pointerDownPos || pointerDownPos.button !== 0) return;
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      pointerDownPos = null;
      if (moved > 6) return; // Dragged to rotate/pan, not a click

      const segId = getHitSegmentId(e.clientX, e.clientY);
      if (segId) {
        stateRef.current.selectSegment(segId, { focusCamera: true });
      } else if (stateRef.current.selectedSegmentId) {
        // Clicking outside lowers the raised segment and restores full corridor view
        stateRef.current.deselectSegment();
      }
    };

    const onDblClick = (e) => {
      const segId = getHitSegmentId(e.clientX, e.clientY);
      if (segId) {
        stateRef.current.selectSegment(segId, { focusCamera: true });
      }
    };

    const onPointerLeave = () => {
      renderer.domElement.style.cursor = 'grab';
      if (stateRef.current.hoveredSegmentId) {
        stateRef.current.setHoveredSegment(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('dblclick', onDblClick);

    // Project 3D world coordinates to collision-free screen-space labels
    let lastOverlayTime = 0;
    const updateScreenOverlays = (force = false) => {
      const now = performance.now();
      if (!force && now - lastOverlayTime < 45) return;
      lastOverlayTime = now;

      const st = stateRef.current;
      const proj = eng.projector;
      if (!st.bundle || !proj) return;

      const w = renderer.domElement.clientWidth || 1;
      const h = renderer.domElement.clientHeight || 1;
      const candidates = [];

      const projectWorld = (wx, wy, wz) => {
        _v3.set(wx, wy, wz).project(camera);
        if (_v3.z > 1) return null; // behind camera
        return {
          x: (_v3.x * 0.5 + 0.5) * w,
          y: (-_v3.y * 0.5 + 0.5) * h,
        };
      };

      // 1. Selected raised segment floating label
      if (st.selectedSegment && st.labelMode !== 'hidden') {
        const [sx, sz] = proj.toXZ(st.selectedSegment.gpsMid[0], st.selectedSegment.gpsMid[1]);
        const pt = projectWorld(sx, eng.liftY + 0.35, sz);
        if (pt) {
          candidates.push({
            id: 'selected-seg-3d',
            kind: 'selected',
            priority: 100,
            text: `Seg ${st.selectedSegment.segmentNumber} · ${st.selectedSegment.roadContext}`,
            color: getSegmentColour(
              st.selectedSegment,
              st.colourMode,
              st.useSyntheticSpeedDemo
            ),
            x: pt.x,
            y: pt.y,
            stemHeight: 24,
          });
        }
      }

      // 2. Start & Destination labels
      if (st.labelMode === 'minimal' || st.labelMode === 'detailed') {
        const [sx0, sz0] = proj.toXZ(
          st.bundle.corridor.startCoord[0],
          st.bundle.corridor.startCoord[1]
        );
        const startPt = projectWorld(sx0, 0.7, sz0);
        if (startPt) {
          candidates.push({
            id: 'start-3d',
            kind: 'endpoint',
            priority: 82,
            text: st.bundle.corridor.startLabel,
            accent: '#35DFC0',
            x: startPt.x,
            y: startPt.y,
            stemHeight: 16,
          });
        }

        const [ex0, ez0] = proj.toXZ(
          st.bundle.corridor.endCoord[0],
          st.bundle.corridor.endCoord[1]
        );
        const endPt = projectWorld(ex0, 0.7, ez0);
        if (endPt) {
          candidates.push({
            id: 'end-3d',
            kind: 'endpoint',
            priority: 82,
            text: st.bundle.corridor.endLabel,
            accent: '#3478F6',
            x: endPt.x,
            y: endPt.y,
            stemHeight: 16,
          });
        }
      }

      // 3. Nearby mapped POIs (Schools, Hospitals, Junctions, Bus stops, Crossings)
      if (st.showPois) {
        st.bundle.landmarks.forEach((lm) => {
          const isSchoolOrHosp = lm.type === 'school' || lm.type === 'hospital';
          const isJunc = lm.type === 'junction';
          if (isSchoolOrHosp && !st.showSchoolsHospitals) return;
          if (isJunc && !st.showJunctions) return;

          const isNearSelected =
            st.selectedSegment &&
            Math.abs(lm.segmentNumber - st.selectedSegment.segmentNumber) <= 8;

          if (st.labelMode === 'selected' && !isNearSelected) return;
          if (st.selectedSegment && !isNearSelected && st.labelMode !== 'detailed') return;

          const [px, pz] = proj.toXZ(lm.gpsPos[0], lm.gpsPos[1]);
          const py =
            st.selectedSegment && Math.abs(lm.segmentNumber - st.selectedSegment.segmentNumber) <= 1
              ? eng.liftY + 0.2
              : 0.35;
          const pt = projectWorld(px, py, pz);
          if (!pt) return;

          const seg = st.bundle.segments.find((s) => s.segmentNumber === lm.segmentNumber);
          candidates.push({
            id: `poi3d-${lm.id}`,
            kind: 'poi',
            poiType: lm.type,
            priority: isNearSelected ? 90 : 50,
            text: lm.label,
            detail: lm.detail,
            segmentId: seg?.id || null,
            x: pt.x,
            y: pt.y,
            stemHeight: 14,
          });
        });
      }

      candidates.sort((a, b) => b.priority - a.priority);
      const accepted = [];
      const fontSize = st.labelFontSize || 11;
      const charW = fontSize * 0.62;
      const boxH = fontSize + 10;
      const resolved = [];

      for (const item of candidates) {
        if (item.x < 16 || item.x > w - 16 || item.y < 24 || item.y > h - 16) continue;
        const showText =
          item.kind === 'selected'
            ? st.labelMode !== 'hidden'
            : st.labelMode === 'detailed' || (st.labelMode === 'minimal' && item.priority >= 80) || (st.labelMode === 'selected' && item.priority >= 90);
        const labelW = showText
          ? Math.min(205, Math.max(48, item.text.length * charW + (item.kind === 'poi' ? 28 : 18)))
          : 22;
        const labelH = showText ? boxH : 22;
        const bottomY = item.y - item.stemHeight;

        const box = {
          left: item.x - labelW / 2 - 5,
          right: item.x + labelW / 2 + 5,
          top: bottomY - labelH - 5,
          bottom: bottomY + 5,
        };

        const collides = accepted.some(
          (b) => !(box.right < b.left || box.left > b.right || box.bottom < b.top || box.top > b.bottom)
        );
        if (collides) continue;
        accepted.push(box);
        resolved.push({ ...item, showText });
      }

      setScreenOverlays(resolved);

      // Project synchronised hover tooltip cleanly above hovered 3D segment
      if (st.hoveredSegment) {
        const hSeg = st.hoveredSegment;
        const [hx, hz] = proj.toXZ(hSeg.gpsMid[0], hSeg.gpsMid[1]);
        const hy = hSeg.id === st.selectedSegmentId ? eng.liftY + 0.55 : 0.45;
        const hPt = projectWorld(hx, hy, hz);
        if (hPt && hPt.x >= 16 && hPt.x <= w - 16 && hPt.y >= 24 && hPt.y <= h - 16) {
          setHoverTooltip3D({
            x: Math.max(124, Math.min(w - 124, hPt.x)),
            y: hPt.y,
            placeBelow: hPt.y < 140,
            segment: hSeg,
            color: getSegmentColour(hSeg, st.colourMode, st.useSyntheticSpeedDemo),
            meta: DECISION_META[hSeg.decision] || DECISION_META.CANNOT_ASSESS,
          });
        } else {
          setHoverTooltip3D(null);
        }
      } else {
        setHoverTooltip3D(null);
      }
    };

    // Main animation loop (handles smooth damping, auto-rotate, elevation lift, and camera glide)
    let rafId = 0;
    let lastTs = performance.now();
    let lastCamTelemetry = 0;

    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      // 1. Smoothly animate raised selected geographical polygon height
      const liftLambda = stateRef.current.reducedMotionOverride ? 60 : 6.5;
      if (Math.abs(eng.liftY - eng.targetLiftY) > 0.002) {
        eng.liftY = THREE.MathUtils.damp(eng.liftY, eng.targetLiftY, liftLambda, dt);
        if (eng.liftGroup.userData.deckGroup) {
          eng.liftGroup.userData.deckGroup.position.y = eng.liftY;
        }
        if (eng.liftGroup.userData.shadowMesh) {
          const ratio = Math.min(1, eng.liftY / Math.max(0.01, LIFT_TARGET_HEIGHT));
          eng.liftGroup.userData.shadowMesh.material.opacity = 0.48 * ratio;
          eng.liftGroup.userData.shadowMesh.scale.setScalar(1 + ratio * 0.06);
        }
      } else if (eng.targetLiftY === 0 && eng.liftGroup.children.length > 0 && !stateRef.current.selectedSegmentId) {
        // Lowered cleanly back to ground -> dispose temporary lift mesh
        while (eng.liftGroup.children.length > 0) {
          const child = eng.liftGroup.children[0];
          eng.liftGroup.remove(child);
          disposeObject3D(child);
        }
        eng.liftGroup.userData = {};
      }

      // 2. Smoothly glide camera & OrbitControls target when a preset/segment focus is active
      if (eng.camTween) {
        const camLambda = stateRef.current.reducedMotionOverride ? 60 : 5.2;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, eng.camTween.targetPos.x, camLambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, eng.camTween.targetPos.y, camLambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, eng.camTween.targetPos.z, camLambda, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, eng.camTween.targetLookAt.x, camLambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, eng.camTween.targetLookAt.y, camLambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, eng.camTween.targetLookAt.z, camLambda, dt);

        if (
          camera.position.distanceTo(eng.camTween.targetPos) < 0.08 &&
          controls.target.distanceTo(eng.camTween.targetLookAt) < 0.08
        ) {
          eng.camTween = null;
        }
      }

      controls.autoRotate = Boolean(stateRef.current.autoRotate3D) && !isSoftwareGl;
      controls.update();

      // Report live camera bearing & inclination + dynamic close-zoom texture detail upgrade
      if (now - lastCamTelemetry > 110) {
        lastCamTelemetry = now;
        _v3b.copy(camera.position).sub(controls.target);
        _spherical.setFromVector3(_v3b);
        const pitchDeg = Math.round(THREE.MathUtils.radToDeg(_spherical.phi));
        const bearingDeg = Math.round(THREE.MathUtils.radToDeg(_spherical.theta));
        stateRef.current.setCameraState({
          zoom: Number(Math.max(10, 18.5 - Math.log2(Math.max(4, _spherical.radius) / 3.5)).toFixed(1)),
          bearing: bearingDeg,
          pitch: Math.max(0, Math.min(85, pitchDeg)),
        });

        // Dynamic texture detail upgrade when zooming closer onto the floating corridor
        if (
          !eng.hiResUpgraded &&
          eng.baseSatelliteInfo?.ok &&
          (eng.baseSatelliteInfo.zoom || 15) < 16 &&
          eng.cutoutBbox &&
          eng.topMesh &&
          eng.topMat &&
          eng.projector &&
          _spherical.radius < (eng.baseBoundsRadius || 42) * 0.62
        ) {
          eng.hiResUpgraded = true;
          loadGeoreferencedPolygonTexture(eng.cutoutBbox, {
            targetZoom: 16.5,
            maxTiles: 48,
            maxAnisotropy: eng.renderer?.capabilities?.getMaxAnisotropy?.() || 8,
            signal: eng.corridorAbort?.signal,
          }).then((hiRes) => {
            if (!hiRes?.ok || hiRes.aborted || !eng.topMesh || !eng.topMat || !eng.projector) return;
            const posAttr = eng.topMesh.geometry.attributes.position;
            const uvs = new Float32Array(posAttr.count * 2);
            for (let i = 0; i < posAttr.count; i++) {
              const [lon, lat] = eng.projector.toLonLat(posAttr.getX(i), posAttr.getZ(i));
              const [mx, my] = lonLatToUnitMercator(lon, lat);
              const [u, v] = hiRes.unitMercatorToUv(mx, my);
              uvs[i * 2] = u;
              uvs[i * 2 + 1] = v;
            }
            eng.topMesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
            eng.topMesh.geometry.attributes.uv.needsUpdate = true;
            eng.topMat.map?.dispose?.();
            eng.topMat.map = hiRes.texture;
            eng.topMat.needsUpdate = true;
            eng.baseSatelliteInfo = hiRes;
            setTwinStatus((s) => ({ ...s, baseZoom: hiRes.zoom, providerName: hiRes.providerName }));
          });
        }
      }

      renderer.render(scene, camera);
      updateScreenOverlays();
    };

    rafId = requestAnimationFrame(tick);

    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        const w = mount.clientWidth || 1;
        const h = mount.clientHeight || 1;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        updateScreenOverlays(true);
      });
    });
    ro.observe(mount);

    return () => {
      cancelAnimationFrame(rafId);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('dblclick', onDblClick);
      eng.corridorAbort?.abort();
      eng.liftAbort?.abort();
      disposeObject3D(corridorGroup);
      disposeObject3D(highwayGroup);
      disposeObject3D(safetyZonesGroup);
      disposeObject3D(hoverGroup);
      disposeObject3D(liftGroup);
      strataTex.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Build Floating Irregular Corridor Terrain Model + Full Curved OSM Highway when `bundle` changes
  useEffect(() => {
    const eng = engineRef.current;
    if (!bundle || !eng.scene) return;

    eng.corridorAbort?.abort();
    const abortCtrl = new AbortController();
    eng.corridorAbort = abortCtrl;

    // Clear previous corridor meshes cleanly
    while (eng.corridorGroup.children.length > 0) {
      const c = eng.corridorGroup.children[0];
      eng.corridorGroup.remove(c);
      disposeObject3D(c);
    }
    while (eng.highwayGroup.children.length > 0) {
      const c = eng.highwayGroup.children[0];
      eng.highwayGroup.remove(c);
      disposeObject3D(c);
    }
    while (eng.safetyZonesGroup.children.length > 0) {
      const c = eng.safetyZonesGroup.children[0];
      eng.safetyZonesGroup.remove(c);
      disposeObject3D(c);
    }
    eng.segmentMeshes.clear();

    const [lon0, lat0] = bundle.corridor.centerGps;
    const metersPerDegLat = 111132.95;
    const metersPerDegLon = 111319.49 * Math.cos((lat0 * Math.PI) / 180);

    const projector = {
      toXZ(lon, lat) {
        return [
          (lon - lon0) * metersPerDegLon * WORLD_SCALE,
          -(lat - lat0) * metersPerDegLat * WORLD_SCALE,
        ];
      },
      toLonLat(wx, wz) {
        return [
          lon0 + wx / (metersPerDegLon * WORLD_SCALE),
          lat0 - wz / (metersPerDegLat * WORLD_SCALE),
        ];
      },
    };
    eng.projector = projector;

    // Compute corridor bounding box & world span for initial framing
    const cutoutPoly = bundle.regionalCutoutPolygon;
    const ring = cutoutPoly.geometry.coordinates[0];
    const cutoutBbox = turf.bbox(cutoutPoly);
    const [minX, minZ] = projector.toXZ(cutoutBbox[0], cutoutBbox[3]);
    const [maxX, maxZ] = projector.toXZ(cutoutBbox[2], cutoutBbox[1]);
    const spanX = Math.abs(maxX - minX);
    const spanZ = Math.abs(maxZ - minZ);
    const radius = Math.max(spanX, spanZ) * 0.52;
    eng.baseBoundsRadius = radius;
    eng.cutoutBbox = cutoutBbox;
    eng.hiResUpgraded = false;

    // Larger, closer isometric framing so the geographical island fills the workspace cleanly
    const initDist = radius * 1.06;
    eng.camTween = {
      targetPos: new THREE.Vector3(-initDist * 0.22, initDist * 0.62, initDist * 0.72),
      targetLookAt: new THREE.Vector3(0, 0, 0),
    };

    // 1. Soft grounded contact shadow plane underneath floating land cutout
    const shadowGeo = new THREE.PlaneGeometry(spanX * 1.4, spanZ * 1.4);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: eng.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.set(0, -BASE_SLAB_THICKNESS - 0.55, 0);
    eng.corridorGroup.add(shadowPlane);

    // 2. Terrain slab geometry (kept hidden until verified satellite imagery is applied — never left as blank grey!)
    const identityUv = () => [0.5, 0.5];
    const initialPoly = buildTexturedGeoPolygon(ring, projector, identityUv, BASE_SLAB_THICKNESS);

    const topMat = new THREE.MeshStandardMaterial({
      color: '#122D36',
      roughness: 0.86,
      metalness: 0.04,
    });
    const topMesh = new THREE.Mesh(initialPoly.topGeo, topMat);
    topMesh.receiveShadow = true;
    eng.corridorGroup.add(topMesh);
    eng.topMesh = topMesh;
    eng.topMat = topMat;

    const sideMat = new THREE.MeshStandardMaterial({
      map: eng.strataTex,
      roughness: 0.9,
      metalness: 0.08,
    });
    const sideMesh = new THREE.Mesh(initialPoly.sideGeo, sideMat);
    sideMesh.castShadow = !eng.isSoftwareGl;
    sideMesh.receiveShadow = true;
    eng.corridorGroup.add(sideMesh);

    // Subtle glowing mint rim tracing the irregular cutout silhouette
    const rimGeo = new THREE.BufferGeometry().setFromPoints(initialPoly.perimeterPoints);
    const rimMat = new THREE.LineBasicMaterial({
      color: '#35DFC0',
      transparent: true,
      opacity: 0.45,
    });
    const rimLine = new THREE.Line(rimGeo, rimMat);
    eng.corridorGroup.add(rimLine);
    eng.corridorGroup.visible = true;

    // 3. Load genuine georeferenced satellite photography using the verified active provider
    setNoticeDismissed(false);
    setTwinStatus((s) => ({
      ...s,
      baseState: 'loading',
      errorText: null,
      primaryNotice: null,
    }));
    setImageryStatus({
      satelliteLoadState: 'loading',
      satelliteErrorCategory: null,
      warning: null,
    });

    loadGeoreferencedPolygonTexture(cutoutBbox, {
      targetZoom: 16.0,
      maxTiles: 36,
      maxAnisotropy: eng.renderer?.capabilities?.getMaxAnisotropy?.() || 8,
      signal: abortCtrl.signal,
      forceRefresh: imageryRetrySeq > 0,
    }).then((res) => {
      if (abortCtrl.signal.aborted || res?.aborted) return;
      if (!res?.ok) {
        const msg = res?.error || 'Satellite imagery unavailable for 3D texture.';
        // Never leave a blank grey slab visible when satellite photography cannot load!
        eng.corridorGroup.visible = false;
        eng.highwayGroup.visible = false;
        setTwinStatus((s) => ({
          ...s,
          baseState: 'error',
          errorText: msg,
          primaryNotice: res?.primaryNotice || null,
        }));
        setImageryStatus({
          satelliteLoadState: 'error',
          satelliteErrorCategory: msg,
          warning: msg,
        });
        return;
      }

      // Rebuild exact georeferenced UV coordinates for the top terrain mesh!
      const posAttr = topMesh.geometry.attributes.position;
      const uvs = new Float32Array(posAttr.count * 2);
      for (let i = 0; i < posAttr.count; i++) {
        const [lon, lat] = projector.toLonLat(posAttr.getX(i), posAttr.getZ(i));
        const [mx, my] = lonLatToUnitMercator(lon, lat);
        const [u, v] = res.unitMercatorToUv(mx, my);
        uvs[i * 2] = u;
        uvs[i * 2 + 1] = v;
      }
      topMesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      topMesh.geometry.attributes.uv.needsUpdate = true;

      topMat.map = res.texture;
      topMat.color.set('#FFFFFF');
      topMat.roughness = 0.84;
      topMat.needsUpdate = true;
      eng.corridorGroup.visible = true;
      eng.highwayGroup.visible = true;

      eng.baseSatelliteInfo = res;
      setTwinStatus((s) => ({
        ...s,
        baseState: 'ready',
        baseZoom: res.zoom,
        providerName: res.providerName,
        primaryNotice: res.primaryNotice || null,
        errorText: null,
      }));
      setImageryStatus({
        provider: res.providerName,
        attribution: res.attribution,
        primaryProviderNotice: res.primaryNotice || null,
        activeTileZoom: res.zoom,
        satelliteLoadState: 'loaded',
        satelliteTilesLoaded: res.loadedCount,
        satelliteErrorCategory: null,
        warning: null,
      });
    });

    // 4. Build Complete Curved OSM Highway Segments (casing + coloured ribbons + generous raycast hit ribbons)
    const st = stateRef.current;
    bundle.segments.forEach((seg) => {
      const segColor = getSegmentColour(seg, st.colourMode, st.useSyntheticSpeedDemo);

      const casingGeo = buildRoadRibbonGeometry(seg.coordinates, projector, 0.34, 0.045);
      const coreGeo = buildRoadRibbonGeometry(seg.coordinates, projector, 0.22, 0.068);
      const hitGeo = buildRoadRibbonGeometry(seg.coordinates, projector, 0.72, 0.09);

      if (!casingGeo || !coreGeo || !hitGeo) return;

      const casingMat = new THREE.MeshBasicMaterial({
        color: '#031C24',
        transparent: true,
        opacity: 0.9,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const casingMesh = new THREE.Mesh(casingGeo, casingMat);

      const coreMat = new THREE.MeshBasicMaterial({
        color: segColor,
        transparent: true,
        opacity: 0.96,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);

      const hitMat = new THREE.MeshBasicMaterial({
        visible: false,
      });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData = { segmentId: seg.id };

      eng.highwayGroup.add(casingMesh, coreMesh, hitMesh);
      eng.segmentMeshes.set(seg.id, { casingMesh, coreMesh, hitMesh, seg });
    });

    // 5. Subtle Directional Arrow Chevrons along the curved corridor
    const chevronGeo = new THREE.ConeGeometry(0.16, 0.42, 3);
    chevronGeo.rotateX(Math.PI / 2);
    const chevronMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.78,
    });
    for (let i = 3; i < bundle.segments.length - 1; i += 5) {
      const seg = bundle.segments[i];
      const [x0, z0] = projector.toXZ(seg.gpsStart[0], seg.gpsStart[1]);
      const [x1, z1] = projector.toXZ(seg.gpsEnd[0], seg.gpsEnd[1]);
      const [xm, zm] = projector.toXZ(seg.gpsMid[0], seg.gpsMid[1]);
      const arrow = new THREE.Mesh(chevronGeo, chevronMat);
      arrow.position.set(xm, 0.11, zm);
      arrow.lookAt(x1, 0.11, z1);
      eng.highwayGroup.add(arrow);
    }

    // 6. Distinctive Start & Destination Markers (3-part composite pin: base ring + stem + orb)
    const addEndpointMarker = (coord, accentHex) => {
      const [x, z] = projector.toXZ(coord[0], coord[1]);
      const pinGroup = new THREE.Group();
      pinGroup.position.set(x, 0.05, z);

      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.52, 24),
        new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide })
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.03;

      const stemMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.85, 10),
        new THREE.MeshStandardMaterial({ color: '#F4F8FA', roughness: 0.3, metalness: 0.4 })
      );
      stemMesh.position.y = 0.45;

      const headMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 16, 16),
        new THREE.MeshStandardMaterial({
          color: accentHex,
          emissive: accentHex,
          emissiveIntensity: 0.35,
          roughness: 0.25,
          metalness: 0.15,
        })
      );
      headMesh.position.y = 0.96;

      pinGroup.add(ringMesh, stemMesh, headMesh);
      eng.highwayGroup.add(pinGroup);
    };

    addEndpointMarker(bundle.corridor.startCoord, '#35DFC0');
    addEndpointMarker(bundle.corridor.endCoord, '#3478F6');

    // 7. Safety Review Zone Outlines
    bundle.safetyZones.forEach((zone) => {
      const zRing = zone.polygon?.geometry?.coordinates?.[0];
      if (!zRing?.length) return;
      const pts = zRing.map(([lon, lat]) => {
        const [x, z] = projector.toXZ(lon, lat);
        return new THREE.Vector3(x, 0.09, z);
      });
      const zColor = DECISION_META[zone.severity]?.color || '#FFB547';
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: zColor, transparent: true, opacity: 0.65 })
      );
      eng.safetyZonesGroup.add(line);
    });
  }, [bundle, imageryRetrySeq, setImageryStatus]);

  // Sync highway segment colours, dimming, 3D hover area/markers & safety zone visibility dynamically
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng.segmentMeshes.size) return;

    const hasSelection = Boolean(selectedSegmentId);
    const hasHover = Boolean(hoveredSegmentId);

    eng.segmentMeshes.forEach(({ coreMesh, casingMesh, seg }, segId) => {
      const isSel = segId === selectedSegmentId;
      const isHov = segId === hoveredSegmentId;
      const isFilteredOut = decisionFilter !== 'ALL' && seg.decision !== decisionFilter && !isSel;
      const dimmed =
        isFilteredOut ||
        (hasSelection && !isSel && !isHov) ||
        (hasHover && !isHov && !isSel);

      const color = getSegmentColour(seg, colourMode, useSyntheticSpeedDemo);
      coreMesh.material.color.set(color);
      coreMesh.material.opacity = isSel ? 0.18 : isHov ? 1 : dimmed ? 0.36 : 0.96;
      casingMesh.material.opacity = isSel ? 0.15 : isHov ? 0.96 : dimmed ? 0.3 : 0.88;
    });

    if (eng.safetyZonesGroup) {
      eng.safetyZonesGroup.visible = Boolean(showSafetyZones);
    }

    // Build 3D synchronised hover highlight (enlarged ribbon + white outline + start/end markers + geographical buffer ring)
    if (eng.hoverGroup) {
      while (eng.hoverGroup.children.length > 0) {
        const c = eng.hoverGroup.children[0];
        eng.hoverGroup.remove(c);
        disposeObject3D(c);
      }

      if (hoveredSegment && eng.projector) {
        const segColor = getSegmentColour(hoveredSegment, colourMode, useSyntheticSpeedDemo);
        const yOff = hoveredSegment.id === selectedSegmentId ? eng.liftY + 0.08 : 0.08;

        // 1. White outer highlight casing + enlarged 1.8x coloured ribbon
        const whiteGeo = buildRoadRibbonGeometry(hoveredSegment.coordinates, eng.projector, 0.56, yOff + 0.01);
        const coreGeo = buildRoadRibbonGeometry(hoveredSegment.coordinates, eng.projector, 0.4, yOff + 0.03);
        if (whiteGeo && coreGeo) {
          eng.hoverGroup.add(
            new THREE.Mesh(
              whiteGeo,
              new THREE.MeshBasicMaterial({ color: '#FFFFFF', polygonOffset: true, polygonOffsetFactor: -3 })
            ),
            new THREE.Mesh(
              coreGeo,
              new THREE.MeshBasicMaterial({ color: segColor, polygonOffset: true, polygonOffsetFactor: -4 })
            )
          );
        }

        // 2. Start & end circular markers on the hovered road section
        [hoveredSegment.gpsStart, hoveredSegment.gpsEnd].forEach((coord) => {
          const [mx, mz] = eng.projector.toXZ(coord[0], coord[1]);
          const dotOuter = new THREE.Mesh(
            new THREE.CircleGeometry(0.32, 20),
            new THREE.MeshBasicMaterial({ color: '#FFFFFF', side: THREE.DoubleSide })
          );
          dotOuter.rotation.x = -Math.PI / 2;
          dotOuter.position.set(mx, yOff + 0.045, mz);

          const dotInner = new THREE.Mesh(
            new THREE.CircleGeometry(0.22, 20),
            new THREE.MeshBasicMaterial({ color: segColor, side: THREE.DoubleSide })
          );
          dotInner.rotation.x = -Math.PI / 2;
          dotInner.position.set(mx, yOff + 0.055, mz);
          eng.hoverGroup.add(dotOuter, dotInner);
        });

        // 3. Highlight the actual geographical surrounding area of the hovered segment
        if (hoveredSegment.id !== selectedSegmentId) {
          const areaPoly = turf.buffer(
            hoveredSegment.lineFeature,
            Math.max(0.065, ((hoveredSegment.bufferRadiusMeters || 55) / 1000) * 1.25),
            { units: 'kilometers', steps: 18 }
          );
          const aRing = areaPoly.geometry.coordinates[0];
          const aPts = aRing.map(([lon, lat]) => {
            const [ax, az] = eng.projector.toXZ(lon, lat);
            return new THREE.Vector3(ax, 0.11, az);
          });
          const aCurve = new THREE.CatmullRomCurve3(aPts, true);
          const aTube = new THREE.TubeGeometry(aCurve, 64, 0.045, 6, true);
          eng.hoverGroup.add(
            new THREE.Mesh(
              aTube,
              new THREE.MeshBasicMaterial({ color: segColor, transparent: true, opacity: 0.9 })
            )
          );
        }
      }
    }
  }, [
    bundle,
    selectedSegmentId,
    hoveredSegment,
    hoveredSegmentId,
    colourMode,
    decisionFilter,
    useSyntheticSpeedDemo,
    showSafetyZones,
  ]);

  // SIGNATURE GEOGRAPHICAL SEGMENT POP-UP (Section 5)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng.scene || !eng.projector) return;

    eng.liftAbort?.abort();

    if (!selectedSegment) {
      eng.targetLiftY = 0;
      setTwinStatus((s) => ({ ...s, liftState: 'idle', liftZoom: null }));
      setImageryStatus({ elevatedTextureStatus: 'idle' });
      return;
    }

    // Clear previous lifted polygon cleanly before transitioning to the new segment
    while (eng.liftGroup.children.length > 0) {
      const child = eng.liftGroup.children[0];
      eng.liftGroup.remove(child);
      disposeObject3D(child);
    }
    eng.liftGroup.userData = {};

    const abortCtrl = new AbortController();
    eng.liftAbort = abortCtrl;

    // 1. Build adaptive geographical buffer polygon around the selected curved road segment
    const adaptiveRadiusKm = Math.max(0.085, (selectedSegment.bufferRadiusMeters || 65) / 1000 * 1.45);
    const bufPoly = turf.buffer(selectedSegment.lineFeature, adaptiveRadiusKm, {
      units: 'kilometers',
      steps: 24,
    });
    const ring = bufPoly.geometry.coordinates[0];
    const polyBbox = turf.bbox(bufPoly);
    const segColor = getSegmentColour(selectedSegment, colourMode, useSyntheticSpeedDemo);

    // Use existing base corridor texture immediately while native Z18 close-up texture loads!
    const fallbackUv = eng.baseSatelliteInfo?.unitMercatorToUv || (() => [0.5, 0.5]);
    const built = buildTexturedGeoPolygon(ring, eng.projector, fallbackUv, LIFT_SLAB_THICKNESS);

    // Soft ground shadow directly beneath the lifted geographical slice
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#010C12',
      transparent: true,
      opacity: 0.01,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(built.topGeo.clone(), shadowMat);
    shadowMesh.position.y = 0.032;
    eng.liftGroup.add(shadowMesh);

    // Lifted deck container (animated smoothly along +Y)
    const deckGroup = new THREE.Group();
    deckGroup.position.y = 0;

    const topMat = new THREE.MeshStandardMaterial({
      map: eng.baseSatelliteInfo?.texture || null,
      color: eng.baseSatelliteInfo?.texture ? '#FFFFFF' : '#1E3C45',
      roughness: 0.82,
      metalness: 0.04,
    });
    const topMesh = new THREE.Mesh(built.topGeo, topMat);
    topMesh.castShadow = !eng.isSoftwareGl;
    topMesh.receiveShadow = true;

    const sideMat = new THREE.MeshStandardMaterial({
      map: eng.strataTex,
      roughness: 0.9,
      metalness: 0.08,
    });
    const sideMesh = new THREE.Mesh(built.sideGeo, sideMat);

    // Illuminated decision-coloured perimeter glowing rim around the irregular polygon
    const borderCurve = new THREE.CatmullRomCurve3(built.perimeterPoints, true);
    const borderTubeGeo = new THREE.TubeGeometry(borderCurve, 96, 0.055, 8, true);
    const borderMat = new THREE.MeshBasicMaterial({ color: segColor });
    const borderMesh = new THREE.Mesh(borderTubeGeo, borderMat);
    borderMesh.position.y = 0.03;

    // Highlighted curved highway riding right on top of the raised geographical deck!
    const liftedCasingGeo = buildRoadRibbonGeometry(selectedSegment.coordinates, eng.projector, 0.36, 0.05);
    const liftedCoreGeo = buildRoadRibbonGeometry(selectedSegment.coordinates, eng.projector, 0.24, 0.075);
    const liftedCasing = new THREE.Mesh(
      liftedCasingGeo,
      new THREE.MeshBasicMaterial({ color: '#031C24', polygonOffset: true, polygonOffsetFactor: -1 })
    );
    const liftedCore = new THREE.Mesh(
      liftedCoreGeo,
      new THREE.MeshBasicMaterial({ color: segColor, polygonOffset: true, polygonOffsetFactor: -2 })
    );

    deckGroup.add(topMesh, sideMesh, borderMesh, liftedCasing, liftedCore);
    eng.liftGroup.add(deckGroup);
    eng.liftGroup.userData = { deckGroup, shadowMesh };

    // Animate upwards smoothly from ground!
    eng.liftY = 0;
    eng.targetLiftY = LIFT_TARGET_HEIGHT;

    // Smoothly glide camera toward the raised geographical piece (preserving user's current orbit azimuth!)
    const [cx, cz] = eng.projector.toXZ(selectedSegment.gpsMid[0], selectedSegment.gpsMid[1]);
    _v3b.copy(eng.camera.position).sub(eng.controls.target);
    _spherical.setFromVector3(_v3b);
    const targetRadius = Math.max(9.5, Math.min(15.5, adaptiveRadiusKm * 10 * 11.5));
    const targetPhi = Math.max(0.55, Math.min(1.08, _spherical.phi || 0.88));
    _spherical.radius = targetRadius;
    _spherical.phi = targetPhi;
    _v3.setFromSpherical(_spherical);

    const lookAt = new THREE.Vector3(cx, LIFT_TARGET_HEIGHT * 0.65, cz);
    eng.camTween = {
      targetPos: lookAt.clone().add(_v3),
      targetLookAt: lookAt,
    };

    // Load crisp native Z18 satellite imagery specifically for the elevated polygon!
    setTwinStatus((s) => ({ ...s, liftState: 'loading' }));
    setImageryStatus({ elevatedTextureStatus: 'loading' });

    loadGeoreferencedPolygonTexture(polyBbox, {
      targetZoom: 18,
      maxAnisotropy: eng.renderer?.capabilities?.getMaxAnisotropy?.() || 8,
      signal: abortCtrl.signal,
    }).then((res) => {
      if (abortCtrl.signal.aborted || res?.aborted) return;
      if (!res?.ok) {
        setTwinStatus((s) => ({ ...s, liftState: 'error' }));
        setImageryStatus({
          elevatedTextureStatus: 'error',
          warning: res?.error || 'Native close-up satellite imagery unavailable.',
        });
        return;
      }

      const posAttr = topMesh.geometry.attributes.position;
      const uvs = new Float32Array(posAttr.count * 2);
      for (let i = 0; i < posAttr.count; i++) {
        const [lon, lat] = eng.projector.toLonLat(posAttr.getX(i), posAttr.getZ(i));
        const [mx, my] = lonLatToUnitMercator(lon, lat);
        const [u, v] = res.unitMercatorToUv(mx, my);
        uvs[i * 2] = u;
        uvs[i * 2 + 1] = v;
      }
      topMesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      topMesh.geometry.attributes.uv.needsUpdate = true;

      topMat.map = res.texture;
      topMat.color.set('#FFFFFF');
      topMat.needsUpdate = true;

      setTwinStatus((s) => ({ ...s, liftState: 'ready', liftZoom: res.zoom }));
      setImageryStatus({
        elevatedTextureStatus: 'ready',
        activeTileZoom: res.zoom,
      });
    });

    return () => {
      abortCtrl.abort();
    };
  }, [selectedSegment, colourMode, useSyntheticSpeedDemo, setImageryStatus]);

  // Execute all 12 3D Orbit & Camera Controls commands cleanly
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng.camera || !eng.controls || !cameraCommand?.seq) return;

    const { camera, controls } = eng;
    _v3b.copy(camera.position).sub(controls.target);
    _spherical.setFromVector3(_v3b);

    const radius = eng.baseBoundsRadius || 42;
    const type = cameraCommand.type;

    if (type === 'zoomIn') {
      _spherical.radius = Math.max(controls.minDistance, _spherical.radius * 0.78);
      eng.camTween = {
        targetPos: controls.target.clone().add(_v3.setFromSpherical(_spherical)),
        targetLookAt: controls.target.clone(),
      };
    } else if (type === 'zoomOut') {
      _spherical.radius = Math.min(controls.maxDistance, _spherical.radius * 1.28);
      eng.camTween = {
        targetPos: controls.target.clone().add(_v3.setFromSpherical(_spherical)),
        targetLookAt: controls.target.clone(),
      };
    } else if (type === 'rotateLeft') {
      _spherical.theta -= THREE.MathUtils.degToRad(30);
      eng.camTween = {
        targetPos: controls.target.clone().add(_v3.setFromSpherical(_spherical)),
        targetLookAt: controls.target.clone(),
      };
    } else if (type === 'rotateRight') {
      _spherical.theta += THREE.MathUtils.degToRad(30);
      eng.camTween = {
        targetPos: controls.target.clone().add(_v3.setFromSpherical(_spherical)),
        targetLookAt: controls.target.clone(),
      };
    } else if (type === 'tiltUp') {
      _spherical.phi = Math.max(controls.minPolarAngle + 0.05, _spherical.phi - THREE.MathUtils.degToRad(14));
      eng.camTween = {
        targetPos: controls.target.clone().add(_v3.setFromSpherical(_spherical)),
        targetLookAt: controls.target.clone(),
      };
    } else if (type === 'tiltDown') {
      _spherical.phi = Math.min(controls.maxPolarAngle - 0.04, _spherical.phi + THREE.MathUtils.degToRad(14));
      eng.camTween = {
        targetPos: controls.target.clone().add(_v3.setFromSpherical(_spherical)),
        targetLookAt: controls.target.clone(),
      };
    } else if (type === 'topView') {
      _spherical.phi = 0.1;
      eng.camTween = {
        targetPos: controls.target.clone().add(_v3.setFromSpherical(_spherical)),
        targetLookAt: controls.target.clone(),
      };
    } else if (type === 'isometricView') {
      _spherical.phi = THREE.MathUtils.degToRad(50);
      _spherical.theta = THREE.MathUtils.degToRad(-28);
      eng.camTween = {
        targetPos: controls.target.clone().add(_v3.setFromSpherical(_spherical)),
        targetLookAt: controls.target.clone(),
      };
    } else if (type === 'resetNorth') {
      _spherical.theta = 0;
      eng.camTween = {
        targetPos: controls.target.clone().add(_v3.setFromSpherical(_spherical)),
        targetLookAt: controls.target.clone(),
      };
    } else if (type === 'fitCorridor') {
      const dist = radius * 1.06;
      eng.camTween = {
        targetPos: new THREE.Vector3(-dist * 0.22, dist * 0.62, dist * 0.72),
        targetLookAt: new THREE.Vector3(0, 0, 0),
      };
    }
  }, [cameraCommand]);

  return (
    <div
      ref={wrapperRef}
      className="relative h-full w-full overflow-hidden bg-[#031C24] select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 44%, #08303B 0%, #031C24 66%, #021319 100%)',
      }}
    >
      {/* Dedicated Three.js 3D Digital Twin WebGL Canvas */}
      <div ref={canvasMountRef} className="h-full w-full" />

      {/* Collision-Free Projected Constant-Size Screen-Space Labels & Nearby POIs */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {screenOverlays.map((item) => {
          if (item.kind === 'selected') {
            return (
              <div
                key={item.id}
                style={{ left: `${item.x}px`, top: `${item.y}px` }}
                className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
              >
                <div
                  style={{ fontSize: `${labelFontSize}px` }}
                  className="flex items-center gap-1.5 rounded-lg border border-white/25 bg-[#041B23]/95 px-2.5 py-1 font-semibold leading-none text-[#F4F8FA] shadow-xl whitespace-nowrap"
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.text}</span>
                </div>
                <div style={{ height: `${item.stemHeight}px` }} className="w-px bg-white/80" />
                <div className="h-1.5 w-1.5 -mt-0.5 rounded-full bg-white" />
              </div>
            );
          }

          if (item.kind === 'endpoint') {
            if (!item.showText) return null;
            return (
              <div
                key={item.id}
                style={{ left: `${item.x}px`, top: `${item.y}px` }}
                className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
              >
                <div
                  style={{ fontSize: `${labelFontSize}px` }}
                  className="flex items-center gap-1.5 rounded-md border border-white/18 bg-[#041B23]/92 px-2 py-0.5 font-semibold leading-tight text-[#F4F8FA] shadow whitespace-nowrap"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: item.accent }}
                  />
                  <span>{item.text}</span>
                </div>
                <div style={{ height: `${item.stemHeight}px` }} className="w-px bg-white/60" />
              </div>
            );
          }

          return (
            <div
              key={item.id}
              style={{ left: `${item.x}px`, top: `${item.y}px` }}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
            >
              <button
                type="button"
                title={`${item.text} — ${item.detail}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (item.segmentId) selectSegment(item.segmentId, { focusCamera: true });
                }}
                style={{ fontSize: `${labelFontSize}px`, lineHeight: 1.15 }}
                className="flex items-center gap-1 rounded-md border border-white/18 bg-[#041B23]/92 px-1.5 py-0.5 text-[#E8F5F7] shadow transition-colors hover:border-[#35DFC0]/70 hover:text-white cursor-pointer whitespace-nowrap"
              >
                <PoiBadgeIcon type={item.poiType} />
                {item.showText && <span>{item.text}</span>}
              </button>
              <div style={{ height: `${item.stemHeight}px` }} className="w-px bg-white/45" />
            </div>
          );
        })}
        {/* Synchronised 3D Geographical Hover Tooltip */}
        {hoverTooltip3D && (
          <div
            style={{
              left: `${hoverTooltip3D.x}px`,
              top: `${hoverTooltip3D.placeBelow ? hoverTooltip3D.y + 18 : hoverTooltip3D.y - 20}px`,
            }}
            className={`absolute z-30 -translate-x-1/2 ${
              hoverTooltip3D.placeBelow ? 'translate-y-0' : '-translate-y-full'
            }`}
          >
            <div className="min-w-[216px] max-w-[254px] rounded-xl border border-white/25 bg-[#031C24]/96 px-3 py-2 text-[#F4F8FA] shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0 ring-2 ring-white/50"
                    style={{ backgroundColor: hoverTooltip3D.color }}
                  />
                  <span className="font-display text-xs font-extrabold tabular-nums">
                    Segment {hoverTooltip3D.segment.segmentNumber}
                  </span>
                </div>
                <span
                  style={{
                    backgroundColor: hoverTooltip3D.meta.softBg,
                    color: hoverTooltip3D.meta.softText,
                    borderColor: hoverTooltip3D.meta.borderColor,
                  }}
                  className="rounded border px-1.5 py-0.5 text-[9px] font-bold whitespace-nowrap"
                >
                  {hoverTooltip3D.meta.label}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] font-medium text-[#D6E6EA]">
                {hoverTooltip3D.segment.roadContext}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 border-t border-white/10 pt-1 text-[10px] text-[#A3B9BE] tabular-nums">
                <span>
                  {hoverTooltip3D.segment.startKm.toFixed(2)}–{hoverTooltip3D.segment.endKm.toFixed(2)} km
                </span>
                {hoverTooltip3D.segment.preliminaryBenchmarkKmh !== null &&
                  hoverTooltip3D.segment.preliminaryBenchmarkKmh !== undefined && (
                    <span className="font-semibold text-[#35DFC0]">
                      Benchmark {hoverTooltip3D.segment.preliminaryBenchmarkKmh} km/h
                    </span>
                  )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Honest 3D Model & Active Rendered Provider Badge (Bottom-Left) */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border border-white/12 bg-[#041A22]/94 px-3 py-1.5 text-[11px] text-[#D8E7EB] shadow-lg max-w-[calc(100%-24px)]">
        {[
          { label: 'Monitor', color: '#35DFC0' },
          { label: 'Verify first', color: '#FFB547' },
          { label: 'Priority', color: '#FF4757' },
          { label: 'Unassessed', color: '#94A3B8' },
        ].map((item) => (
          <span key={item.label} className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
            <span>{item.label}</span>
          </span>
        ))}
        <span className="hidden md:inline border-l border-white/14 pl-2.5 text-[10px] text-[#9BB3B9] whitespace-nowrap">
          {twinStatus.baseState === 'ready'
            ? `3D Digital Twin · ${twinStatus.providerName || 'Satellite'} Z${twinStatus.liftZoom || twinStatus.baseZoom} · Flat terrain (DEM unavailable)`
            : twinStatus.baseState === 'error'
              ? '3D satellite imagery unavailable'
              : 'Loading satellite terrain mosaic...'}
        </span>
      </div>

      {/* Subtle Provider Fallback Notice (e.g. MapTiler 403 origin notice while Esri textures render) */}
      {!noticeDismissed && twinStatus.baseState === 'ready' && twinStatus.primaryNotice && (
        <div className="pointer-events-auto absolute top-3 left-1/2 z-20 -translate-x-1/2 flex max-w-[min(560px,calc(100%-88px))] items-center gap-2 rounded-xl border border-[#35DFC0]/35 bg-[#031C24]/95 px-3 py-1.5 text-[11px] text-[#D6E6EA] shadow-xl">
          <span className="truncate">{twinStatus.primaryNotice}</span>
          <button
            type="button"
            onClick={retrySatelliteImagery}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#35DFC0]/16 px-2 py-0.5 text-[10px] font-semibold text-[#35DFC0] hover:bg-[#35DFC0]/28 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={() => setNoticeDismissed(true)}
            aria-label="Dismiss notice"
            className="text-[#8FA8AE] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Honest Full Fallback Card if Satellite Texture Cannot Load (NEVER shows a blank grey slab!) */}
      {twinStatus.baseState === 'error' && (
        <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-[#031C24]/92 p-6">
          <div className="max-w-md rounded-2xl border border-[#FFB547]/40 bg-[#082C35] p-6 text-center shadow-2xl">
            <AlertTriangle className="mx-auto mb-2.5 h-7 w-7 text-[#FFB547]" />
            <h3 className="font-display text-sm font-bold text-[#F4F8FA]">
              3D Satellite Texture Unavailable
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#B7CCD1]">
              {twinStatus.errorText || 'Satellite imagery tiles could not be loaded for the 3D terrain model.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={retrySatelliteImagery}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#35DFC0] px-3.5 py-2 font-display text-xs font-bold text-[#031C24] hover:bg-[#5ef0d3] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry Imagery</span>
              </button>
              <button
                type="button"
                onClick={() => setMapMode('street')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#031C24] px-3.5 py-2 font-display text-xs font-semibold text-[#F4F8FA] hover:border-[#35DFC0]/50 cursor-pointer"
              >
                <MapIcon className="h-3.5 w-3.5 text-[#35DFC0]" />
                <span>Open Street Map</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
