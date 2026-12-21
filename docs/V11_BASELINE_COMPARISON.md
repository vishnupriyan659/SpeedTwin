# SpeedTwin V11 — Baseline Comparison Engine & Extended Sensitivity Analysis

**Implementation:** `server/src/services/v11/baselineAndUncertaintyService.js`  
**API Endpoints:** `GET /api/v11/validation/baselines` · `GET /api/v11/validation/uncertainty`

---

## 1. Purpose & Non-Suppression Guarantee
To prove whether SpeedTwin improves over simpler transparent methods, every evaluated module is benchmarked against explicit baselines on **identical held-out evaluation datasets** (or identical candidate sets for budget allocation). Whenever a baseline achieves lower error or higher F1 than SpeedTwin, the API explicitly populates `conditionsWhereBaselinePerformsBetter` — unfavourable results are **never hidden**.

---

## 2. Module Baseline Designs

| Module | Baselines Compared | Primary Comparison Metrics | Evidence Category |
|---|---|---|---|
| **Operating Speed Prediction** | 1. Training road-class median<br>2. Historical day/night time-band median<br>3. SpeedTwin contextual / Ridge model | MAE, RMSE, MedAE, Bias, $R^2$, 95% Student-$t$ & journey-clustered bootstrap CI, absolute & relative MAE difference | `EMPIRICAL_FIELD_RESULTS` *(leakage-free holdout)* |
| **Road Hazard Screening** | 1. Geometry-only (`openHighwayRisk >= 35`)<br>2. Context-only (`vruRisk >= 35`)<br>3. Combined SpeedTwin screening | Precision, Recall, Specificity, F1, Balanced Accuracy, Confusion Matrix | `EMPIRICAL_FIELD_RESULTS` |
| **Budget Allocation** | 1. Lowest-cost-first<br>2. Highest-priority-first<br>3. Greedy benefit-to-cost<br>4. MCKP Dynamic Programming | Total expenditure (INR), utilisation %, interventions count, priority sites covered, objective value, unallocated budget, constraint violations, runtime (ms) + synthetic exact verification | `SIMULATION_RESULTS` & `SOFTWARE_TEST_RESULTS` *(never claimed as fatality reduction)* |
| **Hazard Warnings** | 1. Fixed-distance warning (`150 m`)<br>2. SpeedTwin speed-sensitive contextual lead distance | Precision, Recall, F1, FPR, FNR + kinematic approach profile at `40/60/80/100 km/h` | `EMPIRICAL_FIELD_RESULTS` *(plus deterministic kinematic table)* |

---

## 3. Nine-Factor Reproducible Uncertainty & Sensitivity Analysis (`GET /api/v11/validation/uncertainty`)

Using seeded Monte Carlo propagation (`seed = 2027` default, configurable), SpeedTwin perturbs corridor segments across nine documented uncertainty sources and ranks variables by `meanAbsScoreShiftPts`, `classificationFlipRatePct`, and `spearmanRankStability`:

1. **GPS measurement error** (`±15–45 m` lateral/longitudinal mismatch, 15% adjacent-segment swap)
2. **Missing road width & paved shoulder** (`pavedShoulder = UNKNOWN`, `laneCount = null`, `-0.10` completeness)
3. **Uncertain horizontal curvature** (`+35%` deflection perturbation reflecting OSM vertex smoothing)
4. **Incorrect map attributes** (`20%` flip of `medianAvailable`)
5. **Missing infrastructure evidence** (`pedestrianSeparation` & `crossingFacility` masked, `-0.18` completeness)
6. **Traffic speed uncertainty** (transition from unobserved Tier 0 to `75 ± 12 km/h` observed regime)
7. **Weather & wet-pavement friction uncertainty** (`severityAlpha = 1.25` monsoon friction drop)
8. **Missing sign / posted limit information** (`postedSpeedKmh = null`, `-0.10` completeness)
9. **Risk scoring weight perturbation** (`vruRisk +0.10`, `openHighwayRisk -0.10`)

**Epistemic Distinction:** All sensitivity ranges and Monte Carlo spreads are explicitly tagged as **model/simulation uncertainty intervals**, never confused with empirically measured field confidence intervals.
