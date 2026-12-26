/**
 * SpeedTwin Live Drive 3D Procedural Landmarks & Roadside Infrastructure
 *
 * Builds grounded, multi-part (5–12 component) architectural & physical 3D
 * landmarks positioned at exact geographical chainage coordinates along the
 * curved OSM highway:
 * - Schools (compound wall, 2-storey classroom block, terracotta roof, veranda, flagpole)
 * - Hospitals (clinical wing, ambulance porch canopy, illuminated red-cross fascia)
 * - Junctions (physical intersecting asphalt cross-road, stop lines, crosswalks, signs)
 * - Speed breakers (physical sinusoidal raised asphalt road hump with hazard stripes)
 * - Railway crossings (ballast, sleepers, twin metallic steel rails, striped barriers, crossbucks, cabin)
 * - Sharp curves (reflective yellow/black roadside chevron boards along authentic OSM bends)
 * - Restrained roadside poles, kilometre stones, village shops & sparse natural trees (InstancedMesh)
 */

import * as THREE from 'three';
import {
  createSpeedBreakerTexture,
  createBarrierStripeTexture,
  createChevronSignTexture,
  createFacadeTexture,
  createSignboardTexture,
} from './liveDriveTextures.js';

// Helper to orient any landmark group cleanly to the local road frame (tx, tz = forward, rx, rz = right)
function orientToRoad(group, x, y, z, tx, tz) {
  group.position.set(x, y, z);
  // Three.js local +Z points along forward (tx, tz) when rotation.y = atan2(tx, tz)
  group.rotation.y = Math.atan2(tx, tz);
}

/**
 * 1. Realistic 3D School Building (Composite 10-part Indian Highway School)
 */
export function createSchoolLandmark(maxAniso = 4, texturePool = null) {
  const group = new THREE.Group();
  const disposables = [];

  const facadeTex = texturePool
    ? texturePool.getFacade('#e6dcc8', '#8c3d2b', 2, 6)
    : createFacadeTexture('#e6dcc8', '#8c3d2b', 2, 6);
  const signTex = texturePool
    ? texturePool.getSignboard('SCHOOL ZONE', 'SLOW · 30 KM/H', '#1d4ed8', '#ffffff')
    : createSignboardTexture('SCHOOL ZONE', 'SLOW · 30 KM/H', '#1d4ed8', '#ffffff');
  if (!texturePool) {
    facadeTex.anisotropy = Math.min(4, maxAniso);
    disposables.push(facadeTex, signTex);
  }

  const wallMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.85, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd8cfc0, roughness: 0.88, metalness: 0.02 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9c4532, roughness: 0.72, metalness: 0.08 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xcbc2b3, roughness: 0.82, metalness: 0.04 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xc2c8ce, roughness: 0.3, metalness: 0.8 });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45, metalness: 0.1 });
  disposables.push(wallMat, trimMat, roofMat, pillarMat, poleMat, signMat);

  // Concrete plinth base
  const plinthGeo = new THREE.BoxGeometry(16.8, 0.55, 10.4);
  const plinth = new THREE.Mesh(plinthGeo, pillarMat);
  plinth.position.set(0, 0.275, 0);
  plinth.receiveShadow = true;
  group.add(plinth);

  // Main 2-storey school classroom block
  const mainGeo = new THREE.BoxGeometry(15.6, 6.2, 8.2);
  const mainMesh = new THREE.Mesh(mainGeo, wallMat);
  mainMesh.position.set(0, 3.65, -0.4);
  mainMesh.receiveShadow = true;
  group.add(mainMesh);

  // Pitched terracotta institutional roof
  const roofGeo = new THREE.ConeGeometry(11.4, 2.5, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.scale.set(1.06, 1, 0.62);
  roof.position.set(0, 7.95, -0.4);
  roof.castShadow = true;
  group.add(roof);

  // Entrance portico canopy + 4 shaded veranda columns
  const canopyGeo = new THREE.BoxGeometry(6.4, 0.35, 2.8);
  const canopy = new THREE.Mesh(canopyGeo, roofMat);
  canopy.position.set(0, 3.45, 4.4);
  canopy.castShadow = true;
  group.add(canopy);

  const colGeo = new THREE.CylinderGeometry(0.16, 0.18, 3.0, 10);
  [-2.6, -0.9, 0.9, 2.6].forEach((cx) => {
    const col = new THREE.Mesh(colGeo, trimMat);
    col.position.set(cx, 1.9, 5.45);
    col.castShadow = true;
    group.add(col);
  });

  // Front perimeter compound wall + gate pillars
  const leftWallGeo = new THREE.BoxGeometry(5.6, 1.5, 0.35);
  const leftWall = new THREE.Mesh(leftWallGeo, trimMat);
  leftWall.position.set(-5.6, 0.75, 7.2);
  group.add(leftWall);

  const rightWall = new THREE.Mesh(leftWallGeo, trimMat);
  rightWall.position.set(5.6, 0.75, 7.2);
  group.add(rightWall);

  const gatePillarGeo = new THREE.BoxGeometry(0.65, 2.15, 0.65);
  [-2.6, 2.6].forEach((gx) => {
    const gp = new THREE.Mesh(gatePillarGeo, pillarMat);
    gp.position.set(gx, 1.075, 7.2);
    gp.castShadow = true;
    group.add(gp);
  });

  // School courtyard flagpole
  const flagPoleGeo = new THREE.CylinderGeometry(0.05, 0.08, 6.2, 8);
  const flagPole = new THREE.Mesh(flagPoleGeo, poleMat);
  flagPole.position.set(-4.4, 3.1, 5.6);
  group.add(flagPole);

  // Institutional fascia sign mounted above portico
  const boardGeo = new THREE.BoxGeometry(5.2, 1.35, 0.14);
  const board = new THREE.Mesh(boardGeo, signMat);
  board.position.set(0, 4.4, 5.65);
  group.add(board);

  disposables.push(plinthGeo, mainGeo, roofGeo, canopyGeo, colGeo, leftWallGeo, gatePillarGeo, flagPoleGeo, boardGeo);

  return { group, labelAnchorY: 9.8, disposables };
}

