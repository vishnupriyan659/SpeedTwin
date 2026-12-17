# SpeedTwin v8 — Live Road Intelligence

**Safer Roads. Smarter Speeds. Real-Time Intelligence.**

SpeedTwin v8 is an evidence-aware, uncertainty-quantified, location-aware **MERN Geospatial Road Safety Intelligence Platform** built for Indian highways and dynamic real-world road corridors.

> **Mandatory Engineering & Safety Disclaimer:** SpeedTwin v8 provides preliminary Safe System screening benchmarks, mapped hazard awareness, and relative risk prioritisation—**not** legally enforceable speed limits, crash-probability predictions, approved construction drawings, or live camera/radar detection of pedestrians, animals, or traffic congestion. All engineering decisions require on-site verification and NHAI / State PWD sign-off.

---

## 1. Problem Statement & Proposed Solution

Indian rural and peri-urban highways regularly transition from high-speed corridors into school zones, hospitals, village cores, markets, and uncontrolled junctions without speed-transition cues or pedestrian separation. SpeedTwin v8 bridges **infrastructure authority planning** and **live location-aware road intelligence** in one cohesive MERN stack:

- **Mode A — Road Authority Dashboard:** 100m semantic corridor segmentation, attribute-level Evidence Ledger (`OBSERVED`, `INFERRED`, `CONFLICTING`, `MISSING`, `SYNTHETIC`), separation-gated Safe-Speed Benchmarks, Dual Risk (`VRU` vs `Open-Highway`), Seeded Monte Carlo uncertainty, Selective Decisions (`PRIORITY_REVIEW`, `VERIFY_FIRST`, `MONITOR`, `CANNOT_ASSESS`), Value-of-Information verification queue, What-If simulator, exact MCKP Budget Optimiser, and PDF/CSV/GeoJSON exports.
- **Mode B — Live Drive Mode (Mobile-First):** Real-time browser GPS tracking (`navigator.geolocation.watchPosition()`), smooth vehicle marker animation, genuine speed detection (`DEVICE_GPS` vs `GPS_DISTANCE_ESTIMATE` vs `UNAVAILABLE`), Turf.js road map matching (with explicit `ROAD_MATCH_UNCERTAIN` ambiguity detection), actual posted speed-limit provenance retrieval, dynamic Safe-Speed Benchmark & **Three-Speed Comparison HUD**, forward-cone mapped hazard notifications, and consent-gated anonymous journey recording & summary.
- **Dynamic Road Explorer:** Search any location (Nominatim) or lat/lng, click any mapped OSM road for instant on-the-fly risk/limit/benchmark inspection, submit field-verified posted sign checks, or generate **connectivity-validated custom corridors** using Dijkstra shortest path over real OSM road topology.

---

## 2. Key Innovations

1. **Epistemic Honesty on Missing Data:** Missing OSM tags (`maxspeed`, `sidewalk`, `median`) are strictly recorded as `MISSING`. Low-completeness segments (e.g., SH-58 at ~33% completeness) are routed to `VERIFY_FIRST` / `CANNOT_ASSESS` rather than falsely cleared as `MONITOR`.
2. **Three-Speed Comparison & Provenance Separation:** Visually separates **Current Vehicle Speed** (`DEVICE_GPS` / `GPS_DISTANCE_ESTIMATE` / `UNAVAILABLE` / `SYNTHETIC_DEMO`), **Recorded Posted Speed Limit** (`AUTHORITY_VERIFIED_LIMIT` / `FIELD_VERIFIED_LIMIT` / `OSM_RECORDED_LIMIT` / `CONFLICTING_LIMIT` / `UNKNOWN_LIMIT`), and **Preliminary Safe-Speed Benchmark**.
3. **Ambiguity-Aware Turf.js Map Matching:** Evaluates perpendicular snap distance, directional heading compatibility, previous segment continuity, and GPS accuracy—explicitly surfacing `ROAD_MATCH_UNCERTAIN` near parallel service roads or junctions instead of guessing.
4. **Real-vs-Synthetic Isolation & Single-Vehicle Caution:** Consented `REAL_GPS` journeys never mix with `SYNTHETIC_DEMO` replays, and `OperatingSpeedStatistics` requires `>= 3` distinct journeys & `>= 15` valid samples before marking data representative of traffic.

---

