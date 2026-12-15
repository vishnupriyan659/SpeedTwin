# SpeedTwin v7 — Safer Speeds Through Evidence, Intelligence & Action

**SpeedTwin v7** is an evidence-aware, uncertainty-quantified **MERN Geospatial Road Safety Screening & Decision-Support Platform** built for Indian rural and semi-urban highways, featuring real OpenStreetMap (OSM) corridor evaluations in Tamil Nadu (**NH-332 Koliyanur–Valavanur** and **SH-58 Chengalpattu–Thirukazhukundram**).

> **Mandatory Engineering Screening Disclaimer:** SpeedTwin v7 is a preliminary road-safety screening and decision-support system. Candidate Safe System speed benchmarks, relative risk indicators, Monte Carlo quantiles, counterfactual scenario outputs, and illustrative treatment cost/effectiveness ranges do **not** constitute empirical crash-probability predictions, legally enforceable speed limits, or approved engineering drawings. All findings require field verification and formal sign-off by qualified NHAI / State PWD highway safety engineers.

---

## 1. Problem Statement

Indian rural and peri-urban highways frequently transition abruptly from high-speed undivided carriageways into dense village settlements, school gates, hospitals, bus stops, and markets without transition cues or physical pedestrian separation. Existing road safety assessments either:
- Treat missing OpenStreetMap/field tags as confirmed absence (hiding data gaps),
- Rely on uncalibrated speed guesses presented as measured traffic speeds, or
- Output deterministic single-point risk scores that hide parameter/data uncertainty and misallocate scarce PWD/NHAI safety budgets.

---

## 2. Proposed Solution & Key Innovations

SpeedTwin v7 models road corridors at **~100m semantic resolution** (splitting at major junctions, alignment bends, cross-section transitions, and settlement boundaries) and enforces strict **epistemic honesty**:

1. **Attribute-Level Evidence Ledger & Coverage Gate:** Every segment attribute carries explicit provenance (`OBSERVED`, `INFERRED`, `CONFLICTING`, `MISSING`, `SYNTHETIC`). Missing OSM tags (`sidewalk`, `median`, `maxspeed`) remain `MISSING`—never fabricated.
2. **Adaptive Evidence Tiers (Tier 0 / 1 / 2):** Operates gracefully from Open Geospatial Data alone (Tier 0 context screening) up to Observed Mobility Data (Tier 2), withholding operating speed and enforcement recommendations whenever genuine speed observations are absent.
3. **Separation-Gated Safe-Speed Benchmarks (India Country Pack):** Evaluates WHO Safe System thresholds (30 km/h VRU, 50 km/h lateral junction, 70 km/h undivided head-on) alongside IRC:99-2018, IRC:67-2022, IRC:103-2022, and MoRTH S.O. 1522(E), branching automatically when physical pedestrian separation is unconfirmed.
4. **Dual Risk Modules & Selective Decision Engine:** Separates **Module A (VRU Risk)** from **Module B (Open-Highway Risk)** and **Personal Risk** from exposure-weighted **Collective Harm**, classifying segments into `PRIORITY_REVIEW`, `VERIFY_FIRST`, `MONITOR`, or `CANNOT_ASSESS`.
5. **Seeded Monte Carlo & Three-Layer Uncertainty:** Quantifies Data, Model, and Structural uncertainty across 1,000 deterministic draws (`P10–P90` intervals, rank intervals, conditional score swings).
6. **Value-of-Information (VoI) Field Verification Queue:** Ranks missing attributes by `P(Decision Change) × Harm at Stake / Survey Cost` and executes a live **7-step backend recalculation** upon confirmation.
7. **Exact Budget Optimisation (MCKP Dynamic Programming):** Solves constrained INR budget allocation across compatible countermeasure bundles without double-counting overlapping treatments, benchmarked against 3 heuristic baselines.

---

## 3. System Architecture & Technology Stack

- **MongoDB + Mongoose:** 16 geospatial and analytical schemas (`Corridor`, `RoadSegment` with `2dsphere` indexes, `EvidenceRecord`, `SpeedObservation`, `RiskAssessment`, `UncertaintyResult`, `VerificationTask`, `SafetyZone`, `Intervention`, `Scenario`, `BudgetPlan`, `ValidationResult`, `DatasetSource`, `AuditLog`, `ModelConfiguration`, `User`) with automatic embedded `mongodb-memory-server` fallback if external MongoDB (`127.0.0.1:27017`) is unavailable.
- **Express 4 REST API (`server/src/`):** Helmet security headers, CORS, rate limiting (`express-rate-limit`), Zod request/ObjectId validation, Multer CSV/GeoJSON uploads, Turf.js geospatial processing, TensorFlow.js (`@tensorflow/tfjs`) held-out context cross-check, PDFKit report generator.
- **React 18 Frontend (`client/src/`):** Vite 6, Tailwind CSS, Zustand state management, MapLibre GL interactive corridor map, Recharts analytical charts.

---

## 4. Real Dataset Sources & Attribution

