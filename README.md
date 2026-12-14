# SpeedTwin v7 — Safer Speeds Through Evidence, Intelligence & Action

**SpeedTwin v7** is an evidence-aware, uncertainty-quantified **MERN Geospatial Road Safety Screening & Decision-Support System** tailored for Indian highways (Tamil Nadu corridor case studies: **NH-332 Koliyanur–Valavanur** and **SH-58 Chengalpattu–Thirukazhukundram**).

> **Mandatory Engineering Screening Disclaimer:** SpeedTwin v7 is a preliminary road-safety screening and decision-support system. Candidate Safe System speed benchmarks, relative risk indicators, Monte Carlo quantiles, and illustrative treatment cost/effectiveness ranges do **not** constitute crash-probability predictions, legally enforceable speed limits, or approved engineering drawings. All findings require on-site verification and formal sign-off by qualified NHAI / State PWD highway safety engineers.

---

## Core Architecture (MERN Stack)

- **MongoDB + Mongoose:** 16 geospatial & analytical collections (`Corridor`, `RoadSegment` with `2dsphere` indexes, `EvidenceRecord`, `SpeedObservation`, `RiskAssessment`, `UncertaintyResult`, `VerificationTask`, `SafetyZone`, `Intervention`, `Scenario`, `BudgetPlan`, `ValidationResult`, `DatasetSource`, `AuditLog`, `ModelConfiguration`, `User`) with automatic embedded `mongodb-memory-server` fallback if no external `mongod` is running on `127.0.0.1:27017`.
- **Express 4 REST API (`server/src/`):**
  - 100m geospatial highway segmentation + semantic junction/curvature/settlement splits (`@turf/turf`)
  - Evidence Ledger tracking (`OBSERVED`, `INFERRED`, `CONFLICTING`, `MISSING`, `SYNTHETIC` — missing OSM tags are never assumed absent)
  - Multi-label road context classifier (rule baseline + optional `@tensorflow/tfjs` shallow MLP cross-check on verified reference annotations)
  - India Country Pack (`country-packs/india.json`) with separation-gated Safe-Speed Benchmarks (WHO 30/50/70 km/h Safe System & IRC:99 / IRC:67 / IRC:103 / MoRTH S.O. 1522(E))
  - Operating-Speed Evidence Fusion (empirical V85, Bayesian Normal-Normal update, and corridor ridge regression; withholds operating speed in Tier 0 unless real/synthetic observations are loaded)
  - Dual Risk Assessment (Module A: VRU Risk, Module B: Open-Highway Risk, Personal Risk vs Collective Harm, Selective Decision Engine: `PRIORITY_REVIEW`, `VERIFY_FIRST`, `MONITOR`, `CANNOT_ASSESS`)
  - Seeded Monte Carlo Uncertainty Engine (1,000 deterministic draws, P10–P90 intervals, rank intervals, three-layer uncertainty decomposition, conditional attribute sensitivity)
  - Value-of-Information (VoI) Verification Queue with 7-step live backend recalculation workflow
  - Hypothetical Scenario Simulator & Exact Multiple-Choice Knapsack Dynamic Programming (MCKP) Budget Optimiser
  - PDFKit Engineering Reports, CSV, and GeoJSON exports
- **React 18 + Vite + Tailwind CSS + MapLibre GL + Recharts (`client/src/`):**
  - Interactive Corridor Map Dashboard with Segment Inspector Drawer
  - Verification Queue with Before-vs-After Recalculation Diff
  - What-If Scenario Simulator & Corridor Budget Optimiser (INR)
  - Dataset Availability Gate & CSV/GeoJSON Importers + Toggleable Synthetic Demo Mode (with non-dismissible banner)
  - Scientific Validation & 6-Component Ablation Suite
  - Reports & Immutable Audit Log
  - Settings, India Country Pack & Assumptions Registry

---

## Real Cached Tamil Nadu OpenStreetMap Data

Cached real OSM element snapshots are stored in `datasets/cached/`:
- `tn_nh36_koliyanur_valavanur.osm.json` (7,777 OSM elements, Villupuram–Puducherry NH-332 corridor through Koliyanur & Valavanur with 493 buildings, 14 schools, bus stops, markets, and junctions)
- `tn_sh58_chengalpattu_thirukazhukundram.osm.json` (8,987 OSM elements, SH-58 Chengalpattu–Thirukazhukundram corridor)

---

## Exact Commands to Launch & Verify

> **Note for Windows PowerShell:** If PowerShell execution policy restricts `npm.ps1`, use `npm.cmd` (or run in Command Prompt `cmd.exe`).

### 1. Install Dependencies
```bash
npm install
```

### 2. Fetch / Refresh Real Tamil Nadu OSM Data (Optional — already cached)
```bash
npm run fetch:osm
```

### 3. Seed Tamil Nadu Demo Corridors into MongoDB
```bash
npm run seed
```

### 4. Start Both Backend (Port 5000) & Frontend (Port 5173)
```bash
npm run dev
```
- **Frontend Dashboard:** http://localhost:5173
- **Backend Health API:** http://localhost:5000/api/health

### 5. Run Unit, Integration & E2E Tests
```bash
npm run test:unit
npm run test:integration
npm run test:e2e
```

### 6. Run Scientific Validation & Ablation Study (CLI)
```bash
npm run validate:science
```