## 3. System Architecture & Technology Stack

- **Database:** MongoDB + Mongoose (`2dsphere` geospatial indexes across 25 models including v8 extensions `GPSJourney`, `GPSObservation`, `RoadMatch`, `DynamicCorridor`, `PostedSpeedLimit`, `RoadSafetyAlert`, `RoadDataCache`, `OperatingSpeedStatistics`, `UserConsent`) with automatic embedded `mongodb-memory-server` fallback.
- **Backend:** Node.js, Express 4, Socket.IO (`live:update`), Helmet, CORS, `express-rate-limit`, Zod + ObjectId validation, Multer, Turf.js, TensorFlow.js (`@tensorflow/tfjs`), PDFKit.
- **Frontend:** React 18, Vite 6, Tailwind CSS, Zustand, MapLibre GL JS, Recharts, Lucide React, Socket.IO Client.

---

## 4. GPS Tracking, Map Matching & Speed-Limit Methodology

- **Live GPS & Speed (`liveSpeedService.js`):** Uses `navigator.geolocation.watchPosition({ enableHighAccuracy: true })`, checks horizontal accuracy (`>120m` rejected as `POOR_ACCURACY`), rejects non-monotonic `STALE` timestamps and `>165 km/h` outliers, filters stationary drift (`<2.2 km/h`), uses `DEVICE_GPS` (`m/s × 3.6`) when available, or falls back to `GPS_DISTANCE_ESTIMATE` via geodesic distance / Δt. Missing speed is displayed as `—` (`UNAVAILABLE`), never `0`.
- **Map Matching (`mapMatchingService.js`):** Scores candidate OSM ways by `0.58 * distScore + 0.28 * headingScore + continuityBonus + classBonus` and triggers `ROAD_MATCH_UNCERTAIN` when parallel roads are equidistant or horizontal accuracy exceeds `65m`.
- **Posted Speed Limits (`postedSpeedLimitService.js`):** Parses `maxspeed`, `maxspeed:forward`, `maxspeed:backward`, `maxspeed:conditional`, `source:maxspeed`, and vehicle-specific tags, prioritizing verified `PostedSpeedLimit` authority/field overrides and returning `UNKNOWN_LIMIT` when absent.

---

## 5. Real Dataset Sources & Attribution

- **OpenStreetMap Road Network, Buildings & POIs (`© OpenStreetMap contributors`, ODbL 1.0):**
  - Cached Tamil Nadu snapshots in `datasets/cached/`:
    - **NH-332 (ex-NH-36) Koliyanur–Valavanur Rural-Village Highway Corridor:** `7.43 km`, `76` segments (`7,777` raw OSM elements, `493` buildings, `14` schools, `6` bus stops, `11` markets/shops, `173` junctions).
    - **SH-58 Chengalpattu–Thirukazhukundram Rural Highway Corridor:** `10.454 km`, `106` segments (`8,987` raw OSM elements, `13` primary highway ways, `195` junctions, `1` hospital, `3` bus stops; `103/106` segments classified `VERIFY_FIRST` due to ~33% OSM completeness).
    - **CIT Kundrathur Field-Testing Area (`12.9718, 80.0434`):** `datasets/cached/tn_cit_kundrathur.osm.json` (`3,839` raw OSM elements cached around Chennai Institute of Technology, Kundrathur, with 173 live OSM roads).
    - **Chennai City Pilot (`datasets/cached/chennai_*.osm.json` — 8 Hubs):** Pre-fetched genuine OpenStreetMap road networks, `highway=traffic_signals`, speed breakers, roundabouts, crossings, schools, and hospitals across **Anna Salai** (`1,073` roads, `24` signals, `30` schools — prioritised Hero Corridor), **Guindy** (`393` roads, `11` signals), **T. Nagar** (`651` roads, `13` signals), **Anna Nagar** (`600` roads, `12` signals), **Koyambedu** (`698` roads, `7` signals), **Ambattur** (`597` roads, `4` signals), **Velachery** (`961` roads, `4` signals), and **Porur** (`807` roads, `8` signals).
  - **Live Traffic & Incident Provider (TomTom Free Tier):** Supports TomTom Traffic Flow Segment Data v4 & Incident Details v5 (`2,500` free req/day, no credit card) via `TOMTOM_API_KEY` in `.env` with MongoDB caching and rate limiting. When unconfigured, traffic displays `API_KEY_NOT_CONFIGURED` / `GREY` (no fabricated speeds or accidents). Live GCTP/CSCL Chennai signal phase timing APIs are not publicly exposed, so mapped signals honestly report `LIVE_SIGNAL_STATUS_UNAVAILABLE` (with an isolated optional demo toggle).
  - Live Overpass API queries + Official OSM API v0.6 fallback + MongoDB `RoadDataCache` offline fallback.
