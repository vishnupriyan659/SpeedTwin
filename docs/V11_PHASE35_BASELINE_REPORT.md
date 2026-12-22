# SpeedTwin V11 — Phase 3.5 Immutable Baseline Report (Checkpoint `e18ba17`)

> **Audit Integrity Notice:** Commit `e18ba17` carries the commit message `"the phase 4 is finished"`, which is inaccurate — actual repository inspection confirms the implementation is **Phase 3 (Predictive Rural Safety Navigation)**. Phase 4 offline PWA navigation has **not** been implemented.

## 1. Immutable Baseline Metadata
- **Git Commit Reproduced:** `e18ba17` (before any Phase 3.5 code changes)
- **Benchmark Version:** `speedtwin-v11-phase3-nav-benchmark-1.0`
- **Reproduction Timestamp:** `2026-12-22T09:12:07.394Z`
- **Command Executed:** `node scripts/runNavigationBenchmark.mjs`
- **Runtime Environment:** Node.js v26.13.1 on Windows (isolated `MongoMemoryServer`, `forceMemory: true`)
- **Dataset / Geometry Source:** Cached OpenStreetMap ODbL 1.0 NH-332 (`tn_nh36_koliyanur_valavanur.osm.json`) & SH-58 (`tn_sh58_chengalpattu_thirukazhukundram.osm.json`) with deterministic simulated GPS traces (`isEmpiricalFieldValidation: false`).

## 2. Exact Denominator Separation (Correcting Sample-Size Ambiguity)
Phase 3 previously reported metrics over `44` GPS fixes without cleanly separating observation counts from independent event counts:
- **Total Simulated Scenarios (Journeys):** `10` (`A` through `J`)
- **Total GPS Observations (Fixes):** `44` (correlated within the 10 journeys — **NOT** 44 independent trials)
- **Total Independent Primary Hazard Approaches:** `10` (`1` per scenario; Scenario J has a 3-hazard cluster = `12` individual hazard objects across `10` approach episodes)
- **Eligible Kinematic Lead-Time Warning Events:** **`5`** (Scenarios `A`, `B`, `C`, `D`, `E` had `expectedMinLeadDistM != null`; Scenarios `F`, `G`, `H`, `I`, `J` were excluded from kinematic lead-time denominator because they tested GPS accuracy, parallel ambiguity, deviation, missing evidence, and clustering)
- **Binary Alert-Step Evaluation Denominator:** `32` GPS fixes across Scenarios `A, B, C, D, E, I, J` (`8` expected `ALERT` steps, `24` expected `NO_ALERT` steps)

## 3. Exact Reproduced Phase 3 Baseline Results (`e18ba17`)

### 3.1 Map Matching (`n = 44` correlated GPS fixes across `10` scenarios)
| Engine | Accuracy | Balanced Accuracy | Parallel-Road False-Snap Rate (`n = 2`) | Low-Accuracy False-Numeric Rate (`n = 2`) | Median Latency | P95 Latency |
|---|---:|---:|---:|---:|---:|---:|
| **Phase 3 Matcher (`e18ba17`)** | `1.0000` (`44/44`) | `1.0000` | `0.0000` (`0/2`) | `0.0000` (`0/2`) | `0.570 ms` | `2.435 ms` |
| **Nearest-Road Baseline** | `0.9091` (`40/44`) | `0.5000` | `1.0000` (`2/2`) | `1.0000` (`2/2`) | `0.620 ms` | `2.510 ms` |

### 3.2 Warning & Kinematic Lead-Time Adequacy (`e18ba17`)
| Metric | Phase 3 (`e18ba17`) | Fixed-150m Baseline | Previous V10 Simple | Eligible Denominator |
|---|---:|---:|---:|---|
| **Kinematic Lead-Time Adequacy** | **`0.6000` (`3 / 5`)** | `0.0000` (`0 / 5`) | N/A | `5` eligible hazard approaches (`A, B, C, D, E`) |
| **Successful Early Warnings** | `3` (`A, B, C`) | `0` | — | `5` eligible approaches |
| **Late Warnings** | **`2`** (`D, E`) | `5` (`A, B, C, D, E`) | — | `5` eligible approaches |
| **Missed Hazard Warnings** | `0` (`0 / 10`) | `1` (`H`) | `0` | `10` scenario hazard episodes |
| **Duplicate Cluster Alerts (Scenario J)** | **`0`** (`1` grouped alert) | `1` (`2` alerts) | `1` | `1` 3-hazard cluster episode |
| **Step-Level Alert Accuracy** | `0.8125` (`26/32`) | `0.5313` (`17/32`) | `0.8125` | `32` GPS steps (`8` positive, `24` negative) |
| **Step-Level Alert Precision / Recall / F1** | `0.625 / 0.625 / 0.625` | `0.000 / 0.000 / null` | `0.625 / 0.625 / 0.625` | `32` GPS steps |

### 3.3 Session Pipeline Performance (`e18ba17`, 20-fix isolated NH-332 session)
- Offline Safety Analysis: `190.23 ms`
- Session Start: `29.85 ms`
- GPS Update Median: `4.22 ms` | P95: `13.25 ms` | External HTTP calls during GPS updates: `0`

## 4. Methodological Flaws Identified in Original Phase 3 Benchmark (Preserved Before Correction)
1. **Tiny, Non-Generalisable Sample Size:** Only `10` hand-crafted traces (`44` fixes, `5` eligible kinematic events) with no unseen holdout split and no journey-clustered confidence intervals.
2. **Inconsistent Synthetic Step Kinematics (`BENCHMARK_ERROR`):** Original `buildAllPhase3DemoScenarios()` used a constant `dtMs = 4000` even when consecutive synthetic points jumped `230–300 m` (`207–270 km/h` implied speed!), causing the production impossible-jump filter (`>180 km/h`) to silently drop step 1 in Scenarios B and E.
3. **Hazard Centre vs Entry Boundary Measurement Mismatch:** The benchmark measured `firstWarningDistM = primaryHazardDistM - trueDistM` (distance to hazard *centre*), whereas `anticipateUpcomingRouteHazards` evaluated lookahead against `entryDistanceM = primaryHazardDistM - radiusM`.
4. **No Excessively-Early / False-Alarm / Alert-Fatigue Metrics:** Original benchmark did not track alerts/km, alerts/minute, excessively early warnings, or map-matching abstention/coverage trade-offs.
5. **Non-Refreshed Midpoint Traffic & 20-Min Route Expiry Gap:** Phase 3's benchmark did not test long journeys (`30 min – 4 hr`) or stale/distant traffic snapshot leakage across a `30.95 km` route.
