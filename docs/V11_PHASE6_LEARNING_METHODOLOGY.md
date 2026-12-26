# SpeedTwin V11 — Phase 6: Transparent Small-Sample Self-Learning & Recommendation Ranking Methodology

## 1. Design Philosophy: Why Deep Black-Box RL Is Inappropriate Here

Rural highway interventions accumulate empirical field outcomes slowly (tens of verified sites per district per year, not millions of episodes). Training an opaque neural network or unconstrained reinforcement-learning policy on 1–5 noisy road interventions causes catastrophic overfitting, hallucinated efficacy, and unsafe engineering rankings.

SpeedTwin V11 Phase 6 (`server/src/services/v11/phase6/selfLearningAndGovernanceService.js`) implements a **transparent, uncertainty-penalised Empirical-Bayes shrinkage estimator** anchored to a **conservative zero-effect prior**, coupled with **13 mandatory eligibility gates** and **two-person human supervision**.

---

## 2. The 13 Learning Eligibility & Safety Gates

Before any evaluated intervention case $i$ can enter a candidate shadow model (`evaluateLearningEligibility()`), it is audited against all 11+2 structural checks:

1. `NON_SIMULATED_ORIGIN`: `isSimulatedDemo === false` (simulated cases are permanently blocked from production learning).
2. `IMPLEMENTATION_VERIFIED`: `implementationEvidence.verified === true` and lifecycle state $\ge$ `IMPLEMENTATION_VERIFIED`.
3. `FROZEN_BASELINE_INTEGRITY`: Active frozen baseline exists and passes SHA-256 checksum recomputation (`verifyBaselineIntegrity`).
4. `VALID_POST_OBSERVATIONS`: At least one non-simulated post-intervention monitoring batch exists.
5. `SUFFICIENT_SAMPLE_AND_DURATION`: $N_{\text{post}} \ge 20$ independent samples and $D_{\text{post}} \ge 14$ days.
6. `COMPARABLE_PERIODS`: `monitoringStatus !== 'NON_COMPARABLE_PERIODS'`.
7. `NO_UNRESOLVED_CONFOUNDING`: `monitoringStatus !== 'CONFOUNDING_DETECTED'`.
8. `COMPUTED_EMPIRICAL_EFFECT`: Counterfactual `primaryEffectEstimate` is finite (never circular model output).
9. `INDEPENDENT_REVIEWER_NO_SELF_APPROVAL`: `reviewerIdentity !== createdBy`.
10. `NO_DUPLICATE_LEARNING`: Case has not already been consumed in an approved model (`usedInModelVersions`).
11. `CONTEXT_COMPLETE`: `domain`, `interventionTypeId`, `roadContext`, and `roadCategory` are populated.
12. `NON_INCONCLUSIVE_SIGNAL`: Outcome direction is not `NO_CLEAR_CHANGE` or CI-crossing-zero inconclusive (note: statistically clear **adverse** outcomes pass into shadow review so the model learns to **demote** harmful treatments!).

Each case is assigned one of 7 explicit eligibility states: `NOT_ELIGIBLE`, `INSUFFICIENT_EVIDENCE`, `REQUIRES_REVIEW`, `ELIGIBLE_FOR_SHADOW_LEARNING`, `APPROVED_FOR_LEARNING`, `REJECTED`, or `REVOKED`.

---

## 3. Evidence-Weighted Pooling & Conservative Zero-Prior Shrinkage

Eligible outcomes are grouped into compatible unit-consistent buckets $k = (\text{interventionTypeId}, \text{roadContext}, \text{metricKey})$ — never averaging incompatible physical units (e.g., km/h speeds are never pooled directly with % sign correction rates).

### Step 1 — Study-Design & Precision Weighting
For site $i$ in bucket $k$ with counterfactual effect $\hat{\tau}_i$, standard error $\text{SE}_i = (\text{CI}_{\text{high},i} - \text{CI}_{\text{low},i}) / 3.92$, and post sample count $N_{\text{post},i}$:

$$w_i^{\text{raw}} = d_i \cdot \min\!\left(3.0, \sqrt{\frac{N_{\text{post},i}}{25}}\right) \cdot \frac{1}{\text{SE}_i^2 + 1}$$

where the study-design credibility factor $d_i$ rewards stronger causal identification:
- $d_i = 1.0$ for `METHOD_C_DIFFERENCE_IN_DIFFERENCES` (Matched Untreated Control DiD)
- $d_i = 0.8$ for `METHOD_D_INTERRUPTED_TIME_SERIES` (6+6 Segmented ITS)
- $d_i = 0.5$ for `METHOD_A_SIMPLE_BEFORE_AFTER` (Descriptive Before-After)

