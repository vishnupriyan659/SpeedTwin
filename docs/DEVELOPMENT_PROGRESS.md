# SpeedTwin — Continuity & Development Progress Log

**Project:** SpeedTwin — Self-Learning Rural Road Safety Digital Twin  
**Hackathon:** Road Safety Innovation Challenge & Hackathon 2027, IIT Madras (PS1 — Safer Speeds on Rural Roads and Highways)  
**Active Local Development Branch:** `audit/phase0-backend-audit` (safely branched from `main` @ `17f0682`; `0` frontend `client/` files modified)  
**Last Updated:** 2026-12-20

---

## Completed Phases (Backend Phases 0–9)

### Phase 0 — Complete Backend Audit, Bug Fixes & Safety-Critical Guardrails
- Audited all backend modules, routes, models, middleware, and external providers under `docs/backend-audit/` (13 reports).
- Fixed 8 confirmed backend bugs (`BUG-01`..`BUG-08`) covered by `tests/integration/phase0AuditRegressions.test.js`.
- **Safety-Critical Driver Guidance (`driverGuidance`)** in `server/src/services/v9/speedIntelligenceService.js`:
  - Caps driver-facing advisory at verified legal limits (`CAPPED_AT_VERIFIED_LEGAL_LIMIT`).
  - Suppresses numeric advisory when unverified OSM `maxspeed` conflicts (`SUPPRESSED_CONFLICT_WITH_OSM_LIMIT`).
  - Suppresses numeric advisory on `INSUFFICIENT_EVIDENCE` (`SUPPRESSED_INSUFFICIENT_EVIDENCE`).
  - Explicitly attaches `doesNotGuaranteeSafeDriving: true`.
- **Real User Authentication & Production Role Guard**:
  - `server/src/controllers/authController.js` (`scrypt` salted password hashing + HMAC-SHA256 JWT tokens) + `/api/auth/register`, `/api/auth/login`, `/api/auth/me`.
  - `server/src/middleware/security.js` strictly enforces Bearer JWT in `NODE_ENV=production` (no header spoofing).
- **Tightened GPS & Traffic Snapping Gates**:
  - Rural TomTom polyline snap gate tightened from `90 m` to `55 m` (`server/src/services/chennai/trafficProviderService.js`).
  - GPS field validator classifies `HIGH` (`<= 25m`), `MODERATE` (`<= 55m`), `LOW_PARALLEL_ROAD_RISK` (`56–120m`), and hard rejects `> 120m`.

### Phase 1 — Destination-Based Routing & Geocoding Backend
- Created `server/src/models/v10/NavigationModels.js` (`GeocodeCache`, `NavigationRoute` with `2dsphere` index, `NavigationSession`).
- Created `server/src/services/navigation/routingProviderService.js` with TomTom Search v2 + TomTom Routing v1 primary adapter and OSM Nominatim + OSRM public router fallback, MongoDB caching, vehicle categories (`car`, `motorcycle`, `bus`, `truck`), turn-by-turn instructions, and alternative routes.

### Phase 2 — Dynamic Route Segmentation & Real Hazard Discovery
- Created `server/src/services/navigation/routeSafetyAnalysisService.js` (`analyseNavigationRouteSafety`).
- Slices any routed `LineString` dynamically (`150m` / `350m` / `750m`), computes cumulative distance, bearing, vertex-deflection curvature, bounded tiled Overpass OSM POIs (cached in `RoadDataCache`), lateral offset entrance-access uncertainty (`DIRECT_FRONTAGE_CANDIDATE` <= 35m vs `SEPARATE_ROAD_ACCESS_UNCERTAIN` > 35m), connects all 5 PS1 modules, and consolidates `continuousZones`.

### Phase 3 — Route-Aware Live Drive Integration
- Created `server/src/services/navigation/liveNavigationSessionService.js` and `server/src/controllers/navigationController.js`.
- Enforces `consentGranted: true` for `LIVE_GPS_MODE`, strictly separates `LIVE_GPS_MODE` / `RECORDED_JOURNEY_REPLAY` / `SIMULATED_DEMONSTRATION_MODE`, blocks replay on `LIVE_GPS_MODE`, rejects impossible GPS jumps (`> 180 km/h`), suppresses guidance on poor GPS accuracy (`> 55 m`), detects confirmed route deviation (`> 75 m` for 2 consecutive fixes) with rerouting, emits ahead-only hazards with 35s cooldown and English + Tamil voice cues, and generates ODbL-clean offline route safety packs.

