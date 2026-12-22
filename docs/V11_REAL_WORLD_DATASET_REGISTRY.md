# SpeedTwin V11 — Phase 2 Real-World Dataset Registry & Provenance Audit

**Registry Manifest:** `datasets/manifests/phase2_dataset_registry_manifest.json`  
**Backend API:** `GET /api/v11/phase2/datasets` · `POST /api/v11/phase2/datasets/import` *(dry-run + rollback)*  
**Audit Date:** 2026-12-21  
**Total Sources Catalogued:** **15** (`8` lawfully downloaded locally with verified SHA-256 checksums, `3` permission-gated, `3` contextual/non-segment, `1` incompatible international benchmark)

---

## 1. Master Dataset Catalogue

| Dataset ID | Name & Source Organisation | Geographic & Temporal Coverage | Licence & Attribution | Classification | Local Download & SHA-256 | Valid Use |
|---|---|---|---|---|---|---|
| `DS-OSM-NH332-BASE-2026` | OpenStreetMap NH-332 Base Snapshot (`OpenStreetMap Contributors`) | NH-332 Koliyanur–Valavanur (7.43 km, `2026-12-14`) | ODbL 1.0 (`© OpenStreetMap contributors`) | `DIRECTLY_USABLE` | `datasets/cached/tn_nh36_koliyanur_valavanur.osm.json` (`f0d644b8…`) | Corridor geometry & baseline OSM features |
| `DS-OSM-SH58-BASE-2026` | OpenStreetMap SH-58 Base Snapshot (`OpenStreetMap Contributors`) | SH-58 Chengalpattu–Thirukazhukundram (10.454 km, `2026-12-14`) | ODbL 1.0 (`© OpenStreetMap contributors`) | `DIRECTLY_USABLE` | `datasets/cached/tn_sh58_chengalpattu_thirukazhukundram.osm.json` (`9bc59a18…`) | Corridor geometry & baseline OSM features |
| `DS-OSM-V06-ENRICH-NH332` | OpenStreetMap API v0.6 Full-Tag Enrichment — NH-332 (`OpenStreetMap Contributors`) | NH-332 bbox (`658` roads, `493` buildings, `4` residential, `2` villages, `14` schools, `1` roundabout; `2026-12-21`) | ODbL 1.0 (`© OpenStreetMap contributors`) | `DIRECTLY_USABLE` | `datasets/cached/osm_v06_enrichment_nh332.json` (`73a40d93…`, `614 KB`) | Non-destructive map-derived enrichment (EXP-01, EXP-08) |
| `DS-OSM-V06-ENRICH-SH58` | OpenStreetMap API v0.6 Full-Tag Enrichment — SH-58 (`OpenStreetMap Contributors`) | SH-58 bbox (`821` roads, `20` villages/hamlets, `1` residential, `1` traffic calming, `1` roundabout; `2026-12-21`) | ODbL 1.0 (`© OpenStreetMap contributors`) | `DIRECTLY_USABLE` | `datasets/cached/osm_v06_enrichment_sh58.json` (`4b516047…`, `893 KB`) | Non-destructive map-derived enrichment (EXP-01, EXP-08) |
| `DS-OPENMETEO-ERA5-TN-2026` | Open-Meteo Historical Weather Archive (`Open-Meteo / ECMWF ERA5`) | NH-332 & SH-58 centroids (`1,440` hourly + `60` daily sunrise/sunset; `2026-11-15` to `2026-12-14`) | CC BY 4.0 (`Weather data by Open-Meteo.com`) | `DIRECTLY_USABLE` | `datasets/cached/openmeteo_historical_weather_nh332_sh58.json` (`a745c30f…`, `178 KB`) | Historical weather context, day/night stratification & sensitivity |
| `DS-OSM-CIT-KUNDRATHUR-2026` | OSM Student Pilot — CIT Kundrathur (`OpenStreetMap Contributors`) | CIT Kundrathur Campus area (`2026-12-15`) | ODbL 1.0 (`© OpenStreetMap contributors`) | `DIRECTLY_USABLE` | `datasets/cached/tn_cit_kundrathur.osm.json` (`360022ce…`) | Isolated student field collection pilot ONLY (never mixed into NH-332/SH-58) |
| `DS-OSM-TN-REFERENCE-CONTEXT-2026` | TN NH-332 OSM-Verified Segment Context Reference (`SpeedTwin Audit`) | 21 NH-332 segments (`2026-12-14`) | ODbL 1.0 | `REQUIRES_PROCESSING` | `datasets/reference/tn_reference_annotations.json` | Structural hazard screening comparison (EXP-02); NOT independent physical field survey |
| `DS-GEOFABRIK-SOUTH-INDIA` | Geofabrik India Southern Zone Extract (`Geofabrik GmbH / OSM`) | Southern India (`~536 MB` PBF / `1.2 GB` SHP, daily) | ODbL 1.0 | `REQUIRES_PROCESSING` | Not downloaded (536 MB excluded from Git; corridor v0.6 extracts used instead) | Future statewide Tamil Nadu scaling |
| `DS-TOMTOM-RURAL-COVERAGE-2026` | TomTom Traffic Flow v4 Rural Coverage Audit (`TomTom N.V.`) | 18 Villupuram & SH-58 probes (`13` live, `5` unavailable; `2026-12-17`) | TomTom Developer Terms (non-redistributable bulk cache) | `CONTEXTUAL_EVIDENCE_ONLY` | `datasets/cached/rural_traffic_coverage_audit.json` (`734219cc…`) | Rural probe coverage audit & cross-source check (EXP-08); NEVER independent ground truth |
| `DS-MORTH-RAI-TN-2022-2023` | MoRTH *Road Accidents in India* 2022 & 2023 (`MoRTH Transport Research Wing`) | Tamil Nadu State aggregates (`2022–2023`) | GODL / Public Govt Report | `CONTEXTUAL_EVIDENCE_ONLY` | Public report summary only (no segment GPS API) | Problem-statement macro context; NEVER allocated to 100m segments |
| `DS-DATA-GOV-IN-ROAD-ACCIDENTS` | OGD India Road Accident Catalogs (`NIC / data.gov.in`) | State/UT & Million-Plus City aggregates | GODL India | `CONTEXTUAL_EVIDENCE_ONLY` | Portal download / API key (no segment GPS) | Macro contextual evidence only |
| `DS-IRAD-EDAR-TN-POLICE` | iRAD / eDAR & IITM CoERS Sanjaya (`MoRTH / NIC / TN Police / IITM`) | Tamil Nadu incl. Villupuram & Chengalpattu (`2021–present`) | Restricted Government Portal | `REQUIRES_PERMISSION` | Not bypassed (authorisation required) | Future authorised segment-level crash validation |
| `DS-IDD-IIIT-HYDERABAD` | Indian Driving Dataset & MTSVD (`IIIT Hyderabad / iHub-Data`) | Indian unstructured roads (`2018–2023`) | Academic Non-Commercial (Registration Required) | `REQUIRES_PERMISSION` | Not bypassed (portal registration required) | Future Indian traffic-sign model fine-tuning/evaluation |
| `DS-MAPILLARY-MTSD` | Mapillary Traffic Sign Dataset (`Mapillary / Meta`) | Global (`>100,000` images, `~400` classes) | CC BY-NC-SA 4.0 (Portal sign-in) | `REQUIRES_PERMISSION` | Not bypassed (large archive + sign-in) | Transfer learning / generic detector check only (never TN field proof) |
| `DS-GTSRB-BENCHMARK` | German Traffic Sign Recognition Benchmark (`Ruhr-Universität Bochum`) | Germany (`>50,000` cropped images, 43 German classes) | CC0 / Public Domain | `INCOMPATIBLE_WITH_VALIDATION` | Excluded (not compatible with Indian IRC:67 validation) | Never used to claim Indian road-sign recognition accuracy |

---

## 2. Import Safety, Integrity & Rollback Controls
- All local dataset files are checksummed via SHA-256 on every `GET /api/v11/phase2/datasets` sync.
- `POST /api/v11/phase2/datasets/import` blocks any dataset classified as `REQUIRES_PERMISSION`, `UNAVAILABLE`, or `INCOMPATIBLE_WITH_VALIDATION`, defaults to `dryRun: true`, enforces schema/unit/coordinate/PII validation and duplicate rejection, logs the target DB name and `importToken`, and supports full rollback via `POST /api/v11/phase2/datasets/rollback/:importToken`.
- Large external archives (`Geofabrik 536 MB`, `MTSD`, `IDD`) and non-redistributable datasets are strictly excluded from Git.
