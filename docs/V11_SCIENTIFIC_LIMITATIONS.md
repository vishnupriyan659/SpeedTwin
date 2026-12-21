# SpeedTwin V11 — Transparent Scientific Limitations & Non-Overclaiming Policy

**Last Updated:** 2026-12-21  
**Certification Status:** `RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED`

---

## 1. Current Empirical Field Data Gap (Zero Fabricated Claims)
- As of this Phase 1 checkpoint, **0 real-world verified field observations** and **0 official TN Police iRAD/FIR crash records** exist in the production Atlas database (`test`).
- Therefore, **all 7 empirical validation domains honestly report `NOT_EVALUATED`** until genuine field surveys are collected and human-verified.
- Passing unit tests, integration tests, Playwright E2E suites, and synthetic solver verifications proves **software engineering correctness ONLY** — never empirical road-safety accuracy or crash reduction.

---

## 2. Domain-Specific Technical & Scientific Limitations

1. **Speed Intelligence:**
   - Experimental Safe System benchmarks (30/50/70 km/h) are engineering screening references based on WHO/IRC concepts — **never legally enforceable speed limits**.
   - Observed vehicle speed is **never proof that a speed is safe**.
   - Rural TomTom Traffic Flow probe coverage on NH-332 and SH-58 is sparse (`available: false` on many rural stretches); missing traffic flow is reported honestly rather than interpolated with invented values.
2. **RoadAudit:**
   - Open-Meteo SRTM DEM (~30–90 m resolution) provides a **terrain elevation proxy**, NOT a surveyed road longitudinal gradient.
   - OpenStreetMap rural tags for carriageway width, shoulders, sidewalks, and medians are widely incomplete (`>95%` missing on SH-58); OSM vertex curvature is an approximation requiring physical field verification.
3. **SpeedGuard:**
   - Enforcement compliance calculations are **suppressed** wherever verified legal speed limits or independent reference speed measurements are unavailable.
   - SpeedTwin does not collect vehicle registration numbers and does not issue automated fines.
4. **SignAudit AI:**
   - Pretrained TensorFlow.js COCO-SSD detects only generic COCO classes (`stop sign`, `traffic light`) and is **NOT a specialised Indian IRC:67 traffic-sign detector**.
   - Bounding-box IoU and Detection Average Precision (AP) require independently annotated ground-truth bounding boxes; OCR Character Error Rate (CER) requires verified reference sign text.
5. **NightSight:**
   - Atmospheric meteorological visibility (from Open-Meteo) is **NOT geometric roadway Stopping Sight Distance (SSD)**.
   - Uncalibrated smartphone photograph luminance is **NEVER calibrated illuminance in lux**; actual lux requires a calibrated lux meter, and retroreflectivity requires a physical retroreflectometer.
   - Full text of IRC:73-2023 is not locally archived; kinematic SSD checks reference established IRC:73 / AASHTO Green Book (2018) formulas and require local authority design review.
6. **Budget Optimiser:**
   - Country-pack INR costs and treatment effectiveness percentages are **illustrative planning assumptions**, not certified Tamil Nadu PWD Schedule of Rates (SoR) or empirically proven local Crash Modification Factors (CMFs).
   - Mathematical objective gains over greedy heuristics must **never** be translated into claimed percentage reductions in human fatalities.
7. **Self-Learning Digital Twin & Intervention Effectiveness:**
   - Simple before-and-after speed or crash observations cannot establish causality due to **regression-to-the-mean (RTM)**, **seasonality**, **weather differences**, **traffic volume changes**, **road construction**, **observation bias**, **selection bias**, and **parallel-trends violations** in Difference-in-Differences.
   - Automatic production model updates are permanently disabled; every calibration candidate requires verified field data, human engineer approval, version history, and rollback capability.
   - Simulated intervention outcomes can **never** qualify as real-world learning.
