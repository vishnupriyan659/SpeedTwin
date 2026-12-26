# SpeedTwin V11 — Phase 0 Data Provenance & External Provider Report

**Audit Date:** 2026-12-21  
**Scientific Integrity Taxonomy Used:**
`VERIFIED_FIELD_DATA` · `LIVE_PROVIDER_DATA` · `CACHED_REAL_DATA` · `DERIVED_ESTIMATE` · `SIMULATED_DATA` · `DEMO_FIXTURE` · `DATA_UNAVAILABLE`

---

## 1. External Data Provider Verification (Live Probes)

All external providers were tested on 2026-12-21 using minimal single requests within existing free-tier quotas.

| Provider | Used For | Auth Configured | Live Status | Latency | Rural Coverage & Behaviour | Cache & Timeout | Licence / Attribution |
|---|---|---|---|---:|---|---|---|
| **MongoDB Atlas** | Primary persistent database | Yes (`.env` `MONGODB_URI`) | **CONNECTED** (`external_mongodb`) | 762 ms | Full persistence (54 collections, 182 segments) | 5.5 s dev / 8 s prod timeout; auto fallback in dev (`USE_MEMORY_DB_FALLBACK=true`) | MongoDB Atlas |
| **TomTom Search v2** | Geocoding, autocomplete, reverse geocoding | Yes (`TOMTOM_API_KEY`) | **LIVE** | 273–1,190 ms | Strong urban; rural town fallback to OSM Nominatim active (`BUG-QA-02`) | 24h MongoDB `GeocodeCache`; 8 s timeout | TomTom Developer Terms |
| **TomTom Routing v1** | Destination routing, ETA, turn-by-turn, alternatives | Yes (`TOMTOM_API_KEY`) | **LIVE** | 1,534–1,632 ms | Full TN highway & rural road routing (Ambattur→Tiruvallur: 33.71 km, 16 steps, 1 alt) | 20m `NavigationRoute` cache; 12 s timeout; OSRM fallback | TomTom Developer Terms |
| **TomTom Traffic Flow v4** | Live traffic speed & congestion | Yes (`TOMTOM_API_KEY`) | **LIVE (Urban) / Gap (Rural)** | 532 ms (urban) / 199 ms (rural) | Urban Anna Salai: `18 km/h` (conf 1.0); Rural NH-332: `available: false` (honest 55 m snap gate) | 180 s TTL (RAM + `RoadDataCache`); 180 ms throttle gap | TomTom Developer Terms |
| **OSM Nominatim** | Fallback geocoding & rural town disambiguation | None (custom UA) | **AVAILABLE** | ~1 s | Good Tamil Nadu village/town coverage | 24h `GeocodeCache`; 9 s timeout | © OpenStreetMap contributors (ODbL 1.0) |
| **OSRM Public Router** | Fallback routing when TomTom fails | None | **AVAILABLE** | ~1–2 s | Full OSM drivable network | 20m `NavigationRoute` cache; 12 s timeout | © OpenStreetMap contributors (ODbL 1.0) |
| **OSM Overpass API** | Corridor POIs (schools, hospitals, junctions, maxspeed, lit) | None | **THROTTLED / INTERMITTENT** | >6 s timeout (0/3 tiles on live nav probe) | Best open rural POI source, but public mirrors frequently throttle | 24h `RoadDataCache`; Phase 0 bounded 6.5 s parallel budget; degrades honestly to `OSM_OVERPASS_UNAVAILABLE_GEOMETRY_ONLY` | © OpenStreetMap contributors (ODbL 1.0) |
| **Open-Meteo Weather** | Live temperature, rainfall, fog, atmospheric visibility | None (no key required) | **LIVE** | 713–791 ms | Full rural TN coverage (`Light drizzle`, 27.5 °C, 8,640 m vis) | 30m `WeatherObservation` cache; 8 s timeout | CC-BY 4.0 Open-Meteo |
| **Open-Meteo Elevation** | Segment terrain gradient proxy (DEM) | None | **LIVE** | 198–331 ms | Full rural TN coverage (`40 m`, `34 m` along NH-332) | 8 s timeout; labelled strictly as terrain proxy, not surveyed grade | CC-BY 4.0 Open-Meteo |
| **Esri World Imagery** | Satellite basemap tiles | None (public XYZ) | **LIVE** | 187–222 ms | High-res rural TN satellite coverage (HTTP 200 `image/jpeg`) | Browser tile cache | Esri, Maxar, Earthstar Geographics |
| **Mapillary** | Street-level imagery | No (`MAPILLARY_ACCESS_TOKEN` empty) | **UNCONFIGURED** | N/A | Unavailable until token supplied | N/A | Mapillary CC-BY-SA |
| **HERE Traffic v7** | Optional fallback traffic provider | No (`HERE_API_KEY` empty) | **UNCONFIGURED** | N/A | Not needed while TomTom active | N/A | HERE Terms |

---

## 2. Dataset & Metric Provenance Classification Audit

