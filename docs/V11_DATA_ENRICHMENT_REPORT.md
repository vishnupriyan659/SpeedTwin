# SpeedTwin V11 — Phase 2 Rural Road Evidence Enrichment Report (182 Segments)

**Engine:** `server/src/services/v11/ruralRoadEnrichmentService.js`  
**Endpoint:** `GET /api/v11/phase2/enrichment/coverage`  
**Data Sources:** Fresh OpenStreetMap API v0.6 full-tag snapshots (`DS-OSM-V06-ENRICH-NH332`, `DS-OSM-V06-ENRICH-SH58`, retrieved `2026-12-21`, ODbL 1.0)  
**Target Storage Policy:** Executed non-destructively against isolated development/staging evaluation — **existing MongoDB Atlas data was NOT modified**.

---

## 1. Parallel-Road-Safe Geospatial Matching Policy
To prevent attributes from adjacent parallel service roads or crossing village streets from corrupting primary highway segments, every candidate OSM way is filtered by `DEFAULT_GEOSPATIAL_MATCH_POLICY`:
- **Centreline distance gate:** `<= 22 m`
- **Axial direction alignment gate:** bearing delta `<= 28°` (rejects perpendicular cross-streets)
- **Parallel road rejection guardrail:** rejects parallel `service`/`residential`/`unclassified`/`track` ways offset `> 6 m` from a `trunk`/`primary`/`secondary` corridor, and rejects unnamed/differently-named parallel ways offset `> 18 m`.
- **Measured rejections across 182 segments:** **`46` adjacent/parallel road candidates cleanly rejected** during matching.

---

## 2. Combined Before-and-After Coverage Table (All 182 Segments: NH-332 = 76, SH-58 = 106)

- **Total segments audited:** `182`
- **Segments enriched with at least 1 newly discovered genuine OSM attribute:** **`110 / 182` (`60.4%`)**
- **Segments still requiring physical field inspection for critical safety attributes:** **`182 / 182` (`100%`)** — because OSM does not supply operating speeds, verified lighting, or verified pedestrian separation on rural Tamil Nadu highways.

| Attribute (21 Audited) | Before Count (/182) | After Count (/182) | Net Gain | Before % | After % | Remaining Unknown (/182) | Provenance / Status |
|---|---:|---:|---:|---:|---:|---:|---|
| **`villageOrHamletContext`** | `0` | **`73`** | **`+73`** | `0.0%` | **`40.1%`** | `109` | Newly extracted from OSM `place=village\|hamlet` (`2` NH-332 + `20` SH-58 nodes) |
| **`surfaceType`** | `0` | **`45`** | **`+45`** | `0.0%` | **`24.7%`** | `137` | Newly extracted from matched OSM `surface` tags (`MAP_DERIVED_DATA`) |
| **`roundabout`** | `0` | **`4`** | **`+4`** | `0.0%` | **`2.2%`** | `178` | Newly extracted from OSM `junction=roundabout` (1 on NH-332, 1 on SH-58) |
| **`trafficCalming`** | `0` | **`3`** | **`+3`** | `0.0%` | **`1.6%`** | `179` | Newly extracted from OSM `traffic_calming` nodes on SH-58 |
| `postedSpeedKmh` | `76` | `76` | `0` | `41.8%` | `41.8%` | `106` | Present on all 76 NH-332 segs; **0/106 on SH-58** (left unknown, never invented) |
| `laneCount` | `182` | `182` | `0` | `100.0%` | `100.0%` | `0` | Present in OSM base snapshot |
| `medianAvailable` | `23` | `23` | `0` | `12.6%` | `12.6%` | `159` | Unchanged; untagged single ways remain `UNKNOWN` |
| `curvature` | `182` | `182` | `0` | `100.0%` | `100.0%` | `0` | Derived from OSM centreline geometry |
| `junctions` | `118` | `118` | `0` | `64.8%` | `64.8%` | `64` | Topological OSM intersection nodes |
| `nearbySchools` | `16` | `16` | `0` | `8.8%` | `8.8%` | `166` | Mapped schools on NH-332; 0 mapped on SH-58 |
| `nearbyHospitals` | `7` | `7` | `0` | `3.8%` | `3.8%` | `175` | Mapped hospital proximity |
| `nearbyBusStops` | `12` | `12` | `0` | `6.6%` | `6.6%` | `170` | Mapped OSM bus stops |
| `operatingSpeedKmh` | `0` | `0` | `0` | `0.0%` | `0.0%` | `182` | **Requires independent field radar / GNSS speed study** |
| `roadWidthM` | `0` | `0` | `0` | `0.0%` | `0.0%` | `182` | **0 OSM `width` tags; requires physical tape/laser survey** |
| `pavedShoulder` | `0` | `0` | `0` | `0.0%` | `0.0%` | `182` | **Left `UNKNOWN` (never assumed absent)** |
| `pedestrianSeparation` | `0` | `0` | `0` | `0.0%` | `0.0%` | `182` | **Left `UNKNOWN` pending site audit** |
| `crossingFacility` | `0` | `0` | `0` | `0.0%` | `0.0%` | `182` | **Requires physical field check** |
| `residentialArea` | `0` | `0` | `0` | `0.0%` | `0.0%` | `182` | OSM `landuse=residential` polygons outside 250 m centreline buffer |
| `roadLighting` | `0` | `0` | `0` | `0.0%` | `0.0%` | `182` | **0 OSM `lit` / `street_lamp` tags; requires nighttime survey** |
| `warningSigns` | `0` | `0` | `0` | `0.0%` | `0.0%` | `182` | **0 OSM `traffic_sign` nodes; requires SignAudit field pass** |
| `accessRestrictions` | `0` | `0` | `0` | `0.0%` | `0.0%` | `182` | No OSM `access` restriction tags present |

---

## 3. Scientific Integrity Statement
- Every newly discovered attribute is tagged **`MAP_DERIVED_DATA`** — never merged with `VERIFIED_FIELD_OBSERVATION`.
- Zero missing values were fabricated or defaulted (`operatingSpeedKmh`, `roadWidthM`, `pavedShoulder`, `pedestrianSeparation`, `roadLighting`, `warningSigns` remain honestly `0%` where OSM has no tags).
- This enrichment quantifies **Real-World Map Coverage** (`EXP-01`) and directly feeds the Automated Field Inspection Planner (`EXP-07`).
