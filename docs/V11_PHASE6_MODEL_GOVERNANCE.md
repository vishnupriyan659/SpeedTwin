# SpeedTwin V11 — Phase 6: Human-Supervised Model Governance, Shadow Evaluation, Concurrency Safety, Rollback & Drift Monitoring

## 1. Zero Silent Production Self-Modification

Safety-critical highway decision-support software must **never** silently alter production recommendations or speed parameters unattended. SpeedTwin V11 Phase 6 enforces strict human-supervised model governance (`Phase6ModelVersion` in `server/src/models/v11/Phase6DigitalTwinModels.js` and `selfLearningAndGovernanceService.js`).

### 6 Explicit Model Lifecycle States
- `CURRENT_APPROVED`: The single active production prior set consulted by `/api/v11/digital-twin/recommendations/:segmentCode`, `/budget/compare`, and `/scenarios/simulate`. (Defaults to `speedtwin-v11.6.0-baseline` with zero priors when no model has been promoted.)
- `SHADOW`: Newly built candidate model awaiting side-by-side shadow comparison and independent human review (`productionAffected: false`).
- `CANDIDATE`: Reviewed candidate ready for promotion decision.
- `ARCHIVED`: Previous `CURRENT_APPROVED` model superseded by a newer approved model (preserved permanently for one-click rollback).
- `ROLLED_BACK`: Reverted model version with recorded `rolledBackBy`, `rolledBackAt`, and `rollbackReason`.
- `REJECTED`: Candidate rejected during human review.

---

## 2. Two-Person Rule & Simulation Quarantine

1. **Simulation Promotion Hard Block (`403 SIMULATED_MODEL_PROMOTION_BLOCKED`):**
   If `existing.isSimulatedDemo === true` (created in isolated shadow mode from synthetic or hackathon demo scenarios), `promoteCandidateModelVersion()` throws HTTP `403`. Simulated outcomes can **never** enter `CURRENT_APPROVED` production state.
2. **Self-Approval Prohibition (`403 SELF_APPROVAL_PROHIBITED`):**
   The engineer who created a candidate model (`existing.createdBy`) cannot promote their own model (`reviewerIdentity`). Promotion requires a second independent authenticated reviewer/admin.
3. **Atomic Concurrency Guard (`409 CONCURRENCY_CONFLICT`):**
   Both legacy `reviewAdaptiveModelCandidate()` (`DEFECT-P6-AUDIT-03` patched in Phase 6) and Phase 6 `promoteCandidateModelVersion()` execute an atomic MongoDB conditional transition:
   ```js
   Phase6ModelVersion.findOneAndUpdate(
     { modelId, status: { $in: ['CANDIDATE', 'SHADOW'] } },
     { $set: { status: 'CURRENT_APPROVED', reviewerIdentity, promotedAt: new Date() }, ... },
     { new: true }
   );
   ```
   When two independent reviewers submit concurrent promotion requests, exactly one receives HTTP `200` and the second receives HTTP `409 CONCURRENCY_CONFLICT` (verified in `tests/integration/v11Phase6DigitalTwinApi.test.js`).
4. **Duplicate Learning Lock:**
   Upon promotion, all consumed `Phase6InterventionCase` records are atomically stamped with `learningEligibility.status = 'APPROVED_FOR_LEARNING'` and `$addToSet: { 'learningEligibility.usedInModelVersions': promoted.version }`, preventing double-counting in future candidate models.

---

## 3. Side-by-Side Shadow Evaluation

Before promotion, `POST /api/v11/digital-twin/models/:modelId/shadow-evaluate` runs `runShadowModelEvaluation()` across up to 25 NH-332/SH-58 corridor segments without modifying production state (`productionAffected: false`), reporting:
- `segmentsEvaluated`
- `rankChangedSegments`
- `top1SwitchesCount`
- `rankingStabilityPct`
- `processingTimeMs`
- `sampleComparisons` (side-by-side `baselineTop1` vs `candidateTop1` + full provenance explanation).

---

## 4. Authorised Rollback & Immutable Audit Trail

Calling `POST /api/v11/digital-twin/models/:modelId/rollback` executes `rollbackModelVersion()`:
1. Marks the target model `ROLLED_BACK` with `rolledBackBy`, `rolledBackAt`, and `rollbackReason`.
2. Restores the parent `ARCHIVED` model version back to `CURRENT_APPROVED` (or falls back cleanly to `speedtwin-v11.6.0-baseline`).
3. Appends an immutable `V11_PHASE6_MODEL_ROLLED_BACK` entry to `AuditLog` without deleting any historical evaluation or approval records (`auditPreserved: true`).

---

## 5. 6-State Model Drift & Evidence Freshness Monitor

`GET /api/v11/digital-twin/drift` (`evaluatePhase6ModelDrift()`) compares paired `SpeedPredictionLog` errors across chronological windows:
- $< 20$ paired field observations: returns `INSUFFICIENT_DATA` honestly.
- $\ge 20$ paired observations: compares early-half MAE vs recent-half MAE:
  - $\Delta\text{MAE} < 3.0\text{ km/h}$: `STABLE`
  - $3.0 \le \Delta\text{MAE} < 5.0\text{ km/h}$: `MONITORING_REQUIRED` (`reviewTaskGenerated: true`)
  - $\Delta\text{MAE} \ge 5.0\text{ km/h}$: `POSSIBLE_PERFORMANCE_DRIFT` (`reviewTaskGenerated: true`)
- In all states, `automaticWeightUpdateExecuted` is permanently `false`.
