# SpeedTwin V11 — Phase 6: Counterfactual Effectiveness Evaluation Methodology

## 1. Why Simple Before-and-After Comparisons Are Insufficient

In rural highway safety analysis, attributing raw post-intervention speed or crash changes ($\bar{Y}_{\text{post}} - \bar{Y}_{\text{pre}}$) solely to an engineering treatment suffers from three classic threats to internal validity (Hauer, 1997; FHWA, 2010):

1. **Secular & Seasonal Traffic Shifts:** Monsoon rainfall, harvest freight cycles, fuel price shifts, or academic holidays alter operating speeds across an entire corridor simultaneously.
2. **Regression-to-the-Mean (RTM):** Segments selected for intervention precisely because they exhibited an unusually high short-term risk or crash spike naturally regress toward their long-run mean even without intervention.
3. **Co-Intervention Confounding:** Nearby roadworks or temporary police checkposts distort post-period speeds independently of the evaluated treatment.

SpeedTwin V11 Phase 6 (`server/src/services/v11/phase6/counterfactualEvaluationService.js`) implements **five tiered evaluation methods (Methods A–E)** and automatically selects the strongest defensible method supported by the available data.

---

## 2. Outcome Polarity & Direction Classification

Every safety indicator is registered with an explicit physical polarity (`OUTCOME_POLARITY`):

- **`LOWER_IS_BETTER`**: `meanOperatingSpeedKmh`, `p85OperatingSpeedKmh`, `speedVariance`, `historicalCrashCount` (negative $\Delta < -0.5$ with 95% CI excluding $0$ = `APPARENT_IMPROVEMENT`; positive $\Delta > +0.5$ = `ADVERSE_OUTCOME`).
- **`HIGHER_IS_BETTER`**: `verifiedSpeedCompliancePct`, `signCorrectionRatePct`, `lightingAvailabilityPct`, `measuredSightDistanceM` (positive $\Delta > +0.5$ with 95% CI excluding $0$ = `APPARENT_IMPROVEMENT`; negative $\Delta < -0.5$ = `ADVERSE_OUTCOME`).
- **Uncertainty Honesty:** Whenever the 95% confidence interval $[\text{CI}_{\text{low}}, \text{CI}_{\text{high}}]$ spans $0$ ($\text{CI}_{\text{low}} \le 0 \le \text{CI}_{\text{high}}$), `classifyOutcomeDirection()` labels the result `INCONCLUSIVE_BENEFICIAL_LEANING` or `INCONCLUSIVE_ADVERSE_LEANING` and sets `isBeneficial: false`.

---

## 3. Mathematical Formulation of Methods A–E

### Method A — Simple Before-and-After Comparison (`DESCRIPTIVE_ONLY_NOT_CAUSAL`)
Used only as a descriptive baseline or fallback when neither matched control data nor $6+6$ time-series periods exist:

$$\Delta_A = \bar{Y}_{T,\text{post}} - \bar{Y}_{T,\text{pre}}, \qquad \text{SE}(\Delta_A) = \sqrt{\frac{s^2_{T,\text{pre}}}{n_{\text{pre}}} + \frac{s^2_{T,\text{post}}}{n_{\text{post}}}}$$

$$\text{CI}_{95\%}(\Delta_A) = \Delta_A \pm 1.96\,\text{SE}(\Delta_A)$$

- **Zero-Denominator Safety:** Relative percentage change $100 \times \Delta_A / |\bar{Y}_{T,\text{pre}}|$ is computed only when $|\bar{Y}_{T,\text{pre}}| > 10^{-9}$; otherwise `relativeDifferencePct: null` with `ZERO_DENOMINATOR_RELATIVE_CHANGE_UNDEFINED`.

---

### Method B — Pre-Intervention Covariate Control Matching
`findMatchedControlSegments()` pairs a treated segment $T$ against untreated candidate segments $C$ (explicitly excluding segments with active physical Phase 6 interventions) using **pre-intervention covariates only** (`postOutcomeUsedForSelection: false`):

$$D(T, C) = 0.18\,\mathbb{I}(\text{class}_T \ne \text{class}_C) + 0.16\,\mathbb{I}(\text{ctx}_T \ne \text{ctx}_C) + 0.14\min\!\left(1,\frac{|\kappa_T-\kappa_C|}{30}\right) + 0.08\min\!\left(1,\frac{|L_T-L_C|}{2}\right) + 0.10\min\!\left(1,\frac{|B_T-B_C|}{15}\right) + 0.10\min\!\left(1,\frac{|J_T-J_C|}{3}\right) + 0.08|\text{Sch}_T-\text{Sch}_C| + 0.08\min\!\left(1,\frac{|V_{0,T}-V_{0,C}|}{25}\right) + 0.08\min\!\left(1,\frac{|R_{0,T}-R_{0,C}|}{35}\right)$$

- $D \le 0.20$: `GOOD_BALANCE`
- $0.20 < D \le 0.55$: `ACCEPTABLE_BALANCE`
- $D > 0.55$: `POOR_BALANCE_REJECTED` (`matched: false`, preventing biased DiD comparisons against dissimilar roads).

