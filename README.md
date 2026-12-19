# SpeedTwin V10 — Self-Learning Rural Road Safety Digital Twin

**Detect the Risk. Adapt the Speed. Prevent the Crash.**

**Hackathon:** Road Safety Innovation Challenge & Hackathon 2027, IIT Madras  
**Theme:** **PS1 — Safer Speeds on Rural Roads and Highways** (Unifying Dynamic Speed Management, Road Design, Low-Cost Enforcement, Signage Intelligence, Night Visibility, Budget Optimisation, and Self-Learning Digital Twin)

> **Mandatory Engineering & Safety Disclaimer:** SpeedTwin V10 provides preliminary Safe System screening benchmarks, explainable speed advisories, infrastructure audit diagnostics, voluntary speed-compliance analytics, and stopping-sight-distance calculations—**not** legally enforceable speed limits, certified iRAP Star Ratings, automated metrological traffic fines, or real-time camera/radar obstacle detection. All engineering and speed-limit changes require field verification and NHAI / State PWD sign-off. Empirical real-world accuracy across all seven validation domains remains `NOT_EVALUATED` until independent field observations are collected.

---

## 1. Unified Seven-Innovation MERN Architecture

SpeedTwin V10 integrates the redesigned **`new-frontend/`** (Midnight-Teal Authority Workspace + Permanent Daytime Live Drive Map) with the audited **Express + MongoDB + Geospatial + Pretrained CV backend (`server/`, 132 registered API endpoints)**:

1. **Dynamic Speed Intelligence:** Real destination routing (`POST /api/nav/routes` via OSRM + Overpass POIs + Open-Meteo elevation), ~100 m rural highway segmentation, 6-category speed separation, explainable safe-speed benchmarks (`GET /api/v10/speed/explain/:id`), GPS progression, and English/Tamil voice advisories.
2. **RoadAudit (Design & Geometry):** Horizontal curvature & live Open-Meteo SRTM elevation slope assessment (`POST /api/v9/roadaudit/assessments/:segmentId`), human engineering review (`POST .../review`), and geotagged field survey uploads (`POST /api/v9/roadaudit/surveys`).
3. **SpeedGuard (Low-Cost Enforcement):** Virtual point-to-point average-speed checkpoints (`POST /api/v9/speedguard/checkpoints`), k-anonymous (`>= 3` independent journeys) compliance heatmap (`GET /api/v9/speedguard/heatmap/:corridorId`), and patrol deployment planning.
4. **SignAudit AI (Signage Intelligence):** Server-side Apache-2.0 `@tensorflow-models/coco-ssd` + `tesseract.js` OCR image inspection (`POST /api/v9/signaudit/inspect`), human engineer verification gate (`POST /api/v9/signaudit/:id/verify`), and signage inventory/gap audits.
5. **NightSight (Night Visibility):** Exact NOAA Solar Declination twilight phases + live Open-Meteo weather (`GET /api/v9/nightsight/context`), paired Day/Twilight/Night IRC:73 Stopping Sight Distance comparison (`GET /api/v9/nightsight/day-night-compare/:segmentId`), honest `LIGHTING_UNKNOWN` handling, and road-marking upload.
6. **Intervention & Budget Optimisation:** Hypothetical Before/After Scenario Simulator (`POST /api/scenarios/evaluate`) and Multiple-Choice Knapsack Budget Optimiser (`POST /api/budget/optimise`, strictly enforcing financial caps).
7. **Self-Learning Rural Safety Digital Twin:** Frozen pre-intervention baselines (`POST /api/v10/self-learning/interventions`), lifecycle tracking, Evidence-Gated Knowledge Base (`INSUFFICIENT_SAMPLE` gating), adaptive parameter candidates with RBAC approval & versioned rollback (`POST .../rollback`), MongoDB `AuditLog` persistence, and 7-domain Scientific Validation (`GET /api/v10/validation/comprehensive` + 7 CSV field templates).

### Frontend Applications
- **Primary Frontend (`new-frontend/`, port `3000`):** React 19, Vite 8, Tailwind CSS 4, MapLibre GL JS, Recharts, Zustand, Motion.
- **Legacy Frontend Backup (`client/`, port `5173`):** Preserved completely untouched for backward compatibility (`npm.cmd run dev:legacy`).

---

## 2. Technology Stack (Strict MERN)

- **Frontend:** React 19, Vite 8, Tailwind CSS 4, Zustand, MapLibre GL JS, Recharts, Lucide Icons, Motion, jsPDF.
- **Backend:** Node.js (`>= 20`), Express 4, MongoDB & Mongoose (`2dsphere` geospatial indexes + development `mongodb-memory-server` fallback; production strictly forbids fallback), Socket.IO, Turf.js, `@tensorflow/tfjs` + `@tensorflow-models/coco-ssd`, `tesseract.js`, `jpeg-js`, `pngjs`, PDFKit, Multer, Helmet, Zod, JWT + scrypt RBAC.
- **Testing:** Vitest + Supertest backend integration suite (`14` test files) and Playwright Chromium E2E tests (`tests/e2e/newFrontendIntegration.spec.js`).

---

## 3. Genuine Application Screenshots (SpeedTwin v9)

| Villupuram Rural Road Safety Command Centre (`/`) | Unified 5-Tab Road Segment Inspector |
| :---: | :---: |
| ![Rural Command Centre](docs/screenshots/v9-01-rural-command-centre.png) | ![Unified Segment Inspector](docs/screenshots/v9-02-unified-segment-inspector.png) |

