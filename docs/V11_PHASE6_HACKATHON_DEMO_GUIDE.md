# SpeedTwin V11 — Phase 6: IIT Madras Road Safety Hackathon Demonstration Guide

## 1. Concise 30–45 Second Live Judge Demonstration Flow

Use this tight, high-impact walkthrough at `/intervention-learning` during the Track 1 pitch:

1. **0–10s — Show Honest Baseline & Context-Aware Screening (Tab 1):**
   - Point to the **Empirical Honesty Bar** (`Real Implemented Interventions: 0`, `Model: speedtwin-v11.6.0-baseline`).
   - Select an **NH-332 Koliyanur–Valavanur** village-approach segment and show how all 5 PS1 domains (Speed Management, Road Design, Low-Cost Enforcement, Signage, Night Visibility) are ranked with explicit IRC references and *"No verified local outcome yet"* notices.
2. **10–25s — Show Two-Person Governance & SHA-256 Baseline Freezing (Tab 1):**
   - Create a proposal as **Engineer A**, try to self-approve $\rightarrow$ show **`403 SELF_APPROVAL_PROHIBITED`** live.
   - Switch to **Independent Reviewer B**, approve, click **Freeze SHA-256 Baseline** (show cryptographic hash), and click **Evaluate DiD** $\rightarrow$ show the Recharts Treated-vs-Matched-Control bar chart and 95% confidence interval.
3. **25–40s — Show Beneficial, Inconclusive & Adverse Learning Quarantine (Tab 2):**
   - Switch to **Tab 2 (Isolated 3-Scenario Demo)** highlighting the permanent **`SIMULATED RESEARCH DEMONSTRATION — NOT REAL-WORLD INTERVENTION EVIDENCE`** banner.
   - Contrast **Scenario A** (beneficial Village Gateway DiD $-8.18\text{ km/h}$ $\rightarrow$ boosted in shadow ranking), **Scenario B** ($n=8$ sparse data $\rightarrow$ blocked as `INSUFFICIENT_EVIDENCE`), and **Scenario C** ($+5.5\text{ km/h}$ speed worsening + roadworks $\rightarrow$ flagged & **demoted**), while proving production promotion is hard-blocked (`403`).
4. **40–45s — Close on Uncertainty-Aware ₹5 Lakh District Budgeting (Tab 3):**
   - Show the 5-strategy comparison chart at `₹5,00,000`, contrasting naive Lowest-Cost vs Conservative Lower-CI Uncertainty-Aware allocation.

---

## 2. Anticipated Judge Q&A Talking Points

- **Q: "Did you actually deploy physical gateways on NH-332 and measure crash drops?"**
  - **A:** *"No — and SpeedTwin enforces strict scientific honesty about that. Zero physical highway interventions have been built yet (`realImplementedCount = 0`). Instead, we built and statistically verified the complete closed-loop counterfactual engine (Matched-Control DiD, 92% Monte Carlo 95%-CI coverage, SHA-256 frozen baselines, and conservative zero-prior Empirical-Bayes shrinkage) so that as soon as Tamil Nadu Highways or a district pilot deploys a countermeasure, SpeedTwin evaluates whether operating speeds actually fell relative to an untreated matched control segment."*
- **Q: "What happens if an intervention makes speeds worse or data is noisy?"**
  - **A:** *"Three safeguards trigger automatically: (1) fewer than 20 independent post-observations or <14 days is blocked as `INSUFFICIENT_EVIDENCE`; (2) active roadworks or season mismatches flag `CONFOUNDING_DETECTED` / `NON_COMPARABLE_PERIODS`; and (3) verified adverse outcomes receive negative evidence adjustments that **demote** the treatment on comparable segments while keeping every model update behind two-person human review and one-click rollback."*
