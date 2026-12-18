# SpeedTwin v9 — Integrated Rural Road and Highway Safety Intelligence & Proactive Speed Management System

**Detect the Risk. Adapt the Speed. Prevent the Crash.**

**Hackathon:** Road Safety Innovation Challenge & Hackathon 2027, IIT Madras  
**Theme:** **PS1 — Safer Speeds on Rural Roads and Highways** (Unifying Speed Management, Road Design, Low-Cost Enforcement, Signage, and Night Visibility)

> **Mandatory Engineering & Safety Disclaimer:** SpeedTwin v9 provides preliminary Safe System screening benchmarks, infrastructure audit diagnostics, voluntary speed-compliance advisories, and stopping-sight-distance calculations—**not** legally enforceable speed limits, certified iRAP Star Ratings, automated metrological traffic fines, or live camera/radar obstacle detection. All engineering and speed-limit changes require field verification and NHAI / State PWD sign-off.

---

## 1. Rural Road Safety Problem & Unified Five-Module Architecture

Rural highways and village-traversing corridors in India experience severe speed-mismatch fatalities where 80–100 km/h highway geometry meets undivided village ribbon settlements, unlit T-junctions, schools, agricultural access roads, and unverified signage.

SpeedTwin v9 unifies **all five PS1 focus areas** inside a single **MERN + Geospatial + Pretrained Computer Vision** platform sharing one 100 m road-segment topology, one attribute-level Evidence Ledger, and one **De-Correlated Unified Risk Engine**:

1. **Module 1 — Speed Intelligence (`/speed-intelligence`):**
   - Audited TomTom Flow v4 rural coverage (`zoom=14`, `<= 90 m` snap gate: `13/18` covered, `5/18` `LIVE_TRAFFIC_UNAVAILABLE`).
   - Six-category speed separation: Verified Legal Limit, OSM Recorded Limit, Live Device GPS Speed, Provider Traffic Flow, Bayesian Operating-Speed Estimate, and Preliminary Safe-Speed Benchmark.
   - **Continuous Speed Zones** (grouping 100 m analysis segments so drivers are never advised to oscillate speed every 100 m) and **High-to-Low Speed Transition Zones** approaching settlements.
2. **Module 2 — RoadAudit (`/roadaudit`):**
   - Explicit functional alignment distinction for the **Villupuram Rural Safety Pilot** (`962` real OSM roads, `324.88 km`), separating the **April 2025 upgraded four-lane NH-332 bypass** (`37.231 km`) from the **bypassed Koliyanur–Valavanur settlement highway** (`7.367 km`), **connecting NH-36** (`20.222 km`), **rural village connectors** (`43.832 km`), and **village internal habitation streets** (`213.748 km`), alongside **SH-58 Chengalpattu–Thirukazhukundram** (`10.454 km`, `106` segments).
   - Automated horizontal curve, successive curve, hairpin, and junction screening (`CONFIRMED_ABSENT` vs `UNKNOWN` missing attributes), geotagged photo/video-frame survey ingestion, **Before-and-After Rural Road Design Simulator** (`HYPOTHETICAL ENGINEERING SCENARIO`), and CSV export.
3. **Module 3 — SpeedGuard (`/speedguard` & `/drive`):**
   - Cooldown-gated smartphone alerts distinguishing `POSTED_LIMIT_EXCEEDED`, `ADVISORY_BENCHMARK_EXCEEDED`, and `POSTED_LIMIT_UNKNOWN`, plus kinematic speed-sensitive advance warning lead distances.
   - **Virtual Point-to-Point Average-Speed Checkpoints** (`v = d/t × 3.6`) with strict route-deviation, GPS-gap (`> 35 s`), and horizontal-accuracy (`> 55 m`) quality gates.
   - Independent-journey compliance analytics (`20` pings from `1` vehicle = `1` journey; `< 3` journeys displayed neutrally as `INSUFFICIENT_DATA_NEUTRAL`), **Patrol Beat Resource Optimiser** vs 3 baselines, and **ODbL-clean IndexedDB Offline Rural Safety Packs**.
4. **Module 4 — SignAudit AI (`/signaudit`):**
   - Server-side **Apache-2.0 `@tensorflow-models/coco-ssd` (`lite_mobilenet_v2`)** + `jpeg-js`/`pngjs` RGB tensor decoding + **`tesseract.js` v5 numeric speed-limit OCR**, with an isolated sample benchmark generator (`isSampleDemo: true` never pollutes real rural segments).
   - Mandatory **Human Engineer Verification Gate** (`PENDING_HUMAN_VERIFICATION` -> `SIGN_VERIFIED`) before updating `PostedSpeedLimit`, evidence-honest gap screening (`SIGN_NOT_OBSERVED` / `INSUFFICIENT_SURVEY_COVERAGE` vs `POSSIBLE_SIGNAGE_GAP`), maintenance task workflow, and PDF/CSV audit exports.
5. **Module 5 — NightSight (`/nightsight`):**
   - Exact **NOAA Solar Declination Calculator** (Villupuram Civil Dawn, Sunrise, Sunset, Civil Dusk IST) + scenario toggle (`ACTUAL`, `DAYTIME`, `TWILIGHT`, `NIGHTTIME`).
   - Live **Open-Meteo Weather Feed** (CC-BY 4.0, 30-min MongoDB cache, noting atmospheric visibility ≠ geometric roadway sight distance).
   - Honest `LIGHTING_UNKNOWN` default when OSM `lit=*` is unmapped (zero blanket nighttime multiplier), road-marking visual inspection, and interactive **IRC:73 Stopping Sight Distance (SSD) Physics Calculator** (`v = V/3.6`, `d = v·t_r + v²/(2·g·f)`).

- **Secondary Urban Scalability Demo (`/chennai`):** Preserves the complete v8 Chennai City Live Traffic & Signal Mapping pilot (8 hubs, TomTom Flow Tiles v4, live incident filtering, `LIVE_SIGNAL_STATUS_UNAVAILABLE` signal honesty) under a secondary navigation switch.

---

## 2. Technology Stack (Strict MERN)

- **Frontend:** React 18, Vite 6, Tailwind CSS, Zustand, MapLibre GL JS, Recharts, Lucide Icons, `idb` (IndexedDB Offline Safety Packs), Service Worker (`client/public/sw.js`).
- **Backend:** Node.js (`>= 20`), Express 4, MongoDB & Mongoose (35 models with `2dsphere` indexes + automatic `mongodb-memory-server` development fallback), Socket.IO, Turf.js, `@tensorflow/tfjs` + `@tensorflow-models/coco-ssd`, `tesseract.js`, `jpeg-js`, `pngjs`, PDFKit, Multer, Helmet, Zod.
- **Testing:** Vitest + Supertest (`47/47` unit & integration tests) and Playwright (`msedge` E2E verification).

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
# 1. Install workspace dependencies
npm.cmd install

# 2. Launch SpeedTwin v9 (Express API on :5000 + React Vite UI on :5173)
npm.cmd run dev

# 3. Production build & automated test suites
npm.cmd run build
npm.cmd run test
npx.cmd playwright test
```

- **Villupuram Rural Road Safety Command Centre:** `http://localhost:5173/`
- **Live Drive Mode (Mobile & Desktop):** `http://localhost:5173/drive`
- **Urban Scalability Demo (Chennai Live Traffic):** `http://localhost:5173/chennai`
- **Backend Health Endpoint (`v9.0.0`):** `http://localhost:5000/api/health`
