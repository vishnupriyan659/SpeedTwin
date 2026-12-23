# SpeedTwin V11 — Phase 6: Self-Learning Digital Twin REST API Contract

All 21 Phase 6 endpoints are mounted under `/api/v11/digital-twin/*` in `server/src/routes/index.js` and typed in `new-frontend/src/services/apiContracts.ts` (`API_ENDPOINTS.digitalTwinPhase6`). Total registered backend endpoints: **215**.

## 1. Authentication & Governance Headers

- **Production (`NODE_ENV=production`):** Write/governance endpoints protected by `requireReviewerRole` require `Authorization: Bearer <JWT>` belonging to an `engineer` or `admin` user (`viewer` receives HTTP `403`; missing/invalid token receives HTTP `401`).
- **Local Development / Isolated Automated Testing:** Supports `Authorization: Bearer <JWT>` (recommended) or fallback `x-speedtwin-role: engineer | admin` + `x-speedtwin-actor: <Unique Reviewer Identity>` (`x-speedtwin-role: viewer` receives HTTP `403`).
- **Two-Person Governance Rule:** Approval (`APPROVED`, `IMPLEMENTATION_VERIFIED`, `LEARNING_APPROVED`) and model promotion (`/models/:modelId/promote`) reject requests when the actor identity matches `createdBy` / `ownerUserId` with HTTP `403 SELF_APPROVAL_PROHIBITED`.

---

## 2. Complete Endpoint Reference (21 Endpoints)

| # | Method | Endpoint | Auth Guard | Purpose |
|---:|---|---|---|---|
| 1 | `GET` | `/api/v11/digital-twin/library` | Public Read | Returns the 19-treatment, 5-domain PS1 Intervention Knowledge Library (`?domain=&hazardType=`). |
| 2 | `GET` | `/api/v11/digital-twin/interventions` | Public Read | Paginated list of `Phase6InterventionCase` records (`?corridorId=&includeSimulated=false&status=&domain=&segmentCode=`) + `empiricalSummary`. |
| 3 | `POST` | `/api/v11/digital-twin/interventions` | `requireReviewerRole` | Creates a closed-loop intervention proposal (`segmentCode`, `interventionTypeId`, `identifiedProblem`). Returns `201`. |
| 4 | `POST` | `/api/v11/digital-twin/interventions/:interventionId/freeze-baseline` | `requireReviewerRole` | Freezes immutable SHA-256 baseline snapshot. Requires `correctionReason >= 8 chars` to append `v2+` (`400 IMMUTABLE_BASELINE_GUARD` otherwise). |
| 5 | `POST` | `/api/v11/digital-twin/interventions/:interventionId/monitoring` | `requireReviewerRole` | Appends post-intervention observation batch & computes 7-state `monitoringStatus` + confounding checks. Returns `201`. |
| 6 | `GET` | `/api/v11/digital-twin/interventions/:interventionId/control-match` | Public Read | Selects matched untreated control segment(s) using **pre-intervention covariates only**. |
| 7 | `POST` | `/api/v11/digital-twin/interventions/:interventionId/evaluate` | `requireReviewerRole` | Verifies SHA-256 baseline (`409` if tampered), runs Counterfactual Methods A/C/D/E, and evaluates 13-gate `learningEligibility`. |
| 8 | `POST` | `/api/v11/digital-twin/interventions/:interventionId/transition` | `requireReviewerRole` | Executes strict 15-state+branch FSM transition (`400` on stage-skipping, `403` on self-approval). |
| 9 | `GET` | `/api/v11/digital-twin/recommendations/:segmentCode` | Public Read | Context-aware evidence-informed intervention ranking (`originalRank`, `evidenceAdjustedRank`, `explanation`, legal speed immunity). |
| 10 | `POST` | `/api/v11/digital-twin/budget/compare` | Public Read | Compares 5 corridor budget strategies (`₹50k/₹1L/₹5L/₹10L/custom`, `400` if negative). |
| 11 | `POST` | `/api/v11/digital-twin/scenarios/simulate` | Public Read | Classified engineering What-If simulator (`HYPOTHETICAL_SCENARIO` vs `EMPIRICALLY_INFORMED_ESTIMATE`). |
| 12 | `GET` | `/api/v11/digital-twin/models` | Public Read | Lists `Phase6ModelVersion` registry, `activeProductionVersion`, and `V11_PHASE6_*` `AuditLog` entries. |
| 13 | `POST` | `/api/v11/digital-twin/models/candidates` | `requireReviewerRole` | Filters cases through 13 eligibility gates and builds a `SHADOW` candidate model using zero-prior shrinkage. |
| 14 | `POST` | `/api/v11/digital-twin/models/:modelId/shadow-evaluate` | `requireReviewerRole` | Side-by-side shadow ranking evaluation across corridor segments (`productionAffected: false`). |
| 15 | `POST` | `/api/v11/digital-twin/models/:modelId/promote` | `requireReviewerRole` | Atomic concurrency-safe (`409`) promotion to `CURRENT_APPROVED` (`403` on self-promotion or simulated model). |
| 16 | `POST` | `/api/v11/digital-twin/models/:modelId/rollback` | `requireReviewerRole` | Rolls back model, restores parent `ARCHIVED` version (or baseline), and preserves `AuditLog`. |
| 17 | `GET` | `/api/v11/digital-twin/drift` | Public Read | 6-state prediction-error drift report (`automaticWeightUpdateExecuted: false`). |
| 18 | `GET` | `/api/v11/digital-twin/inspection-priorities` | Public Read | Ranks corridor segments by heuristic missing-evidence information gain vs Highest-Risk vs Random. |
| 19 | `GET` | `/api/v11/digital-twin/demo` | Public Read | Executes isolated 3-scenario Hackathon Demo (Scenarios A/B/C) with permanent simulation banner (`productionDataModified: false`). |
| 20 | `GET` | `/api/v11/digital-twin/experiments` | Public Read | Runs all 12 reproducible statistical experiments (A–L) (`isEmpiricalFieldValidation: false`). |
| 21 | `GET` | `/api/v11/digital-twin/export` | Public Read | Exports anonymised scientific report (`?format=json` or `?format=csv`) stripped of personal identifiers. |

---

## 3. Request & Response Examples

### Create Proposal (`POST /api/v11/digital-twin/interventions`)
```json
{
  "segmentCode": "NH332K-S012",
  "interventionTypeId": "P6_SPD_FEEDBACK_SIGN",
  "identifiedProblem": "High approach speeds entering rural village frontage"
}
```

### Freeze Baseline (`POST /api/v11/digital-twin/interventions/:id/freeze-baseline`)
```json
{
  "independentSampleCount": 32,
  "metrics": {
    "rawSpeedSamplesKmh": [65, 64, 66, 63, 67, 65, 64, 66],
    "verifiedSpeedCompliancePct": 41
  }
}
```

### Evaluate Counterfactual Effectiveness (`POST /api/v11/digital-twin/interventions/:id/evaluate`)
```json
{
  "metricKey": "meanOperatingSpeedKmh",
  "controlPreSamples": [64, 65, 63, 66, 64, 65],
  "controlPostSamples": [63.5, 64.5, 63, 65, 64, 64.5]
}
```
