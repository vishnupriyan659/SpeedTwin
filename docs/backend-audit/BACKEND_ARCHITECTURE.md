# Backend Architecture & Data-Flow Audit (`docs/backend-audit/BACKEND_ARCHITECTURE.md`)

**Audited Commit:** `17f0682` (local audit branch `audit/phase0-backend-audit`)  
**Stack:** Node.js (ESM), Express 4, MongoDB + Mongoose (`47` models), Socket.IO, Turf.js, `@tensorflow/tfjs` + `@tensorflow-models/coco-ssd`, `tesseract.js`, PDFKit, Zod, Helmet, Multer.

## 1. Component Inventory
- **Entry Points:** `server/src/index.js` (HTTP + Socket.IO + DB bootstrap + optional auto-seed), `server/src/app.js` (Express middleware, CORS, Helmet, rate-limiter, `/api` router, error handler).
- **Routes:** `server/src/routes/index.js` (**95 registered `/api` endpoints**: `51` GET, `41` POST, `1` PUT, `2` DELETE).
- **Controllers:** `14` controllers (`audit`, `budget`, `chennai`, `corridor`, `dataset`, `journey`, `live`, `scenario`, `segment`, `settings`, `v9`, `v10`, `validation`, `verification`).
- **Services:** `36` service files across `chennai/`, `context/`, `dataAdapters/`, `exposure/`, `geospatial/`, `interventions/`, `live/`, `optimisation/`, `reports/`, `risk/`, `speedFusion/`, `uncertainty/`, `v9/`, `v10/`, `verification/`.
- **Models:** `47` Mongoose models exported via `server/src/models/index.js`.

## 2. End-to-End Request Data-Flow Map
```text
React Client (client/src/api/client.js)
  └─> Express /api + express-rate-limit (300 req/min) + Zod/ObjectId/Role Middleware
        ├─> corridorController -> corridorPipelineService (18-stage OSM/Context/Benchmark/Fusion/DualRisk/MonteCarlo/VoI) -> MongoDB
        ├─> liveController -> roadLookupService (Overpass/OSM v0.6/RoadDataCache) + mapMatchingService + liveSpeedService + hazardAlertService
        ├─> chennaiController -> chennaiCityService + trafficProviderService (TomTom Flow v4, Incidents v5, Flow Tiles v4)
        ├─> v9Controller -> unifiedRiskEngineService + speedIntelligenceService + roadAuditService + speedGuardService + signAuditService (TF.js/OCR) + nightSightService (NOAA/Open-Meteo)
        └─> v10Controller -> speedPredictionValidationService (Baselines/Ridge/Holdout Validation/Field Sessions/Pilot Examples/SpeedPredictionLog)
```

## 3. Confirmed Disconnections & Architectural Findings
1. **Socket.IO One-Way Emission:** `server/src/index.js` attaches `SocketIOServer` and `liveController.js` calls `io.emit('live:update', ...)`, but **0 frontend files** import `socket.io-client`.
2. **Unused / Write-Only Mongoose Models:**
   - Zero write calls in `server/src/` + `scripts/`: `User`, `RoadDesignAssessment`.
   - Write-only (written to MongoDB, zero read calls in `server/src/`): `Intervention` (reads come from `country-packs/india.json`), `RoadMatch`, `DynamicCorridor`, `UserConsent`, `RoadInfrastructureObservation`, `EnforcementPlan`, `NightVisibilityAssessment`, `InterventionScenario`.
3. **Zero Dead Service Files:** All `36` service files are imported and reachable.
