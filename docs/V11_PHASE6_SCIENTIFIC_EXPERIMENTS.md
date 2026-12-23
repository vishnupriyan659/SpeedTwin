# SpeedTwin V11 — Phase 6: Reproducible Statistical Verification Experiments Design (Experiments A–L)

## 1. Epistemic Classification & Reproducibility

All 12 Phase 6 verification experiments (`server/src/services/v11/phase6/phase6ExperimentsService.js`, CLI runner `scripts/runPhase6ScientificExperiments.mjs`) execute against an **isolated in-memory MongoDB instance** (`forceMemory: true`) seeded with the 182 NH-332 and SH-58 segments and a deterministic pseudo-random seed (`seed = 2027`).

> [!WARNING]
> Every output is explicitly stamped `resultCategory: "SYNTHETIC_STATISTICAL_BENCHMARK"` and `isEmpiricalFieldValidation: false`. These experiments verify **mathematical unbiasedness, confidence-interval coverage, conservative shrinkage, adverse-outcome demotion, and governance safety gates** — they are **never** presented as real-world physical intervention outcomes on Tamil Nadu highways.

### Command to Reproduce
```powershell
node scripts/runPhase6ScientificExperiments.mjs --export
```
Exports full reproducible artifact to `datasets/demo/v11_phase6_scientific_experiments.json`.

---

## 2. Specification of the 12 Experiments (A–L)

| Experiment | Research Question Tested | Controlled Input Setup | Pass / Verification Criterion |
|---|---|---|---|
| **A. Static vs Evidence-Informed Ranking** | Does verified beneficial DiD evidence promote an applicable treatment transparently? | Inject $n=40$ pre/post + matched control samples with true speed drop on `P6_SPD_FEEDBACK_SIGN`. | Treatment moves up in rank (`#8 -> #2`) with full provenance & CI explanation. |
| **B. Before-After vs Matched-Control DiD under Secular Trend** | Does Matched-Control DiD avoid crediting a corridor-wide weather/seasonal drop? | True treatment effect $= 0.0\text{ km/h}$, corridor-wide secular shift $= -4.0\text{ km/h}$ on both treated and control. | Naive Before-After shows $\approx -3$ to $-4\text{ km/h}$ drop; DiD centers near $0$ with CI crossing zero. |
| **C. Monte Carlo DiD Unbiasedness & 95% CI Coverage** | Is the DiD estimator unbiased and well-calibrated across repeated noisy samples? | 25 seeded Monte Carlo trials ($n=35$ per arm, $\sigma=4.5\text{ km/h}$), true effect $= -6.0\text{ km/h}$ + $-1.5\text{ km/h}$ secular shift. | Mean estimation bias near $0\text{ km/h}$, MAE $< 1.0\text{ km/h}$, empirical 95% CI coverage $\approx 88\%–96\%$. |
| **D. Sparse Evidence Blocking** | Are low-sample ($n < 20$) or short-window ($< 14\text{ d}$) post checks blocked from learning? | $N_{\text{post}} = 8$ samples over $10\text{ days}$. | `evaluateLearningEligibility` returns `INSUFFICIENT_EVIDENCE` (`blockedFromShadowLearning: true`). |
| **E. Conflicting Multi-Site Evidence** | How does pooling behave when two comparable sites have opposite outcomes ($-6$ vs $+5\text{ km/h}$)? | Site 1 improves ($-6\text{ km/h}$), Site 2 worsens ($+5\text{ km/h}$). | `conflictingEvidenceDetected: true`, pooled effect shrinks near $0$ with wide heterogeneity-inflated 95% CI. |
| **F. Adverse Outcome Demotion** | When a verified treatment worsens speeds ($+6.0\text{ km/h}$), does the digital twin demote it? | Treated speeds rise from $56 \rightarrow 62\text{ km/h}$ while control stays at $56\text{ km/h}$. | `evidenceAdjustmentPts < 0` (`demotedProperly: true`) with explicit `DEMOTED` warning. |
| **G. Uncertainty-Aware vs Conventional Budget** | How do the 5 budget strategies compare under a ₹5,00,000 corridor cap? | Top 40 corridor segments with 1 verified treatment prior (`priorsA`). | Evidence-informed index exceeds static lowest-cost; conservative lower-CI index reflects uncertainty haircut honestly. |
| **H. Candidate Rollback & Audit Preservation** | Does rolling back an approved model restore exact baseline rankings without losing `AuditLog` entries? | End-to-end promotion + rollback in `v11Phase6DigitalTwinApi.test.js`. | Restores `speedtwin-v11.6.0-baseline` (`empiricalLearningActive: false`) while retaining all `AuditLog` records. |
| **I. Simulated & Unverified Learning Prevention** | Can simulated (`isSimulatedDemo: true`) or physically unverified cases leak into production learning? | 1 simulated beneficial case + 1 unverified real case. | Both return `NOT_ELIGIBLE` (`falsePromotionRate: 0`). |
| **J. Cross-Corridor Context Transfer Discount** | Is evidence transferred across different road contexts discounted conservatively? | Prior learned on village segment applied to `sharp_horizontal_curve` segment. | Cross-context boost equals $0.60 \times$ same-context boost (`transferDiscountApplied: true`). |
| **K. Ablation: Raw Effect vs Conservative Zero-Prior Shrinkage** | How much does empirical-Bayes zero-prior shrinkage ($w_0 = 2.0$) regularise a single site? | Single preliminary site with raw DiD effect $-10.193\text{ km/h}$. | Shrunk conservatively to $-2.787\text{ km/h}$ ($\lambda = 0.273$), preventing single-site over-extrapolation. |
| **L. Active Field Inspection Prioritisation** | Does heuristic information-gain ranking target `VERIFY_FIRST` missing-evidence gaps better than random or risk-only? | Compare top-15 queues across all 182 NH-332 + SH-58 segments. | Evidence-guided targets higher `meanMissingGap` and more `VERIFY_FIRST` segments than risk-only and random baselines. |
