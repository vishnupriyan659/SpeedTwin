# External API Integration Audit (`docs/backend-audit/EXTERNAL_API_AUDIT.md`)

## 1. OpenStreetMap & Overpass API
- **Status:** Operational (`overpass-api.de`, `overpass.kumi.systems`, official OSM v0.6 fallback, plus local `datasets/cached/*.osm.json` and MongoDB `RoadDataCache`).
- **Extracted Attributes:** Road geometry, `highway` class, `name`, `ref`, `lanes`, `width`, `surface`, `shoulder`, `maxspeed` (+ forward/backward/conditional), `lit`, schools, hospitals, bus stops, crossings, junctions, traffic signals, speed breakers, roundabouts, buildings.
- **Real Limitation:** Rural Tamil Nadu OSM coverage has sparse `maxspeed`, `lit`, `shoulder`, and `sidewalk` tags; SpeedTwin preserves these honestly as `UNKNOWN` / `MISSING_IN_OSM`.

## 2. TomTom Traffic API (Flow v4, Incident Details v5, Flow Tiles v4)
- **Status:** Configured via `.env` (`TOMTOM_API_KEY` verified loaded without exposing key) and operational.
- **Live Verification:** `GET /api/chennai/provider-status` confirmed `configured: true`; `GET /api/chennai/viewport?hub=anna-salai` returned `200 OK` with genuine live flow & incidents (`50` cached `chennaiincidents`, `14` `trafficobservations`).
- **Rural Coverage:** Audited at `zoom=14` with a `<= 90 m` Turf.js polyline snap gate (`datasets/cached/rural_traffic_coverage_audit.json`): `13/18` rural/highway probes returned live flow (`72.2%`), while `5/18` (`27.8%`) rural village roads returned `LIVE_TRAFFIC_UNAVAILABLE`.
- **Quota & Caching:** Server-side RAM + MongoDB TTL cache prevents quota exhaustion.

## 3. Open-Meteo Forecast API v1 (`https://api.open-meteo.com/v1/forecast`)
- **Status:** Operational (free, CC-BY 4.0, no API key).
- **Live Verification:** `GET /api/v9/nightsight/context?lat=11.926&lng=79.546` returned `200 OK` with live Villupuram temperature, wind, precipitation, WMO condition code, atmospheric visibility (m), 30-min MongoDB cache (`weatherobservations`), and explicit caveat that atmospheric visibility != roadway Stopping Sight Distance (SSD).

## 4. Other Providers (Geocoding / Routing / Elevation)
- **Nominatim Geocoding:** Used only on the frontend (`DynamicExplorerPage.jsx`) for location search; not wrapped in a backend geocoding endpoint.
- **Routing (OSRM / Valhalla / GraphHopper / TomTom Routing):** **NOT CONFIGURED / NOT IMPLEMENTED.**
- **Elevation / Gradient DEM (Open-Elevation / SRTM):** **NOT CONFIGURED / NOT IMPLEMENTED.**
