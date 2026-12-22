# SpeedTwin V11 — Phase 2 Frontend Integration Handover & Postman Testing Guide

**Base URL (Local):** `http://localhost:5000`  
**Total Registered Backend Endpoints:** **162** (100% backward-compatible with all Phase 0 / 0.5 / 1 routes)  
**Postman Collection:** `docs/postman/SpeedTwin_V11_Phase2_Datasets_Evidence.postman_collection.json`  
**Frontend Policy:** Zero modifications made to teammate's visual theme, layout, navigation, animations, or map design.

---

## 1. Phase 2 Endpoint Contract Matrix (11 New Endpoints)

| # | UI Surface | Method & URL | Query / Body | Auth | Data Source Label | Loading / Empty / Error States |
|---|---|---|---|---|---|---|
| 1 | **Dataset Registry & Integrity** | `GET /api/v11/phase2/datasets` | None | Public | `REAL_WORLD_DATASET_MANIFEST` | **Loading:** table skeleton. **Empty:** `totalDatasets === 0`. **Error:** banner + retry. Show green SHA-256 badge when `fileIntegrityVerified === true`. |
| 2 | **Safe Staged Dataset Import** | `POST /api/v11/phase2/datasets/import` | `{ datasetId, dryRun: true\|false, records: [...] }` | **Reviewer JWT** | Target DB name returned in `data.targetDatabaseName` | Default toggle `dryRun: true` (`200`); show `validSchemaCount`, `duplicateCount`, `rejectedSample` before enabling commit (`201`). **400:** show `IMPORT_BLOCKED` for restricted datasets. **403:** sign in as Engineer. |
| 3 | **Import Rollback** | `POST /api/v11/phase2/datasets/rollback/:importToken` | Path param `importToken` | **Reviewer JWT** | `AuditLog` tracked | **200:** show `deletedCount` removed. **400/404:** token already rolled back or invalid. |
| 4 | **Rural Evidence Gap Map & Coverage** | `GET /api/v11/phase2/enrichment/coverage` | `?corridorId=` | Public | `MAP_DERIVED_DATA` (`ODbL 1.0`) | Render 21-attribute before/after bar chart (`combinedAttributeCoverage`), `enrichedSegmentsCount` (`110/182`), and `provenanceSeparationNotice`. Never display unknown tags as `0` physical features. |
| 5 | **Historical Crash Intelligence** | `GET /api/v11/phase2/crashes/intelligence` | `?corridorId=&startDate=&endDate=` | Public | `CONTEXTUAL_EVIDENCE_ONLY` until segment crashes imported | Display `fourTierSegmentClassificationCounts` separately (`OFFICIALLY_DECLARED_BLACKSPOT` vs `OBSERVED_CRASH_CLUSTER` vs `MODEL_IDENTIFIED_RISK` vs `INSUFFICIENT_EVIDENCE`) + MoRTH 2022–2023 TN state card with non-allocation badge. |
| 6 | **Historical Weather & Night Checklist** | `GET /api/v11/phase2/weather/historical` | `?corridorSlug=` | Public | `METEOROLOGICAL_REANALYSIS_MODEL` (`CC BY 4.0`) | Show sunrise/sunset ranges, rainy/night hours, and render `nightVisibilityFieldInspectionChecklist` as printable cards. Display atmospheric-vs-SSD disclaimer. |
| 7 | **Field Inspection Planner** | `GET /api/v11/phase2/inspection-planner` | `?corridorId=&budgetMinutes=240&maxSites=25&format=json\|csv` | Public | `MODELLED_INSPECTION_SIMULATION` | Render ranked itinerary table (`rankedItinerary`) with equipment chips, nearby bundled stops (`<=500m`), baseline comparison bar chart, and **Download Itinerary CSV** button (`?format=csv`). |
| 8 | **CIT Kundrathur Student Template** | `GET /api/v11/phase2/field/cit-template.csv` | None | Public | `CIT_KUNDRATHUR_STUDENT_PILOT` | Direct CSV file download (`v11_cit_kundrathur_student_field_template.csv`). Show isolation pill confirming student data never mixes into NH-332/SH-58. |
| 9 | **Mobile Offline Observation Sync** | `POST /api/v11/phase2/field/offline-sync` | `{ deviceQueueId, pilotScope, observations: [...] }` | Public | `UNVERIFIED_FIELD_OBSERVATION` (`PENDING_REVIEW`) | **201:** display `syncedCount`, `duplicateCount` (idempotent safe retry), `rejectedCount`, and `requiresHumanVerificationNotice`. |
| 10 | **Scientific Experiments Dashboard** | `GET /api/v11/phase2/experiments` | `?seed=2027` | Public | Mixed — badge each card by `experiment.evidenceCategory` | Render 8 experiment cards (`EXP-01`..`EXP-08`); clearly badge `COMPLETED` vs `REQUIRES_FIELD_COLLECTION` and show exact `reproductionCommand`. |
| 11 | **Academic Demonstration Mode** | `GET /api/v11/phase2/academic-demo` | None | Public | `SYNTHETIC_ACADEMIC_DEMO` (`isEmpiricalEligible: false`) | Always render prominent amber `SYNTHETIC DEMONSTRATION — EXCLUDED FROM EMPIRICAL VALIDATION` banner from `syntheticDataWarning`. |

