# SpeedTwin V11 — Phase 3 Frontend Handover Guide (For Teammate's Redesign)

> **Design Integrity Guarantee:** No frontend theme, layout, colour palette, typography, opening animation, or map style files were modified during Phase 3. This handover specifies the exact backend contracts for wiring the redesigned Live Drive workspace to SpeedTwin V11 Phase 3.

## 1. Navigation UI State Machine

```mermaid
stateDiagram-v2
  [*] --> ROUTE_PLANNING
  ROUTE_PLANNING --> ROUTE_COMPARISON : POST /api/nav/routes
  ROUTE_COMPARISON --> CONSENT_PROMPT : User picks Live GPS Mode
  ROUTE_COMPARISON --> SIMULATED_REPLAY : User picks Demo Scenario (A-J)
  CONSENT_PROMPT --> ACTIVE_NAVIGATION : POST /api/nav/sessions (consentGranted=true)
  ACTIVE_NAVIGATION --> PAUSED : POST /pause
  PAUSED --> ACTIVE_NAVIGATION : POST /resume
  ACTIVE_NAVIGATION --> DEVIATION_REROUTING : deviationDetected=true -> POST /reroute
  DEVIATION_REROUTING --> ACTIVE_NAVIGATION : routeVersion incremented & old alerts cleared
  ACTIVE_NAVIGATION --> ARRIVED_OR_COMPLETED : status=ARRIVED or POST /complete
  ACTIVE_NAVIGATION --> STOPPED : POST /stop
  SIMULATED_REPLAY --> [*] : Strictly badged SIMULATED_JOURNEY
```

## 2. Required UI Integration Checklist (All 20 Capabilities)

1. **Origin & Destination Search:** Call `GET /api/nav/autocomplete?q=...` while typing (debounce 300ms) and `GET /api/nav/geocode?q=...` on submit. Display `ambiguous: true` disambiguation list if multiple rural towns match.
2. **Use Current Location:** Call `navigator.geolocation.getCurrentPosition`, then `GET /api/nav/reverse?lat=&lng=` to show the resolved road/village label.
3. **Vehicle Category Selector:** Pass `vehicleCategory` (`car` | `motorcycle` | `bus` | `truck`) to `POST /api/nav/routes` and `POST /api/nav/sessions`.
4. **Route Alternatives & Safety Comparison Panel:** Read `route.alternativeComparison` from `POST /api/nav/routes` or `GET /api/nav/routes/:routeId/safety-profile`.
   - Show `fastestRouteId`, `shortestRouteId`, and `lowerEstimatedHazardExposureRouteId`.
   - If `safetyRankingSuppressed === true`, render `suppressionReason` transparently and **hide** any "lower hazard" badge (never label any route "safest").
5. **Active Route & Dynamic Segment Map Layers:** Render `route.geometry` plus `safetySegments[]` coloured by `primaryContext` / `uncertaintyLevel`. Render `hazards[]` markers with distinct icons per `hazardCategory` and provenance badge (`verificationStatus`).
6. **Turn-by-Turn Instruction Banner:** Display `nextTurnInstruction.text` + `distanceToNextTurnM` from `/location` responses.
7. **Speedometer & Six-Category Speed Separation Card:** Never merge fields! Render distinct labelled slots:
   - Current GPS Speed (`driverGuidance.currentSpeedKmh`)
   - Verified Posted Limit (`driverGuidance.verifiedPostedLimitKmh` — show `"Unverified / Unknown"` when `null`)
   - OSM Map Speed Tag (`driverGuidance.mappedSpeedLimitKmh` — label `"OSM Unverified"`)
   - Live Traffic Speed (`driverGuidance.observedTrafficSpeedKmh` — label `"Traffic Flow (Not Safe Limit)"`)
   - Experimental Advisory (`driverGuidance.experimentalBenchmarkKmh` — label `"Experimental Benchmark"`)
