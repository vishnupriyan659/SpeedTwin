# SpeedTwin V11 — Phase 0 Master Application Audit

**Audit Date:** 2026-12-21  
**Repository:** `https://github.com/vishnupriyan659/SpeedTwin`  
**Audit Branch:** `feature/v11-phase0-stability-audit` (branched from `origin/main` at `44a1b4e`)  
**Live Production URL Audited (Read-Only):** `https://speed-twin.vercel.app/`  
**Primary Objective:** Track 1 — Safer Speeds on Rural Roads and Highways (NH-332 Koliyanur–Valavanur & SH-58 Chengalpattu–Thirukazhukundram)

---

## 1. Executive Summary

SpeedTwin is a functional, architecturally rich MERN geospatial road safety digital twin consisting of a **132-endpoint Express/MongoDB backend** (`server/`) and a **React 19 + Vite 8 + Tailwind CSS v4 + MapLibre GL frontend** (`new-frontend/`). The legacy `client/` frontend was deleted from version control in teammate commit `ec8fa34`, leaving `new-frontend/` as the sole active frontend.

During Phase 0 we synchronized with `origin/main`, inspected every backend service, controller, model, and frontend component, audited MongoDB Atlas vs embedded fallback behavior, tested all **132 API endpoints** in isolation, profiled live external providers and navigation latency, ran Vitest + Playwright visual/browser suites across 4 viewports, compared localhost with `https://speed-twin.vercel.app/`, and applied **15 targeted stability/integration bug fixes** without redesigning the UI or breaking teammate work.

### Key Metrics at a Glance
| Metric | Verified Value |
|---|---|
| Local `main` vs `origin/main` | Synchronised at `44a1b4e` (0 ahead, 0 behind) |
| Unmerged Remote Feature Branches | `origin/graphite-lime-theme` (`d1ea384`, 65 files by Harshini V), `origin/frontend-redesign` (`594edd6`) |
| Registered Express API Endpoints | **132** (dynamically counted from `router.stack`) |
| Active Database (Host Runtime) | MongoDB Atlas (`external_mongodb` / `mongodb_atlas`, 762 ms connect, DB name `test`) |
| Seeded Rural Corridors & Segments | **2 corridors, 182 segments** (NH-332: 76 segments / 7.43 km; SH-58: 106 segments / 10.454 km; 0 duplicates; 0 orphans) |
| Vitest Unit + Integration Suite | **84 / 84 passing** across 16 test files (including 4 new V11 Phase 0 regressions) |
| Playwright Visual Layout Regression | **3 / 3 passing** (`1920×1080`, `1366×768`, `390×844`) + verified `768×1024` tablet (`overflowX: false`) |
| Production Frontend Build (`vite build`) | **PASS** in 14.82 s (`tsc --noEmit`: 0 errors) |
| Bugs Discovered / Fixed in Phase 0 | **28 discovered** · **15 fixed & regression-tested** · **13 architectural/scope gaps documented for Phase 1** |
| Real-World Empirical Validation | **0 / 7 domains empirically evaluated** (`NOT_EVALUATED` — 0 real field speed observations, 0 authorised crash records on Atlas) |

---

## 2. GitHub Synchronisation & Branch Audit

- **Initial State:** Branch `main` tracking `origin/main` at `44a1b4e` (`refactor code structure` by `vakeer56 <mailvarun17@gmail.com>`). Previously observed `9896b57` is an ancestor commit (`Fix Tailwind CSS rendering and restore original SpeedTwin UI with visual regression tests` by `vishnupriyan659`).
- **Teammate Modifications Identified:**
  - `ec8fa34` (`vakeer56`): Removed all 34 tracked files in legacy `client/`.
  - `44a1b4e` (`vakeer56`): Added LAN CORS helper (`server/src/utils/corsOrigins.js`), `ALLOW_LAN_ORIGINS`, dynamic LAN API base URL resolution in `speedtwinApiClient.js`, Docker/Compose refinements, `yarn.lock`, and `tests/unit/localNetworkConfig.test.js`.
  - `d1ea384` on **`origin/graphite-lime-theme`** (`Harshini V <itsharshini07-code>`, 2026-12-20 21:22 IST): 65 frontend files applying a Graphite & Electric Lime theme. Exists **only on that unmerged remote branch**; preserved untouched per Phase 0 rules.
- **Uncommitted Working Tree Files Preserved:** `package-lock.json` and `yarn.lock` had prior local modifications (reflecting removal of legacy `client` workspace entries) and were preserved intact onto `feature/v11-phase0-stability-audit`.

---

## 3. Complete Architecture Overview

