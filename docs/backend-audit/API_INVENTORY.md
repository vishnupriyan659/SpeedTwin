# Complete Backend API Inventory & Live Verification (`docs/backend-audit/API_INVENTORY.md`)

**Total Registered Express `/api` Routes:** **95** (`51` GET, `41` POST, `1` PUT, `2` DELETE)  
**Live Local Verification Against `http://localhost:5000`:** **49/49** read-only & non-mutating calculation endpoints verified live (`100%` 2xx), plus **46** mutating/export endpoints verified via isolated Supertest integration tests (`62/62` Vitest tests).

## Verified Endpoint Groups

| Group | Count | Live HTTP / Integration Status | Sample Latencies (Local) | External / DB Dependencies |
| :--- | :---: | :--- | :--- | :--- |
| **Health & System (`/api/health`)** | 1 | `200 OK` (Live) | `4 ms` | MongoDB status |
| **Corridors & Segments (`/api/corridors/*`, `/api/segments/*`)** | 10 | `200 OK` (Live + Supertest) | `12–95 ms` | `corridors`, `roadsegments`, `evidencerecords`, `riskassessments`, `uncertaintyresults` |
| **Verification, Interventions, Scenarios, Budget, Settings, Audit** | 13 | `200/201` (Live + Supertest) | `10–85 ms` | MongoDB + `country-packs/india.json` |
| **Datasets & Scientific Validation** | 7 | `200/201` (Live + Supertest) | `15–1100 ms` | MongoDB + `@tensorflow/tfjs` |
| **Live Road Intelligence & Journeys (`/api/live/*`)** | 15 | `200/201` (Live + Supertest) | `25–607 ms` | Overpass / OSM v0.6 / `roaddatacaches` / `gpsjourneys` |
| **Chennai Scalability Pilot (`/api/chennai/*`)** | 9 | `200/201` (Live + Supertest) | `35–7054 ms` (Anna Salai viewport + TomTom) | Cached OSM + TomTom Flow v4 / Incidents v5 / Tiles v4 |
| **V9 PS1 Five Modules (`/api/v9/*`)** | 25 | `200/201` (Live + Supertest) | `14–806 ms` | MongoDB + Open-Meteo v1 + TomTom + TF.js COCO-SSD + Tesseract |
| **V10 Phase 1 Speed, Validation, Field & Predictions (`/api/v10/*`)** | 15 | `200/201` (Live + Supertest) | `10–210 ms` | MongoDB (`fieldobservationsessions`, `fieldspeedobservations`, `speedpredictionlogs`) |

> Full machine-readable request list with headers, sample bodies, and assertions is published in `docs/postman/SpeedTwin_Backend.postman_collection.json`.
