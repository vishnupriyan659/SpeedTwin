# SpeedTwin V11 — Phase 0 Manual Testing & Verification Guide

Use Windows PowerShell commands below from the repository root (`c:\Users\vishn\OneDrive\Desktop\road safety hacathon 2027`). Always use `npm.cmd` / `npx.cmd` on Windows PowerShell.

---

## 1. Local Application Startup

```powershell
# Confirm branch & status
git status --short --branch

# Start Backend (http://localhost:5000) + Frontend (http://localhost:3000) together
npm.cmd run dev

# Or start individually in two terminals:
npm.cmd run dev:server
npm.cmd run dev:frontend
```

**Expected Local URLs:**
- **Frontend UI:** `http://localhost:3000`
- **Backend API:** `http://localhost:5000`
- **Health Check:** `http://localhost:5000/api/health`

---

## 2. Automated Verification Commands

```powershell
# 1. Run full Vitest Unit + Integration suite (16 files, 84 tests)
npm.cmd run test

# 2. Run Phase 0 stability regression suite specifically
npx.cmd vitest run tests/integration/v11Phase0Regressions.test.js

# 3. Verify frontend TypeScript & production bundle
npm.cmd run lint --prefix new-frontend
npm.cmd run build

# 4. Run Playwright visual & responsive layout regression tests (requires localhost:3000 running)
npm.cmd run test:visual
```

---

## 3. Manual Browser Walkthrough Checklist

1. **Health & Database Check:** Open `http://localhost:5000/api/health` in a browser.
   - Verify `database.mode === "external_mongodb"`, `database.backendType === "mongodb_atlas"`, `database.cloudPrimaryConnected === true`, `database.isFallbackDatabase === false`, `services.registeredEndpointsCount === 132`, and **no** `mongodb://` URI or password appears anywhere.
2. **Overview Workspace (`http://localhost:3000`):**
   - Skip or watch the Opening Sequence.
   - Confirm top corridor header displays **`Live Backend`** badge and **`NH-332 (ex-NH-36) Koliyanur – Valavanur Rural-Village Highway Corridor`** (76 segments).
   - Switch corridor dropdown to **SH-58** (106 segments); confirm map fits cleanly and toggles between **Street Map** and **Satellite**.
   - Click any segment on the map or bottom timeline; confirm right inspector opens and shows triage decision without console errors.
3. **Analytics → Speed Intelligence (Verifies BUG-P0-07 Fix):**
   - Click **Analytics** → **Speed Intelligence** tab.
   - Inspect any segment: confirm **2. OSM Recorded Tag** shows `"Not tagged"` or a real number (NEVER `"undefined km/h"`), and `driverGuidance Output` shows valid advisory km/h or honest suppression message.
4. **Analytics → RoadAudit & SignAudit AI (Verifies BUG-P0-11 & BUG-P0-12 Fixes):**
   - Open **RoadAudit**: verify DEM terrain proxy displays `"Unavailable (DEM pending)"` rather than `"% (estimated)"`. Upload a sample `.jpg`/`.png` photo.
   - Open **SignAudit AI**: verify upload hint references `POST /api/v9/signaudit/inspect`, upload a sample road sign image, verify no `NaN%` bounding box, and test changing manual condition before clicking Confirm/Reject.
5. **Strategy → Budget Optimiser & Comparison (Verifies BUG-P0-09 & BUG-P0-10 Fixes):**
   - Open **Strategy** → **Budget Optimiser**. Click **Run Optimisation** (sign in as an Engineer via top-right avatar if in production mode).
   - Confirm the **Optimised Allocations** table displays real backend allocations (`segmentCode`, treatment, ₹ INR cost, marginal benefit).
   - Switch to **Comparison** tab: confirm the **Covered Segs** column displays actual counts (not `"Unavailable"`).
6. **Live Drive (Ambattur → Tiruvallur):**
   - Open **Live Drive**. Enter Origin: `Ambattur, Tamil Nadu`, Destination: `Tiruvallur, Tamil Nadu`, click **Calculate Route**.
   - Confirm real ~33.7 km route renders on map with turn-by-turn steps and hazard markers.
   - Enable **Demo** mode, toggle **Sound ON**, toggle **EN / தமி**, verify voice warnings speak cleanly and immediately cancel when Sound is muted or you leave Live Drive.
7. **Reports → Scientific Validation (Verifies BUG-P0-08 Fix):**
   - Open **Reports** → **Scientific Validation**.
   - Confirm all 7 domains display `Live Backend` badge and click **Download CSV Template** on domains 2 (`GPS`), 3 (`Road Geometry`), and 4 (`SignAudit`) — all 7 must download `.csv` files with HTTP 200 (no HTTP 400 error).
8. **Responsive Layout Spot Check (DevTools Device Toolbar):**
   - Check `1920×1080`, `1366×768`, `768×1024`, and `390×844` — verify zero horizontal overflow.

---

## 4. Postman API Testing

1. Import `docs/postman/SpeedTwin_Backend.postman_collection.json` (132 requests) into Postman.
2. Import `docs/postman/SpeedTwin_Local.postman_environment.json` and select it as the active environment.
3. Run `01 - Backend Health and Auth` → `GET /health`, then `POST /auth/register` (viewer) or set `adminBootstrapKey` locally in Postman (never commit secrets) to provision an `engineer` token into `{{authToken}}`.
4. Populate `{{corridorId}}` and `{{segmentId}}` from `GET /api/corridors` and `GET /api/corridors/:id/segments` before testing corridor/segment endpoints.