```
React 19 + Vite 8 + Tailwind v4 + Zustand (new-frontend/src)
  ├── Workspaces: OpeningSequence, Overview, Explore, Live Drive, Analytics (9 tabs), Strategy (6 tabs), Reports (5 tabs), AuthModal
  ├── Adapters: previewDataAdapter, exploreNetworkAdapter, analyticsAdapter, strategyAdapter, reportsAdapter
  └── Centralized Client: speedtwinApiClient.js (in-memory Bearer JWT + x-speedtwin-session; zero silent mock fallback)
        │  HTTP / JSON / Multipart (CORS + LAN-aware; Vite proxy /api & /socket.io -> 127.0.0.1:5000)
        ▼
Express 4 + Socket.IO Server (server/src/app.js + server/src/index.js)
  ├── Middleware: Helmet, LAN-aware CORS, Rate Limiter (300 req/min), Zod Validation, Multer (CSV/GeoJSON 10MB, Image 5MB), RBAC (`requireReviewerRole`)
  ├── Routes: server/src/routes/index.js (132 endpoints across Auth, Corridors, Verification, Scenarios, Budget, Datasets, Live v8, Chennai, V9 PS1 Modules, V10 Phase 1, Navigation Phases 1-3, Phases 4-7, Self-Learning Phase 8, Validation Phase 9)
  ├── Controllers (17 files) -> Domain Services (35 files: geospatial, speedFusion, dualRisk, MonteCarlo, budgetOptimiser MCKP, RoadAudit, SpeedGuard, SignAudit/CV, NightSight, Routing/Nav, Self-Learning)
  └── Mongoose 8 ODM (31 model files, 54 collections, 18 2dsphere geospatial indexes)
        │
        ├── Primary DB: MongoDB Atlas (`external_mongodb`) -> automatic dev fallback to `embedded_mongodb_server` (wiredTiger in `%TEMP%\speedtwin-mongodb-data`)
        └── External Providers: TomTom Search v2, TomTom Routing v1, TomTom Traffic Flow v4 & Tiles, OpenStreetMap Overpass & Nominatim, OSRM Fallback, Open-Meteo Weather & Elevation, Esri World Imagery
```

### Obsolete / Stale Artefacts Identified (Not Deleted Without Confirmation)
- `client/` directory on disk still contains untracked `dist/`, `node_modules/`, `public/`, `src/` leftovers after `ec8fa34` deleted tracked files.
- Root `package.json` still lists `"workspaces": ["client", "server"]` and legacy scripts `dev:client`, `dev:legacy`, `build:legacy`.
- `new-frontend/package.json` contains leftover AI Studio dependencies (`@google/genai`, `express`, `dotenv`, `tsx`, `@types/express`) and 3 competing lockfiles (`package-lock.json`, `yarn.lock`, `bun.lock`).
- `new frontend.zip` (7.06 MB) and `eng.traineddata` (5.20 MB) reside at repository root.

---

## 4. Database Health & Data Integrity Audit

| Check | MongoDB Atlas (Host) | Embedded Fallback (Sandbox/Offline) |
|---|---|---|
| Connection Mode | `external_mongodb` (`mongodb_atlas`) | `embedded_mongodb_server` |
| Connection Time | 762 ms | 12,069 ms (incl. 5.5 s primary timeout) |
| Database Name | `test` *(URI omits explicit DB name)* | `speedtwin` |
| Collections / 2dsphere Indexes | 54 collections / 18 geospatial indexes | 54 collections / 18 geospatial indexes |
| NH-332 Segments / Length / SafetyZones | **76 segments** / 7.43 km / 1 zone | 76 segments / 7.43 km / 1 zone |
| SH-58 Segments / Length / SafetyZones | **106 segments** / 10.454 km / 10 zones | 106 segments / 10.454 km / 0 zones |
| Total Segments / Duplicates / Orphans | **182** / 0 duplicates / 0 orphans | **182** / 0 duplicates / 0 orphans |
| Empirical Field Speed Obs / Crashes / Trackers | **0 / 0 / 0** | **0 / 0 / 0** |

**Root Cause of Previously Observed False Fallback Reporting (FIXED — BUG-P0-01):**  
`server/src/config/database.js` stored `mode: 'external_mongodb'`, whereas `server/src/routes/index.js` checked `dbStatus.mode === 'primary_mongodb'`. As a result, `/api/health` **always falsely reported `cloudPrimaryConnected: false` and `isFallbackDatabase: true`** even when actively connected to MongoDB Atlas! Additionally, `/api/health` previously leaked `uriSummary` and raw `fallbackReason` driver strings. Both are now fixed via `getPublicDatabaseStatus()`.

