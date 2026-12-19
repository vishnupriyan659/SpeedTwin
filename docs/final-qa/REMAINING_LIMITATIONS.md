# SpeedTwin — Remaining Limitations & Blockers (Honest Engineering Disclosure)

## 1. Critical Backend Defects
- **0 known unresolved critical defects** affecting controlled backend demonstration after repairing `BUG-QA-01` through `BUG-QA-15`.

## 2. Missing / Partial Software Capabilities
- **Indian IRC:67 Traffic Sign CV Detector (SignAudit AI — Partial):** The backend runs genuine TensorFlow.js `@tensorflow-models/coco-ssd` (`stop sign`, `traffic light`, road users) + `tesseract.js` OCR (numeric speed-limit plaques `20–120 km/h` requiring mandatory human confirmation). It does **NOT** yet include a custom-trained Indian IRC:67 detector for triangular curve/school/junction warning signs, nor automated CV detection of faded/damaged/obstructed sign conditions (condition labels are entered via field inspection workflow + maintenance task tracking).
- **Video-Frame Extraction (SignAudit AI / RoadAudit):** Image upload endpoints accept still JPEG/PNG/WebP frames (with optional `frameTimestampSec` metadata); server-side raw `.mp4` FFmpeg video splitting is not implemented.
- **Phase 10 Redesigned Frontend Integration:** Intentionally untouched (`0` `client/` files modified) awaiting collaborator's redesigned frontend branch.

## 3. External API & Infrastructure Blockers
- **MongoDB Atlas IP Whitelist (`BLOCKED_BY_EXTERNAL_DEPENDENCY`):** Current workstation IP is not whitelisted in Atlas Network Access, causing local dev to run on `embedded_mongodb_server` (ephemeral across full restarts; `NODE_ENV=production` strictly refuses fallback).
- **Public Overpass API Rate Limits:** Consecutive multi-route corridor POI queries can trigger public Overpass throttling, degrading cleanly to `OSM_OVERPASS_UNAVAILABLE_GEOMETRY_ONLY` (cached tiles remain available for 24h in `RoadDataCache`).
- **Live Chennai Traffic Signals:** Authorised municipal signal phase/timing API is unavailable publicly; backend honestly reports `LIVE_SIGNAL_STATUS_UNAVAILABLE`.

## 4. Scientific Validation & Physical Field-Testing Requirements
- **All 7 Empirical Validation Domains remain `NOT_EVALUATED`** until genuine independent ground-truth datasets are collected and imported via the 7 CSV templates (`GET /api/v10/field/templates/:type.csv`):
  1. Radar/GPS independent operating speed surveys (`>= 30` journey-grouped observations).
  2. Official TN Police / iRAD / NHAI historical crash logs (`>= 10` preliminary / `>= 50` independent).
  3. Physical carriageway width, shoulder, median, and curve sightline field audits (`>= 30` segments).
  4. Real multi-vehicle SpeedGuard checkpoint GPS trials (`>= 50` valid traversals).
  5. Labelled rural Indian IRC:67 traffic sign corpus (`>= 100–200` images) for Precision/Recall/F1.
  6. Paired daytime/nighttime visibility surveys + physical retroreflectometer calibration (`>= 20` sites).
  7. Verified post-implementation rural intervention outcomes (`>= 5` sites, >= 30-day post windows) before real-world self-learning occurs.
- **Physical Smartphone Passenger Road Testing:** Replay tests validate backend math/state transitions ONLY and do **NOT** constitute physical smartphone GPS field validation.
- **Not Certified for Public Road Legal Enforcement or Autonomous Driving:** SpeedTwin is an experimental research & decision-support platform (`doesNotGuaranteeSafeDriving: true`).
