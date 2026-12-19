# SpeedTwin — Scientific Validation & Empirical Integrity Status (Phase 9)

**Last Updated:** 2026-12-20  
**Validation API Endpoint:** `GET /api/v10/validation/comprehensive`

## 1. Software Verification vs. Empirical Scientific Validation

SpeedTwin strictly separates:
1. **Software Engineering Verification** (Vitest unit/integration tests, Playwright E2E tests, live API routing/geocoding probes): confirms that code, database models, safety guardrails, and geospatial pipelines behave deterministically without crashes.
2. **Empirical Scientific Validation**: measures real-world predictive accuracy against **independent, ground-truth field measurements** (radar/GPS speed surveys, official FIR/iRAD crash datasets, physical geometry audits, labelled Indian IRC:67 sign corpora, retroreflectometer readings, and verified post-implementation outcomes).

**Passing automated software tests does NOT constitute empirical road-safety accuracy.**

---

## 2. Six-State Scientific Validation Taxonomy

Every domain returned by `GET /api/v10/validation/comprehensive` uses one of exactly six states:
- `NOT_EVALUATED` — Zero independent field/ground-truth records imported yet.
- `INSUFFICIENT_DATA` — Some genuine records exist, but sample size is below statistical evaluation thresholds.
- `PRELIMINARY_EVALUATION` — Initial field sample evaluated; subject to single-corridor or small-sample caveats.
- `INDEPENDENTLY_EVALUATED` — Evaluated on held-out independent ground truth with comparison against baselines.
- `FIELD_VERIFIED` — Independently field-audited by qualified road safety engineers across multiple sites.
- `VALIDATION_FAILED` — Empirical evaluation fell below minimum baseline lift/accuracy threshold.

---

## 3. Current Empirical Status Across All 7 Domains

| Validation Domain | Current Status | Available Genuine Ground Truth | Evaluation Requirement |
| :--- | :--- | :--- | :--- |
| **1. Operating Speed Prediction** | `NOT_EVALUATED` / `INSUFFICIENT_DATA` | Live TomTom speed observations exist; independent held-out field radar/GPS speed survey pending | `>= 30` independent journey-grouped speed observations (MAE, RMSE, R² vs road-class & historical median baselines) |
| **2. Risk Ranking vs. Historical Crashes** | `NOT_EVALUATED` | `0` official FIR / iRAD non-demo crash records imported | `>= 10` (preliminary) / `>= 50` (independent) segment-matched official crashes (Top-20% capture, Precision, Recall, Lift, PR-AUC) |
| **3. Road Design Audit (RoadAudit)** | `NOT_EVALUATED` | OSM geometry + Open-Meteo SRTM 90m DEM proxy; no physical field width/shoulder measurements | `>= 30` engineer-verified physical geometry audits (`POST /api/v9/roadaudit/assessments/:id/review` + `RoadSurvey`) |
| **4. Speed Compliance Monitoring (SpeedGuard)** | `NOT_EVALUATED` | Synthetic demos isolated; no real multi-vehicle checkpoint trials yet | `>= 50` genuine smartphone GPS checkpoint traversals cross-checked against independent speed reference |
| **5. Traffic Sign AI (SignAudit AI)** | `NOT_EVALUATED` | Pretrained COCO-SSD (`stop sign`, `traffic light`) + Tesseract OCR (`20–120` km/h plaques); Indian IRC:67 custom detector not yet trained | `>= 100–200` independently labelled rural Indian road sign test images (Precision, Recall, F1, Confusion Matrix) |
| **6. Night Visibility Assessment (NightSight)** | `NOT_EVALUATED` | Solar angle (`suncalc`), Open-Meteo weather, SSD physics, pixel luminance proxy (`PRELIMINARY_IMAGE_PROXY_NOT_MEASURED_LUX`) | `>= 20` paired daytime + nighttime audits + physical retroreflectometer calibration |
| **7. Intervention Effectiveness (Self-Learning Twin)** | `NOT_EVALUATED` | Simulated demo outcomes strictly isolated (`SIMULATED_DEMO_ONLY`, blocked from production weights) | `>= 5` verified post-implementation rural interventions (`VERIFIED_FIELD_DATA`) with >= 30-day post windows |

---

## 4. Field Data Collection Templates (Ready for Real Deployment)

Downloadable directly from the running backend:
1. `GET /api/v10/field/templates/speeds.csv` — Radar/GPS field speed surveys
2. `GET /api/v10/field/templates/gps_journeys.csv` — Consented passenger GPS traces
3. `GET /api/v10/field/templates/road_geometry.csv` — Physical carriageway/shoulder/median audits
4. `GET /api/v10/field/templates/signs.csv` — Indian IRC:67 traffic sign inventory
5. `GET /api/v10/field/templates/night_visibility.csv` — Nighttime lighting & marking audits
6. `GET /api/v10/field/templates/crashes.csv` — Official TN Police / iRAD / NHAI historical crash logs
7. `GET /api/v10/field/templates/intervention_outcomes.csv` — Before/After post-implementation outcome logs
