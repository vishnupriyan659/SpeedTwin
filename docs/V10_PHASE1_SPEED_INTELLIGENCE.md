# SpeedTwin V10 — Phase 1: Advanced Rural Speed Intelligence

**Project:** SpeedTwin — Self-Learning Rural Road Safety Digital Twin  
**Hackathon:** Road Safety Innovation Challenge & Hackathon 2027, IIT Madras  
**Problem Statement:** PS1 — Safer Speeds on Rural Roads and Highways  
**Phase Scope:** Phase 1 of 8 — Advanced Rural Speed Intelligence, Transitions, Explainability, Uncertainty & Self-Learning Foundations

---

## 1. Feature Gap Audit (V9 Baseline -> V10 Phase 1 Enhancements)

| Capability Area | V9 Baseline State | V10 Phase 1 Enhancement |
| :--- | :--- | :--- |
| **Contextual Speed Assessment** | Basic static benchmark + rain/night drop | Configurable `CONTEXTUAL_SPEED_CONFIG` (`speedtwin-contextual-v10.1.0`) incorporating confirmed geometry, curvature, junctions, width, lanes, shoulder, median, surface, schools, hospitals, bus stops, crossings, service roads, weather, daylight, lighting, signage & crashes. Missing attributes strictly remain `UNKNOWN`. |
| **Six Speed Categories** | Value & short status string | Complete provenance metadata on all 6 categories: `valueKmh`, `source`, `observationTimestamp`, `confidenceOrEvidenceQuality`, `applicableVehicleCategory`, `classification` (`AUTHORITATIVE` / `OBSERVED` / `PREDICTED` / `ADVISORY` / `UNAVAILABLE`), and `dataFreshness`. |
| **Highway-to-Village Transitions** | Benchmark drop `>= 15 km/h` only | Detects `HIGHWAY_TO_SETTLEMENT`, `DIVIDED_TO_UNDIVIDED_TRANSITION`, `APPROACHING_SCHOOL_ZONE`, `APPROACHING_SHARP_CURVE`, and `APPROACHING_UNCONTROLLED_JUNCTION`, with speed-sensitive lead distance, authority intervention, and **English + Tamil (`EN`/`தமிழ்`)** driver advance warnings. |
| **Explainable Recommendations** | Bullet list of rules | Structured `"Why this recommendation?"` object (`contributingRiskFactors` with explicit `evidenceBasis`, `evidenceSources`, `missingInformation`, `modelAssumptions`, `confidenceLevel`, `recommendedVerificationActions`). |
| **Uncertainty & Confidence** | Combined completeness + Monte Carlo | Explicitly separates **Evidence Completeness** (road attributes + ledger) from **Model Uncertainty** (sample count & held-out MAE), evaluates GPS accuracy & traffic freshness, and surfaces `INSUFFICIENT EVIDENCE — FIELD VERIFICATION REQUIRED` when uncertainty is excessive. |
| **Live Drive Predictive Warnings** | Single-language hazard list | Explicit `LIVE GPS MODE` / `RECORDED JOURNEY REPLAY` / `SIMULATED DEMONSTRATION MODE` badge, bilingual **English + Tamil** warnings + optional Web Speech voice alerts, nighttime & weather caution warnings. |
| **Self-Learning Foundation** | None | Immutable `SpeedPredictionLog` collection (`predictionId`, `modelVersion`, `inputEvidenceSnapshot`, `predictedOperatingSpeedKmh`, `contextualAdvisoryBenchmarkKmh`, `subsequentIndependentObservationKmh`, `observedPredictionErrorKmh`, `auditHistory`) with `autoAlterRecommendationBlocked: true`. |

---

## 2. Configurable Contextual Speed Parameters (`CONTEXTUAL_SPEED_CONFIG`)

Defined in `server/src/services/v9/speedIntelligenceService.js` (`GET /api/v10/speed/config`):
- `activeRainfallOver05Mm`: `-10 km/h` (wet-pavement braking friction margin)
- `fogOrLowVisibilityUnder500m`: `-10 km/h` (reduced meteorological visibility margin)
- `nightUnconfirmedLightingConflict`: `-10 km/h` (nighttime curve/junction/settlement low-beam SSD margin)
- `unpavedOrDistressedSurface`: `-10 km/h` (lower surface friction)
- `narrowRoadWidthUnder55m`: `-5 km/h` (reduced lateral clearance)
- `uncontrolledBusStopOrCrossing`: `-5 km/h` (pedestrian boarding/crossing conflict)
- `confirmedNoShoulderOnPrimary`: `-5 km/h` (zero paved recovery margin — applied ONLY when `pavedShoulder === 'NO'`, never when `UNKNOWN`)
- `serviceRoadMergeConflict`: `-5 km/h` (lateral access merge friction)

> **Scientific Qualification:** These screening adjustments are configurable engineering priors derived from Safe System / IRC:73 / IRC:67 / IRC:99 principles. They are preliminary advisories, never legally enforceable government speed limits, and prevailing traffic speed is never treated as proof of safe speed.

---

## 3. Automated Genuine Rural Pilot Examples (`/api/v10/pilot/examples`)

Directly discovered from the real Villupuram (`NH-332`, Koliyanur–Valavanur) and `SH-58` mapped OpenStreetMap datasets without fabricating road names or coordinates:
1. **Relatively Open Rural Highway Segment**
2. **Rural Settlement Transition (Koliyanur–Valavanur)**
3. **Horizontal Sharp Curve Segment**
4. **At-Grade Rural Junction Segment**
5. **Segment with Incomplete Road Information** (demonstrating honest `INSUFFICIENT EVIDENCE — FIELD VERIFICATION REQUIRED` / `VERIFY_FIRST`)
6. **Segment with Genuine Provider Traffic Observations** (matched to cached `zoom=14`, `<= 90 m` snap TomTom rural audit probes)
