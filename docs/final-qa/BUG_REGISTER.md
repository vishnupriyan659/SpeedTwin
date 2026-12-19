# SpeedTwin — Final Independent Backend QA Bug Register

**Audit Date:** 2026-12-20  
**Branch:** `audit/phase0-backend-audit`  
**Total Confirmed Defects Found & Repaired in Final Independent Audit:** `16` (`1 CRITICAL`, `9 HIGH`, `6 MEDIUM`, `0 LOW`)  
**Total Known Unresolved Critical/High/Medium/Low Defects:** `0` (excluding documented external dependencies: Atlas IP whitelist, Overpass public rate limits, and empirical field data collection)

---

### BUG-QA-01 — Self-Registration Privilege Escalation & Weak Fallback JWT Secret
- **Affected module:** Authentication & Authorization (`server/src/controllers/authController.js`, `server/src/middleware/security.js`)
- **Severity:** `CRITICAL`
- **Symptoms:** Any unauthenticated caller could send `POST /api/auth/register` with `role: "engineer"` (or omit `role`, which defaulted to `"engineer"`) and receive a privileged Bearer JWT. `TOKEN_SECRET` also fell back to a guessable static string (`speedtwin-dev-hmac-5000-secret`) in production, and email format was unvalidated.
- **Reproduction steps:** Send `POST /api/auth/register` with `{ name, email, password, role: "engineer" }` without admin authorization.
- **Expected result:** Default public registration to read-only `viewer` and return `403 Forbidden` on unauthenticated privileged role assignment.
- **Actual result (pre-fix):** Returned `201 Created` with an `engineer` JWT.
- **Root cause:** Missing provisioner authorization check and static secret fallback.
- **Files affected:** `server/src/controllers/authController.js`, `server/src/middleware/security.js`
- **Fix applied:** Public registration now defaults to `viewer`, enforces email regex (`400`), blocks unauthenticated privileged role assignment (`403`) unless authorized by an existing `authority_reviewer`/`admin` Bearer token or `x-speedtwin-admin-key`, and generates a 32-byte cryptographically random fallback secret if `JWT_SECRET` is omitted in production. `requireReviewerRole` dynamically reads `process.env.NODE_ENV`.
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-01`)
- **Retest result:** `PASS`

### BUG-QA-02 — Rural Tamil Nadu Geocoding Mismatch on SH-58 (`Thirukazhukundram`) and NH-332 (`Valavanur`)
- **Affected module:** Destination Navigation & Geocoding (`server/src/services/navigation/routingProviderService.js`)
- **Severity:** `HIGH`
- **Symptoms:** `Chengalpattu -> Thirukazhukundram` returned only `2.93 km` instead of the ~15 km SH-58 corridor; `Koliyanur -> Valavanur` routed west into Villupuram town instead of east along NH-332.
- **Root cause:** TomTom Search v2 returned `"Thirukazukundram Road, Chengalpattu"` (`type: Street`) and parent district `"Villupuram, Tamil Nadu"`, and `geocodeLocation()` blindly selected `results[0]`.
- **Files affected:** `server/src/services/navigation/routingProviderService.js`
- **Fix applied:** Ranked `Geography` above `Street` for place queries, added Tamil transliteration/place-token validation, cross-queried OSM Nominatim when TomTom fell back to a street or parent district, added `ambiguous` flag, and bumped cache prefix to `geo2_`.
- **Regression test:** Live 6-route acceptance probe (`Chengalpattu -> Thirukazhukundram`: `14.85 km`, `43` segments; `Koliyanur -> Valavanur`: `4.97 km` east on NH-332, `34` segments).
- **Retest result:** `PASS`

### BUG-QA-03 — Stale `/api/health` Metadata & Missing Cloud-vs-Fallback Distinction
- **Affected module:** Health Endpoint (`server/src/routes/index.js`)
- **Severity:** `MEDIUM`
- **Symptoms:** `/api/health` reported `phase: "V10-Phase-1"` and lacked explicit `cloudPrimaryConnected`, `isFallbackDatabase`, and external provider readiness fields.
- **Files affected:** `server/src/routes/index.js`
- **Fix applied:** Added `apiVersion: 'v10.0.0-phases0to9'`, `backendRelease: 'V10-Phases-0-9'`, `database.cloudPrimaryConnected`, `database.isFallbackDatabase`, and `services` readiness flags (preserving `version: 'v9.0.0'` and `phase: 'V10-Phase-1'` for backwards API contract compatibility).
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-03`)
- **Retest result:** `PASS`

