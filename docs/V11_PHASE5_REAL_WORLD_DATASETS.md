# SpeedTwin V11 — Phase 5 Real-World Public Dataset Discovery & Independence Audit

**Live API:** `GET /api/v11/field-validation/impact` (`datasetsAudit[]`)

## 1. Audited Public Datasets Matrix

| Dataset | Publisher | URL | Geo / Temporal Scope | Licence | Independent of Model Input? | Validation Suitability | Limitations |
|---|---|---|---|---|---|---|---|
| **Road Accidents in India (Annual Report)** | MoRTH, Govt. of India | `https://morth.nic.in/road-accident-in-india` | National / State / NH-SH (annual, latest full 2022 PDF + state releases) | Public govt. statistical report | **Yes** | `CONTEXTUAL_EVIDENCE_ONLY` | Aggregate state/district tables only; NEVER allocate to individual 100 m NH-332/SH-58 segments |
| **Open Government Data Platform India** | NIC / MoRTH (`data.gov.in`) | `https://data.gov.in/` | India & Tamil Nadu district summaries | GODL-India | **Yes** | `CONTEXTUAL_EVIDENCE_ONLY` | Lacks segment GPS coordinates, road geometry, and traffic exposure |
| **Tamil Nadu Highways / STA / iRAD-eDAR** | Govt. of Tamil Nadu / TN Police | `https://tnhighways.tn.gov.in/` | Tamil Nadu NH/SH corridors | Public circulars; microdata access-controlled | **Yes** | `REQUIRES_INSTITUTIONAL_ACCESS_FOR_MICRODATA` | Granular iRAD/eDAR crash coordinates require formal institutional MoU; never bypassed or fabricated |
| **OpenStreetMap Tamil Nadu Extracts** | OpenStreetMap Contributors | `https://www.openstreetmap.org/` | NH-332 (`76` segs), SH-58 (`106` segs), Ambattur–Tiruvallur, CIT Kundrathur | ODbL 1.0 | **NO (Model Input)** | `MODEL_INPUT_NOT_INDEPENDENT_GROUND_TRUTH` | Circular validation strictly blocked (`usedAsModelInput` guard) |
| **Open-Meteo ERA5 Weather Archive** | Open-Meteo / Copernicus | `https://open-meteo.com/` | Villupuram & Chengalpattu (~9–25 km grid, 2025–2026) | CC-BY 4.0 (non-commercial) | **Yes** | `WEATHER_CONTEXT_ONLY_NOT_GEOMETRIC_SSD` | Meteorological visibility is NOT measured roadway stopping sight distance |
| **GTSRB / Mapillary / Indian Driving Dataset** | INI RUB / Mapillary / IIIT-H | `https://benchmark.ini.rub.de/` | International / Indian driving scenes | Academic / registration required for IDD | **Yes** | `TRANSFERABLE_CV_BENCHMARK_ONLY_NOT_TN_FIELD_VALIDATION` | Cannot replace Tamil Nadu IRC:67 field sign audit; SpeedTwin uses generic COCO-SSD + Tesseract OCR |

## 2. Gap Statement & Actionable Field Plan
Because no open, licence-clean, segment-level ground-truth dataset exists publicly for NH-332 (Koliyanur–Valavanur) or SH-58 (Chengalpattu–Thirukazhukundram) posted speed signs, operating speeds, and night lighting, **independent physical passenger-operated field collection** using `/field-validation` and the ready-to-use CSV templates (`datasets/templates/v11_phase5_*.csv`) is the scientifically honest path to empirical evaluation.
