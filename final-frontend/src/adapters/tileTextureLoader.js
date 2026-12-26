/**
 * SpeedTwin Dynamic Georeferenced Satellite Tile Loader & Provider Resolver
 *
 * Safely resolves satellite imagery from VITE_SATELLITE_TILE_URL:
 * - Supports full XYZ URL templates (e.g. https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=...)
 * - Supports bare MapTiler API keys stored in VITE_SATELLITE_TILE_URL by constructing
 *   the standard MapTiler Satellite v2 XYZ URL template automatically.
 * - Probes the configured provider before rendering so HTTP 401/403 (e.g. MapTiler
 *   Allowed HTTP origin restriction) or network errors are diagnosed cleanly without
 *   exposing credentials, and falls back transparently to permitted public imagery
 *   (Esri World Imagery) while ONLY displaying the provider actually rendered.
 */

const EARTH_HALF_CIRC = 20037508.342789244;

const ESRI_PUBLIC_PROVIDER = {
  id: 'esri-world-imagery',
  name: 'Esri World Imagery',
  tileUrlTemplate:
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community',
  nativeMaxZoom: 18,
  minZoom: 10,
  tileSize: 256,
  isConfiguredPrimary: false,
};

function inferProviderMetaFromUrl(urlStr) {
  const customName = import.meta.env?.VITE_SATELLITE_PROVIDER_NAME?.trim();
  const customAttr = import.meta.env?.VITE_SATELLITE_ATTRIBUTION?.trim();
  const customMaxZoom = Number(import.meta.env?.VITE_SATELLITE_MAX_ZOOM || 0);

  let host = '';
  try {
    host = new URL(urlStr.replace(/\{[zxy]\}/gi, '0')).hostname.toLowerCase();
  } catch {
    host = '';
  }

  if (host.includes('maptiler.com')) {
    return {
      id: 'maptiler-satellite',
      name: customName || 'MapTiler Satellite',
      attribution: customAttr || 'Imagery © MapTiler © OpenStreetMap contributors',
      nativeMaxZoom: customMaxZoom || 19,
      tileSize: 256,
    };
  }
  if (host.includes('arcgisonline.com')) {
    return {
      id: 'esri-world-imagery',
      name: customName || 'Esri World Imagery',
      attribution:
        customAttr || 'Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community',
      nativeMaxZoom: customMaxZoom || 18,
      tileSize: 256,
    };
  }
  if (host.includes('mapbox.com')) {
    return {
      id: 'mapbox-satellite',
      name: customName || 'Mapbox Satellite',
      attribution: customAttr || 'Imagery © Mapbox © Maxar',
      nativeMaxZoom: customMaxZoom || 19,
      tileSize: 256,
    };
  }
  return {
    id: 'custom-satellite',
    name: customName || 'Configured Satellite Provider',
    attribution: customAttr || 'Satellite Imagery Provider',
    nativeMaxZoom: customMaxZoom || 18,
    tileSize: 256,
  };
}

/**
 * Safely parse VITE_SATELLITE_TILE_URL without ever logging or exposing credentials.
 */
function buildConfiguredPrimaryProvider() {
  const raw = String(import.meta.env?.VITE_SATELLITE_TILE_URL || '').trim();
  if (!raw) {
    return {
      ...ESRI_PUBLIC_PROVIDER,
      configuredEnvPresent: false,
      configuredInputType: 'none',
    };
  }

  const isFullUrl = /^https?:\/\//i.test(raw);
  const hasPlaceholders = /\{z\}/i.test(raw) && /\{x\}/i.test(raw) && /\{y\}/i.test(raw);

  if (isFullUrl && hasPlaceholders) {
    const meta = inferProviderMetaFromUrl(raw);
    return {
      ...meta,
      tileUrlTemplate: raw,
      minZoom: 10,
      isConfiguredPrimary: true,
      configuredEnvPresent: true,
      configuredInputType: 'url_template',
    };
  }

  // Handle a bare MapTiler API key placed in VITE_SATELLITE_TILE_URL
  if (!isFullUrl && /^[A-Za-z0-9_-]{16,64}$/.test(raw)) {
    const customName = import.meta.env?.VITE_SATELLITE_PROVIDER_NAME?.trim();
    const customAttr = import.meta.env?.VITE_SATELLITE_ATTRIBUTION?.trim();
    const customMaxZoom = Number(import.meta.env?.VITE_SATELLITE_MAX_ZOOM || 0);
    return {
      id: 'maptiler-satellite',
      name: customName || 'MapTiler Satellite',
      tileUrlTemplate: `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${encodeURIComponent(raw)}`,
      attribution: customAttr || 'Imagery © MapTiler © OpenStreetMap contributors',
      nativeMaxZoom: customMaxZoom || 19,
      minZoom: 10,
      tileSize: 256,
      isConfiguredPrimary: true,
      configuredEnvPresent: true,
      configuredInputType: 'bare_maptiler_key',
    };
  }

  // Unrecognized non-URL string: do NOT feed broken relative URL into MapLibre or Three.js
  return {
    ...ESRI_PUBLIC_PROVIDER,
    configuredEnvPresent: true,
    configuredInputType: 'invalid_format',
  };
}

