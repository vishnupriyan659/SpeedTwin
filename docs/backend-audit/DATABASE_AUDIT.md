# MongoDB Database Audit (`docs/backend-audit/DATABASE_AUDIT.md`)

## 1. Connectivity & Fallback Behaviour
- **Observed Mode During Audit:** `embedded_mongodb_server` (`readyState: 1`, `mongodb://127.0.0.1:57675/speedtwin`).
- **Root Cause:** Primary MongoDB Atlas URI in `.env` failed server selection (`IP not whitelisted` on current host IP, exacerbated by short `2500ms` dev timeout — increased to `5500ms` in `BUG-05`).
- **Production Safety:** `server/src/config/database.js` strictly refuses embedded fallback when `NODE_ENV=production` or `USE_MEMORY_DB_FALLBACK=false` (throws error instead of silently falling back).

## 2. Independent Verification of Stored Document Counts
- **Total Collections Present:** `47` (`26` populated, `21` empty).
- **Corridors (`corridors`: `2` docs):**
  - `NH-332 (ex-NH-36) Koliyanur – Valavanur Rural-Village Highway Corridor`: `7.43 km`, **`76` assessed `roadsegments`** (`CACHED_REAL_DATA`, Tier 0).
  - `SH-58 Chengalpattu – Thirukazhukundram Rural Highway Corridor`: `10.454 km`, **`106` assessed `roadsegments`** (`CACHED_REAL_DATA`, Tier 0).
  - **Total Assessed Segments:** **`182`** (`76 + 106` — independently verified!).
  - **Distinction:** The `962` Villupuram roads (`324.88 km`) are cached OSM road objects in `datasets/cached/tn_villupuram_rural_pilot.osm.json`, whereas the `182` `roadsegments` documents in MongoDB are the 100 m fully assessed analytical units.
- **Key Populated Collections:** `evidencerecords` (`1,820`), `verificationtasks` (`586`), `riskassessments` (`182`), `uncertaintyresults` (`182`), `roadsegments` (`182`), `roaddatacaches` (`76`), `signageaudits` (`76`), `auditlogs` (`68`), `chennaiincidents` (`50`), `validationresults` (`15`), `trafficobservations` (`14`), `budgetplans` (`13`), `scenarios` (`13`), `interventions` (`12` in DB vs `17` in `country-packs/india.json` served dynamically), `transitionzones` (`8`), `nightvisibilityassessments` (`6`).
- **Empty Collections (`21`):** `dynamiccorridors`, `fieldobservationsessions`, `fieldspeedobservations`, `gpsjourneys`, `gpsobservations`, `historicalcrashrecords`, `operatingspeedstatistics`, `postedspeedlimits`, `roaddesignassessments`, `roadinfrastructureobservations`, `roadmarkingobservations`, `roadmatches`, `roadsafetyalerts`, `roadsurveys`, `speedcomplianceobservations`, `speedcompliancestatistics`, `speedobservations`, `speedpredictionlogs` (now auto-populated on explain via BUG-03 fix), `userconsents`, `users`, `virtualspeedcheckpoints`.
- **Geospatial Indexes Verified:** `2dsphere` indexes confirmed on `roadsegments`, `chennaiincidents`, `roaddatacaches`, `fieldspeedobservations`, `gpsobservations`, `trafficobservations`, `trafficsignobservations`, `weatherobservations`.
- **Pilot Example Segments Verified:** `NH332K-S005`, `NH332K-S006`, `NH332K-S015`, `SH58CH-S001`, `SH58CH-S002` all confirmed present in `roadsegments`.