| Command Centre — Layer 5: Night Visibility | Module 1 — Speed Intelligence & Rural Traffic Audit |
| :---: | :---: |
| ![Night Layer](docs/screenshots/v9-03-command-centre-night-layer.png) | ![Speed Intelligence](docs/screenshots/v9-04-speed-intelligence.png) |

| Module 2 — RoadAudit Rural Geometry & Alignment Roles | Module 2 — Before-and-After Road Design Simulator |
| :---: | :---: |
| ![RoadAudit](docs/screenshots/v9-05-roadaudit-geometry.png) | ![Design Simulator](docs/screenshots/v9-06-roadaudit-design-simulator.png) |

| Module 3 — SpeedGuard Virtual Average-Speed Checkpoints | Module 3 — Patrol Beat Optimiser & IndexedDB Offline Pack |
| :---: | :---: |
| ![SpeedGuard Checkpoints](docs/screenshots/v9-07-speedguard-checkpoints.png) | ![Patrol Optimiser](docs/screenshots/v9-08-speedguard-patrol-optimiser.png) |

| Module 4 — SignAudit AI Geospatial Gap Screening | Module 4 — Pretrained CV + Tesseract OCR Sign Benchmark |
| :---: | :---: |
| ![SignAudit Gap Map](docs/screenshots/v9-09-signaudit-gap-map.png) | ![SignAudit CV Inference](docs/screenshots/v9-10-signaudit-cv-inference.png) |

| Module 5 — NightSight Solar, Open-Meteo & Lighting Honesty | Module 5 — Stopping Sight Distance (SSD) Physics Calculator |
| :---: | :---: |
| ![NightSight Overview](docs/screenshots/v9-11-nightsight-solar-weather.png) | ![NightSight SSD Calculator](docs/screenshots/v9-12-nightsight-ssd-calculator.png) |

| VoI Field Verification Queue & Live Recalculation | 5-Category MCKP Infrastructure Budget Optimiser |
| :---: | :---: |
| ![Verification Queue](docs/screenshots/v9-13-verification-queue.png) | ![MCKP Budget Optimiser](docs/screenshots/v9-14-mckp-budget-optimiser.png) |

| Dataset Gate & Authorised Historical Crash Alignment | Five-Module PS1 Scientific Validation Suite |
| :---: | :---: |
| ![Datasets & Crashes](docs/screenshots/v9-15-datasets-crash-import.png) | ![Scientific Validation](docs/screenshots/v9-16-scientific-validation.png) |

| Mobile Live Drive Mode (SpeedGuard + NightSight + Offline Strip) | Secondary Urban Scalability Demo (`/chennai`) |
| :---: | :---: |
| ![Live Drive Mobile](docs/screenshots/v9-17-live-drive-mobile.png) | ![Chennai Urban Demo](docs/screenshots/09-chennai-city-pilot.png) |

---

## 4. Documentation Index (`docs/`)

- [`docs/PS1_ALIGNMENT.md`](docs/PS1_ALIGNMENT.md) — IIT Madras Hackathon 2027 PS1 alignment across all 5 focus areas
- [`docs/PS1_IMPLEMENTATION_MATRIX.md`](docs/PS1_IMPLEMENTATION_MATRIX.md) — Module-by-module implementation & verification status table
- [`docs/VILLUPURAM_RURAL_PILOT.md`](docs/VILLUPURAM_RURAL_PILOT.md) — Real Villupuram 962-road OSM dataset, April 2025 NH-332 4-lane bypass vs settlement corridor analysis & TomTom rural coverage audit
- [`docs/RESEARCH_REFERENCES.md`](docs/RESEARCH_REFERENCES.md) — Verified citations & licensing notes (Team 5S, Coropulis et al. 2025, iRAP/AiRAP, GUARDIA, Etika et al. 2021, MTSD vs Apache-2.0 TF.js, Paul & Arkatkar 2025)
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Unified MERN + De-Correlated Risk Engine & 35-collection schema diagram
- [`docs/DATA_PROVENANCE.md`](docs/DATA_PROVENANCE.md) — Seven-tier provenance model, ODbL/CC-BY/Apache-2.0 attribution & offline caching rules
- [`docs/VALIDATION_REPORT.md`](docs/VALIDATION_REPORT.md) — Automated test results (`47/47` Vitest + Playwright E2E) & honest `NOT_EVALUATED` field disclosures
- [`docs/RURAL_DEMO_SCRIPT.md`](docs/RURAL_DEMO_SCRIPT.md) — 4-minute judge demonstration walkthrough
- [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) — Full route-by-route platform guide
- [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md) — Granular engineering status ledger & remaining field-validation items

---

## 5. Installation, Testing & Local Launch Commands (Windows PowerShell)

```powershell
# 1. Install workspace + primary frontend dependencies
npm.cmd install
npm.cmd install --prefix new-frontend

# 2. Launch SpeedTwin V10 (Express API on :5000 + primary new-frontend on :3000)
npm.cmd run dev

# Optional: Launch legacy backup frontend (client/ on :5173)
npm.cmd run dev:legacy

# 3. Production build & automated test suites
npm.cmd run build
npm.cmd run test
npm.cmd run test:e2e:new
```

- **SpeedTwin V10 Primary Web Application (`new-frontend/`):** `http://localhost:3000/`
- **Backend API & Health Endpoint (`132` registered endpoints):** `http://localhost:5000/api/health`
- **Postman Collection:** [`docs/postman/SpeedTwin_Backend.postman_collection.json`](docs/postman/SpeedTwin_Backend.postman_collection.json)
- **Final Frontend–Backend Integration Report:** [`docs/FINAL_FRONTEND_BACKEND_INTEGRATION_REPORT.md`](docs/FINAL_FRONTEND_BACKEND_INTEGRATION_REPORT.md)