| Data Element | Where Used | Classification | Provenance Truth & Integrity Verification |
|---|---|---|---|
| NH-332 (76 segs) & SH-58 (106 segs) road centerlines & OSM ways | Seeded MongoDB + `datasets/cached/*.osm.json` | `CACHED_REAL_DATA` | Authentic OpenStreetMap geometry sliced into 100 m segments (`tn_nh36_koliyanur_valavanur.osm.json`, `tn_sh58_chengalpattu_thirukazhukundram.osm.json`). |
| Ambattur → Tiruvallur route geometry & turn instructions | Live Drive (`POST /api/nav/routes`) | `LIVE_PROVIDER_DATA` | Retrieved live from TomTom Routing v1 (33.71 km, 16 steps). Zero synthetic straight-line fallback. |
| Urban Chennai traffic speed (Anna Salai) | `/api/chennai/viewport`, `trafficProviderService` | `LIVE_PROVIDER_DATA` | TomTom Traffic Flow v4 live probe (`18 km/h`, confidence 1.0). |
| Rural NH-332 live traffic speed | `speedIntelligenceService`, `trafficProviderService` | `DATA_UNAVAILABLE` | Honestly returns `available: false` when TomTom lacks flow within 55 m snap gate. |
| Posted legal speed limits (`verifiedPostedLimitKmh`) | Module 1, Module 3, Live Drive | `DATA_UNAVAILABLE` (until field-verified) | Never fabricated. OSM `maxspeed` kept strictly separate as crowdsourced metadata (`osmRecordedSpeedKmh`). |
| Candidate Safe System speed benchmark (`candidateBenchmarkKmh`) | Module 1, Overview, Live Drive | `DERIVED_ESTIMATE` | Rule-based IRC:73/67/99 + WHO/iRAP screening advisory; explicitly marked *not a legal speed limit*. |
| Predicted operating speed (`operatingSpeedKmh`) | Module 1, Overview, Analytics | `DERIVED_ESTIMATE` | Prior/rule-based distribution estimate (`HIGH_UNOBSERVED_PRIOR`); 0 independent rural training samples on Atlas. |
| Road curvature (`curvatureDegPer100m`) & estimated radius | Module 2 RoadAudit, Route Safety | `DERIVED_ESTIMATE` | Computed geometrically via Turf.js vertex bearings on real OSM/route polylines. |
| Terrain gradient (`estimatedTerrainGradientPct`) | Module 2 RoadAudit | `DERIVED_ESTIMATE` | Open-Meteo DEM elevation delta — explicitly labelled as terrain proxy, not field-surveyed road grade. |
| NOAA solar elevation, sunrise, sunset, twilight phase | Module 5 NightSight | `DERIVED_ESTIMATE` | Deterministic astronomical formula for exact lat/lng/timestamp (IST). |
| Weather & atmospheric visibility | Module 5 NightSight | `LIVE_PROVIDER_DATA` | Live Open-Meteo v1 forecast/current feed; explicitly separated from geometric Stopping Sight Distance (SSD). |
| Stopping Sight Distance (SSD) | Module 5 NightSight | `DERIVED_ESTIMATE` | Standard AASHTO/IRC physics equation ($v t_r + v^2/(2 g (f \pm G))$). |
| NightSight uploaded photo brightness (`meanLuminance0to255`) | Module 5 NightSight (`cvDetectionService.js`) | `DERIVED_ESTIMATE` | Explicitly carries caveat `PRELIMINARY_IMAGE_PROXY_NOT_MEASURED_LUX`. |
| SignAudit COCO-SSD detections & Tesseract OCR digits | Module 4 SignAudit AI | `DERIVED_ESTIMATE` | Real TF.js COCO-SSD (8 generic classes) + Tesseract LSTM digits; gated by `PENDING_HUMAN_VERIFICATION`. |
| Budget Optimiser costs & relative benefits | Module 6 Budget Optimiser | `DERIVED_ESTIMATE` | Indicative INR costs & literature-range benefit factors from `country-packs/india.json`. |
| `previewDataAdapter.js` POIs (`NH332_POI_SPECS`), risk scores, `previewFixtures.js` | Frontend Preview Mode (and Vercel deployment) | `DEMO_FIXTURE` | Used ONLY when `VITE_SPEEDTWIN_API_BASE_URL` is empty (or in remaining disconnected components flagged in Integration Report). |
| Live Drive Demo / Replay playback & Digital Twin isolated dry-run | Live Drive, Module 7 Digital Twin | `SIMULATED_DATA` | Explicitly badged as simulated; backend enforces hard isolation so `SIMULATED_DEMO` outcomes never enter verified KB or production model weights. |
| Field speed observations, SpeedGuard journeys, historical crashes, post-intervention outcomes | Atlas DB collections | `VERIFIED_FIELD_DATA` (**0 records**) | Collections & schemas exist and enforce strict provenance tags, but currently hold **0 verified real-world records** on MongoDB Atlas. |