export const CONFIGURED_SATELLITE_PROVIDER = buildConfiguredPrimaryProvider();
export const FALLBACK_SATELLITE_PROVIDER = ESRI_PUBLIC_PROVIDER;

// Mutable active provider snapshot (starts at configured primary, updated cleanly on probe resolution)
export let SATELLITE_PROVIDER = { ...CONFIGURED_SATELLITE_PROVIDER };

export const OSM_STREET_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const STREET_STYLE_URL = 'osm-raster';

export function lonLatToTileFloat(lon, lat, zoom) {
  const n = Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

/**
 * MapLibre MercatorCoordinate space:
 * x in [0, 1] from -180° to +180° lon
 * y in [0, 1] from +85.0511° (north) to -85.0511° (south)
 */
export function tileToUnitMercator(tx, ty, zoom) {
  const n = Math.pow(2, zoom);
  return [tx / n, ty / n];
}

export function lonLatToUnitMercator(lon, lat) {
  const x = (lon + 180) / 360;
  const latRad = (Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI) / 180;
  const y = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2;
  return [x, y];
}

export function formatTileUrl(z, x, y, provider = SATELLITE_PROVIDER) {
  return provider.tileUrlTemplate
    .replace(/\{z\}/gi, String(z))
    .replace(/\{x\}/gi, String(x))
    .replace(/\{y\}/gi, String(y));
}

// Probe a single real tile via CORS fetch to verify provider availability & exact HTTP status
async function probeProviderTile(provider, sampleCoord = [79.558, 11.926], zoom = 15) {
  const t = lonLatToTileFloat(sampleCoord[0], sampleCoord[1], zoom);
  const tx = Math.floor(t.x);
  const ty = Math.floor(t.y);
  const url = formatTileUrl(zoom, tx, ty, provider);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);

  try {
    const res = await fetch(url, { mode: 'cors', signal: ctrl.signal });
    clearTimeout(timer);
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.startsWith('image/')) {
      return { ok: true, status: res.status };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: res.status,
        reason: 'origin_or_key_restricted',
      };
    }
    return {
      ok: false,
      status: res.status,
      reason: `http_${res.status}`,
    };
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err?.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      reason: isTimeout ? 'timeout' : 'cors_or_network',
    };
  }
}

let cachedResolutionPromise = null;

export function resetSatelliteProviderCache() {
  cachedResolutionPromise = null;
  TILE_IMAGE_CACHE.clear();
}

/**
 * Resolves the active working satellite imagery provider once (or when retried):
 * 1. Tests the configured primary provider (e.g. MapTiler Satellite).
 * 2. If blocked by HTTP 403 (Allowed HTTP origin) or unavailable, falls back cleanly
 *    to Esri World Imagery and reports an honest notice without exposing keys.
 * 3. If both fail, returns ok: false so the UI preserves Street Map cleanly.
 */
