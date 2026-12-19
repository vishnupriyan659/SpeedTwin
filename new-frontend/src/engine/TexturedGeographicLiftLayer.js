/**
 * SpeedTwin Custom Three.js WebGL Layer for MapLibre GL JS
 *
 * Implements the signature TEXTURED GEOGRAPHICAL CUTOUT elevation:
 * 1. Takes the selected segment's authentic curved OSM GeoJSON LineString.
 * 2. Computes an adaptive contextual Turf.js buffer polygon (38–55m each side).
 * 3. Triangulates the irregular geographical polygon using earcut.
 * 4. Dynamically fetches native high-res Esri World Imagery tiles (Z17–Z18)
 *    with cancellation on rapid segment switches.
 * 5. Maps exact georeferenced UVs onto the triangulated polygon so the real
 *    satellite landscape (road, buildings, vegetation, intersections) rises
 *    smoothly above the underlying map — NEVER a solid-coloured cuboid.
 * 6. Renders subtle dark geological sidewalls, a soft shadow underneath,
 *    illuminated exact road centerline on top, and glowing decision boundary.
 */

import * as THREE from 'three';
import * as maplibregl from 'maplibre-gl';
import * as turf from '@turf/turf';
import earcut from 'earcut';
import { loadGeoreferencedPolygonTexture } from '../adapters/tileTextureLoader.js';

function buildCurvedRibbonMesh(coords, originX, originY, s, halfWidthMeters, zMeters) {
  if (!coords || coords.length < 2) return null;

  // Convert GeoJSON coordinates to local meters relative to segment origin
  const pts = coords.map(([lon, lat]) => {
    const mc = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0);
    return [(mc.x - originX) / s, (mc.y - originY) / s];
  });

  const positions = [];
  const indices = [];

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const curr = pts[i];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    // Perpendicular normal in local XY meter plane
    const nx = -dy;
    const ny = dx;

    positions.push(curr[0] + nx * halfWidthMeters, curr[1] + ny * halfWidthMeters, zMeters);
    positions.push(curr[0] - nx * halfWidthMeters, curr[1] - ny * halfWidthMeters, zMeters);
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, d);
    indices.push(a, d, b);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

export class TexturedGeographicLiftLayer {
  constructor({ onStatusChange, onLiftUpdate } = {}) {
    this.id = 'speedtwin-geographic-lift-3d';
    this.type = 'custom';
    this.renderingMode = '3d';

    this.onStatusChange = onStatusChange;
    this.onLiftUpdate = onLiftUpdate;

    this.map = null;
    this.renderer = null;
    this.scene = new THREE.Scene();
    this.camera = new THREE.Camera();

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    this.originMercator = null;
    this.meterScale = 1;

    // Active state
    this.activeSegment = null;
    this.activeColor = '#35E5AA';
    this.enabled = false;
    this.reducedMotion = false;

    // Animation state (meters)
    this.currentLift = 0;
    this.targetLift = 0;
    this.lastFrameTime = 0;

    // Mesh handles for clean GPU disposal
    this.liftGroup = null;
    this.shadowMesh = null;
    this.shadowMat = null;
    this.perimeterMat = null;
    this.roadCoreMat = null;
    this.activeTexture = null;
    this.disposables = [];

    // Cancellation token for async tile fetching
    this.abortController = null;
  }

  onAdd(map, gl) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl,
      antialias: true,
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  onRemove() {
    this.cancelPendingLoad();
    this.clearMeshes();
    this.renderer?.dispose();
    this.renderer = null;
    this.map = null;
  }

