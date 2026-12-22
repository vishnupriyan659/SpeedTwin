# SpeedTwin V11 — Phase 2 Scientific Experiment Results (EXP-01 to EXP-08)

**Execution Date:** 2026-12-21  
**Deterministic Seed:** `2027`  
**Isolated Database:** Ephemeral `MongoMemoryServer` (`forceMemory: true`, zero MongoDB Atlas writes)  
**Master Reproduction Command (Windows PowerShell):**
```powershell
node scripts/runPhase2Experiments.mjs
```

---

## Summary Ledger (Strict Category Separation)

| ID | Experiment | Status | Evidence Category | Sample Size | Key Measured Result | Reproduction Command |
|---|---|---|---|---:|---|---|
| **EXP-01** | Road Data Completeness | `COMPLETED` | `REAL_WORLD_MAP_COVERAGE` | `182` segs | **`110/182` segments enriched** (`+73` village/hamlet, `+45` surface, `+4` roundabout, `+3` traffic calming); `46` parallel roads rejected; `9` attributes remain `0%` in OSM | `node scripts/runPhase2Experiments.mjs --experiment=EXP-01` |
| **EXP-02** | Road Hazard Identification | `REQUIRES_FIELD_COLLECTION` | `MAP_VERIFIED_REFERENCE_BASELINE_NOT_INDEPENDENT_FIELD` | `21` ref segs (`0` physical surveys) | Shared-lineage OSM ref check: Geometry-only F1=`0.7368` (Rec=`0.5833`), Context-only F1=`0.5000` (Rec=`0.3333`), Combined F1=`1.0000`. **0 independent physical field surveys** | `node scripts/runPhase2Experiments.mjs --experiment=EXP-02` |
| **EXP-03** | Signage Analysis (SignAudit AI) | `REQUIRES_FIELD_COLLECTION` | `INDEPENDENT_EMPIRICAL_VALIDATION` | `0` labelled TN images | Blocked by missing labelled Tamil Nadu IRC:67 sign dataset (`0` verified images). Software OCR CER arithmetic verified (`50/50 -> 0.0`, `60/80 -> 0.5`, `STOP/ST0P -> 0.25`) | `node scripts/runPhase2Experiments.mjs --experiment=EXP-03` |
| **EXP-04** | Operating Speed Prediction | `REQUIRES_FIELD_COLLECTION` | `INDEPENDENT_EMPIRICAL_VALIDATION` | `0` independent field speeds | Blocked (`NOT_EVALUATED`): `0` verified non-provider field speed surveys. Cached TomTom audit (`13/18` available, `27.8%` missing) strictly segregated as `CACHED_PROVIDER_DATA` | `node scripts/runPhase2Experiments.mjs --experiment=EXP-04` |
| **EXP-05** | Budget Optimisation (4 Methods + Exact Check) | `COMPLETED` | `MODEL_BASED_SIMULATION` | `182` segs (`₹50L` budget) | **NH-332:** DP=`25.27` vs Greedy=`16.52` (`+52.97%`), Priority=`24.29`, Cost=`9.97`. **SH-58:** DP=`55.70` (`22` sites) vs Greedy=`54.23` (`20` sites), Cost=`47.20`, Priority=`13.05`. **Synthetic Exact Check:** DP=`33.22 >= 32.60`, `0` violations | `node scripts/runPhase2Experiments.mjs --experiment=EXP-05` |
| **EXP-06** | Risk Classification Stability (9 Factors) | `COMPLETED` | `MODEL_BASED_SIMULATION` | `80` segs (`40` NH-332 + `40` SH-58) | **NH-332 top drivers:** `trafficSpeedUncertainty` (`12.82` pts shift, `17.5%` flip), `missingInfrastructureEvidence` (`95%` flip), `missingSignInformation` (`50%` flip). **SH-58 top drivers:** `missingInfrastructureEvidence` (`13.23` pts, `100%` flip), `trafficSpeedUncertainty` (`10.80` pts) | `node scripts/runPhase2Experiments.mjs --experiment=EXP-06` |
| **EXP-07** | Field Inspection Efficiency (240-min Shift) | `COMPLETED` | `MODEL_BASED_SIMULATION` | `182` segs | VoI Clustered targets **`24` gaps (`6.24/hr`, `3` high-VRU sites, priority `224.1`, `1.47 km`)** vs Sequential **`18` gaps (`4.98/hr`, `0` high-VRU sites, priority `167.6`, `0.49 km`)** | `node scripts/runPhase2Experiments.mjs --experiment=EXP-07` |
| **EXP-08** | Cross-Source Reliability Audit | `COMPLETED` | `REAL_WORLD_MAP_COVERAGE` | `182` segs | Lane count agreement across Dec-14 vs Dec-21 OSM extracts: **`65` agreements, `0` conflicts (`100%` where both present), `117` missing on $\ge 1$ source**; `2` TomTom probes overlapped OSM `maxspeed` segments (`0` exceeded) | `node scripts/runPhase2Experiments.mjs --experiment=EXP-08` |

---

## Scientific Integrity Notes
- **Completed:** `5 / 8` experiments (`2` `REAL_WORLD_MAP_COVERAGE`, `3` `MODEL_BASED_SIMULATION`).
- **Honest Field Blocks (`REQUIRES_FIELD_COLLECTION`):** `3 / 8` experiments (`EXP-02` physical field audit, `EXP-03` labelled Indian signs, `EXP-04` independent speed study) — zero fabricated empirical metrics.
- **No Overall Combined Accuracy Percentage:** Software tests, model simulations, map coverage, and empirical field validation remain strictly separated.
