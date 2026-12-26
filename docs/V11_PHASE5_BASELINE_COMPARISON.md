# SpeedTwin V11 — Phase 5 Baseline Comparison Report

**Evidence Classification:** Strictly separates `REAL_FIELD_RESULTS` (currently awaiting independent physical field collection: `REQUIRES_FIELD_OBSERVATIONS`) from `CONTROLLED_BENCHMARK_RESULTS` / `SIMULATED_RESULTS`.

## 1. Speed Prediction Baselines (`GET /api/v11/field-validation/speed`)
Evaluated on identical `GROUPED_JOURNEY_HOLDOUT` splits (when `>= 6` verified independent observations across `>= 2` journeys exist):
1. Training-set mean speed
2. Road-category median speed
3. Historical segment median speed
4. Existing V10 contextual rule baseline
5. SpeedTwin contextual/ridge model

- **Current Empirical Status:** `REQUIRES_FIELD_OBSERVATIONS` (`0` independent physical multi-journey operating-speed observations uploaded yet).
- **Planned Statistical Comparison:** MAE, RMSE, MedAE, Bias, `±5 km/h %`, `±10 km/h %` (with Wilson 95% CIs), Pearson `r`, Spearman `ρ`, and **paired Wilcoxon signed-rank test + Cohen's `d_z`** (`computePairedComparison`).
- **Cluster Power Plan (`DEFF = 1.75`, `ICC = 0.25`, `m = 4`):** Requires `>= 78` clustered observations across `>= 20` independent journeys to bound MAE 95% CI width within `±2.5 km/h`.

## 2. Predictive Hazard Warning Baselines (Controlled Benchmark — `45` Journeys / `95` Independent Hazards, `seed = 2027`)

| Engine | Lead-Time Adequacy | Cluster Bootstrap 95% CI | Late Warning Rate | Opposite-Carriageway False Warnings | Median Latency | Evidence Category |
|---|---|---|---|---|---|---|
| **Fixed 100 m Reference** | `29.37%` (kinematic ref) | — | — | Direction-blind | `~0.005 ms` | `SIMULATED_RESULTS` |
| **Fixed 150 m Baseline** | `47.37%` | `[34.01%, 61.54%]` | `52.63%` | `94` | `0.005 ms` | `SIMULATED_RESULTS` |
| **Fixed 200 m Reference** | `55.90%` (kinematic ref) | — | — | Direction-blind | `~0.005 ms` | `SIMULATED_RESULTS` |
| **Time-to-Hazard 12 s Baseline** | `97.89%` | — | `2.11%` | `132` | `0.006 ms` | `SIMULATED_RESULTS` |
| **Phase 3 Legacy (No Adaptive Lookahead)** | `98.95%` | `[96.81%, 100.0%]` | `1.05%` | `0` | `0.040 ms` | `SIMULATED_RESULTS` |
| **SpeedTwin Adaptive Predictive (Phase 3.5/4/5)** | **`100.0%`** | `[100.0%, 100.0%]` | **`0.00%`** | **`0`** | `1.585 ms` | `SIMULATED_RESULTS` |

*Honest Tradeoff Disclosure:* Fixed-150m achieves `~300×` lower raw CPU latency (`0.005 ms` vs `1.585 ms`) and zero critical imminent re-alerts, at the cost of `52.63%` late warnings and `94` opposite-carriageway false alerts. Both `1.585 ms` and `0.532 ms` (offline) are well within a 1 Hz (`1000 ms`) real-time GPS budget.

## 3. Map-Matching Baselines (Controlled Benchmark — `120` Journeys / `11,952` Fixes)
- **Nearest-Road Only Baseline:** No heading/continuity/parallel-road guard; snaps off-route and opposite-carriageway fixes blindly.
- **Phase 3.5 Predictive HMM/Continuity Matcher:** `99.78%` accuracy when confident at `99.46%` coverage (`64` abstentions, `100%` flyover continuity, `1.00` fix recovery after GPS outage).
- **Phase 4 Local Offline Matcher:** `100.0%` (`40/40`) online-vs-offline parity on saved NH-332 geometry (`0.532 ms` median / `2.198 ms` P95 latency, `0` HTTP calls).
