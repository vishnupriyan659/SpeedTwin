# SpeedTwin V11 — Phase 4 Offline-First Rural Navigation Architecture

## 1. System Architecture Overview

SpeedTwin V11 Phase 4 implements a modular, licence-clean **offline-first rural safety navigation architecture** built on top of the existing MERN stack and Vite React TypeScript frontend without adding heavyweight third-party dependencies or altering teammate visual components.

```mermaid
flowchart TD
  A["Online Route / Corridor Preparation\n(NH-332, SH-58, or Online Routed Journey)"] --> B["Offline Journey Package Generator\n(server/.../offlinePackageService.js)\nSHA-256 Checksum + ODbL 1.0 Filter"]
  B --> C["Browser Download Manager\n(offlinePackageManager.ts)\nSize Estimate · Progress · Cancel · Verify"]
  C --> D["IndexedDB Local Storage\n(indexedDbManager.ts — 9 Stores)"]
  E["Production Service Worker\n(public/sw.js + sw-precache-manifest.json)\nStatic App Shell & Lazy Chunks ONLY"] --> F["Offline App Startup & Reload\n(/offline & Dashboard Shell)"]
  G["8-State Connectivity Manager\n(connectivityManager.ts)\nHealth Probe · Debounce · Backoff"] --> H["Offline Map Matching Engine\n(offlineMapMatchingEngine.ts)\nwatchPosition · Zero Network Calls"]
  D --> H
  H --> I["Local Predictive Hazard Engine\n(offlineWarningEngine.ts)\nAdaptive Lookahead · 6-Cat Speed"]
  I --> J["Bilingual Voice & Vector Fallback\n(offlineVoiceGuidance.ts +\nOfflineRouteCanvasFallback.tsx)"]
  D --> K["Offline Field Evidence Queue\n(offlineSyncManager.ts)\nConsent · User Isolation · Conflict Guard"]
  G --> K
  K -->|"Connectivity Restored"| L["Secure Idempotent Sync API\n(POST /api/v11/offline/sync/observations)\nOwner Check · Reviewer Protection"]
```

## 2. The 11 Modular Components

| Module | File Path | Core Responsibility |
|---|---|---|
| **A. Online Route Preparation** | `server/src/services/navigation/routingProviderService.js` & `routeSafetyAnalysisService.js` | Calculates online routes and enriches segments/hazards when connected |
| **B. Offline Journey Package Generator** | `server/src/services/v11/navigation/offlinePackageService.js` | Builds licence-clean ODbL 1.0 packages with SHA-256 checksum, size estimate, bilingual templates, and missing-evidence report |
| **C. IndexedDB Local Storage Manager** | `new-frontend/src/offline/indexedDbManager.ts` | Manages 9 atomic stores, schema versioning, Web Crypto SHA-256 verification, quota checks, and user scoping |
| **D. Service Worker & App Shell Cache** | `new-frontend/public/sw.js`, `manifest.webmanifest`, `offline-fallback.html`, `swRegistration.ts`, `vite.config.ts` | Precaches versioned static app shell + lazy JS/CSS chunks; strictly excludes `/api/*`, auth, and third-party map tiles |
| **E. Offline GPS Map-Matching Engine** | `new-frontend/src/offline/offlineMapMatchingEngine.ts` | Pure browser-side local matching against saved route geometry (`MATCHED`, `AMBIGUOUS`, `LOW_CONFIDENCE`, `OFF_ROUTE`, `GPS_UNAVAILABLE`, `STALE_LOCATION`), sustained deviation & route rejoining |
| **F. Local Predictive Hazard Engine** | `new-frontend/src/offline/offlineWarningEngine.ts` | Adaptive lookahead, direction filtering, continuous-approach duplicate suppression, and strict 6-category offline speed separation |
| **G. Offline Driver Guidance & Vector Display** | `new-frontend/src/offline/offlineVoiceGuidance.ts` & `OfflineRouteCanvasFallback.tsx` | Verifies local installed `ta-IN` / `en-IN` voices (`localService === true`), synthesized chime fallback, zero-tile SVG route display |
| **H. Offline Field Evidence Queue** | `new-frontend/src/offline/offlineSyncManager.ts` | Consent-gated local capture for road signs, schools, crossings, lighting, geometry with `PENDING_SYNC..CONFLICT_DETECTED` statuses |
| **I. Connectivity & Sync Manager** | `new-frontend/src/offline/connectivityManager.ts` & `v11OfflineController.js` | 8-state connectivity tracking, bounded exponential backoff, foreground reconnect sync, idempotent server upload |
| **J. Data Freshness & Expiry Manager** | `new-frontend/src/offline/freshnessPolicy.ts` | Versioned expiry policies across 8 data categories; never interrupts an active offline journey |
| **K. Offline Navigation Benchmark** | `scripts/runPhase4OfflineBenchmark.mjs` & `GET /api/v11/offline/benchmark` | Evaluates online-vs-offline parity, SHA-256 tamper/expiry detection, latency, and slow-approach alert reduction |

## 3. Strict Security & Honesty Boundaries
- **Zero backend secrets in browser bundle:** No MongoDB URIs, TomTom API keys, JWT secrets, or server credentials are imported or serialized into offline packages.
- **Zero Service Worker caching of private APIs:** `/api/*` and `/socket.io/*` bypass Service Worker caches completely.
- **Honest offline limitations:** Live traffic, live third-party incidents, current weather (after 3 h TTL), and new route calculation/rerouting are explicitly reported as unavailable offline.
- **Active-journey update protection:** Service Worker updates defer `SKIP_WAITING` and reload while an active journey is running (`setActiveJourneyGuard(true)`).
