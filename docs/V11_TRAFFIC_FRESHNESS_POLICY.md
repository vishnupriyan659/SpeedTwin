# SpeedTwin V11 — Phase 3.5 Traffic Freshness & Session Reliability Policy

**Policy Version:** `speedtwin-v11-phase35-traffic-freshness-1.0.0` (`server/src/services/v11/navigation/trafficFreshnessService.js`)

## 1. Defects Identified in Phase 3
1. **Stale & Spatially Displaced Traffic Reuse:** Phase 3 fetched a single midpoint TomTom flow probe during route analysis and reused that speed across `30+ km` and `60+ min` without checking vehicle distance, road name, direction, or observation age.
2. **20-Minute Route Expiry Disrupting Long Journeys:** Phase 3 set `NavigationRoute.expiresAt = now + 20 min`, which conflicted with active journeys exceeding 20 minutes (such as Ambattur→Tiruvallur at `59.2 min`).

## 2. Phase 3.5 Location-Aware & Time-Aware Traffic Freshness Policy
- **Multi-Probe Route Sampling:** Long routes (`> 12 km`) sample up to `3` spatially spaced TomTom Flow probes (`20%`, `50%`, `80%` chainage) tagged with `probeCoordinate`, `roadName`, `directionDeg`, `observedAt`, and `retrievedAt`.
- **Zero Per-GPS-Fix External Calls:** `processNavigationGpsUpdate()` evaluates local spatial and temporal validity with `0` external HTTP requests per GPS fix.
- **Explicit 5-State Gate (`TRAFFIC_FRESHNESS_STATE`):**
  - `LIVE`: Age `<= 180 s`, distance from probe `<= 2,500 m`, compatible road & travel direction (`<= 70°`).
  - `CACHED_FRESH`: Age `181–900 s`, spatially & directionally compatible.
  - `CACHED_STALE`: Age `> 900 s` — **suppressed (`observedTrafficSpeedKmh: null`)** from real-time guidance; `backgroundRefreshEligible: true`.
  - `UNAVAILABLE`: Vehicle moved `> 2,500 m` from nearest probe, switched to a distinct road, reversed direction, or provider has no rural coverage.
  - `PROVIDER_ERROR`: Upstream traffic provider timed out or errored.
- **Strict Speed Separation:** Observed traffic speed is never converted into a posted legal speed limit or experimental safety benchmark.

## 3. Navigation Session Reliability & Expiry Separation
- **Unused Route Cache Expiry (`cacheExpiresAt`):** `20 minutes` (governs cache reuse in `calculateNavigationRoute()`).
- **Active Journey Route Validity (`expiresAt`):** `6 hours` (prevents active `30 min`, `60 min`, `120 min`, and `4 hour` journeys from expiring mid-trip).
- **Session Validity (`NavigationSession.expiresAt`):** `12 hours` with `90 min` inactivity tracking (`lastActivityAt`) and full reload recovery from MongoDB if the in-memory 40-route LRU cache is wiped by a backend restart.
- **Verified Automatically:** `tests/integration/v11Phase35SessionAndApi.test.js` verified continuous operation across `1m, 15m, 30m, 60m (post-LRU restart), 120m, and 240m (4 hours)` while confirming that initial traffic transitions from `LIVE` at `1 min` to suppressed `CACHED_STALE` / `UNAVAILABLE` at `>= 30 min`.
