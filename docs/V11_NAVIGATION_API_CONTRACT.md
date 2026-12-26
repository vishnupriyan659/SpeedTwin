# SpeedTwin V11 — Phase 3 Navigation API Contract

Base URL (local development): `http://localhost:5000/api`  
Caller session header (required for session ownership): `x-speedtwin-session: <unique-client-tab-id>`

## 1. Endpoint Catalogue (25 Navigation & Phase 3 Endpoints; 175 Total Registered API Routes)

| Method | Endpoint | Purpose | Auth / Header | Status |
|---|---|---|---|---|
| `GET` | `/api/nav/geocode?q=&limit=5` | Geocode origin/destination (TomTom Search v2 + Nominatim fallback) | Public | Existing |
| `GET` | `/api/nav/autocomplete?q=&limit=6` | Place typeahead suggestions | Public | Existing |
| `GET` | `/api/nav/reverse?lat=&lng=` | Reverse-geocode coordinates | Public | Existing |
| `POST` | `/api/nav/routes` | Calculate route + genuine alternatives + optional safety analysis | Public | Enhanced (Phase 3) |
| `GET` | `/api/nav/routes/:routeId` | Fetch persisted `NavigationRoute` | Public | Existing |
| `POST` | `/api/nav/routes/:routeId/analyse` | Run dynamic segmentation, Phase 2 enrichment & alternative comparison | Public | Enhanced (Phase 3) |
| `GET` | `/api/nav/routes/:routeId/safety-profile` | Retrieve full dynamic segments, hazards, zones & alternative comparison | Public | **New (Phase 3)** |
| `GET` | `/api/nav/routes/:routeId/upcoming-hazards` | Route-relative upcoming hazards from `distanceAlongRouteM` or `lat,lng` | Public | **New (Phase 3)** |
| `GET` | `/api/nav/routes/:routeId/offline-pack` | Licence-clean Phase 4 offline safety pack (`SpeedTwin-V11-OfflinePack-1.0`) | Public | Enhanced (Phase 3) |
| `POST` | `/api/nav/sessions` | Start navigation session (`LIVE_GPS_MODE` requires `consentGranted: true`) | `x-speedtwin-session` | **New (Phase 3)** |
| `POST` | `/api/nav/sessions/start` | Backward-compatible alias for `POST /api/nav/sessions` | `x-speedtwin-session` | Existing |
| `GET` | `/api/nav/sessions/:sessionCode` | Read caller's session state (`?includeHistory=true` only if consented) | `x-speedtwin-session` | **New (Phase 3)** |
| `POST` | `/api/nav/sessions/:sessionCode/location` | Submit GPS update -> map matching, `driverGuidance`, alerts & voice events | `x-speedtwin-session` | **New (Phase 3)** |
| `POST` | `/api/nav/sessions/:sessionCode/update` | Backward-compatible alias for `/location` | `x-speedtwin-session` | Existing |
| `POST` | `/api/nav/sessions/:sessionCode/pause` | Pause active session | `x-speedtwin-session` | **New (Phase 3)** |
| `POST` | `/api/nav/sessions/:sessionCode/resume` | Resume paused session | `x-speedtwin-session` | **New (Phase 3)** |
| `POST` | `/api/nav/sessions/:sessionCode/reroute` | Cooldown-gated, deduplicated reroute with alert cancellation & recovery | `x-speedtwin-session` | Enhanced (Phase 3) |
| `POST` | `/api/nav/sessions/:sessionCode/replay-step` | Step simulated/recorded session along routed coordinates | `x-speedtwin-session` | Enhanced (Phase 3) |
| `POST` | `/api/nav/sessions/:sessionCode/complete` | Mark session completed | `x-speedtwin-session` | **New (Phase 3)** |
| `POST` | `/api/nav/sessions/:sessionCode/stop` | Stop/terminate session | `x-speedtwin-session` | **New (Phase 3)** |
| `POST` | `/api/nav/sessions/:sessionCode/end` | Backward-compatible alias for ending session | `x-speedtwin-session` | Existing |
| `DELETE` | `/api/nav/sessions/:sessionCode` | Permanently delete session & any consented history | `x-speedtwin-session` | **New (Phase 3)** |
| `GET` | `/api/v11/navigation/demo-scenarios` | List all 10 deterministic demo scenarios (A–J) or run `?scenario=E&lang=ta-IN` | Public | **New (Phase 3)** |
| `POST` | `/api/v11/navigation/demo-scenarios/replay` | Interactive replay controls (`play`, `pause`, `resume`, `restart`, `seek`, `speedMultiplier`) | Public | **New (Phase 3)** |
| `GET` | `/api/v11/navigation/benchmark` | Run Phase 3 vs 3 baselines scientific benchmark on deterministic traces | Public | **New (Phase 3)** |

