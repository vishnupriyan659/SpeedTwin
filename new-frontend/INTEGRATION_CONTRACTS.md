# SpeedTwin V10 Frontend Integration Contracts

This document specifies the exact environment variables, REST API contracts, authentication/RBAC expectations, provenance states, and preview-only boundaries built into the SpeedTwin V10 frontend for subsequent integration with the local MERN backend via Antigravity.

---

## 1. Environment Variables (`.env` / `.env.example`)

| Variable | Purpose | Default in Preview |
|---|---|---|
| `VITE_SPEEDTWIN_API_BASE_URL` | Base URL of the SpeedTwin MERN Express backend (e.g. `http://localhost:5000`). When empty, the UI operates transparently in `UI_PREVIEW_DEMO` mode and never issues failing network requests. | `""` |
| `VITE_ROUTING_API_URL` | Optional self-hosted OSRM routing endpoint for Live Drive A → B routing. Falls back to public OSRM / offline preview geometry when unset. | `""` |
| `VITE_SATELLITE_TILE_URL` | Existing satellite tile source (MapTiler / ESRI). | Existing |

> **Security Rule**: Never place database credentials, JWT signing secrets, or admin API keys in `VITE_*` variables.

---

## 2. Authentication & Role-Based Access Control (RBAC)

- **Centralized Client**: `src/services/speedtwinApiClient.js` attaches `Authorization: Bearer <accessToken>` on every live backend request when signed in.
- **In-Memory Token Storage**: Access tokens are stored **strictly in memory** inside the Zustand store (`auth.accessToken` in `src/store/useAppStore.js`). Tokens are **never** written to `localStorage` or `sessionStorage`.
- **No Client Role Escalation**: Public registration (`POST /api/auth/register`) sends only `{ name, email, password, organisation }` and never sends a privileged role. The backend must assign the default viewer/driver role and enforce all privileged role checks (`engineer`, `police`, `reviewer`) server-side.
- **Role-Gated UI Actions** (visually locked when unauthenticated or lacking role, enforced server-side on backend):
  - `RoadAudit`: Approve / Reject road design assessments (`engineer`, `reviewer`)
  - `Strategy Implementation Tracker`: Approve interventions (`engineer`, `reviewer`)
  - `Self-Learning Digital Twin`: Approve/Reject production candidates & Authorized Model Version Rollback (`reviewer`)

---

## 3. Data Provenance Contract (5 Explicit States)

Implemented in `src/services/apiContracts.ts` and `src/components/DataProvenanceBadge.jsx`:

1. `CONNECTED_BACKEND` — Live response returned by configured MERN backend.
2. `CACHED_REAL` — Real backend response cached locally.
3. `UI_PREVIEW_DEMO` — Isolated preview fixture when `VITE_SPEEDTWIN_API_BASE_URL` is not configured.
4. `SIMULATED_JOURNEY` — Synthetic Demo Drive or isolated Digital Twin simulation demonstration. Never counted as real SpeedGuard or empirical learning evidence.
5. `DATA_UNAVAILABLE` — Live backend call failed, timed out, or independent field samples are below threshold. **Never silently substitutes mock data when a configured backend request fails.**

---

## 4. API Endpoint Registry (`src/services/apiContracts.ts`)

### A. Authentication
- `POST /api/auth/login` — `{ email, password }` → `{ accessToken, user: { id, name, email, role, organisation } }`
- `POST /api/auth/register` — `{ name, email, password, organisation }` → `{ accessToken, user }`
- `GET /api/auth/me` — returns authenticated user profile
- `POST /api/auth/logout` — invalidates server session if stateful

### B. Destination-Based Live Drive & Driver Guidance
- `GET /api/v10/navigation/geocode?q=<query>` — Tamil Nadu place/address autocomplete
- `POST /api/v10/navigation/route` — `{ origin, destination, vehicleCategory, includeAlternatives }` → multi-route GeoJSON alternatives, distance, ETA, turn steps, and corridor safety overlays
- `POST /api/v10/navigation/driver-guidance` — `{ lat, lon, vehicleCategory, corridorId }` → `DriverGuidance` contract (verified posted limit, OSM recorded limit, experimental benchmark, suppressed flag, suppressionReason, confidence, missingEvidence)