export async function resolveActiveSatelliteProvider(
  sampleCoord = [79.558, 11.926],
  options = {}
) {
  const { forceRefresh = false } = options;
  if (forceRefresh) {
    resetSatelliteProviderCache();
  }
  if (cachedResolutionPromise) {
    return cachedResolutionPromise;
  }

  cachedResolutionPromise = (async () => {
    const hostname =
      typeof window !== 'undefined' ? window.location.hostname : 'preview host';

    // 1. Test configured primary provider first
    const primary = CONFIGURED_SATELLITE_PROVIDER;
    const primaryCheck = await probeProviderTile(primary, sampleCoord, 15);
    if (primaryCheck.ok) {
      SATELLITE_PROVIDER = { ...primary };
      return {
        ok: true,
        provider: SATELLITE_PROVIDER,
        usedFallback: false,
        primaryNotice: null,
        errorCategory: null,
      };
    }

    // 2. If primary was MapTiler / custom and failed, test public Esri fallback
    if (primary.id !== FALLBACK_SATELLITE_PROVIDER.id) {
      const fallbackCheck = await probeProviderTile(
        FALLBACK_SATELLITE_PROVIDER,
        sampleCoord,
        15
      );

      let primaryNotice = `${primary.name} unavailable — showing ${FALLBACK_SATELLITE_PROVIDER.name}.`;
      if (primaryCheck.reason === 'origin_or_key_restricted') {
        primaryNotice = `${primary.name} returned HTTP ${primaryCheck.status} (add ${hostname} to Allowed HTTP origins). Showing ${FALLBACK_SATELLITE_PROVIDER.name}.`;
      } else if (primaryCheck.reason === 'timeout') {
        primaryNotice = `${primary.name} timed out — showing ${FALLBACK_SATELLITE_PROVIDER.name}.`;
      }

      if (fallbackCheck.ok) {
        SATELLITE_PROVIDER = { ...FALLBACK_SATELLITE_PROVIDER };
        return {
          ok: true,
          provider: SATELLITE_PROVIDER,
          usedFallback: true,
          primaryNotice,
          errorCategory: null,
        };
      }
    }

    // 3. All satellite providers failed — clear cache so subsequent toggles/retries can recover
    cachedResolutionPromise = null;
    const errorCategory =
      primaryCheck.reason === 'origin_or_key_restricted'
        ? `HTTP ${primaryCheck.status} — ${primary.name} access restricted for ${hostname}`
        : primaryCheck.reason === 'timeout'
          ? 'Timeout — Satellite imagery server did not respond'
          : 'Network / CORS — Unable to load satellite imagery tiles';

    return {
      ok: false,
      provider: null,
      usedFallback: false,
      primaryNotice: null,
      errorCategory,
    };
  })();

  return cachedResolutionPromise;
}

/**
 * Dynamically chooses the highest sharp zoom level (up to provider nativeMaxZoom)
 * that keeps the tile mosaic crisp without excessive tile requests.
 */
export function chooseOptimalTileZoom(
  bbox,
  targetCameraZoom = 17,
  dpr = 1,
  options = {}
) {
  const { maxTiles = 28, provider = SATELLITE_PROVIDER } = options;
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const desired = Math.min(
    provider.nativeMaxZoom || 18,
    Math.max(15, Math.round(targetCameraZoom + (dpr > 1.25 ? 1 : 0)))
  );

  for (let z = desired; z >= 13; z--) {
    const tMin = lonLatToTileFloat(minLon, maxLat, z);
    const tMax = lonLatToTileFloat(maxLon, minLat, z);
    const cols = Math.floor(tMax.x) - Math.floor(tMin.x) + 1;
    const rows = Math.floor(tMax.y) - Math.floor(tMin.y) + 1;
    if (cols * rows <= maxTiles) {
      return {
        zoom: z,
        xStart: Math.floor(tMin.x),
        xEnd: Math.floor(tMax.x),
        yStart: Math.floor(tMin.y),
        yEnd: Math.floor(tMax.y),
        cols,
        rows,
      };
    }
  }

  const z = 14;
  const tMin = lonLatToTileFloat(minLon, maxLat, z);
  const tMax = lonLatToTileFloat(maxLon, minLat, z);
  return {
    zoom: z,
    xStart: Math.floor(tMin.x),
    xEnd: Math.floor(tMax.x),
    yStart: Math.floor(tMin.y),
    yEnd: Math.floor(tMax.y),
    cols: Math.floor(tMax.x) - Math.floor(tMin.x) + 1,
    rows: Math.floor(tMax.y) - Math.floor(tMin.y) + 1,
  };
}

// LRU cache of loaded tile Images keyed by providerId/z/y/x
const TILE_IMAGE_CACHE = new Map();

