# SpeedTwin V11 — Rural Road & Highway Safety Digital Twin

**Detect the Risk. Adapt the Speed. Prevent the Crash.**

**Hackathon:** Road Safety Innovation Challenge & Hackathon 2027, IIT Madras  
**Theme:** **Track 1 — Safer Speeds on Rural Roads and Highways**

> **Mandatory Engineering & Scientific Integrity Disclaimer:** SpeedTwin provides preliminary Safe System screening benchmarks, explainable speed advisories, infrastructure audit diagnostics, voluntary speed-compliance analytics, and stopping-sight-distance calculations—**not** legally enforceable speed limits, certified iRAP Star Ratings, automated metrological traffic fines, or camera/radar obstacle detection. All engineering treatments and speed-limit notifications require field verification and NHAI / State PWD approval. Real-world empirical validation across all 7 domains currently remains `NOT_EVALUATED` until independent field datasets are collected, and physical smartphone road-driving validation has not yet been conducted.

---

## 1. Theme & Problem Statement

Rural roads and undivided highways in India experience disproportionately severe crash outcomes driven by five interconnected gaps addressed by Track 1:

1. **Intelligent Speed Management:** Missing or unverified posted speed limits, abrupt transitions from high-speed rural highways into village/school frontages, and scarce rural live traffic probe coverage.
2. **Road Design & Infrastructure Safety:** Sharp horizontal curves, unchannelised rural junctions, absent paved shoulders, and unseparated pedestrian frontages.
3. **Low-Cost Enforcement:** Lack of affordable, privacy-preserving speed compliance screening where automated gantries are infeasible.
4. **Road Signage & Maintenance:** Uninventoried, faded, obstructed, or missing IRC:67 warning and regulatory signs.
5. **Night Visibility & Stopping Sight Distance:** Unlit rural conflict zones, adverse rainfall/fog visibility drops, and headlight reach deficits against required stopping sight distance (SSD).

**Primary Rural Demonstration Corridors (Tamil Nadu):**
- **NH-332 (ex-NH-36) Koliyanur – Valavanur:** 7.43 km, **76** contiguous ~100 m segments.
- **SH-58 Chengalpattu – Thirukazhukundram:** 10.454 km, **106** contiguous ~100 m segments.
- **Supplementary Urban Scalability Pilot:** Chennai hubs (Anna Salai, Ambattur, Guindy, etc., backend-ready).

---

## 2. Solution Overview (Seven Integrated Innovations)

1. **Dynamic Speed Intelligence:** Real destination routing (`POST /api/nav/routes`), ~100 m segmentation, strict 6-category speed separation (verified posted limit, OSM tag, observed traffic, predicted operating speed, experimental Safe System benchmark, live GPS), explainability (`GET /api/v10/speed/explain/:id`), and EN/TA driver voice guidance.
2. **RoadAudit (Design & Geometry):** Horizontal curvature deflection/radius analysis, Open-Meteo DEM terrain gradient proxy, persisted design assessments with engineer review (`POST /api/v9/roadaudit/assessments/:segmentId`), geotagged photo surveys, and hypothetical before/after design simulation (`POST /api/v9/roadaudit/simulate`).
3. **SpeedGuard (Low-Cost Enforcement):** Virtual point-to-point average-speed checkpoints, k-anonymous (`k >= 3` journeys) compliance heatmap, unknown-limit enforcement suppression, and patrol resource optimiser (`POST /api/v9/speedguard/enforcement-optimise`).
4. **SignAudit AI (Signage Intelligence):** Server-side Apache-2.0 `@tensorflow-models/coco-ssd` (8 generic road classes) + `tesseract.js` digit OCR (`POST /api/v9/signaudit/inspect`), mandatory human engineer verification gate (`POST /api/v9/signaudit/:id/verify`), and expected-vs-observed gap audits.
5. **NightSight (Night Visibility):** Exact NOAA Solar Declination twilight phases, live Open-Meteo weather/visibility, AASHTO/IRC Stopping Sight Distance calculator, paired Day/Twilight/Night comparison, honest `LIGHTING_UNKNOWN` states, and non-lux image brightness proxy.
6. **Budget-Constrained Intervention Optimisation:** Hypothetical Before/After Scenario Simulator (`POST /api/scenarios/evaluate` with canonical `TRT_*` treatment mapping) and Exact Dynamic Programming Multiple-Choice Knapsack (MCKP) Budget Optimiser (`POST /api/budget/optimise`) compared against 3 baselines.
7. **Self-Learning Rural Safety Digital Twin:** Frozen pre-intervention baselines (`POST /api/v10/self-learning/interventions`), lifecycle tracking, strict `VERIFIED_FIELD_DATA` vs `SIMULATED_DEMO` isolation, cosine similar-road matcher, drift detection, human-approved parameter candidates with rollback, and 7-domain Scientific Validation (`GET /api/v10/validation/comprehensive` + 7 field CSV templates).