/**
 * 2. Realistic 3D Hospital / Primary Health Centre (Composite 9-part modern clinic)
 */
export function createHospitalLandmark(maxAniso = 4, texturePool = null) {
  const group = new THREE.Group();
  const disposables = [];

  const facadeTex = texturePool
    ? texturePool.getFacade('#edf1f4', '#0f5e6e', 2, 5)
    : createFacadeTexture('#edf1f4', '#0f5e6e', 2, 5);
  const signTex = texturePool
    ? texturePool.getSignboard('HOSPITAL', 'EMERGENCY · SILENCE ZONE', '#0f4c5c', '#ffffff')
    : createSignboardTexture('HOSPITAL', 'EMERGENCY · SILENCE ZONE', '#0f4c5c', '#ffffff');
  if (!texturePool) {
    facadeTex.anisotropy = Math.min(4, maxAniso);
    disposables.push(facadeTex, signTex);
  }

  const wallMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.7, metalness: 0.06 });
  const roofTrimMat = new THREE.MeshStandardMaterial({ color: 0x0f5e6e, roughness: 0.55, metalness: 0.15 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x3b6c82, roughness: 0.14, metalness: 0.72 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xbac4cc, roughness: 0.25, metalness: 0.85 });
  const apronMat = new THREE.MeshStandardMaterial({ color: 0xc8ced3, roughness: 0.9 });
  const redCrossMat = new THREE.MeshStandardMaterial({
    color: 0xe62e3d,
    emissive: 0x6b0b14,
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4, metalness: 0.1 });
  disposables.push(wallMat, roofTrimMat, glassMat, steelMat, apronMat, redCrossMat, signMat);

  // Raised concrete apron
  const apronGeo = new THREE.BoxGeometry(16.2, 0.45, 11.0);
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.set(0, 0.225, 0);
  apron.receiveShadow = true;
  group.add(apron);

  // Main clinical building block
  const bodyGeo = new THREE.BoxGeometry(14.8, 7.2, 8.0);
  const body = new THREE.Mesh(bodyGeo, wallMat);
  body.position.set(0, 3.85, -0.6);
  body.receiveShadow = true;
  group.add(body);

  // Roof parapet & rooftop HVAC utility unit
  const parapetGeo = new THREE.BoxGeometry(15.2, 0.7, 8.4);
  const parapet = new THREE.Mesh(parapetGeo, roofTrimMat);
  parapet.position.set(0, 7.6, -0.6);
  group.add(parapet);

  const hvacGeo = new THREE.BoxGeometry(3.2, 1.1, 2.2);
  const hvac = new THREE.Mesh(hvacGeo, steelMat);
  hvac.position.set(-3.2, 8.2, -1.2);
  group.add(hvac);

  // Glazed central entrance atrium
  const atriumGeo = new THREE.BoxGeometry(4.8, 5.4, 1.2);
  const atrium = new THREE.Mesh(atriumGeo, glassMat);
  atrium.position.set(0, 3.1, 3.6);
  group.add(atrium);

  // Cantilevered ambulance drop-off porch canopy
  const porchGeo = new THREE.BoxGeometry(7.2, 0.4, 3.6);
  const porch = new THREE.Mesh(porchGeo, roofTrimMat);
  porch.position.set(0, 3.55, 5.2);
  porch.castShadow = true;
  group.add(porch);

  const colGeo = new THREE.CylinderGeometry(0.14, 0.14, 3.4, 10);
  [-3.1, 3.1].forEach((cx) => {
    const c = new THREE.Mesh(colGeo, steelMat);
    c.position.set(cx, 1.8, 6.7);
    group.add(c);
  });

  // Crisp 3D Red Cross emblem on upper fascia
  const crossVGeo = new THREE.BoxGeometry(0.55, 1.9, 0.22);
  const crossHGeo = new THREE.BoxGeometry(1.9, 0.55, 0.22);
  const crossV = new THREE.Mesh(crossVGeo, redCrossMat);
  const crossH = new THREE.Mesh(crossHGeo, redCrossMat);
  crossV.position.set(0, 6.55, 3.58);
  crossH.position.set(0, 6.55, 3.58);
  group.add(crossV, crossH);

  // Hospital fascia sign
  const boardGeo = new THREE.BoxGeometry(5.6, 1.2, 0.14);
  const board = new THREE.Mesh(boardGeo, signMat);
  board.position.set(0, 4.4, 6.9);
  group.add(board);

  disposables.push(apronGeo, bodyGeo, parapetGeo, hvacGeo, atriumGeo, porchGeo, colGeo, crossVGeo, crossHGeo, boardGeo);
  return { group, labelAnchorY: 9.6, disposables };
}

/**
 * 3. Realistic 3D Road Intersection (Intersecting paved arms, stop lines, zebra crosswalk, gantry sign)
 */