### C. Existing Verified V9 Corridor & Analytics Routes (Preserved)
- `GET /api/corridors`
- `GET /api/corridors/:id/map-bundle` (requires 24-hex MongoDB ObjectId)
- `GET /api/corridors/:id/segments`
- `GET /api/corridors/:id/zones`
- `GET /api/segments/:id`
- `GET /api/v9/command-centre?corridorId=:id`
- `GET /api/v9/speed/zones/:corridorId`
- `GET /api/v9/speed/rural-traffic-coverage`
- `GET /api/v9/speedguard/analytics/:corridorId`
- `GET /api/v9/nightsight/context?lat=&lng=&timestamp=&corridorId=`
- `GET /api/v9/crashes?corridorId=:id`
- `GET /api/validation`
- `GET /api/chennai/speed-validation`
- `GET /api/corridors/:id/export/{pdf|csv|geojson}`

### D. New V10 Module Routes
- **Speed Intelligence**:
  - `GET /api/v10/speed/segments/:segmentId/guidance`
- **RoadAudit**:
  - `GET /api/v10/roadaudit/assessments?corridorId=:corridorId`
  - `POST /api/v10/roadaudit/assessments`
  - `PATCH /api/v10/roadaudit/assessments/:assessmentId/review`
  - `POST /api/v10/roadaudit/assessments/:assessmentId/evidence` (`multipart/form-data`, CSV/GeoJSON/JPEG/PNG/WebP)
  - `POST /api/v9/roadaudit/simulate`
- **SpeedGuard**:
  - `GET /api/v10/speedguard/checkpoints?corridorId=:corridorId`
  - `POST /api/v10/speedguard/checkpoints`
  - `GET /api/v10/speedguard/heatmap/:corridorId` (backend must suppress cells below min sample threshold)
  - `POST /api/v9/speedguard/enforcement-optimise`
- **SignAudit AI**:
  - `GET /api/v9/signaudit/inventory?corridorId=:corridorId`
  - `GET /api/v9/signaudit/gap-audit/:corridorId`
  - `POST /api/v10/signaudit/infer-image` (`multipart/form-data`, image only: JPEG/PNG/WebP; no raw MP4 video)
  - `PATCH /api/v10/signaudit/signs/:signId/review`
- **NightSight**:
  - `POST /api/v10/nightsight/analyze-image` (`multipart/form-data`, image only; returns preliminary brightness proxy — never lux)
- **Strategy Implementation Tracker**:
  - `GET /api/v10/strategy/implementations?corridorId=:corridorId`
  - `PATCH /api/v10/strategy/implementations/:id`
- **Self-Learning Digital Twin**:
  - `GET /api/v10/digital-twin/lifecycle/:corridorId`
  - `POST /api/v10/digital-twin/interventions/:interventionId/freeze-baseline`
  - `POST /api/v10/digital-twin/interventions/:interventionId/outcomes`
  - `GET /api/v10/digital-twin/similar-roads/:segmentId`
  - `GET /api/v10/digital-twin/model-versions`
  - `PATCH /api/v10/digital-twin/candidates/:candidateId/review`
  - `POST /api/v10/digital-twin/model-versions/:versionId/rollback`
  - `GET /api/v10/digital-twin/audit-history`
- **Scientific Validation & CSV Templates**:
  - `GET /api/v10/validation/domains`
  - `GET /api/v10/validation/templates/:domainKey`

---

## 5. Unsupported Backend Capabilities (Honestly Disclosed in UI)

1. **SignAudit AI**: Uses generic COCO-SSD + Tesseract OCR on still images only. Full IRC:67 Indian sign classification, automated faded/damaged/obstructed grading, and raw MP4 video uploads are **not** supported.
2. **SpeedGuard**: Aggregated compliance only. Individual private vehicle journeys and automated fine/challan issuance are strictly excluded.
3. **NightSight**: Atmospheric visibility is never treated as roadway stopping sight distance; uploaded photo brightness is a preliminary proxy only and never calibrated lux.
4. **RoadAudit**: Elevation/gradient values are unverified DEM terrain proxies until physical field surveys are uploaded.
5. **Scientific Validation & Digital Twin**: All 7 validation domains remain `NOT_EVALUATED` (`0` independent samples) and the Digital Twin explicitly reports **no genuine empirical learning has occurred yet** until verified field outcomes are ingested.

---

## 6. Preview-Only Fixtures (`src/services/previewFixtures.js`)

All preview data is isolated inside `src/services/previewFixtures.js` and `src/adapters/previewDataAdapter.js`, tagged explicitly with `UI_PREVIEW_DEMO` or `SIMULATED_JOURNEY`, so Antigravity can cleanly swap in live MongoDB responses once `VITE_SPEEDTWIN_API_BASE_URL` is configured.