---

## 2. Example JSON Snippets

### `GET /api/v11/phase2/enrichment/coverage` (Abbreviated)
```json
{
  "success": true,
  "data": {
    "resultCategory": "REAL_WORLD_MAP_COVERAGE",
    "totals": {
      "corridorsEvaluated": 2,
      "totalSegments": 182,
      "enrichedSegmentsCount": 110,
      "segmentsRequiringFieldInspection": 182,
      "totalParallelCandidatesRejected": 46
    },
    "combinedAttributeCoverage": [
      { "attribute": "villageOrHamletContext", "beforeCount": 0, "afterCount": 73, "netGainSegments": 73, "beforeCoveragePct": 0, "afterCoveragePct": 40.1 },
      { "attribute": "surfaceType", "beforeCount": 0, "afterCount": 45, "netGainSegments": 45, "beforeCoveragePct": 0, "afterCoveragePct": 24.7 }
    ]
  }
}
```

### `POST /api/v11/phase2/field/offline-sync` Response (`201 Created`)
```json
{
  "success": true,
  "data": {
    "deviceQueueId": "mobile-student-01",
    "pilotScope": "CIT_KUNDRATHUR_STUDENT_PILOT",
    "syncedCount": 1,
    "duplicateCount": 0,
    "rejectedCount": 0,
    "synced": [{ "clientLocalId": "local-cit-001", "observationId": "SCIOBS-...", "verificationStatus": "PENDING_REVIEW", "isEmpiricalEligible": false }]
  }
}
```

---

## 3. Beginner-Friendly Manual Postman Testing Guide
1. Start the local backend (`npm.cmd run dev:server`) — uses Atlas when whitelisted or embedded fallback offline.
2. Import `docs/postman/SpeedTwin_V11_Phase2_Datasets_Evidence.postman_collection.json` and `docs/postman/SpeedTwin_Local.postman_environment.json`.
3. Run Request **#1** (`GET /api/v11/phase2/datasets`) → confirm `totalDatasets: 15` and `downloadedLocallyCount: 8`.
4. Run Request **#4** (`GET /api/v11/phase2/enrichment/coverage`) → inspect `110/182` enriched segments and `46` rejected parallel roads.
5. Run Request **#7a** / **#7b** to inspect the ranked inspection itinerary and download CSV.
6. Run Request **#10** (`GET /api/v11/phase2/experiments?seed=2027`) to reproduce all 8 scientific experiments via HTTP.
7. For Request **#2** (Dry-Run Import) & **#3** (Rollback), log in via `POST /api/auth/login` (engineer role) and place the JWT into `{{authToken}}`.
