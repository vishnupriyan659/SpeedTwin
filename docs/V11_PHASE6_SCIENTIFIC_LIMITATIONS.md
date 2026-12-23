# SpeedTwin V11 — Phase 6: Scientific, Statistical & Engineering Limitations

SpeedTwin V11 Phase 6 adheres to strict transportation-safety transparency. Every capability is bounded by the following documented limitations:

## 1. Zero Physical Highway Interventions Implemented to Date
- As of Phase 6 completion, **0 physical engineering interventions** have been constructed on NH-332 or SH-58, **0 genuine field post-intervention datasets** exist, and **0 production learning candidates** have been promoted (`activeProductionVersion = speedtwin-v11.6.0-baseline`).
- All 3 hackathon demo scenarios (`GET /api/v11/digital-twin/demo`) and all 12 benchmark experiments (`datasets/demo/v11_phase6_scientific_experiments.json`) are explicitly labelled synthetic/simulated verifications of mathematical and governance correctness.

## 2. Quasi-Experimental Counterfactual Assumptions
- **Parallel Trends Assumption (Difference-in-Differences):** Method C assumes that, absent the intervention, the treated segment and its pre-covariate matched untreated control segment would have followed parallel operating-speed trends. Unobserved localised shocks (e.g., a new commercial complex opening only on the control segment) can violate parallel trends.
- **Small Cluster Counts:** With $M < 3$ independent treated sites, site-clustered causal standard errors have low degrees of freedom; Phase 6 attaches an explicit `clusteredCausalInferenceWarning` whenever `independentSiteCount < 3`.
- **Autocorrelation in Interrupted Time Series:** Method D uses 4-parameter segmented OLS regression and computes the lag-1 residual autocorrelation $\hat{\rho}_1$, issuing `HIGH_SERIAL_AUTOCORRELATION_DETECTED_OLS_SE_UNDERSTATED` when $|\hat{\rho}_1| > 0.35$ rather than fitting full Newey-West / Prais-Winsten GLS covariance matrices.

## 3. Unavailability of Empirical Bayes (EB) Crash Evaluation
- True Highway Safety Manual (AASHTO HSM) Empirical Bayes crash evaluation (Method E) requires locally calibrated Tamil Nadu rural **Safety Performance Functions (SPFs)**, negative-binomial overdispersion parameters, and 3–5 years of segment-level AADT and official police FIR/iRAD crash counts. Because these authoritative exposure-linked datasets are not publicly downloadable at 100 m segment resolution, Method E explicitly returns `EMPIRICAL_BAYES_UNAVAILABLE`.

## 4. Surrogate Safety Indicators vs. Fatal Crash Outcomes
- Operating speed reduction ($\Delta \bar{V}$, $\Delta V_{85}$), speed compliance %, sight distance clearance, and signage correction rates are **surrogate/intermediate safety indicators**. While lower kinetic energy strongly correlates with lower crash severity (Nilsson's Power Model; WHO, 2017), SpeedTwin deliberately refuses to extrapolate surrogate indicator indices into fabricated "lives saved" or "INR crash cost savings".

## 5. Cost Estimate Provenance
- Library `estimatedCostINR` values are order-of-magnitude planning placeholders tagged `HYPOTHETICAL_DEMO`. Actual tender costs on National and State Highways depend on PWD/NHAI Schedule of Rates (SoR), soil/drainage conditions, utility shifting, and Detailed Project Reports (DPRs).

## 6. Heuristic Active Inspection Prioritisation
- `buildActiveInspectionQueuePhase6()` ranks missing-evidence segments using a transparent linear combination of screening risk, missing-attribute fraction, uncertainty spread, and `VERIFY_FIRST` decision sensitivity. It is explicitly documented as a **heuristic information-gain index**, not a closed-form Bayesian Expected Value of Sample Information (EVSI).

## 7. Mandatory Qualified Civil & Traffic Engineering Authority
- SpeedTwin is a research decision-support prototype. No recommendation, What-If scenario, or learned ranking replaces an IRC:SP:88 Road Safety Audit, statutory Gazette speed-limit notification, or licensed highway engineer sign-off.