### BUG-QA-04 — Self-Learning Adaptive Candidate Could Be Re-Approved After Rejection or Rollback
- **Affected module:** Self-Learning Digital Twin (`server/src/services/v10/selfLearningDigitalTwinService.js`)
- **Severity:** `HIGH`
- **Symptoms:** `reviewAdaptiveModelCandidate()` allowed approving an already `REJECTED`, `ROLLED_BACK`, or `APPROVED_ACTIVE` candidate.
- **Files affected:** `server/src/services/v10/selfLearningDigitalTwinService.js`
- **Fix applied:** Enforced strict `doc.status === 'PENDING_HUMAN_REVIEW'` guard (`400` otherwise).
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-04`)
- **Retest result:** `PASS`

### BUG-QA-05 — Verified Knowledge Base Ingested `INSUFFICIENT_SAMPLE` Field Outcomes
- **Affected module:** Self-Learning Digital Twin (`server/src/services/v10/selfLearningDigitalTwinService.js`)
- **Severity:** `HIGH`
- **Symptoms:** `refreshKnowledgeBaseEntry()` aggregated `VERIFIED_FIELD_DATA` trackers even when `outcomeStatus === 'INSUFFICIENT_SAMPLE'` (`< 15` observations).
- **Files affected:** `server/src/services/v10/selfLearningDigitalTwinService.js`
- **Fix applied:** Restricted verified `EffectivenessKnowledgeBase` aggregation to `outcomeStatus` in `['PRELIMINARY_OBSERVED', 'EVALUATED_VERIFIED']`.
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-05`)
- **Retest result:** `PASS`

### BUG-QA-06 — Out-of-Order & Duplicate GPS Fixes Overwrote Live Navigation Session State
- **Affected module:** Live Navigation Session (`server/src/services/navigation/liveNavigationSessionService.js`)
- **Severity:** `MEDIUM`
- **Symptoms:** Out-of-order timestamps (`dtSec < 0`) and duplicate fixes silently overwrote `session.lastFix`.
- **Files affected:** `server/src/services/navigation/liveNavigationSessionService.js`
- **Fix applied:** Rejected `dtSec < -0.5` (`REJECTED_OUT_OF_ORDER_TIMESTAMP`) and ignored duplicate fixes (`DUPLICATE_GPS_FIX_IGNORED`) without mutating `session.lastFix`.
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-06`)
- **Retest result:** `PASS`

### BUG-QA-07 — Missing Wrong-Way Travel Direction & Stationary Indicators in Live Navigation
- **Affected module:** Live Navigation Session (`server/src/services/navigation/liveNavigationSessionService.js`)
- **Severity:** `MEDIUM`
- **Symptoms:** Opposite-direction movement (`> 135°` bearing difference at `>= 10 km/h`) and stationary GPS state were not explicitly flagged.
- **Files affected:** `server/src/services/navigation/liveNavigationSessionService.js`
- **Fix applied:** Added `wrongDirectionDetected` heading-vs-segment-bearing check and explicit `isStationary` flag.
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-07`)
- **Retest result:** `PASS`

