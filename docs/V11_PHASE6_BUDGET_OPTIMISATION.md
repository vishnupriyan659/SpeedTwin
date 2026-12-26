# SpeedTwin V11 — Phase 6: 5-Strategy Uncertainty-Aware Corridor Budget Optimisation & Classified What-If Simulator

## 1. Engineering Problem Statement

District highway engineers and road safety cells operate under tight maintenance and blackspot remediation budgets (e.g., ₹50,000 minor signage upkeep up to ₹10,00,000+ multi-segment corridor upgrades). Selecting treatments solely by lowest cost ignores risk severity; selecting solely by highest risk exhausts the budget on a single capital-heavy item; and selecting by point-estimate benefit ignores **empirical uncertainty** between verified and unverified treatments.

Implemented in `optimisePhase6CorridorBudget()` (`server/src/services/v11/phase6/selfLearningAndGovernanceService.js`, exposed via `POST /api/v11/digital-twin/budget/compare`).

---

## 2. The Five Compared Allocation Strategies

Across supported demonstration tiers (`₹50,000`, `₹1,00,000`, `₹5,00,000`, `₹10,00,000`, or any custom non-negative INR budget), SpeedTwin compares:

1. **`1_LOWEST_COST_FIRST`**: Ranks eligible segment-treatment candidates by ascending `estimatedCostINR` to maximise raw intervention count.
2. **`2_HIGHEST_SCREENING_RISK_FIRST`**: Allocates sequentially to segments with the highest `safetyPriorityScore` first, breaking ties by baseline screening benefit.
3. **`3_EXISTING_MCKP_OPTIMISATION`**: Invokes the existing Multiple-Choice Knapsack dynamic-programming solver (`optimiseCorridorBudget` in `budgetOptimiserService.js`) on country-pack treatments for backward-compatible benchmarking.
4. **`4_EVIDENCE_INFORMED_OPTIMISATION`**: Ranks candidates by **evidence-adjusted benefit-to-cost ratio** ($B_{\text{evid}} / \text{Cost}$), incorporating shrunk empirical effect adjustments from `CURRENT_APPROVED` production priors.
5. **`5_CONSERVATIVE_UNCERTAINTY_AWARE_OPTIMISATION`**: Optimises using a **lower-confidence / uncertainty-penalised benefit index** ($B_{\text{low}} / \text{Cost}$):
   $$B_{\text{low}} = B_{\text{evid}} \times h_{\text{uncertainty}}$$
   where the uncertainty haircut $h_{\text{uncertainty}}$ is:
   - $0.80$ when backed by consistent verified local empirical evidence,
   - $0.60$ when unverified by local empirical outcomes (`supportingEvidence == null`),
   - $0.55$ when multi-site evidence exhibits sign conflict (`conflictingEvidenceDetected: true`).

---

## 3. Overlap Damping & Non-Double-Counting Rules

- **Per-Segment Cap:** At most **2 complementary treatments** may be allocated to a single road segment (`MAX_2_INTERVENTIONS_PER_SEGMENT`); any third candidate on the same segment is explicitly logged as excluded.
- **Diminishing-Returns Overlap Damping:** When a second treatment is placed on an already-treated segment, its incremental benefit index is damped by $0.65\times$ so co-located treatments never double-count 100% of segment risk reduction.
- **Strict Budget Feasibility & Input Validation:** Negative budgets (`budgetINR < 0`) are rejected with HTTP `400`; `budgetINR = 0` produces `0` allocations and `₹0` spend.
- **Zero Fabricated Lives-Saved Claims:** Every response carries `noFabricatedLivesSavedNotice`, reporting relative measurable screening/indicator indices (`expectedMeasurableIndex`, `conservativeLowerBoundIndex`) rather than unvalidated monetary crash savings or lives-saved counts.

---

## 4. Classified Engineering What-If Scenario Simulator

`POST /api/v11/digital-twin/scenarios/simulate` (`runPhase6WhatIfScenario()`) allows engineers to bundle any subset of the 19 PS1 library treatments on a target segment while enforcing honest epistemic classification:

- **`HYPOTHETICAL_SCENARIO`**: Emitted whenever zero approved non-simulated empirical priors match the selected treatments. Returns qualitative engineering mechanisms, IRC constraints, contraindications, and `HYPOTHETICAL_DEMO` cost totals without inventing numerical speed or crash reduction percentages.
- **`EMPIRICALLY_INFORMED_ESTIMATE`**: Emitted only when `CURRENT_APPROVED` production priors exist for the selected treatment(s), returning `shrunkEffectEstimate`, `effectCi95`, and `independentSiteCount`.
