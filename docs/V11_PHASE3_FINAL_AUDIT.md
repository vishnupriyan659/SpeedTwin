# SpeedTwin V11 — Phase 3 Completion Audit, Bug-Fix & Independent Verification Report

**Audit Date:** 2026-12-22  
**Current Branch:** `feature/v11-phase3-predictive-navigation` (branched cleanly from verified Phase 2 checkpoint `85529cc`)  
**Commit / Push / Deploy Status:** Uncommitted, unpushed, undeployed pending explicit user approval.  
**Frontend Redesign Policy:** Zero edits to teammate's visual design, theme, layout, animations, typography, or map styling (`new-frontend/` untouched).  
**Total Registered Backend API Endpoints:** **175** (`+13` new Phase 3 endpoints; all `162` prior endpoints 100% backward compatible).

---

## 1. Phase 3 Implementation Status Summary
- **Total Features Individually Audited:** `35`
- **`IMPLEMENTED_AND_VERIFIED` (Backend + Automated Tests):** `29`
- **`REQUIRES_FRONTEND_INTEGRATION` (Backend Verified, Ready for Teammate's Redesigned UI):** `4` (alternative comparison panel, 6-state matcher/6-category speed card, Scenarios A–J replay/benchmark UI, Phase 4 offline-pack download button — core V10 Live Drive UI continues to work seamlessly)
- **`REQUIRES_FIELD_VALIDATION` (Software Verified, Physical Highway/Device Testing Pending):** `2` (in-vehicle Tamil/English browser speech synthesis playback; physical smartphone GPS highway trials on NH-332 & SH-58)
- **`NOT_IMPLEMENTED`:** `0` within Phase 3 scope (full PWA Service Worker + IndexedDB offline tile engine is explicitly deferred to Phase 4).
- **Bugs Discovered & Corrected During This Independent Audit:** **`7`** genuine reproducible defects fixed with dedicated unit & integration regression tests!

---

## 2. Independent Audit of All 35 Phase 3 Features

| # | Feature | Source Files & API Endpoint | Frontend Integration Status | Audit Test & Actual Result | Status Classification | Remaining Limitation |
|---:|---|---|---|---|---|---|
| 1 | Origin & destination search | `routingProviderService.js` (`GET /api/nav/geocode`, `/autocomplete`) | Wired in `LiveDriveJourneyPlanner` | TomTom Search v2 + Nominatim rural-town disambiguation verified | `IMPLEMENTED_AND_VERIFIED` | Depends on external provider availability |
| 2 | Current GPS location support | `routingProviderService.js` (`GET /api/nav/reverse`) | Wired in `LiveDriveView` | Reverse geocode & coordinate validation verified | `IMPLEMENTED_AND_VERIFIED` | Browser geolocation requires HTTPS/localhost |
| 3 | Route generation | `routingProviderService.js` (`POST /api/nav/routes`) | Wired in `LiveDriveView` | All 4 live journeys (A–D) succeeded via `TOMTOM_ROUTING_V1` (`281–1110 ms`); never fabricates straight lines on failure | `IMPLEMENTED_AND_VERIFIED` | Provider-dependent when offline |
| 4 | Alternative routes | `routingProviderService.js` (`POST /api/nav/routes`) | `REQUIRES_FRONTEND_INTEGRATION` | Returned `2` genuine routes on all 4 live journeys; never fabricates alternatives if provider returns 1 | `IMPLEMENTED_AND_VERIFIED` | Teammate UI panel pending (`V11_PHASE3_FRONTEND_HANDOVER.md`) |
| 5 | Route safety comparison | `dynamicSegmentationAndAlternativesService.js` (`GET /api/nav/routes/:routeId/safety-profile`) | `REQUIRES_FRONTEND_INTEGRATION` | Normalized exposure per 10 km; anti-gaming guardrail suppresses ranking when completeness `<0.35` or gap `>0.25` | `REQUIRES_FRONTEND_INTEGRATION` | Backend verified; UI comparison card handed over |
| 6 | Dynamic road segmentation | `dynamicSegmentationAndAlternativesService.js`, `routeSafetyAnalysisService.js` | Consumed via `/analyse` | Context boundaries + distance caps + pre-indexed Phase 2 OSM enrichment (`51–87` segments across journeys A–D) | `IMPLEMENTED_AND_VERIFIED` | Rural OSM lacks widths/shoulders |
| 7 | GPS road matching | `predictiveMapMatchingService.js` (`POST /api/nav/sessions/:code/location`) | Wired via `/update` alias | 6 explicit statuses (`MATCHED`, `LOW_CONFIDENCE`, `AMBIGUOUS`, `OFF_ROUTE`, `GPS_UNAVAILABLE`, `STALE_LOCATION`); `100%` accuracy on 44-fix benchmark | `IMPLEMENTED_AND_VERIFIED` | Needs physical multipath field validation |
| 8 | Predictive hazard anticipation | `predictiveHazardAndGuidanceService.js` (`GET /upcoming-hazards`, `/location`) | Partial (V10 alerts wired) | 19 categories, route-relative distance & ETA, 6 provenance labels, passed-hazard & parallel-road filtering verified | `IMPLEMENTED_AND_VERIFIED` | Mapped OSM proximity ≠ live pedestrian presence |
| 9 | Advance speed transition warnings | `predictiveHazardAndGuidanceService.js` (`computePredictiveSpeedTransition`) | Handed over | IRC:73/AASHTO perception-reaction + vehicle/wet deceleration + SSD; warns `+120 m` to `+350 m` earlier than fixed 150 m baseline | `IMPLEMENTED_AND_VERIFIED` | Experimental kinematics; not certified |
| 10 | School-zone warnings | `routeSafetyAnalysisService.js`, `predictiveHazardAndGuidanceService.js` | Wired | Discovered `5` school proximity hazards on live NH-332; qualifies offset >35 m as unverified frontage | `IMPLEMENTED_AND_VERIFIED` | OSM proximity only |
| 11 | Village-entry warnings | `routeSafetyAnalysisService.js`, `predictiveHazardAndGuidanceService.js` | Wired | Discovered `1` on NH-332 & `5` on SH-58 via Phase 2 OSM v0.6 enrichment; Scenario A verified | `IMPLEMENTED_AND_VERIFIED` | Boundary radius is heuristic |
| 12 | Sharp-curve warnings | `routeSafetyAnalysisService.js` (`computePolylineCurvature`) | Wired | Discovered `7–15` curve candidates across journeys A–D; tagged `MODEL_DERIVED_HAZARD` | `IMPLEMENTED_AND_VERIFIED` | Superelevation unmeasured |
| 13 | Junction warnings | `routeSafetyAnalysisService.js` | Wired | Discovered `3–5` major junctions across journeys A–D from maneuver + topology | `IMPLEMENTED_AND_VERIFIED` | Live signal phasing unavailable |
| 14 | Pedestrian crossing warnings | `routeSafetyAnalysisService.js`, `predictiveHazardAndGuidanceService.js` | Wired | Preserves short crossing boundaries (`>=25 m`); Scenario D verified | `IMPLEMENTED_AND_VERIFIED` | Sparse rural OSM crossing tags |
| 15 | Verified speed-limit transitions | `routeSafetyAnalysisService.js` (**Fixed `BUG-P3-AUDIT-03`**) | Handed over | Batch `PostedSpeedLimit` lookup emits `VERIFIED_SPEED_LIMIT_TRANSITION` (`FIELD_VERIFIED_HAZARD`) when adjacent verified limits differ; unit/API verified | `IMPLEMENTED_AND_VERIFIED` | `0%` verified limits on NH-332/SH-58 until field survey |
| 16 | Explainable speed recommendations | `predictiveHazardAndGuidanceService.js` (`buildUnifiedDriverGuidance`) | Partial (V10 banner wired) | Strictly separates all 6 speed categories + `engineeringExplanation` + `reasonCodes` + `dataQuality.missingEvidence` | `REQUIRES_FRONTEND_INTEGRATION` | New 6-slot card handed over to teammate |
| 17 | Tamil voice guidance events | `predictiveHazardAndGuidanceService.js` (`VOICE_TEMPLATES`, `ta-IN`) | Handed over | Verified Tamil UTF-8 templates, priority, expiry & fallback contract in CLI & API | `REQUIRES_FIELD_VALIDATION` | In-vehicle Android/iOS Tamil speech voice not yet physically tested |
| 18 | English voice guidance events | `predictiveHazardAndGuidanceService.js` (`en-IN`) | Wired (V10) + Phase 3 contract | Verified structured `voiceGuidanceEvents` with `interruptionPolicy` | `IMPLEMENTED_AND_VERIFIED` | Physical road audio test pending |
| 19 | Alert prioritisation | `predictiveHazardAndGuidanceService.js` | Handed over | 7-tier priority hierarchy (`100` down to `30`), queue cap `<=3`, emitted/suppressed audit log verified | `IMPLEMENTED_AND_VERIFIED` | None on backend |
| 20 | Duplicate warning suppression | `predictiveHazardAndGuidanceService.js` (**Fixed `BUG-P3-AUDIT-01` & `01b`**) | Handed over | Single-linkage clustering + member-level cooldown yields **`0`** duplicate cluster alerts on Scenario J | `IMPLEMENTED_AND_VERIFIED` | None on backend |
| 21 | NightSight navigation integration | `nightSightService.js`, `liveNavigationSessionService.js` | Wired | Local NOAA solar phase (zero HTTP calls on GPS update); unknown lighting remains `LIGHTING_UNKNOWN` | `IMPLEMENTED_AND_VERIFIED` | `0%` OSM lighting coverage on NH-332/SH-58 |
| 22 | Weather-aware caution | `nightSightService.js`, `routeSafetyAnalysisService.js` | Wired | Live Open-Meteo retrieved on all 4 journeys; atmospheric visibility never equated to SSD | `IMPLEMENTED_AND_VERIFIED` | Modelled forecast, not roadside sensor |
| 23 | Real-time traffic integration | `routeSafetyAnalysisService.js`, `liveNavigationSessionService.js` (**Fixed `BUG-P3-AUDIT-02`**) | Handed over | Live TomTom Flow v4 probed & cached per route (`30, 37, 47, 48 km/h` across journeys A–D) and surfaced in `observedTrafficSpeedKmh` | `IMPLEMENTED_AND_VERIFIED` | Rural secondary roads may return `DATA_UNAVAILABLE` |
| 24 | Relevant incident identification | `routeSafetyAnalysisService.js` (`fetchChennaiIncidents` bounded 3.5 s) | Handed over | Projects incidents `<=55 m` from route centreline as `LIVE_PROVIDER_INCIDENT` / `ROADWORKS` / `ROAD_CLOSURE` | `IMPLEMENTED_AND_VERIFIED` | Sparse rural incident reporting |
| 25 | Navigation session management | `liveNavigationSessionService.js` (`POST /sessions`, `GET`, `/pause`, `/resume`, `/complete`, `/stop`, `DELETE`) | Partial (V10 start/end wired) | Full lifecycle + `410 Gone` expiry checks + `503` DB-unavailable guard verified via HTTP | `IMPLEMENTED_AND_VERIFIED` | Pause/Resume/Delete buttons handed over |
| 26 | Journey progress tracking | `liveNavigationSessionService.js` | Wired | Remaining km, dynamic ETA, active/upcoming segments verified across all 4 live journeys | `IMPLEMENTED_AND_VERIFIED` | None on backend |
| 27 | Automatic rerouting | `liveNavigationSessionService.js` (**Fixed `BUG-P3-AUDIT-04`**) | Partial (`/reroute` wired) | Supports inline `autoReroute: true` + `POST /reroute` with 15 s cooldown, dedup, version bump, alert cancellation & failure recovery; live NH-332 reroute succeeded in `2,091.9 ms` (`v1 -> v2`) | `IMPLEMENTED_AND_VERIFIED` | Needs live network during reroute |
| 28 | Route deviation detection | `liveNavigationSessionService.js` | Wired | Confirmed after 2 consecutive valid-accuracy fixes `>75 m` off route (`fix1=OFF_ROUTE`, `fix2=OFF_ROUTE`, `deviationDetected=true`) | `IMPLEMENTED_AND_VERIFIED` | None |
| 29 | Journey completion | `liveNavigationSessionService.js` (`ARRIVED` + `POST /complete`) | Wired | Auto-arrival `<60 m` after 70% progress + explicit `/complete` verified | `IMPLEMENTED_AND_VERIFIED` | None |
| 30 | Journey replay | `navigationReplayAndBenchmarkService.js` (`GET/POST /api/v11/navigation/demo-scenarios`) | `REQUIRES_FRONTEND_INTEGRATION` | All 10 scenarios (A–J) + play/pause/seek/speed verified via API & CLI; strictly `SIMULATED_JOURNEY` | `REQUIRES_FRONTEND_INTEGRATION` | Teammate Scenario A–J picker pending |
| 31 | GPS signal loss handling | `predictiveMapMatchingService.js` | Handed over | `permissionDenied` / `signalLost` / `null` coords -> `GPS_UNAVAILABLE`, numeric guidance suppressed | `IMPLEMENTED_AND_VERIFIED` | None |
| 32 | Low-confidence GPS handling | `predictiveMapMatchingService.js` | Wired | Accuracy `>55 m` -> `LOW_CONFIDENCE`, `numericGuidanceSuppressed: true`, legacy `SUPPRESSED_LOW_GPS_ACCURACY` preserved | `IMPLEMENTED_AND_VERIFIED` | None |
| 33 | Navigation scientific benchmarks | `navigationReplayAndBenchmarkService.js` (`GET /api/v11/navigation/benchmark`) | `REQUIRES_FRONTEND_INTEGRATION` | Compares Phase 3 vs 3 baselines using Phase 1 stats engine (`isEmpiricalFieldValidation: false`) | `REQUIRES_FRONTEND_INTEGRATION` | Physical driving trials pending (`REQUIRES_FIELD_VALIDATION`) |
| 34 | Offline route package preparation | `liveNavigationSessionService.js` (`GET /api/nav/routes/:routeId/offline-pack`) | Handed over | `SpeedTwin-V11-OfflinePack-1.0` with expiry, ODbL attribution & zero third-party traffic tiles/feeds | `IMPLEMENTED_AND_VERIFIED` | Full PWA SW/IndexedDB deferred to Phase 4 |
| 35 | Navigation privacy & consent controls | `liveNavigationSessionService.js` | Wired | `LIVE_GPS_MODE` requires `consentGranted: true` (400 otherwise), transient default (`persistHistoryConsented: false`), ownership check (`404`), `DELETE` endpoint verified | `IMPLEMENTED_AND_VERIFIED` | No raw GPS printed to server logs |

---

## 3. Genuine Bugs Discovered & Corrected During This Audit

1. **`BUG-P3-AUDIT-01` (Imminent-Transition Cooldown Bypass Causing Duplicate Cluster Alerts):** In `predictiveHazardAndGuidanceService.js`, `imminentTransition` bypassed the 35 s cooldown for normal hazards/clusters after 8 s, causing a 2nd alert inside Scenario J. Restricted imminent re-alert bypass strictly to critical regulatory/closure/railway hazards.
2. **`BUG-P3-AUDIT-01b` (Single-Linkage Hazard Clustering Split):** In `predictiveHazardAndGuidanceService.js`, grouping compared each hazard against only the first hazard's entry boundary (`anchorDistM`), splitting Scenario J's 3-hazard cluster (spaced 75 m and 20 m apart, 95 m span) into 2 separate alerts. Switched to single-linkage clustering (`<= 90 m` consecutive gap, capped at `180 m` total span), reducing Phase 3 `duplicateClusterAlerts` from **`1` to `0`**.
3. **`BUG-P3-AUDIT-02` (Disconnected Real-Time Traffic Flow in `driverGuidance`):** `liveNavigationSessionService.js` passed `liveTraffic: null` into `buildUnifiedDriverGuidance()`, leaving `observedTrafficSpeedKmh` permanently `null` even when TomTom Flow v4 had coverage. Added a bounded 3 s cached `fetchTrafficFlowForPoint` probe during route safety analysis (`route.trafficFlowSnapshot`) and wired it into `driverGuidance` (preserving `0` external HTTP calls during GPS updates).
4. **`BUG-P3-AUDIT-03` (Missing `VERIFIED_SPEED_LIMIT_TRANSITION` Hazard Generation):** `routeSafetyAnalysisService.js` previously skipped `PostedSpeedLimit` lookup and never emitted `VERIFIED_SPEED_LIMIT_TRANSITION` hazards. Added a single batch query of verified `PostedSpeedLimit` records per route and automatic `VERIFIED_SPEED_LIMIT_TRANSITION` (`FIELD_VERIFIED_HAZARD`) emission whenever consecutive segments change verified posted speed limits.
5. **`BUG-P3-AUDIT-04` (Missing Inline `autoReroute`, Expired Route/Session `410 Gone`, and DB-Unavailable `503`):** Added inline `autoReroute: true` trigger on confirmed deviation, strict `410 Gone` checks for expired routes/sessions, and a `503` guard when `mongoose.connection.readyState !== 1`.
6. **`BUG-P3-AUDIT-05` (Hardcoded Speed Fallbacks Removed):** Eliminated hardcoded `?? 60` fallback in `routeSafetyAnalysisService.js` (`zoneBenchmarkKmh` and SSD reference speed) and hardcoded `targetReferenceSpeedKmh: 45` in `navigationReplayAndBenchmarkService.js`; missing speed references now cleanly return `null`.
7. **`BUG-P3-AUDIT-06` (Incomplete Warning Provenance Fields):** Added explicit `timestamp`, `source`, `evidenceStatus`, `relevantUpcomingLocation`, and `confidence` fields to every emitted alert in `predictiveHazardAndGuidanceService.js`.

---

## 4. Real Live Provider Journey Verification Results (Section 3)
Executed live against `TOMTOM_ROUTING_V1`, `TOMTOM_TRAFFIC_FLOW_V4`, `OPEN_METEO_V1`, and local Phase 2 OSM v0.6 enrichment snapshots on an isolated `MongoMemoryServer` (zero writes to Atlas):

| Journey | Route | Provider | Distance | ETA | Geometry Pts | Segments | Hazards | Live Traffic Flow | Weather | Route Calc | Safety Analysis |
|---|---|---|---:|---:|---:|---:|---:|---|---|---:|---:|
| **A** | Ambattur → Tiruvallur | `TOMTOM_ROUTING_V1` | `30.95 km` | `59.2 min` | `829` | `87` | `19` (`15` curve, `4` jct) | **`30 km/h`** (`LIVE_DATA`) | Partly cloudy | `1,110.4 ms` | `5,738.5 ms` |
| **B** | Koliyanur → Valavanur (**NH-332**) | `TOMTOM_ROUTING_V1` | `8.43 km` | `13.4 min` | `175` | `51` | **`26`** (`5` school, `5` jct, `11` curve, `3` bus, `1` rbt, `1` village) | **`37 km/h`** (`LIVE_DATA`) | Partly cloudy | **`281.5 ms`** | **`1,576.3 ms`** |
| **C** | Chengalpattu → Thirukazhukundram (**SH-58**) | `TOMTOM_ROUTING_V1` | `10.45 km` | `14.0 min` | `152` | `66` | **`19`** (`5` village, `7` curve, `3` jct, `2` bus, `1` bump, `1` hosp) | **`47 km/h`** (`LIVE_DATA`) | Clear sky | **`721.3 ms`** | **`1,482.7 ms`** |
| **D** | CIT Kundrathur → Sriperumbudur | `TOMTOM_ROUTING_V1` | `13.65 km` | `22.6 min` | `188` | `71` | `15` (`10` curve, `5` jct) | **`48 km/h`** (`LIVE_DATA`) | Partly cloudy | **`463.2 ms`** | `6,261.4 ms` |

- **Simulated GPS Trace Traversal Across All 4 Real Routes:** Confirmed monotonic remaining-distance decrease, active road name updates (e.g. `"Villupuram - Puducherry Saalai"`, `"Sadras - Chengalpattu - Kancheepuram - Arakkonam - Tiruthani Road"`), dynamic ETA updates, active segment switching, and `verifiedPostedLimitKmh: null` honesty (`0%` verified limits until field survey).
- **Live Deviation & Rerouting Check (NH-332 Journey B):** Two off-route fixes (`140 m` lateral) triggered `fix1Status: "OFF_ROUTE"`, `fix2Status: "OFF_ROUTE"`, `deviationDetected: true`, and live `rerouteNavigationSession()` succeeded with `routeVersion: 2` in **`2,091.9 ms`**.
- **External Provider Outage Guardrail:** Verified inside the sandboxed network-blocked environment that when TomTom and OSRM both fail (`403`), SpeedTwin returns `503` (`"All routing providers failed — no synthetic straight-line route fabricated"`).

---

## 5. MongoDB Atlas Connectivity & TLS Verification (Section 6)
- Tested safely via `mongoose.createConnection(env.MONGODB_URI)` with **strict default TLS verification enabled** (zero credential printing, zero write operations):
  - **Result:** `configured: true`, **`connected: true`**, **`tlsVerified: true`**, latency **`1,974 ms`**, active database **`test`** (`53` collections).
  - **Diagnosis of Previous TLS Alert:** The earlier `ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR` occurred when connecting from a network/IP blocked by Atlas Network Access or sandbox proxy. On normal host outbound connectivity with strict TLS intact, Atlas connects reliably. All automated tests remain strictly isolated on `MongoMemoryServer` (`forceMemory: true`).

---

## 6. Scientific Benchmark Results (Simulated Traces — NOT Real-World Validation)
Executed via `node scripts/runNavigationBenchmark.mjs` across **10 scenarios (A–J)** / **44 GPS fixes** (`isEmpiricalFieldValidation: false`, `realWorldEmpiricalValidationStatus: "NOT_EVALUATED_REQUIRES_PHYSICAL_FIELD_TRIALS"`):

- **Map Matching (`n = 44` fixes):**
  - **Phase 3 Predictive Matcher:** Accuracy **`100.0%`**, Balanced Accuracy **`100.0%`**, Parallel-Road False-Snap Rate **`0.0%`**, Low-Accuracy False-Numeric Rate **`0.0%`**.
  - **Nearest-Road Baseline:** Accuracy `90.91%`, Balanced Accuracy `50.0%`, Parallel-Road False-Snap Rate `100.0%`, Low-Accuracy False-Numeric Rate `100.0%`.
- **Hazard Warnings (`n = 32` approach fixes):**
  - **Phase 3 Predictive Engine:** Accuracy **`81.25%`**, F1 **`0.625`**, Specificity **`87.5%`**, Duplicate Cluster Alerts **`0`**, Kinematic Lead-Time Adequacy **`60.0%`** (first warning `+120 m` to `+350 m` earlier than Fixed-150m).
  - **Fixed-150m Baseline:** Accuracy `53.13%`, Recall `0.0%`, Duplicate Cluster Alerts `1`, Kinematic Lead-Time Adequacy **`0.0%`**.
  - **Previous V10 Simple Baseline:** Accuracy `81.25%`, Duplicate Cluster Alerts **`1`** (ungrouped).
- **Performance Profile (Before vs After Phase 3 Optimisation, 20-fix NH-332 session):**
  - **Offline Safety Analysis:** `938.79 ms → 408.29 ms` (**2.30× faster**)
  - **Session Start:** `239.38 ms → 67.34 ms` (**3.55× faster**)
  - **GPS Update Median:** `73.86 ms → 5.95 ms` (**12.4× faster**)
  - **GPS Update P95:** `451.69 ms → 28.73 ms` (**15.7× faster**)
  - **External HTTP Calls During GPS Updates:** **`0`**

---

## 7. Complete Automated Test Verification (All 5 Suites Passing)

| Suite | Command | Result | Exact Evidence |
|---|---|---|---|
| **Vitest Unit & Integration** | `npm.cmd run test` | **PASS** | **23 / 23** files, **112 / 112** tests passed (`496.32 s`, `forceMemory: true`) |
| **Playwright E2E (`new-frontend`)** | `npm.cmd run test:e2e:new` | **PASS** | **6 / 6** passed (`1.7 m`, `registeredEndpointsCount === 175`, SH-58 Live Drive `16.4 s`) |
| **Playwright Visual Regression** | `npm.cmd run test:visual` (isolated runner) | **PASS** | **3 / 3** viewports (`1920×1080`, `1366×768`, `390×844`) passed |
| **Frontend TypeScript Lint** | `npm.cmd run lint --prefix new-frontend` | **PASS** | `tsc --noEmit` exited `0` (`0` errors) |
| **Production Build** | `npm.cmd run build` | **PASS** | Built cleanly in `15.38 s` (`543.21 kB` / `159.87 kB` gzip) |

---

## 8. Beginner-Friendly Postman Testing Guide
1. Start local backend: `npm.cmd run dev:server` (runs on `http://localhost:5000`).
2. Import `docs/postman/SpeedTwin_V11_Phase3_Predictive_Navigation.postman_collection.json` in Postman.
3. Run **"Calculate Route (Ambattur -> Tiruvallur)"** (`POST /api/nav/routes`) and copy `route.routeId` into the collection variable `routeId`.
4. Run **"Get Route Safety Profile & Alternative Comparison"** (`GET /api/nav/routes/{{routeId}}/safety-profile`) to inspect dynamic segments, hazards, live traffic speed, and alternative comparison.
5. Run **"Start Consented Navigation Session (Tamil Voice)"** (`POST /api/nav/sessions` with header `x-speedtwin-session: postman-driver-01`) and copy `session.sessionCode` into `sessionCode`.
6. Run **"Send GPS Location Update"** (`POST /api/nav/sessions/{{sessionCode}}/location`) to inspect `matchStatus`, all 6 separated speed fields in `driverGuidance`, and bilingual `voiceGuidanceEvents`.
7. Run **"Run Scenario E (High-Speed Kinematic Warning, Tamil)"** (`GET /api/v11/navigation/demo-scenarios?scenario=E&lang=ta-IN`) and **"Run Phase 3 vs Baselines Scientific Benchmark"** (`GET /api/v11/navigation/benchmark`) — both work immediately without requiring live GPS hardware.

---

## 9. Phase 4 Readiness & Safe Manual Git Commands
- **Phase 4 Offline Rural Navigation Readiness:** `GET /api/nav/routes/:routeId/offline-pack` outputs the versioned, ODbL-attributed, expiry-stamped, licence-clean `SpeedTwin-V11-OfflinePack-1.0` payload ready for Phase 4 Service Worker + IndexedDB offline execution.
- **Physical Field Validation Still Required:** Passenger-operated smartphone GPS trials and in-vehicle Tamil voice playback tests on NH-332 & SH-58 remain required before making any real-world driving accuracy or safety-impact claims.

### Safe Manual Git Staging, Commit & Push Commands (Review Before Running)
*(Excludes pre-existing `yarn.lock` and transient screenshot binaries unless you explicitly wish to include them.)*
```powershell
git branch --show-current
git status --short
git add server/src/models/v10/NavigationModels.js server/src/controllers/navigationController.js server/src/routes/index.js server/src/services/navigation/ server/src/services/v11/navigation/ datasets/demo/v11_navigation_demo_scenarios.json scripts/runNavigationDemoReplay.mjs scripts/runNavigationBenchmark.mjs tests/unit/v11Phase3PredictiveNav.test.js tests/integration/v11Phase3NavigationApi.test.js tests/integration/v11Phase0Regressions.test.js tests/integration/finalQaAuditRegressions.test.js tests/e2e/newFrontendIntegration.spec.js docs/postman/SpeedTwin_V11_Phase3_Predictive_Navigation.postman_collection.json docs/V11_PHASE3_*.md docs/V11_PREDICTIVE_*.md docs/V11_NAVIGATION_*.md
git diff --cached --stat
git commit -m "SpeedTwin V11 Phase 3 - Predictive Rural Safety Navigation, Map Matching, Bilingual Alerts and Scientific Benchmarks"
git push -u origin feature/v11-phase3-predictive-navigation
```
