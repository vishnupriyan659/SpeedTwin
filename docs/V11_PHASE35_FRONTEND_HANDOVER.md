# SpeedTwin V11 — Phase 3.5 Frontend Handover Addendum (For Teammate's Redesign)

> **Design Integrity Guarantee:** Zero modifications were made to `new-frontend/` visual identity, themes, layout, animations, typography, or map styling. All 175 backend endpoints remain 100% backward compatible.

## 1. New Phase 3.5 Response Fields Available Immediately
Every `POST /api/nav/sessions/:sessionCode/location` (and `/update`) response now includes:
- **`gpsQualityState`:** `GPS_RELIABLE | GPS_DEGRADED | GPS_STALE | GPS_UNAVAILABLE | POSITION_UNCERTAIN`
- **`gpsSamplingIntervalSec` & `latencyCompensatedM`:** Measured fix interval (`0.5–10 s`) and bounded latency compensation distance (`0` when GPS is degraded/stale/stationary).
- **`trafficFreshness`:**
  - `freshnessState`: `LIVE | CACHED_FRESH | CACHED_STALE | UNAVAILABLE | PROVIDER_ERROR`
  - `ageSeconds`, `distanceFromProbeM`, `suppressedReason`, `backgroundRefreshEligible`
  - UI Rule: Only display numeric traffic speed when `freshnessState` is `LIVE` or `CACHED_FRESH`. Show `"Traffic Stale / Unavailable"` otherwise.
- **`driverGuidance.safetyDataQualityProfile`:** Separates all 7 independent data quality concepts (`roadMatchingConfidence` explicitly marked `UNCALIBRATED_HEURISTIC`, `hazardEvidenceReliability`, `trafficFreshness`, `speedLimitVerification`, `predictionUncertainty`, `gpsAccuracy`, `overallGuidanceEligibility`).
- **`predictiveSpeedTransition`:** Now includes `configVersion`, `perceptionReactionDistanceM`, `decelerationDistanceM`, `stoppingSightDistanceM`, `availableSightDistanceM` (`null` unless field-measured), `gpsSamplingCompensationM`, and `processingLatencyDistanceM`.

## 2. Optional Request Parameters Supported by `/location`
- `receivedAtMs`: Optional client/server receipt timestamp to trigger bounded latency compensation (`<= 3 s`) or `GPS_STALE` (`> 20 s`).
- `autoReroute`: Set `true` to trigger automatic cooldown-gated rerouting on confirmed route deviation.

## 3. Stress Benchmark API Endpoint
- `GET /api/v11/navigation/benchmark?suite=phase35` returns the multi-baseline dev/regression/frozen-holdout comparison (`isEmpiricalFieldValidation: false`).
- `GET /api/v11/navigation/benchmark` (default) preserves the Phase 3 10-scenario benchmark verbatim for backward compatibility.
