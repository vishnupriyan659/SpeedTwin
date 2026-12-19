# Frontend–Backend Contract Audit (`docs/backend-audit/FRONTEND_BACKEND_CONTRACTS.md`)

**Inspection Mode:** Strict read-only inspection of `client/src/` (zero frontend files modified in Phase 0).  
**API Base:** `client/src/api/client.js` (`VITE_API_URL || '/api'`, Vite dev proxy -> `http://localhost:5000`).

| Frontend Page / Workspace | Required Backend APIs | Exists & Called? | Contract Compatibility | Real vs Simulated Data | Integration Notes |
| :--- | :--- | :---: | :---: | :--- | :--- |
| Rural Command Centre (`RuralCommandCentrePage.jsx`) | `/api/v9/command-centre`, `/api/v9/rural-pilot/network`, `/api/v9/segments/:id/unified` | Yes | Compatible | Real cached OSM + live Open-Meteo + TomTom audit | Fully wired |
| Speed Intelligence (`SpeedIntelligencePage.jsx`) | `/api/v9/speed/*`, `/api/v10/speed/transitions/:id`, `/api/v10/pilot/examples`, `/api/v10/field/*` | Yes | Compatible | Real OSM + TomTom + consented field workspace | Fully wired |
| RoadAudit (`RoadAuditPage.jsx`) | `/api/v9/roadaudit/*` | Yes | Compatible | Real OSM geometry + hypothetical design simulator | Fully wired |
| SpeedGuard (`SpeedGuardPage.jsx`) | `/api/v9/speedguard/*` | Yes | Compatible | Real checkpoint kinematics + ODbL IndexedDB pack | Synthetic demo replay clearly labelled |
| SignAudit AI (`SignAuditPage.jsx`) | `/api/v9/signaudit/*` | Yes | Compatible | Real TF.js COCO-SSD + OCR + human gate | Isolated sample demo (`isSampleDemo: true`) |
| NightSight (`NightSightPage.jsx`) | `/api/v9/nightsight/*` | Yes | Compatible | Live NOAA solar + live Open-Meteo + IRC:73 SSD | Fully wired |
| Verification Queue (`VerificationPage.jsx`) | `/api/verification/*` | Yes | Compatible | Real VoI tasks + 7-step corridor recalculation | Fully wired |
| Scenarios & Budget (`ScenariosBudgetPage.jsx`) | `/api/interventions`, `/api/scenarios/*`, `/api/budget/*` | Yes | Compatible | Real segments + India pack cost/benefit priors | Hypothetical disclaimer shown |
| Datasets & Crashes (`DatasetsPage.jsx`) | `/api/datasets/*`, `/api/v9/crashes/*` | Yes | Compatible | Real provenance ledger + crash importer | Fully wired |
| Scientific Validation (`ValidationPage.jsx`) | `/api/validation/*`, `/api/v10/validation/speed`, `/api/v10/predictions` | Yes | Compatible | Live software checks + `NOT_EVALUATED` field status | Fully wired |
| Reports & Audit (`ReportsAuditPage.jsx`) | `/api/corridors/:id/export/*`, `/api/audit` | Yes | Compatible | Real PDFKit/CSV/GeoJSON exports + MongoDB audit logs | Fully wired |
| Live Drive Mode (`LiveDrivePage.jsx`) | `/api/live/*`, `/api/v9/speedguard/alert-check`, `/api/v9/nightsight/context` | Yes | Compatible | Real browser GPS + bannered Synthetic Replay | **Note:** Socket.IO (`live:update`) is NOT consumed by frontend; uses HTTP POST |
| Dynamic Explorer (`DynamicExplorerPage.jsx`) | `/api/live/nearby-roads`, `/api/live/assess-road`, `/api/live/custom-corridor` | Yes | Compatible | Live/cached OSM + frontend Nominatim search | Local radius stitching only |
| Chennai Urban Demo (`ChennaiCityPage.jsx`) | `/api/chennai/*` | Yes | Compatible | Real OSM (8 hubs) + live TomTom Flow/Incidents/Tiles | `LIVE_SIGNAL_STATUS_UNAVAILABLE` honest |
| Settings (`SettingsPage.jsx`) | `/api/settings` | Yes | Compatible | Persisted `ModelConfiguration` + India pack | Fully wired |

> **Workspace Note:** All 16 pages present in `client/src/pages/` correspond to the V9/V10 Phase 1 design. No separate redesigned navigation frontend exists in this workspace.
