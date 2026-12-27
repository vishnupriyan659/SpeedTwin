<div align="center">

# 🚦 SpeedTwin V11

### Detect the Risk. Adapt the Speed. Prevent the Crash.

**Rural Road & Highway Safety Digital Twin**

<img src="final-frontend/public/assets/aistudio/Tamil_Nadu_Highway_Junction_Preview_2d8b4cdd.png" width="100%" alt="SpeedTwin conceptual road safety illustration">

<sub>Illustrative concept visual</sub>

<br>

[![Live Prototype](https://img.shields.io/badge/Launch-Live_Prototype-E75480?style=for-the-badge)](https://speedtwin.vercel.app/)
![React](https://img.shields.io/badge/React-Frontend-61DAFB?style=for-the-badge)
![Node.js](https://img.shields.io/badge/Node.js-Backend-339933?style=for-the-badge)
![MongoDB](https://img.shields.io/badge/MongoDB-Database-47A248?style=for-the-badge)

**Team KRATOS | Chennai Institute of Technology**

**Road Safety Hackathon 2027 — Track 01: Safer Speeds**

</div>

---# SpeedTwin V11 — Rural Road & Highway Safety Digital Twin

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

### Geographic Coverage

SpeedTwin is designed for rural roads, village roads, state highways
and national highways across Tamil Nadu.

Users can search for an origin and destination, generate routes,
analyse road segments and identify upcoming safety concerns using
available geospatial and routing data.

NH-332 and SH-58 serve as detailed pilot corridors for demonstrating
and evaluating the system.

The platform is designed for nationwide scalability across India,
subject to routing availability, local data coverage and engineering
verification.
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
### Prototype Showcase

Development screenshots showing the earlier V11 interface.

| Corridor Risk Intelligence | Digital Twin |
|---|---|
| ![Overview](docs/screenshots/v11-phase0-local-1920-overview.png) | ![Digital Twin](docs/screenshots/v11-phase05-1920-digital-twin.png) |

| Predictive Navigation | Scientific Validation |
|---|---|
| ![Live Drive](docs/screenshots/v11-phase0-local-1920-live-drive.png) | ![Validation](docs/screenshots/v11-phase0-local-1920-validation.png) |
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

## 6. Technical Results, Scientific Validation & Limitations

SpeedTwin V11 has undergone backend testing, frontend integration
testing, predictive navigation benchmarking, offline functionality
verification and responsive layout testing.

### 6.1 Final Prototype Verification

| Evaluation | Result |
|---|---|
| Registered Backend API Endpoints | 215 |
| Backend Unit and Integration Tests | 143/143 Passed |
| Backend Test Files | 31/31 Passed |
| Final Frontend Integration Tests | 4/4 Passed |
| Offline Navigation Tests | 2/2 Passed |
| Field Validation Workspace Tests | 1/1 Passed |
| Self-Learning Digital Twin Tests | 1/1 Passed |
| TypeScript Verification | Passed |
| Production Build | Passed |
| MongoDB Atlas Connectivity | Verified locally |
| Responsive Compatibility | Desktop, Tablet and Mobile |

These results are documented in the final integration report.
Backend automated tests used an isolated in-memory MongoDB database.

### 6.2 Scientific Experiments and Baseline Comparison

| Evaluation Metric | Conventional Baseline | SpeedTwin V11 |
|---|---:|---:|
| Simulated GPS Map-Matching Accuracy | 90.91% | 100% |
| Parallel-Road False-Snap Rate | 100% | 0% |
| Incorrect Numeric Guidance under Degraded GPS Accuracy | 100% | 0% |
| Hazard Warning Lead-Time Adequacy | 0% | 60% |
| Duplicate Hazard Cluster Alerts | 1 | 0 |

The navigation experiments were conducted using 44 simulated GPS
fixes across 10 predefined scenarios. These results establish
performance under controlled experimental conditions.

### 6.3 Tamil Nadu Coverage and Nationwide Scalability

- Primary deployment focus: Tamil Nadu.
- Supports destination-based journey planning and dynamic road
  segmentation across supported routes.
- Covers rural roads, village roads, state highways and national highways.
- 182 stored road segments across two detailed pilot corridors.
- Additional journeys tested beyond the stored pilot corridors.
- Designed for district-wise and state-wise expansion across India.

The platform uses reusable safety assessment algorithms, geospatial
datasets and configurable road safety rules to support expansion
without rebuilding the entire system for each location.
### 6.4 Additional V11 Capabilities

- Predictive hazard warnings and GPS map matching.
- Tamil and English voice guidance.
- Route alternatives and automatic rerouting.
- Offline navigation packages and reconnection synchronisation.
- Scientific evidence collection and statistical evaluation.
- Intervention monitoring and model version governance.
- Budget-constrained road safety improvement planning.
- Evidence provenance and transparent uncertainty reporting.

### 6.5 Scientific Limitations

- Physical smartphone road-driving trials remain pending.
- All seven empirical validation domains remain NOT_EVALUATED
  pending independent field observations.
- Simulated benchmark results do not establish real-world crash
  reduction or nationwide navigation accuracy.
- SignAudit AI uses generic object detection and OCR with human
  verification. Dedicated IRC:67 classification requires further
  model development and validation.
- NightSight uses weather, terrain and image-based proxies where
  direct field measurements are unavailable.
- Engineering interventions and regulatory speed-limit decisions
  require authorised professional review and approval.

### 6.6 Reproducible Evidence

- [Final Integration Report](docs/V11_FINAL_INTEGRATION_REPORT.md)
- [Frontend Integration Matrix](docs/V11_FINAL_FRONTEND_INTEGRATION_MATRIX.md)
- [Scientific Methodology](docs/V11_SCIENTIFIC_METHODOLOGY.md)
- [Navigation Benchmark Results](docs/V11_NAVIGATION_BENCHMARK_RESULTS.md)
- [Field Data Collection Protocol](docs/V11_FIELD_DATA_COLLECTION_PROTOCOL.md)
- [Manual Testing Guide](docs/V11_FINAL_MANUAL_TESTING_GUIDE.md)
- [Master Postman Collection](docs/postman/SpeedTwin_V11_Master_Complete.postman_collection.json)

---
## 7. Demo, Pitch and Deployment Links

| Resource | Access Link |
|---|---|
| Live Prototype | [Launch SpeedTwin](https://speedtwin.vercel.app/) |
| Source Code | [GitHub Repository](https://github.com/vishnupriyan659/SpeedTwin) |
| Demo Video & Pitch Presentation | [View Submission Materials](https://drive.google.com/drive/folders/148xAmVhR5P6To7gVRfGlT2j2PMKDwqxF) |

---

---

## 8. Team Contributions

**Team KRATOS — Chennai Institute of Technology**

| Team Member | Individual Contribution |
|---|---|
| Harshini V — Team Lead | Frontend development, interactive maps, navigation interface, responsive layouts and user experience |
| Vishnu Priyan P | Backend architecture, API development, MongoDB integration, road safety algorithms, scientific validation and automated testing |
| Varun M | Road safety research, dataset selection, evidence review and application deployment |
| Sayeeda Banu S | Research, idea development, innovation refinement, documentation and pitch presentation |

---

**SpeedTwin V11 — Detect the Risk. Adapt the Speed. Prevent the Crash.**
