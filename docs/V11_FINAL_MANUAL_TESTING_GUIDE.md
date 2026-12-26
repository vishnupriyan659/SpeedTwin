# SpeedTwin V11 — Beginner-Friendly Manual Testing Guide

This guide walks you step-by-step through verifying the integrated SpeedTwin V11 frontend (`final-frontend`) and MERN backend (`server`) using both your web browser and Postman.

---

## 1. Starting SpeedTwin Locally (Windows PowerShell)

1. Ensure `.env` exists at the repository root (containing your server-side `MONGODB_URI`, `JWT_SECRET`, and optional `TOMTOM_API_KEY`) and `final-frontend/.env` sets `VITE_SPEEDTWIN_API_BASE_URL=http://localhost:5000`.
2. Start both the Express API (`http://localhost:5000`) and Vite frontend (`http://localhost:3000`):
   ```powershell
   npm.cmd run dev
   ```
   *(For isolated write-testing without touching MongoDB Atlas, run `$env:FORCE_MEMORY_DB='true'; npm.cmd run dev`.)*
3. Open **http://localhost:3000** in Chrome or Edge.

---

## 2. Postman Manual API Verification

Import `docs/postman/SpeedTwin_V11_Master_Complete.postman_collection.json` into Postman, verify `baseUrl = http://localhost:5000`, and run the requests in order:

| Step | Method & Endpoint | Request Body / Headers | Expected HTTP Status & Result |
| :--- | :--- | :--- | :--- |
| **1. Health** | `GET /api/health` | None | `200 OK` · `database.connected: true`, `registeredEndpointsCount: 215` |
| **2. Corridors** | `GET /api/corridors` | None | `200 OK` · Returns NH-332 (76 segments) and SH-58 (106 segments) |
| **3. Map Bundle** | `GET /api/corridors/{{corridorId}}/map-bundle` | None | `200 OK` · Authentic OSM LineStrings, segment risk classifications, and evidence completeness |
| **4. Register Viewer** | `POST /api/auth/register` | `{ "name", "email", "password" }` | `201 Created` · Always assigns `role: "viewer"` (public role escalation returns `403`) |
| **5. RBAC Enforcement** | `POST /api/budget/optimise` | Viewer `Bearer` token + `{ "corridorId", "budgetINR": 2500000 }` | `403 Forbidden` · Confirms read-only viewer cannot execute privileged planning mutations |
| **6. Journey 1 (NH-332)** | `POST /api/nav/routes` | Koliyanur `[11.9285, 79.5437]` → Valavanur `[11.9227, 79.5858]` | `200/201` · Route geometry, segments, mapped hazards, and `alternativeComparison` |
| **7. Journey 2 (SH-58)** | `POST /api/nav/routes` | Chengalpattu `[12.6936, 79.9805]` → Thirukazhukundram `[12.6021, 80.0591]` | `200/201` · Real route geometry (~10–13 km) + safety segments |
| **8. Journey 3** | `POST /api/nav/routes` | Ambattur `[13.1018, 80.1612]` → Tiruvallur `[13.1429, 79.9075]` | `200/201` · Peri-urban/highway route + alternative comparison |
| **9. Journey 4** | `POST /api/nav/routes` | CIT Kundrathur `[12.9715, 80.0431]` → Sriperumbudur `[12.9748, 79.9569]` | `200/201` · Rural link geometry + safety segments |
| **10. Nav Session** | `POST /api/nav/sessions` → `POST .../location` → `POST .../reroute` → `DELETE /api/nav/sessions/{{sessionCode}}` | Header `x-speedtwin-session: postman-qa-session`, `consentGranted: true` | `201` → `200` (guidance + voice events) → `200` (rerouted) → `200` (deleted) |
| **11. Core 5 Modules** | `GET /api/v10/speed/explain/{{segmentId}}`, `POST /api/v9/roadaudit/simulate`, `GET /api/v9/speedguard/heatmap/{{corridorId}}`, `GET /api/v9/signaudit/gap-audit/{{corridorId}}`, `GET /api/v9/nightsight/context?lat=11.926&lng=79.546` | JSON body for simulate | `200 OK` · Real explainability, `k >= 3` privacy gate, NOAA solar & Open-Meteo weather |
| **12. Phase 1–6 V11** | `GET /api/v11/validation/overview`, `GET /api/v11/phase2/crashes/intelligence`, `GET /api/v11/offline/packages/corridor/nh332-koliyanur-valavanur-tn`, `GET /api/v11/field-validation/dashboard`, `GET /api/v11/digital-twin/demo` | None | `200 OK` · SHA-256 verified offline pack, 4-tier crash classification, and Scenarios A/B/C DiD demo |

---

## 3. Browser Functional Walkthrough Checklist

1. **Home & Overview:** Verify Pastel Editorial Blossom theme renders, opening sequence completes cleanly, Floating Nav Dock drags smoothly, and Overview displays live NH-332 & SH-58 corridors.
2. **Explore:** Open Search & Discovery, switch between NH-332 and SH-58, inspect corridor profile and safety zones.
3. **Live Drive:** Open **Journey Planner → Destination (A → B)**, click each of the 4 rural corridor presets, click **Calculate route**, verify alternatives & hazard counts, click **Save Offline Route Pack** (confirm SHA-256 verification notice), and run **Start Demo Drive**.
4. **Analytics (All 9 Tabs):** Click through Safety Overview, Speed Intelligence (open 6-source sheet), Risk, RoadAudit, SpeedGuard, SignAudit AI, NightSight (open Telemetry sheet to view NOAA + Phase 2 historical weather), Crash Intelligence (verify honest empty state + Phase 2 4-tier breakdown), and Validation.
5. **Strategy (All 6 Tabs):** Inspect Intervention Planner (open Engineering Specs to see Phase 6 recommendations), run Scenario Simulator, inspect Budget Optimiser & Strategy Comparison (open Trade-offs sheet for Phase 6 lower-95%-CI comparison), and open Digital Twin (inspect Version Ledger & Isolated Scenarios A/B/C Demo).
6. **Reports & Exports:** Preview A4 dossier in Report Studio, download CSV/GeoJSON/PDF & V11 server exports (`Inspection Plan CSV`, `V11 Validation JSON`, `Digital Twin JSON`), and check Evidence Verification & Scientific Validation tabs.
7. **Specialised V11 Workspaces:** Open `/offline`, `/field-validation`, and `/intervention-learning` from the Account/Field Tools popover in the Floating Nav Dock.