  cancelPendingLoad() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  clearMeshes() {
    while (this.rootGroup.children.length > 0) {
      this.rootGroup.remove(this.rootGroup.children[0]);
    }
    this.disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {}
    });
    this.disposables = [];
    if (this.activeTexture) {
      this.activeTexture.dispose();
      this.activeTexture = null;
    }
    this.liftGroup = null;
    this.shadowMesh = null;
    this.shadowMat = null;
    this.perimeterMat = null;
    this.roadCoreMat = null;
    this.originMercator = null;
  }

  setReducedMotion(val) {
    this.reducedMotion = Boolean(val);
  }

  updateColor(hexColor) {
    this.activeColor = hexColor || '#35E5AA';
    if (this.perimeterMat) {
      this.perimeterMat.color.set(this.activeColor);
    }
    if (this.roadCoreMat) {
      this.roadCoreMat.color.set(this.activeColor);
    }
    this.map?.triggerRepaint();
  }

  async setSelection({ segment, color, enabled }) {
    this.enabled = Boolean(enabled);
    this.activeColor = color || '#35E5AA';

    // If disabling or deselecting, smoothly lower the current cutout back into the landscape
    if (!this.enabled || !segment) {
      this.cancelPendingLoad();
      this.activeSegment = null;
      this.targetLift = 0;
      this.lastFrameTime = performance.now();
      if (this.reducedMotion) {
        this.currentLift = 0;
        this.clearMeshes();
        this.onLiftUpdate?.(0, null);
      }
      this.map?.triggerRepaint();
      return;
    }

    // Same segment already built? Just ensure lifted & updated colour!
    if (this.activeSegment && this.activeSegment.id === segment.id && this.liftGroup) {
      this.updateColor(this.activeColor);
      this.targetLift = this.computeTargetLiftMeters(segment);
      this.lastFrameTime = performance.now();
      this.map?.triggerRepaint();
      return;
    }

    // Switching to a new segment: cancel any in-flight tile fetch
    this.cancelPendingLoad();
    this.activeSegment = segment;
    const controller = new AbortController();
    this.abortController = controller;

    // 1. Build Turf.js contextual geographical buffer polygon (38–55m each side)
    const bufferKm = (segment.bufferRadiusMeters || 45) / 1000;
    const bufferPoly = turf.buffer(segment.lineFeature, bufferKm, {
      units: 'kilometers',
      steps: 20,
    });
    if (!bufferPoly?.geometry?.coordinates?.[0]) return;

    const ring = bufferPoly.geometry.coordinates[0];
    const polyBbox = turf.bbox(bufferPoly);

    this.onStatusChange?.({ elevatedTextureStatus: 'loading', warning: null });

    const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() || 8;
    const texResult = await loadGeoreferencedPolygonTexture(polyBbox, {
      targetZoom: 18,
      maxAnisotropy: maxAniso,
      signal: controller.signal,
    });

    if (texResult.aborted || controller.signal.aborted) return;

    if (!texResult.ok) {
      // Explicitly report failure & retain crisp flat MapLibre highlight — NEVER draw a coloured cuboid!
      this.clearMeshes();
      this.onStatusChange?.({
        elevatedTextureStatus: 'error',
        warning: texResult.error,
      });
      this.map?.triggerRepaint();
      return;
    }

    this.onStatusChange?.({
      elevatedTextureStatus: 'ready',
      activeTileZoom: texResult.zoom,
      warning:
        texResult.failedCount > 0
          ? `${texResult.failedCount} of ${texResult.totalCount} satellite tiles failed to load.`
          : null,
    });

    // Build exact georeferenced 3D mesh group
    this.buildTexturedCutoutMesh(segment, ring, texResult);
    this.currentLift = this.reducedMotion ? this.computeTargetLiftMeters(segment) : 0.2;
    this.targetLift = this.computeTargetLiftMeters(segment);
    this.lastFrameTime = performance.now();
    this.map?.triggerRepaint();
  }

  computeTargetLiftMeters(segment) {
    // Physically coherent subtle inspection lift (~24–32m, proportional to buffer width)
    return Math.max(22, Math.min(34, (segment.bufferRadiusMeters || 45) * 0.56));
  }

  buildTexturedCutoutMesh(segment, ring, texResult) {
    this.clearMeshes();

    const origin = maplibregl.MercatorCoordinate.fromLngLat(segment.gpsMid, 0);
    this.originMercator = origin;
    this.meterScale = origin.meterInMercatorCoordinateUnits();
    const ox = origin.x;
    const oy = origin.y;
    const s = this.meterScale;

    // Remove closing duplicate vertex for clean triangulation
    const uniqueRing =
      ring.length > 3 &&
      ring[0][0] === ring[ring.length - 1][0] &&
      ring[0][1] === ring[ring.length - 1][1]
        ? ring.slice(0, -1)
        : ring;

    // Convert polygon ring into local meter XY + exact satellite UVs
    const localPts = [];
    const uvPts = [];
    const flatXY = [];

    for (let i = 0; i < uniqueRing.length; i++) {
      const [lon, lat] = uniqueRing[i];
      const mc = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0);
      const lx = (mc.x - ox) / s;
      const ly = (mc.y - oy) / s;
      localPts.push([lx, ly]);
      flatXY.push(lx, ly);

      const [u, v] = texResult.unitMercatorToUv(mc.x, mc.y);
      uvPts.push([u, v]);
    }

    // Triangulate irregular geographical polygon using earcut
    const triIndices = earcut(flatXY, null, 2);

    // 1. TOP SATELLITE-TEXTURED GEOGRAPHICAL SURFACE (Preserves 100% genuine satellite photo!)
    const topPos = [];
    const topUv = [];
    for (let i = 0; i < localPts.length; i++) {
      topPos.push(localPts[i][0], localPts[i][1], 0);
      topUv.push(uvPts[i][0], uvPts[i][1]);
    }
    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
    topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUv, 2));
    topGeo.setIndex(triIndices);

    this.activeTexture = texResult.texture;
    const topMat = new THREE.MeshBasicMaterial({
      map: this.activeTexture,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const topMesh = new THREE.Mesh(topGeo, topMat);
    topMesh.renderOrder = 4;

    // 2. SUBTLE DARK GEOLOGICAL SIDEWALLS (Thin realistic earth slice rim, ~6m thick)
    const wallDepth = 6.0;
    const wallPos = [];
    const wallCols = [];
    const wallIdx = [];
    const topEdgeCol = new THREE.Color('#162c35');
    const botEdgeCol = new THREE.Color('#041016');

    for (let i = 0; i < localPts.length; i++) {
      const p0 = localPts[i];
      const p1 = localPts[(i + 1) % localPts.length];
      const base = i * 4;
      wallPos.push(
        p0[0], p0[1], 0,
        p1[0], p1[1], 0,
        p1[0], p1[1], -wallDepth,
        p0[0], p0[1], -wallDepth
      );
      wallCols.push(
        topEdgeCol.r, topEdgeCol.g, topEdgeCol.b,
        topEdgeCol.r, topEdgeCol.g, topEdgeCol.b,
        botEdgeCol.r, botEdgeCol.g, botEdgeCol.b,
        botEdgeCol.r, botEdgeCol.g, botEdgeCol.b
      );
      wallIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
    wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(wallCols, 3));
    wallGeo.setIndex(wallIdx);

    const wallMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.renderOrder = 3;

    // 3. ILLUMINATED DECISION PERIMETER OUTLINE (Subtle glowing boundary around irregular Turf polygon)
    const perimPts = [...localPts, localPts[0]].map(
      ([lx, ly]) => new THREE.Vector3(lx, ly, 0.55)
    );
    const perimGeo = new THREE.BufferGeometry().setFromPoints(perimPts);
    const perimMat = new THREE.LineBasicMaterial({
      color: this.activeColor,
      transparent: true,
      opacity: 0.96,
    });
    const perimLine = new THREE.Line(perimGeo, perimMat);
    perimLine.renderOrder = 8;
    this.perimeterMat = perimMat;

    // Crisp outer white accent rim along the lifted boundary
    const whiteRimPts = [...localPts, localPts[0]].map(
      ([lx, ly]) => new THREE.Vector3(lx, ly, 0.8)
    );
    const whiteRimGeo = new THREE.BufferGeometry().setFromPoints(whiteRimPts);
    const whiteRimMat = new THREE.LineBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.72,
    });
    const whiteRimLine = new THREE.Line(whiteRimGeo, whiteRimMat);
    whiteRimLine.renderOrder = 9;

    // 4. EXACT CURVED HIGHWAY CENTRELINE OVERLAY ON TOP OF THE LIFTED SATELLITE SLICE
    const casingGeo = buildCurvedRibbonMesh(segment.coordinates, ox, oy, s, 6.2, 0.35);
    const casingMat = new THREE.MeshBasicMaterial({
      color: '#03151c',
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const casingMesh = casingGeo ? new THREE.Mesh(casingGeo, casingMat) : null;
    if (casingMesh) casingMesh.renderOrder = 6;

    const coreGeo = buildCurvedRibbonMesh(segment.coordinates, ox, oy, s, 4.0, 0.52);
    const coreMat = new THREE.MeshBasicMaterial({
      color: this.activeColor,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const coreMesh = coreGeo ? new THREE.Mesh(coreGeo, coreMat) : null;
    if (coreMesh) coreMesh.renderOrder = 7;
    this.roadCoreMat = coreMat;

    // 5. REFINED SOFT GROUND SHADOW DIRECTLY UNDERNEATH ON BASE MAP (z = 0.08m)
    const shadowGeo = new THREE.BufferGeometry();
    shadowGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
    shadowGeo.setIndex(triIndices);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#010a0f',
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.set(2.5, 3.0, 0.08);
    shadowMesh.renderOrder = 1;
    this.shadowMesh = shadowMesh;
    this.shadowMat = shadowMat;

    // Assemble lifted geographical slice group
    const liftGroup = new THREE.Group();
    liftGroup.add(wallMesh);
    liftGroup.add(topMesh);
    liftGroup.add(perimLine);
    liftGroup.add(whiteRimLine);
    if (casingMesh) liftGroup.add(casingMesh);
    if (coreMesh) liftGroup.add(coreMesh);
    this.liftGroup = liftGroup;

    this.rootGroup.add(shadowMesh);
    this.rootGroup.add(liftGroup);

    this.disposables.push(
      topGeo,
      topMat,
      wallGeo,
      wallMat,
      perimGeo,
      perimMat,
      whiteRimGeo,
      whiteRimMat,
      shadowGeo,
      shadowMat
    );
    if (casingGeo) this.disposables.push(casingGeo, casingMat);
    if (coreGeo) this.disposables.push(coreGeo, coreMat);
  }

  render(gl, matrixOrOptions) {
    if (!this.renderer || !this.originMercator || !this.liftGroup) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - (this.lastFrameTime || now)) / 1000));
    this.lastFrameTime = now;

    // Smooth physically coherent exponential damping for vertical lift
    let stillAnimating = false;
    if (Math.abs(this.currentLift - this.targetLift) > 0.06) {
      if (this.reducedMotion) {
        this.currentLift = this.targetLift;
      } else {
        const lambda = this.targetLift > this.currentLift ? 6.2 : 7.5;
        this.currentLift = THREE.MathUtils.damp(this.currentLift, this.targetLift, lambda, dt);
        stillAnimating = Math.abs(this.currentLift - this.targetLift) > 0.06;
      }
    } else {
      this.currentLift = this.targetLift;
    }

    // Once smoothly lowered to 0 after deselection, dispose GPU resources cleanly
    if (this.targetLift === 0 && this.currentLift <= 0.12 && !this.activeSegment) {
      this.currentLift = 0;
      this.clearMeshes();
      this.onLiftUpdate?.(0, null);
      return;
    }

    this.liftGroup.position.z = this.currentLift;

    const liftRatio = Math.min(1, this.currentLift / Math.max(1, this.targetLift || 26));
    if (this.shadowMesh && this.shadowMat) {
      this.shadowMesh.scale.set(1 + liftRatio * 0.05, 1 + liftRatio * 0.05, 1);
      this.shadowMat.opacity = 0.56 * liftRatio;
    }

    this.onLiftUpdate?.(this.currentLift, this.activeSegment);

    // Compatible with both MapLibre GL JS v4 (matrix array) and v5 (options.defaultProjectionData.mainMatrix)
    const rawMatrix =
      Array.isArray(matrixOrOptions) || ArrayBuffer.isView(matrixOrOptions)
        ? matrixOrOptions
        : matrixOrOptions?.defaultProjectionData?.mainMatrix || matrixOrOptions?.modelViewProjectionMatrix;

    if (!rawMatrix) return;

    const mapMatrix = new THREE.Matrix4().fromArray(rawMatrix);
    const localToMercator = new THREE.Matrix4()
      .makeTranslation(this.originMercator.x, this.originMercator.y, 0)
      .scale(new THREE.Vector3(this.meterScale, this.meterScale, this.meterScale));

    this.camera.projectionMatrix = mapMatrix.multiply(localToMercator);

    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);

    // Render on demand: ONLY keep requesting frames while the vertical elevation animation is moving!
    if (stillAnimating) {
      this.map?.triggerRepaint();
    }
  }
}
