# SpeedTwin V11 — Phase 5 Reproducible 10-Configuration Ablation Study

**Reproducible Command:** `node scripts/runPhase5ValidationExperiments.mjs --export`  
**Artifact:** `datasets/demo/v11_phase5_ablation_and_validation_results.json`  
**Live API:** `GET /api/v11/field-validation/ablation`  
**Seed:** `2027` | **Segments:** `182` genuine OSM segments (`76` NH-332 + `106` SH-58) | **Classification:** `CONTROLLED_BENCHMARK_RESULTS` (`isEmpiricalFieldValidation: false`)

---

## 1. Ten-Configuration Ablation Matrix (Measured)

| # | Configuration | Evaluated Scope | Measured Output | Runtime | Key Takeaway |
|---|---|---|---|---|---|
| 1 | `1_ROAD_CATEGORY_ONLY` | `182` NH-332 + SH-58 segs | Mean Priority `11.16` · `105 VERIFY_FIRST / 77 MONITOR` | `47.60 ms` | Road class alone produces coarse baseline risk |
| 2 | `2_ROAD_CATEGORY_AND_GEOMETRY` | `182` segs | Mean Priority `11.57` (`+0.41`) · `105 / 77` | `35.62 ms` | Adding curvature & junctions lifts risk on rural curves/intersections |
| 3 | `3_GEOMETRY_AND_RURAL_POIS` | `182` segs | Mean Priority `12.21` (`+0.64`) · `105 / 77` | `34.93 ms` | Rural POIs (schools, hospitals, bus stops, markets) provide the strongest non-traffic structural signal |
| 4 | `4_GEOMETRY_POIS_AND_WEATHER` | `182` segs | Mean Priority `12.21` (`+0.00`) · `105 / 77` | `32.97 ms` | **Honest null shift:** no live wet-pavement friction measurement on baseline dry snapshot |
| 5 | `5_GEOMETRY_RURAL_CONTEXT_AND_TRAFFIC` | `182` segs | Mean Priority `12.21` (`+0.00`) · `105 / 77` | `28.71 ms` | **Honest null shift:** sparse rural TomTom flow + 0 field speed uploads yield zero artificial inflation |
| 6 | `6_COMPLETE_SPEEDTWIN_MODEL` | `182` segs | Mean Priority `12.21` · `105 VERIFY_FIRST / 77 MONITOR` | `75.71 ms` | Full screening model preserves evidence-completeness uncertainty gating |
| 7 | `7_COMPLETE_MODEL_WITHOUT_UNCERTAINTY_GATE` | `182` segs | Mean Priority `12.21` · **`2 VERIFY_FIRST / 180 MONITOR`** | `16.64 ms` | **Critical finding:** removing uncertainty gating falsely clears `103` unverified SH-58 segments as `MONITOR`! |
| 8 | `8_WITHOUT_ADAPTIVE_PREDICTIVE_WARNING_PHASE3_LEGACY` | `95` hazards (`45` journeys) | Adequacy `98.95%` `[96.81%, 100%]` · Late `1.05%` · `0.76/km` | `0.040 ms/fix` | Legacy open-road lookahead misses edge night/rain/high-speed transitions |
| 9 | `9_FIXED_DISTANCE_WARNING_BASELINES_100M_150M_200M` | `95` hazards (`45` journeys) | Fixed-150m `47.37%` `[34.01%, 61.54%]` (`94` false) vs TTH-12s `97.89%` (`132` false) vs Proposed **`100.0%`** (`0` false) | `0.005 ms` vs `1.585 ms` | Adaptive direction-aware lookahead eliminates late warnings and opposite-carriageway false alerts |
| 10 | `10_ONLINE_VS_OFFLINE_NAVIGATION_PARITY` | `40` comparable fixes | **`100.0%` exact parity** · `0.532 ms` P50 / `2.198 ms` P95 | `0.532 ms/fix` | Offline local engine matches online alerts identically on saved ODbL geometry |

## 2. Negative & Nuanced Results (Reported Honestly)
1. **Zero traffic lift where empirical speeds are absent (Config 5 vs 4):** Confirms SpeedTwin does NOT fabricate operating-speed gains when rural speed data is missing.
2. **Simpler Fixed-150m baseline is ~300× faster per CPU call (`0.005 ms` vs `1.585 ms`):** Accepted tradeoff because `1.585 ms` is `< 0.2%` of a 1 Hz GPS update window while eliminating `52.63%` late warnings and `94` opposite-carriageway false warnings.
3. **Uncertainty gating increases `VERIFY_FIRST` workload (`105` vs `2`):** Intentionally forces physical field verification of missing rural width/shoulder/lighting attributes rather than issuing misleading "safe/monitor" clearance.