8. **Predictive Upcoming Hazard Banner:** Render `driverGuidance.upcomingHazard` (`type`, `distanceAheadM`, `estimatedTimeAheadSec`, `verificationStatus`) and `upcomingHazards[]` timeline.
9. **Show / Update / Hide Rules for Warnings:**
   - **Show** every item in `activeVoiceAlerts[]` immediately, sorted by `priority` descending (max 3 simultaneous cards).
   - **Update** countdown distance (`distanceAheadM`) smoothly on each subsequent `/location` response while the hazard remains in `upcomingHazards[]`.
   - **Hide / Dismiss** automatically when `Date.now() > new Date(alert.expiresAt).getTime()`, when the hazard disappears from `upcomingHazards[]` (passed), or when `routeVersion` increments after rerouting.
10. **Explainable Guidance Drawer ("Why this warning?"):** Display concise `driverGuidance.guidance.message` (or `messageTa`) on the primary HUD, and place `driverGuidance.guidance.engineeringExplanation`, `reasonCodes`, and `predictiveSpeedTransition` inside an expandable non-distracting details sheet.
11. **Map-Matching & Data-Quality Status Indicator:** Always render `matchStatus` (`MATCHED`, `LOW_CONFIDENCE`, `AMBIGUOUS`, `OFF_ROUTE`, `GPS_UNAVAILABLE`, `STALE_LOCATION`). Whenever `driverGuidance.numericGuidanceSuppressed === true`, hide numeric advisory gauges and show `driverGuidance.guidance.message`.
12. **Tamil & English Language Toggle + Speech Synthesis:**
    - Pass `preferredLanguage: 'ta-IN' | 'en-IN'` to `/sessions` and `/location`.
    - For each `voiceGuidanceEvents[]` where `announcementEligible === true`:
      - Check `window.speechSynthesis.getVoices()` for a `ta-IN` voice when Tamil is selected.
      - If no Tamil voice is installed on the browser/OS, display `tamilText` prominently as a visual banner and either play a gentle WebAudio chime or fall back to `englishText` (`en-IN`) — never claim Tamil speech played if unavailable.
      - Respect `interruptionPolicy`: `INTERRUPT_LOWER_PRIORITY` cancels lower-priority speech; `QUEUE_AFTER_CURRENT` enqueues; `DROP_IF_BUSY` skips if speaking.
13. **NightSight & Weather Context Pill:** Render `environmentalContext.daylightCondition`, `weatherLabel`, `lightingStatus` (`LIGHTING_UNKNOWN` must NOT display as "Unlit"), and `nightSightCaveat`.
14. **Deviation & Rerouting Flow:** When `navigationProgress.rerouteRecommended === true`, display a clear "Off route — Recalculating..." indicator and call `POST /api/nav/sessions/:sessionCode/reroute` with current `latitude, longitude`. Handle `rerouted: false` (`REROUTE_COOLDOWN_ACTIVE` or `recoveredWithPreviousRoute: true`) gracefully.
15. **Session Lifecycle Controls:** Wire buttons for Pause (`/pause`), Resume (`/resume`), Complete (`/complete`), Stop (`/stop`), and Privacy Delete (`DELETE /api/nav/sessions/:sessionCode`).
16. **Explicit Consent Modal (Privacy):** Before calling `POST /api/nav/sessions` with `LIVE_GPS_MODE`, obtain explicit `consentGranted: true` and separate optional `persistHistoryConsented: false` (default transient).
17. **Deterministic Demo Scenarios Picker (Scenarios A–J):** Fetch `GET /api/v11/navigation/demo-scenarios`, allow selecting any scenario A–J, and drive play/pause/seek/speed/language via `POST /api/v11/navigation/demo-scenarios/replay`.
18. **Strict Simulation Provenance Badge:** Whenever `journeySourceType === 'SIMULATED_JOURNEY'` or `isEmpiricalEligible === false`, display a persistent violet `"SIMULATED DEMO — NOT LIVE GPS"` badge across the HUD.
19. **Offline Pack Download Button (Phase 4 Prep):** Call `GET /api/nav/routes/:routeId/offline-pack` and display `packageVersion`, `expiresAt`, and `attribution` (ready for Phase 4 IndexedDB persistence).
20. **Scientific Benchmark Viewer (Reports / Analytics):** Fetch `GET /api/v11/navigation/benchmark` to show Phase 3 vs Nearest-Road / Fixed-150m / V10-Simple comparison tables with the explicit `"Simulated Trace Benchmark — Physical Field Trials Pending"` notice.