### Step 2 — Single-Site Dominance Cap (50% Maximum Share)
When $M \ge 2$ sites exist in bucket $k$ with total raw weight $W_{\text{raw}} = \sum_{j=1}^{M} w_j^{\text{raw}}$:

$$w_i = \min\!\left(w_i^{\text{raw}}, \; 0.50 \, W_{\text{raw}}\right), \qquad W = \sum_{i=1}^{M} w_i$$

This prevents a single high-sample site from drowning out multi-site heterogeneity.

### Step 3 — Weighted Raw Mean & Conservative Shrinkage to Zero Prior
With zero-effect prior $\theta_0 = 0.0$ and prior pseudo-weight $w_0 = 2.0$ (`PHASE6_LEARNING_CONFIG.priorShrinkageWeight`):

$$\bar{\tau}_{\text{raw}} = \frac{\sum_{i=1}^{M} w_i \hat{\tau}_i}{W}, \qquad \lambda = \frac{W}{W + w_0}, \qquad \hat{\tau}_{\text{shrunk}} = \lambda \, \bar{\tau}_{\text{raw}}$$

- **Worked Numerical Example (Experiment K):**
  - Suppose 1 single site observes a large raw DiD speed drop $\bar{\tau}_{\text{raw}} = -10.193\text{ km/h}$ with precision weight $W = 0.752$ and conservative zero-prior weight $w_0 = 2.0$.
  - Shrinkage factor: $\lambda = \frac{0.752}{0.752 + 2.0} = 0.273$.
  - Shrunk estimate: $\hat{\tau}_{\text{shrunk}} = 0.273 \times (-10.193) = -2.787\text{ km/h}$.
  - As independent verified sites accumulate ($W \gg w_0$), $\lambda \rightarrow 1$ and the posterior smoothly converges to the empirical multi-site mean!

### Step 4 — Between-Site Heterogeneity & Conflict Detection
Total standard error incorporates both within-bucket precision and between-site variance $s^2_{\text{between}}$:

$$\text{SE}_{\text{total}} = \sqrt{\frac{1}{W + w_0} + \frac{s^2_{\text{between}}}{M}}, \qquad \text{CI}_{95\%} = \hat{\tau}_{\text{shrunk}} \pm 1.96\,\text{SE}_{\text{total}}$$

If sites within bucket $k$ have opposing non-trivial signs ($\hat{\tau}_a < -0.5$ and $\hat{\tau}_b > +0.5$), `conflictingEvidenceDetected: true` is raised and any positive ranking boost is discounted by $0.4\times$.

---

## 4. Context-Aware Recommendation Adjustment & Safety Invariants

In `rankSegmentInterventionsWithLearning()`:

1. **Signed Beneficial Magnitude:**
   $$B_k = \begin{cases} -\hat{\tau}_{\text{shrunk}} & \text{if polarity is LOWER\_IS\_BETTER} \\ +\hat{\tau}_{\text{shrunk}} & \text{if polarity is HIGHER\_IS\_BETTER} \end{cases}$$
2. **Context Transfer Discount ($c_{\text{transfer}}$):**
   - Exact road-context match (`prior.roadContext === segment.primaryContext`): $c_{\text{transfer}} = 1.0$
   - Cross-context transfer (e.g., village entrance evidence transferred to rural curve): $c_{\text{transfer}} = 0.6$ (verified in **Experiment J**: $+6.69\text{ pts}$ same-context vs $+4.01\text{ pts}$ cross-context).
3. **Bounded Score Adjustment & Adverse Demotion:**
   $$\Delta S = \text{clamp}\!\left(2.4 \cdot B_k \cdot c_{\text{transfer}} \cdot c_{\text{conflict}}, \; -30, \; +25\right)$$
   - When an intervention causes an **adverse outcome** ($B_k < 0$, e.g., $+6\text{ km/h}$ speed increase in **Experiment F**), $\Delta S < 0$ (`-4.38 pts`) **demotes** the treatment down the ranking and attaches an explicit `DEMOTED` warning.
4. **Non-Negotiable Safety Invariants:**
   - When no verified local prior exists, $\Delta S = 0$ and the mandatory notice is emitted: *"No independently verified local effectiveness evidence is currently available. This recommendation is based on engineering screening and requires professional review."*
   - Learned rankings **never** alter verified statutory posted speed limits (`legalSpeedLimitUnchangedGuarantee: true`) or bypass `requiresQualifiedEngineeringReview`.