### Phases 4–7 — PS1 Five-Module Backend Enhancements
- **Phase 4 (RoadAudit):** Persisted `RoadDesignAssessment` lifecycle + engineer review endpoint (`APPROVED`/`REJECTED`/`INSPECTION_ASSIGNED`) + live **Open-Meteo Elevation SRTM 90m** gradient proxy (`steepGradeFlag`).
- **Phase 5 (SpeedGuard):** Upgraded `evaluateCheckpointTraversal` to detect `WRONG_CROSSING_ORDER` and `DUPLICATE_CROSSING`; added privacy-preserving corridor compliance heatmap (`k >= 3` independent journeys per segment + day/night counts).
- **Phase 6 (SignAudit AI):** Multi-source speed-limit conflict detection across OSM, authority overrides, and SignAudit OCR + honest `NOT_EVALUATED` validation ledger with Indian IRC:67 domain support breakdown.
- **Phase 7 (NightSight):** Deterministic pixel luminance & highlight-glare proxy (`PRELIMINARY_IMAGE_PROXY_NOT_MEASURED_LUX`) + paired Day / Twilight / Night SSD & lighting comparison endpoint.

### Phase 8 — Self-Learning Rural Safety Digital Twin
- Created `server/src/models/v10/SelfLearningModels.js` (`InterventionTracker`, `EffectivenessKnowledgeBase`, `AdaptiveModelCandidate`) and `server/src/services/v10/selfLearningDigitalTwinService.js`.
- Implements budget-linked intervention lifecycle with frozen pre-intervention baseline, strict `VERIFIED_FIELD_DATA` vs `SIMULATED_DEMO` isolation (simulated dry-run candidates return HTTP `400 SAFETY GUARDRAIL` if approval is attempted), Effectiveness Knowledge Base, explainable cosine-similarity road matcher, model drift detector, human-in-the-loop approval gate, and safe rollback to `previousConfigSnapshot`.

### Phase 9 — Comprehensive Scientific Validation & Field Collection Templates
- Created `server/src/services/v10/comprehensiveValidationService.js` implementing the 7-domain validation endpoint (`GET /api/v10/validation/comprehensive`) under the exact 6-state taxonomy, historical crash Top-20% capture / Precision / Recall / Lift / PR-AUC, and 7 downloadable CSV templates (`GET /api/v10/field/templates/:type.csv`).

### Final Independent Backend Quality Audit & Bug Repair (Completed 2026-12-20)
- Performed an independent adversarial backend audit covering security, geocoding/routing, dynamic route safety, live GPS edge cases, all 5 PS1 modules, MCKP budget optimisation, self-learning lifecycle, scientific validation math, and all 130 registered endpoints.
- Discovered and fixed **16 genuine backend defects (`BUG-QA-01` through `BUG-QA-16`)** — including `1 CRITICAL` security vulnerability (self-registration privilege escalation), `9 HIGH` defects (SH-58 & NH-332 rural geocoding mismatch, unbounded Overpass retries, silent `AuditLog` validation failures, `RoadSegment` / `HistoricalCrashRecord` / `RoadSurvey` schema field mismatches, `ModelConfiguration` persistence omission, `INSUFFICIENT_SAMPLE` KB gate, terminal candidate lock), and `6 MEDIUM` defects (out-of-order/duplicate GPS handling, wrong-way direction detection, even-`n` MedAE math, empty adaptive candidate guard, negative budget service check, `/api/health` cloud-vs-fallback reporting).
- Added `tests/integration/finalQaAuditRegressions.test.js` (5 comprehensive regression & mathematical oracle tests).
- Verified live routing on 6 real Tamil Nadu pairs (including fixed SH-58 `Chengalpattu -> Thirukazhukundram` `14.85 km` and NH-332 `Koliyanur -> Valavanur` `4.97 km` east) plus invalid destination `404`.
- Authored all 9 independent QA reports under `docs/final-qa/`.

---

## Pending Phase
- **Phase 10 (Redesigned Frontend Integration):** Awaits collaborator's separately developed frontend branch; all backend contracts are documented in `docs/FRONTEND_API_CONTRACTS.md` and `docs/postman/SpeedTwin_Backend.postman_collection.json` (`130` endpoints).
