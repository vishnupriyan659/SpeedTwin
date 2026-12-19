# SpeedTwin — Self-Learning Rural Safety Digital Twin Acceptance Test

**Scope:** Complete 16-step software lifecycle and prohibited-action security/integrity audit (Section 16), verified in `tests/integration/masterPhases0to9Api.test.js` and `tests/integration/finalQaAuditRegressions.test.js`.

## 1. Software Lifecycle Verification Matrix

| Lifecycle Step | Endpoint / Service | Verification Mode | Result | Notes |
| :--- | :--- | :--- | :--- | :--- |
| 1–3. Create intervention tracker & freeze pre-intervention baseline | `POST /api/v10/self-learning/interventions` | Isolated Integration Test (real NH-332 `RoadSegment`) | `PASS` | `BUG-QA-11` fixed: captures non-null `personalRiskScore`, `evidenceCompletenessPct`, `advisoryBenchmarkKmh`, `annualCrashCount`. |
| 4–5. Advance status (`IMPLEMENTED`, actual cost) | `PATCH /api/v10/self-learning/interventions/:id/status` | Isolated Integration Test | `PASS` | Appends `statusHistory` + persists `AuditLog` (`BUG-QA-10`). |
| 6–8. Record post-implementation outcome & update KB | `POST /api/v10/self-learning/interventions/:id/outcomes` | Isolated Integration Test (clearly tagged test records) | `PASS` | Computes before/after deltas; segregates `VERIFIED_FIELD_DATA` vs `SIMULATED_DEMO`. |
| 9. Identify comparable road segments | `GET /api/v10/self-learning/similar-roads/:segmentId` | Isolated Integration Test | `PASS` | `BUG-QA-08` fixed: genuine cosine similarity on `contextualFeatures` + `quickSummary.personalRisk` + human-readable `whySimilar`. |
| 10–11. Propose adaptive candidate & check drift | `POST /api/v10/self-learning/adaptive-candidates/propose`, `GET /drift` | Isolated Integration Test | `PASS` | Never auto-activates; `drift` stays `INSUFFICIENT_DATA` below 20 linked observation pairs. |
| 12–14. Approve verified candidate & persist model version | `POST /api/v10/self-learning/adaptive-candidates/:id/review` | Isolated Integration Test | `PASS` | `BUG-QA-12` fixed: persists `calibrationVersion` & `adaptivePriors` directly to `ModelConfiguration` and surfaces them on `/knowledge-base`. |
| 15. Safe version rollback | `POST /api/v10/self-learning/adaptive-candidates/:id/rollback` | Isolated Integration Test | `PASS` | Restores `ModelConfiguration.calibrationVersion` (`"baseline"`) and `adaptivePriors` from `previousConfigSnapshot`. |
| 16. Complete audit trail | `AuditLog` MongoDB collection | Isolated Integration Test | `PASS` | `BUG-QA-10` fixed: verified real persisted `AuditLog` documents with valid `eventType` and `summary`. |

## 2. Prohibited Actions & Guardrail Tests

| Prohibited Action | Expected Outcome | Observed Result |
| :--- | :--- | :--- |
| Approve `SIMULATED_DRY_RUN_BLOCKED_FROM_PROD` candidate | HTTP `400 SAFETY GUARDRAIL` | `PASS` (`400`) |
| Ingest `INSUFFICIENT_SAMPLE` (`n=4`) into verified KB (`BUG-QA-05`) | Excluded from `EffectivenessKnowledgeBase` | `PASS` (excluded) |
| Re-approve already `REJECTED` / `ROLLED_BACK` candidate (`BUG-QA-04`) | HTTP `400` terminal state lock | `PASS` (`400`) |
| Approve or create tracker as `viewer` (`BUG-QA-01`) | HTTP `403 Forbidden` | `PASS` (`403`) |
| Approve via spoofed `x-speedtwin-role` in `NODE_ENV=production` | HTTP `401 Unauthorized` | `PASS` (`401`) |
| Modify immutable `baselineFrozen` via API | No write endpoint exposes `baselineFrozen` mutation | `PASS` |

## 3. Empirical Learning Disclaimer
All automated tests above execute on **isolated test records** in an in-memory MongoDB instance to prove the software pipeline and safety guardrails work. **Zero real-world empirical learning has occurred yet**, because zero genuine post-implementation rural highway intervention outcomes have been collected and imported.