export function createJunctionLandmark(asphaltMap, maxAniso = 4, texturePool = null) {
  const group = new THREE.Group();
  const disposables = [];

  const sideRoadMat = new THREE.MeshStandardMaterial({
    color: 0x3b3e42,
    roughness: 0.92,
    metalness: 0.02,
  });
  const paintMat = new THREE.MeshBasicMaterial({
    color: 0xf1f5f9,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0xbec5cb, roughness: 0.85 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xa7b2bc, roughness: 0.35, metalness: 0.8 });
  const signTex = texturePool
    ? texturePool.getSignboard('JUNCTION AHEAD', 'GIVE WAY · 30 KM/H', '#b45309', '#ffffff')
    : createSignboardTexture('JUNCTION AHEAD', 'GIVE WAY · 30 KM/H', '#b45309', '#ffffff');
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42, metalness: 0.1 });
  disposables.push(sideRoadMat, paintMat, kerbMat, poleMat, signMat);
  if (!texturePool) {
    signTex.anisotropy = Math.min(4, maxAniso);
    disposables.push(signTex);
  }

  // Intersecting asphalt side-road spanning perpendicular to main highway
  const crossGeo = new THREE.PlaneGeometry(76, 8.6);
  crossGeo.rotateX(-Math.PI / 2);
  const crossMesh = new THREE.Mesh(crossGeo, sideRoadMat);
  crossMesh.position.set(0, 0.014, 0);
  crossMesh.receiveShadow = true;
  group.add(crossMesh);

  // Dashed centerlines on left & right side-road approaches
  const dashGeo = new THREE.PlaneGeometry(3.2, 0.22);
  dashGeo.rotateX(-Math.PI / 2);
  [-32, -24, -16, 16, 24, 32].forEach((dx) => {
    const dash = new THREE.Mesh(dashGeo, paintMat);
    dash.position.set(dx, 0.028, 0);
    group.add(dash);
  });

  // White stop lines on both side-road entries
  const stopGeo = new THREE.PlaneGeometry(0.45, 7.6);
  stopGeo.rotateX(-Math.PI / 2);
  [-7.2, 7.2].forEach((sx) => {
    const stop = new THREE.Mesh(stopGeo, paintMat);
    stop.position.set(sx, 0.032, 0);
    group.add(stop);
  });

  // Zebra crosswalk bars across the main highway before & after intersection
  const stripeGeo = new THREE.PlaneGeometry(0.55, 2.4);
  stripeGeo.rotateX(-Math.PI / 2);
  [-6.8, 6.8].forEach((zOff) => {
    for (let x = -3.8; x <= 3.8; x += 1.25) {
      const s = new THREE.Mesh(stripeGeo, paintMat);
      s.position.set(x, 0.048, zOff);
      group.add(s);
    }
  });

  // Four curved/chamfered corner kerb bollards
  const kerbGeo = new THREE.BoxGeometry(1.8, 0.28, 1.8);
  [
    [-6.6, -5.8],
    [6.6, -5.8],
    [-6.6, 5.8],
    [6.6, 5.8],
  ].forEach(([kx, kz]) => {
    const kerb = new THREE.Mesh(kerbGeo, kerbMat);
    kerb.position.set(kx, 0.14, kz);
    group.add(kerb);
  });

  // Roadside advance junction signboard on left highway verge
  const postGeo = new THREE.CylinderGeometry(0.08, 0.09, 3.8, 8);
  const postL = new THREE.Mesh(postGeo, poleMat);
  postL.position.set(-7.6, 1.9, -11.5);
  const postR = new THREE.Mesh(postGeo, poleMat);
  postR.position.set(-5.9, 1.9, -11.5);
  const boardGeo = new THREE.BoxGeometry(2.6, 1.0, 0.1);
  const board = new THREE.Mesh(boardGeo, signMat);
  board.position.set(-6.75, 3.2, -11.5);
  board.rotation.y = Math.PI; // Face approaching driver
  group.add(postL, postR, board);

  disposables.push(crossGeo, dashGeo, stopGeo, stripeGeo, kerbGeo, postGeo, boardGeo);
  return { group, labelAnchorY: 4.8, disposables };
}

/**
 * 4. Physical 3D Speed Breaker (Sinusoidal raised asphalt road hump + yellow/black stripes + signs)
 */
export function createSpeedBreakerLandmark(maxAniso = 4, texturePool = null) {
  const group = new THREE.Group();
  const disposables = [];

  const stripeTex = texturePool
    ? texturePool.getSpeedBreaker()
    : createSpeedBreakerTexture(maxAniso);
  const humpMat = new THREE.MeshStandardMaterial({
    map: stripeTex,
    roughness: 0.78,
    metalness: 0.04,
  });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ad, roughness: 0.35, metalness: 0.8 });
  const signTex = texturePool
    ? texturePool.getSignboard('SPEED BREAKER', 'SLOW DOWN', '#eab308', '#111827')
    : createSignboardTexture('SPEED BREAKER', 'SLOW DOWN', '#eab308', '#111827');
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
  disposables.push(humpMat, poleMat, signMat);
  if (!texturePool) disposables.push(stripeTex, signTex);

  // Build smooth sinusoidal road hump spanning carriageway (width 9.6m, length 2.8m, height 0.18m)
  const width = 9.6;
  const length = 2.8;
  const peakHeight = 0.18;
  const segZ = 14;
  const segX = 2;
  const humpGeo = new THREE.PlaneGeometry(width, length, segX, segZ);
  humpGeo.rotateX(-Math.PI / 2);
  const pos = humpGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = (z + length * 0.5) / length; // [0..1]
    const y = Math.sin(t * Math.PI) * peakHeight;
    pos.setY(i, y + 0.025);
  }
  humpGeo.computeVertexNormals();

  const humpMesh = new THREE.Mesh(humpGeo, humpMat);
  humpMesh.castShadow = true;
  humpMesh.receiveShadow = true;
  group.add(humpMesh);

  // Warning signpost on left verge
  const postGeo = new THREE.CylinderGeometry(0.06, 0.07, 2.9, 8);
  const post = new THREE.Mesh(postGeo, poleMat);
  post.position.set(-6.4, 1.45, -5.0);
  const boardGeo = new THREE.BoxGeometry(1.75, 0.75, 0.08);
  const board = new THREE.Mesh(boardGeo, signMat);
  board.position.set(-6.4, 2.65, -5.0);
  board.rotation.y = Math.PI;
  group.add(post, board);

  disposables.push(humpGeo, postGeo, boardGeo);
  return { group, labelAnchorY: 3.6, disposables };
}