---

## 5. Security & Privacy Review

| Control | Status | Findings |
|---|---|---|
| Password Hashing & JWT | **PASS** | `crypto.scryptSync` (16-byte random salt, 64-byte key) + `timingSafeEqual`; HS256 JWT; in-memory frontend token only (never `localStorage`). |
| RBAC Privilege Escalation | **PASS** | Public `POST /api/auth/register` strictly assigns `viewer`; privileged roles require admin Bearer JWT or `ADMIN_BOOTSTRAP_KEY` (verified 403). |
| Health Endpoint Hardening | **FIXED (BUG-P0-01)** | Removed `uriSummary` and raw `fallbackReason` from public `/api/health`; zero `mongodb://` strings exposed. |
| Secrets Hygiene | **PASS (with note)** | `.env` is gitignored and never printed. `docs/postman/SpeedTwin_Backend.postman_collection.json` previously contained hardcoded `speedtwin-local-bootstrap-dev` — parameterized to `{{adminBootstrapKey}}`. |
| CORS Policy | **WARNING (Documented)** | `server/src/utils/corsOrigins.js:55` allows any `/\.vercel\.app$|\.netlify\.app$/` origin with `credentials: true`. Recommend restricting to explicit deployment origins (`speed-twin.vercel.app`) before production hardening. |
| Rate Limiting & Uploads | **PASS** | 300 req/min API limiter; Multer 10 MB CSV/GeoJSON & 5 MB image-only filter; Mongoose `ValidationError` mapped to HTTP 400. |
| GPS Privacy & Consent | **PASS** | Explicit `consentGranted: true` required for `LIVE_GPS_MODE` and journey recording; `x-speedtwin-session` scopes personal journeys; SpeedGuard heatmap enforces k ≥ 3 anonymity. |

---

## 6. Bugs Discovered & Fixed in Phase 0

