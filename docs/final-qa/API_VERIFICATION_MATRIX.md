# SpeedTwin — Complete 130-Endpoint API Verification Matrix

**Audit Date:** 2026-12-20  
**Actual Registered Express Endpoints Discovered:** `130`  
**Executed Live Against `http://localhost:5000`:** `23`  
**Exercised Through Isolated Integration Tests (Vitest + Supertest):** `96`  
**Total Verified (Live and/or Isolated Integration):** `103`  
**Untested via Runtime/Integration (Honest Coverage Disclosure):** `27`

| # | Method | Endpoint (`/api...`) | Auth / Guard | Live Verified | Isolated Integration | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `GET` | `/api/health` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 2 | `GET` | `/api/corridors` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 3 | `POST` | `/api/corridors` | Reviewer/Engineer (JWT in prod) | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 4 | `GET` | `/api/corridors/:id` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 5 | `GET` | `/api/corridors/:id/map-bundle` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 6 | `POST` | `/api/corridors/:id/analyse` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 7 | `POST` | `/api/corridors/:id/synthetic-demo` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 8 | `GET` | `/api/corridors/:id/segments` | Public | YES | NO | `LIVE_VERIFIED` |
| 9 | `GET` | `/api/corridors/:id/zones` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 10 | `GET` | `/api/corridors/:id/export/:format` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 11 | `GET` | `/api/segments/:id` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 12 | `GET` | `/api/verification` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 13 | `POST` | `/api/verification/:taskId/confirm` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 14 | `POST` | `/api/verification/:taskId/dismiss` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 15 | `GET` | `/api/interventions` | Public | YES | NO | `LIVE_VERIFIED` |
| 16 | `GET` | `/api/scenarios` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 17 | `POST` | `/api/scenarios/evaluate` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 18 | `GET` | `/api/budget` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 19 | `POST` | `/api/budget/optimise` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 20 | `GET` | `/api/datasets` | Public | YES | NO | `LIVE_VERIFIED` |
| 21 | `POST` | `/api/datasets/import-speeds` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 22 | `POST` | `/api/datasets/import-buildings` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 23 | `POST` | `/api/datasets/import-traffic-anchors` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 24 | `POST` | `/api/datasets/import-blackspots` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 25 | `GET` | `/api/validation` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 26 | `POST` | `/api/validation/run` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 27 | `GET` | `/api/settings` | Public | YES | NO | `LIVE_VERIFIED` |
| 28 | `PUT` | `/api/settings` | Reviewer/Engineer (JWT in prod) | YES | NO | `LIVE_VERIFIED` |
| 29 | `GET` | `/api/audit` | Public | YES | NO | `LIVE_VERIFIED` |
| 30 | `GET` | `/api/live/nearby-roads` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 31 | `POST` | `/api/live/assess-road` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 32 | `POST` | `/api/live/match-and-assess` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 33 | `POST` | `/api/live/custom-corridor` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 34 | `GET` | `/api/live/speed-limits/:roadKey` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 35 | `POST` | `/api/live/speed-limits` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 36 | `GET` | `/api/live/operating-stats` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 37 | `GET` | `/api/live/journeys` | Session Owner | NO | YES | `INTEGRATION_VERIFIED` |
| 38 | `POST` | `/api/live/journeys/start` | Session Owner | NO | YES | `INTEGRATION_VERIFIED` |
| 39 | `POST` | `/api/live/journeys/cleanup-expired` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 40 | `GET` | `/api/live/journeys/:id` | Session Owner | NO | YES | `INTEGRATION_VERIFIED` |
| 41 | `POST` | `/api/live/journeys/:id/observe` | Session Owner | NO | YES | `INTEGRATION_VERIFIED` |
| 42 | `POST` | `/api/live/journeys/:id/stop` | Session Owner | NO | YES | `INTEGRATION_VERIFIED` |
| 43 | `GET` | `/api/live/journeys/:id/export/csv` | Session Owner | NO | YES | `INTEGRATION_VERIFIED` |
| 44 | `DELETE` | `/api/live/journeys/:id` | Session Owner | NO | YES | `INTEGRATION_VERIFIED` |
| 45 | `GET` | `/api/chennai/provider-status` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 46 | `GET` | `/api/chennai/traffic-tile/:style/:z/:x/:yFile` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 47 | `GET` | `/api/chennai/viewport` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 48 | `POST` | `/api/chennai/inspect-signal` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 49 | `POST` | `/api/chennai/inspect-road` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 50 | `GET` | `/api/chennai/incidents` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 51 | `POST` | `/api/chennai/incidents` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 52 | `POST` | `/api/chennai/incidents/:id/verify` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 53 | `GET` | `/api/chennai/speed-validation` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 54 | `GET` | `/api/v9/command-centre` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 55 | `GET` | `/api/v9/rural-pilot/network` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 56 | `GET` | `/api/v9/segments/:id/unified` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 57 | `GET` | `/api/v9/speed/rural-traffic-coverage` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 58 | `GET` | `/api/v9/speed/zones/:corridorId` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 59 | `GET` | `/api/v9/roadaudit/surveys` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 60 | `POST` | `/api/v9/roadaudit/surveys` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 61 | `POST` | `/api/v9/roadaudit/simulate` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 62 | `GET` | `/api/v9/roadaudit/report/:corridorId` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 63 | `GET` | `/api/v9/speedguard/checkpoints` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 64 | `POST` | `/api/v9/speedguard/checkpoints` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 65 | `POST` | `/api/v9/speedguard/checkpoints/:id/evaluate` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 66 | `POST` | `/api/v9/speedguard/alert-check` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 67 | `GET` | `/api/v9/speedguard/analytics/:corridorId` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 68 | `POST` | `/api/v9/speedguard/enforcement-optimise` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 69 | `GET` | `/api/v9/speedguard/offline-pack/:corridorId` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 70 | `GET` | `/api/v9/signaudit/inventory` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 71 | `POST` | `/api/v9/signaudit/inspect` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 72 | `POST` | `/api/v9/signaudit/:id/verify` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 73 | `GET` | `/api/v9/signaudit/gap-audit/:corridorId` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 74 | `POST` | `/api/v9/signaudit/tasks/:id/resolve` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 75 | `GET` | `/api/v9/signaudit/export/:corridorId/:format` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 76 | `GET` | `/api/v9/nightsight/context` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 77 | `POST` | `/api/v9/nightsight/stopping-distance` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 78 | `POST` | `/api/v9/nightsight/markings` | Reviewer/Engineer (JWT in prod) | NO | NO | `NOT_RUNTIME_TESTED` |
| 79 | `GET` | `/api/v9/crashes` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 80 | `POST` | `/api/v9/crashes/import` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 81 | `GET` | `/api/v10/speed/config` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 82 | `GET` | `/api/v10/speed/explain/:id` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 83 | `GET` | `/api/v10/speed/transitions/:corridorId` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 84 | `GET` | `/api/v10/validation/speed` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 85 | `GET` | `/api/v10/pilot/examples` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 86 | `GET` | `/api/v10/field/sessions` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 87 | `POST` | `/api/v10/field/sessions/start` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 88 | `POST` | `/api/v10/field/sessions/:id/stop` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 89 | `POST` | `/api/v10/field/observations` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 90 | `POST` | `/api/v10/field/observations/import-csv` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 91 | `GET` | `/api/v10/field/template.csv` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 92 | `GET` | `/api/v10/field/observations/export.csv` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 93 | `DELETE` | `/api/v10/field/journeys/:journeyId` | Session Owner | NO | YES | `INTEGRATION_VERIFIED` |
| 94 | `GET` | `/api/v10/predictions` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 95 | `POST` | `/api/v10/predictions/:predictionId/link-observation` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 96 | `POST` | `/api/auth/register` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 97 | `POST` | `/api/auth/login` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 98 | `GET` | `/api/auth/me` | Bearer JWT | NO | YES | `INTEGRATION_VERIFIED` |
| 99 | `GET` | `/api/nav/geocode` | Public | YES | NO | `LIVE_VERIFIED` |
| 100 | `GET` | `/api/nav/autocomplete` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 101 | `GET` | `/api/nav/reverse` | Public | NO | NO | `NOT_RUNTIME_TESTED` |
| 102 | `POST` | `/api/nav/routes` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 103 | `GET` | `/api/nav/routes/:routeId` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 104 | `POST` | `/api/nav/routes/:routeId/analyse` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 105 | `GET` | `/api/nav/routes/:routeId/offline-pack` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 106 | `POST` | `/api/nav/sessions/start` | Session Owner | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 107 | `POST` | `/api/nav/sessions/:sessionCode/update` | Session Owner | NO | YES | `INTEGRATION_VERIFIED` |
| 108 | `POST` | `/api/nav/sessions/:sessionCode/reroute` | Session Owner | NO | NO | `NOT_RUNTIME_TESTED` |
| 109 | `POST` | `/api/nav/sessions/:sessionCode/replay-step` | Session Owner | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 110 | `POST` | `/api/nav/sessions/:sessionCode/end` | Session Owner | NO | NO | `NOT_RUNTIME_TESTED` |
| 111 | `POST` | `/api/v9/roadaudit/assessments/:segmentId` | Reviewer/Engineer (JWT in prod) | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 112 | `POST` | `/api/v9/roadaudit/assessments/:id/review` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 113 | `GET` | `/api/v9/speedguard/heatmap/:corridorId` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 114 | `GET` | `/api/v9/signaudit/conflicts/:segmentId` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 115 | `GET` | `/api/v9/signaudit/validation` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 116 | `GET` | `/api/v9/nightsight/day-night-compare/:segmentId` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 117 | `GET` | `/api/v10/self-learning/interventions` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 118 | `POST` | `/api/v10/self-learning/interventions` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 119 | `GET` | `/api/v10/self-learning/interventions/:id` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 120 | `PATCH` | `/api/v10/self-learning/interventions/:id/status` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 121 | `POST` | `/api/v10/self-learning/interventions/:id/outcomes` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 122 | `GET` | `/api/v10/self-learning/knowledge-base` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 123 | `GET` | `/api/v10/self-learning/similar-roads/:segmentId` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 124 | `GET` | `/api/v10/self-learning/drift` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 125 | `GET` | `/api/v10/self-learning/adaptive-candidates` | Public | NO | YES | `INTEGRATION_VERIFIED` |
| 126 | `POST` | `/api/v10/self-learning/adaptive-candidates/propose` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 127 | `POST` | `/api/v10/self-learning/adaptive-candidates/:id/review` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 128 | `POST` | `/api/v10/self-learning/adaptive-candidates/:id/rollback` | Reviewer/Engineer (JWT in prod) | NO | YES | `INTEGRATION_VERIFIED` |
| 129 | `GET` | `/api/v10/validation/comprehensive` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
| 130 | `GET` | `/api/v10/field/templates/:type.csv` | Public | YES | YES | `LIVE_AND_INTEGRATION_VERIFIED` |