- **OSM-Verified Context Annotations (`datasets/reference/tn_reference_annotations.json`):** 21 segment context cross-check records (explicitly for context consistency, not independent speed/crash ground truth).

---

## 6. Application Screenshots

| Mode A — Authority Dashboard (NH-332) | Mode B — Live Drive Mode (Desktop Three-Speed HUD) |
| :---: | :---: |
| ![Authority Dashboard](docs/screenshots/01-dashboard-map.png) | ![Live Drive Desktop](docs/screenshots/06-live-drive-desktop.png) |

| Mode B — Live Drive Mobile (`390×844`) | Dynamic Road Explorer & Inspector |
| :---: | :---: |
| ![Live Drive Mobile](docs/screenshots/07-live-drive-mobile.png) | ![Dynamic Road Explorer](docs/screenshots/08-dynamic-road-explorer.png) |

| Chennai City Pilot (Anna Salai — Signals & OSM Network) | Scientific Validation (v7 + v8 Telemetry) |
| :---: | :---: |
| ![Chennai City Pilot](docs/screenshots/09-chennai-city-pilot.png) | ![Scientific Validation](docs/screenshots/05-scientific-validation.png) |

| Monte Carlo Uncertainty & Sensitivity | VoI Verification Queue & Live Recalculation |
| :---: | :---: |
| ![Uncertainty Drawer](docs/screenshots/02-segment-uncertainty.png) | ![Verification Queue](docs/screenshots/03-verification-queue.png) |

| MCKP Budget Optimiser vs Baselines | Scientific Validation (v7 + v8 Telemetry) |
| :---: | :---: |
| ![Budget Optimiser](docs/screenshots/04-budget-optimiser.png) | ![Scientific Validation](docs/screenshots/05-scientific-validation.png) |

---

## 7. Installation, Local Launch & Mobile GPS Testing

### Prerequisites & Local Launch
```powershell
# 1. Install dependencies
npm.cmd install

# 2. Start Backend (port 5000) & Frontend (port 5173)
npm.cmd run dev
```
- **Mode A (Authority Dashboard):** http://localhost:5173/
- **Chennai City Pilot Dashboard:** http://localhost:5173/chennai
- **Mode B (Live Drive Mode):** http://localhost:5173/drive
- **Dynamic Road Explorer:** http://localhost:5173/explorer
- **Backend Health Check:** http://localhost:5000/api/health

### Mobile Smartphone GPS Testing & Field-Validation Procedure
Mobile browsers require a **secure HTTPS context** for `navigator.geolocation.watchPosition()` (except `localhost` on the host machine).
- **Option 1 (Tunnel for Local Dev):** Expose port `5173` via an HTTPS tunnel (e.g., Cloudflare Quick Tunnel or ngrok) and open `/drive` on your smartphone.
- **Option 2 (HTTPS Production Deployment — Section 8 below):** Deploy the React client to Vercel/Netlify (automatic HTTPS) and backend to Render + MongoDB Atlas.
- **CIT Kundrathur Field-Testing Workflow (Passenger Only):**
  1. Open **Dynamic Road Explorer (`/explorer`)** and click **CIT Kundrathur (Field Test Area)** (`12.9718, 80.0434`) to inspect mapped roads, missing tags, and submit stationary roadside speed-limit verifications (`FIELD_VERIFIED_LIMIT` with direction & sign evidence note).
  2. Switch to **Live Drive Mode (`/drive`)** on a smartphone with `Real GPS` selected and enable explicit recording consent.
  3. Travel as a passenger across multiple segments and runs targeting **at least 20 valid paired observations** alongside an independent reference speed reading (note: consecutive samples from 1 vehicle count as 1 journey, never independent traffic).
  4. Offline observations are automatically buffered in `localStorage` (`speedtwin_offline_obs_queue`) during transient network drops and flushed when connectivity resumes.

