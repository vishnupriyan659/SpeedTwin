# SpeedTwin V11 — Phase 5 Validation Results & 5-Level Impact Report

**Strict Evidence Separation Rule:** SpeedTwin NEVER averages unrelated metrics into a single "overall accuracy %" and NEVER mixes `SIMULATED_RESULTS` with `REAL_FIELD_RESULTS`.

## 1. Separated Evidence Buckets (Current Repository State)

| Evidence Bucket | Measured Contents | Scientific Status |
|---|---|---|
| **REAL FIELD RESULTS** | `0` physical NH-332 / SH-58 field experiments uploaded yet; `0` independently second-reviewer-verified physical field observations | `REQUIRES_FIELD_OBSERVATIONS` |
| **INDEPENDENT PUBLIC DATASET RESULTS** | `5` independent public sources audited (`MoRTH`, `data.gov.in`, `TN Highways`, `Open-Meteo ERA5`, `GTSRB/Mapillary/IDD`) + `1` model-input source (`OSM ODbL`) explicitly blocked from circular ground truth | `CONTEXTUAL_EVIDENCE_ONLY` |
| **CONTROLLED BENCHMARK RESULTS** | 10-config ablation on `182` real NH-332 + SH-58 OSM segments; `100.0%` (`40/40`) online-vs-offline parity; `0.532 ms` offline P50 latency; Playwright genuine offline PWA reload & `/field-validation` offline sync verified | `IMPLEMENTED_AND_VERIFIED` |
| **SIMULATED RESULTS** | `120` stress journeys, `11,952` GPS fixes, `252` hazard encounters (`84` frozen unseen holdout) — `100.0%` proposed adaptive adequacy vs `47.37%`–`58.73%` Fixed-150m; `99.78%` confident map-matching accuracy at `99.46%` coverage | `SIMULATED_ENGINEERING_BENCHMARK` |
| **NOT YET EVALUATED** | Physical Android/iOS GPS field trials, physical Tamil TTS audio intelligibility, Level 3 driver behaviour change, Level 4 post-construction outcomes, Level 5 longitudinal crash/injury outcomes | `NOT_EVALUATED` |

## 2. Five-Level Real-World Impact Measurement Status

| Level | Scope | Current Status |
|---|---|---|
| **Level 1 — Technical Performance** | GPS matching, latency, offline SW/IndexedDB reliability | `CONTROLLED_BENCHMARK_ONLY` (ready for physical phone logs) |
| **Level 2 — Safety Surrogates** | Warning lead time, late warning rate, hazard recall, speed compliance | `SIMULATED_ONLY_REQUIRES_FIELD_OBSERVATIONS` |
| **Level 3 — Behavioural Outcomes** | Ethics-approved multi-driver speed reduction response | `NOT_EVALUATED` |
| **Level 4 — Infrastructure Outcomes** | Pre/post verified speed & geometry change after actual highway treatment | `NOT_EVALUATED` (Phase 6 pre/post schema prepared; no auto weight updates) |
| **Level 5 — Crash & Injury Outcomes** | Multi-year official iRAD/eDAR longitudinal crash & injury evaluation | `NOT_EVALUATED` |
