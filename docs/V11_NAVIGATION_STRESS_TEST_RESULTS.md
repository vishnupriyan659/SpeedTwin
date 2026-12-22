# SpeedTwin V11 — Phase 3.5 Navigation Stress-Test Dataset & Results

> **Scientific Classification:** `SIMULATED_ENGINEERING_STRESS_TEST` (`isEmpiricalFieldValidation: false`).  
> **Real-World Status:** `NOT_EVALUATED_REQUIRES_PHYSICAL_FIELD_TRIALS`.

## 1. Dataset Composition & Reproducible Split Integrity
Generated reproducibly via `node scripts/runPhase35StressBenchmark.mjs --export` on genuine cached NH-332 (`trunk`) and SH-58 (`primary`) OpenStreetMap ODbL 1.0 corridor geometry:

| Split | Seed | Independent Journeys | Correlated GPS Fixes | Independent Forward Hazards | Purpose |
|---|---:|---:|---:|---:|---|
| **Development** | `2027035` | `60` | `6,176` | `126` | Algorithm development & diagnostic review |
| **Regression** | `2027099` | `20` | `2,066` | `42` | Edge cases (all 6 sampling intervals, flyovers, parallel roads, clusters) |
| **Frozen Unseen Holdout** | `99202735` | **`40`** | **`3,710`** | **`84`** | **Frozen unseen evaluation — NEVER tuned against** |
| **Combined Total** | — | **`120`** | **`11,952`** | **`252`** | Full stress-test corpus (includes `10%` zero-hazard negative journeys + `30%` opposite-carriageway distractors) |

- **Independent Reference Oracle:** Minimum required warning distance $D_{\text{req}}$ is derived strictly from textbook kinematics ($2.5\text{ s}$ reaction + $2.0\text{ m/s}^2$ dry / $1.56\text{ m/s}^2$ wet braking), completely decoupled from SpeedTwin's production warning code.
- **Controlled Variations:** Vehicle speeds `38–94 km/h` (car, motorcycle, bus, truck), GPS intervals `0.5s, 1s, 2s, 3s, 5s, 10s`, horizontal accuracy `5–95 m`, network latency `0.1–2.4 s`, daytime/twilight/nighttime, dry/rain (`1.5–5.5 mm`), missing evidence toggles, GPS loss outages, off-route deviations, parallel roads, and flyover cross-roads.

## 2. Stratified Phase 3.5 Adaptive Performance (Combined `252` Independent Hazard Encounters)
- **By Hazard Category (10 categories):** `100.0%` lead-time adequacy (`0` late, `0` missed, `0` excessively early) across `ROADWORKS (32)`, `HOSPITAL_ENTRANCE (29)`, `SCHOOL_PROXIMITY (21)`, `SPEED_BREAKER (19)`, `VILLAGE_ENTRANCE (33)`, `MAJOR_JUNCTION (23)`, `RAILWAY_CROSSING (29)`, `SHARP_CURVE_CANDIDATE (23)`, `PEDESTRIAN_CROSSING (19)`, `ROUNDABOUT (24)`.
- **By Speed Band:** `35–54 km/h (66/66)`, `55–74 km/h (97/97)`, `75–95 km/h (89/89)`.
- **By GPS Sampling Interval:** `0.5s (36/36)`, `1s (73/73)`, `2s (59/59)`, `3s (19/19)`, `5s (33/33)`, `10s (32/32)`.
- **By Road Class:** `trunk` NH-332 (`141/141`), `primary` SH-58 (`111/111`).

## 3. Exported Artifacts & Reproduction Commands
- JSON: `datasets/demo/v11_phase35_benchmark_results.json`
- CSV: `datasets/demo/v11_phase35_benchmark_comparison.csv`
```powershell
node scripts/runPhase35StressBenchmark.mjs --export
```
