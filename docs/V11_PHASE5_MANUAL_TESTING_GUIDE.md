# SpeedTwin V11 — Phase 5 Manual Smartphone Field Testing Guide & 4 Pilot Research Plans

> **Golden Rule:** Never operate a smartphone while driving. Every moving-vehicle test requires **2 team members**: 1 licensed driver focused 100% on safe lawful driving + 1 non-driving passenger operating `/field-validation` and `/offline`.

---

## 1. Beginner-Friendly Setup & Physical Execution Steps

### Step 1 — Run the Application & Obtain Secure HTTPS Access
Browsers require HTTPS (or `localhost`) for live GPS (`navigator.geolocation`) and Service Workers.
1. **Production/HTTPS option (Recommended for outdoor road tests):** Deploy backend to Render/Railway (HTTPS) and frontend to Vercel (`https://speed-twin.vercel.app`) with `VITE_SPEEDTWIN_API_BASE_URL` set to your HTTPS backend URL.
2. **Local laptop test option (Windows PowerShell):**
```powershell
# Terminal 1: Start backend
npm.cmd run dev:server

# Terminal 2: Build PWA & serve preview locally
npm.cmd run build
npx.cmd vite preview --config new-frontend/vite.config.ts --port 4177 --host 0.0.0.0
```
*(For phone testing against a local laptop over cellular, expose port `4177` via a temporary authenticated HTTPS tunnel such as Cloudflare Quick Tunnel / ngrok — never expose `.env` secrets.)*

### Step 2 — Access Workspaces, Grant GPS & Download Offline Pack
1. On the passenger smartphone, open `<HTTPS_URL>/offline` in Chrome (Android) or Safari (iOS).
2. Download the target corridor pack (e.g., **NH-332** or **SH-58**) and verify `OFFLINE READY` + SHA-256 badge.
3. Open `<HTTPS_URL>/field-validation`, tap **Allow** when prompted for precise location, and verify **GPS Quality** reads `GPS_RELIABLE` (`accuracy <= 25 m`). Keep screen awake (mobile browsers pause background GPS when locked).

### Step 3 — Conduct Experiment, Offline Test & Reconnect Sync
1. Fill experiment title, corridor, vehicle category, and check **both** consent & passenger safety boxes.
2. Tap **Start Field Recording** before departing from a safe parked shoulder.
3. Passenger logs independent ground-truth observations (posted speed-limit signs, school entrances, village gateways, sharp curves, junctions, streetlights) using **Review Before Saving → Save Observation**.
4. **Safe Offline Test:** Switch phone to Airplane Mode (keeping GPS ON) or disable Mobile Data → continue logging observations → reload `/field-validation` → verify queued count survives in IndexedDB.
5. At a safe parked stop, tap **Stop & Save Session**, re-enable Mobile Data, tap **Synchronise Pending**, have a **second teammate** review and approve observations (self-approval is blocked `403`), and tap **JSON** or **CSV** to export anonymised results.

### Step 4 — How to Avoid Invalid Scientific Conclusions
- Never treat 1 trip as a representative traffic speed distribution or V85.
- Never claim Level 1/2 warning improvements prevent crashes or fatalities.
- Never submit simulated browser test runs as real field observations.
- Never treat unmapped OSM attributes as confirmed absence of physical hazards.

---

## 2. Detailed Pilot Research Plans (Experiments A → D, Ordered by Accessibility)

### Experiment A — CIT Kundrathur to Sriperumbudur *(Start Here — Safest Student-Accessible Pilot)*
- **Objective:** Verify end-to-end smartphone GPS reliability, offline reload, map matching, and school/junction hazard logging on a campus-adjacent semi-rural road.
- **Team & Equipment:** 2 students (1 driver + 1 passenger), 1 Android/iOS smartphone with GPS, power bank, printed backup CSV (`datasets/templates/v11_phase5_manual_field_experiment_template.csv`).
- **Ground-Truth Method:** Passenger photographs physical posted signs (no faces/plates) and logs school/junction landmarks with timestamps.
- **Sampling & Pilot Size:** `4–6` bidirectional daytime runs (`~13.6 km` each, `~2.5 hours` total) — yields `PILOT_EVIDENCE_ONLY` for technical reliability (not sufficient for full statistical V85).
- **Student Feasibility:** Fully executable by student team.

### Experiment B — Ambattur to Tiruvallur *(Supplementary Peri-Urban to Rural Transition)*
- **Objective:** Evaluate urban-to-rural transition segmentation, multi-probe TomTom traffic freshness, and sustained off-route/rejoin behaviour.
- **Team & Equipment:** 2 students, 1 car, 1 smartphone (data ON for outbound, data OFF for return offline test).
- **Sampling & Pilot Size:** `4` runs (`~31 km` each, `~4 hours` total across peak/off-peak).
- **Student Feasibility:** Executable by student team; requires careful avoidance of peak congestion stops during speed recording.

### Experiment C — NH-332 Koliyanur to Valavanur *(Primary Rural Pilot — `7.43 km`, `76` Segments)*
- **Objective:** Validate SpeedTwin's 9 mapped school zones, village gateways, posted speed signs, and offline hazard warnings on the flagship Villupuram rural highway corridor.
- **Team & Equipment:** 2–3 researchers (driver + passenger logger + stationary off-carriageway sign auditor), smartphone + reflective safety vests for any parked verge checks.
- **Sampling & Pilot Size:** `6–10` runs across morning school peak & midday off-peak + `1` stationary inventory of all visible IRC:67 signs (`~1 day`). Full speed MAE validation to `±2.5 km/h` CI width requires `>= 20` independent journeys (`DEFF = 1.75`).
- **Student Feasibility:** Pilot feasible by student team; multi-vehicle free-flow V85 requires multi-day radar/tube counter collaboration with highway authorities.

### Experiment D — SH-58 Chengalpattu to Thirukazhukundram *(Primary Sparse-Data Rural Pilot — `10.45 km`, `106` Segments)*
- **Objective:** Resolve the `103 VERIFY_FIRST` missing-evidence segments (road width, paved shoulders, posted signs, night streetlights) and test offline rural low-connectivity navigation.
- **Team & Equipment:** 2–3 researchers, smartphone, high-visibility vests, calibrated digital lux meter (if conducting evening streetlight audit from safe verge — never substitute photo brightness for lux!).
- **Sampling & Pilot Size:** `6` daytime runs + `2` twilight/nighttime passenger runs (`~1–2 days`).
- **Student Feasibility:** Daytime infrastructure/signage audit feasible by student team; certified geometric sight-distance and calibrated illuminance surveys require civil engineering lab equipment / IIT Madras CoERS supervision.
