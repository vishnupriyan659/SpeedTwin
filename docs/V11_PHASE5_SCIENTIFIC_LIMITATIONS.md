# SpeedTwin V11 — Phase 5 Transparent Scientific Limitations

1. **Zero Physical Field Trials Uploaded Yet:** Software verification, 10-config ablation on 182 OSM segments, 120-journey stress simulations, and Playwright offline PWA tests are all passing, but **real-world empirical field counts remain `0`** until the team conducts physical passenger trials on CIT Kundrathur, NH-332, and SH-58.
2. **Browser Simulation != Physical Smartphone Validation:** Playwright `390×844` offline emulation verifies PWA caching, IndexedDB, and JS engines, NOT physical GNSS antenna multipath, cellular handover jitter, battery thermal throttling, or handset Tamil TTS voice availability.
3. **No Dedicated Indian IRC:67 Sign Classifier:** SignAudit AI uses generic COCO-SSD (`stop sign`, `traffic light`) + Tesseract OCR; Indian cautionary/mandatory rural signs still require human reviewer verification.
4. **No Calibrated Lux or Measured Geometric SSD:** NightSight computes theoretical IRC:73/AASHTO required SSD and uses Open-Meteo meteorological visibility strictly as context — never as measured roadway available sight distance or lux.
5. **No Offline Rerouting Engine:** Offline mode safely halts obsolete guidance upon sustained route deviation and advises reconnecting; no local OSM routing graph (e.g. embedded Valhalla/OSRM) is bundled.
6. **No Causal Crash Reduction Claims:** Level 1 (technical) and Level 2 (surrogate safety) benchmarks cannot and are never converted into crash or fatality reduction percentages (Level 5 requires multi-year iRAD/eDAR quasi-experimental studies).
7. **District Crash Aggregates Excluded from Segment Scoring:** Public MoRTH and `data.gov.in` tables are contextual only; segment-level iRAD/eDAR microdata requires official agency access.