| Bug ID | Severity | Location | Issue | Phase 0 Fix & Verification |
|---|---|---|---|---|
| **BUG-P0-01** | Critical | `database.js`, `routes/index.js` | `/api/health` falsely reported `cloudPrimaryConnected: false` on Atlas, leaked `uriSummary`/`fallbackReason`, hardcoded `132`. | Added `getPublicDatabaseStatus()` and dynamic route counting. Verified live on `http://localhost:5000/api/health` and in `v11Phase0Regressions.test.js`. |
| **BUG-P0-02** | High | `cvDetectionService.js` | Top-level `import * as tf from '@tensorflow/tfjs'` added ~14 s to cold startup and ~93 s to Vitest collection. | Lazy-loaded `@tensorflow/tfjs` inside `runRoadImageInference()`. Unit suite runtime plunged (e.g., `masterPhases0to9.test.js`: 20.8 s → 0.25 s). |
| **BUG-P0-03** | High | `routingProviderService.js`, `routeSafetyAnalysisService.js`, `navigationController.js`, `speedIntelligenceService.js` | Sequential origin/dest geocoding, sequential 3×5.5 s Overpass tiles, 194 sequential DB lookups inside route analysis, and redundant re-analysis on cache hits (`16.57 s` previously). | Parallelized geocoding & Overpass tile lookups (6.5 s budget), skipped DB lookups for ephemeral route segments (`skipDbLookup: true`) and disconnected Mongoose, skipped re-analysis on already-analysed cache hits. Cold Ambattur→Tiruvallur route+safety dropped from 16.57 s (9.52 s baseline) to **7.80 s** (geometry-only `<1.5 s`, 100 synthetic segs `<50 ms`). |
| **BUG-P0-04** | Medium | `unifiedRiskEngineService.js`, `roadAuditService.js`, `speedPredictionValidationService.js`, `corridorController.js`, `security.js`, `verificationService.js` | Missing resources returned HTTP 500 instead of 404; Overpass failure on corridor creation returned 500 instead of 503; `YES`/`NO` on `pedestrianSeparation` threw 500 `ValidationError`. | Set `err.statusCode = 404` / `503`, mapped Mongoose `ValidationError` → 400, normalized `YES`/`NO` → `CONFIRMED_PRESENT`/`CONFIRMED_ABSENT`. Verified in `v11Phase0Regressions.test.js`. |
| **BUG-P0-05** | High | `Dockerfile` | `COPY client/package*.json ./client/` broke Docker builds after `ec8fa34` deleted `client/package.json`. | Removed dead `client/package*.json` copy line. |
| **BUG-P0-06** | High | `tests/integration/masterPhases0to9Api.test.js` | Hardcoded `'2026-12-20T10:00:00Z'` caused `REJECTED_OUT_OF_ORDER_TIMESTAMP` failure on Dec 21+. | Replaced with realistic relative timestamps (`Date.now() + 60000`, etc.). Suite now passes 5/5. |
| **BUG-P0-07** | Critical | `SpeedIntelligenceSection.jsx` | Read wrong `driverGuidance` field names (`osmRecordedLimitKmh`, `suppressed`, `recommendedSafeSpeedKmh`, `advisoryMessage`), rendering literal `"undefined km/h"`. | Aligned all fields to `osmRecordedSpeedKmh`, `numericalGuidanceSuppressed`, `advisorySpeedKmh`, `cautionMessage`. Verified zero `"undefined km/h"` in Chromium. |
| **BUG-P0-08** | Critical | `ScientificValidationSection.jsx` | 3 of 7 domain/template keys (`gps_drive_telemetry`, `road_geometry_audit`, `traffic_sign_audit`) mismatched `previewFixtures.js` IDs → HTTP 400 on 3 CSV template downloads & 3 domains never hydrated; banner hardcoded `0 / 7`. | Added exact key mappings and dynamic banner counters. Verified live in Chromium. |
| **BUG-P0-09** | High | `StrategyComparisonSection.jsx` | Read `raw.coveredSegments` while backend returns `segmentsCovered`, rendering `"Unavailable"`. | Read `raw?.segmentsCovered ?? raw?.coveredSegments`. |
| **BUG-P0-10** | Critical | `BudgetOptimiserSection.jsx` | Even after successful `POST /api/budget/optimise`, allocations table still rendered local `corridorDrafts` instead of `selectedAllocations`. | Added live table rendering of `budget.backendOptimisation.selectedAllocations` when backend optimisation succeeds. |
| **BUG-P0-11** | High | `SignAuditSection.jsx` | Bounding box read `.w`/`.h` instead of `.width`/`.height` (`NaN%`); manual condition dropdown erroneously hit `/verify`; UI showed wrong endpoint path. | Fixed bounding-box dimensions, staged manual condition cleanly before explicit verify/reject, fixed endpoint label to `POST /api/v9/signaudit/inspect`. |
| **BUG-P0-12** | Medium | `RoadAuditSection.jsx` | Allowed CSV/GeoJSON uploads to image-only `/api/v9/roadaudit/surveys`; rendered `"% (estimated)"` when `estimatedTerrainGradientPct` was `null`. | Validated image extensions on live backend upload and added null-safe `'Unavailable (DEM pending)'` display. |
| **BUG-P0-13** | Medium | `LiveDriveView.jsx`, `LiveDriveJourneyPlanner.jsx` | Missing `speechSynthesis.cancel()` and `AudioContext.close()` cleanup; stale autocomplete race in planner. | Added unmount/mute/stop cleanup and async cancellation guards. |
| **BUG-P0-14** | Low | `AppModuleFooter.jsx` | Ignored `moduleContext` prop and hardcoded `"Demonstration mode"` even when connected to live backend. | Derived live vs preview status from `isBackendConfigured()` and respected `moduleContext`. |
| **BUG-P0-15** | Medium | `docs/postman/` | Hardcoded `speedtwin-local-bootstrap-dev` in Postman collection. | Parameterized with `{{adminBootstrapKey}}` and added secret-free environment variables. |

---

## 7. Localhost vs Production Deployment (`https://speed-twin.vercel.app/`)

| Dimension | Localhost (`http://localhost:3000` + `:5000`) | Vercel Production (`https://speed-twin.vercel.app/`) |
|---|---|---|
| Availability | HTTP 200 (Frontend & Backend active) | HTTP 200 (771 ms cold / 340 ms warm CDN hit) |
| Deployed Commit ID | `44a1b4e` + Phase 0 branch fixes | **UNVERIFIED** (no commit SHA exposed in headers/HTML; bundle hash `index-0Tlrg2hB.js` = 4.56 MB differs from local 4.02 MB build) |
| Backend Connectivity | **Connected** (`Live Backend`, MongoDB Atlas, TomTom, Open-Meteo) | **Disconnected** (`UI Preview` badge; `VITE_SPEEDTWIN_API_BASE_URL` unset; 0 backend API URLs in bundle) |
| Corridor Data | Live NH-332 (76 segs) & SH-58 (106 segs) from Atlas | Static `previewDataAdapter` fixtures |
| Responsive Overflow (`1920×1080`) | `overflowX: false`, 1 canvas | `overflowX: false`, 1 canvas |
| Console Errors | 0 during interactive workspace flow (1 favicon/asset 404 on initial page) | 1 resource 404 on initial load |
