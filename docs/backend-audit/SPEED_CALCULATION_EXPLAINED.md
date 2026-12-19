# Speed Calculation Pipeline & Genuine Segment Traces (`docs/backend-audit/SPEED_CALCULATION_EXPLAINED.md`)

## 1. How the Six Speed Categories Are Computed Independently
1. **Authority/Field Verified Posted Limit:** Queried from `PostedSpeedLimit` (`AUTHORITY_VERIFIED_LIMIT` / `FIELD_VERIFIED_LIMIT`) or human-verified `TrafficSignObservation` (`SIGN_VERIFIED`). Never invented; returns `null` (`UNAVAILABLE`) when absent.
2. **OpenStreetMap Recorded Limit:** Parsed from `segment.infrastructure.postedSpeedKmh` (OSM `maxspeed` tag). Marked `OBSERVED_MAP_TAG_UNVERIFIED` (`STATIC_MAP_DATA`).
3. **Smartphone GPS Speed:** From browser `navigator.geolocation.watchPosition` (`m/s * 3.6`, `DEVICE_GPS`) or geodesic distance / elapsed time (`GPS_DISTANCE_ESTIMATE`), filtered for accuracy `<= 120 m`, non-stale timestamps, and stationary drift `< 2.2 km/h`.
4. **External Traffic Flow Speed:** Live or cached TomTom Flow v4 (`zoom=14`, `<= 90 m` polyline snap). Explicitly labelled prevailing traffic flow — NOT proof of safe speed.
5. **Predicted Operating Speed:** `speedFusionService.js` (Normal-Normal Bayesian fusion / JS Ridge regression when `>= 12` real observations exist; otherwise `UNKNOWN`/`MISSING`) and V10 `speedPredictionValidationService.js` (`MEAN_OPERATING_SPEED` vs `V85_FREE_FLOW_SPEED` baselines).
6. **Contextual Advisory Speed Benchmark:** Base Safe System rule from `benchmarkService.js` (`country-packs/india.json`, separation-gated for VRU zones + horizontal curve `V = sqrt(127 * R * 0.18)` override) refined by `CONTEXTUAL_SPEED_CONFIG` in `speedIntelligenceService.js` for confirmed road attributes, rainfall, fog, and nighttime conflict. Rounded to 5 km/h increments. **Never presented as a legal limit.**

## 2. Why Does a School Zone Show 30–40 km/h?
- **Function:** `evaluateSafeSpeedBenchmark()` in `server/src/services/context/benchmarkService.js` + `buildSegmentSpeedIntelligence()` in `server/src/services/v9/speedIntelligenceService.js`.
- **Trigger:** OSM `amenity=school` within proximity triggers `school_zone` context -> matches `RULE_SCHOOL_ZONE` in `country-packs/india.json` (`30 km/h` unseparated / `40 km/h` confirmed pedestrian-separated).
- **Is it an official legal restriction?** **No** — it is a configurable Safe System screening rule (WHO/IRC:103 pedestrian survivability).
- **What if school data is missing or on a parallel road?** Missing OSM schools are not detected (recorded as unobserved); `hazardAlertService.js` filters lateral distance (`<= 150 m` to matched road centerline) and forward heading cone (`<= 72°`), though OSM does not encode which road a school gate physically faces.

## 3. Three Genuine Live Calculation Traces (From `GET /api/v10/speed/explain/:id`)

### Trace 1 — `NH332K-S005` (`open_divided_highway`, `primary`, NH-332)
- **Inputs:** `roadClassification=primary`, `medianAvailable=YES`, no school/village core, `osmMaxspeed=40 km/h`, `evidenceCompleteness=0.63`, `daylight=DAYTIME`, `weather=Clear`.
- **Calculation:** Base rule `RULE_DIVIDED_HIGHWAY` -> `80 km/h` advisory benchmark.
- **Output:** Verified Legal: `UNAVAILABLE` | OSM Recorded: `40 km/h` | Advisory Benchmark: **`80 km/h`** | Confidence: `MODERATE` | **BUG-04 Conflict Flag:** Explicitly warns that OSM recorded `40 km/h` is lower than `80 km/h` open-road benchmark and the lower roadside sign governs pending field verification.

### Trace 2 — `NH332K-S015` (`school_zone`, `primary`, Koliyanur–Valavanur)
- **Inputs:** Mapped school proximity (`school_zone` context), `pedestrianSeparation=UNKNOWN` (conservative unseparated Safe System branch applied), `osmMaxspeed=40 km/h`.
- **Calculation:** `RULE_SCHOOL_ZONE` unseparated -> **`30 km/h`** preliminary advisory benchmark.
- **Output:** Verified Legal: `UNAVAILABLE` | OSM Recorded: `40 km/h` | Advisory Benchmark: **`30 km/h`** | Confidence: `LOW` | Missing attributes flagged (`pedestrianSeparation`, `pavedShoulder`, `surfaceType`, `roadLighting`).

### Trace 3 — `SH58CH-S001` (`junction`, `primary`, SH-58 Chengalpattu–Thirukazhukundram)
- **Inputs:** At-grade rural junction (`junctionCount75m >= 1`), `osmMaxspeed=null` (`MISSING_IN_OSM`), low OSM attribute completeness (`~33%`).
- **Calculation:** `RULE_AT_GRADE_JUNCTION` -> **`50 km/h`** preliminary advisory benchmark.
- **Output:** Verified Legal: `UNAVAILABLE` | OSM Recorded: `MISSING_IN_OSM` | Advisory Benchmark: **`50 km/h`** | Confidence: `LOW` (`VERIFY_FIRST` decision class).