- **OpenStreetMap Road Network, Buildings & POIs (`© OpenStreetMap contributors`, ODbL 1.0):** Cached real snapshots in `datasets/cached/`:
  - `tn_nh36_koliyanur_valavanur.osm.json` — **NH-332 (ex-NH-36) Koliyanur–Valavanur Rural-Village Highway Corridor** (7.43 km, 76 segments, 7,777 raw OSM elements including 493 buildings, 14 schools, 6 bus stops, 11 markets/shops, 173 junctions).
  - `tn_sh58_chengalpattu_thirukazhukundram.osm.json` — **SH-58 Chengalpattu–Thirukazhukundram Rural Highway Corridor** (10.454 km, 106 segments, 8,987 raw OSM elements including 13 primary highway ways, 195 junctions, 1 hospital, 3 bus stops).
- **OSM-Verified Context Annotations (`datasets/reference/tn_reference_annotations.json`):** 21 segment context cross-check records derived from mapped OSM schools, buildings, junctions, and geometry (used strictly for context-rule consistency and TensorFlow.js cross-checking—never as ground truth for vehicle speeds or crashes).
- **Optional External Adapters (User-Supplied):** GPS probe / radar speed CSVs, Google Open Buildings / Overture footprints, FASTag / NHAI traffic anchors, verified blackspots, and Mapillary v4 (requires `MAPILLARY_ACCESS_TOKEN`).

---

## 5. Application Screenshots

| Corridor Map Dashboard & 5-Question Brief | Monte Carlo Uncertainty & Sensitivity Drawer |
| :---: | :---: |
| ![Corridor Map Dashboard](docs/screenshots/01-dashboard-map.png) | ![Segment Uncertainty Drawer](docs/screenshots/02-segment-uncertainty.png) |

| VoI Verification Queue & Live Recalculation | MCKP Budget Optimiser vs Baselines |
| :---: | :---: |
| ![Verification Queue](docs/screenshots/03-verification-queue.png) | ![Budget Optimiser](docs/screenshots/04-budget-optimiser.png) |

| Scientific Validation, Stress Test & Ablation |
| :---: |
| ![Scientific Validation](docs/screenshots/05-scientific-validation.png) |

---

## 6. Installation & Exact Launch Commands

### Prerequisites
- Node.js `>= 20.0.0`
- Optional: Local MongoDB on `127.0.0.1:27017` (embedded `mongodb-memory-server` activates automatically otherwise)
- Windows PowerShell note: use `npm.cmd` / `npx.cmd` if PowerShell execution policy restricts `.ps1` wrappers.

### Setup & Launch
```powershell
# 1. Install dependencies (already installed in workspace)
npm.cmd install

# 2. (Optional) Refresh cached Tamil Nadu OSM data
node scripts/fetchOsmCorridor.mjs

# 3. (Optional) Seed demo corridors into MongoDB (server auto-seeds on boot if empty)
node scripts/seedDemoCorridors.mjs

# 4. Launch Backend (port 5000) and Frontend (port 5173)
npm.cmd run dev
```

- **Frontend Dashboard:** http://localhost:5173
- **Backend Health API:** http://localhost:5000/api/health

### Build, Tests & Scientific Evaluation
```powershell
npm.cmd run build                  # Vite production build
npm.cmd run test                   # Vitest unit & integration tests
npx.cmd playwright test            # Playwright E2E suite (Microsoft Edge)
node scripts/runScientificEvaluation.mjs   # CLI scientific evaluation
```

---

## 7. Verified Test Results

- **Production Build (`npm.cmd run build`):** Passed (`client/dist/` built cleanly).
- **Unit & Integration Tests (`npm.cmd run test`):** **3 test files passed (3), 10 tests passed (10)**:
  - `tests/unit/geospatialAndContext.test.js` (3/3 passed)
  - `tests/unit/riskUncertaintyBudget.test.js` (3/3 passed)
  - `tests/integration/apiWorkflow.test.js` (4/4 passed — health, corridor bundle, viewer RBAC `403`, 7-step verification recalculation, scenario evaluation, MCKP budget optimisation, scientific validation, PDF/CSV/GeoJSON exports)
- **End-to-End Browser Test (`npx.cmd playwright test`):** **1/1 passed** across all 7 pages (`/` map + Segment Inspector, `/verification`, `/scenarios`, `/validation`, `/reports`, `/datasets`, `/settings`).

---

## 8. Scientific & Operational Limitations

- **Real-World Speed Accuracy (`NOT_EVALUATED`):** Without `>= 20` genuine radar/GPS speed observations uploaded, real-world speed estimation MAE/RMSE is explicitly withheld as `NOT_EVALUATED`.
- **Context Reference Scope:** `tn_reference_annotations.json` verifies OSM topological consistency across 21 segments; multi-corridor ground-truth field surveys (`~300` segments) are required before empirical calibration.
- **No Crash-Rate Predictions:** Nilsson/Elvik power exponents and IRC countermeasure cost/effectiveness bands are relative screening indicators and illustrative planning ranges, requiring PWD/NHAI Schedule of Rates (SOR) BOQs and site audits.
- **Rural OSM Tag Incompleteness:** Unmapped footpaths, medians, and speed signs are common in rural Tamil Nadu and require field verification via the Verification Queue.

---

## 9. Future Enhancements

- Integration with state PWD/NHAI iRAD verified crash databases and FASTag gantry traffic feeds.
- Multi-corridor independent field speed-survey benchmark calibration (~300+ segments).
- Mapillary street-level sign/footpath computer-vision pre-screening when `MAPILLARY_ACCESS_TOKEN` is provisioned.
- Offline field tablet export/sync for District Road Safety Committee (DRSC) inspections.
