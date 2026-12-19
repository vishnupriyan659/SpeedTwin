# Destination-Based Navigation Gap Audit (`docs/backend-audit/NAVIGATION_GAP_ANALYSIS.md`)

**Target Scenario Evaluated:** Starting point **Ambattur, Tamil Nadu** -> Destination **Tiruvallur, Tamil Nadu** (~28 km inter-city/rural highway journey).

## 22-Capability Readiness Table

| # | Capability | Audit Status | Actual Backend Evidence |
| :-: | :--- | :--- | :--- |
| 1 | Geocoding | **Partially implemented** | Only frontend calls Nominatim directly (`DynamicExplorerPage.jsx`); no backend `/api/nav/geocode` proxy/cache |
| 2 | Reverse geocoding | **Not implemented** | No backend reverse-geocoding endpoint |
| 3 | Location autocomplete | **Not implemented** | No debounced autocomplete endpoint or provider |
| 4 | Destination search | **Not implemented** | No start/destination journey planner API |
| 5 | Route calculation (Ambattur -> Tiruvallur) | **Not implemented** | `POST /api/live/custom-corridor` only stitches local Overpass ways inside a small radius (~2–5 km); fails for 28 km inter-city routes |
| 6 | Routing provider integration (OSRM / Valhalla / TomTom Routing) | **Not implemented** | Zero routing engine references in `server/src/` |
| 7 | Connected road graph generation | **Partially implemented** | Local in-memory Overpass Dijkstra exists in `roadLookupService.js` for short stretches only |
| 8 | Turn-by-turn navigation instructions | **Not implemented** | No maneuver / step-by-step instruction model |
| 9 | Route geometry processing | **Partially implemented** | Turf.js LineString length & snapping exist for corridors |
| 10 | Automatic route segmentation | **Partially implemented** | `segmentationService.js` segments fixed 100 m corridors, not arbitrary dynamic routing polylines on the fly |
| 11 | Corridor-based POI retrieval | **Partially implemented** | Bounding-box Overpass fetch exists; needs tiled route-corridor buffer query for long routes |
| 12 | Distance along route calculations | **Partially implemented** | Straight-line & local polyline distance via Turf.js; no full route remaining-distance engine |
| 13 | GPS map matching | **Fully implemented and verified** | `mapMatchingService.js` (perpendicular snap + heading + continuity + `ROAD_MATCH_UNCERTAIN`) |
| 14 | Direction-aware hazard detection | **Fully implemented and verified** | `hazardAlertService.js` (forward 140° cone, lateral filter, EN/TA warnings, night/weather) |
| 15 | ETA calculation | **Not implemented** | No travel-time / ETA calculator |
| 16 | Remaining distance | **Not implemented** | No active-route remaining-distance tracker |
| 17 | Route deviation detection | **Not implemented** | No off-route threshold trigger for active navigation |
| 18 | Automatic rerouting | **Not implemented** | Requires routing provider integration |
| 19 | Journey session handling | **Fully implemented and verified** | `journeyService.js` + `v10Controller.js` (`GPSJourney` & `FieldObservationSession`) |
| 20 | Recorded route replay | **Partially implemented** | `LiveDrivePage.jsx` supports bannered synthetic NH-332 replay; saved-journey playback endpoint exists (`GET /api/live/journeys/:id`) |
| 21 | Live GPS processing | **Fully implemented and verified** | `liveSpeedService.js` (`DEVICE_GPS` / `GPS_DISTANCE_ESTIMATE` / drift & accuracy filtering) |
| 22 | Dynamic segment switching | **Fully implemented and verified** | `POST /api/live/match-and-assess` updates matched road & advisory on each GPS fix |

## Summary Verdict for Ambattur -> Tiruvallur
**NO — the current backend CANNOT yet execute destination-based navigation from Ambattur to Tiruvallur.**  
To enable it in the next phase, the backend needs: (1) an open/free routing provider (e.g., OSRM / Valhalla / TomTom Routing API), (2) backend geocoding/autocomplete proxy, (3) corridor-buffered dynamic route segmentation + POI tiling along arbitrary polylines, and (4) turn-by-turn maneuver, ETA, remaining-distance, and off-route rerouting state endpoints.
