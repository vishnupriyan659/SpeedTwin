# SpeedTwin V11 — Phase 0 Frontend & Backend Integration Audit

**Active Frontend:** `new-frontend/` (React 19.0.1, Vite 8.3.0, Tailwind CSS 4.3.3, Zustand 5.1.0, MapLibre GL 6.22.0)  
**Active Backend:** `server/` (Express 4.21.2, Mongoose 8.10.1, Socket.IO 4.8.4 — 132 routes under `/api`)  
**API Client:** `new-frontend/src/services/speedtwinApiClient.js` + `new-frontend/src/services/apiContracts.ts`

---

## 1. End-to-End Integration Summary

- **Connected Endpoints Consumed by `new-frontend`:** ~35 of 132 backend routes are actively invoked by UI components.
- **Unconsumed Backend Endpoints:** ~97 backend routes exist and pass backend tests (including Chennai Pilot, Settings, Verification Queue, Crash Intelligence, Datasets ingestion, V10 Field Collection sessions, Navigation live session sync/reroute, and several V9 sub-endpoints) but have no active caller in `new-frontend`.
- **Silent Mock Fallback Discipline:** `speedtwinApiClient.js` and `previewDataAdapter.js` correctly throw/return `DATA_UNAVAILABLE` rather than silently fabricating data when `VITE_SPEEDTWIN_API_BASE_URL` is configured and a call fails. However, several individual sections still rendered hardcoded preview strings or local fixtures even in connected mode (documented below).

---

## 2. Workspace-by-Workspace Data Flow Trace

### 2.1 Opening Sequence (`OpeningSequence.jsx`)
- **Flow:** Client-side WebGL/Canvas intro → `onComplete` sets `introComplete: true` in Zustand → reveals Overview dashboard.
- **Status:** Clean cleanup (`engine.dispose()`, resize/keydown/timeout cleanup). Zero API calls.

### 2.2 Global Navigation, Auth & Settings (`DashboardNavigation.jsx`, `AuthModal.jsx`, `useAppStore.js`)
- **Auth Flow:** `AuthModal` → `useAppStore.loginWithBackend` / `registerWithBackend` → `POST /api/auth/login` or `/register` → stores JWT strictly in Zustand RAM (`auth.accessToken`) → injected as `Authorization: Bearer <token>` by `speedtwinApiClient.js`.
- **Gaps Identified:**
  - **No Settings Page:** Gear icon only exposes 2 local toggles (`Reduced camera motion`, `Synthetic speed demo`). `GET/PUT /api/settings` and `POST /api/corridors/:id/synthetic-demo` are never called.
  - **Responsive Nav Omissions:** Compact tablet nav (`768px`) slices `NAV_ITEMS.slice(0, 5)` hiding **Reports**; mobile bottom dock (`390px`) omits **Explore**.
  - **Footer Status Prop (FIXED — BUG-P0-14):** `AppModuleFooter.jsx` previously ignored `moduleContext` and always displayed `"Demonstration mode"`; now detects `isBackendConfigured()`.

### 2.3 Overview (`CorridorMap.jsx`, `CorridorHeader.jsx`, `SegmentSummary.jsx`, `SegmentInspectorDrawer.jsx`, `AnalysisWorkspace.jsx`)
- **Live Flow:** `DashboardPage` mount → `initializeDashboard()` → `previewDataAdapter.fetchCorridors()` (`GET /api/corridors`) → `fetchCorridorBundle(id)` (`GET /api/corridors/:id/map-bundle`) → renders live NH-332 (76 segments) and SH-58 (106 segments) on MapLibre GL.
- **Verified in Chromium:** `GET /api/corridors` (200) and `GET /api/corridors/6b2258542fe2a680b4aa787a/map-bundle` (200) observed; `Live Backend` badge rendered.
- **Remaining Gaps:**
  - `AnalysisWorkspace.jsx:42-55` builds corridor comparison rows by calling `buildCorridorBundle('nh-332')` / `buildCorridorBundle('sh-58')` directly instead of live fetched bundles.
  - `SegmentInspectorDrawer.jsx` does not call `GET /api/segments/:id` or `GET /api/v9/segments/:id/unified`.

### 2.4 Explore (`ExploreWorkspace.jsx`, `ExploreDiscoverySidebar.jsx`, `ExploreMap.jsx`, `ExploreOnboardingModal.jsx`)
- **Live Flow:** `loadExploreNetwork()` fetches all corridors and map bundles via `previewDataAdapter`.
- **Remaining Gaps:**
  - `ExploreOnboardingModal.jsx` is static ("Service Currently Unavailable") — never calls `POST /api/corridors` or `POST /api/live/custom-corridor`.
  - "Chennai Pilot" urban filter returns empty — never calls `/api/chennai/*`.
  - `cachedExploreNetwork` singleton is never invalidated after corridor re-analysis.

### 2.5 Live Drive (`LiveDriveView.jsx`, `LiveDriveJourneyPlanner.jsx`, `LiveDriveNavMap.jsx`, `liveDriveNavRoute.js`)
- **Live Flow:**
  - Origin/Destination search → `GET /api/nav/geocode`
  - Calculate Route → `POST /api/nav/routes` (`autoAnalyseSafety: true`) → TomTom Routing + Safety Segmentation + Hazards
  - Voice Guidance → `speechSynthesis` (`en-IN` and `ta-IN` `TAMIL_HAZARD_TEXT`)
