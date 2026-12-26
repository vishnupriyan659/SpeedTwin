# SpeedTwin V11 — Phase 3 Predictive Navigation Architecture

## 1. System Architecture Overview
SpeedTwin V11 Phase 3 extends the existing MERN navigation stack without duplicating existing geocoding, routing, NightSight, or Speed Intelligence services. All Phase 3 capabilities are implemented as modular, backend-first services under `server/src/services/v11/navigation/` integrated cleanly into the existing `/api/nav/*` and `/api/v11/navigation/*` API surfaces.

```mermaid
flowchart LR
  UI["Frontend LiveDrive / Teammate UI"] --> API["Express Router (/api/nav/* & /api/v11/navigation/*)"]
  API --> CTRL["navigationController.js"]
  CTRL --> RT["routingProviderService.js\n(TomTom Routing v1 / OSRM + 20m Cache)"]
  CTRL --> SA["routeSafetyAnalysisService.js\n(Dynamic Segmentation + Phase 2 OSM Enrichment + Alternatives)"]
  CTRL --> LS["liveNavigationSessionService.js\n(LRU Route Cache + Lifecycle + Reroute + Offline Pack)"]
  CTRL --> RB["navigationReplayAndBenchmarkService.js\n(10 Scenarios A-J + Scientific Benchmark)"]
  SA --> DYN["dynamicSegmentationAndAlternativesService.js"]
  SA --> NS["nightSightService.js\n(NOAA Solar + Open-Meteo)"]
  SA --> TR["trafficProviderService.js\n(TomTom Incidents / DATA_UNAVAILABLE)"]
  SA --> SI["speedIntelligenceService.js\n(6 Speed Categories)"]
  LS --> MM["predictiveMapMatchingService.js\n(HMM/Continuity 6-State Matcher)"]
  LS --> HG["predictiveHazardAndGuidanceService.js\n(Kinematic Transitions + 19 Hazards + Alert Fatigue + EN/TA Voice)"]
  LS --> DB[("MongoDB: NavigationRoute & NavigationSession")]
  DYN --> P2[("Phase 2 Cached OSM v0.6 Snapshots (ODbL 1.0)")]
```

## 2. Core Components & Responsibilities
1. **Geocoding & Routing (`server/src/services/navigation/routingProviderService.js`)**
   - Resolves origin/destination via TomTom Search v2 with OSM Nominatim rural-town disambiguation and 24-hour `GeocodeCache`.
   - Retrieves genuine connected routes and full alternative geometries from TomTom Routing v1 or OSRM Public Driving Router (never fabricates alternatives or straight-line routes).
2. **Dynamic Segmentation, Phase 2 Enrichment & Alternative Comparison (`server/src/services/v11/navigation/dynamicSegmentationAndAlternativesService.js`)**
   - Loads cached Phase 2 OSM API v0.6 corridor snapshots (`osm_v06_enrichment_nh332.json`, `osm_v06_enrichment_sh58.json`) with parallel-road-safe centreline & axial bearing matching.
   - Splits routes at context boundaries (school proximity, village entry/exit, sharp curves, junctions, crossings, bridges, speed-limit transitions, roadworks) + distance caps while preserving short critical hazards and generating deterministic `stableSegmentId` hashes.
   - Compares genuine alternatives using length-normalised hazard exposure (`per 10 km`) and suppresses safety ranking whenever evidence completeness is `< 0.35` or coverage disparity exceeds `0.25`.
3. **Real-Time GPS Map Matching (`server/src/services/v11/navigation/predictiveMapMatchingService.js`)**
   - Evaluates route segments with Gaussian lateral distance emission, directional heading agreement, and forward-chainage continuity transition scores (handling loops, U-turns, repeated traversals, stationary locks, impossible jumps, out-of-order timestamps, duplicates, and parallel-road ambiguity).
   - Emits 6 explicit statuses: `MATCHED`, `LOW_CONFIDENCE`, `AMBIGUOUS`, `OFF_ROUTE`, `GPS_UNAVAILABLE`, `STALE_LOCATION`.
4. **Predictive Hazard Anticipation, Kinematic Transitions, Fatigue Prevention & Bilingual Voice (`server/src/services/v11/navigation/predictiveHazardAndGuidanceService.js`)**
   - Tracks 19 hazard categories with route-relative distance ahead, ETA, direction filtering, passed-hazard exclusion, and 6 explicit provenance labels.
   - Computes kinematic advance warning distance (perception-reaction + vehicle-adjusted deceleration + SSD + GPS/night/weather buffers) with zero hardcoded universal speed rules.
   - Manages alert cooldown, cluster-member cooldown, boundary hysteresis, `<= 90 m` hazard grouping, queue caps (`<= 3`), route-version cancellation, full emitted/suppressed audit trail, and structured English (`en-IN`) + Tamil (`ta-IN`) voice guidance events.
5. **Session Lifecycle, Performance & Privacy (`server/src/services/navigation/liveNavigationSessionService.js`)**
   - Maintains an in-memory LRU cache (40 routes, 5-min TTL) so GPS location updates execute with **zero external HTTP calls** and **zero full-route MongoDB re-reads**.
   - Enforces explicit user consent for `LIVE_GPS_MODE`, transient GPS storage by default (`persistHistoryConsented: false`), caller session ownership checks (`x-speedtwin-session`), privacy `DELETE`, and safe rerouting (15s cooldown, concurrency deduplication, stale-response rejection, version bump, failure recovery).
6. **Deterministic Replay & Scientific Benchmark (`server/src/services/v11/navigation/navigationReplayAndBenchmarkService.js`)**
   - Runs 10 reproducible scenarios (A–J) over genuine cached NH-332 & SH-58 geometry (`SIMULATED_JOURNEY`, `isEmpiricalEligible: false`) and benchmarks Phase 3 against 3 baselines via Phase 1's `statisticalEvaluationService.js`.
7. **Phase 4 Offline Pack Preparation (`GET /api/nav/routes/:routeId/offline-pack`)**
   - Exports a licence-clean `SpeedTwin-V11-OfflinePack-1.0` bundle containing ONLY permitted route geometry, ordered segments, turn instructions, OSM ODbL 1.0 hazards, verified speed limits, and experimental benchmarks — strictly excluding proprietary third-party traffic tiles/feeds.
