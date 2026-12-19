# SpeedTwin Backend — Frontend API Contracts (Phases 0–9)

> **Purpose:** Complete backend API contract documentation for integrating the teammate's separately developed redesigned frontend (`Phase 10`), without modifying any existing `client/` files during backend Phases 0–9.
> **Base URL (Local):** `http://localhost:5000/api`
> **Registered Total Endpoints:** `130` (all documented in `docs/postman/SpeedTwin_Backend.postman_collection.json`)

---

## 1. Authentication & Role-Based Access (`Phase 0`)

| Method | Endpoint | Auth | Request Body / Headers | Response Highlights |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | `{ name, email, password, role }` (`viewer` \| `engineer` \| `admin` \| `police`) | `201`: `{ success, token, user: { id, name, email, role } }` |
| `POST` | `/api/auth/login` | Public | `{ email, password }` | `200`: `{ success, token, user }` |
| `GET` | `/api/auth/me` | `Bearer <token>` | Header: `Authorization: Bearer <token>` | `200`: `{ success, user }` |

> **Security Contract:** In `NODE_ENV=production`, all protected write endpoints (`requireReviewerRole`) strictly require a valid `Authorization: Bearer <token>` with role `engineer`, `admin`, or `police`. The `x-speedtwin-role` header fallback is disabled in production.

---

## 2. Destination-Based Navigation, Dynamic Route Safety & Live Drive (`Phases 1–3`)

### 2.1 Location Search & Routing (`Phase 1`)

| Method | Endpoint | Query / Body | Response Highlights |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/nav/geocode?q=Ambattur,+Tamil+Nadu&limit=5` | `q`, `limit`, `countrySet=IN` | `{ provider, cached, results: [{ label, latitude, longitude, municipality, state, score }] }` |
| `GET` | `/api/nav/autocomplete?q=Tiru&lat=13.10&lng=80.16` | `q`, `limit`, `lat`, `lng` | Live place suggestions from TomTom Search v2 (OSM Nominatim fallback) |
| `GET` | `/api/nav/reverse?lat=13.1018&lng=80.1612` | `lat`, `lng` | Nearest address & road label |
| `POST` | `/api/nav/routes` | `{ origin, destination, vehicleCategory: "car"\|"motorcycle"\|"bus"\|"truck", includeAlternatives: true, autoAnalyseSafety: true }` | `201`: `{ route: { routeId, provider, distanceMetres, travelTimeSeconds, trafficDelaySeconds, geometry (GeoJSON LineString), maneuvers[], alternatives[], segments[], continuousZones[], hazards[], safetySummary } }` |
| `GET` | `/api/nav/routes/:routeId` | Path `routeId` | Stored route + safety analysis |
| `POST` | `/api/nav/routes/:routeId/analyse` | Query `?skipOverpass=false` | Slices route dynamically (`150m`/`350m`/`750m`), retrieves bounded Overpass OSM POIs & tags, evaluates all 5 PS1 modules + `driverGuidance` cap/suppression |
| `GET` | `/api/nav/routes/:routeId/offline-pack` | Path `routeId` | Compact ODbL-clean offline safety pack (geometry, segments, hazards, maneuvers, legal/advisory speeds) |

### 2.2 Driver Speed Safety Contract (`Phase 0` — Mandatory UI Rendering Rules)
Every segment in `/api/nav/routes/:routeId/analyse` and `/api/v10/speed/explain/:id` returns `driverGuidance`:
```json
{
  "driverFacingAdvisoryKmh": 50,
  "numericGuidanceSuppressed": false,
  "cappedByVerifiedLegalLimit": true,
  "guidanceStatus": "CAPPED_AT_VERIFIED_LEGAL_LIMIT | SUPPRESSED_CONFLICT_WITH_OSM_LIMIT | SUPPRESSED_INSUFFICIENT_EVIDENCE | ADVISORY_SAFE_SYSTEM_BENCHMARK",
  "cautionMessage": "string",
  "cautionMessageTa": "தமிழ் எச்சரிக்கை",
  "doesNotGuaranteeSafeDriving": true
}
```
- **UI Rule:** NEVER show a numeric advisory speed when `numericGuidanceSuppressed === true` (display `cautionMessage` instead). NEVER label an advisory benchmark as a legal speed limit.

### 2.3 Route-Aware Live Drive Session (`Phase 3`)

| Method | Endpoint | Request Body | Response Highlights |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/nav/sessions/start` | `{ routeId, mode: "LIVE_GPS_MODE"\|"RECORDED_JOURNEY_REPLAY"\|"SIMULATED_DEMONSTRATION_MODE", vehicleCategory, consentGranted: true }` | `201`: `{ session, modeBanner, routeSummary }` (`LIVE_GPS_MODE` requires `consentGranted: true`) |
| `POST` | `/api/nav/sessions/:sessionCode/update` | `{ latitude, longitude, horizontalAccuracyM, speedKmh, headingDeg, timestampIso }` | Automatic active segment switch, next maneuver, remaining distance & ETA, `deviation: { deviationConfirmed, rerouteRecommended }`, ahead-only hazards with `voiceEn` & `voiceTa`, low-GPS accuracy suppression (`> 55 m`), impossible-jump rejection (`> 180 km/h`) |
| `POST` | `/api/nav/sessions/:sessionCode/reroute` | `{ latitude, longitude }` | Recalculates route from current position to destination and re-runs dynamic safety analysis |
| `POST` | `/api/nav/sessions/:sessionCode/replay-step` | `{ stepMeters: 500, simulatedSpeedKmh: 54 }` | **Blocked (`400`) on `LIVE_GPS_MODE`**. Advances simulated/recorded replay along route with explicit `simulatedReplay: true` banner |
| `POST` | `/api/nav/sessions/:sessionCode/end` | `{}` | Ends navigation session (`status: "ENDED"`) |

