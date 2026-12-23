# SpeedTwin V11 — Phase 6: Closed-Loop Intervention & Self-Learning Digital Twin Architecture

## 1. Architectural Purpose

SpeedTwin V11 Phase 6 elevates rural road safety decision-support from static screening to a **human-supervised, closed-loop self-learning digital twin** for **Track 1 — Safer Speeds on Rural Roads and Highways** (NH-332 Koliyanur–Valavanur and SH-58 Chengalpattu–Thirukazhukundram).

Unlike conventional dashboards that display unverified recommendations indefinitely, Phase 6 links:

1. **Pre-intervention empirical baseline freezing** (immutable SHA-256 checksummed snapshots).
2. **Physical implementation verification** (two-person engineering governance).
3. **Post-intervention comparability & confounding checks** (season, weather, nearby roadworks, enforcement changes).
4. **Counterfactual effectiveness evaluation** (Matched Untreated Control + Difference-in-Differences, Interrupted Time Series, or Descriptive Before-After).
5. **13-Check Learning Eligibility & Safety Gates** (blocking simulated, unverified, sparse, self-approved, tampered, or duplicate records).
6. **Conservative Empirical-Bayes Zero-Prior Shrinkage** and **Human-Supervised Shadow Evaluation, Promotion, and Rollback**.

---

## 2. End-to-End Closed-Loop Dataflow

```mermaid
flowchart TD
  A["1. Rural Segment Screening (NH-332 / SH-58)"] --> B["2. Intervention Proposal (19-Item 5-Domain PS1 Library)"]
  B --> C["3. Engineering Review & Independent Approval (No Self-Approval)"]
  C --> D["4. Immutable SHA-256 Pre-Intervention Baseline Freeze (Versioned)"]
  D --> E["5. Physical Implementation & Independent Field Verification"]
  E --> F["6. Post-Intervention Monitoring & Confounding Audit"]
  F --> G["7. Pre-Covariate Matched Control & Counterfactual Evaluation (Methods A-E)"]
  G --> H{"8. 13-Gate Learning Eligibility"}
  H -- "Failed / Sparse / Simulated" --> I["Quarantined (NOT_ELIGIBLE / INSUFFICIENT_EVIDENCE)"]
  H -- "Eligible" --> J["9. Candidate Shadow Model (Zero-Prior Empirical-Bayes Shrinkage)"]
  J --> K["10. Side-by-Side Shadow Ranking Comparison"]
  K --> L{"11. Independent Reviewer Decision"}
  L -- "Promote (Atomic 409 Guard)" --> M["12. CURRENT_APPROVED Production Priors (Reversible via Rollback)"]
  L -- "Reject / Rollback" --> N["Restore Parent Baseline & Preserve Full AuditLog"]
```

---

## 3. Closed-Loop 15-State + Branch Lifecycle FSM

Implemented in `server/src/models/v11/Phase6DigitalTwinModels.js` and enforced in `server/src/services/v11/phase6/interventionLibraryAndLifecycleService.js` (`ALLOWED_LIFECYCLE_TRANSITIONS`):

### Primary Lifecycle Sequence (15 States)
1. `RISK_IDENTIFIED`
2. `EVIDENCE_REQUIRED`
3. `INTERVENTION_RECOMMENDED`
4. `UNDER_ENGINEERING_REVIEW`
5. `APPROVED` *(requires independent reviewer != creator)*
6. `BASELINE_FROZEN` *(requires valid SHA-256 frozen baseline snapshot)*
7. `IMPLEMENTATION_IN_PROGRESS`
8. `IMPLEMENTED` *(records `actualImplementationDate` and optional `actualCostINR`)*
9. `IMPLEMENTATION_VERIFIED` *(requires independent reviewer; blocked from setting `verified: true` on simulated demos)*
10. `POST_INTERVENTION_MONITORING`
11. `EFFECTIVENESS_EVALUATED`
12. `LEARNING_CANDIDATE_CREATED`
13. `INDEPENDENT_REVIEW`
14. `LEARNING_APPROVED` *(requires independent reviewer)*
15. `ARCHIVED`

### Exception & Governance Branch States (5 States)
- `REJECTED`
- `CANCELLED`
- `INSUFFICIENT_EVIDENCE`
- `MONITORING_EXTENDED`
- `ROLLBACK_REQUIRED`

**Stage-Skipping Prevention:** Attempting to jump directly from `INTERVENTION_RECOMMENDED` to `APPROVED` or `IMPLEMENTED` throws HTTP `400 INVALID_LIFECYCLE_TRANSITION`.

---

## 4. Strict Separation of Production vs. Simulated Demo Data

| Property | Real Field Intervention (`isSimulatedDemo: false`) | Hackathon Demo (`isSimulatedDemo: true`) |
|---|---|---|
| Stored in `Phase6InterventionCase` | Yes | Isolated or ephemeral (`GET /api/v11/digital-twin/demo` writes 0 DB documents) |
| Physical `implementationEvidence.verified` | `true` after independent inspection | Permanently `false` |
| Production Learning Gate (`NON_SIMULATED_ORIGIN`) | Evaluated against 13 checks | Permanently `NOT_ELIGIBLE` |
| Production Model Promotion (`POST /promote`) | Permitted after shadow eval + independent reviewer | Blocked with HTTP `403 SIMULATED_MODEL_PROMOTION_BLOCKED` |
| UI Presentation | Standard empirical provenance badge | Permanent `SIMULATED RESEARCH DEMONSTRATION — NOT REAL-WORLD INTERVENTION EVIDENCE` banner |

---

## 5. Module Directory Structure

- **Mongoose Schemas:** `server/src/models/v11/Phase6DigitalTwinModels.js` (`Phase6InterventionCase`, `Phase6ModelVersion`)
- **Library, FSM & Baseline Freezer:** `server/src/services/v11/phase6/interventionLibraryAndLifecycleService.js`
- **Monitoring Comparability & Counterfactual Methods A–E:** `server/src/services/v11/phase6/counterfactualEvaluationService.js`
- **13-Check Eligibility, Shrinkage Learning, Ranking, 5-Strategy Budget, Governance, Drift, Inspection & Demo:** `server/src/services/v11/phase6/selfLearningAndGovernanceService.js`
- **12 Reproducible Statistical Experiments (A–L):** `server/src/services/v11/phase6/phase6ExperimentsService.js`
- **Express Controller & Routes:** `server/src/controllers/v11Phase6Controller.js`, `server/src/routes/index.js` (`/api/v11/digital-twin/*`)
- **Isolated Research UI Workspace:** `new-frontend/src/intervention-learning/` (lazy-loaded at `/intervention-learning` with zero edits to teammate's visual components)
