# Real Data vs Mock / Simulated Data Audit (`docs/backend-audit/REAL_VS_MOCK_DATA.md`)

Every major backend output was audited for `Math.random`, hardcoded constants, synthetic generators, and silent fallbacks:

| Data Element | Classification | Evidence / Source |
| :--- | :--- | :--- |
| Villupuram 962-road OSM network (`324.88 km`), NH-332 (76 segs), SH-58 (106 segs), 8 Chennai hubs | `CACHED_REAL_DATA` / `LIVE_EXTERNAL_DATA` | OpenStreetMap & Overpass (`datasets/cached/*.osm.json`, ODbL 1.0) |
| TomTom live speed & incidents (Chennai + 13/18 rural audit probes) | `LIVE_EXTERNAL_DATA` / `CACHED_REAL_DATA` | TomTom Flow v4 & Incident Details v5 (`TOMTOM_API_KEY` loaded from `.env`) |
| Open-Meteo rainfall, temperature, wind, atmospheric visibility | `LIVE_EXTERNAL_DATA` | `https://api.open-meteo.com/v1/forecast` (CC-BY 4.0, 30-min cache) |
| Solar sunrise, sunset, civil twilight & solar elevation | `DERIVED_CALCULATION` | Deterministic NOAA solar declination equations (`nightSightService.js`) |
| Stopping Sight Distance (`d = v*t_r + v^2/(2*g*f)`) | `DERIVED_CALCULATION` | Deterministic IRC:73 level-road kinematics |
| Contextual Safe-Speed Benchmarks & Risk Priority Scores | `RULE_BASED_ESTIMATE` / `HARDCODED_CONFIGURATION` | Configurable `country-packs/india.json` + `CONTEXTUAL_SPEED_CONFIG` (labelled preliminary advisories) |
| Intervention Unit Costs (INR) & Expected Risk Reduction Ranges | `HARDCODED_CONFIGURATION` / `RULE_BASED_ESTIMATE` | `country-packs/india.json` literature priors (not tendered BOQ or proven crash reductions) |
| `POST /api/corridors/:id/synthetic-demo` & Live Drive `Synthetic Replay` | `SIMULATED_DEMO` | Strictly gated behind `ALLOW_SYNTHETIC_DEMO`, tagged `SYNTHETIC_DEMO`, excluded from real validation |
| `SignAudit` Isolated Sample Canvas Test (`isSampleDemo: true`) | `SIMULATED_DEMO` | Isolated from real segments (`segmentCode: null`) |
| Rural Operating Speed MAE / RMSE & Indian Sign F1 | `UNAVAILABLE` (`NOT_EVALUATED`) | Zero fabricated accuracy metrics; withheld until genuine field observations exist |
| `Math.random` usage in `server/src/` | Verified Clean | Used ONLY for random ID suffix generation (`FOB-...`, `PRED-...`), NEVER for fake speeds, traffic, crashes, or validation scores. Monte Carlo uses deterministic seeded PRNG (`randomSeed = 42`). |