---

## 3. PS1 Module Enhancements (`Phases 4–7`)

| Module | Method & Endpoint | Purpose & Key Response Fields |
| :--- | :--- | :--- |
| **RoadAudit (Phase 4)** | `POST /api/v9/roadaudit/assessments/:segmentId` | Persists `RoadDesignAssessment` + Open-Meteo SRTM elevation gradient (`estimatedGradePct`, `steepGradeFlag`) |
| **RoadAudit (Phase 4)** | `POST /api/v9/roadaudit/assessments/:id/review` | Body `{ status: "APPROVED"\|"REJECTED"\|"INSPECTION_ASSIGNED", notes }` -> persists engineer review + `AuditLog` |
| **SpeedGuard (Phase 5)** | `GET /api/v9/speedguard/heatmap/:corridorId` | Privacy-preserving corridor compliance heatmap (`k >= 3` independent journeys threshold; suppresses cells with `< 3` journeys; includes daytime vs nighttime counts) |
| **SignAudit AI (Phase 6)** | `GET /api/v9/signaudit/conflicts/:segmentId` | Detects speed-limit conflicts across OSM `maxspeed`, authority records, and SignAudit OCR detections (requires human review; never auto-overwrites) |
| **SignAudit AI (Phase 6)** | `GET /api/v9/signaudit/validation` | Honest validation ledger (`NOT_EVALUATED` until >= 100-200 labelled Indian IRC:67 signs) |
| **NightSight (Phase 7)** | `GET /api/v9/nightsight/day-night-compare/:segmentId` | Paired `DAYTIME` / `TWILIGHT` / `NIGHTTIME` visibility & Stopping Sight Distance comparison + explicit `whatRemainsUnknown` list |

---

## 4. Self-Learning Rural Safety Digital Twin (`Phase 8`)

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v10/self-learning/interventions` | Public | List tracked interventions (`?corridorId=&status=`) |
| `POST` | `/api/v10/self-learning/interventions` | Engineer | Create tracker with **frozen pre-intervention baseline** |
| `GET` | `/api/v10/self-learning/interventions/:id` | Public | Get tracker with baseline, post measurements & evaluation summary |
| `PATCH` | `/api/v10/self-learning/interventions/:id/status` | Engineer | Advance lifecycle (`RECOMMENDED -> BUDGETED -> APPROVED -> UNDER_CONSTRUCTION -> IMPLEMENTED -> POST_IMPLEMENTATION_MONITORING -> EVALUATED`) |
| `POST` | `/api/v10/self-learning/interventions/:id/outcomes` | Engineer | Submit post-implementation outcome (`VERIFIED_FIELD_DATA` vs `SIMULATED_DEMO` strictly segregated) |
| `GET` | `/api/v10/self-learning/knowledge-base` | Public | Effectiveness KB (`?includeSimulated=false` default — verified field outcomes only) |
| `GET` | `/api/v10/self-learning/similar-roads/:segmentId` | Public | Explainable cosine-similarity road matcher + transferable verified interventions |
| `GET` | `/api/v10/self-learning/drift` | Public | Residual MAE drift check (`INSUFFICIENT_DATA` if `< 20` linked observation pairs) |
| `GET` | `/api/v10/self-learning/adaptive-candidates` | Public | List proposed parameter calibration updates |
| `POST` | `/api/v10/self-learning/adaptive-candidates/propose` | Engineer | Propose versioned parameter update from verified KB (never auto-activated) |
| `POST` | `/api/v10/self-learning/adaptive-candidates/:id/review` | Engineer | Human `APPROVE` or `REJECT` (**blocks `SIMULATED_DRY_RUN_BLOCKED_FROM_PROD` with HTTP 400**) |
| `POST` | `/api/v10/self-learning/adaptive-candidates/:id/rollback` | Engineer | Safely rolls back an `APPROVED_ACTIVE` candidate to `previousConfigSnapshot` |

---

## 5. Comprehensive Scientific Validation & Field CSV Templates (`Phase 9`)

| Method | Endpoint | Response Highlights |
| :--- | :--- | :--- |
| `GET` | `/api/v10/validation/comprehensive` | 7-domain validation report using exact 6-state taxonomy (`NOT_EVALUATED`, `INSUFFICIENT_DATA`, `PRELIMINARY_EVALUATION`, `INDEPENDENTLY_EVALUATED`, `FIELD_VERIFIED`, `VALIDATION_FAILED`) + historical crash Top-20% capture / Precision / Recall / Lift / PR-AUC |
| `GET` | `/api/v10/field/templates/:type.csv` | Downloadable CSV templates for `:type` in `speeds`, `gps_journeys`, `road_geometry`, `signs`, `night_visibility`, `crashes`, `intervention_outcomes` |
