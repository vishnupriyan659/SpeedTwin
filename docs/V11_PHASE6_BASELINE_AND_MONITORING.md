# SpeedTwin V11 — Phase 6: Immutable Pre-Intervention Baselines & Post-Intervention Monitoring Protocol

## 1. Immutable SHA-256 Pre-Intervention Baseline Freezing

A scientifically valid before-and-after or counterfactual evaluation requires guaranteeing that pre-intervention baseline metrics were frozen **prior to physical implementation** and never retroactively altered to inflate apparent safety gains.

### Cryptographic Checksum & Append-Only Versioning
Implemented in `freezeInterventionBaseline()` (`server/src/services/v11/phase6/interventionLibraryAndLifecycleService.js`):

1. **Deterministic Payload Snapshot:** Captures `version`, `frozenAt`, `frozenBy`, `correctionReason`, `observationWindowStart/End`, `datasetVersion`, `modelVersion`, `evidenceIds`, `independentSampleCount`, `qcSummary`, and `metrics` (`meanOperatingSpeedKmh`, `medianOperatingSpeedKmh`, `p85OperatingSpeedKmh`, `speedVariance`, `verifiedSpeedCompliancePct`, `postedSpeedLimitKmh`, `curvatureDegPer100m`, `trafficVolumeAadt`, `lightingStatus`, `rawSpeedSamplesKmh`, `preTimeSeries`).
2. **SHA-256 Integrity Checksum:**
   $$\text{checksum} = \text{SHA256}\left(\text{UTF8}(\text{JSON.stringify}(\text{payload\_without\_checksum}))\right)$$
3. **Silent Overwrite Prohibition:** Calling `POST /api/v11/digital-twin/interventions/:interventionId/freeze-baseline` when `baselineVersions.length > 0` **without** an explicit `correctionReason` ($\ge 8$ characters) throws HTTP `400 IMMUTABLE_BASELINE_GUARD`.
4. **Traceable Version Append:** Supplying a valid `correctionReason` appends `version = k + 1` to `baselineVersions[]` while keeping `version 1..k` intact and updates `activeBaselineVersion = k + 1`.
5. **Pre-Evaluation Tamper Detection:** Before `POST /evaluate` or `evaluateLearningEligibility()` trusts any baseline, `verifyBaselineIntegrity()` recomputes the SHA-256 digest. If the database document was mutated out-of-band, `/evaluate` rejects evaluation with HTTP `409 BASELINE_INTEGRITY_VIOLATION` (`BASELINE_CHECKSUM_MISMATCH_TAMPERING_DETECTED`) and marks the case `NOT_ELIGIBLE`.

---

## 2. Post-Intervention Monitoring Comparability & Confounding Engine

Implemented in `assessMonitoringComparability()` (`server/src/services/v11/phase6/counterfactualEvaluationService.js`).

### Minimum Empirical Thresholds
- **Minimum Post-Intervention Sample Size:** $N_{\text{post}} \ge 20$ independent vehicle/field observations.
- **Minimum Post-Intervention Observation Horizon:** $D_{\text{post}} \ge 14$ days (with library treatment recommendations specifying 30–90 days to guard against short-term novelty halo effects).

### 7 Explicit Monitoring States
1. `MONITORING_NOT_STARTED`: Zero post-intervention monitoring batches recorded.
2. `MONITORING_IN_PROGRESS`: Monitoring initiated with zero valid observations accumulated yet.
3. `INSUFFICIENT_POST_DATA`: $0 < N_{\text{post}} < 20$ or $D_{\text{post}} < 14$ days.
4. `NON_COMPARABLE_PERIODS`: Triggered when any of the following methodological mismatches occur between pre and post windows:
   - `OBSERVATION_METHODOLOGY_CHANGED` (`methodologyChanged: true`)
   - `WEATHER_MISMATCH_*` (`weatherMatch !== 'MATCHED'`, e.g. dry baseline vs monsoon post-period)
   - `SEASON_MISMATCH_*` (`seasonMatch !== 'MATCHED'`)
   - `TIME_OF_DAY_MISMATCH_*` (`timeOfDayMix !== 'MATCHED'`)
   - `DAY_OF_WEEK_MISMATCH_*` (`dayOfWeekMix !== 'MATCHED'`)
   - `DEGRADED_POST_GPS_ACCURACY_*` (`meanGpsAccuracyM > 30` m)
5. `CONFOUNDING_DETECTED`: Triggered when external co-interventions or disruptions coincide with the post window:
   - `NEARBY_ROADWORKS_ACTIVE` (`nearbyRoadworks: true`)
   - `CONCURRENT_ENFORCEMENT_CHANGE` (`enforcementChanged: true`)
   - `SCHOOL_HOLIDAY_TRAFFIC_SHIFT` (`schoolHolidays: true`)
6. `READY_FOR_EVALUATION`: Thresholds satisfied ($N_{\text{post}} \ge 20$, $D_{\text{post}} \ge 14$ days), periods comparable, and zero blocking confounders.
7. `EVALUATED_WITH_LIMITATIONS`: Computed with explicit limitation flags attached.

### Effect on Learning Governance
- Cases in `INSUFFICIENT_POST_DATA` receive learning eligibility `INSUFFICIENT_EVIDENCE` (blocked from candidate models).
- Cases in `NON_COMPARABLE_PERIODS` or `CONFOUNDING_DETECTED` receive learning eligibility `REQUIRES_REVIEW` (quarantined from automatic pooling into shadow candidates until reviewed).
