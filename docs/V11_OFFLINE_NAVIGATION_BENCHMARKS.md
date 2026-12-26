# SpeedTwin V11 — Phase 4 Offline Navigation Benchmarks & Resilience Report

**Benchmark Script:** `node scripts/runPhase4OfflineBenchmark.mjs --export`  
**Exported JSON Artifact:** `datasets/demo/v11_phase4_offline_benchmark_results.json`  
**Live API Endpoint:** `GET /api/v11/offline/benchmark`  
**Classification:** `SIMULATED_ENGINEERING_BENCHMARK` (`isEmpiricalFieldValidation: false`) — NOT physical Tamil Nadu highway smartphone field validation.

---

## 1. Online vs Offline Parity & Performance Metrics (Measured)

| Metric | Measured Result | Sample / Scope | Notes |
|---|---|---|---|
| **Offline Package Preparation Time** | `1.95 ms` | Benchmark NH-332 package (`15` segs, `3` hazards) | Deterministic canonical JSON + SHA-256 checksum |
| **Benchmark Package Size** | `26,315 bytes` (`25.7 KB`) | NH-332 benchmark pack | Full 76-segment seeded NH-332 corridor pack ~`65–85 KB` |
| **SHA-256 Valid Package Verification** | `PASS` (`VERIFIED_READY`) | `1/1` valid pack | Verified on both backend & browser Web Crypto |
| **Tampered Package Detection** | `PASS` (`CORRUPTED`, HTTP `422`) | `1/1` modified pack | Rejected before saving to IndexedDB |
| **Expired Package Detection** | `PASS` (`EXPIRED`) | `1/1` `+30d` clock shift | Labelled visibly without interrupting active journey |
| **Online vs Offline Warning Parity** | **`100.0%`** (`40/40` fixes) | `40` comparable fixes on identical saved geometry/hazards | Exact match on `matchStatus` and emitted `alertId` sequence |
| **Local Offline GPS + Warning Latency (P50 / P95)** | **`0.462 ms` / `1.978 ms`** | `40` local fixes (`0` HTTP calls) | Well within 1 Hz (`1000 ms`) real-time budget |
| **Desktop (`1366×768`) Full Offline PWA Lifecycle** | **PASS (`9.7 s`)** | Playwright Chromium + active SW + IndexedDB | Includes download, `setOffline(true)`, full reload, local warning, off-route, queue, reconnect sync, delete |
| **Mobile (`390×844`) Offline PWA Reload & Run** | **PASS (`6.9 s`)** | Playwright Chromium mobile emulation | Zero horizontal overflow (`<= 4 px`); NOT physical phone validation |

---

## 2. Phase 3.5 Slow-Approach Re-Alert Investigation & Stress Parity (`120` Journeys / `11,952` Fixes / `252` Hazards)

| Metric | Combined (`252` Hazards) | Frozen Holdout (`84` Hazards, `seed=99202735`) | Interpretation |
|---|---|---|---|
| **Warning Lead-Time Adequacy** | **`100.0%`** (`252/252`) | **`100.0%`** (`84/84`) | Zero late warnings, zero missed warnings |
| **Alerts per Kilometre** | `0.71 / km` | `0.67 / km` | Low driver alert load |
| **Non-Critical Slow-Approach Duplicate Reminders** | **`0`** (suppressed via continuous-approach guard) | **`0`** | Verified directly in `v11Phase4OfflineEngine.test.js` (`SAME_APPROACH_ALREADY_ANNOUNCED` suppression at `45 s` dwell) |
| **Critical Imminent Escalation Re-Alerts** (`RAILWAY_CROSSING`, `ROAD_CLOSURE`, `VERIFIED_SPEED_LIMIT_TRANSITION` crossing `>140m -> <=90m`) | `28` | `8` | Intentionally retained for safety-critical imminent stop/regulatory transitions; we did NOT suppress critical escalations just to make a counter read `0` |

---

## 3. Resilience Scenario Verification Matrix (19 Failure & Edge Conditions)

