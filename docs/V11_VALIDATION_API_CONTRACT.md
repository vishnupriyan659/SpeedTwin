# SpeedTwin V11 — Scientific Validation API Contract, Postman Guide & Frontend Handover Specification

**Base URL (Local):** `http://localhost:5000/api/v11/validation`  
**Controller:** `server/src/controllers/v11ValidationController.js`  
**Routes:** `server/src/routes/index.js` (Total registered backend endpoints: **151**)  
**Postman Collection:** `docs/postman/SpeedTwin_V11_Validation.postman_collection.json`

---

## 1. Standard Evaluation Response Envelope

Every domain evaluation endpoint returns HTTP `200` with `{ success: true, data: { ... } }` containing:
- `domain`, `evaluationStatus` (`NOT_EVALUATED | INSUFFICIENT_EVIDENCE | PRELIMINARY_EVALUATION | EVALUATED | REQUIRES_INDEPENDENT_REVIEW`)
- `resultCategory` (`EMPIRICAL_FIELD_RESULTS | SIMULATION_RESULTS | SOFTWARE_TEST_RESULTS`)
- `certificationStatus` (`RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED`)
- `metricDefinitions`, `sampleSize`, `eligibleObservations`, `excludedObservations`, `exclusionReasons`
- `dataSources`, `calculatedAt`, `datasetVersion`, `algorithmVersion`, `statisticalEngineVersion`, `methodologyVersion`
- `baselineComparison`, `confidenceIntervals`, `limitations`, `recommendedNextAction`

---

## 2. Complete Endpoint Reference (19 New V11 Endpoints)

| # | Method | Path | Auth | Query / Body Parameters | Purpose |
|---|---|---|---|---|---|
| 1 | `GET` | `/api/v11/validation/overview` | Public | `?corridorId=&seed=2027` | Unified 7-domain overview + evidence quality + legacy crash ranking |
| 2 | `GET` | `/api/v11/validation/domains` | Public | `?corridorId=&seed=2027` | All 7 domain evaluations + 7 CSV template links |
| 3 | `GET` | `/api/v11/validation/speed` | Public | `?corridorId=&seed=2027` | Speed Intelligence (6 categories, operating speed, posted limits, benchmark, hazard warnings) |
| 4 | `GET` | `/api/v11/validation/roadaudit` | Public | `?corridorId=` | RoadAudit geometry/hazard comparison, provenance separation, adjudication summary |
| 5 | `GET` | `/api/v11/validation/speedguard` | Public | `?corridorId=&seed=2027` | SpeedGuard compliance metrics with strict suppression when legal limits are unverified |
| 6 | `GET` | `/api/v11/validation/signaudit` | Public | `?corridorId=` | SignAudit AI classification, OCR CER, bbox IoU, AP@0.5, manual vs automated separation |
| 7 | `GET` | `/api/v11/validation/nightsight` | Public | `?corridorId=&seed=2027` | NightSight AASHTO/IRC SSD formula checks + empirical sight-distance/lux evaluation |
| 8 | `GET` | `/api/v11/validation/budget` | Public | `?corridorId=&budgetINR=5000000` | Budget Optimiser 4-method comparison + synthetic exact check + actual expenditure tracking |
| 9 | `GET` | `/api/v11/validation/interventions` | Public | `?corridorId=&seed=2027` | Self-Learning Digital Twin lifecycle, DiD with control sites, governance & drift |
| 10 | `GET` | `/api/v11/validation/baselines` | Public | `?corridorId=&seed=2027&budgetINR=5000000` | Combined Baseline Comparison Engine across all 4 benchmark families |
| 11 | `GET` | `/api/v11/validation/uncertainty` | Public | `?corridorId=&seed=2027&iterations=300` | 9-factor reproducible Monte Carlo & parameter sensitivity tornado analysis |
| 12 | `GET` | `/api/v11/validation/evidence-quality` | Public | `?corridorId=` | Provenance breakdown, empirical eligibility, GPS accuracy, consent & segment completeness |
| 13 | `GET` | `/api/v11/validation/reproducibility` | Public | None | Git commit, versions, seeds, corridor snapshot, thresholds & authoritative references |
| 14 | `GET` | `/api/v11/validation/observations` | Public | `?corridorId=&domain=&evidenceCategory=&verificationStatus=&page=1&limit=50` | Paginated universal scientific observations ledger |
| 15 | `POST` | `/api/v11/validation/observations` | Public | JSON observation payload | Submit single field observation (validates coords/units/PII, deduplicates, starts `PENDING_REVIEW`) |
| 16 | `PATCH` | `/api/v11/validation/observations/:id/review` | **Reviewer JWT** | `{ decision, notes, correctedMeasurementValue?, correctedMeasurementUnit? }` | Human verification / rejection / disagreement adjudication (preserves original snapshot) |
| 17 | `POST` | `/api/v11/validation/import` | **Reviewer JWT** | `{ format: "json"|"csv", records?, csvText?, domain? }` or multipart `file` | Batch import up to 500 rows with per-row validation & duplicate rejection |
| 18 | `POST` | `/api/v11/validation/evaluate` | **Reviewer JWT** | `{ corridorId?, seed? }` | Runs and persists a `ValidationResult` snapshot (`V11-VAL-*`) |
| 19 | `GET` | `/api/v11/validation/export` | Public | `?format=json|csv|pdf` OR `?scope=observations` OR `?template=<domain>` | Export full segregated validation report (JSON/CSV/PDF), observation CSV, or 7 domain CSV templates |

