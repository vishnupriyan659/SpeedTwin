# SpeedTwin V11 — Phase 0 Scientific Validation Status

**Audit Date:** 2026-12-21  
**Database Audited:** MongoDB Atlas (`external_mongodb`, DB `test`)  
**Guiding Principle:** Passing automated unit or integration tests verifies **software correctness**, NOT real-world predictive or epidemiological validity.

---

## 1. Seven-Domain Empirical Validation Ledger

| # | Validation Domain | Current Status | Independent Field Samples (Atlas) | What Is Implemented | What Is Missing for Empirical Validation |
|---|---|---|---:|---|---|
| 1 | **Operating Speed Prediction** (`operatingSpeedPrediction`) | `NOT_EVALUATED` | **0** | Leakage-free journey-grouped geographic & temporal holdout engine (`speedPredictionValidationService.js`), MAE/RMSE/bias metrics, prediction audit log (`SpeedPredictionLog`) | Minimum ≥ 30 independent rural spot-speed radar / GPS probe journeys across NH-332 & SH-58 (`speedtwin_field_speeds_template.csv`) |
| 2 | **Speed Compliance & GPS Telemetry** (`speedComplianceMonitoring`) | `NOT_EVALUATED` | **0** | Virtual average-speed checkpoints, monotonic/jump/accuracy gates, k ≥ 3 anonymity heatmap (`speedGuardService.js`) | ≥ 3 independent consented smartphone GPS drives per checkpoint section + verified posted speed limits (`speedtwin_field_gps_journeys_template.csv`) |
| 3 | **Road Design & Geometry Audit** (`roadDesignAudit`) | `NOT_EVALUATED` | **0** | Curvature deflection/radius calculation, junction topology, Open-Meteo DEM terrain proxy, approval workflow (`roadAuditService.js`) | Physical tape/laser carriageway width, shoulder width, superelevation & sight-distance field surveys (`speedtwin_field_road_geometry_template.csv`) |
| 4 | **SignAudit AI Computer Vision & OCR** (`signAuditAi`) | `NOT_EVALUATED` | **0** | Pretrained TF.js COCO-SSD (8 generic classes) + Tesseract LSTM digit OCR + mandatory human verification gate (`cvDetectionService.js`, `signAuditService.js`) | Labelled Tamil Nadu IRC:67 sign ground-truth image dataset to measure precision/recall/F1 (`speedtwin_field_signs_template.csv`) |
| 5 | **NightSight Visibility & Lighting** (`nightVisibilityAssessment`) | `NOT_EVALUATED` | **0** | NOAA solar elevation/twilight, live Open-Meteo weather, AASHTO/IRC SSD physics formula, honest non-lux brightness proxy (`nightSightService.js`) | Calibrated lux-meter readings, working streetlight inventory & retroreflectivity checks (`speedtwin_field_night_visibility_template.csv`) |
| 6 | **Risk Ranking vs Historical Crashes** (`riskRankingVsHistoricalCrashes`) | `NOT_EVALUATED` | **0** | Top-20% crash capture rate, Precision@20%, Recall@20%, lift vs random, trapezoidal PR-AUC (`comprehensiveValidationService.js`) | ≥ 10 (preliminary) / ≥ 50 (independent) official georeferenced TN Police iRAD / FIR crash records (`speedtwin_official_crashes_template.csv`) |
| 7 | **Intervention Effectiveness & Self-Learning** (`interventionEffectiveness`) | `NOT_EVALUATED` | **0** | Frozen pre-intervention baselines, `VERIFIED_FIELD_DATA` vs `SIMULATED_DEMO` isolation, cosine similar-road matcher, drift detector, human approval & rollback (`selfLearningDigitalTwinService.js`) | Real-world post-implementation speed/crash outcome studies on treated rural segments (`speedtwin_intervention_outcomes_template.csv`) |

---

## 2. Explicit Scientific Integrity Verification Checks

- **Legal Speed Limits vs Benchmarks:** Strictly separated across backend (`PostedSpeedLimit` vs `candidateBenchmarkKmh` vs `osmRecordedSpeedKmh`) and fixed in frontend (`SpeedIntelligenceSection.jsx` BUG-P0-07). Unknown legal speed limits are NEVER fabricated and CANNOT produce legal enforcement violations in SpeedGuard.
- **No Blanket Nighttime Risk Multipliers:** NightSight computes additive context-aware screening based on actual solar phase, lighting evidence state (`LIGHTING_UNKNOWN` ≠ unlit), weather, and geometric Stopping Sight Distance vs low-beam headlight reach (65 m).
- **Image Brightness ≠ Lux:** `cvDetectionService.js` tags luminance outputs with `PRELIMINARY_IMAGE_PROXY_NOT_MEASURED_LUX`.
- **Self-Learning Isolation Verified:** `SIMULATED_DEMO` outcomes are strictly rejected from `EffectivenessKnowledgeBase` verified aggregates and production `ModelConfiguration` weight updates (verified in `masterPhases0to9Api.test.js` & `finalQaAuditRegressions.test.js`). **No empirical self-learning from real-world outcomes has occurred yet** because 0 verified field outcomes exist on Atlas.
- **Live Drive Validation Status:** All navigation tests executed in Phase 0 used **deterministic simulated GPS traces** and live TomTom API route calls. **Physical smartphone road-driving validation has NOT yet been conducted** and must be explicitly disclosed in hackathon presentations until field drives are recorded.
