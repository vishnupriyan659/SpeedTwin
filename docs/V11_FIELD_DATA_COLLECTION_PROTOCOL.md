# SpeedTwin V11 — Safe Field Data Collection & Privacy Protocol

**Backend Service:** `server/src/services/v11/scientificEvidenceService.js`  
**Templates Endpoint:** `GET /api/v11/validation/export?template=<key>`

---

## 1. Mandatory Field Safety & Ethical Collection Rules

1. **Zero Driver Smartphone Interaction:** Drivers **MUST NEVER** operate, tap, photograph, or type on a smartphone while driving.
   - All live GPS traces must be started before moving or operated exclusively by a seated non-driving passenger / mounted hands-free recorder.
   - All road geometry, sign photography, sight-distance, and nighttime illumination surveys must be conducted strictly from **permitted, physically safe off-carriageway locations** (behind guardrails, on safe verges, or with high-visibility vests under formal authority permission).
2. **Privacy & PII Exclusion:**
   - **Never** collect driver names, phone numbers, email addresses, Aadhaar/ID numbers, or vehicle licence plate numbers.
   - The backend automatically rejects submissions containing email-style PII (`PII_EMAIL_DETECTED_IN_FIELD_OBSERVATION`) and enforces `consentGranted: true` for GPS observations.
   - SpeedGuard analytics suppress any cell with fewer than $k = 3$ independent journeys.
3. **Human Review & No Auto-Approval:**
   - All uploaded field observations enter `PENDING_REVIEW` (`UNVERIFIED_FIELD_OBSERVATION`) and are **excluded** from empirical metrics until an authenticated reviewer confirms them (`PATCH /api/v11/validation/observations/:id/review`).
   - Original measurements and units are preserved permanently inside `originalMeasurementSnapshot` and `correctionHistory`.

---

## 2. Seven Domain-Specific CSV Templates

Each template ships with a single example row explicitly marked `isSyntheticExample=true` and `evidenceCategory=DEMONSTRATION_FIXTURE`. Even if imported accidentally, the backend automatically quarantines that row and excludes it from every empirical validation calculation.

| Template Key | Download Endpoint | Filename | Core Domain Fields |
|---|---|---|---|
| `speed` | `GET /api/v11/validation/export?template=speed` | `v11_speed_intelligence_template.csv` | `journeyId`, `vehicleCategory`, `measurementValue`, `measurementUnit` (`km/h`, `m/s`, `mph`), `gpsAccuracyMetres`, `dayNightCondition` |
| `roadaudit` | `GET /api/v11/validation/export?template=roadaudit` | `v11_roadaudit_geometry_template.csv` | `carriagewayWidthM`, `laneCount`, `measuredCurveRadiusM`, `measuredGradePct`, `junctionPresent`, `schoolZonePresent`, `pedestrianSeparation`, `roadsideHazardLevel` |
| `speedguard` | `GET /api/v11/validation/export?template=speedguard` | `v11_speedguard_compliance_template.csv` | `journeyId`, `directionOfTravel`, `measurementValue`, `verifiedPostedLimitKmh`, `referenceSpeedKmh` *(unverified limits are suppressed)* |
| `signaudit` | `GET /api/v11/validation/export?template=signaudit` | `v11_signaudit_labelled_template.csv` | `referenceSignCategory`, `predictedSignCategory`, `humanConfirmedSignCategory`, `verifiedSignText`, `ocrOutputText`, `gtBboxJson`, `predBboxJson`, `occlusionLevel` |
| `nightsight` | `GET /api/v11/validation/export?template=nightsight` | `v11_nightsight_visibility_template.csv` | `dayNightCondition`, `weather`, `surfaceCondition`, `atmosphericVisibilityM`, `verifiedAvailableSightDistanceM`, `calibratedLuxReading`, `vehicleSpeedKmh`, `verifiedGradePct` |
| `budget` | `GET /api/v11/validation/export?template=budget` | `v11_budget_expenditure_template.csv` | `treatmentId`, `estimatedCostINR`, `actualExpenditureINR` |
| `interventions` | `GET /api/v11/validation/export?template=interventions` | `v11_intervention_before_after_template.csv` | `trackerCode`, `treatmentId`, `siteRole` (`TREATED`/`CONTROL`), `phase` (`BEFORE`/`AFTER`), `measurementValue`, `v85SpeedKmh`, `complianceRatePct`, `pedestrianYieldRatePct`, `exposureVehicleCount` |

---

## 3. Supported Automatic Unit Conversions & Validation Checks

- **Speed → `km/h`:** accepts `km/h`, `kmh`, `kph`, `m/s` ($\times 3.6$), `mph` ($\times 1.609344$). Plausible range gate: $0 \le v \le 200\text{ km/h}$.
- **Distance/Width → `m`:** accepts `m`, `metres`, `meters`, `ft` ($\times 0.3048$), `km` ($\times 1000$).
- **Illuminance → `lux`:** accepts `lux`, `lx` (strictly for calibrated lux-meter readings).
- **Hard Rejections (HTTP 400 / 409):**
  - Out-of-range coordinates (`latitude ∉ [-90, 90]`, `longitude ∉ [-180, 180]`)
  - Malformed or >24h future timestamps
  - Incompatible measurement units (e.g., `lux` submitted for `OPERATING_SPEED`)
  - Exact SHA-256 duplicates (`DUPLICATE_OBSERVATION`, HTTP 409)
  - Batch imports capped at `500` rows per request with explicit `truncatedAtMaxRows` reporting.
