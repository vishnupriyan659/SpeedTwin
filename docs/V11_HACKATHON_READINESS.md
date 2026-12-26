# SpeedTwin V11 — Hackathon Submission Readiness Report

**Assessment Date:** 2026-12-21  
**Target Event:** Road Safety Innovation Challenge & Hackathon 2027 (IIT Madras)  
**Track:** Track 1 — Safer Speeds on Rural Roads and Highways  
**Branch Evaluated:** `feature/v11-phase0-stability-audit` (Phase 0 + Phase 0.5)

---

## 1. Official Judging Criteria Alignment Audit

| Criterion | Weight | Current Readiness | Verified Strengths (Evidence-Backed) | Honest Gaps & Actions Required Before Pitch |
|---|---:|---|---|---|
| **Road Safety Impact** | **25%** | **Strong (Architecture)** / **Pending Field Proof** | Targets rural Tamil Nadu corridors (NH-332 Koliyanur–Valavanur: 76 segs, 7.43 km; SH-58 Chengalpattu–Thirukazhukundram: 106 segs, 10.454 km) across all 5 PS1 problem areas + budget optimisation + self-learning digital twin. Strict separation of legal limits vs Safe System advisories. | 0 verified real-world field speed observations or official TN Police iRAD/FIR crash records imported on Atlas yet (`0/7` domains empirically evaluated). Collect an initial rural pilot sample before final judging if possible, or frame impact honestly as an engineering decision-support platform ready for field deployment. |
| **Proof of Concept** | **20%** | **High (Localhost)** / **Needs Deployment Sync** | Working full-stack MERN app: 132 Express endpoints, MongoDB Atlas persistence, live TomTom Search/Routing/Traffic + Open-Meteo Weather/Elevation + Esri Satellite, live MapLibre GL corridor map, bilingual EN/TA voice advisories, MCKP budget optimiser, COCO-SSD + Tesseract OCR sign audit, and 7-domain validation console. | `https://speed-twin.vercel.app/` currently has `VITE_SPEEDTWIN_API_BASE_URL` unset (runs UI Preview Demo only) and no public Render backend is live yet. Deploy Render API + configure Vercel env var before submission (see Phase 0.5 Deployment Guide). |
| **Novelty** | **10%** | **Strong** | Combines 7 safety innovations in one evidence-graded geospatial digital twin: regret-based Value-of-Information verification queue, k-anonymous (k ≥ 3) virtual average-speed checkpoints, MCKP budget solver vs 3 baselines, and simulation-isolated human-approved self-learning with rollback. | Highlight scientific honesty (explicit `NOT_EVALUATED` taxonomy, `LIGHTING_UNKNOWN` ≠ unlit, non-lux luminance proxy caveats) as a differentiator against overclaiming black-box demos. |
| **Technical Soundness** | **10%** | **Very Strong** | Stable `RoadSegment` IDs preserved across re-analysis, strict RBAC (`scrypt` + HMAC-SHA256 JWT + in-memory token), tightened production CORS (no `*.vercel.app` wildcards), sanitized `/api/health`, lazy-loaded TF.js, code-split frontend (`543 kB` entry vs `4.02 MB`), isolated E2E test DB (`FORCE_MEMORY_DB=true`), comprehensive Vitest + Playwright suites. | Restrict remaining legacy artifacts (`new frontend.zip`, untracked `client/` folder) before final repository packaging; coordinate merge of teammate's `origin/graphite-lime-theme` branch. |
| **Problem Evidence** | **10%** | **Moderate–Strong** | Uses authentic OpenStreetMap geometry for Villupuram (NH-332) and Chengalpattu (SH-58), real TomTom rural traffic coverage audit proving rural probe scarcity, and documented IRC:73 / IRC:67 / IRC:99 / WHO / iRAP engineering references (`docs/RESEARCH_REFERENCES.md`, `docs/VILLUPURAM_RURAL_PILOT.md`). | Historical crash register and rural spot-speed datasets remain empty (`0` records on Atlas); attach official MoRTH/NCRB Tamil Nadu rural highway fatality citations in the pitch deck while keeping platform records strictly non-fabricated. |
| **Feasibility** | **10%** | **Strong** | Built on low-cost/open-source infrastructure (MongoDB Atlas free/shared tier, OpenStreetMap ODbL 1.0, Open-Meteo CC-BY 4.0, TomTom free tier 2,500 req/day, Apache-2.0 TF.js + Tesseract.js). Zero proprietary roadside gantry hardware required. | Public Overpass mirrors frequently throttle during live routing; Phase 0.5 added local cached OSM fallback for covered TN corridors, and Phase 1 should pre-index TN district POIs in MongoDB. |
| **Demo Video** | **10%** | **Not Yet Recorded** | Clean demo walkthrough scripts exist (`docs/RURAL_DEMO_SCRIPT.md`, `docs/DEMO_SCRIPT.md`, `docs/V11_MANUAL_TESTING_GUIDE.md`) and live screenshots captured at desktop, laptop, tablet, and mobile viewports. | Record a crisp 3–4 minute demo video showing live localhost (or connected Vercel+Render): NH-332 & SH-58 triage → Speed Intelligence → RoadAudit/SignAudit/NightSight → MCKP Budget Optimiser → Live Drive Ambattur→Tiruvallur with EN/TA voice → Honest 7-Domain Scientific Validation. Add video link to `README.md`. |
| **Scalability & Cost** | **5%** | **Strong** | Country-pack JSON architecture (`country-packs/india.json`) allows scaling to any state highway via OSM bbox onboarding; Docker & `render.yaml` + `vercel.json` deployment templates ready; request deduplication & persistent caches conserve external API quotas. | Document estimated monthly cloud hosting cost (Render Starter + MongoDB Atlas M0/M10 + Vercel Hobby/Pro) in pitch slides. |

