# SpeedTwin v9 — Scientific & Software Validation Report

## 1. Automated Software Verification Summary

SpeedTwin v9 separates **automated software correctness verification** from **empirical field model accuracy**:

- **Production Frontend Build (`npm.cmd run build`):** Passed (`vite v6.4.6`, `2,429` modules compiled cleanly).
- **Unit & Integration Suite (`npm.cmd run test` / Vitest):** **`8/8` test suites passed (`47/47` tests passed)**:
  - `tests/unit/v9Modules.test.js` (`10/10` passed): Continuous speed-zone oscillation suppression, April 2025 NH-332 bypass vs bypassed settlement alignment classification, curve/successive-curve/junction screening, `UNKNOWN` vs `CONFIRMED_ABSENT` infrastructure evidence, SpeedGuard `POSTED_LIMIT_EXCEEDED` vs `ADVISORY_BENCHMARK_EXCEEDED` vs `POSTED_LIMIT_UNKNOWN` differentiation & cooldown, speed-sensitive warning distance, `pngjs` RGB tensor decoding, NOAA solar day/night geometry for Villupuram, and IRC:73 Stopping Sight Distance kinematics.
  - `tests/integration/v9RuralPilot.test.js` (`11/11` passed): Live `/api/health` (`v9.0.0`), 962-road Villupuram rural network API, continuous & transition zones, virtual average-speed checkpoint traversal + GPS quality-gate rejection, single-vehicle 20-ping deduplication (`1 journey = 1 vehicle`), patrol beat optimiser vs 3 baselines, ODbL-clean offline pack generation, SignAudit mandatory human verification gate, sample-demo isolation (`isSampleDemo: true`), signage PDF/CSV & RoadAudit CSV exports, NightSight `LIGHTING_UNKNOWN` default honesty, authorised historical crash import, and PS1 five-module validation run.
  - Existing v7/v8/Chennai regression suites (`26/26` passed): `geospatialAndContext.test.js`, `riskUncertaintyBudget.test.js`, `liveRoadIntelligence.test.js`, `apiWorkflow.test.js`, `liveApiWorkflow.test.js`, `chennaiPilot.test.js`.

---

## 2. Genuine Rural Data & Provider Coverage Audit Findings

1. **Villupuram Regional OSM Network (`datasets/cached/tn_villupuram_rural_pilot.osm.json`):**
   - `11,318` OSM elements -> `962` mapped roads (`324.88 km`), `25` schools, `8` bus stops, `18` `street_lamp` nodes.
   - Functional breakdown: `37.231 km` upgraded 4-lane NH-332 bypass, `7.367 km` bypassed Koliyanur–Valavanur settlement highway, `20.222 km` connecting NH-36, `43.832 km` rural village connectors, `213.748 km` internal village habitation streets.
2. **TomTom Rural Traffic Flow v4 Coverage Audit (`datasets/cached/rural_traffic_coverage_audit.json`):**
   - Tested `18` rural/highway locations at `zoom=14` with `<= 90 m` polyline snap check.
   - `13/18` (`72.2%`) returned genuine provider flow; `5/18` (`27.8%`) on rural village connectors/lanes lacked commercial probe coverage and are transparently reported as `LIVE_TRAFFIC_UNAVAILABLE`.

---

## 3. Honest Field Validation Status (`NOT_EVALUATED` Disclosures)

In accordance with strict scientific integrity rules, the following empirical benchmarks remain `NOT_EVALUATED` until physical multi-vehicle field data is uploaded:

| Evaluation Dimension | Current Status | Reason / Threshold Required |
| :--- | :--- | :--- |
| **Rural Operating Speed Prediction MAE / RMSE** | `NOT_EVALUATED` | Requires `>= 20` independent radar or multi-vehicle GPS reference observations across distinct vehicles/journeys. |
| **RoadAudit Field Infrastructure Precision / Recall** | `NOT_EVALUATED` | OSM topological consistency is verified, but physical ground-truth precision/recall requires `>= 10` confirmed on-site RoadAudit field surveys. |
| **SignAudit AI Indian Sign Detection F1** | `NOT_EVALUATED` | Generic Apache-2.0 COCO-SSD (`lite_mobilenet_v2`) covers `stop sign` and `traffic light`, while Tesseract OCR assists with speed digits; full Indian IRC:67 cautionary sign accuracy requires a labelled rural Indian field sign dataset and mandatory engineer confirmation. |
| **Post-Intervention Crash Reduction %** | `NOT_EVALUATED` | Before/after scenario outputs represent hypothetical engineering screening ranges from `country-packs/india.json` literature priors, not empirical post-construction crash reductions. |
