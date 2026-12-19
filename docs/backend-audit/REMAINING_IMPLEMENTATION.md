# Remaining Backend Implementation Roadmap (`docs/backend-audit/REMAINING_IMPLEMENTATION.md`)

## 1. Missing Critical Features (Next Development Phase)
1. **Destination-Based Routing & Navigation Engine:** Integrate OSRM / Valhalla / TomTom Routing API (`Ambattur -> Tiruvallur`), backend geocoding/autocomplete proxy, turn-by-turn maneuvers, ETA, remaining distance, off-route deviation detection, and automatic rerouting.
2. **Dynamic On-The-Fly Route Segmentation & Corridor POI Tiling:** Segment any arbitrary routed polyline into connected safety units and batch-fetch schools/curves/junctions along the route buffer without hitting Overpass timeouts.
3. **Authenticated Multi-User Security (`User` model):** Replace demo header-role guard with JWT/session authentication for road authority reviewers before public multi-tenant launch.

## 2. Missing Important Features
4. **Full Self-Learning Digital Twin Loop (V10 Phases 2–8):** Intervention outcome monitoring, similar-road matching, intervention effectiveness ledger, model drift detection, engineer approval workflow, and versioned model rollback.
5. **Indian IRC:67 Traffic Sign Recognition Model:** Generic COCO-SSD only detects `stop sign` and `traffic light`; integrate/train an Apache/MIT-compatible Indian road sign classifier and video-frame extraction pipeline.
6. **Road Elevation / Gradient Integration:** Add SRTM/Open-Elevation gradient calculation for rural hill/ghat roads and SSD grade correction (`f ± G`).
7. **Socket.IO Client-Server Sync or Removal:** Either wire `socket.io-client` for live authority monitoring or remove unused `live:update` server broadcasts.

## 3. External Data & Physical Testing Requirements
- Whitelist production/developer IP in MongoDB Atlas Network Access so `external_mongodb` stays active consistently.
- Collect physical passenger-based smartphone GPS journeys & radar/stopwatch reference speeds on Villupuram NH-332, SH-58, and Ambattur–Tiruvallur.
