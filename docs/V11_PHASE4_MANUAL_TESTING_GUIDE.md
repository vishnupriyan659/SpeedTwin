# SpeedTwin V11 — Phase 4 Manual Testing Guide, Hackathon Demo Script & Physical Smartphone Checklist

## 1. Reproducible Hackathon Video Demonstration Script (NH-332 Offline Workflow — ~2 Minutes)

> **Important:** Always keep the permanent `SIMULATED JOURNEY` banner clearly visible when using simulated GPS replay; never present simulated replay as physical road driving.

### Prerequisites (Windows PowerShell)
```powershell
# Terminal 1: Start SpeedTwin backend (uses configured DB or local memory fallback)
npm.cmd run dev:server

# Terminal 2: Build production PWA bundle & launch preview server (required for real Service Worker)
npm.cmd run build
npx.cmd vite preview --config new-frontend/vite.config.ts --port 4177 --host 127.0.0.1
```

### Step-by-Step On-Screen Walkthrough
1. Open `http://127.0.0.1:4177/offline` in Chrome/Edge while **online**.
2. Confirm the top status bar shows `ONLINE` and `PWA Shell Cached` (refresh once if first visit so the Service Worker takes control).
3. Select **NH-332: Koliyanur to Valavanur** (`nh332-koliyanur-valavanur-tn`) and observe the pre-download estimate (KB size, segments, mapped hazards, excluded third-party live traffic/tiles).
4. Click **Download Journey** → verify progress reaches `100%`, SHA-256 checksum badge shows verified, and NH-332 appears under **Saved Offline Journeys**.
5. Open Chrome DevTools (`F12`) → **Network** tab → switch throttling to **Offline**.
6. Press `Ctrl+R` to **fully reload the page while completely offline** → confirm `/offline` boots cleanly from the Service Worker cache and displays `OFFLINE_PACKAGE_READY`.
7. Click **Open Saved Journey** on NH-332 → observe the **Offline Vector Route Fallback** rendering saved OSM ODbL 1.0 road geometry and mapped hazards with zero external tiles.
8. Click **Start Simulated Offline Journey** → verify the permanent purple **`SIMULATED JOURNEY`** disclosure banner, `Live Traffic Speed: UNAVAILABLE OFFLINE`, and `MATCHED` segment code.
9. Click **Step Forward** (or **Auto-Run**) → watch the vehicle marker progress along NH-332 until an advance warning banner fires in **Tamil (`ta-IN`)** (toggle **English (`en-IN`)** to show bilingual support + local voice fallback notice).
10. Click **Test Off-Route Deviation** → verify status switches to `OFF_ROUTE`, obsolete warnings stop, and the banner explicitly states that internet connectivity is required for rerouting.
11. Scroll to **4. Offline Field Evidence Queue** → check the **explicit consent** box + keep **Isolated Demo Fixture** checked → click **Queue Offline Field Observation Locally** → confirm pending count increments to `1` (`PENDING_SYNC`).
12. In Chrome DevTools → **Network**, switch throttling back to **No throttling (Online)** → click **Check Connection** (or wait for automatic foreground reconnect sync) → confirm pending count drops to `0`, observation changes to `SYNCED`, and clicking **Sync** again creates **zero duplicates**.

---

## 2. Physical Smartphone Validation Checklist (Required Before Claiming Real-World Field Readiness)

> Automated Playwright mobile emulation (`390×844`) verifies responsive layout and offline browser APIs, **NOT** physical smartphone GPS reception, battery drain, Android/iOS OS background throttling, or audible in-vehicle Tamil TTS.

**Safety Rule:** A **non-driving passenger** must operate the smartphone during any physical corridor trial on NH-332 or SH-58. Never operate a phone while driving.

- [ ] **HTTPS / PWA Install:** Serve production build over HTTPS (e.g., Vercel or local TLS tunnel) and verify `Add to Home Screen` installs `SpeedTwin` using `manifest.webmanifest`.
- [ ] **Real Offline Airplane Mode Reload:** Download NH-332 on Android Chrome & iOS Safari → enable Airplane Mode → close browser completely → reopen `/offline` and confirm app shell + IndexedDB package load without error.
- [ ] **Real Hardware GPS Fix (`watchPosition`):** Keep GPS enabled while mobile data is OFF → verify actual `coords.latitude`, `coords.longitude`, `coords.accuracy`, and `coords.speed` update locally with zero network requests.
- [ ] **Physical Tamil (`ta-IN`) Voice Verification:** Check whether the handset has an offline local Tamil TTS pack installed (`localService === true`). Record handset model, Android/iOS version, and whether Tamil speech or chime+text fallback activated.
- [ ] **Sustained Off-Route & Rejoin Test:** Take a safe legal side-road turn off NH-332 while data is OFF → confirm obsolete alerts halt → safely return to NH-332 → confirm local hazard guidance resumes.
- [ ] **Reconnect Sync on Cellular Data:** Capture 1–2 consented off-carriageway road sign observations while offline → re-enable 4G/5G → confirm observations upload once with zero duplicates and enter `PENDING_REVIEW`.

---

## 3. Windows PowerShell Verification Commands
```powershell
# 1. Run Phase 4 Online vs Offline Parity Benchmark & export JSON
node scripts/runPhase4OfflineBenchmark.mjs --export

# 2. Run all unit & integration tests (isolated in-memory DB)
npm.cmd run test

# 3. Build production bundle & run genuine Playwright Offline PWA Suite (Desktop + Mobile)
npm.cmd run build
npm.cmd run test:offline

# 4. Run full new-frontend E2E, Visual Layout Regression, and TypeScript lint
npm.cmd run test:e2e:new
npm.cmd run test:visual
npm.cmd run lint --prefix new-frontend
```
