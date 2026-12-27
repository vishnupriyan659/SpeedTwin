# SpeedTwin V11

**Detect the Risk. Adapt the Speed. Prevent the Crash.**

Rural Road & Highway Safety Digital Twin

**Team KRATOS · Chennai Institute of Technology · Road Safety Hackathon 2027 · Track 01**

[Open SpeedTwin](https://speedtwin.vercel.app/) · [Watch the demo and view the pitch deck](https://drive.google.com/drive/folders/148xAmVhR5P6To7gVRfGlT2j2PMKDwqxF) · [Testing guide](docs/V11_FINAL_MANUAL_TESTING_GUIDE.md) · [Postman API Collection](docs/postman/SpeedTwin_V11_Master_Complete.postman_collection.json)

A driver approaching a school needs an early warning. A road engineer needs to know why that stretch deserves a closer look. SpeedTwin gives both of them a view of the same road segment.

<p align="center">
  <img src="./speedtwin-preview.gif" width="100%" alt="SpeedTwin V11 animated application introduction">
</p>

> **Prototype status:** Working, integrated research prototype. Speed advice is advisory; it does not replace legally posted limits or an approved engineering design. Software tests and controlled experiments are complete for the reported runs; independent physical validation is the next pilot step.

---

## 1. Theme and problem

**Track 01 — Safer Speeds on Rural Roads and Highways.**

An open highway in Tamil Nadu can become a village street, school frontage, or uncontrolled junction within a few hundred metres. A single posted speed limit—where one even exists—cannot reflect sharp horizontal curves, pedestrian activity, rain, or unlit night crossings along a journey.

### Why this matters
- **Statewide road safety burden:** Tamil Nadu recorded **64,105 road crashes and 17,884 fatalities in 2022**, according to [MoRTH, Road Accidents in India 2022](https://morth.nic.in/sites/default/files/RA_2022_30_Oct.pdf). These are statewide totals, not counts attributed to our individual segments.
- **Severe Rural Data Sparsity (Measured in SpeedTwin Audits):**
  - Across **18 probed rural road locations** in Villupuram & Chengalpattu, **27.8% (`5/18`)** had **no live TomTom traffic flow coverage** ([rural_traffic_coverage_audit.json](datasets/cached/rural_traffic_coverage_audit.json)).
  - On **SH-58 (`106` segments)**, the initial OpenStreetMap snapshot had substantial gaps, including missing speed-limit and lighting tags. Missing map tags are not evidence that a physical feature is absent.
- **Rural connectivity & fragmented safety evidence:** Rural highway corridors experience intermittent mobile data where online-only navigation fails, while agencies hold speed surveys, road geometry records, signage inspections, and crash records in separate silos—making it difficult to prioritise inspections and capital works.
- **Five Track 1 Operational Gaps Addressed:** (1) Intelligent speed management across highway-to-village transitions, (2) Road design & geometric hazard screening, (3) Low-cost privacy-preserving enforcement planning, (4) Road signage & maintenance auditing, and (5) Night visibility & stopping sight distance (SSD)—extended with (6) Budget-constrained intervention optimisation and (7) A governed, self-learning digital twin.

---

## 2. Solution overview

SpeedTwin divides supported routes and corridors into contiguous, approximately 100-metre segments. Drivers receive context-aware, advance hazard guidance (online or offline), while road safety engineers inspect the underlying evidence, prioritise inspections and budgets, and evaluate implemented treatments through a closed-loop digital twin.

Unlike conventional turn-by-turn navigation apps that focus on shortest travel time and rely on continuous connectivity, SpeedTwin unifies **driver-facing predictive speed guidance** with **evidence-gated rural road auditing, capital budget optimisation, and governed post-intervention evaluation** on the same 100-metre segment model. All modules in the table below are implemented in the working software prototype; independent physical field validation and formal government crash-database linkage (iRAD/eDAR) remain planned pilot milestones.

| Innovation / Workspace | What Drivers & Engineers Can Do | Key Backend Services / Routes |
| --- | --- | --- |
| **Speed Intelligence & Predictive Live Drive** | Origin-to-destination routing across Tamil Nadu, strict 6-category speed separation (verified limit, OSM tag, observed traffic, predicted V85, experimental benchmark, live GPS), adaptive kinematic hazard warnings, EN/TA voice guidance, and automatic off-route rerouting. | `POST /api/nav/routes`, `POST /api/nav/sessions`, `GET /api/v10/speed/explain/:id` |
| **Offline Rural Navigation PWA (`/offline`)** | Download licence-clean ODbL 1.0 corridor/route packs (`~26–85 KB`, SHA-256 verified) into IndexedDB for dead-zone GPS matching, local hazard alerts, zero-tile SVG fallback, and automatic reconnect sync. | `GET /api/v11/offline/packages/corridor/:id`, `POST /api/v11/offline/sync/observations` |
| **RoadAudit** | Screen horizontal curvature, junctions, Open-Meteo DEM terrain proxy, and rural POIs; log geotagged field surveys; run hypothetical before/after design simulations. | `GET /api/v9/roadaudit/assessments`, `POST /api/v9/roadaudit/simulate` |
| **SpeedGuard** | Configure virtual point-to-point speed checkpoints, inspect k-anonymous (`k >= 3` journeys) compliance heatmaps with unknown-limit suppression, and optimise patrol deployment. | `GET /api/v9/speedguard/heatmap/:corridorId`, `POST /api/v9/speedguard/enforcement-optimise` |
| **SignAudit AI** | Inspect road photographs using server-side COCO-SSD + Tesseract OCR, audit expected-vs-observed signage gaps, and enforce mandatory human engineer sign verification. | `POST /api/v9/signaudit/inspect`, `POST /api/v9/signaudit/:id/verify`, `GET /api/v9/signaudit/gap-audit/:corridorId` |
| **NightSight** | Combine NOAA solar twilight phases, Open-Meteo live/ERA5 historical weather, and IRC:73/AASHTO Stopping Sight Distance (SSD) without fabricating missing street lighting (`LIGHTING_UNKNOWN`). | `GET /api/v9/nightsight/context`, `POST /api/v9/nightsight/stopping-distance`, `GET /api/v11/phase2/weather/historical` |
| **Budget Optimiser & Strategy Comparison** | Compare 5 capital allocation strategies—including Exact Dynamic Programming (MCKP) and Conservative Lower-95%-CI uncertainty-aware optimisation—within custom INR budgets. | `POST /api/budget/optimise`, `POST /api/v11/digital-twin/budget/compare` |
| **Governed Self-Learning Digital Twin (`/intervention-learning`)** | Track 15-state intervention lifecycles, freeze immutable SHA-256 baselines, evaluate outcomes via Matched-Control Difference-in-Differences (DiD), apply Empirical-Bayes shrinkage, and enforce 13-gate human approval + atomic rollback. | `/api/v11/digital-twin/*`, `/api/v10/self-learning/*` |
| **Field Validation Studio (`/field-validation`)** | Smartphone-only passenger data collection, 14-check non-destructive QC, 7 domain CSV templates, self-approval blocking (`HTTP 403`), and reproducible statistical & ablation reporting. | `/api/v11/field-validation/*`, `/api/v11/validation/*` |
| **Reports & Exports** | Generate downloadable PDF, CSV, and JSON corridor safety reports, RoadAudit & SignAudit dossiers, field-observation exports, and reproducible scientific audit bundles. | `GET /api/corridors/:id/export/:format`, `GET /api/v9/signaudit/export/:corridorId/:format`, `GET /api/v10/field/observations/export.csv` |

### Geographic coverage

**Tamil Nadu is the deployment target; India is the scalability target.** Drivers can search for an origin and destination and analyse the generated route where routing and geospatial data are available. NH-332 and SH-58 are detailed, preloaded pilot corridors, not a restriction on route search. Four journeys, including two dynamically generated journeys outside the seeded corridors, were exercised during integration testing. Regional datasets and engineering rules can support expansion across India, subject to local data quality, provider coverage and verification.

### Prototype showcase

The screenshots below show the current SpeedTwin interface, including demonstration and preview modes.

**1. Explore a road corridor.** View colour-coded segments and mapped schools, junctions and other roadside features in the Overview workspace.

![NH-332 overview with colour-coded segments, schools, a village junction and the Valavanur market entrance](./speedtwin-overview.webp)

**2. Inspect a school approach.** Select SH-58 and open Segment 23. The screen shows a school frontage and bus stop. The recorded limit is missing, so the 40 km/h figure is labelled as a preliminary benchmark.

![SH-58 Segment 23 showing the priority review flag and separate speed fields](./speedtwin-segment.webp)

**3. Replay a journey.** Open Live Drive and choose Demo on NH-332. Watch the distance to the bus stop change as the simulated vehicle approaches.

![Live Drive simulation showing a bus stop warning 121 metres ahead](./speedtwin-drive.webp)

**4. Review a proposed change.** Open Strategy → Digital Twin. The preview shows how a proposal moves from risk identification to review, implementation and follow-up observations.

![Digital Twin preview showing the eleven steps and the satellite map](./speedtwin-twin.webp)

---

## 3. System Architecture and Methodology

### System Architecture

The final frontend connects drivers and engineering workspaces to a shared segment model. The offline package and local observation queue extend that workflow when mobile data is unavailable.

```mermaid
flowchart TD
    U["Drivers, Field Officers & Road Safety Engineers"] --> F["React 19 + Vite 8 + MapLibre GL 5.24.1 (final-frontend)"]
    F <--> SW["PWA Service Worker + 9-Store IndexedDB (Offline Packs & Field Queue)"]
    F <-->|"REST HTTPS/JSON + In-Memory JWT + Socket.IO"| API["Express 4 API Gateway (215 Endpoints · Helmet · RBAC · Rate Limit)"]

    subgraph EXT["External Geospatial, Routing & Weather Providers"]
        OSM["OpenStreetMap / Overpass / OSRM (ODbL 1.0)"]
        TT["TomTom Search, Routing & Traffic Flow v4"]
        OM["Open-Meteo Weather, ERA5 & DEM Elevation (CC BY 4.0)"]
        ESRI["Esri Satellite & OpenFreeMap Vector Tiles"]
    end

    OSM --> API
    TT --> API
    OM --> API
    ESRI -.->|"Online Map Tiles Only"| F

    subgraph ENG["SpeedTwin V11 Intelligence & Validation Services"]
        NAV["Predictive Navigation, 5-State GPS Map Matching & Adaptive Kinematic Warnings"]
        CORE["Core Safety Modules: Speed Intelligence, RoadAudit, SpeedGuard, SignAudit AI (TF.js/OCR), NightSight"]
        RISK["Dynamic Segmentation, Epistemic Uncertainty Gate & MCKP / Lower-CI Budget Optimiser"]
        VAL["Scientific Validation Engine (Phases 1, 2, 5): Statistical CIs, Ablations & VoI Planner"]
        TWIN["Governed Self-Learning Digital Twin (Phase 6): SHA-256 Baselines, DiD, Shrinkage & Rollback"]
    end

    API <--> NAV
    API <--> CORE
    API <--> RISK
    API <--> VAL
    API <--> TWIN

    subgraph DB["Persistence Layer (Full TLS Verification)"]
        ATLAS[("MongoDB Atlas Primary (53 Collections · NH-332 & SH-58)")]
        MEM[("Embedded MongoDB Dev Fallback / Isolated E2E Memory DB")]
    end

    NAV <--> ATLAS
    CORE <--> ATLAS
    RISK <--> ATLAS
    VAL <--> ATLAS
    TWIN <--> ATLAS
    API -.->|"Development fallback / isolated testing"| MEM
```

### Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, Vite 8.4, TypeScript, Tailwind CSS 4, Zustand, MapLibre GL JS 5.24.1 (WebGL1), Recharts, Motion, jsPDF |
| **Backend** | Node.js, Express 4, Socket.IO, Mongoose 8, Helmet, Zod, Multer, PDFKit, jStat |
| **Signage CV / OCR** | `@tensorflow-models/coco-ssd` (lazy-loaded Apache-2.0) + `tesseract.js` (with mandatory human verification gate) |
| **Database** | MongoDB Atlas (primary, TLS verified) + `mongodb-memory-server` (isolated testing / dev fallback) |
| **Geospatial & External APIs** | Turf.js, OpenStreetMap API v0.6 / Overpass, OSRM, TomTom Search/Routing/Traffic, Open-Meteo Weather & DEM, Esri Imagery |
| **Offline & PWA** | Custom Service Worker (`sw.js`), 9-store IndexedDB, Web Crypto SHA-256 verification, zero-tile SVG route fallback |
| **Automated Testing** | Vitest + Supertest (`31` suites, `143` tests) & Playwright (`final-frontend` integration, visual parity, offline PWA, Phase 5 & Phase 6 E2E) |

### Methodology

1. **Origin-to-destination route generation:** Resolve places and generate primary + alternative routes via TomTom / OSRM (`POST /api/nav/routes`), suppressing safety-based route ranking when comparative evidence completeness is below `0.35`.
2. **Dynamic road segmentation:** Slice corridors and arbitrary routes into ~100 m geometry-aligned segments with stable segment codes (`NH332K-S001`, `SH58CH-S001`) preserved across re-analysis.
3. **Non-destructive data enrichment & provenance tracking:** Enrich segments with OSM v0.6 geometry/POIs, Open-Meteo weather/DEM, and TomTom flow while explicitly labelling every attribute across 9 evidence categories and never fabricating missing values.
4. **Epistemic risk, SSD & uncertainty gating:** Compute dual VRU and open-highway risk scores, IRC:73/AASHTO Stopping Sight Distance ($\text{SSD} = 0.278 \cdot V \cdot t + \frac{V^2}{254 \cdot f}$), and Monte Carlo uncertainty intervals; segments below `0.42` evidence completeness route to `VERIFY_FIRST` rather than overconfident `MONITOR` / `PRIORITY_REVIEW` calls.
5. **Adaptive predictive guidance (online & offline):** Match GPS fixes via 5-state quality gating (`GPS_RELIABLE` to `GPS_UNAVAILABLE`) and trigger per-hazard kinematic advance warnings ($d_{\text{react}} + d_{\text{decel}} + v_0 \cdot \Delta t_{\text{GPS}} + v_0 \cdot \Delta t_{\text{proc}}$) in English and Tamil.
6. **Budget-constrained intervention optimisation:** Compare 5 allocation heuristics—including Exact MCKP Dynamic Programming and Conservative Lower-95%-CI allocation with co-location overlap damping.
7. **Reproducible scientific evaluation:** Run seeded baselines, cluster-bootstrap 95% CIs, 10-configuration ablations, and 12 synthetic statistical verification experiments strictly isolated from empirical field tables.
8. **Human-supervised digital twin learning:** Freeze SHA-256 baselines before civil works, evaluate `>= 30`-day post-intervention outcomes via Matched-Control DiD, apply conservative Empirical-Bayes zero-prior shrinkage ($w_0 = 2.0$), block simulated and unverified records from learning, and require independent reviewer approval with rollback.

---

## 4. Setup and run

Use Git, **Node.js 22.12 or later in the Node 22 LTS series**, and npm (the frontend's Vite 8 dependency has stricter requirements than the root package). For a fresh installation in Windows PowerShell:

```powershell
git clone https://github.com/vishnupriyan659/SpeedTwin.git
Set-Location SpeedTwin
npm.cmd install
npm.cmd install --prefix final-frontend
Copy-Item .env.example .env
Copy-Item final-frontend/.env.example final-frontend/.env
```

Keep existing environment files if you already have them. Set `MONGODB_URI` and, for provider-backed routing and traffic, `TOMTOM_API_KEY` in the root `.env`. Set strong `JWT_SECRET` and any required reviewer/bootstrap credentials for authenticated functions. Use the sample files, never commit secrets, and keep all server credentials out of frontend `VITE_*` variables. For a connected local frontend use `VITE_SPEEDTWIN_API_BASE_URL=http://localhost:5000` and `VITE_ENABLE_PREVIEW_DEMO=false` in `final-frontend/.env`. Keep the database fallback for development only; verify Atlas in production.

```powershell
# Start Backend (:5000) + Integrated Final Frontend (:3000)
npm.cmd run dev

# Or run with an isolated in-memory MongoDB (safe for destructive QA without touching Atlas)
$env:FORCE_MEMORY_DB='true'; npm.cmd run dev
```

Open [http://localhost:3000/](http://localhost:3000/) and verify [http://localhost:5000/api/health](http://localhost:5000/api/health) (`database.mode: "external_mongodb"`, `cloudPrimaryConnected: true` when Atlas is connected).

### Verification & Scientific Benchmark Reproduction Commands

Stop development servers before running automated suites. The reported test run used isolated in-memory MongoDB; explicitly set `FORCE_MEMORY_DB=true` for local QA and do not run destructive test commands against production data.

```powershell
$env:FORCE_MEMORY_DB='true'
# TypeScript check & production Vite build
npm.cmd run lint --prefix final-frontend
npm.cmd run build

# Backend unit & integration tests (31 files, 143 tests)
npm.cmd run test

# Browser E2E suites (Microsoft Edge required for Windows final E2E)
npx.cmd playwright install chromium
npm.cmd run test:e2e:final
npm.cmd run test:offline
npm.cmd run test:field-validation
npm.cmd run test:intervention-learning

# Reproducible V11 Scientific Benchmark & Experiment Runners (isolated memory DB)
node scripts/auditRiskClassification.mjs
node scripts/runPhase2Experiments.mjs
node scripts/runNavigationBenchmark.mjs
node scripts/runPhase35StressBenchmark.mjs
node scripts/runPhase4OfflineBenchmark.mjs --export
node scripts/runPhase5ValidationExperiments.mjs
node scripts/runPhase6ScientificExperiments.mjs --export
# Clear the test-only variable after stopping test processes
Remove-Item Env:FORCE_MEMORY_DB -ErrorAction SilentlyContinue
```

---

## 5. Datasets and sources

SpeedTwin combines real map data, contextual public reports, weather reanalysis and available live provider observations with separately labelled controlled simulation fixtures. The repository contains 28 files under [datasets/](datasets/) (17 cached files, 6 benchmark/demo files, 1 manifest, 1 map-derived reference file and 3 field CSV templates). The [15-source registry](datasets/manifests/phase2_dataset_registry_manifest.json) records provenance, licensing, coverage and usability (6 directly usable, 3 contextual, 3 permission-gated, 2 requiring processing, 1 incompatible); supplementary caches are listed below rather than treated as if they were all registered independent validation datasets.

### Pilot corridors and wider coverage

| Pilot corridor | District | Length | Stored segments |
| --- | --- | ---: | ---: |
| NH-332 · Koliyanur–Valavanur | Villupuram | 7.430 km | 76 |
| SH-58 · Chengalpattu–Thirukazhukundram | Chengalpattu | 10.454 km | 106 |
| **Total curated rural pilot** | **Tamil Nadu** | **17.884 km** | **182** |

Additional route journeys tested: Ambattur → Tiruvallur and CIT Kundrathur → Sriperumbudur. Dynamic route search is not limited to the two curated corridors.

### Data inventory and provenance

| Dataset and source | Coverage, date and size | Data used and purpose | Licence / evidence type |
| --- | --- | --- | --- |
| [NH-332 OSM snapshot](datasets/cached/tn_nh36_koliyanur_valavanur.osm.json), [SH-58 OSM snapshot](datasets/cached/tn_sh58_chengalpattu_thirukazhukundram.osm.json) · [OpenStreetMap](https://www.openstreetmap.org/copyright) | 14 Dec 2026, 182 analysed segments, 17.884 km | Road geometry, lanes, junctions, village/school/bus-stop context and available speed tags; base corridor segmentation | ODbL 1.0; real map-derived, not physical survey |
| [NH-332 enrichment](datasets/cached/osm_v06_enrichment_nh332.json), [SH-58 enrichment](datasets/cached/osm_v06_enrichment_sh58.json) · OSM API v0.6 | 21 Dec 2026; 658 and 821 road features in respective search areas | 110/182 segments gained information, including 73 village/hamlet and 45 surface attributes; 46 adjacent/parallel candidates rejected. Lane and curvature information covers 182/182 segments; OSM speed tags 76/182 | ODbL 1.0; map-derived, speed tags not automatically legal limits |
| [Historical weather](datasets/cached/openmeteo_historical_weather_nh332_sh58.json) · [Open-Meteo](https://open-meteo.com/) / ERA5 | 15 Nov–14 Dec 2026; 1,440 hourly observations from reanalysis and 60 corridor-days | Weather context, rain and visibility screening; elevation is a terrain proxy, not a surveyed road grade | CC BY 4.0 with attribution; model/reanalysis, not on-road sensors |
| [Rural traffic coverage audit](datasets/cached/rural_traffic_coverage_audit.json) · [TomTom Traffic](https://developer.tomtom.com/) | 17 Dec 2026; 18 sampled locations, 13 available, 5 unavailable | Provider traffic-flow availability and speed context; exposes 27.8% probe coverage gap | TomTom provider terms; contextual provider data |
| [CIT campus](datasets/cached/tn_cit_kundrathur.osm.json), [Villupuram rural extract](datasets/cached/tn_villupuram_rural_pilot.osm.json), [Chennai hub extracts](datasets/cached/) | Campus, wider rural network, 8 Chennai hubs (Ambattur, Anna Nagar, Anna Salai, Guindy, Koyambedu, Porur, T. Nagar, Velachery) | Geographic expansion and routing context; kept distinct from the two detailed rural pilots | ODbL 1.0, map-derived |
| [Corridor feasibility audit](datasets/cached/corridor_feasibility_audit.json), [NH-332 reference annotations](datasets/reference/tn_reference_annotations.json) | 14 Dec 2026; 2 corridor summaries, 21 annotated reference segments | Coverage audit and hazard-context comparison; shared OSM lineage means this is not an independent ground-truth field survey | Map-derived; attribute OpenStreetMap contributions |
| [India country pack](country-packs/india.json) | India; version 7.0.0, 6 road classes and 17 indicative treatments | Engineering screening benchmarks, design references and estimated treatment costs; based on documented MoRTH, IRC and Safe System references | Derived rule set requiring local engineering verification |
| [MoRTH Road Accidents in India](https://morth.nic.in/road-accident-in-india), [OGD India](https://data.gov.in/) | State/district aggregate records; 2022 published report cited for problem context | Road safety burden, historical crash context; never assign aggregates to individual 100 m road segments | Public government reports / dataset-specific terms; contextual only |
| [Demo benchmarks](datasets/demo/), [field templates](datasets/templates/) | Dec 2026; 6 benchmark artifacts and 3 repository CSV templates | Reproducible synthetic GPS, hazard, ablation and treatment-effect tests; blank field collection templates for future surveys | Generated research artifacts; not measured crash or field data |

See the [dataset registry report](docs/V11_REAL_WORLD_DATASET_REGISTRY.md) for licence and provenance details. Map attribution: © OpenStreetMap contributors. Weather data: Open-Meteo. Satellite imagery is attributed in the application.

### External providers and validation data

- **Live routing and traffic:** TomTom Search, Routing and Traffic Flow; OSRM/OpenStreetMap where supported by the configured fallback. Live weather and elevation: Open-Meteo. Esri satellite and OpenFreeMap tiles are for online display; restricted provider payloads are not bulk-downloaded into offline packs.
- **Future data with permissions:** iRAD/eDAR and IIT Madras CoERS Sanjaya for authorised geo-referenced crash records; IIIT Hyderabad Indian Driving Dataset and Mapillary traffic-sign data for Indian-context model evaluation after access and licence review.
- **Future regional processing:** [Geofabrik South India OSM extracts](https://download.geofabrik.de/asia/india/southern-zone.html) can support broader area ingestion. German GTSRB signs are not accepted as proof of Indian sign-recognition performance.

---

## 6. Results and validation

### Automated Software & Integration Verification (215 registered backend endpoints)

Results below are from the reported final Phase 7 verification and Atlas reconnection, not a claim that the hosted site has been freshly retested.

| Suite | Result | Scope & Isolation Conditions |
| --- | ---: | --- |
| **Backend Unit & Integration (`npm.cmd run test`)** | **143/143 passed** (`31/31` files) | Isolated in-memory MongoDB (`FORCE_MEMORY_DB=true`); Phases 0–6 |
| **Final Frontend E2E & Visual Parity (`npm.cmd run test:e2e:final`)** | **4/4 passed** | `215` endpoints, RBAC (`GET`/`POST`/`PUT`/`DELETE`), 4 TN journeys, live session + reroute, SHA-256 offline pack save, Desktop `1920×1080`, Tablet `768×1024`, Mobile `390×844` parity (`0` page/5xx errors) |
| **Offline Rural Navigation PWA (`npm.cmd run test:offline`)** | **2/2 passed** | Desktop `1366×768` NH-332 & Mobile `390×844` SH-58 SW shell cache, offline reload, local warnings & reconnect sync |
| **Field Research Workspace (`npm.cmd run test:field-validation`)** | **1/1 passed** | Online → offline → reload → sync → 10-config ablation |
| **Self-Learning Digital Twin (`npm.cmd run test:intervention-learning`)** | **1/1 passed** | Closed-loop lifecycle, self-approval `403` guard, SHA-256 baseline freeze, DiD, 3-scenario demo, 5-strategy budget, export |
| **TypeScript & Vite Build (`lint` + `build`)** | **0 errors / PASS** | `final-frontend` production bundle + `sw-precache-manifest.json` |
| **MongoDB Atlas Live Verification** | **Connected (`53` collections)** | Full TLS verification enabled (`mode: "external_mongodb"`, `cloudPrimaryConnected: true`, `182` segments intact) |

### Controlled Scientific Benchmarks & Ablations (Phases 2–6 — Strictly Separated From Field Validation)

> **Important Epistemic Separation:** All navigation, ablation, and digital-twin learning benchmarks below execute on **deterministic controlled simulations** over genuine NH-332 / SH-58 OpenStreetMap geometry (`isEmpiricalFieldValidation: false`). They demonstrate performance under specified controlled conditions, not guaranteed performance on every real road or measured crash reductions.

#### 1. Predictive Hazard Warnings & Map Matching — Reconciling Phase 3 vs Expanded Phase 3.5

Earlier **Phase 3** testing (`44` simulated GPS fixes across 10 scenarios A–J; [V11_NAVIGATION_BENCHMARK_RESULTS.md](docs/V11_NAVIGATION_BENCHMARK_RESULTS.md)) achieved `44/44` map matches (vs `40/44` nearest-road) and `60.0%` (`3/5`) kinematic lead-time adequacy (vs `0%` fixed-150m). Root-cause forensics ([V11_WARNING_FAILURE_ANALYSIS.md](docs/V11_WARNING_FAILURE_ANALYSIS.md)) traced the 2 late warnings (night-rain crossing & `88 km/h` junction) to an insufficient open-road lookahead formula plus fixture jump errors.

**Phase 3.5** replaced static lookahead with per-hazard adaptive kinematic lookahead and evaluated **4 warning engines** on a **120-journey stress suite (`11,952` GPS fixes, `252` forward hazard encounters)** including a **frozen unseen holdout (`40` journeys, `3,710` fixes, `84` encounters; `seed=99202735`)** ([v11_phase35_benchmark_comparison.csv](datasets/demo/v11_phase35_benchmark_comparison.csv)):

| Warning Engine | Combined Adequacy (`n=252`, 95% Clustered CI) | Unseen Holdout Adequacy (`n=84`, 95% CI) | Late Rate (Combined) | False Warnings (Opposite Carriageway) | Alerts / km | Median Lead (m / s) | Median / P99 Latency (ms) |
| --- | --- | --- | ---: | ---: | ---: | --- | --- |
| **Baseline A: Fixed 150 m** | `58.73%` `[49.79%, 66.94%]` | `58.33%` `[42.52%, 73.49%]` | `37.70%` | `214` (`66` holdout) | `1.15` | `138 m / 6.8 s` | `0.002 / 0.013` |
| **Baseline B: Phase 3 Engine** | `97.62%` `[94.90%, 99.23%]` | `96.43%` `[89.86%, 100.0%]` | `2.38%` | `0` | `0.72` | `287 m / 14.8 s` | `0.010 / 0.085` |
| **Baseline C: Fixed TTH (12 s)** | `95.63%` `[92.52%, 98.41%]` | `95.24%` `[88.10%, 100.0%]` | `4.37%` | `291` (`78` holdout) | `1.37` | `192 m / 11.1 s` | `0.001 / 0.009` |
| **Proposed: Phase 3.5 Adaptive** | **`100.0%`** `[100.0%, 100.0%]` | **`100.0%`** `[100.0%, 100.0%]` | **`0.0%`** | **`0`** | **`0.71`** (`0.67` holdout) | **`310 m / 17.3 s`** | `0.580 / 2.917` |

- **Phase 3.5 Map Matching (`11,952` fixes):** `99.62%` exact status accuracy versus `99.53%` baseline; `99.78%` accuracy when confident, `99.46%` confident coverage, `64` abstentions, `100%` flyover continuity, one-fix outage recovery ([V11_MAP_MATCHING_RELIABILITY.md](docs/V11_MAP_MATCHING_RELIABILITY.md)).
- **Trade-offs and failure cases:** Adaptive warning latency rose to 0.580 ms from 0.002 ms (within the benchmark budget). The combined run recorded 28 duplicate warnings (8 in the holdout); the stress test also missed 46 synthetic ambiguous-status labels. Parallel-road false-match rate was 1.0 in the designated parallel-road stress category for all compared matchers. Phase 4 distinguishes intentional critical re-alerts from ordinary duplicates; these are reasons to retain confidence gating and expand physical verification.

#### 2. Offline Parity, Enrichment, Ablation, Budget & Counterfactual Digital Twin Benchmarks

| Study / Artifact | Sample & Scope | Key Measured Results |
| --- | --- | --- |
| **Phase 4 Offline Navigation** ([v11_phase4_offline_benchmark_results.json](datasets/demo/v11_phase4_offline_benchmark_results.json)) | `40` comparable fixes + `19` resilience scenarios | **`100%` (`40/40`) online-vs-offline warning parity**; **`0.462 ms` median / `1.978 ms` P95** local latency (0 HTTP calls in benchmark); `25.7 KB` SHA-256 pack (`1.95 ms` prep); `100%` tamper (`HTTP 422`) & expiry detection; `19/19` failure scenarios passed. |
| **Phase 2 OSM Enrichment & VoI Planning (`EXP-01`, `EXP-05`, `EXP-07`, `EXP-08`)** ([V11_PHASE2_EXPERIMENT_RESULTS.md](docs/V11_PHASE2_EXPERIMENT_RESULTS.md)) | `182` NH-332 + SH-58 segments (`₹50L` budget, `240`-min shift) | **`110/182` segments enriched** (`0` fabricated tags); **`100%` (`65/65`)** cross-snapshot lane agreement; MCKP DP improves the **modelled objective by `+52.97%`** over greedy on NH-332 (`25.27` vs `16.52`); VoI clustered planner targets **`24` gaps (`3` high-VRU)** vs sequential `18` (`0` high-VRU). |
| **Phase 5 10-Config Ablation** ([v11_phase5_ablation_and_validation_results.json](datasets/demo/v11_phase5_ablation_and_validation_results.json)) | `182` segments + `95` hazards + `40` offline fixes | Removing uncertainty gating (Config 7 vs 6) collapses `VERIFY_FIRST` from **`105` to `2`**, demonstrating sensitivity to missing rural evidence. Observed-traffic ablation (Config 5 vs 4) honestly shows **`0` gain today** (`12.21` vs `12.21`) due to sparse rural telemetry. |
| **Phase 6 Counterfactual Learning & Governance (12 Experiments A–L)** ([v11_phase6_scientific_experiments.json](datasets/demo/v11_phase6_scientific_experiments.json)) | `12` synthetic statistical tests (`seed=2027`, `25` MC trials) | **DiD Monte Carlo (Exp C):** true effect −6 km/h, bias `+0.129 km/h`, MAE `0.783 km/h`, **`92%`** empirical coverage of nominal 95% CIs; **Secular-trend immunity (Exp B):** Naive BA `-2.948` vs DiD `+1.149 km/h` (true `0`); **Zero leakage (Exp I):** `0%` false promotion of simulated/unverified data; **Adverse demotion (Exp F):** `-4.38 pts`; **Shrinkage (Exp K):** `-10.193 -> -2.787 km/h` ($\lambda=0.273$); **Active Inspection (Exp L):** `15/15` vs `10/15` (risk) vs `5/15` (random). |

**Field validation plan and scope:** The seven independent empirical domains remain `NOT_EVALUATED`. The working Field Validation Studio supports consented passenger observations, sign photos and quality checks. The next step is a supervised pilot with independent speed, road geometry, sign and night-visibility observations, followed by authorised crash-data linkage and treatment monitoring. SignAudit uses generic pretrained detection and OCR with human sign verification; Indian sign-specific accuracy is not yet measured. No measured crash reduction is claimed.

### Core novelty and innovation

SpeedTwin connects immediate driver-facing predictive speed guidance with long-term highway engineering and governed intervention learning through a single road-segment digital twin:
- **Adaptive Per-Hazard Kinematic Lookahead** (`predictiveHazardAndGuidanceService.js`) compensating for vehicle speed, GPS intervals, and latency.
- **Epistemic Uncertainty Gating & 6-Category Speed Provenance** (`dualRiskService.js`, `speedIntelligenceService.js`) preventing overconfident scoring on sparse rural roads.
- **Offline-First Rural PWA Architecture** (`final-frontend/src/offline/`, `offlinePackageService.js`) delivering `< 100 KB` SHA-256-verified corridor packages with zero tile bulk-downloading.
- **Counterfactual DiD + Empirical-Bayes Governed Digital Twin** (`counterfactualEvaluationService.js`, `selfLearningAndGovernanceService.js`) separating genuine treatment outcomes from secular trends and blocking unverified or simulated updates.

### Road safety impact and scientific evaluation

| Innovation | Target Safety Outcome | Demonstrated Today (Software / Controlled Simulation) | Expected Post-Pilot Benefit (Awaiting Field Proof) | Measurement Indicator & Implemented Method |
| --- | --- | --- | --- | --- |
| **Predictive Live Drive + Offline PWA** | Earlier hazard awareness & safer approach speeds | `100%` adequacy (`310 m / 17.3 s` lead) on `252` simulated hazards; `40/40` offline parity | Reduced approach speeds before rural schools, villages & curves even without cellular data | Warning lead distance/time, missed/false rate, approach V85 (`POST /api/v11/field-validation/hazards/evaluate`) |
| **RoadAudit & VoI Planner** | Improved road design & pedestrian safety | `110/182` segments enriched; `+33%` inspection gap coverage/shift (`EXP-07`) | Faster remediation of sharp bends, unseparated school frontages & missing shoulders | Geometry audit F1, gap-closure rate, VRU separation count (`GET /api/v11/phase2/inspection-planner`) |
| **SpeedGuard** | Low-cost enforcement planning & lower speeding exposure | `k >= 3` k-anonymity gate & patrol optimiser verified in E2E/unit tests | Targeted mobile enforcement without high-cost gantries | Verified-limit compliance % across `>= 3` journeys (`GET /api/v9/speedguard/analytics/:corridorId`) |
| **SignAudit AI & NightSight** | Improved signage & night stopping sight distance | Gap audit, human verification gate, NOAA + ERA5 + IRC:73 SSD engine verified | Timely replacement of missing/faded signs & retroreflective/lighting upgrades | Detection AP@0.5, OCR CER, required vs measured SSD deficit (`GET /api/v11/validation/signaudit`) |
| **Budget Optimiser & Phase 6 Digital Twin** | Cost-effective treatments & long-term severe crash reduction | `+52.97%` improvement in simulated objective over greedy (`EXP-05`); `92%` DiD CI coverage & `0%` simulated leakage | Sustained severe-crash & injury reduction via verified high-impact treatments | Matched-control DiD V85 delta & authorised multi-year crash records (`POST /api/v11/digital-twin/interventions/:id/evaluate`) |

### Feasibility, Pilot Readiness, Scalability and Estimated Costs

- **Proposed partners and rollout:** Designed for potential collaboration with **Tamil Nadu Highways Department / State PWD**, **NHAI**, **District Road Safety Committees (DRSC)**, **Tamil Nadu Police (iRAD/eDAR)**, and **IIT Madras CoERS / local engineering colleges**: (1) Campus pilot (`CIT Kundrathur`), (2) Rural field verification (`NH-332` & `SH-58` using 7 CSV templates & `/field-validation`), (3) Prioritised civil treatments, and (4) `>= 30`-day matched-control DiD evaluation.
- **Connectivity & Infrastructure:** Software-first stack targets ordinary smartphones (`PWA + IndexedDB`) with intermittent/zero rural mobile data; backend scales on standard Node.js + MongoDB Atlas cloud infrastructure (`render.yaml`, `Dockerfile`, `final-frontend/vercel.json`).
- **Clear Separation of Estimated Budgets *(all figures are estimates, subject to local SoR & engineering approval)*:**
  1. **Indicative operating pilot: ₹30,000 for one rural corridor over 12 weeks**, aligned with the submitted pitch. Field surveys/travel ₹12,000; training/support ₹8,000; cloud/maps ₹6,000; contingency ₹4,000. This excludes civil works, new hardware and salaried development. Subject to partner approval and actual service costs.
  2. **Road Infrastructure Intervention Capital Budget Optimiser (`₹50,000`–`₹10,00,000+` / custom estimates):** Models agency-funded physical highway treatments (IRC:67 signage, rumble strips, gateways, crossings, delineation) via [V11_PHASE6_BUDGET_OPTIMISATION.md](docs/V11_PHASE6_BUDGET_OPTIMISATION.md)—separate from the ₹30,000 pilot operating estimate; the ₹50 lakh benchmark is an illustrative experiment, not the proposed operating budget.

### 12-week pilot roadmap

| Period | Planned work | Evidence / deliverable |
| --- | --- | --- |
| Weeks 1–4 | Select one corridor with a road authority, confirm permissions, inspect the map and gather independent baseline observations. | Verified segment inventory, frozen baseline and data-quality report |
| Weeks 5–8 | Trial the driver guidance under supervised conditions; compare candidate treatments and obtain approval for any physical change. | Warning and speed-observation report, prioritised engineering plan |
| Weeks 9–12 | Follow up on approved actions, collect comparable observations and review outcomes; continue monitoring when the required minimum post-treatment interval is not reached. | Post-pilot evaluation and decision on expansion |

**Scaling:** Start with one monitored corridor, extend to neighbouring Tamil Nadu corridors and districts, then onboard other Indian states using country-pack configuration, targeted map ingestion, provider-rate controls, data provenance and local authority review.

### Reviewer checklist

| Evaluation area | Where to find supporting evidence |
| --- | --- |
| Road safety impact (25) | Sections 1 and 6: problem, outcome matrix and planned pilot measurements |
| Working proof of concept (20) | Sections 2, 4 and 7: current screenshots, runnable code, demo, Postman and test reports |
| Innovation (10) | Section 6: adaptive hazard warning, uncertainty gate, offline PWA and governed learning |
| Technical approach (10) | Section 3: architecture, stack and step-by-step methodology |
| Problem understanding / evidence (10) | Sections 1 and 5: official context, coverage audit, sources and datasets |
| Feasibility (10) | Section 6: 12-week pilot, resources, cost and staged rollout |
| Demo video (10) | Section 7: deployed prototype, demo and pitch deck |
| Scalability and cost (5) | Sections 2, 5 and 6: dynamic Tamil Nadu routing and India expansion plan |

---

## 7. Demo and pitch

- [GitHub repository (`vishnupriyan659/SpeedTwin`)](https://github.com/vishnupriyan659/SpeedTwin)
- [Demo video and pitch deck in Google Drive](https://drive.google.com/drive/folders/148xAmVhR5P6To7gVRfGlT2j2PMKDwqxF)
- [Open the hosted prototype](https://speedtwin.vercel.app/) (connected features require the hosted frontend to point to a public HTTPS backend; review the displayed connection/data mode)
- [Manual testing guide](docs/V11_FINAL_MANUAL_TESTING_GUIDE.md)
- [Explore the Master V11 API collection](docs/postman/SpeedTwin_V11_Master_Complete.postman_collection.json)
- [Full Integration & Scientific Reports (`docs/`)](docs/V11_FINAL_INTEGRATION_REPORT.md) · [Phase 3.5 Benchmark](docs/V11_PHASE35_BENCHMARK_COMPARISON.md) · [Phase 4 Offline Benchmarks](docs/V11_OFFLINE_NAVIGATION_BENCHMARKS.md) · [Phase 6 Scientific Experiments](docs/V11_PHASE6_SCIENTIFIC_EXPERIMENTS.md)

## 8. Team contributions

| Team KRATOS | Contribution |
| --- | --- |
| Harshini V | Frontend design, user experience and interactive maps |
| Vishnu Priyan P | Backend architecture, safety algorithms, integration and testing |
| Varun M | Deployment, research and dataset preparation |
| Sayeeda Banu S | Problem research, idea development, documentation and pitch deck |