| # | Scenario | Verification Method | Measured Outcome |
|---|---|---|---|
| 1 | Internet disconnected before journey | Playwright `test:offline` (`context.setOffline(true)`) | `PASS` — `/offline` reloads from SW cache; saved NH-332 opens from IndexedDB |
| 2 | Internet disconnected mid-journey | `connectivityManager.ts` + offline engine | `PASS` — switches to `OFFLINE_PACKAGE_READY`; live traffic labelled `UNAVAILABLE_OFFLINE` |
| 3 | Application reload while offline | Playwright `page.reload()` while `setOffline(true)` | `PASS` — SW serves cached `index.html` + lazy `OfflineWorkspacePage` chunk |
| 4 | Network restored mid-journey | Playwright `setOffline(false)` + health probe | `PASS` — connectivity recovers & foreground sync uploads pending queue |
| 5 | Intermittent connectivity | `connectivityManager.ts` debounce + exponential backoff | `PASS` — bounded retry (`4s..60s`), no continuous spam polling |
| 6 | Backend unavailable (internet up) | `connectivityManager.ts` `/api/health` failure hysteresis | `PASS` — reports `BACKEND_UNAVAILABLE` distinct from `OFFLINE` |
| 7 | Traffic provider unavailable | `/api/health` `tomtomConfigured: false` check | `PASS` — reports `PROVIDER_UNAVAILABLE` |
| 8 | Corrupted package | Unit + integration `POST /api/v11/offline/packages/verify` | `PASS` — rejected (`CORRUPTED`, HTTP `422`), refused by IndexedDB |
| 9 | Expired package | Unit `freshnessPolicy.ts` + `verifyOfflinePackageIntegrity` | `PASS` — flagged `EXPIRED`; active journey continues safely without auto-delete |
| 10 | Browser storage full | `indexedDbManager.ts` `navigator.storage.estimate()` guard | `PASS` — refuses download with explicit KB shortage error before writing |
| 11 | Storage cleared / evicted | `listSavedOfflinePackages()` empty state & persistence notice | `PASS` — honest empty state + best-effort storage warning |
| 12 | GPS signal loss | Unit `matchOfflineGpsToPackage({ signalLost: true })` | `PASS` — returns `GPS_UNAVAILABLE` & suppresses unreliable alerts |
| 13 | User logout | `useAppStore` auth user scope -> `anonymous-device` | `PASS` — `byOwner` IndexedDB index isolates per-user observation queues |
| 14 | Account switching | Integration `POST /api/v11/offline/sync/observations` | `PASS` — cross-user record blocked with `OWNER_MISMATCH_CROSS_USER_BLOCKED` |
| 15 | Expired authentication (JWT) | Integration `POST /api/v11/offline/sync/observations` + `offlineSyncManager.ts` | `PASS` — HTTP `401 AUTH_EXPIRED`, local queue preserved intact for retry |
| 16 | Synchronisation interrupted | `offlineSyncManager.ts` catch handler | `PASS` — items reset to `SYNC_FAILED` with incremented `retryCount`, zero data loss |
| 17 | Duplicate synchronisation requests | Integration retry test + `activeSyncPromise` lock | `PASS` — `duplicateCount: 1`, `syncedCount: 0`, zero duplicate DB rows |
| 18 | Unsupported local Tamil voice | `offlineVoiceGuidance.ts` (`localService === true` check) | `PASS` — reports `CHIME_AND_TEXT_FALLBACK`, never claims offline Tamil TTS played |
| 19 | Route deviation while offline | Unit + Playwright `simulate-offroute-btn` | `PASS` — switches to `OFF_ROUTE`, stops obsolete alerts, reports online reroute required |

---

## 4. Expected Online vs Offline Behavioural Differences (Transparent Disclosure)
1. **Live Traffic:** Strictly marked `UNAVAILABLE_OFFLINE` (`observedLiveTrafficSpeedKmh: null`).
2. **Real-Time Incidents:** Excluded from offline packages (`LIVE_PROVIDER_INCIDENT` stripped and rejected by verifier).
3. **Current Weather:** Suppressed as `UNAVAILABLE_OFFLINE` once forecast TTL (`> 3 h`) expires.
4. **Rerouting:** Offline sustained route deviation halts obsolete turn-by-turn guidance and advises that internet connectivity is required for new route calculation; SpeedTwin does **not** fabricate offline routes.
