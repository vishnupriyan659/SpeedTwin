# SpeedTwin V11 — Phase 0 Performance & Reliability Report

**Measurement Date:** 2026-12-21  
**Environment:** Windows (Node.js v26.13.1, npm 11.20.0, Vite 8.4.4, MongoDB Atlas + isolated MongoMemoryServer)

---

## 1. Before-and-After Performance Measurements (Verified Benchmarks)

| Metric | Before Phase 0 | After Phase 0 | Improvement | Notes |
|---|---:|---:|---|---|
| **Cold `POST /api/nav/routes` + Safety Analysis (Ambattur → Tiruvallur, 33.71 km, 97 segs)** | 16,570 ms *(prior baseline)* / 9,521 ms *(Phase 0 pre-fix)* | **7,800 ms** *(6,168 ms analysis + 1,632 ms routing)* | **-52.9% vs prior** / **-18.1% vs pre-fix** | Parallel origin/dest geocoding, parallel Overpass tile cache & 6.5 s bounded budget, zero sequential DB queries in segment loop (`skipDbLookup: true`). |
| **Warm / Cached `POST /api/nav/routes` (`autoAnalyseSafety: true`)** | ~7,987 ms *(re-ran full analysis even on cache hit)* | **< 50 ms** *(skips redundant re-analysis when `safetyAnalysisCompleted === true`)* | **>99% reduction** | Fixed in `navigationController.js:62`. |
| **100-Segment Speed Intelligence Loop (`skipDbLookup: true`)** | ~1,369 ms (local DB) / ~5–8 s (Atlas RTT) | **< 50 ms** *(regression-tested `< 250 ms`)* | **>25× faster** | Eliminated 194 redundant Mongoose queries per route calculation. |
| **Backend Cold Import / Unit Test Startup (`cvDetectionService.js`)** | ~14 s per process (top-level `@tensorflow/tfjs` import) | **< 1 s** (lazy-loaded only on CV inference) | **>10× faster cold boot** | Fixed in `cvDetectionService.js`. |
| **Unit Test `tests/unit/v10Phase1Speed.test.js` (7 tests)** | 10,095 ms | **27 ms** | **374× faster** | Eliminated 10 s Mongoose `bufferTimeoutMS` stall when DB disconnected. |
| **Unit Test `tests/unit/masterPhases0to9.test.js` (4 tests)** | 20,852 ms | **254 ms** | **82× faster** | Same Mongoose readyState guard + lazy TF.js import. |

---

## 2. Current Measured System Latencies

### Backend & Database
- **MongoDB Atlas connection time:** 762 ms (`external_mongodb`)
- **Embedded MongoDB fallback startup (when offline):** 12,069 ms (5.5 s Atlas timeout + wiredTiger boot)
- **Fast read endpoints (`/api/health`, `/api/corridors`, `/api/v10/speed/config`, `/api/v10/validation/comprehensive`):** 10–60 ms
- **Corridor re-analysis (`POST /api/corridors/:id/analyse`, NH-332 76 segs, 1000 MC iterations):** 2,022 ms
- **Scientific validation (`POST /api/validation/run`):** 1,662 ms
- **Chennai viewport (`GET /api/chennai/viewport?hub=ambattur`):** 4,455 ms (cached OSM parsing + spatial joins)
- **Live external providers:**
  - TomTom Search v2: 273 ms (warm) / 1,190 ms (cold)
  - TomTom Routing v1 (Ambattur→Tiruvallur): 1,632 ms
  - TomTom Traffic Flow v4 (Chennai): 563 ms
  - Open-Meteo Weather: 713–791 ms
  - Open-Meteo Elevation: 198–331 ms
  - Esri World Imagery Tile HEAD: 187–222 ms
  - OSM Overpass public mirrors: frequently throttled (>6 s timeout; bounded at 6.5 s budget so routes degrade cleanly to geometry-only)

### Frontend Build & Browser Load Times (Chromium)
- **Production build (`npm.cmd run build`):** 14.82 s (3,331 modules transformed)
- **Main JS bundle size:** `dist/assets/index-*.js` = **4,023.67 kB (1,102.72 kB gzip)** — **Major optimization opportunity for V11 Phase 1!** (`maplibre-gl` worker = 506 kB, `html2canvas` = 198 kB, `index.es` = 160 kB, `css` = 198.96 kB / 31.69 kB gzip).
- **Localhost initial load (with intro skip + map settle):**
  - Desktop `1920×1080`: 9.30 s (cold Vite dev transform)
  - Laptop `1366×768`: 6.44 s (warm Vite dev)
  - Tablet `768×1024`: 6.39 s
  - Mobile `390×844`: 6.03 s
- **Vercel CDN production load (`1920×1080`):** 7.08 s (HTML TTFB 340 ms warm; main bundle 4.56 MB)

---

## 3. Reliability, Memory & Lifecycle Findings

| Area | Status | Details |
|---|---|---|
| MapLibre GL & ResizeObserver cleanup | **PASS** | `CorridorMap.jsx`, `ExploreMap.jsx`, `LiveDriveNavMap.jsx` properly call `map.remove()`, `ro.disconnect()`, and cancel RAFs. |
| GPS `watchPosition` cleanup | **PASS** | `LiveDriveView.jsx` clears geolocation watch on unmount & mode switch. |
| Web Speech & AudioContext cleanup | **FIXED (BUG-P0-13)** | Added `window.speechSynthesis.cancel()` on unmount/mute/stop and `audioCtxRef.current.close()` on unmount. |
| Autocomplete stale response race | **FIXED (BUG-P0-13)** | Added `cancelled` guard in `LiveDriveJourneyPlanner.jsx` debounced `useEffect`s. |
| Un-debounced PATCH on keystroke | **REMAINING (P1)** | `ImplementationPlanSection.jsx:543-595` still fires `PATCH /api/v10/self-learning/interventions/:id/status` per keystroke — schedule debounce/onBlur fix in Phase 1. |
| Frontend bundle splitting | **REMAINING (P1)** | 4.02 MB monolithic entry chunk should be code-split (lazy-loading `ExploreWorkspace`, `AnalyticsWorkspace`, `StrategyWorkspace`, `ReportsWorkspace`, `LiveDriveView`, `jspdf`, `three`). |
| Corridor re-analysis ObjectId churn | **DOCUMENTED** | `POST /api/corridors/:id/analyse` deletes and recreates `RoadSegment` documents with new `_id`s. Recommend upserting by `(corridorId, segmentCode)` in Phase 1 so downstream references (`InterventionTracker`, `RoadDesignAssessment`) remain stable. |
