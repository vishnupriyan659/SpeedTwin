# SpeedTwin v9 — IIT Madras Road Safety Hackathon 2027 (PS1 Alignment)

**Theme:** PS1 — Safer Speeds on Rural Roads and Highways  
**System:** SpeedTwin v9 — Integrated Rural Road and Highway Safety Intelligence and Proactive Speed Management System  
**Tagline:** *Detect the Risk. Adapt the Speed. Prevent the Crash.*

---

## 1. Executive Alignment Summary

Rural roads and undivided/upgraded highways passing through ribbon settlements account for a disproportionate share of severe and fatal road crashes in India. On corridors such as **Koliyanur–Valavanur, Arpisampalayam, and surrounding rural connectors in Villupuram District, Tamil Nadu** (alongside **SH-58 Chengalpattu–Thirukazhukundram**), drivers transition abruptly between open 80–100 km/h highway geometry and 30–40 km/h village cores with mixed pedestrian, two-wheeler, bus-stop, and agricultural movement.

SpeedTwin v9 unifies all **five PS1 focus areas** inside a single MERN geospatial intelligence platform sharing one road-segment topology, one evidence ledger, and one de-correlated Unified Risk Engine:

| PS1 Focus Area | SpeedTwin v9 Module | Driver Assistance Output | Road Authority Intelligence Output |
| :--- | :--- | :--- | :--- |
| **1. Speed Management** | **Module 1: Speed Intelligence** (`/speed-intelligence`) | Context-aware speed advisories, 6-category speed provenance separation, advance speed-transition warnings | Rural TomTom coverage audit (`72.2%` covered / `27.8%` `LIVE_TRAFFIC_UNAVAILABLE`), continuous speed zones (suppressing 100 m oscillation), high-to-low speed transition planning |
| **2. Road Design** | **Module 2: RoadAudit** (`/roadaudit`) | Curve, junction, undivided carriageway, and village settlement gateway alerts | April 2025 4-lane NH-332 bypass vs bypassed settlement road classification, curve/hairpin/junction topology screening, geotagged photo/video survey ingestion, hypothetical before/after design simulator |
| **3. Low-Cost Enforcement** | **Module 3: SpeedGuard** (`/speedguard`, `/drive`) | Cooldown-gated `POSTED_LIMIT_EXCEEDED` vs `ADVISORY_BENCHMARK_EXCEEDED` alerts, speed-sensitive lead distances, IndexedDB offline corridor packs | Virtual point-to-point average-speed checkpoints with GPS quality gates, independent-journey compliance analytics (1 vehicle = 1 journey), patrol beat optimiser vs 3 baselines |
| **4. Signage** | **Module 4: SignAudit AI** (`/signaudit`) | Verified physical sign (`FIELD_VERIFIED_LIMIT`) vs software preliminary advisory distinction | Geotagged sign inspection with Apache-2.0 TensorFlow.js COCO-SSD + Tesseract OCR, mandatory human verification gate, evidence-honest signage gap screening, prioritised maintenance tasks & PDF/CSV reports |
| **5. Night Visibility** | **Module 5: NightSight** (`/nightsight`) | Twilight/nighttime caution alerts and speed-sensitive low-beam sightline warnings | NOAA solar sunrise/sunset/twilight calculator, live Open-Meteo weather feed, honest `LIGHTING_UNKNOWN` vs `LIGHTING_CONFIRMED` screening (no blanket night multiplier), road-marking surveys & IRC:73 Stopping Sight Distance (SSD) kinematics |

---

## 2. Rural-First Positioning & Urban Scalability

- **Primary Default Homepage (`/`):** Opens directly into the **Villupuram Rural Road Safety Command Centre**, mapping **962 real OpenStreetMap roads (`324.88 km`)** across Villupuram District and deep-inspecting 182 segmented 100 m highway analysis units across NH-332 (Koliyanur–Valavanur) and SH-58 (Chengalpattu–Thirukazhukundram).
- **Secondary Urban Scalability Demo (`/chennai`):** The v8 Chennai Live Traffic & Signal Mapping dashboard (8 geographic hubs, TomTom Traffic Flow Tiles v4, live incident filtering) is preserved intact under **Urban Scalability Demo** to demonstrate architectural scalability without diluting the rural PS1 mission.

---

## 3. Non-Negotiable Scientific & Legal Safeguards

1. **Advisory Benchmarks ≠ Legal Speed Limits:** Preliminary Safe System speed benchmarks are never presented as legally enforceable limits. Only `AUTHORITY_VERIFIED_LIMIT` and human-confirmed `FIELD_VERIFIED_LIMIT` records represent verified posted limits.
2. **Smartphone Telemetry ≠ Automated Fines:** SpeedGuard virtual checkpoints serve voluntary driver feedback, engineering compliance analytics, and patrol resource allocation—not certified metrological enforcement citations.
3. **Strict Provenance Separation:** Observed data, provider-reported flow, field-verified surveys, model-inferred estimates, missing data (`LIVE_TRAFFIC_UNAVAILABLE`, `LIGHTING_UNKNOWN`, `SIGN_NOT_OBSERVED`, `NOT_EVALUATED`), and isolated synthetic demonstrations (`SYNTHETIC_DEMO`) are tracked independently and never conflated.