---

## 3. Beginner-Friendly Postman Testing Guide

### Setup (2 Minutes)
1. Import `docs/postman/SpeedTwin_V11_Validation.postman_collection.json` and `docs/postman/SpeedTwin_Local.postman_environment.json` into Postman.
2. Start backend locally (`npm.cmd run dev:server`) and select the `SpeedTwin Local` environment (`baseUrl = http://localhost:5000`).
3. To test reviewer-protected endpoints (`PATCH .../review`, `POST .../import`, `POST .../evaluate`), run **Step 0 — Login Engineer** first (or register once via `POST /api/auth/register` with header `x-speedtwin-admin-key`) and copy the returned `token` into `{{authToken}}`.

### Valid vs Invalid Request Examples

#### A. Submit a Valid Speed Observation (`POST /api/v11/validation/observations` — Public)
**Request Body (Valid — converts `15 m/s` → `54 km/h` automatically):**
```json
{
  "domain": "SPEED_INTELLIGENCE",
  "observationType": "OPERATING_SPEED",
  "corridorCode": "NH-332",
  "stableSegmentCode": "NH332-012",
  "latitude": 11.9261,
  "longitude": 79.5462,
  "directionOfTravel": "FORWARD",
  "observedAt": "2026-12-20T09:30:00Z",
  "journeyId": "PILOT-JRN-01",
  "measurementValue": 15,
  "measurementUnit": "m/s",
  "evidenceCategory": "UNVERIFIED_FIELD_OBSERVATION",
  "dataSource": "HANDHELD_RADAR_SURVEY",
  "gpsAccuracyMetres": 4.2,
  "dayNightCondition": "DAYTIME",
  "consentGranted": true
}
```
**Expected Response (`201 Created`):** `data.measurementValue === 54`, `data.measurementUnit === "km/h"`, `data.originalMeasurementValue === 15`, `data.verificationStatus === "PENDING_REVIEW"`, `data.isEmpiricalEligible === false` (awaits human review).

**Invalid Example (Out-of-range latitude & incompatible unit — returns `400 Bad Request`):**
```json
{
  "domain": "SPEED_INTELLIGENCE",
  "observationType": "OPERATING_SPEED",
  "latitude": 999,
  "longitude": 79.5462,
  "observedAt": "2026-12-20T09:30:00Z",
  "measurementValue": 50,
  "measurementUnit": "lux"
}
```
**Expected Response (`400 Bad Request`):** `{ "success": false, "errors": ["INVALID_COORDINATES", "INCOMPATIBLE_UNIT_lux_FOR_OPERATING_SPEED_EXPECTED_km/h"] }`.

#### B. Interpreting Domain Evaluation Responses (`GET /api/v11/validation/overview`)
- `evaluationStatus: "NOT_EVALUATED"` with `sampleSize: 0` is **correct and expected** on a clean database with no verified field data.
- Never interpret `SOFTWARE_TEST_RESULTS` or `SIMULATION_RESULTS` (such as budget solver comparisons or SSD formula checks) as empirical field accuracy.

---

## 4. Frontend Handover Integration Specification (For Teammate)

The backend is 100% ready for independent frontend UI integration without modifying existing V10 routes. Below are exact contracts for all 9 future UI views:

