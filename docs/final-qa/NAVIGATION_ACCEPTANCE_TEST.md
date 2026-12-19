# SpeedTwin — Destination-Based Navigation & Dynamic Route Safety Acceptance Test

**Executed Live Against:** `http://localhost:5000/api/nav/*` on `2026-12-20` (after `BUG-QA-02` & `BUG-QA-14` fixes)  
**Primary Providers Verified Live:** `TOMTOM_SEARCH_V2`, `OSM_NOMINATIM` (rural-town disambiguation), `TOMTOM_ROUTING_V1`

## 1. Live Tested Origin–Destination Pairs (6 Routes + Invalid Handling)

| Route & Direction | Vehicle | Resolved Origin | Resolved Destination | Provider | Distance | Est. Time | Turns / Alts | Safety Segments / Zones | Hazards Discovered | Elapsed |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Ambattur → Tiruvallur** (Forward) | `car` | `Ambattur, Chennai, Tamil Nadu` (`13.1018, 80.1612`) | `Tiruvallur, Tamil Nadu` (`13.1429, 79.9075`) | `TOMTOM_ROUTING_V1` | **`33.71 km`** | **`50.6 min`** | `16` / `1` | `97` / `19` | `26` (`18` sharp curves, `8` turns) | `9.28s` |
| **Tiruvallur → Ambattur** (Reverse) | `motorcycle` | `Tiruvallur, Tamil Nadu` (`13.1429, 79.9075`) | `Ambattur, Chennai, Tamil Nadu` (`13.1018, 80.1612`) | `TOMTOM_ROUTING_V1` | **`34.76 km`** | **`48.7 min`** | `13` / `1` | `100` / `18` | `22` (`15` sharp curves, `7` turns) | `9.77s` |
| **Koliyanur → Valavanur** (NH-332 Rural) | `car` | `Koliyanur, Viluppuram` (`11.9285, 79.5437`) | `Valavanur, Viluppuram` (`11.9227, 79.5858`) | `TOMTOM_ROUTING_V1` | **`4.97 km`** | **`6.2 min`** | `4` / `1` | `34` / `7` | `4` (`3` sharp curves, `1` turn) | `4.27s` |
| **Chengalpattu → Thirukazhukundram** (SH-58 Rural) | `car` | `Chengalpattu, Tamil Nadu` (`12.6936, 79.9805`) | `Thirukazhukundram, Chengalpattu` (`12.6021, 80.0591`) | `TOMTOM_ROUTING_V1` | **`14.85 km`** | **`21.4 min`** | `7` / `1` | `43` / `9` | `12` (`9` sharp curves, `3` turns) | `8.28s` |
| **Kundrathur → Sriperumbudur** (Extra 1) | `bus` | `Kundrathur, Chennai` (`12.9977, 80.0963`) | `Sriperumbudur, Tamil Nadu` (`12.9748, 79.9569`) | `TOMTOM_ROUTING_V1` | **`23.62 km`** | **`36.3 min`** | `9` / `1` | `68` / `12` | `9` (`6` sharp curves, `3` turns) | `3.44s` |
| **Villupuram → Tindivanam** (Extra 2) | `truck` | `Villupuram, Tamil Nadu` (`11.9447, 79.4735`) | `Tindivanam, Tamil Nadu` (`12.2294, 79.6513`) | `TOMTOM_ROUTING_V1` | **`38.50 km`** | **`46.7 min`** | `18` / `1` | `111` / `5` | `11` (`6` sharp curves, `5` turns) | `3.01s` |
| **Ambattur → `xyzzynonexistentplace99999`** | `car` | `Ambattur` | Unresolved | `OSM_NOMINATIM` | — | — | — | — | HTTP `404` (`Could not geocode destination`) | `<2s` |

## 2. SH-58 & NH-332 Geocoding Investigation Findings (`BUG-QA-02`)
- **Pre-fix defect:** TomTom Search v2 resolved `"Thirukazhukundram, Tamil Nadu"` to `"Thirukazukundram Road, Chengalpattu"` (`2.93 km`, a street inside Chengalpattu) and resolved `"Valavanur, Villupuram"` to `"Villupuram, Tamil Nadu"` (west of Koliyanur instead of east along NH-332).
- **Post-fix verification:** `geocodeLocation()` now ranks `Geography` entities above `Street` entities and automatically cross-queries OSM Nominatim when TomTom falls back to a street or omits the primary requested rural town. SH-58 now accurately spans **`14.85 km`** (`Chengalpattu -> Thirukazhukundram`) and NH-332 spans **`4.97 km`** east (`Koliyanur -> Valavanur`).

## 3. Overpass POI Coverage Behaviour (`BUG-QA-14`)
- When public Overpass mirrors respond normally, bounded corridor tiles return real OSM schools, hospitals, bus stops, crossings, speed breakers, signals, and `maxspeed`/`lit` way tags (`poiCoverageStatus: "OSM_CORRIDOR_RETRIEVED"`), cached for 24h in `RoadDataCache`.
- During consecutive rapid 6-route acceptance probing, public Overpass throttled requests; after `BUG-QA-14` circuit-breaking, every route completed in `3–9.7s`, retained full geometry-derived curvature & turn hazards, explicitly reported `OSM_OVERPASS_UNAVAILABLE_GEOMETRY_ONLY`, and fabricated **zero** synthetic POIs.