/**
 * 5. Realistic 3D Railway Level Crossing (Ballast, sleepers, twin steel rails, striped barriers, crossbucks, cabin)
 */
export function createRailwayCrossingLandmark(maxAniso = 4, texturePool = null) {
  const group = new THREE.Group();
  const disposables = [];

  const ballastMat = new THREE.MeshStandardMaterial({ color: 0x5d5750, roughness: 0.96, metalness: 0.02 });
  const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x47382b, roughness: 0.92, metalness: 0.03 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.24, metalness: 0.88 });
  const barrierTex = texturePool ? texturePool.getBarrierStripe() : createBarrierStripeTexture();
  if (!texturePool) {
    barrierTex.anisotropy = Math.min(4, maxAniso);
    disposables.push(barrierTex);
  }
  const barrierMat = new THREE.MeshStandardMaterial({ map: barrierTex, roughness: 0.42, metalness: 0.15 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x262b30, roughness: 0.5, metalness: 0.65 });
  const redLampMat = new THREE.MeshStandardMaterial({
    color: 0xff2b3d,
    emissive: 0xff1e32,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const cabinWallMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c8, roughness: 0.85 });
  const cabinRoofMat = new THREE.MeshStandardMaterial({ color: 0x525d66, roughness: 0.7 });
  disposables.push(ballastMat, sleeperMat, steelMat, barrierMat, postMat, redLampMat, cabinWallMat, cabinRoofMat);

  // Skew railway slightly (14°) across highway for natural realism
  const railGroup = new THREE.Group();
  railGroup.rotation.y = 0.22;
  group.add(railGroup);

  // Gravel ballast bed outside the asphalt
  const ballastGeo = new THREE.BoxGeometry(68, 0.14, 4.4);
  const ballastL = new THREE.Mesh(ballastGeo, ballastMat);
  ballastL.position.set(-39, 0.04, 0);
  const ballastR = new THREE.Mesh(ballastGeo, ballastMat);
  ballastR.position.set(39, 0.04, 0);
  railGroup.add(ballastL, ballastR);

  // Concrete / timber sleepers across track span (single InstancedMesh instead of 56 draw calls)
  const sleeperGeo = new THREE.BoxGeometry(0.28, 0.14, 2.7);
  const sleeperXs = [];
  for (let x = -44; x <= 44; x += 1.4) {
    if (Math.abs(x) < 5.0) continue; // Embedded flush inside asphalt crossing deck
    sleeperXs.push(x);
  }
  const sleeperInst = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperXs.length);
  const sDummy = new THREE.Object3D();
  sleeperXs.forEach((sx, idx) => {
    sDummy.position.set(sx, 0.09, 0);
    sDummy.updateMatrix();
    sleeperInst.setMatrixAt(idx, sDummy.matrix);
  });
  sleeperInst.instanceMatrix.needsUpdate = true;
  railGroup.add(sleeperInst);
  disposables.push(sleeperInst);

  // Twin continuous metallic steel rails running straight across the highway
  const railGeo = new THREE.BoxGeometry(92, 0.12, 0.12);
  [-0.84, 0.84].forEach((rz) => {
    const rail = new THREE.Mesh(railGeo, steelMat);
    rail.position.set(0, 0.11, rz);
    railGroup.add(rail);
  });

  // Counterweighted red-and-white striped boom barriers (raised 55° open for live traffic)
  const mastGeo = new THREE.BoxGeometry(0.42, 1.45, 0.42);
  const boomGeo = new THREE.BoxGeometry(5.6, 0.16, 0.1);
  const cwGeo = new THREE.BoxGeometry(0.65, 0.42, 0.36);

  [
    { x: -6.4, z: -4.2, dir: 1 },
    { x: 6.4, z: 4.2, dir: -1 },
  ].forEach(({ x, z, dir }) => {
    const mast = new THREE.Mesh(mastGeo, postMat);
    mast.position.set(x, 0.72, z);
    group.add(mast);

    const pivot = new THREE.Group();
    pivot.position.set(x, 1.25, z);
    pivot.rotation.z = dir * 0.92; // Raised open gate angled visibly over roadside
    const boom = new THREE.Mesh(boomGeo, barrierMat);
    boom.position.set(dir * 2.6, 0, 0);
    const cw = new THREE.Mesh(cwGeo, postMat);
    cw.position.set(-dir * 0.65, 0, 0);
    pivot.add(boom, cw);
    group.add(pivot);
  });

  // Twin St. Andrew's crossbuck warning masts with glowing twin red signal lamps
  const signalPostGeo = new THREE.CylinderGeometry(0.08, 0.09, 4.2, 8);
  const xBarGeo = new THREE.BoxGeometry(1.5, 0.18, 0.08);
  const lampGeo = new THREE.SphereGeometry(0.14, 10, 10);

  [
    { x: -6.8, z: -6.2 },
    { x: 6.8, z: 6.2 },
  ].forEach(({ x, z }) => {
    const sp = new THREE.Mesh(signalPostGeo, steelMat);
    sp.position.set(x, 2.1, z);
    group.add(sp);

    const x1 = new THREE.Mesh(xBarGeo, barrierMat);
    x1.position.set(x, 3.65, z);
    x1.rotation.z = 0.62;
    const x2 = new THREE.Mesh(xBarGeo, barrierMat);
    x2.position.set(x, 3.65, z);
    x2.rotation.z = -0.62;
    group.add(x1, x2);

    const l1 = new THREE.Mesh(lampGeo, redLampMat);
    l1.position.set(x - 0.32, 2.75, z);
    const l2 = new THREE.Mesh(lampGeo, redLampMat);
    l2.position.set(x + 0.32, 2.75, z);
    group.add(l1, l2);
  });

  // Small railway gatekeeper cabin on right side of track
  const cabinGeo = new THREE.BoxGeometry(3.4, 2.8, 2.8);
  const cabin = new THREE.Mesh(cabinGeo, cabinWallMat);
  cabin.position.set(10.5, 1.4, -5.5);
  cabin.castShadow = true;
  const cRoofGeo = new THREE.BoxGeometry(3.9, 0.28, 3.3);
  const cRoof = new THREE.Mesh(cRoofGeo, cabinRoofMat);
  cRoof.position.set(10.5, 2.94, -5.5);
  group.add(cabin, cRoof);

  disposables.push(
    ballastGeo,
    sleeperGeo,
    railGeo,
    mastGeo,
    boomGeo,
    cwGeo,
    signalPostGeo,
    xBarGeo,
    lampGeo,
    cabinGeo,
    cRoofGeo
  );

  return { group, labelAnchorY: 4.8, disposables };
}