---

### Method C — Difference-in-Differences (DiD) with Matched Untreated Control
Selected automatically whenever pre and post sample arrays ($n \ge 2$) exist for both the treated segment $T$ and matched untreated control $C$:

$$\hat{\tau}_{\text{DiD}} = \left(\bar{Y}_{T,\text{post}} - \bar{Y}_{T,\text{pre}}\right) - \left(\bar{Y}_{C,\text{post}} - \bar{Y}_{C,\text{pre}}\right)$$

$$\text{SE}(\hat{\tau}_{\text{DiD}}) = \sqrt{\frac{s^2_{T,\text{pre}}}{n_{T,\text{pre}}} + \frac{s^2_{T,\text{post}}}{n_{T,\text{post}}} + \frac{s^2_{C,\text{pre}}}{n_{C,\text{pre}}} + \frac{s^2_{C,\text{post}}}{n_{C,\text{post}}}}$$

Both analytical normal-approximation 95% CIs and non-parametric seeded bootstrap 95% CIs (`computeDifferenceInDifferences` in `statisticalEvaluationService.js`) are computed.

#### Worked Numerical Example (Secular Trend Isolation — Experiment B)
- Suppose monsoon weather lowers speeds corridor-wide by $-4.0\text{ km/h}$ even with **zero true intervention effect**:
  - Treated segment: $\bar{Y}_{T,\text{pre}} = 65.0\text{ km/h} \rightarrow \bar{Y}_{T,\text{post}} = 60.0\text{ km/h}$ ($\Delta_T = -5.0\text{ km/h}$).
  - Matched untreated control: $\bar{Y}_{C,\text{pre}} = 64.0\text{ km/h} \rightarrow \bar{Y}_{C,\text{post}} = 59.0\text{ km/h}$ ($\Delta_C = -5.0\text{ km/h}$).
- **Method A (Naive Before-After)** falsely reports $-5.0\text{ km/h}$ improvement.
- **Method C (DiD)** computes $\hat{\tau}_{\text{DiD}} = (-5.0) - (-5.0) = 0.0\text{ km/h}$ (`NO_CLEAR_CHANGE`), completely eliminating secular-trend confounding.

---

### Method D — Interrupted Time Series (Segmented OLS Regression)
Selected when matched control observations are unavailable, provided at least $n_{\text{pre}} \ge 6$ and $n_{\text{post}} \ge 6$ ordered longitudinal periods exist:

$$Y_t = \beta_0 + \beta_1 t + \beta_2 D_t + \beta_3 (t - T_{\text{pre}}) D_t + \varepsilon_t, \qquad t = 1,\dots,n$$

where $D_t = \mathbb{I}(t > T_{\text{pre}})$, $\beta_1$ is the pre-intervention secular slope, $\beta_2$ is the **immediate level change** at intervention, and $\beta_3$ is the post-intervention slope change. Solved via 4×4 pivoted Gaussian elimination with a lag-1 residual autocorrelation check:

$$\hat{\rho}_1 = \frac{\sum_{t=2}^{n} \hat{\varepsilon}_t \hat{\varepsilon}_{t-1}}{\sum_{t=1}^{n} \hat{\varepsilon}_t^2}$$

If $|\hat{\rho}_1| > 0.35$, `HIGH_SERIAL_AUTOCORRELATION_DETECTED_OLS_SE_UNDERSTATED` is flagged.

---

### Method E — Crash Outcome Evaluation (Empirical Bayes Availability Guard)
Under the Highway Safety Manual (AASHTO HSM, 2010; Hauer, 1997), Empirical Bayes (EB) crash evaluation requires:
1. A locally calibrated **Safety Performance Function (SPF)** predicting expected crashes $\hat{\mu}_{\text{SPF}}$ from AADT and segment length,
2. An overdispersion parameter $k$, and
3. Multi-year (3–5 years pre and post) exposure-linked official crash records.

Because no locally calibrated rural Tamil Nadu SPF or multi-year segment AADT time series is bundled in NH-332/SH-58 open data, `evaluateMethodECrashOutcome()` explicitly returns `EMPIRICAL_BAYES_UNAVAILABLE` rather than fabricating pseudo-EB crash reductions.

---

## 4. Authoritative References
1. Hauer, E. (1997). *Observational Before-After Studies in Road Safety: Estimating the Effect of Highway and Traffic Engineering Measures on Road Safety*. Pergamon / Elsevier.
2. AASHTO (2010). *Highway Safety Manual (HSM)*, 1st Edition, Part C & Appendix A (Empirical Bayes Methodology).
3. FHWA (2010). *A Guide to Developing Quality Crash Modification Factors* (FHWA-SA-10-032).
4. Bernal, J. L., Cummins, S., & Gasparrini, A. (2017). Interrupted time series regression for the evaluation of public health interventions: a tutorial. *International Journal of Epidemiology*, 46(1), 348–355.
5. Indian Roads Congress: *IRC:99-2018* (Traffic Calming Measures), *IRC:67-2022* (Road Signs), *IRC:35-2015* (Road Markings), *IRC:SP:88-2019* (Road Safety Audit Manual).
