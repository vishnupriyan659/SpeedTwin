# SpeedTwin V11 — Universal Evidence Categories & Domain Minimum Evidence Requirements

**Model:** `server/src/models/v11/ScientificEvidenceObservation.js`  
**Governance:** `server/src/services/v11/validationMethodologyService.js`

---

## 1. Canonical Nine-Class Evidence Taxonomy

| Category | Eligible for Empirical Validation? | Role & Isolation Rule |
|---|---|---|
| `VERIFIED_FIELD_OBSERVATION` | **Yes** *(only when `verificationStatus === 'VERIFIED'`)* | Human-reviewed primary field measurements (radar, GNSS, laser distometer, lux meter, labelled road audit). |
| `AUTHORITATIVE_DATA` | **Yes** *(unless rejected)* | Official government / statutory / police / highway authority records (e.g., TN Police iRAD/FIR crashes, gazetted speed notifications, PWD BoQ actuals). |
| `UNVERIFIED_FIELD_OBSERVATION` | **No** *(pending reviewer sign-off)* | Newly uploaded field measurements awaiting independent reviewer verification. |
| `LIVE_PROVIDER_DATA` | **No** *(model input, not independent ground truth)* | Live TomTom Flow/Incidents or Open-Meteo Weather responses. |
| `CACHED_PROVIDER_DATA` | **No** *(model input)* | Persisted provider caches (e.g., `RoadDataCache`, `WeatherObservation`). |
| `MAP_DERIVED_DATA` | **No** *(model input)* | OpenStreetMap centreline geometry, building footprints, POI distances, SRTM DEM proxies. |
| `MODEL_PREDICTION` | **Strictly Excluded** | SpeedTwin operating-speed estimates, dual-risk scores, COCO-SSD predictions, OCR outputs. |
| `SIMULATED_DATA` | **Strictly Excluded** | Synthetic probe generators, dry-run self-learning outcomes, Monte Carlo draws. |
| `DEMONSTRATION_FIXTURE` | **Strictly Excluded** | CSV template example rows (`isSyntheticExample: true`) and UI preview fixtures. |

A Mongoose `pre('validate')` hook plus reviewer-guardrail checks enforce that `MODEL_PREDICTION`, `SIMULATED_DATA`, `DEMONSTRATION_FIXTURE`, and `isSyntheticExample: true` records **can never be promoted to empirical-eligible status**, even if a reviewer attempts to approve them.

---

## 2. Domain-Specific Minimum Evidence Requirements

SpeedTwin rejects arbitrary universal minimums (such as `n = 10` across all tasks). Each domain enforces configurable thresholds rooted in sampling statistics and intra-cluster correlation:

| Domain | Preliminary Min Obs | Preliminary Min Groups | Full Evaluation Min Obs | Full Evaluation Min Groups | Min Distinct Segments | Statistical Justification |
|---|---:|---:|---:|---:|---:|---|
| **Speed Intelligence** | `15` | `5` journeys | `60` | `15` journeys | `10` | Accounts for intra-journey correlation (ICC ~0.2–0.4) to bound MAE 95% CI within ~±2–3 km/h without journey leakage. |
| **RoadAudit** | `15` | `10` segs | `40` | `30` segs | `30` | Ensures rare rural hazard strata (sharp curves, school zones) achieve non-zero support for Precision/Recall/F1. |
| **SpeedGuard** | `25` | `5` vehicles/journeys | `100` | `15` vehicles/journeys | `5` | Required for stable V85 speed estimation, ±5–8% compliance CI, and $k \ge 3$ privacy-preserving checkpoint clusters against verified posted limits. |
| **SignAudit AI** | `30` | `15` images | `150` | `50` images | `15` | Multi-class IRC:67 evaluation across day/night/occlusion strata plus OCR CER and bbox AP@0.5. |
| **NightSight** | `15` | `10` segs | `40` | `20` segs | `20` | Paired daytime/twilight/nighttime sight-distance and calibrated lux comparisons across dry and wet conditions. |
| **Budget Optimiser** | `5` | `3` sites | `10` | `5` sites | `5` | Empirical BoQ expenditure tracking (separate from synthetic mathematical solver verification). |
| **Intervention Effectiveness** | `30` | `2` sites | `150` | `5` sites | `3` | Observational before-after with comparable untreated control sites ($\ge 30$-day post window) to detect speed shifts while documenting RTM/seasonality caveats. |

---

## 3. Audit Trail & Measurement Preservation Rules
- Original measurements (`originalMeasurementValue`, `originalMeasurementUnit`, `originalMeasurementSnapshot`) are **never overwritten** when unit normalization (`m/s` → `km/h`, `ft` → `m`) or reviewer corrections occur.
- Every correction appends an immutable record to `correctionHistory` and `AuditLog`.
- Reviewer disagreements append to `adjudicationHistory` and transition `verificationStatus` to `ADJUDICATION_REQUIRED`, surfacing them in domain governance summaries.