---

## 3. Architecture

```text
React 19 + Vite 8 + Tailwind CSS 4 + Zustand + MapLibre GL 5.24.1 (final-frontend/, port 3000)
  ├── Code-split Pastel Editorial workspaces: Home, Overview, Explore, Live Drive, Analytics (9 tabs), Strategy (6 tabs), Reports (5 tabs), AuthModal
  ├── Dedicated V11 research/PWA routes: /offline, /field-validation, /intervention-learning
  └── Shared services: speedtwinApiClient.js (in-memory Bearer JWT), treatmentIdMapper.js, offline IndexedDB/SW engine, domain adapters
        │  HTTPS / REST JSON / Multipart (strict approved CORS + local dev LAN support)
        ▼
Express 4 + Socket.IO + Mongoose 8 Backend (server/, port 5000, 215 registered /api endpoints)
  ├── Security: Helmet, rate limiter (300 req/min), scrypt + HMAC-SHA256 JWT RBAC, Zod & Multer validation
  ├── Stability: Stable RoadSegment IDs preserved across re-analysis, lazy TF.js loading, request deduplication
  └── Storage & Providers: MongoDB Atlas (dev fallback: embedded MongoMemoryServer; E2E isolated via FORCE_MEMORY_DB=true)
                           TomTom Search/Routing/Traffic, OSM Overpass/Nominatim, OSRM, Open-Meteo, Esri Imagery
```

---

## 4. Setup, Execution & Testing (Windows PowerShell)

### Prerequisites
- Node.js `>= 20` (tested on `v26.13.1`) and `npm` (`npm.cmd` / `npx.cmd` on Windows PowerShell)
- Copy `.env.example` → `.env` (root) and `final-frontend/.env.example` → `final-frontend/.env`
- Never commit `.env` or place server-side secrets (`MONGODB_URI`, `TOMTOM_API_KEY`, `JWT_SECRET`, `ADMIN_BOOTSTRAP_KEY`) into `VITE_*` variables.

### Commands
```powershell
# 1. Install dependencies
npm.cmd install
npm.cmd install --prefix final-frontend

# 2. Run Backend (:5000) + Final Frontend (:3000) locally
npm.cmd run dev

# 3. Production build & TypeScript verification
npm.cmd run lint --prefix final-frontend
npm.cmd run build

# 4. Run full Vitest Unit + Integration suite (31 files, 143 tests, isolated in-memory MongoDB)
npm.cmd run test

# 5. Run full Final Frontend E2E + 4-Journey + Visual Parity suite (isolated ports 5057 / 4177, FORCE_MEMORY_DB=true)
npm.cmd run test:e2e:final

# 6. Run specialised V11 Playwright suites (Offline PWA, Field Validation, Self-Learning Digital Twin)
npm.cmd run test:offline
npm.cmd run test:field-validation
npm.cmd run test:intervention-learning
```

- **Local Frontend:** `http://localhost:3000`
- **Local Backend API & Health Check:** `http://localhost:5000/api/health`
- **Master V11 Postman Collection (secret-free):** [`docs/postman/SpeedTwin_V11_Master_Complete.postman_collection.json`](docs/postman/SpeedTwin_V11_Master_Complete.postman_collection.json)
- **Manual Testing Guide:** [`docs/V11_FINAL_MANUAL_TESTING_GUIDE.md`](docs/V11_FINAL_MANUAL_TESTING_GUIDE.md)

---

## 5. Datasets & External Providers

