# SpeedTwin V11 — Phase 5 Initial Independent Scientific Audit

**Audit Date:** 2026-12-22  
**Branch:** `feature/v11-phase5-real-world-validation` (verified ancestor Phase 4 checkpoint `a53708d`)  
**Scope:** Independent code-level inspection of Phase 1–4 scientific validation, statistical engine, baseline comparisons, evidence models, enrichment, predictive navigation, and offline PWA navigation.

---

## 1. Inventory of Existing Capabilities

| Capability | Status Prior to Phase 5 | Verified Files |
|---|---|---|
| Universal Scientific Evidence Schema (`ScientificEvidenceObservation`) | `IMPLEMENTED_AND_VERIFIED` | `server/src/models/v11/ScientificEvidenceObservation.js` |
| Statistical Engine (Descriptive, Student-t CI, Cluster Bootstrap CI, Regression MAE/RMSE/R², Classification, Brier/ECE, OCR CER, IoU/AP, DiD) | `IMPLEMENTED_AND_VERIFIED` (missing Wilson CI, paired tests, ±5/±10 bands, Cohen's κ, power planner) | `server/src/services/v11/statisticalEvaluationService.js` |
| Leakage-Free Holdout Splitting & Domain Minimum Evidence Thresholds | `IMPLEMENTED_AND_VERIFIED` | `server/src/services/v11/validationMethodologyService.js` |
| 7-Domain Scientific Validation Orchestrator & PDF/CSV/JSON Report Export | `IMPLEMENTED_AND_VERIFIED` (0 physical field observations yet — honestly returns `NOT_EVALUATED`) | `server/src/services/v11/v11ScientificValidationService.js` |
| Phase 2 Dataset Registry, 182-Segment Enrichment, Crash Intelligence, Weather & Inspection Planner | `IMPLEMENTED_AND_VERIFIED` | `server/src/services/v11/datasetRegistryService.js`, `ruralRoadEnrichmentService.js`, `phase2DomainDataService.js` |
| Phase 3 / 3.5 Adaptive Hazard Lookahead, Map Matching & 120-Journey Stress Benchmark | `IMPLEMENTED_AND_VERIFIED` (simulated engineering benchmark only) | `server/src/services/v11/navigation/phase35StressBenchmarkService.js` |
| Phase 4 Offline PWA, 9-Store IndexedDB, SHA-256 Packages & Idempotent Conflict-Preserving Sync | `IMPLEMENTED_AND_VERIFIED` (browser emulation verified; physical smartphone pending) | `server/src/services/v11/navigation/offlinePackageService.js`, `new-frontend/src/offline/` |
| Dedicated Smartphone Field Research Workspace (`/field-validation`) & Experiment Lifecycle | `MISSING` → Built in Phase 5 | — |
| 10-Configuration Reproducible Ablation Engine & 5-Level Impact Framework | `MISSING` → Built in Phase 5 | — |

---

## 2. Genuine Defects Discovered During Independent Audit

### DEFECT-P5-AUDIT-01 — Self-Approval Gap in `reviewScientificObservation()`
- **Location:** `server/src/services/v11/scientificEvidenceService.js` (`reviewScientificObservation`)
- **Finding:** Although `requireReviewerRole` blocked `viewer` accounts, `reviewScientificObservation()` did not verify that `reviewerIdentity` differs from the original submitter (`privacyAndConsent.anonymizedCollectorId` / `structuredPayload.submittedBy`). A user with reviewer role could approve their own field observation as independently `VERIFIED`.
- **Phase 5 Fix:** Enforce explicit self-approval rejection (`403 SELF_APPROVAL_PROHIBITED`) whenever the reviewer identity matches the submitter/collector identity (unless flagged as `ADJUDICATION_REQUIRED` or `REJECTED`).

### DEFECT-P5-AUDIT-02 — `req.authUser` Bug in `v11ValidationController.js`
- **Location:** `server/src/controllers/v11ValidationController.js` (lines 248, 267, 290)
- **Finding:** `requireReviewerRole` (`server/src/middleware/security.js`) populates `req.user` and `req.actorName`, NOT `req.authUser`. Reading `req.authUser?.name` silently evaluated to `undefined`, losing authenticated actor attribution in audit logs and review records.
- **Phase 5 Fix:** Resolve actor consistently via `req.user?.id || req.user?.email || req.user?.name || req.actorName` and pass submitter identity cleanly for self-approval checks.

### DEFECT-P5-AUDIT-03 — Missing Statistical Primitives Required for Phase 5 Rigour
- **Location:** `server/src/services/v11/statisticalEvaluationService.js`
- **Finding:**
  1. `computeRegressionMetrics` did not compute `within5KmhPct`, `within10KmhPct`, `pearsonR`, or `spearmanRho`, nor did it explicitly document zero/near-zero MAPE omission.
  2. No Wilson 95% confidence interval helper (`computeWilsonCI`) for proportions (precision, recall, compliance, warning adequacy).
  3. No paired non-parametric test (`computePairedComparison`: Wilcoxon signed-rank normal approximation + exact sign test + paired bootstrap effect size) for head-to-head baseline comparisons on identical evaluation units.
  4. No inter-reviewer agreement metric (`computeCohensKappa`) or sample-size/power planner (`computeSampleSizePlan`).
- **Phase 5 Fix:** Add all four mathematically verified helpers directly to `statisticalEvaluationService.js` with full unit test coverage and strict `null` + reason handling on degenerate inputs.

### DEFECT-P5-AUDIT-04 — Missing One-to-One Hazard Encounter Matching & Ground-Truth QC Record Preservation
- **Location:** `server/src/services/v11/v11ScientificValidationService.js`
- **Finding:** Hazard evaluation lacked a configurable spatial-tolerance one-to-one matching algorithm (`matchHazardsOneToOne`) preventing duplicate true-positive inflation when two alerts fire near a single verified hazard. Furthermore, low-quality GPS observations need explicit non-destructive QC flag preservation (`qcFlags[]`, `excludedFromEmpiricalReason`) rather than silent drops.
- **Phase 5 Fix:** Implement greedy nearest-distance one-to-one hazard matcher + non-destructive 14-check QC engine in `server/src/services/v11/phase5FieldValidationService.js`.

### DEFECT-P5-AUDIT-05 — Missing Real-World vs Simulated Summary Separation & User-Owned Observation Deletion
- **Finding:** Existing `/api/v11/validation/observations` supported list/create/review/import, but lacked a dedicated `DELETE` endpoint for user-owned observations, lacked experiment-level session/trajectory management, and lacked an integrated 10-configuration ablation runner + 5-level impact measurement tracker.
- **Phase 5 Fix:** Implement `FieldValidationExperiment` model, `phase5FieldValidationService.js`, `phase5AblationAndImpactService.js`, `v11Phase5Controller.js`, and isolated `/field-validation` mobile research workspace.

---

## 3. Data Leakage, Circularity & Honesty Audit Results
- **Circular OSM check:** Confirmed `ScientificEvidenceObservation.usedAsModelInput` exists and `filterEmpiricalObservations()` rejects `SIMULATED_DATA`, `DEMONSTRATION_FIXTURE`, and `MODEL_PREDICTION`. Phase 5 adds an explicit `usedAsModelInput === true` exclusion check so OSM model inputs can never be counted as independent ground truth.
- **Zero fabricated field claims:** Verified across all 7 domains that empirical counts remain `0` until genuine field observations are uploaded and independently reviewed (`NOT_EVALUATED` / `REQUIRES_FIELD_OBSERVATIONS`).
- **Six-category speed separation:** Confirmed preserved across backend (`speedIntelligence`), Phase 3.5 guidance, and Phase 4 offline engine; Phase 5 enforces all 6 categories explicitly in field recording and ground-truth comparison.