/**
 * 6. Sharp Curve Chevron Sequence along authentic curved OSM road geometry
 */
export function createSharpCurveChevrons(route, landmark, texturePool = null) {
  const group = new THREE.Group();
  const disposables = [];

  const chevTex = texturePool
    ? texturePool.getChevron(landmark.curvatureSign || 1)
    : createChevronSignTexture(landmark.curvatureSign || 1);
  const signMat = new THREE.MeshStandardMaterial({
    map: chevTex,
    roughness: 0.35,
    metalness: 0.15,
    emissive: 0x332400,
    emissiveIntensity: 0.25,
  });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xb0bac2, roughness: 0.32, metalness: 0.8 });
  const postGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.1, 8);
  const boardGeo = new THREE.BoxGeometry(0.95, 0.95, 0.08);
  disposables.push(signMat, poleMat, postGeo, boardGeo);
  if (!texturePool) disposables.push(chevTex);

  // Place 5 chevron signs spaced every 18m along the outer shoulder of the real OSM curve
  const side = landmark.side || 1;
  for (let k = -2; k <= 2; k++) {
    const pt = route.sampleAt(landmark.s + k * 18);
    const px = pt.x + pt.rx * side * 6.9;
    const pz = pt.z + pt.rz * side * 6.9;

    const unit = new THREE.Group();
    orientToRoad(unit, px, 0, pz, pt.tx, pt.tz);

    const post = new THREE.Mesh(postGeo, poleMat);
    post.position.y = 1.05;
    const board = new THREE.Mesh(boardGeo, signMat);
    board.position.y = 1.95;
    board.rotation.y = Math.PI; // Face approaching vehicle
    unit.add(post, board);
    group.add(unit);
  }

  return { group, labelAnchorY: 3.1, disposables };
}

/**
 * 7. Rural Tamil Nadu Roadside Bus Shelter (Plinth, shelter bay, bench, corrugated roof, blue bus-stop sign)
 */
export function createBusShelterLandmark(maxAniso = 4, texturePool = null) {
  const group = new THREE.Group();
  const disposables = [];

  const signTex = texturePool
    ? texturePool.getSignboard('BUS STOP', 'SLOW · PEDESTRIANS', '#1d4ed8', '#ffffff')
    : createSignboardTexture('BUS STOP', 'SLOW · PEDESTRIANS', '#1d4ed8', '#ffffff');
  if (!texturePool) {
    signTex.anisotropy = Math.min(4, maxAniso);
    disposables.push(signTex);
  }
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0xbcb6aa, roughness: 0.9 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe9d8be, roughness: 0.86 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x1e4e8c, roughness: 0.65 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x6b7785, roughness: 0.55, metalness: 0.45 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x8d7964, roughness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ad, roughness: 0.35, metalness: 0.78 });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 });
  disposables.push(plinthMat, wallMat, accentMat, roofMat, benchMat, steelMat, signMat);

  const plinthGeo = new THREE.BoxGeometry(6.2, 0.28, 2.8);
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.set(0, 0.14, 0);
  plinth.receiveShadow = true;
  group.add(plinth);

  const backWallGeo = new THREE.BoxGeometry(5.6, 2.55, 0.24);
  const backWall = new THREE.Mesh(backWallGeo, wallMat);
  backWall.position.set(0, 1.55, -1.05);
  backWall.castShadow = true;
  group.add(backWall);

  const bandGeo = new THREE.BoxGeometry(5.64, 0.42, 0.28);
  const band = new THREE.Mesh(bandGeo, accentMat);
  band.position.set(0, 2.58, -1.05);
  group.add(band);

  const benchGeo = new THREE.BoxGeometry(4.4, 0.45, 0.55);
  const bench = new THREE.Mesh(benchGeo, benchMat);
  bench.position.set(0, 0.5, -0.52);
  group.add(bench);

  const postGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.7, 8);
  [-2.5, 0, 2.5].forEach((px) => {
    const p = new THREE.Mesh(postGeo, steelMat);
    p.position.set(px, 1.58, 1.0);
    group.add(p);
  });

  const roofGeo = new THREE.BoxGeometry(6.4, 0.14, 3.05);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.set(0, 2.95, 0.05);
  roof.rotation.x = 0.08;
  roof.castShadow = true;
  group.add(roof);

  const boardGeo = new THREE.BoxGeometry(2.6, 0.72, 0.1);
  const board = new THREE.Mesh(boardGeo, signMat);
  board.position.set(0, 3.35, 1.25);
  group.add(board);

  disposables.push(plinthGeo, backWallGeo, bandGeo, benchGeo, postGeo, roofGeo, boardGeo);
  return { group, labelAnchorY: 4.3, disposables };
}

/**
 * Build all physical 3D landmarks for a route and return anchor descriptors for screen-space labels
 */
