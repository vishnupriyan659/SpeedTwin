# SpeedTwin V11 — Phase 2 Real-World Dataset Integration, Enrichment & Scientific Experiments Completion Report

**Completion Date:** 2026-12-21  
**Development Branch:** `feature/v11-phase2-real-world-evidence` (branched cleanly from Phase 1 checkpoint `eb8228a`)  
**Commit / Push / Deploy Status:** Uncommitted, unpushed, undeployed pending user approval.  
**Frontend Policy:** Zero modifications to teammate's visual identity, theme, navigation, layout, animations, or map design.

---

## 1. Existing Functionality Reused
Reused all Phase 0, 0.5, and Phase 1 infrastructure without duplication: `ScientificEvidenceObservation`, `statisticalEvaluationService.js`, `validationMethodologyService.js`, `scientificEvidenceService.js`, `baselineAndUncertaintyService.js`, `optimiseCorridorBudget()`, `runCorridorMonteCarlo()`, `CV_MODEL_REGISTRY`, `requireReviewerRole`, `seedDemoCorridors.mjs`, and `AuditLog`.

## 2. New Functionality Implemented
- **Real-World Dataset Registry & Safe Importer:** `server/src/models/v11/DatasetRegistryRecord.js`, `server/src/services/v11/datasetRegistryService.js`, `datasets/manifests/phase2_dataset_registry_manifest.json` (15 catalogued sources, SHA-256 integrity checks, dry-run validation, duplicate blocking, restricted-source blocking, and `importToken` rollback).
- **Open-Licence Dataset Acquisition Script:** `scripts/fetchPhase2OpenDatasets.mjs` (fetched fresh OSM API v0.6 full-tag snapshots for NH-332 & SH-58 under ODbL 1.0 + 30-day Open-Meteo ERA5 Historical Weather Archive under CC BY 4.0).
- **182-Segment Rural Road Evidence Enrichment Engine:** `server/src/services/v11/ruralRoadEnrichmentService.js` (21-attribute before/after audit, configurable parallel-road-safe geospatial matching rejecting 46 adjacent/parallel roads, zero fabrication of missing tags).
- **Historical Crash Intelligence, ERA5 Weather, Signage & CIT Student Field APIs:** `server/src/services/v11/phase2DomainDataService.js` (MoRTH 2022–2023 TN contextual evidence, 4-tier blackspot/risk classification, district-total non-allocation guard, 30-day ERA5 weather summary + Night Visibility inspection checklist, isolated `CIT_KUNDRATHUR_STUDENT_PILOT` student CSV template, mobile offline queue sync with idempotent deduplication & `PENDING_REVIEW` quarantine).
- **Automated Field Inspection Prioritisation Planner:** `server/src/services/v11/fieldInspectionPlannerService.js` (explainable multi-criteria VoI ranking across all 182 segments, equipment & effort estimates, `<=500 m` nearby task bundling, downloadable CSV itinerary, 4-hour shift baseline comparison).
- **Reproducible 8-Experiment Scientific Suite & Academic Demo Mode:** `server/src/services/v11/phase2ExperimentsService.js`, `scripts/runPhase2Experiments.mjs` (`EXP-01` through `EXP-08` + offline-reproducible synthetic academic demonstration strictly marked `isEmpiricalEligible: false`).
- **11 New REST API Endpoints (`151 -> 162` total):** `server/src/controllers/v11Phase2Controller.js` + `server/src/routes/index.js` + Postman collection (`docs/postman/SpeedTwin_V11_Phase2_Datasets_Evidence.postman_collection.json`).

