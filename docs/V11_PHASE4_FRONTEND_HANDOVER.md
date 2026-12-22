# SpeedTwin V11 — Phase 4 Frontend Integration Handover Guide

**Audience:** Teammate developing the independent frontend redesign (`graphite-lime-theme` / `frontend-redesign`).  
**Design Guarantee:** Zero existing visual components, navbar styles, opening animations, themes, or MapLibre styles were modified in Phase 4. All offline code lives cleanly inside `new-frontend/src/offline/` and `new-frontend/public/`.

---

## 1. Drop-In Integration (3 Lines of Code)

Import everything from the public barrel `new-frontend/src/offline/index.ts`:

```tsx
import {
  OfflineRuralNavPanel,
  OfflineRouteCanvasFallback,
  connectivityManager,
  downloadOfflineJourneyPackage,
  getSavedPackagesWithFreshness,
} from '../offline';
```

### Option A — Embed the Full Panel Inside a Drawer/Modal in Live Drive
```tsx
<OfflineRuralNavPanel
  activeRouteId={activeBackendRouteId}
  onClose={() => setOfflineDrawerOpen(false)}
/>
```

### Option B — Link Directly to the Standalone Offline Route
A lazy-loaded route `/offline` is already registered in `new-frontend/src/App.tsx`:
```tsx
<Link to="/offline">Offline Rural Navigation</Link>
```

### Option C — Build Custom Styled Controls Using the Headless Services
1. **Connectivity Badge:** Subscribe via `connectivityManager.subscribe(setConn)` (`ONLINE | DEGRADED_CONNECTION | OFFLINE | RECONNECTING | BACKEND_UNAVAILABLE | PROVIDER_UNAVAILABLE | OFFLINE_PACKAGE_READY | OFFLINE_PACKAGE_EXPIRED`).
2. **Download Journey:** Call `downloadOfflineJourneyPackage({ corridorSlugOrCode: 'nh332-koliyanur-valavanur-tn', onProgress })` or `{ routeId }`.
3. **Load & Run Offline:** Call `openSavedJourneyPackage(packageId)` → pass GPS fixes to `matchOfflineGpsToPackage(fix, pkg, prevMatch)` → pass match to `evaluateOfflinePredictiveGuidance(match, pkg, lifecycle)` → optionally call `speakOfflineGuidance(...)`.
4. **Zero-Tile Map Fallback:** Render `<OfflineRouteCanvasFallback geometryCoordinates={pkg.geometry.coordinates} hazards={pkg.hazards} vehicleCoordinate={match?.snappedCoordinate} progressPct={match?.progressPct ?? 0} originLabel={pkg.origin.label} destinationLabel={pkg.destination.label} isOffRoute={match?.matchStatus === 'OFF_ROUTE'} />` whenever MapLibre tiles fail offline.
5. **Field Observation Queue & Sync:** Call `captureOfflineFieldObservation(...)` and `syncPendingOfflineObservations({ ownerUserId })`.

---

## 2. New Backend Offline API Endpoints (`API_ENDPOINTS.offline`)

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/v11/offline/packages/corridor/:corridorIdOrSlug` | Download ODbL 1.0 corridor offline pack (`?estimateOnly=true` for size pre-check). Accepts `nh332-koliyanur-valavanur-tn`, `sh58-chengalpattu-thirukazhukundram-tn`, `NH-332`, `SH-58`, or MongoDB `_id`. |
| `GET` | `/api/v11/offline/packages/route/:routeId/estimate` | Estimate download size & licence summary for a dynamically calculated route before downloading. |
| `GET` | `/api/nav/routes/:routeId/offline-pack` | Existing route offline pack endpoint, upgraded backward-compatibly with `schemaVersion: "SpeedTwin-V11-OfflinePack-2.0"`, SHA-256 `integrityChecksum`, `estimatedSizeBytes`, and bilingual templates. |
| `POST` | `/api/v11/offline/packages/verify` | Verify package SHA-256 checksum, schema, licence compliance, and expiry (`200 VERIFIED_READY` / `422 CORRUPTED`). |
| `GET` | `/api/v11/offline/licensing-matrix` | Machine-readable provider offline capability & expiry policy matrix. |
| `POST` | `/api/v11/offline/sync/observations` | Secure, idempotent, conflict-preserving offline observation sync (`200`, or `401 AUTH_EXPIRED`). |
| `GET` | `/api/v11/offline/benchmark` | Reproducible online-vs-offline parity & latency benchmark. |

---

## 3. Merge-Conflict Profile with Teammate Redesign
Only 4 existing frontend files received minimal additive edits:
- `new-frontend/index.html` (`+3` lines: `<meta name="theme-color">`, `<link rel="manifest">`, `<link rel="icon">`)
- `new-frontend/src/main.tsx` (`+3` lines: `registerSpeedTwinServiceWorker()`)
- `new-frontend/src/App.tsx` (`+17` lines: lazy `/offline` route)
- `new-frontend/src/services/apiContracts.ts` (`+10` lines: `API_ENDPOINTS.offline`)
- `new-frontend/vite.config.ts` (`+34` lines: writes `dist/sw-precache-manifest.json` on production build)

Zero visual components (`DashboardPage.jsx`, `LiveDriveView.jsx`, `CorridorMap.jsx`, `DashboardNavigation.jsx`, `index.css`) were touched.
