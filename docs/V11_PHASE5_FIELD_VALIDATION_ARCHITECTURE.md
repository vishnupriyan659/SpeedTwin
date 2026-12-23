# SpeedTwin V11 — Phase 5 Field Validation Architecture

## 1. End-to-End Scientific Validation Architecture

```mermaid
flowchart TD
  A["Mobile Passenger Research Workspace\n(/field-validation — FieldValidationWorkspacePage.tsx)\nConsent + Passenger Safety + Live/Offline Recording"] --> B["Phase 4 IndexedDB Storage\n(OfflineFieldObservations + PendingSynchronisation)\nOffline-First · User-Scoped"]
  A --> C["Phase 5 Experiment & Session APIs\n(/api/v11/field-validation/experiments)\nPseudonymous IDs · Retention Expiry"]
  B -->|"Connectivity Restored"| D["Idempotent Sync API\n(/api/v11/offline/sync/observations)\nConflict Protection · Demo Quarantine"]
  C --> E["14-Check Non-Destructive QC Engine\n(phase5FieldValidationService.js)\nRaw Preserved · Exclusion Reasons Logged"]
  D --> E
  E --> F["Independent Second-Reviewer Approval\n(scientificEvidenceService.js)\n403 SELF_APPROVAL_PROHIBITED"]
  F --> G["Statistical Engine & 1-to-1 Hazard Matcher\n(statisticalEvaluationService.js)\nWilson CI · Paired Wilcoxon · Cohen's κ · Bootstrap"]
  G --> H["5-Domain Validation + 10-Config Ablation +\n5-Level Impact & Anonymised JSON/CSV Export"]
```

## 2. Reused vs New Components
- **Reused (Zero Duplication):** Phase 1 `ScientificEvidenceObservation`, `statisticalEvaluationService.js`, `validationMethodologyService.js`, `v11ScientificValidationService.js`; Phase 2 dataset registry & enrichment; Phase 3.5 `phase35StressBenchmarkService.js`; Phase 4 `offlinePackageService.js`, `indexedDbManager.ts`, `connectivityManager.ts`, `offlineSyncManager.ts`, and `sw.js`.
- **New Modular Additions:**
  - Model: `server/src/models/v11/FieldValidationExperiment.js`
  - Services: `server/src/services/v11/phase5FieldValidationService.js`, `server/src/services/v11/phase5AblationAndImpactService.js`
  - Controller & Routes: `server/src/controllers/v11Phase5Controller.js` (`+13` endpoints -> `194` total)
  - Isolated Frontend Workspace: `new-frontend/src/field-validation/FieldValidationWorkspacePage.tsx`, `fieldValidationClient.ts`
  - CLI Experiment Runner & Templates: `scripts/runPhase5ValidationExperiments.mjs`, `datasets/templates/v11_phase5_manual_field_experiment_template.csv`, `datasets/templates/v11_phase5_hazard_encounter_template.csv`