| Dataset / Provider | Scope | Classification | Licence / Attribution |
|---|---|---|---|
| `datasets/cached/tn_nh36_koliyanur_valavanur.osm.json` | NH-332 (76 segs, 7.43 km) | `CACHED_REAL_DATA` | © OpenStreetMap contributors (ODbL 1.0) |
| `datasets/cached/tn_sh58_chengalpattu_thirukazhukundram.osm.json` | SH-58 (106 segs, 10.454 km) | `CACHED_REAL_DATA` | © OpenStreetMap contributors (ODbL 1.0) |
| `datasets/cached/tn_villupuram_rural_pilot.osm.json` | Expanded Villupuram rural road network | `CACHED_REAL_DATA` | © OpenStreetMap contributors (ODbL 1.0) |
| `datasets/cached/chennai_*.osm.json` (8 hubs) | Supplementary Chennai urban pilot | `CACHED_REAL_DATA` | © OpenStreetMap contributors (ODbL 1.0) |
| `country-packs/india.json` | 17 IRC/WHO/iRAP treatments & Safe System rules | `DERIVED_ESTIMATE` | IRC:73 / IRC:67 / IRC:99 / WHO / iRAP references |
| TomTom Search v2, Routing v1, Traffic Flow v4 | Live geocoding, routing & traffic flow | `LIVE_PROVIDER_DATA` | TomTom Developer Terms |
| Open-Meteo Weather & Elevation APIs | Live weather, visibility & DEM terrain proxy | `LIVE_PROVIDER_DATA` | CC-BY 4.0 Open-Meteo |
| Esri World Imagery | Satellite basemap tiles | `LIVE_PROVIDER_DATA` | Esri, Maxar, Earthstar Geographics |

---

## 6. Verified Results & Honest Limitations

- **API Verification:** 132 / 132 backend endpoints audited in isolation with 0 HTTP 500 errors and full RBAC/validation checks.
- **Performance Optimisations (Phase 0 & 0.5):**
  - Cold Ambattur → Tiruvallur route + safety analysis reduced from `16.57 s` to `7.80 s` (warm cached `< 50 ms`).
  - Frontend entry JS bundle reduced by **86.5%** via code splitting (`4,023.67 kB` → `543.21 kB`; `159.87 kB` gzip).
  - Lazy TensorFlow.js loading cut backend cold startup from `~14 s` to `< 1 s`.
- **Honest Limitations:**
  - All 7 scientific validation domains currently stand at `NOT_EVALUATED` (`0` independent field speed observations, `0` authorised historical crash records, `0` verified post-implementation outcomes on Atlas).
  - SignAudit AI uses generic pretrained COCO-SSD + Tesseract OCR; dedicated IRC:67 Indian traffic sign detection is planned for future phases.
  - Navigation was verified using live routing providers and deterministic simulated GPS traces; physical smartphone road-driving validation has not yet been conducted.
  - Live Vercel preview (`https://speed-twin.vercel.app/`) requires a deployed public backend (`render.yaml`) and `VITE_SPEEDTWIN_API_BASE_URL` configuration to exit preview mode (see [`docs/V11_PHASE_0_5_INTEGRATION_REPORT.md`](docs/V11_PHASE_0_5_INTEGRATION_REPORT.md)).

---

## 7. Demo, Live Deployment & Documentation Links

- **Live Frontend Deployment:** `https://speed-twin.vercel.app/` *(currently preview-only pending public backend URL configuration)*
- **Demo Video:** _[Pending recording — add YouTube / Drive link before final submission]_
- **Pitch Deck:** _[Pending upload — add Slides / PDF link before final submission]_
- **V11 Audit & Engineering Reports (`docs/`):**
  - [`docs/V11_PHASE0_MASTER_AUDIT.md`](docs/V11_PHASE0_MASTER_AUDIT.md)
  - [`docs/V11_PHASE_0_5_INTEGRATION_REPORT.md`](docs/V11_PHASE_0_5_INTEGRATION_REPORT.md)
  - [`docs/V11_FEATURE_STATUS_MATRIX.md`](docs/V11_FEATURE_STATUS_MATRIX.md)
  - [`docs/V11_API_TEST_REPORT.md`](docs/V11_API_TEST_REPORT.md)
  - [`docs/V11_HACKATHON_READINESS.md`](docs/V11_HACKATHON_READINESS.md)
  - [`docs/V11_MANUAL_TESTING_GUIDE.md`](docs/V11_MANUAL_TESTING_GUIDE.md)

---

## 8. Team Contributions

Based on verified repository commit history (expand role descriptions before final submission):

- **`vishnupriyan659`** — Core MERN architecture, V7–V10 backend modules, Tailwind/UI visual verification & V11 Phase 0 / 0.5 stability audits.
- **`vakeer56`** — Repository structure refactor, LAN network access & CORS configuration, Docker/Compose setup.
- **`Harshini V` (`itsharshini07-code`)** — Independent frontend theme exploration on branch `origin/graphite-lime-theme`.