## 3. Minimal Client Example (Reusable Adapter Snippet)
```javascript
const headers = { 'Content-Type': 'application/json', 'x-speedtwin-session': tabSessionId };

// 1. Plan & analyse route
const { route } = await fetch(`${API_BASE}/nav/routes`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ origin, destination, vehicleCategory: 'car', includeAlternatives: true, autoAnalyseSafety: true })
}).then((r) => r.json());

// 2. Start consented live session
const { session } = await fetch(`${API_BASE}/nav/sessions`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ routeId: route.routeId, mode: 'LIVE_GPS_MODE', consentGranted: true, preferredLanguage: 'ta-IN' })
}).then((r) => r.json());

// 3. Stream GPS fixes (~1 Hz) — optionally pass autoReroute: true for inline deviation recovery
const update = await fetch(`${API_BASE}/nav/sessions/${session.sessionCode}/location`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ latitude, longitude, accuracyMetres, speedKmh, headingDeg, autoReroute: true, timestamp: Date.now() })
}).then((r) => r.json());
```

## 4. Map Marker, Segment Highlighting & Error-Handling Specification
- **Moving Vehicle Marker:** Position marker at `matchStatus === 'MATCHED' ? matchDiagnostics.snappedCoordinate || [longitude, latitude] : [longitude, latitude]`, rotate icon by `headingDeg`, and switch marker colour/halo to amber when `matchStatus` is `LOW_CONFIDENCE`, `AMBIGUOUS`, or `STALE_LOCATION`, or red when `OFF_ROUTE`.
- **Active & Upcoming Segment Highlighting:** Highlight `activeSegment.segmentCode` (matched via `stableSegmentId` or `segmentCode`) with a thick active-route stroke, and outline `upcomingSegment.segmentCode` in amber/violet when `upcomingSegment.primaryContext` is `school_zone`, `village_entrance`, `sharp_curve`, or `junction`.
- **HTTP Error & Degradation Matrix:**
  - `400 Bad Request`: Missing consent (`LIVE_GPS_MODE`), invalid coordinates, or attempting `/location` on a paused/ended session -> display actionable prompt.
  - `404 Not Found`: Unknown route/session or mismatched `x-speedtwin-session` header -> prompt user to recalculate route.
  - `410 Gone`: Route (`>20 min`) or session (`>12 h`) expired -> prompt clean route refresh without losing entered origin/destination.
  - `503 Service Unavailable`: Routing provider or database temporarily unreachable -> show explicit `"Backend / Routing Provider Unavailable"` banner; **never** fabricate a straight-line route.

## 5. Features Ready on Backend That Still Require Teammate Frontend Integration
The existing `new-frontend` Live Drive view currently consumes the core V10 `/api/nav/routes`, `/analyse`, `/sessions/start`, `/update`, `/reroute`, and `/end` flow. The following **V11 Phase 3** backend capabilities are tested and ready for wiring into the redesigned frontend:
1. Route Alternative Safety Comparison Panel (`route.alternativeComparison` + anti-gaming `safetyRankingSuppressed` banner)
2. 6-State Map-Matching Badge (`MATCHED | LOW_CONFIDENCE | AMBIGUOUS | OFF_ROUTE | GPS_UNAVAILABLE | STALE_LOCATION`)
3. Unified 6-Category Speed Card (`driverGuidance.currentSpeedKmh`, `verifiedPostedLimitKmh`, `mappedSpeedLimitKmh`, `observedTrafficSpeedKmh`, `predictedOperatingSpeedKmh`, `experimentalBenchmarkKmh`)
4. Structured Bilingual (`en-IN` / `ta-IN`) `voiceGuidanceEvents` speech-synthesis queue + honest missing-Tamil-voice caption banner
5. Session Pause (`/pause`), Resume (`/resume`), Complete (`/complete`), Privacy Delete (`DELETE /api/nav/sessions/:code`), and optional `autoReroute: true`
6. Deterministic Demo Scenarios A–J Picker & Replay Controls (`GET /api/v11/navigation/demo-scenarios`, `POST /replay`)
7. Navigation Scientific Benchmark Viewer (`GET /api/v11/navigation/benchmark`)
8. Phase 4 Licence-Clean Offline Pack Download (`GET /api/nav/routes/:routeId/offline-pack`)