function fetchSingleTile(z, x, y, provider, signal) {
  const key = `${provider.id}:${z}/${y}/${x}`;
  if (TILE_IMAGE_CACHE.has(key)) {
    return Promise.resolve(TILE_IMAGE_CACHE.get(key));
  }

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';

    const onAbort = () => {
      img.src = '';
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error(`Tile timeout at Z${z}`));
    }, 9000);

    signal?.addEventListener('abort', onAbort, { once: true });

    img.onload = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (img.naturalWidth < 16 || img.naturalHeight < 16) {
        reject(new Error(`Invalid tile image at Z${z}`));
        return;
      }
      if (TILE_IMAGE_CACHE.size > 180) {
        const oldestKey = TILE_IMAGE_CACHE.keys().next().value;
        TILE_IMAGE_CACHE.delete(oldestKey);
      }
      TILE_IMAGE_CACHE.set(key, img);
      resolve(img);
    };

    img.onerror = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(new Error(`Tile fetch failed at Z${z}`));
    };

    img.src = formatTileUrl(z, x, y, provider);
  });
}

/**
 * Loads exact georeferenced high-resolution satellite texture for a buffered
 * geographic polygon bounding box using the verified active satellite provider.
 * Returns a Three.js CanvasTexture with exact unit-Mercator UV mapping bounds.
 */
export async function loadGeoreferencedPolygonTexture(bbox, options = {}) {
  const {
    targetZoom = 17.5,
    maxAnisotropy = 8,
    maxTiles = 28,
    signal,
    forceRefresh = false,
  } = options;

  const centerCoord = [(bbox[0] + bbox[2]) * 0.5, (bbox[1] + bbox[3]) * 0.5];
  const resolved = await resolveActiveSatelliteProvider(centerCoord, { forceRefresh });

  if (signal?.aborted) {
    return { aborted: true };
  }

  if (!resolved.ok || !resolved.provider) {
    return {
      ok: false,
      error: resolved.errorCategory || 'Satellite imagery provider unavailable.',
      primaryNotice: resolved.primaryNotice,
    };
  }

  const activeProvider = resolved.provider;
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const plan = chooseOptimalTileZoom(bbox, targetZoom, dpr, {
    maxTiles,
    provider: activeProvider,
  });

  const tileSize = activeProvider.tileSize || 256;
  const canvas = document.createElement('canvas');
  canvas.width = plan.cols * tileSize;
  canvas.height = plan.rows * tileSize;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#081e26';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let loadedCount = 0;
  let failedCount = 0;

  const tasks = [];
  for (let r = 0; r < plan.rows; r++) {
    for (let c = 0; c < plan.cols; c++) {
      const tx = plan.xStart + c;
      const ty = plan.yStart + r;
      tasks.push(
        fetchSingleTile(plan.zoom, tx, ty, activeProvider, signal)
          .then((img) => {
            if (signal?.aborted) return;
            ctx.drawImage(img, c * tileSize, r * tileSize, tileSize, tileSize);
            loadedCount += 1;
          })
          .catch((err) => {
            if (err?.name !== 'AbortError') failedCount += 1;
          })
      );
    }
  }

  await Promise.all(tasks);

  if (signal?.aborted) {
    return { aborted: true };
  }

  if (loadedCount === 0) {
    return {
      ok: false,
      error: `Unable to load ${activeProvider.name} tiles at Z${plan.zoom}.`,
      primaryNotice: resolved.primaryNotice,
    };
  }

  const [minMx, minMy] = tileToUnitMercator(plan.xStart, plan.yStart, plan.zoom);
  const [maxMx, maxMy] = tileToUnitMercator(plan.xEnd + 1, plan.yEnd + 1, plan.zoom);

  const THREE = await import('three');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(16, maxAnisotropy);
  texture.needsUpdate = true;

  const unitMercatorToUv = (mx, my) => {
    const u = (mx - minMx) / (maxMx - minMx);
    const v = 1 - (my - minMy) / (maxMy - minMy);
    return [u, v];
  };

  return {
    ok: true,
    texture,
    zoom: plan.zoom,
    loadedCount,
    totalCount: plan.cols * plan.rows,
    failedCount,
    unitMercatorToUv,
    providerName: activeProvider.name,
    attribution: activeProvider.attribution,
    usedFallback: resolved.usedFallback,
    primaryNotice: resolved.primaryNotice,
  };
}

export const EARTH_HALF_CIRCUMFERENCE_METERS = EARTH_HALF_CIRC;
