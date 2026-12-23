# SpeedTwin V11 — Phase 5 Statistical Methodology & Rigour Specification

**Statistical Engine:** `server/src/services/v11/statisticalEvaluationService.js` (`speedtwin-v11-stats-1.0.0` + Phase 5 extensions)

## 1. Core Statistical Primitives Implemented & Tested
- **Regression Metrics (`computeRegressionMetrics`):** MAE, MSE, RMSE, MedAE, Mean Signed Bias, `R²` (null on zero observed variance), P90/P95 Absolute Error, **% within `±5 km/h`**, **% within `±10 km/h`** (each with Wilson 95% CI), **Pearson `r`**, **Spearman `ρ`**, Student-t 95% CI, and journey-clustered percentile bootstrap 95% CI. **MAPE is explicitly omitted (`null`, `MAPE_OMITTED_ZERO_NEAR_ZERO_UNSTABLE`)** because zero/near-zero speeds in rural villages make percentage errors undefined or explosive.
- **Proportion Uncertainty (`computeWilsonCI`):** Wilson score 95% CI — numerically stable near `0` and `1` and safe at small pilot counts.
- **Paired Non-Parametric Comparison (`computePairedComparison`):** Compares two models on identical held-out samples using paired absolute error differences, **Wilcoxon signed-rank normal approximation (`z`, two-sided `p`)**, exact win/loss/tie sign counts, **paired Cohen's `d_z` effect size**, and cluster-aware paired bootstrap 95% CI.
- **One-to-One Hazard Encounter Matching (`matchHazardsOneToOne`):** Greedy nearest-distance bipartite assignment within configurable `75 m` spatial tolerance so duplicate detections near one real hazard count as `1 TP + 1 FP (duplicateAlertCount++)`, never `2 TP`.
- **Inter-Reviewer Agreement (`computeCohensKappa`):** Observed agreement `p_0`, chance agreement `p_e`, Cohen's `κ`, and Landis–Koch interpretation band.
- **Sample-Size & Cluster Power Planning (`computeSampleSizePlan`):** Applies design effect $\text{DEFF} = 1 + (m - 1)\rho$ (default ICC $\rho = 0.25$, cluster size $m = 4 \Rightarrow \text{DEFF} = 1.75$) instead of arbitrary universal minimums like `n = 10`.

## 2. Anti-Leakage & Evaluation Status Governance
- **Grouped Holdouts:** GPS observations from the same journey are never split across train and test sets (`GROUPED_JOURNEY_HOLDOUT`).
- **Circularity Prevention:** Records with `usedAsModelInput === true` are excluded from independent evaluation.
- **Explicit Status Taxonomy:** `NOT_EVALUATED`, `INSUFFICIENT_INDEPENDENT_SAMPLES`, `REQUIRES_FIELD_OBSERVATIONS`, `PILOT_EVIDENCE_ONLY`, `EVALUATED_WITH_LIMITATIONS`, `INDEPENDENTLY_EVALUATED`.
- **No Fake Composite Accuracy:** SpeedTwin explicitly refuses to average unrelated metrics across the 5 PS1 domains into a single misleading "overall accuracy %".
