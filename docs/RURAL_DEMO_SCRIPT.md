# SpeedTwin v9 — 4-Minute Rural Hackathon Pitch & Judge Demonstration Script (PS1)

**Event:** Road Safety Innovation Challenge & Hackathon 2027, IIT Madras  
**Theme:** PS1 — Safer Speeds on Rural Roads and Highways  
**Tagline:** *Detect the Risk. Adapt the Speed. Prevent the Crash.*

---

## Minute 0:00 – 0:45 | Villupuram Rural Command Centre (`/`)

1. Open `http://localhost:5173/` — lands directly on the **VILLUPURAM RURAL ROAD SAFETY COMMAND CENTRE**.
2. Point out the **962-road (`324.88 km`) Villupuram District OpenStreetMap network**:
   - **Cyan polylines (`37.23 km`):** The newly dedicated **April 2025 four-lane NH-332 bypass** (`Viluppuram Therku Puravazhi Salai`).
   - **Amber/Red segmented corridor (`7.43 km`, 76 segments):** The **bypassed Koliyanur–Valavanur settlement highway** (`Villupuram - Puducherry Saalai`) running past **25 schools** and dense village frontage, plus **SH-58 Chengalpattu–Thirukazhukundram** (`10.45 km`, 106 segments) selectable in the header dropdown.
3. Toggle through the **5 Primary PS1 Map Layers** (`1. Speed Management`, `2. Road Design`, `3. Speed Compliance`, `4. Signage`, `5. Night Visibility`) and click a top-ranked segment to open the **Unified 5-Tab Road Segment Inspector**.

---

## Minute 0:45 – 1:35 | Focus Areas 1 & 2 — Speed Intelligence & RoadAudit

1. Click **`1. Speed Intelligence`** (`/speed-intelligence`):
   - Show the **TomTom Rural Traffic Coverage Audit**: `13/18` (`72.2%`) highway probes covered vs `5/18` (`27.8%`) rural village connectors honestly labelled `LIVE_TRAFFIC_UNAVAILABLE`.
   - Show **Continuous Speed Zones** (grouping 100 m units so drivers are never told to change speed every 100 m) and **High-to-Low Speed Transition Zones** approaching Koliyanur and Valavanur.
2. Click **`2. RoadAudit`** (`/roadaudit`):
   - Inspect curve, junction, and settlement gateway screening (`CONFIRMED_ABSENT` vs `UNKNOWN` missing data).
   - Scroll to the **Before-and-After Rural Road Design Simulator**, click **Compare Existing vs Proposed Road**, and show the `HYPOTHETICAL ENGINEERING SCENARIO` risk reduction range.

---

## Minute 1:35 – 2:30 | Focus Areas 3 & 4 — SpeedGuard & SignAudit AI

1. Click **`3. SpeedGuard`** (`/speedguard`):
   - Show **Virtual Point-to-Point Average-Speed Checkpoints** (with GPS quality gates), single-vehicle journey deduplication (`1 journey = 1 trip`), and click **Optimise Patrol Beats** to compare optimal 3-team deployment against 3 baseline strategies.
   - Click **Download Active Corridor Offline Pack** to cache ODbL-clean rural geometry & speed benchmarks into browser **IndexedDB** for zero-signal rural stretches.
2. Click **`4. SignAudit AI`** (`/signaudit`):
   - Highlight the **Pretrained Apache-2.0 TensorFlow.js COCO-SSD + Tesseract OCR** registry and honest rural gap states (`INSUFFICIENT_SURVEY_COVERAGE` / `SIGN_NOT_OBSERVED` — never fabricating missing-sign claims without survey imagery).
   - Click **Test "40" Speed Sign OCR** (`ISOLATED_SAMPLE_DEMO`) to run live server-side CV + OCR without polluting real rural segments, and explain the mandatory **Human Engineer Verification Gate**.

---

## Minute 2:30 – 3:20 | Focus Area 5 — NightSight & Stopping Sight Distance

1. Click **`5. NightSight`** (`/nightsight`):
   - Show the **NOAA Solar Declination Calculator** (Villupuram Dawn, Sunrise, Sunset, Dusk IST), **Live Open-Meteo Rural Weather** (with the atmospheric visibility ≠ roadway SSD caveat), and `LIGHTING_UNKNOWN` honesty (zero blanket nighttime multiplier).
   - Adjust the **Interactive Stopping Sight Distance (SSD) Engineering Calculator** (`75 km/h` -> `> 65 m` low-beam headlight reach, wet vs dry asphalt) and show passive rural visibility treatments (IRC:67 curve chevrons, reflective pavement studs, solar junction markers).

---

## Minute 3:20 – 4:00 | MCKP Budget Allocation, Live Drive & Urban Scalability

1. Click **`Scenarios & Budget`** (`/scenarios`) -> **Corridor Budget Optimiser** -> **Optimise Allocation** to allocate a constrained INR budget across all 5 PS1 treatment categories (`MCKP` beating 3 baselines) and export engineering PDF/CSV reports.
2. Click **`Live Drive`** (`/drive`) to demonstrate driver-side SpeedGuard + NightSight + Offline Pack assistance (with optional bannered `Synthetic Replay` for indoor stage presentation), and briefly note **`Urban Scalability Demo`** (`/chennai`) proving city-scale TomTom Flow Tile extensibility.
