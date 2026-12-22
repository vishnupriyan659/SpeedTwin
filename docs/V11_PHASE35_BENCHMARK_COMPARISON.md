# SpeedTwin V11 — Phase 3.5 Multi-Baseline Scientific Benchmark Comparison

> **Scientific Classification:** `SIMULATED_ENGINEERING_STRESS_TEST` (`isEmpiricalFieldValidation: false`).  
> **Real-World Physical Validation Status:** `NOT_EVALUATED_REQUIRES_PHYSICAL_FIELD_TRIALS`.  
> All engines were evaluated on **identical deterministic GPS traces** (`120` journeys, `11,952` GPS fixes, `252` independent forward hazard encounters; `40` journeys / `3,710` fixes / `84` encounters in the frozen unseen holdout split). Repeated GPS fixes within the same journey are treated as correlated via **journey-clustered 95% bootstrap confidence intervals**.

## 1. Combined 120-Journey Comparison (`252` Independent Hazard Encounters)

| Warning Engine | Eligible Hazards | Lead-Time Adequacy (95% Clustered CI) | Late Rate | Missed Rate | Early Rate | False Warnings | Duplicate Warnings | Precision | Recall | F1-Score | Alerts / km | Median Lead (m / s) | Median / P95 / P99 Latency (ms) |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| **Baseline A: Fixed 150 m** | `252` | `58.73%` `[49.79%, 66.94%]` | `37.70%` | `3.57%` | `0.0%` | `214` | **`0`** | `0.4088` | `0.5873` | `0.4821` | `1.15` | `138 m / 6.8 s` | `0.002 / 0.007 / 0.013` |
| **Baseline B: Phase 3 Engine** | `252` | `97.62%` `[94.90%, 99.23%]` | `2.38%` | `0.0%` | `0.0%` | `0` | `33` | `1.0000` | `0.9762` | `0.9880` | `0.72` | `287 m / 14.8 s` | `0.010 / 0.046 / 0.085` |
| **Baseline C: Time-to-Hazard (12 s)** | `252` | `95.63%` `[92.52%, 98.41%]` | `4.37%` | `0.0%` | `0.0%` | `291` | **`0`** | `0.4530` | `0.9563` | `0.6148` | `1.37` | `192 m / 11.1 s` | `0.001 / 0.003 / 0.009` |
| **Proposed: Phase 3.5 Adaptive** | `252` | **`100.0%`** `[100.0%, 100.0%]` | **`0.0%`** | **`0.0%`** | **`0.0%`** | **`0`** | `28` | **`1.0000`** | **`1.0000`** | **`1.0000`** | **`0.71`** | **`310 m / 17.3 s`** | `0.580 / 2.174 / 2.917` |

## 2. Frozen Unseen Holdout Comparison (`40` Unseen Journeys, `3,710` GPS Fixes, `84` Hazards — NEVER Tuned Against)

| Warning Engine | Eligible Hazards | Lead-Time Adequacy (95% Clustered CI) | Late Rate | Missed Rate | False Warnings | Duplicate Warnings | Precision | Recall | F1-Score | Alerts / km | Median Lead (m / s) |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **Baseline A: Fixed 150 m** | `84` | `58.33%` `[42.52%, 73.49%]` | `35.71%` | `5.95%` | `66` | **`0`** | `0.4261` | `0.5833` | `0.4925` | `1.06` | `135 m / 7.5 s` |
| **Baseline B: Phase 3 Engine** | `84` | `96.43%` `[89.86%, 100.0%]` | `3.57%` | `0.0%` | `0` | `11` | `1.0000` | `0.9643` | `0.9818` | `0.70` | `286 m / 14.9 s` |
| **Baseline C: Time-to-Hazard (12 s)** | `84` | `95.24%` `[88.10%, 100.0%]` | `4.76%` | `0.0%` | `78` | **`0`** | `0.5063` | `0.9524` | `0.6611` | `1.19` | `173 m / 10.9 s` |
| **Proposed: Phase 3.5 Adaptive** | `84` | **`100.0%`** `[100.0%, 100.0%]` | **`0.0%`** | **`0.0%`** | **`0`** | `8` | **`1.0000`** | **`1.0000`** | **`1.0000`** | **`0.67`** | **`297.5 m / 17.55 s`** |

## 3. Honest Trade-Offs & Where Baselines Perform Better
- **Latency Overhead:** Baseline A (`0.002 ms`) and Baseline C (`0.001 ms`) are pure scalar distance checks, whereas Phase 3.5 includes full map-matching + per-hazard kinematic evaluation (`0.580 ms` median, `2.917 ms` P99 — still well under a `50 ms` real-time 1 Hz budget).
- **Slow-Speed Cooldown Re-Alerts (`duplicateWarnings`):** Baseline A & C recorded `0` duplicate warnings (short lookahead means dwell time is `< 35 s`), whereas Phase 3.5 recorded `28` re-alerts across `252` encounters (`8` in holdout, down from `33` / `11` in Phase 3) on slow `38–45 km/h` approaches where total time from first advance warning (`310 m`) to hazard exit (`+70 m`) exceeded the `35 s` cooldown window.
- **Why Phase 3.5 Beats All 3 Baselines on Safety-Critical Reliability:**
  - Eliminates **`100%` of late warnings** on both development (`1.59% -> 0%`) and frozen holdout (`3.57% -> 0%` vs Phase 3; `35.71% -> 0%` vs Fixed-150m; `4.76% -> 0%` vs TTH-12s).
  - Eliminates **`100%` of opposite-carriageway false warnings** (`0` vs `214` for Fixed-150m and `291` for TTH-12s), keeping alert fatigue low (`0.67–0.71` alerts/km).