| # | Future UI View | Backend Endpoint(s) | Key Response Fields to Render | Empty / Loading / Error States |
|---|---|---|---|---|
| 1 | **Scientific Validation Dashboard** | `GET /api/v11/validation/overview` | `data.summary.domainStatuses`, `data.strictEvidenceSeparationNotice`, `data.domains.*` | **Loading:** skeleton cards per domain. **Empty (`NOT_EVALUATED`):** display badge + `recommendedNextAction` + CSV template download link (never show `0% accuracy`). **Error:** explicit red retry banner. |
| 2 | **Evidence Quality Dashboard** | `GET /api/v11/validation/evidence-quality` | `data.universalObservations.byEvidenceCategory`, `empiricalEligibleCount`, `excludedNonEmpiricalOrUnverifiedCount`, `gpsAccuracyMetresStats`, `consentGrantedPct` | **Empty (`totalStored === 0`):** show segment OSM completeness stats (`segmentEvidenceCompletenessStats`) + prompt to upload field data. |
| 3 | **Field Observation Form** | `POST /api/v11/validation/observations`<br>`POST /api/v11/validation/import` | Display `safetyNotice` banner prominently above form; send domain-specific fields + `measurementUnit` (`km/h`, `m/s`, `mph`, `m`, `ft`, `lux`). | **400:** render `errors[]` field-level pills. **409:** highlight `duplicateOf` observation ID. **201:** show assigned `observationId` & `PENDING_REVIEW` badge. |
| 4 | **Ground-Truth Verification Queue** | `GET /api/v11/validation/observations?verificationStatus=PENDING_REVIEW`<br>`PATCH /api/v11/validation/observations/:id/review` | Paginated table (`pagination.totalPages`), Approve (`VERIFIED`), Reject (`REJECTED`), Flag Disagreement (`ADJUDICATION_REQUIRED`), optional corrected value input showing preserved `originalMeasurementSnapshot`. | **403:** prompt user to sign in with an Engineer/Reviewer account. **400 (synthetic guard):** display scientific integrity explanation. |
| 5 | **Baseline Comparison Charts** | `GET /api/v11/validation/baselines` | Bar/dot charts comparing `operatingSpeed.methods` (Road-Class Median vs Time-Band Median vs SpeedTwin), `budgetAllocation.methods` (4 strategies), and `conditionsWhereBaselinePerformsBetter` alert box! | **Empty:** show `status` (`NOT_EVALUATED`) & `reason` cleanly; always render deterministic `budgetAllocation` and `hazardWarnings.kinematicDesignComparison` under a `SIMULATION / DESIGN` badge. |
| 6 | **Prediction Error Charts** | `GET /api/v11/validation/speed` | `operatingSpeedPrediction.overall` (MAE, RMSE, MedAE, Bias, P90/P95 AE) + stratified bar charts (`breakdowns.byRoadType`, `bySchoolZone`, `byCurve`, `byDayNight`). | **Null metrics:** display `— (Unavailable: <reason>)`, NEVER `0`. |
| 7 | **Confidence Interval Visualisation** | `GET /api/v11/validation/speed`<br>`GET /api/v11/validation/uncertainty` | Whisker error bars using `confidenceIntervals.maeCi95Kmh` & `bootstrapMaeCi95Kmh` (empirical) vs tornado chart from `uncertainty.scenarios` (`meanAbsScoreShiftPts`, `classificationFlipRatePct`) with `epistemicDistinctionNotice`. | Visually distinguish **Empirical 95% CIs** (solid blue/teal) from **Simulation Model Uncertainty Intervals** (dashed amber). |
| 8 | **Intervention Effectiveness Comparison** | `GET /api/v11/validation/interventions` | Before/After & Control-Site DiD chart (`beforeAfterAndControlEvaluation.differenceInDifferences`), V85/compliance/yielding deltas, `governanceAndIsolation` cards, and mandatory confounding caveats list. | If `status === 'SIMPLE_BEFORE_AFTER_ONLY_NO_CONTROL_SITE'`, display prominent warning that DiD requires untreated control sites. |
| 9 | **Downloadable Validation Reports** | `GET /api/v11/validation/export?format=json|csv|pdf`<br>`GET /api/v11/validation/export?template=<key>` | Trigger browser file download for JSON, CSV, PDF reports + all 7 domain CSV templates + `POST /api/v11/validation/evaluate` snapshot button (reviewer JWT). | Disable button with spinner during PDF generation; show real server error if download fails. |
