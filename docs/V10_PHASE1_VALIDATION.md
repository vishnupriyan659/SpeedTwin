# SpeedTwin V10 — Phase 1: Operating Speed Prediction & Scientific Validation

**Model Version:** `speedtwin-v10-p1-speed-engine-1.0.0`  
**Service:** `server/src/services/v10/speedPredictionValidationService.js`  
**Endpoint:** `GET /api/v10/validation/speed?target=MEAN_OPERATING_SPEED|V85_FREE_FLOW_SPEED&holdoutMode=TEMPORAL_OR_JOURNEY_SPLIT|GEOGRAPHIC_CORRIDOR`

---

## 1. Prediction Target Separation

SpeedTwin V10 strictly separates two distinct transportation engineering speed targets:
1. **`MEAN_OPERATING_SPEED`:** Arithmetic mean of independent journey speeds traversing a road segment.
2. **`V85_FREE_FLOW_SPEED`:** 85th-percentile free-flow operating speed.

Mixing mean and 85th-percentile speeds produces systematic bias; therefore, both baselines and regression models are evaluated separately for each target.

---

## 2. Baseline Models & Pure-JS Ridge Regression

All models run natively inside Node.js with zero external Python stack:
1. **Road-Category Baseline (`ROAD_CATEGORY_BASELINE`):** Transparent Indian highway classification priors (`trunk`, `primary`, `secondary`, `tertiary`, `residential`).
2. **Historical Median Baseline (`HISTORICAL_MEDIAN_BASELINE`):** Computed strictly from the training split only.
3. **Contextual Rule Baseline (`CONTEXTUAL_RULE_BASELINE`):** Adjusts road-category prior using mapped median separation, horizontal curvature, village/school context, and junction density.
4. **Ridge Linear Regression (`RIDGE_REGRESSION_MODEL`):** Pure-JS regularized normal-equation solver `(X^T X + λI) w = X^T y` (`λ = 2.0`) over 6 physical road-attribute predictors (`isTrunkOrPrimary`, `isDivided`, `curvatureNorm`, `junctionNorm`, `buildingNorm`, `isSchoolOrVillage`). Activated **only** when `>= 10` independent training records exist; otherwise retains `RULE_BASED_INSUFFICIENT_TRAINING_DATA`.

---

## 3. Leakage Prevention & Holdout Strategy

- **Journey-Level Grouping:** Multiple GPS pings sharing a `journeyId` on the same segment are aggregated into **one** journey-segment observation so one vehicle cannot inflate sample counts or leak across train and test splits.
- **Disjoint Train/Test Splits:**
  - `TEMPORAL_OR_JOURNEY_SPLIT`: Earliest 70% of distinct journeys train; latest 30% evaluate (`leakageViolationCount === 0` audited on every run).
  - `GEOGRAPHIC_CORRIDOR`: Holds out an entire geographic corridor (e.g., `SH-58`) when `>= 2` corridors have independent observations.
- **No Input/Ground-Truth Leakage:** Road-attribute predictors never include observed speed measurements, and synthetic demo observations (`SYNTHETIC_DEMO`) are strictly excluded.

---

## 4. Statistical Metrics & Honest `NOT_EVALUATED` Policy

When sufficient independent observations exist, SpeedTwin computes:
- **MAE** (Mean Absolute Error, km/h) with **95% Confidence Interval**
- **RMSE** (Root Mean Squared Error, km/h)
- **MedAE** (Median Absolute Error, km/h)
- **Mean Prediction Bias** (`predicted - observed`, km/h)
- **Stratified Breakdowns:** By Road Category, Geographic Corridor, Day vs Night, and Weather Condition.

**Strict Rules:**
- Below `3` distinct journeys / `6` journey-segment records, status remains **`NOT_EVALUATED`**.
- Between `6` and `19` held-out records, status is explicitly flagged as **`PRELIMINARY_SMALL_SAMPLE_NOT_SCIENTIFICALLY_ADEQUATE`** — a software minimum threshold is never presented as proof of scientific adequacy.
- MAE and RMSE are **never** converted into arbitrary "accuracy percentages".

---

## 5. Self-Learning Digital Twin Audit Trail (`SpeedPredictionLog`)

Every logged prediction (`GET /api/v10/speed/explain/:id?logPrediction=true`) records an immutable `predictionId`, `modelVersion`, `inputEvidenceSnapshot`, `predictedOperatingSpeedKmh`, and `contextualAdvisoryBenchmarkKmh`. Subsequent independent observations can be linked via `POST /api/v10/predictions/:predictionId/link-observation` to compute `observedPredictionErrorKmh`, while `autoAlterRecommendationBlocked: true` guarantees unverified observations never mutate safety-critical recommendations.
