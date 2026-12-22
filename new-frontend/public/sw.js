/**
 * SpeedTwin V11 — Phase 4 Production Service Worker
 *
 * Security & Compliance Rules:
 *  - Versioned application shell cache ONLY (HTML, JS chunks, CSS, manifest, icons, offline fallback).
 *  - NEVER caches /api/*, /socket.io/*, authentication responses, private field evidence, or sensitive reports.
 *  - NEVER caches prohibited third-party map tiles (OSM raster tiles, Esri/MapTiler satellite, TomTom).
 *  - Supports controlled cache invalidation on new releases and deferred activation (SKIP_WAITING)
 *    so an active offline navigation journey is never disrupted by an unexpected reload.
 */

const SHELL_CACHE_PREFIX = 'speedtwin-shell-';
const SHELL_CACHE_VERSION = 'v11.4.0';
const SHELL_CACHE_NAME = `${SHELL_CACHE_PREFIX}${SHELL_CACHE_VERSION}`;

const CORE_SHELL_URLS = [
  '/',
  '/index.html',
  '/offline-fallback.html',
  '/manifest.webmanifest',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg',
];

async function precacheAppShell() {
  const cache = await caches.open(SHELL_CACHE_NAME);
  // Precache core shell entries individually so one optional miss never aborts installation
  await Promise.allSettled(
    CORE_SHELL_URLS.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'reload' });
        if (res && res.ok) {
          await cache.put(url, res.clone());
        }
      } catch {
        // Handle interrupted install gracefully
      }
    })
  );

  // Also precache all built JS/CSS chunks listed in sw-precache-manifest.json
  try {
    const manifestResp = await fetch('/sw-precache-manifest.json', { cache: 'reload' });
    if (manifestResp && manifestResp.ok) {
      const data = await manifestResp.json();
      const assets = Array.isArray(data?.assets) ? data.assets : [];
      // Batch in small chunks to avoid overloading browser install connections
      const batchSize = 8;
      for (let i = 0; i < assets.length; i += batchSize) {
        const slice = assets.slice(i, i + batchSize);
        await Promise.allSettled(
          slice.map(async (assetUrl) => {
            if (typeof assetUrl !== 'string' || !assetUrl.startsWith('/')) return;
            const res = await fetch(assetUrl, { cache: 'reload' });
            if (res && res.ok) {
              await cache.put(assetUrl, res.clone());
            }
          })
        );
      }
    }
  } catch {
    // Dev server or offline during install — core shell still cached
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheAppShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith(SHELL_CACHE_PREFIX) && k !== SHELL_CACHE_NAME)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isForbiddenCachePath(url) {
  const path = url.pathname;
  if (path.startsWith('/api/') || path === '/api' || path.startsWith('/socket.io')) return true;
  return false;
}

function isApprovedStaticAsset(url) {
  const path = url.pathname;
  if (path.startsWith('/assets/') || path.startsWith('/icons/')) return true;
  if (path === '/manifest.webmanifest' || path === '/offline-fallback.html' || path === '/index.html') return true;
  return /\.(js|mjs|css|svg|png|webp|woff2?)$/i.test(path);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Strictly ignore cross-origin requests (never cache third-party map tiles, TomTom, satellite, or auth APIs)
  if (url.origin !== self.location.origin) return;

  // Strictly bypass API and Socket.IO endpoints
  if (isForbiddenCachePath(url)) return;

  // SPA navigation requests: network-first, falling back to cached /index.html -> /offline.html
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const networkResp = await fetch(req);
          if (networkResp && networkResp.ok && url.pathname === '/') {
            const cache = await caches.open(SHELL_CACHE_NAME);
            cache.put('/index.html', networkResp.clone()).catch(() => {});
          }
          return networkResp;
        } catch {
          const cache = await caches.open(SHELL_CACHE_NAME);
          const cachedIndex = (await cache.match('/index.html')) || (await cache.match('/'));
          if (cachedIndex) return cachedIndex;
          const fallback = await cache.match('/offline-fallback.html');
          if (fallback) return fallback;
          return new Response('SpeedTwin Offline — Cached app shell unavailable.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })()
    );
    return;
  }

  // Approved static application assets (including lazy JS/CSS chunks): cache-first with safe backfill
  if (isApprovedStaticAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE_NAME);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const net = await fetch(req);
          if (net && net.ok && net.type === 'basic') {
            cache.put(req, net.clone()).catch(() => {});
          }
          return net;
        } catch {
          return new Response('', { status: 504, statusText: 'Offline static asset not cached' });
        }
      })()
    );
  }
});