## 3. Genuine Datasets Discovered & Downloaded
- **Catalogued:** `15` real-world sources (`6` `DIRECTLY_USABLE`, `3` `CONTEXTUAL_EVIDENCE_ONLY`, `2` `REQUIRES_PROCESSING`, `3` `REQUIRES_PERMISSION`, `1` `INCOMPATIBLE_WITH_VALIDATION`).
- **Newly Downloaded Locally (Lawful Open Licences, SHA-256 Verified):**
  1. `datasets/cached/openmeteo_historical_weather_nh332_sh58.json` (`178 KB`, **CC BY 4.0** — `1,440` hourly ERA5 points + `60` daily sunrise/sunset records across `2026-11-15` to `2026-12-14`)
  2. `datasets/cached/osm_v06_enrichment_nh332.json` (`614 KB`, **ODbL 1.0** — `658` roads, `493` buildings, `14` schools, `6` bus stops, `4` residential areas, `2` villages, `1` roundabout)
  3. `datasets/cached/osm_v06_enrichment_sh58.json` (`893 KB`, **ODbL 1.0** — `821` roads, `20` villages/hamlets, `3` bus stops, `1` hospital, `1` residential area, `1` traffic calming, `1` roundabout)

## 4. Enrichment & Scientific Experiment Summary (Strict Five-Way Separation)
- **Real-World Map Coverage (`EXP-01`, `EXP-08`):** `110 / 182` segments (`60.4%`) enriched (`villageOrHamletContext`: `0% -> 40.1%` [+73], `surfaceType`: `0% -> 24.7%` [+45], `roundabout`: `0% -> 2.2%` [+4], `trafficCalming`: `0% -> 1.6%` [+3]); `46` parallel road candidates rejected; `65/65` (`100%`) cross-snapshot lane count agreement (`0` conflicts). `9` attributes remain honestly `0%` in OSM (`operatingSpeedKmh`, `roadWidthM`, `pavedShoulder`, `pedestrianSeparation`, `crossingFacility`, `residentialArea`, `roadLighting`, `warningSigns`, `accessRestrictions`).
- **Model-Based Simulations (`EXP-05`, `EXP-06`, `EXP-07`):**
  - `EXP-05` (₹50L Budget): NH-332 DP `25.27` vs Greedy `16.52`; SH-58 DP `55.70` (`22` sites) vs Greedy `54.23` (`20` sites); synthetic exact check DP `33.22 >= 32.60`, `0` violations.
  - `EXP-06` (9-Factor Sensitivity, seed `2027`): `trafficSpeedUncertainty` (`12.82` pts NH-332 / `10.80` pts SH-58) and `missingInfrastructureEvidence` (`95%` / `100%` class flip) are the dominant classification sensitivity drivers.
  - `EXP-07` (240-min Field Shift): VoI targets `24` gaps (`6.24/hr`, `3` high-VRU sites, `1.47 km`) vs Sequential `18` gaps (`4.98/hr`, `0` high-VRU sites, `0.49 km`).
- **Independent Empirical Validation (`EXP-02` physical audit, `EXP-03` Indian signs, `EXP-04` independent speeds):** **`0 / 7` domains empirically evaluated** before and after Phase 2 (`REQUIRES_FIELD_COLLECTION` — zero synthetic records promoted to empirical validation).
- **Actual Intervention Outcomes:** **`0`** verified post-implementation rural sites.
- **Software Correctness (All 5 Verification Suites Passing):**

| Suite | Command | Result | Exact Evidence |
|---|---|---|---|
| **Vitest Unit + Integration** | `npm.cmd run test` | **PASS** | **21 / 21** files passed, **102 / 102** tests passed (`forceMemory: true`, 628.16 s) |
| **Playwright E2E (`new-frontend`)** | `npm.cmd run test:e2e:new` | **PASS** | **6 / 6** passed (`FORCE_MEMORY_DB=true`, `registeredEndpointsCount === 162`, 2.7 m) |
| **Playwright Visual Regression** | `npm.cmd run test:visual` | **PASS** | **3 / 3** viewports (`1920x1080`, `1366x768`, `390x844`) passed (`FORCE_MEMORY_DB=true`, 1.1 m) |
| **TypeScript Lint** | `npm.cmd run lint --prefix new-frontend` | **PASS** | `tsc --noEmit` exited `0` (**0** errors) |
| **Production Build** | `npm.cmd run build` | **PASS** | Built in `3.65 s` (main entry `543.21 kB` / `159.87 kB` gzip) |

## 5. Reproduction Commands (Windows PowerShell)
```powershell
node scripts/fetchPhase2OpenDatasets.mjs
node scripts/runPhase2Experiments.mjs
node scripts/runPhase2Experiments.mjs --experiment=EXP-01
npm.cmd run test
```