---

## 2. README Completeness Audit

Checked against the 8 mandatory submission sections:

| # | Required Section | Status Before Phase 0.5 | Action Taken in Phase 0.5 |
|---|---|---|---|
| 1 | Theme and problem | Present | Retained & verified accuracy for Track 1 rural highway safety |
| 2 | Solution overview | Present | Updated to reflect V11 Phase 0.5 connected modules & honest disclaimers |
| 3 | Architecture | Present (but cited deleted `client/` as active backup & stale 14-file test count) | Updated to reflect `new-frontend/` + `server/` (132 endpoints, code-split build, isolated E2E) |
| 4 | Setup and execution | Present (still listed removed `npm.cmd run dev:legacy`) | Corrected Windows PowerShell setup, env requirements, and test commands |
| 5 | Datasets | Missing dedicated section | Added explicit Datasets & Data Provenance table (NH-332, SH-58, Villupuram pilot, Chennai hubs, external providers, licences) |
| 6 | Results and limitations | Partial (disclaimer only) | Added verified automated test counts, performance improvements, and explicit `0/7 NOT_EVALUATED` & physical driving limitations |
| 7 | Demo and pitch links | Missing | Added structured Demo Video / Live App / Pitch Deck link placeholders (no fabricated links) |
| 8 | Team contributions | Missing | Added factual Git-verified contributor summary section with placeholder for team role details (no invented contributions) |

---

## 3. Pre-Submission Go/No-Go Checklist for the Team

- [ ] **Deploy Public Backend:** Create Render Web Service from `render.yaml` and configure secrets (`MONGODB_URI`, `JWT_SECRET`, `ADMIN_BOOTSTRAP_KEY`, `TOMTOM_API_KEY`).
- [ ] **Connect Vercel Frontend:** Set `VITE_SPEEDTWIN_API_BASE_URL=https://<your-render-service>.onrender.com` in Vercel (Root Directory: `new-frontend`) and redeploy.
- [ ] **Verify Live Production:** Confirm `https://speed-twin.vercel.app/` displays `Live Backend` badge (not `UI Preview` or `Live Backend Unavailable`).
- [ ] **Decide on Teammate Theme Branch:** Review `origin/graphite-lime-theme` (`d1ea384`) with Harshini V before merging into `main`.
- [ ] **Record Demo Video & Finalise Pitch Deck:** Insert actual links into `README.md` Section 7 and fill team role descriptions in Section 8.
