# SpeedTwin Backend — Postman Manual Testing Guide (Master Phases 0–9)

## 1. Files to Import into Postman
1. **Collection:** `docs/postman/SpeedTwin_Backend.postman_collection.json` (`130` registered endpoints across `18` folders)
2. **Environment:** `docs/postman/SpeedTwin_Local.postman_environment.json` (defaults `baseUrl` to `http://localhost:5000`)

> **Security:** Zero passwords, MongoDB URIs, or TomTom API keys are stored inside the collection or environment files.

---

## 2. Recommended Step-by-Step Verification Sequence

### A. Health & Real Authentication (`01 - Backend Health and Auth`)
1. `GET /api/health` -> verify `status: "ok"` and database connection mode.
2. `POST /api/auth/register` -> creates an engineer account and auto-stores `{{authToken}}` in your Postman environment.
3. `GET /api/auth/me` -> confirms Bearer JWT decoding (`role: "engineer"`).

### B. Real Destination-Based Navigation: Ambattur -> Tiruvallur (`05 - Navigation and Routing`)
4. `GET /api/nav/geocode?q=Ambattur,+Tamil+Nadu` -> verify real coordinates (`~13.1018, 80.1612`) from TomTom Search v2 (or OSM Nominatim fallback).
5. `POST /api/nav/routes` with:
   ```json
   {
     "origin": "Ambattur, Tamil Nadu",
     "destination": "Tiruvallur, Tamil Nadu",
     "vehicleCategory": "car",
     "includeAlternatives": true,
     "autoAnalyseSafety": true
   }
   ```
   -> Auto-saves `{{routeId}}`. Inspect `distanceMetres` (~36.7 km), `travelTimeSeconds`, `maneuvers[]`, `segments[]`, `continuousZones[]`, `hazards[]`, and `segments[].driverGuidance` (verify `doesNotGuaranteeSafeDriving: true`).
6. `GET /api/nav/routes/{{routeId}}/offline-pack` -> downloads the compact ODbL-attributed offline safety bundle.
7. `POST /api/nav/sessions/start` (with `"mode": "SIMULATED_DEMONSTRATION_MODE"`) -> auto-saves `{{navSessionCode}}`.
8. `POST /api/nav/sessions/{{navSessionCode}}/replay-step` -> advances along the real Ambattur->Tiruvallur route and returns active segment, upcoming hazards, remaining distance/ETA, and bilingual English + Tamil (`voiceEn` / `voiceTa`) prompts.
9. *(Optional Live GPS check)* Start a `LIVE_GPS_MODE` session with `"consentGranted": true` and send `POST /api/nav/sessions/{{navSessionCode}}/update` with `horizontalAccuracyM: 85` to observe automatic low-accuracy guidance suppression (`LOW_GPS_ACCURACY_GUIDANCE_SUPPRESSED`), or send two consecutive off-route coordinates to observe `deviationConfirmed: true` -> `POST /api/nav/sessions/{{navSessionCode}}/reroute`.

### C. Rural Corridor Pilot & PS1 Modules (`03`, `06`, `09`–`12`)
10. `GET /api/corridors` -> auto-sets `{{corridorId}}` (NH-332 Koliyanur–Valavanur).
11. `GET /api/corridors/{{corridorId}}/segments` -> auto-sets `{{segmentId}}`.
12. `POST /api/v9/roadaudit/assessments/{{segmentId}}` -> persists `RoadDesignAssessment` with live Open-Meteo SRTM elevation gradient; auto-sets `{{assessmentId}}`.
13. `POST /api/v9/roadaudit/assessments/{{assessmentId}}/review` -> approves/reviews engineering audit.
14. `GET /api/v9/speedguard/heatmap/{{corridorId}}` -> verifies `k >= 3` independent-journey privacy suppression.
15. `GET /api/v9/signaudit/conflicts/{{segmentId}}` and `GET /api/v9/signaudit/validation` -> checks multi-source speed-limit conflict detection & honest `NOT_EVALUATED` sign CV status.
16. `GET /api/v9/nightsight/day-night-compare/{{segmentId}}` -> compares Daytime, Twilight, and Nighttime SSD & lighting evidence.

### D. Self-Learning Digital Twin (`13 - Intervention Planning and Self-Learning Twin`)
17. `POST /api/v10/self-learning/interventions` -> freezes pre-intervention baseline and auto-sets `{{trackerId}}`.
18. `PATCH /api/v10/self-learning/interventions/{{trackerId}}/status` -> transitions status to `IMPLEMENTED`.
19. `POST /api/v10/self-learning/interventions/{{trackerId}}/outcomes` -> record `SIMULATED_DEMO` (strictly isolated as `SIMULATED_DEMO_ONLY`, blocked from production calibration) or `VERIFIED_FIELD_DATA`.
20. `GET /api/v10/self-learning/knowledge-base` and `GET /api/v10/self-learning/similar-roads/{{segmentId}}` -> inspect verified outcomes and explainable cosine-similar road matches.
21. `POST /api/v10/self-learning/adaptive-candidates/propose` -> `POST .../review` -> `POST .../rollback`.

### E. Comprehensive Scientific Validation & Field CSV Templates (`15` & `16`)
22. `GET /api/v10/validation/comprehensive` -> inspect all 7 empirical validation domains under the 6-state taxonomy.
23. `GET /api/v10/field/templates/speeds.csv` (or `gps_journeys.csv`, `road_geometry.csv`, `signs.csv`, `night_visibility.csv`, `crashes.csv`, `intervention_outcomes.csv`).