### BUG-QA-08 — Similar-Road Cosine Matcher Read Non-Existent `RoadSegment` Fields
- **Affected module:** Self-Learning Similar Road Matcher (`server/src/services/v10/selfLearningDigitalTwinService.js`)
- **Severity:** `HIGH`
- **Symptoms:** `buildSegmentFeatureVector()` read non-existent `seg.features.*` and `seg.risk.personalRiskScore`, collapsing physical feature cosine similarity to `0`.
- **Files affected:** `server/src/services/v10/selfLearningDigitalTwinService.js`
- **Fix applied:** Mapped to real `RoadSegment` schema fields (`seg.contextualFeatures.*` and `seg.quickSummary.personalRisk`).
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-08`)
- **Retest result:** `PASS`

### BUG-QA-09 — Biased Median Absolute Error (MedAE) Calculation for Even Sample Sizes
- **Affected module:** Scientific Speed Validation (`server/src/services/v10/speedPredictionValidationService.js`)
- **Severity:** `MEDIUM`
- **Symptoms:** `absErrors[Math.floor(n / 2)]` over-reported MedAE when `n` was even.
- **Files affected:** `server/src/services/v10/speedPredictionValidationService.js`
- **Fix applied:** Implemented exact odd/even median formula.
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-09`)
- **Retest result:** `PASS`

### BUG-QA-10 — Silent `AuditLog` Persistence Failures Across Phase 4 & Phase 8
- **Affected module:** RoadAudit Review & Self-Learning Digital Twin (`server/src/services/v10/moduleEnhancementsService.js`, `server/src/services/v10/selfLearningDigitalTwinService.js`)
- **Severity:** `HIGH`
- **Symptoms:** `AuditLog.create()` omitted required `eventType` and `summary` fields and swallowed validation errors via `.catch(() => {})`, saving zero audit trail records.
- **Files affected:** `server/src/services/v10/moduleEnhancementsService.js`, `server/src/services/v10/selfLearningDigitalTwinService.js`
- **Fix applied:** Passed valid `eventType`, `summary`, `actor`, `corridorId`, `segmentId`, and `details` to every `AuditLog.create()` call.
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-10`)
- **Retest result:** `PASS`

### BUG-QA-11 — Schema Field Mismatches in Frozen Baseline Snapshot & Crash Ranking Validation
- **Affected module:** Self-Learning Baseline & Phase 9 Crash Validation (`server/src/services/v10/selfLearningDigitalTwinService.js`, `server/src/services/v10/comprehensiveValidationService.js`)
- **Severity:** `HIGH`
- **Symptoms:** `createInterventionTracker()` read non-existent `seg.speedFusion` / `seg.risk` / `seg.evidenceSummary` (and queried `validationStatus: 'ACCEPTED'` instead of `acceptedForValidation: true`), while `evaluateRiskRankingVsHistoricalCrashes()` filtered on `s.risk?.personalRiskScore` (dropping all 182 segments).
- **Files affected:** `server/src/services/v10/selfLearningDigitalTwinService.js`, `server/src/services/v10/comprehensiveValidationService.js`
- **Fix applied:** Mapped to real `RoadSegment` (`speedEstimate`, `quickSummary`) and `FieldSpeedObservation` (`acceptedForValidation: true`) schema fields.
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-11` controlled 12-crash oracle)
- **Retest result:** `PASS`

### BUG-QA-12 — `ModelConfiguration` Schema Omission of `calibrationVersion` and `adaptivePriors`
- **Affected module:** Self-Learning Model Persistence (`server/src/models/ModelConfiguration.js`, `server/src/services/v10/selfLearningDigitalTwinService.js`)
- **Severity:** `HIGH`
- **Symptoms:** `calibrationVersion` and `adaptivePriors` were undeclared on `modelConfigurationSchema` and not surfaced in `/knowledge-base`.
- **Files affected:** `server/src/models/ModelConfiguration.js`, `server/src/services/v10/selfLearningDigitalTwinService.js`
- **Fix applied:** Declared both fields on `modelConfigurationSchema`, added `cfg.markModified('adaptivePriors')`, and surfaced active values in `listEffectivenessKnowledgeBase`.
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-12`)
- **Retest result:** `PASS`

### BUG-QA-13 — Silent Coercion of Negative Budgets in Budget Optimiser Service
- **Affected module:** Budget Optimisation Engine (`server/src/services/optimisation/budgetOptimiserService.js`)
- **Severity:** `MEDIUM`
- **Symptoms:** Direct service calls with `budgetINR < 0` silently clamped to `0` instead of throwing a `400` validation error.
- **Files affected:** `server/src/services/optimisation/budgetOptimiserService.js`
- **Fix applied:** Added explicit `budgetINR < 0` throw (`statusCode = 400`).
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-13`)
- **Retest result:** `PASS`