## 2. Unified `driverGuidance` Response Schema (`POST /api/nav/sessions/:sessionCode/location`)
```json
{
  "success": true,
  "accepted": true,
  "sessionCode": "NAVSESS-...",
  "routeVersion": 1,
  "journeySourceType": "LIVE_GPS",
  "isEmpiricalEligible": true,
  "matchStatus": "MATCHED",
  "matchConfidence": 0.91,
  "driverGuidance": {
    "matchedRoad": "NH-332",
    "currentSpeedKmh": 64,
    "verifiedPostedLimitKmh": null,
    "mappedSpeedLimitKmh": null,
    "observedTrafficSpeedKmh": null,
    "predictedOperatingSpeedKmh": 58,
    "experimentalBenchmarkKmh": 45,
    "upcomingHazard": {
      "hazardId": "HZ-SCHOOL_ZONE-850-1",
      "type": "SCHOOL_PROXIMITY",
      "distanceAheadM": 320,
      "estimatedTimeAheadSec": 18.0,
      "verificationStatus": "MAPPED_HAZARD"
    },
    "guidance": {
      "mode": "EXPERIMENTAL_BENCHMARK_WITH_HAZARD_CAUTION",
      "message": "School area ahead. Watch for pedestrians.",
      "messageTa": "முன்னால் பள்ளிப் பகுதி உள்ளது. பாதசாரிகளைக் கவனிக்கவும்.",
      "engineeringExplanation": "At 64 km/h approaching 45 km/h reference...",
      "reasonCodes": ["EXPERIMENTAL_SAFE_SYSTEM_BENCHMARK", "UPCOMING_SCHOOL_PROXIMITY"],
      "confidence": 0.91,
      "validationStatus": "RESEARCH_PROTOTYPE_EXPERIMENTAL_NOT_CERTIFIED"
    },
    "dataQuality": {
      "source": ["OpenStreetMap Road Geometry (ODbL 1.0)"],
      "missingEvidence": ["VERIFIED_POSTED_SPEED_LIMIT", "LIVE_TRAFFIC_FLOW", "ROAD_LIGHTING_VERIFICATION"],
      "evidenceCompleteness": 0.56,
      "lastUpdated": "2026-12-22T05:45:00.000Z"
    }
  },
  "voiceGuidanceEvents": [
    {
      "language": "ta-IN",
      "messageId": "MSG_SCHOOL_PROXIMITY",
      "localisedText": "முன்னால் பள்ளிப் பகுதி உள்ளது. பாதசாரிகளைக் கவனிக்கவும்.",
      "englishText": "School area ahead. Watch for pedestrians.",
      "tamilText": "முன்னால் பள்ளிப் பகுதி உள்ளது. பாதசாரிகளைக் கவனிக்கவும்.",
      "hazardId": "HZ-SCHOOL_ZONE-850-1",
      "priority": 75,
      "expiresAt": "2026-12-22T05:45:25.000Z",
      "announcementEligible": true,
      "interruptionPolicy": "QUEUE_AFTER_CURRENT",
      "browserSpeechSynthesisContract": {
        "preferredLang": "ta-IN",
        "fallbackLang": "en-IN",
        "physicalDeviceVoiceTested": false
      }
    }
  ]
}
```