---

## 8. HTTPS Deployment Configuration (MongoDB Atlas + Render + Vercel)

1. **Database (MongoDB Atlas Free Tier):**
   - Create an `M0` Sandbox cluster in MongoDB Atlas, create a restricted database user, allow network access (`0.0.0.0/0` for Render dynamic IPs or Render egress IPs), and copy your `MONGODB_URI` (`mongodb+srv://...`).
   - Seed initial Tamil Nadu corridors once against Atlas if needed (`$env:MONGODB_URI="mongodb+srv://..."; node scripts/seedDemoCorridors.mjs` on PowerShell, or `npm.cmd run seed`), or let backend auto-seeding run on startup when `DEMO_MODE=true`. Note: `USE_MEMORY_DB_FALLBACK=false` and `NODE_ENV=production` strictly prevent silent in-memory database fallback.
2. **Backend (Render via `render.yaml`):**
   - Connect `https://github.com/vishnupriyan659/SpeedTwin` to Render as a Blueprint or Node Web Service (`buildCommand: npm install --omit=dev`, `startCommand: node server/src/index.js`, `healthCheckPath: /api/health`).
   - Configure environment variables: `MONGODB_URI`, `CLIENT_URL=https://<your-vercel-domain>.vercel.app`, `USE_MEMORY_DB_FALLBACK=false`, `NODE_ENV=production` (Render injects `PORT` dynamically).
3. **Frontend (Vercel via `client/vercel.json`):**
   - Import the repo in Vercel, set Root Directory to `client`, Build Command `npm run build`, Output Directory `dist` (`client/vercel.json` handles SPA routing across `/`, `/drive`, `/explorer`, `/verification`, `/scenarios`, `/datasets`, `/validation`, `/reports`, `/settings`).
   - Configure Environment Variable: `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
   - Public URLs are verified only after completing these cloud steps; no placeholder URLs are claimed prior to live deployment.

---

## 9. Verified Build & Test Results

```powershell
npm.cmd run build        # Vite production build -> Passed (2,097 modules)
npm.cmd run test         # Vitest unit & integration -> 6 files passed, 26/26 tests passed
npx.cmd playwright test  # Playwright E2E (Edge) -> 3/3 tests passed (Mode A + Mode B mobile + Mode C Chennai Pilot)
```

---

## 10. Privacy Safeguards & Scientific Limitations

- **Privacy:** Anonymous session identifiers (`x-speedtwin-session`) strictly enforced across journey observation ingestion, stop, retrieval, export, and deletion (`403` on missing or mismatched session), explicit consent checkbox before `REAL_GPS` recording, retention expiry (`7/30/90 days`), single-click cascading journey deletion (`DELETE /api/live/journeys/:id`), sanitized `5xx` responses in production, and `.gitignore` exclusions for `.env`, `.mongodb-data/`, and raw traces.
- **Limitations:** Real-world vehicle speed accuracy reports `NOT_EVALUATED` or `PRELIMINARY_OBSERVATIONS_COLLECTED_NO_INDEPENDENT_REF` until genuine `GPSObservation(REAL_GPS, VALID)` records align with independent reference `SpeedObservation(OBSERVED)` entries on the same segment; OSM rural tag incompleteness; Safe System screening thresholds and IRC treatment ranges are preliminary planning estimates requiring engineering sign-off.

---

## 11. Two-Part Hackathon Demonstration Workflow

- **Part A (Road Authority Intelligence):** Open `NH-332` on `/` -> highlight the 5-Question Brief & top flagged school-zone segment (`NH332K-S016`) -> open Uncertainty & Evidence tabs -> switch to `SH-58` to show `103/106` sparse segments honestly flagged `VERIFY_FIRST` -> confirm a task on `/verification` -> simulate What-If & MCKP Budget Optimiser on `/scenarios` -> export PDF on `/reports`.
- **Part B (Live Road Intelligence):** Open `/drive` on smartphone (or click **Synthetic Replay** backup on desktop) -> grant GPS permission -> show Three-Speed Comparison HUD (Vehicle Speed vs Posted Limit vs Safe-Speed Benchmark), matched road & upcoming mapped school/junction hazard alerts -> start consented Journey Recording -> stop & inspect Journey Summary + CSV export -> explain how multi-journey genuine observations upgrade authority segments.