### BUG-QA-14 — Unbounded Overpass Mirror Retries Causing >120s Route Analysis Hangs
- **Affected module:** Dynamic Route Safety Analysis (`server/src/services/navigation/routeSafetyAnalysisService.js`)
- **Severity:** `HIGH`
- **Symptoms:** `fetchTiledRouteCorridorPois()` queried up to 5 tiles × 3 Overpass mirrors × 11s timeout sequentially (`~165s` worst-case hang).
- **Files affected:** `server/src/services/navigation/routeSafetyAnalysisService.js`
- **Fix applied:** Bounded live tiles to 3, enforced `14s` total Overpass budget (`5.5s` per mirror), and added immediate circuit-breaking on first uncached failure (`3.0–9.7s` per route).
- **Regression test:** Live 6-route acceptance probe (`nav_acceptance_probe.mjs`).
- **Retest result:** `PASS`

### BUG-QA-15 — Empty Adaptive Candidate Could Be Proposed When Baseline Lacked Observed Speeds
- **Affected module:** Self-Learning Digital Twin (`server/src/services/v10/selfLearningDigitalTwinService.js`)
- **Severity:** `MEDIUM`
- **Symptoms:** On Tier-0 segments without pre-intervention baseline operating speeds, `proposeAdaptiveModelCandidate()` created a candidate with `proposedConfigUpdates: {}`.
- **Files affected:** `server/src/services/v10/selfLearningDigitalTwinService.js`
- **Fix applied:** Checked all numeric delta fields (`avgMeanSpeedDeltaKmh`, `avgP85SpeedDeltaKmh`, `avgExceedanceDeltaPct`) and refused to create hollow candidates (`status: 'NO_COMPUTABLE_DELTA_FROM_BASELINE'`).
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-15`)
- **Retest result:** `PASS`

### BUG-QA-16 — Wrong Filter Field (`isSampleDemo: false`) Dropped Real Crashes, Surveys & Marking Audits in Validation
- **Affected module:** Comprehensive Scientific Validation & Self-Learning Baseline (`server/src/services/v10/comprehensiveValidationService.js`, `server/src/services/v10/selfLearningDigitalTwinService.js`)
- **Severity:** `HIGH`
- **Symptoms:** `HistoricalCrashRecord`, `RoadSurvey`, and `RoadMarkingObservation` use `provenanceStatus` (`AUTHORISED_IMPORT` / `PUBLIC_BLACKSPOT_RECORD` / `FIELD_VERIFIED`) rather than an `isSampleDemo` boolean field, causing `{ isSampleDemo: false }` queries to return `0` even when real records were imported.
- **Files affected:** `server/src/services/v10/comprehensiveValidationService.js`, `server/src/services/v10/selfLearningDigitalTwinService.js`
- **Fix applied:** Updated all three queries to filter on `provenanceStatus` (`{ $in: ['AUTHORISED_IMPORT', 'PUBLIC_BLACKSPOT_RECORD'] }` for crashes; `{ $ne: 'SYNTHETIC_DEMO' }` for surveys and markings).
- **Regression test:** `tests/integration/finalQaAuditRegressions.test.js` (`BUG-QA-11` / `BUG-QA-16` controlled 12-crash oracle)
- **Retest result:** `PASS`