export function buildAllRouteLandmarks(route, asphaltMap, maxAniso = 4, texturePool = null) {
  const root = new THREE.Group();
  const disposables = [];
  const labelAnchors = [];

  // Shared white crosswalk stripe material for school-zone road crossings
  const zebraMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const zebraBarGeo = new THREE.PlaneGeometry(0.54, 2.5);
  zebraBarGeo.rotateX(-Math.PI / 2);
  disposables.push(zebraMat, zebraBarGeo);

  for (const lm of route.landmarks) {
    const pt = route.sampleAt(lm.s);

    if (lm.kind === 'sharp_curve') {
      const built = createSharpCurveChevrons(route, lm, texturePool);
      root.add(built.group);
      disposables.push(...built.disposables);
      labelAnchors.push({
        ...lm,
        worldPos: new THREE.Vector3(
          pt.x + pt.rx * (lm.side || 1) * 6.9,
          built.labelAnchorY,
          pt.z + pt.rz * (lm.side || 1) * 6.9
        ),
      });
      continue;
    }

    let built = null;
    if (lm.kind === 'school') built = createSchoolLandmark(maxAniso, texturePool);
    else if (lm.kind === 'hospital') built = createHospitalLandmark(maxAniso, texturePool);
    else if (lm.kind === 'bus_stop') built = createBusShelterLandmark(maxAniso, texturePool);
    else if (lm.kind === 'junction') built = createJunctionLandmark(asphaltMap, maxAniso, texturePool);
    else if (lm.kind === 'speed_breaker') built = createSpeedBreakerLandmark(maxAniso, texturePool);
    else if (lm.kind === 'railway_crossing') built = createRailwayCrossingLandmark(maxAniso, texturePool);

    if (!built) continue;

    const offset = lm.lateralOffsetM || 0;
    const wx = pt.x + pt.rx * offset;
    const wz = pt.z + pt.rz * offset;

    if (lm.kind === 'school' || lm.kind === 'hospital' || lm.kind === 'bus_stop') {
      // Face building/shelter front (+Z) toward the highway centerline!
      built.group.position.set(wx, 0, wz);
      const faceDirX = -pt.rx * Math.sign(offset || 1);
      const faceDirZ = -pt.rz * Math.sign(offset || 1);
      built.group.rotation.y = Math.atan2(faceDirX, faceDirZ);

      // Paint a crisp zebra pedestrian crossing on the highway right in front of schools
      if (lm.kind === 'school') {
        const zebraGroup = new THREE.Group();
        orientToRoad(zebraGroup, pt.x, 0.048, pt.z, pt.tx, pt.tz);
        for (let zx = -3.7; zx <= 3.7; zx += 1.22) {
          const bar = new THREE.Mesh(zebraBarGeo, zebraMat);
          bar.position.set(zx, 0, 0);
          zebraGroup.add(bar);
        }
        root.add(zebraGroup);
      }
    } else {
      orientToRoad(built.group, wx, 0, wz, pt.tx, pt.tz);
    }

    root.add(built.group);
    disposables.push(...built.disposables);
    labelAnchors.push({
      ...lm,
      worldPos: new THREE.Vector3(wx, built.labelAnchorY, wz),
    });
  }

  return { root, labelAnchors, disposables };
}

/**
 * Restrained, Realistic Roadside Infrastructure (InstancedMesh):
 * - Spaced galvanized highway utility/lighting poles (provides strong realistic parallax!)
 * - Concrete Indian highway kilometre/boundary stones
 * - Low-rise roadside village shops/buildings near settled segments
 * - Sparse muted-olive realistic roadside trees (NO cartoonish neon forest!)
 */
