# SpeedTwin V11 — Phase 6: Measured Statistical Benchmark & Experiment Results

## 1. Benchmark Provenance & Honest Epistemic Status

- **Artifact File:** `datasets/demo/v11_phase6_scientific_experiments.json`
- **Generator Script:** `node scripts/runPhase6ScientificExperiments.mjs --export`
- **Benchmark Version:** `speedtwin-v11-phase6-experiments-1.0.0`
- **Deterministic Seed:** `2027`
- **Database Execution Mode:** `isolated_in_memory_mongodb_atlas_untouched` (182 seeded segments: 76 NH-332 + 106 SH-58)
- **Result Classification:** `SYNTHETIC_STATISTICAL_BENCHMARK` (`isEmpiricalFieldValidation: false`)
- **Total Execution Runtime:** `810.6 ms` across all 12 experiments
- **Genuine Physical Highway Interventions Implemented to Date:** **`0`** (Production recommendations remain at `speedtwin-v11.6.0-baseline`)

---

## 2. Summary of Measured Results Across Experiments A–L

| Exp | Experiment Name | Key Measured Metrics (`seed=2027`) | Verification Outcome |
|---|---|---|---|
| **A** | Static vs Evidence-Informed Ranking | `P6_SPD_FEEDBACK_SIGN`: Static Rank `#8` $\rightarrow$ Adjusted Rank `#2` (`+6.69 pts`, `explanationComplete: true`) | Verified |
| **B** | Secular Trend Isolation (True Effect = `0.0 km/h`, Secular Shift = `-4.0 km/h`) | Simple Before-After = `-2.948 km/h` (biased) vs Matched-Control DiD = `+1.149 km/h` (CI spans 0); `selectedMethod: METHOD_C_DIFFERENCE_IN_DIFFERENCES` | Verified |
| **C** | 25-Trial Monte Carlo DiD Calibration (True Effect = `-6.0 km/h`) | Mean Estimation Bias = **`+0.129 km/h`**, MAE = **`0.783 km/h`**, 95% CI Empirical Coverage = **`92.0%`** (23/25 trials) | Verified |
| **D** | Sparse Post-Monitoring Blocking ($n=8$, $10\text{ d}$) | Eligibility = `INSUFFICIENT_EVIDENCE`, `blockedFromShadowLearning: true` | Verified |
| **E** | Conflicting Multi-Site Pooling | `conflictingEvidenceDetected: true`, Raw Pooled = `-0.109 km/h`, Shrunk = `-0.033 km/h`, 95% CI = `[-10.225, +10.159]` | Verified |
| **F** | Adverse Outcome Demotion (`+6.0 km/h` Worsening) | Score Adjustment = **`-4.38 pts`**, `demotedProperly: true` | Verified |
| **G** | 5-Strategy Corridor Budget Comparison (`₹5,00,000`) | Lowest-Cost Index = `129.55`; Highest-Risk Index = `33.57`; Evidence-Informed Index = **`140.61`**; Conservative Lower-CI Index = **`84.37`** | Verified |
| **H** | Atomic Promotion, Concurrency Guard & Rollback | Concurrent race returns `[200, 409]`; Rollback restores `speedtwin-v11.6.0-baseline` with `auditPreserved: true` | Verified |
| **I** | Simulated & Unverified Learning Quarantine | Simulated = `NOT_ELIGIBLE`; Unverified = `NOT_ELIGIBLE`; **False Promotion Rate = `0%`** | Verified |
| **J** | Cross-Corridor Context Transfer Discount | Same-Context Boost = `+6.69 pts` vs Cross-Context Boost = `+4.01 pts` ($4.01 / 6.69 = 0.60\times$ exact discount) | Verified |
| **K** | Single-Site Empirical-Bayes Zero-Prior Shrinkage | Raw Effect = `-10.193 km/h` $\rightarrow$ Shrunk Effect = **`-2.787 km/h`** (`shrinkageFactor = 0.273`) | Verified |
| **L** | Active Field Inspection Prioritisation (Top-15 Queue) | **Evidence-Guided**: `meanMissingGap = 0.643` (`15/15` `VERIFY_FIRST`) vs **Highest-Risk**: `0.579` (`10/15`) vs **Random**: `0.541` (`5/15`) | Verified |

---

## 3. Isolated 3-Scenario Hackathon Demonstration Measurements

Computed live via `runPhase6HackathonDemo({ seed: 2027 })` on NH-332 (`NH332K-S001`, matched control `NH332K-S002`):

1. **Scenario A (Apparent Beneficial Village Gateway):**
   - Counterfactual DiD Speed Delta: **`-8.177 km/h`**
   - Production Learning Eligibility: **`NOT_ELIGIBLE`** (`productionPromotionBlocked: true` — simulated quarantine)
   - Isolated Shadow Preview Eligibility: `ELIGIBLE_FOR_SHADOW_LEARNING`
2. **Scenario B (Insufficient Evidence / Inconclusive, $n=8$, $7\text{ days}$):**
   - Isolated Shadow Eligibility: **`INSUFFICIENT_EVIDENCE`** (blocked)
3. **Scenario C (Adverse & Confounded, $+5.5\text{ km/h}$ + active nearby roadworks):**
   - Isolated Shadow Eligibility: **`REQUIRES_REVIEW`** (confounding flagged; adverse adjustment demotes treatment in shadow preview).
