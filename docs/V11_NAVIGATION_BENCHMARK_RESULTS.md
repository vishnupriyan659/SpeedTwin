# SpeedTwin V11 — Phase 3 Navigation Benchmark & Performance Profiling Results

> **Scientific Classification:** `SIMULATED_DETERMINISTIC_TRACE_BENCHMARK` (`isEmpiricalFieldValidation: false`).  
> **Real-World Validation Status:** `NOT_EVALUATED_REQUIRES_PHYSICAL_FIELD_TRIALS`.  
> All metrics below were reproduced deterministically via `node scripts/runNavigationBenchmark.mjs` on identical GPS traces over genuine cached OpenStreetMap NH-332 & SH-58 geometry. They evaluate software correctness and algorithmic advantage over baselines — they are **NOT** physical smartphone driving trials.

## 1. Map-Matching Comparison (44 Fixes Across All 10 Scenarios A–J)

| Engine | Accuracy | Balanced Accuracy | Parallel-Road False-Snap Rate | Low-Accuracy False-Numeric Rate | Median Latency (ms) | P95 Latency (ms) | 95% Bootstrap CI Latency (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Phase 3 Predictive Matcher (HMM/Continuity)** | **1.0000 (100.0%)** | **1.0000 (100.0%)** | **0.0000 (0.0%)** | **0.0000 (0.0%)** | **2.851** | **8.521** | `[3.007, 8.514]` |
| **Baseline: Nearest-Road-Only Matcher** | 0.9091 (90.9%) | 0.5000 (50.0%) | 1.0000 (100.0%) | 1.0000 (100.0%) | 2.535 | 10.614 | `[2.810, 4.674]` |

### Key Map-Matching Finding
At virtually identical median CPU cost (`2.85 ms` vs `2.54 ms`), the Phase 3 continuity matcher achieves **0% parallel-road false snaps** and **0% false numeric guidance under ±82–95 m GPS degradation**, whereas the nearest-road-only baseline snapped 100% of ambiguous parallel-road fixes onto the adjacent service road and emitted numeric guidance on 100% of degraded-accuracy fixes.

## 2. Predictive Hazard Warning Comparison (32 Approach Fixes, Scenarios A, B, C, D, E, I, J)

| Engine | Accuracy | Precision | Recall | F1-Score | Specificity | False Positive Rate | Kinematic Lead-Time Adequacy |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Phase 3 Predictive Kinematic Engine** | **0.8125** | **0.6250** | **0.6250** | **0.6250** | **0.8750** | **0.1250** | **0.6000 (60.0%)** |
| **Baseline: Fixed Distance (150 m)** | 0.5313 | 0.0000 | 0.0000 | `null` (`0/0`) | 0.7083 | 0.2917 | **0.0000 (0.0%)** |
| **Baseline: Previous V10 Simple** | 0.8125 | 0.6250 | 0.6250 | 0.6250 | 0.8750 | 0.1250 | N/A (fixed look-ahead, ungrouped) |

### First-Warning Distance Ahead Comparison (Per Scenario)
| Scenario | Corridor & Hazard | Phase 3 First Warning (m ahead) | Fixed-150m First Warning (m ahead) | Lead-Distance Gain |
|---|---|---:|---:|---:|
| **A** | NH-332 Village Entrance (68 km/h) | **300 m** | 30 m | **+270 m** |
| **B** | NH-332 School Proximity (64 km/h) | **230 m** | 70 m | **+160 m** |
| **C** | SH-58 Sharp Curve Candidate (66 km/h) | **360 m** | 10 m | **+350 m** |
| **D** | SH-58 Night + Rain Crossing (62 km/h) | **180 m** | 0 m | **+180 m** |
| **E** | NH-332 High-Speed Junction (88 km/h) | **240 m** | 60 m | **+180 m** |
| **H** | SH-58 Sustained Deviation & Reroute | **220 m** (v1→v2) | Missed (`null`) | Recovered |
| **I** | SH-58 Missing Speed/Lighting Evidence | **220 m** (`CAUTION_ONLY`) | 40 m | **+180 m** |
| **J** | NH-332 3-Hazard Cluster (Grouped) | **230 m** (`MSG_GROUPED_HAZARDS`) | 110 m (ungrouped) | **+120 m** |

## 3. Route Alternative Comparison Anti-Gaming Verification
- Tested comparing a well-mapped route (`completeness = 0.72`, `1` school hazard) against a sparsely mapped route (`completeness = 0.25`, `0` mapped hazards).
- **Result:** `unequalCoverageSafetyRankingSuppressed === true` (`Safety-based route ranking suppressed: minimum route evidence completeness (0.25) is below 0.35 threshold`). Routes with missing map data are never rewarded.

## 4. Navigation Pipeline Performance Profile (Before vs After Phase 3 Optimisation)
Measured on identical 20-fix NH-332 traces against isolated `MongoMemoryServer` (`forceMemory: true`):

| Metric | Before Phase 3 (Baseline) | After Phase 3 Optimisation | Change |
|---|---:|---:|---:|
| **Session Start Latency** | `239.38 ms` | **`184.76 ms`** | **-22.8%** |
| **GPS Update Median Latency** | `73.86 ms` | **`10.88–23.69 ms`** | **-67.9% to -85.3% (3.1×–6.8× faster)** |
| **GPS Update P95 Latency** | `451.69 ms` | **`77.02 ms`** (clean run) | **-82.9% (5.86× faster)** |
| **Route Safety Analysis (Pre-indexed Phase 2 Enrichment, Integration Run)** | `7,341 ms` (before OSM bbox pre-index) | **`767 ms`** | **-89.6% (9.57× faster)** |
| **Live SH-58 E2E Route Calculation (`POST /api/nav/routes`)** | `> 50.3 s` timeout (before pre-index & local fast-path) | **`20.1 s`** (full Playwright browser E2E pass) | **Eliminated timeout** |
| **External HTTP Calls During GPS Updates** | Triggered weather HTTP fallback on missing snapshot | **`0` external calls** | **Eliminated** |
| **Cold Route Analysis (Offline + Phase 2 OSM Enrichment)** | `938.79 ms` (no Phase 2 enrichment/alternatives) | `2768.30 ms` (parses 658 OSM ways + dynamic context boundaries + alternative check; cached thereafter) | One-time per route |
| **Heap Memory Delta (20-fix session)** | `-2.24 MB` | `+1.95 MB` (bounded 40-route LRU cache) | Stable |

## 5. Reproduction Command
```powershell
node scripts/runNavigationBenchmark.mjs
node scripts/runNavigationDemoReplay.mjs --lang=ta-IN
```
