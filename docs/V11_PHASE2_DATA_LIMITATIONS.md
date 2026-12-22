# SpeedTwin V11 — Phase 2 Data, Methodological & Operational Limitations

**Last Updated:** 2026-12-21  
**Empirically Evaluated Domains:** **`0 / 7`** *(unchanged from Phase 1 — zero synthetic data was promoted to empirical validation)*

---

## 1. Genuine Data Gaps Confirmed in Phase 2
1. **Zero Segment-Level Authorised Crash Records:** iRAD/eDAR and TN Police FIR GPS crash datasets require formal government/IITM CoERS data-sharing approval (`REQUIRES_PERMISSION`). MoRTH 2022–2023 state totals are retained strictly as `CONTEXTUAL_EVIDENCE_ONLY`.
2. **Zero Independent Field Speed Surveys:** Commercial TomTom Traffic Flow probes (`13/18` available in cached audit) are `CACHED_PROVIDER_DATA` and cannot serve as independent ground truth or legal speed limits. Physical radar/multi-journey GNSS campaigns on NH-332 and SH-58 remain pending.
3. **Zero Labelled Tamil Nadu Traffic Sign Images:** `IDD` and `Mapillary Traffic Sign Dataset` require manual portal registration, and `GTSRB` (German signs) is `INCOMPATIBLE_WITH_VALIDATION` for Indian IRC:67 signs. Pretrained COCO-SSD does not detect Indian triangular cautionary signs.
4. **Persistent Rural OSM Blind Spots After Enrichment:** Even after fresh `2026-12-21` OSM API v0.6 enrichment enriched `110/182` segments (adding `73` village/hamlet links, `45` surface tags, `4` roundabout links, `3` traffic-calming links), `0/182` segments have OSM `width`, `lit`/`street_lamp`, `traffic_sign`, `operatingSpeedKmh`, `pavedShoulder`, or `pedestrianSeparation` tags.
5. **ERA5 Reanalysis Grid Resolution:** Open-Meteo Historical Weather (`1,440` hourly points) is an ECMWF ERA5 `~9–25 km` reanalysis model (`METEOROLOGICAL_REANALYSIS_MODEL`), not a micro-scale roadside weather sensor, and atmospheric visibility is never geometric roadway Stopping Sight Distance (SSD).
6. **Atlas Network IP Whitelist TLS Alert:** During Phase 2, outbound MongoDB Atlas connection returned `ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR` due to current machine IP not being on the Atlas Network Access whitelist after network change. Certificate verification was **never disabled**; all Phase 2 experiments and tests ran safely on isolated in-memory MongoDB (`forceMemory: true`). To reconnect Atlas, whitelist the current IP in MongoDB Atlas → Network Access.

---

## 2. Strict Five-Way Results Separation
SpeedTwin V11 never combines the following five distinct evidence tiers into an overall accuracy figure:
- **Software Correctness:** Unit/integration/E2E tests (`102` Vitest + `6` E2E + `3` Visual), OCR CER arithmetic, synthetic exact budget check.
- **Model-Based Simulations:** Budget 4-method comparison (`EXP-05`), 9-factor risk sensitivity (`EXP-06`), 4-hour field inspection shift simulation (`EXP-07`).
- **Real-World Map Coverage:** 182-segment OSM v0.6 enrichment (`EXP-01`), cross-source snapshot consistency (`EXP-08`), Open-Meteo ERA5 weather archive.
- **Independent Empirical Validation:** Currently **`0 / 7`** domains (`EXP-02` physical field audit, `EXP-03` labelled Indian signs, `EXP-04` independent speed study all remain `REQUIRES_FIELD_COLLECTION`).
- **Actual Intervention Outcomes:** Currently **`0`** real post-implementation treated/control sites.
