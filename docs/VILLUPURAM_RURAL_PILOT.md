# SpeedTwin v9 — Villupuram Rural Safety Pilot (Real Geographical Context)

## 1. Pilot Study Area

- **Region:** Villupuram District, Tamil Nadu, India (`bbox: [79.495, 11.895, 79.592, 11.950]`)
- **Primary Settlements Covered:** Viluppuram (town), South Colony, Kolliyanur (village), Valavanur (village), Arpisampalayam & surrounding rural habitations
- **Companion State Highway Corridor:** SH-58 Chengalpattu–Thirukazhukundram (`10.454 km`, `106` segments)
- **Cached Real OSM Dataset:** `datasets/cached/tn_villupuram_rural_pilot.osm.json` (`11,318` raw OSM elements, **`962` mapped roads**, **`324.88 km`** total road network, attribution `© OpenStreetMap contributors (ODbL 1.0)`).

---

## 2. Post-April 2025 NH-332 Alignment Distinction

In April 2025 (dedicated April 6, 2025), the upgraded **four-lane Villupuram–Puducherry section of NH-332** became operational. Treating all roads near Koliyanur and Valavanur as a single undifferentiated highway leads to flawed speed and infrastructure diagnostics. SpeedTwin v9 explicitly classifies and renders the regional network by functional safety role:

| Alignment Role | Mapped Length in Pilot BBox | Real OpenStreetMap Examples | Primary Rural Safety Mechanisms |
| :--- | :--- | :--- | :--- |
| `CURRENT_NH332_4LANE_BYPASS` | **37.231 km** | `Viluppuram Therku Puravazhi Salai` (`trunk`, `ref=NH332`, dual carriageway) | High cruising speeds (80–100 km/h), median opening / interchange merge conflicts, night low-beam stopping sight distance, roadside barrier continuity |
| `BYPASSED_OLD_HIGHWAY_SETTLEMENT` | **7.367 km** | `Villupuram - Puducherry Saalai` through **Koliyanur & Valavanur** (`76` 100 m deep-audit segments) | Legacy wide undivided carriageway running directly past **25 mapped schools**, **8 bus stops**, shops, and residential frontage—creating severe speed mismatch for pedestrians and two-wheelers |
| `CONNECTING_NATIONAL_HIGHWAY` | **20.222 km** | `NH-36` (Panruti / Vikravandi–Thanjavur corridor interface) | Major regional trunk interchange transitions and heavy commercial vehicle mix |
| `RURAL_VILLAGE_CONNECTOR` | **43.832 km** | Tertiary connectors linking Arpisampalayam, Koliyanur, and Valavanur | Unlit horizontal curves, uncontrolled T-junctions, absent paved shoulders, agricultural tractor/two-wheeler sharing, sparse `maxspeed` signage |
| `VILLAGE_INTERNAL_HABITATION` | **213.748 km** | Unclassified & residential village streets | High vulnerable road user (VRU) exposure; unmonitored by commercial live traffic APIs |

---

## 3. Genuine Rural Traffic API Coverage Audit

Unlike urban arterial corridors in Chennai, commercial probe coverage on rural roads is partial. SpeedTwin v9 audited **18 representative rural/highway locations** across Villupuram & SH-58 using **TomTom Traffic Flow v4 (`zoom=14` with `<= 90 m` polyline snap check)** (`datasets/cached/rural_traffic_coverage_audit.json`):

- **Segments Tested:** `18`
- **Genuine Live Traffic Coverage:** `13` (`72.2%` — concentrated on NH-332 trunk/primary alignments and SH-58)
- **Missing Coverage:** `5` (`27.8%` — village connectors and habitation roads, honestly displayed as `LIVE_TRAFFIC_UNAVAILABLE`)

> **Methodological Integrity:** Early testing at `zoom=10` falsely snapped village lanes 300 m across agricultural fields onto NH-332 (`18/18`). Tightening the query to `zoom=14` with a `<= 90 m` Turf.js `pointToLineDistance` threshold eliminated cross-field snapping and exposed true rural coverage gaps.
