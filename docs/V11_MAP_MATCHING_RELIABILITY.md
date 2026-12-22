# SpeedTwin V11 — Phase 3.5 Map Matching & GPS Telemetry Reliability Report

**Matcher Version:** `speedtwin-v11-phase35-mapmatch-1.0.0` (`server/src/services/v11/navigation/predictiveMapMatchingService.js`)

## 1. Explicit 5-State GPS Telemetry Quality & 6-State Map Matching
- **GPS Telemetry Quality States (`GPS_QUALITY_STATE`):**
  - `GPS_RELIABLE` (`accuracy <= 25 m`, fresh)
  - `GPS_DEGRADED` (`25 m < accuracy <= 55 m`, fresh)
  - `POSITION_UNCERTAIN` (`accuracy > 55 m` or ambiguous/low-confidence match)
  - `GPS_STALE` (`fix age > 20 s` against live clock or explicit `receivedAtMs`)
  - `GPS_UNAVAILABLE` (permission denied, signal lost, or null coordinates)
- **Map-Matching States (`MATCH_STATUS`):** `MATCHED`, `LOW_CONFIDENCE`, `AMBIGUOUS`, `OFF_ROUTE`, `GPS_UNAVAILABLE`, `STALE_LOCATION`.
- **Bounded Latency Compensation:** When `matchStatus === 'MATCHED'`, `gpsQualityState === 'GPS_RELIABLE'`, vehicle moving `>= 10 km/h`, heading aligned `<= 25°`, and network delay is `0.25 s – 3.0 s`, advances route chainage by $v_0 \cdot \Delta t_{\text{net}}$. Strictly disabled on degraded, uncertain, stale, or stationary fixes (never extrapolates during GPS loss).

## 2. Strengthened Edge-Case Protections
- **Flyovers & Grade-Separated Underpasses:** Perpendicular cross-roads (`axial heading delta >= 55°` when vehicle aligns `<= 22°` with highway) are rejected as false ambiguity candidates.
- **Hairpin Bends & Roundabouts:** Segments with curvature `>= 25°/100m` or `roundabout` tag relax heading tolerance (`120° -> 150°`) to avoid false `LOW_CONFIDENCE` drops mid-turn.
- **Opposite Carriageways:** One-way candidates opposing vehicle heading by `> 125°` are excluded.
- **Heuristic Confidence Transparency:** All matching confidence scores are explicitly tagged `confidenceType: "UNCALIBRATED_HEURISTIC"` (not calibrated probabilities).

## 3. Stress-Test Map Matching Accuracy, Coverage & Abstentions (`11,952` Correlated GPS Fixes, `120` Journeys)

| Matcher | Total Fixes | Exact Status Accuracy | Confident Match Coverage | Accuracy When Confident | Abstentions | Flyover Continuity | Recovery After Outage | Median / P95 / P99 Latency |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| **Nearest-Road-Only** | `11,952` | `99.53%` (`11,896`) | `99.88%` | `99.53%` | `14` | `100.0%` | N/A | `0.536 / 2.111 / 2.872 ms` |
| **Phase 3 Matcher** | `11,952` | `99.62%` (`11,906`) | `99.46%` | `99.78%` | `64` | `100.0%` | N/A | `0.541 / 2.163 / 2.901 ms` |
| **Phase 3.5 Matcher** | `11,952` | **`99.62%`** (`11,906`) | `99.46%` | **`99.78%`** | **`64`** | **`100.0%`** | **`1.00 fix`** | `0.548 / 2.152 / 2.888 ms` |

### Honest Failure & Limitation Disclosure
- In the 120-journey stress benchmark, `46` of `11,952` fixes (`0.38%`) did not match the synthetic `AMBIGUOUS` label because the synthetic parallel-road geometry was offset northeast (`30°`) while the test point was shifted southwest (`202°`), placing it `8 m` from the highway vs `21 m` from the parallel road (`13 m` separation). Under genuine close parallel overlap (`9–11 m` in Scenario G and `v11Phase3PredictiveNav.test.js`), Phase 3.5 achieved `0%` parallel false snaps.
- Physical multipath, urban-canyon, and dense-canopy GPS errors have **not** yet been evaluated on real highway drives (`REQUIRES_PHYSICAL_VALIDATION`).