export function buildRoadsideInfrastructure(route, maxAniso = 4, texturePool = null) {
  const root = new THREE.Group();
  const disposables = [];
  const dummy = new THREE.Object3D();

  // Keep a small clearance zone around major landmarks so props never clip buildings/junctions
  const isNearLandmark = (s, side) =>
    route.landmarks.some((lm) => {
      const dist = Math.abs(lm.s - s);
      if (lm.kind === 'junction' || lm.kind === 'railway_crossing') return dist < 28;
      if ((lm.kind === 'school' || lm.kind === 'hospital') && Math.sign(lm.side) === side) {
        return dist < 32;
      }
      return false;
    });

  // 1. Galvanized Steel Highway Lamp / Utility Poles (spaced every 46m alternating/paired)
  const polePositions = [];
  for (let s = 25; s < route.totalLengthM - 25; s += 46) {
    const side = Math.floor(s / 46) % 2 === 0 ? -1 : 1;
    if (isNearLandmark(s, side)) continue;
    const pt = route.sampleAt(s);
    polePositions.push({ pt, side });
  }

  const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 7.6, 8);
  poleGeo.translate(0, 3.8, 0);
  const armGeo = new THREE.BoxGeometry(1.9, 0.08, 0.1);
  armGeo.translate(0.95, 7.35, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8f9aa3, roughness: 0.38, metalness: 0.78 });

  const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, polePositions.length);
  const armsInst = new THREE.InstancedMesh(armGeo, poleMat, polePositions.length);

  polePositions.forEach(({ pt, side }, idx) => {
    const px = pt.x + pt.rx * side * 6.8;
    const pz = pt.z + pt.rz * side * 6.8;
    dummy.position.set(px, 0, pz);
    // Point luminaire arm back toward carriageway
    const inwardX = -pt.rx * side;
    const inwardZ = -pt.rz * side;
    dummy.rotation.set(0, Math.atan2(-inwardZ, inwardX), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    polesInst.setMatrixAt(idx, dummy.matrix);
    armsInst.setMatrixAt(idx, dummy.matrix);
  });
  polesInst.instanceMatrix.needsUpdate = true;
  armsInst.instanceMatrix.needsUpdate = true;
  polesInst.frustumCulled = false;
  armsInst.frustumCulled = false;
  root.add(polesInst, armsInst);
  disposables.push(polesInst, armsInst, poleGeo, armGeo, poleMat);

  // 2. Roadside Indian Highway Concrete Boundary/Delineator Posts (every 26m on both shoulders)
  const postPositions = [];
  for (let s = 14; s < route.totalLengthM - 14; s += 26) {
    const pt = route.sampleAt(s);
    for (const side of [-1, 1]) {
      if (isNearLandmark(s, side)) continue;
      postPositions.push({
        x: pt.x + pt.rx * side * 6.05,
        z: pt.z + pt.rz * side * 6.05,
        rotY: Math.atan2(pt.tx, pt.tz),
      });
    }
  }
  const delinGeo = new THREE.BoxGeometry(0.16, 0.85, 0.16);
  delinGeo.translate(0, 0.425, 0);
  const delinMat = new THREE.MeshStandardMaterial({ color: 0xd4dade, roughness: 0.75, metalness: 0.05 });
  const delinInst = new THREE.InstancedMesh(delinGeo, delinMat, postPositions.length);
  postPositions.forEach((p, idx) => {
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    delinInst.setMatrixAt(idx, dummy.matrix);
  });
  delinInst.instanceMatrix.needsUpdate = true;
  delinInst.frustumCulled = false;
  root.add(delinInst);
  disposables.push(delinInst, delinGeo, delinMat);

  // 3. Low-Rise Village / Commercial Roadside Buildings (only near village/market/urban segments)
  const buildingSpots = [];
  for (const seg of route.segments) {
    const ctx = (seg.roadContext || '').toLowerCase();
    const isBuiltUp =
      ctx.includes('village') ||
      ctx.includes('market') ||
      ctx.includes('town') ||
      ctx.includes('urban') ||
      ctx.includes('hamlet') ||
      ctx.includes('school') ||
      ctx.includes('frontage');
    if (!isBuiltUp) continue;

    for (let s = seg.startM + 14; s < seg.endM - 12; s += 26) {
      for (const side of [-1, 1]) {
        if (isNearLandmark(s, side)) continue;
        // Deterministic organic spacing
        if ((Math.floor(s) + (side > 0 ? 7 : 3)) % 3 === 0) continue;
        const pt = route.sampleAt(s);
        const dist = 12.5 + ((Math.floor(s * 3) % 5) * 1.1);
        buildingSpots.push({
          x: pt.x + pt.rx * side * dist,
          z: pt.z + pt.rz * side * dist,
          rotY: Math.atan2(-pt.rx * side, -pt.rz * side),
          w: 6.5 + (Math.floor(s) % 5),
          h: 3.8 + (Math.floor(s * 1.7) % 4) * 1.15,
          d: 5.4 + (Math.floor(s * 0.9) % 3),
          shade: 0.86 + ((Math.floor(s * 13) % 10) / 50),
        });
      }
    }
  }

  if (buildingSpots.length > 0) {
    const shopTex = texturePool
      ? texturePool.getFacade('#cfc7b8', '#686e75', 1, 3)
      : createFacadeTexture('#cfc7b8', '#686e75', 1, 3);
    if (!texturePool) {
      shopTex.anisotropy = Math.min(4, maxAniso);
      disposables.push(shopTex);
    }
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    bGeo.translate(0, 0.5, 0);
    const bMat = new THREE.MeshStandardMaterial({ map: shopTex, roughness: 0.88, metalness: 0.04 });
    const bInst = new THREE.InstancedMesh(bGeo, bMat, buildingSpots.length);
    const col = new THREE.Color();

    buildingSpots.forEach((b, idx) => {
      dummy.position.set(b.x, 0, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      bInst.setMatrixAt(idx, dummy.matrix);
      col.setRGB(b.shade, b.shade * 0.98, b.shade * 0.94);
      bInst.setColorAt(idx, col);
    });
    bInst.instanceMatrix.needsUpdate = true;
    if (bInst.instanceColor) bInst.instanceColor.needsUpdate = true;
    bInst.frustumCulled = false;
    root.add(bInst);
    disposables.push(bInst, bGeo, bMat);
  }

  // 4. Sparse, Realistic Muted-Olive Shade Trees + Authentic Tamil Nadu Coconut Palms (InstancedMesh)
  const treeSpots = [];
  const palmSpots = [];
  for (let s = 30; s < route.totalLengthM - 30; s += 44) {
    const side = (Math.floor(s / 44) * 7) % 2 === 0 ? 1 : -1;
    if (isNearLandmark(s, side)) continue;
    const pt = route.sampleAt(s);
    const latDist = 11.8 + ((Math.floor(s) % 7) * 1.45);
    if (Math.floor(s / 44) % 3 === 0) {
      palmSpots.push({
        x: pt.x + pt.rx * side * (latDist + 2.5),
        z: pt.z + pt.rz * side * (latDist + 2.5),
        scale: 0.9 + ((Math.floor(s * 13) % 8) / 22),
        lean: ((Math.floor(s * 5) % 7) - 3) * 0.032,
      });
    } else {
      treeSpots.push({
        x: pt.x + pt.rx * side * latDist,
        z: pt.z + pt.rz * side * latDist,
        scale: 0.85 + ((Math.floor(s * 11) % 10) / 28),
        tint: (Math.floor(s * 3) % 5) * 0.03,
      });
    }
  }

  if (treeSpots.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 3.0, 7);
    trunkGeo.translate(0, 1.5, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4f4338, roughness: 0.95 });

    const crownGeo = new THREE.DodecahedronGeometry(2.1, 1);
    crownGeo.scale(1.15, 0.82, 1.15);
    crownGeo.translate(0, 4.1, 0);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x4b5c3e, roughness: 0.92, metalness: 0.02 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeSpots.length);
    const col = new THREE.Color();

    treeSpots.forEach((t, idx) => {
      dummy.position.set(t.x, 0, t.z);
      dummy.rotation.set(0, idx * 1.7, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      crowns.setMatrixAt(idx, dummy.matrix);
      col.setRGB(0.29 + t.tint, 0.36 + t.tint, 0.24 + t.tint * 0.6);
      crowns.setColorAt(idx, col);
    });
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.frustumCulled = false;
    crowns.frustumCulled = false;
    root.add(trunks, crowns);
    disposables.push(trunks, crowns, trunkGeo, trunkMat, crownGeo, crownMat);
  }

  // Tamil Nadu Coconut Palms (tall ringed trunks + radiating star-shaped frond crowns)
  if (palmSpots.length > 0) {
    const pTrunkGeo = new THREE.CylinderGeometry(0.11, 0.22, 8.6, 7);
    pTrunkGeo.translate(0, 4.3, 0);
    const pTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6c5c4a, roughness: 0.94 });

    const pFrondGeo = new THREE.ConeGeometry(2.75, 1.15, 6);
    pFrondGeo.scale(1.18, 0.82, 1.18);
    pFrondGeo.translate(0, 8.45, 0);
    const pFrondMat = new THREE.MeshStandardMaterial({ color: 0x4c6b36, roughness: 0.88, metalness: 0.02 });

    const pTrunks = new THREE.InstancedMesh(pTrunkGeo, pTrunkMat, palmSpots.length);
    const pFronds = new THREE.InstancedMesh(pFrondGeo, pFrondMat, palmSpots.length);

    palmSpots.forEach((p, idx) => {
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(p.lean, idx * 2.1, p.lean * 0.6);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      pTrunks.setMatrixAt(idx, dummy.matrix);
      pFronds.setMatrixAt(idx, dummy.matrix);
    });
    pTrunks.instanceMatrix.needsUpdate = true;
    pFronds.instanceMatrix.needsUpdate = true;
    pTrunks.frustumCulled = false;
    pFronds.frustumCulled = false;
    root.add(pTrunks, pFronds);
    disposables.push(pTrunks, pFronds, pTrunkGeo, pTrunkMat, pFrondGeo, pFrondMat);
  }

  // 5. Authentic Indian Highway Yellow-Top Kilometre Milestones (every 120m along left verge)
  const kmSpots = [];
  for (let s = 80; s < route.totalLengthM - 60; s += 120) {
    if (isNearLandmark(s, -1)) continue;
    const pt = route.sampleAt(s);
    kmSpots.push({
      x: pt.x - pt.rx * 6.45,
      z: pt.z - pt.rz * 6.45,
      rotY: Math.atan2(pt.tx, pt.tz),
    });
  }
  if (kmSpots.length > 0) {
    const kmBaseGeo = new THREE.BoxGeometry(0.26, 0.56, 0.42);
    kmBaseGeo.translate(0, 0.28, 0);
    const kmCapGeo = new THREE.BoxGeometry(0.27, 0.26, 0.43);
    kmCapGeo.translate(0, 0.69, 0);
    const kmBaseMat = new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.8 });
    const kmCapMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.65 });

    const kmBases = new THREE.InstancedMesh(kmBaseGeo, kmBaseMat, kmSpots.length);
    const kmCaps = new THREE.InstancedMesh(kmCapGeo, kmCapMat, kmSpots.length);
    kmSpots.forEach((k, idx) => {
      dummy.position.set(k.x, 0, k.z);
      dummy.rotation.set(0, k.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      kmBases.setMatrixAt(idx, dummy.matrix);
      kmCaps.setMatrixAt(idx, dummy.matrix);
    });
    kmBases.instanceMatrix.needsUpdate = true;
    kmCaps.instanceMatrix.needsUpdate = true;
    kmBases.frustumCulled = false;
    kmCaps.frustumCulled = false;
    root.add(kmBases, kmCaps);
    disposables.push(kmBases, kmCaps, kmBaseGeo, kmCapGeo, kmBaseMat, kmCapMat);
  }

  // 6. Sunlit Tamil Nadu Rural Paddy & Agricultural Field Strips (set back 24–54m on open stretches)
  const fieldSpots = [];
  for (let s = 45; s < route.totalLengthM - 45; s += 88) {
    const pt = route.sampleAt(s);
    for (const side of [-1, 1]) {
      if (isNearLandmark(s, side)) continue;
      fieldSpots.push({
        x: pt.x + pt.rx * side * 38,
        z: pt.z + pt.rz * side * 38,
        rotY: Math.atan2(pt.tx, pt.tz),
        w: 36,
        d: 68,
        shade: (Math.floor(s + (side > 0 ? 19 : 7)) % 3),
      });
    }
  }
  if (fieldSpots.length > 0) {
    const fieldGeo = new THREE.PlaneGeometry(1, 1);
    fieldGeo.rotateX(-Math.PI / 2);
    const fieldMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
    });
    const fieldsInst = new THREE.InstancedMesh(fieldGeo, fieldMat, fieldSpots.length);
    const palette = [
      new THREE.Color(0x6c8249), // Sunlit irrigated paddy green
      new THREE.Color(0x7c8a52), // Mid-season rice terrace olive
      new THREE.Color(0x8c7b57), // Harvested Tamil Nadu warm earth
    ];
    fieldSpots.forEach((f, idx) => {
      dummy.position.set(f.x, -0.025, f.z);
      dummy.rotation.set(0, f.rotY, 0);
      dummy.scale.set(f.w, 1, f.d);
      dummy.updateMatrix();
      fieldsInst.setMatrixAt(idx, dummy.matrix);
      fieldsInst.setColorAt(idx, palette[f.shade]);
    });
    fieldsInst.instanceMatrix.needsUpdate = true;
    if (fieldsInst.instanceColor) fieldsInst.instanceColor.needsUpdate = true;
    fieldsInst.frustumCulled = false;
    root.add(fieldsInst);
    disposables.push(fieldsInst, fieldGeo, fieldMat);
  }

  return { root, disposables };
}