- **Fixed in Phase 0 (BUG-P0-13):** Added `speechSynthesis.cancel()` and `AudioContext.close()` cleanups + autocomplete cancellation guards.
- **Remaining Gaps:**
  - 11 of 13 `speedtwinApi.navigation` methods (`startSession`, `updateSession`, `rerouteSession`, `replayStep`, `endSession`, `offlinePack`, `fetchGuidance`, etc.) are never invoked by `LiveDriveView.jsx`.
  - Replay mode runs the same client-side simulation RAF loop as Demo mode.
  - Off-corridor banner prints `"Reroute ready"` without an active reroute trigger.
  - `calculateDestinationRoutes` drops backend `alternativesSummary` and returns only `[primary]`.

### 2.6 Analytics Workspace (`AnalyticsWorkspace.jsx` + 9 Sections)
| Section | Live APIs Called | Phase 0 Fixes Applied | Remaining Gaps |
|---|---|---|---|
| Safety Overview | Consumes live `mapBundle` | — | None critical |
| Speed Intelligence | `GET /api/v10/speed/explain/:id` | **BUG-P0-07:** Fixed 4 mismatched property names that rendered `"undefined km/h"` | Does not call `/speed/zones`, `/transitions`, `/rural-traffic-coverage` |
| Risk Intelligence | Consumes live `mapBundle` | — | None critical |
| RoadAudit | `GET/POST /roadaudit/assessments*`, `POST /surveys` | **BUG-P0-12:** Restricted live upload to image types; fixed null DEM `"% (estimated)"` | Simulator still uses local hardcoded deltas instead of `POST /roadaudit/simulate` |
| SpeedGuard | `GET/POST /speedguard/checkpoints`, `GET /heatmap/:id` | — | Never calls `/analytics/:id` or `/enforcement-optimise`; heatmap time-band filter mismatches live strings |
| SignAudit AI | `GET /inventory`, `/validation`, `POST /inspect`, `/:id/verify` | **BUG-P0-11:** Fixed bbox `.width`/`.height` (`NaN%`), fixed manual condition mis-calling `/verify`, fixed endpoint label | Never calls `/gap-audit` or `/conflicts`; fetched `validation` not rendered |
| NightSight | `GET /context`, `GET /day-night-compare/:id`, `POST /markings` | — | `liveDayNightCompare` not rendered; weather cards stay `'Unavailable'`; SSD computed locally |
| Crash Intelligence | **None** | — | 100% disconnected from `GET/POST /api/v9/crashes` |
| Validation & Uncertainty | **None** | — | 100% disconnected from `GET/POST /api/validation` & `/api/chennai/speed-validation` |

### 2.7 Strategy Workspace (`StrategyWorkspace.jsx` + 6 Sections)
| Section | Live APIs Called | Phase 0 Fixes Applied | Remaining Gaps |
|---|---|---|---|
| Intervention Planner | **None** | — | Uses static `INTERVENTION_CATEGORIES` instead of `GET /api/interventions` |
| Scenario Simulator | `POST /api/scenarios/evaluate` | — | **Critical remaining gap:** Sends local `concept-*` IDs in `selectedTreatmentIds` while backend matches `TRT_*` IDs |
| Budget Optimiser | `POST /api/budget/optimise` | **BUG-P0-10:** Renders live `selectedAllocations` table when backend succeeds | Category bar chart still charts local manual drafts; no inline sign-in prompt if 401/403 |
| Strategy Comparison | Consumes `backendOptimisation.baselineComparisons` | **BUG-P0-09:** Fixed `segmentsCovered` field mapping (was `"Unavailable"`) | None critical |
| Implementation Plan | `POST/PATCH /api/v10/self-learning/interventions*` | — | Does not load existing trackers on mount; fires un-debounced PATCH on keystroke |
| Digital Twin | 6 `GET` endpoints + `reviewCandidate` + `rollbackVersion` | — | `similarRoads` fetched but not rendered; KPI cards hardcode `"0 recorded"`; no `recordOutcome` / `proposeCandidate` buttons |

### 2.8 Reports Workspace (`ReportsWorkspace.jsx` + 5 Sections)
| Section | Live APIs Called | Phase 0 Fixes Applied | Remaining Gaps |
|---|---|---|---|
| Report Studio | `GET /api/corridors/:id/export/pdf` | — | 5 specialised templates stay locked; error banner replaces server message with static demo copy |
| Data Exports | `GET /api/corridors/:id/export/:format` | — | Clean |
| Evidence Verification | **None** | — | 100% disconnected from `GET/POST /api/verification*` |
| Scientific Validation | `GET /api/v10/validation/comprehensive`, `GET /api/v10/field/templates/:type.csv` | **BUG-P0-08:** Fixed 3 mismatched domain & template keys (prevented HTTP 400 on 3 CSV downloads) + dynamic banner counts | None critical |
| Report History | Local `localStorage` metadata | — | Re-generating after page reload can fall back to preview NH-332 if bundle uncached |
