# SpeedTwin V11 — Phase 4 Offline Storage, Freshness & Privacy Policy

**IndexedDB Database:** `speedtwin_v11_offline_db` (Schema Version `1`)  
**Policy Version:** `speedtwin-v11-freshness-1.0.0`

## 1. Structured IndexedDB Stores (9 Logical Stores)

| Object Store | Key Path | Indexes | Purpose |
|---|---|---|---|
| `OfflineJourneyPackages` | `packageId` | `byRouteId`, `byOwner` | Complete verified offline route package payload |
| `OfflineRoadSegments` | `segmentRecordKey` | `byPackageId` | Ordered road segments for local map matching & speed context |
| `OfflineHazards` | `hazardRecordKey` | `byPackageId` | Permitted saved hazards (schools, villages, curves, junctions, crossings, bus stops) |
| `OfflineGuidanceTemplates` | `packageId` | — | Bilingual English (`en-IN`) & Tamil (`ta-IN`) templates |
| `OfflineFieldObservations` | `clientObservationId` | `byOwner`, `bySyncStatus` | Consent-gated offline field inspections scoped strictly by `ownerUserId` |
| `PendingSynchronisation` | `clientObservationId` | `byOwner` | Active upload queue for `PENDING_SYNC` / `SYNC_FAILED` items |
| `OfflinePreferences` | `key` | — | User language, mute, and non-sensitive offline UI preferences |
| `PackageMetadata` | `packageId` | `byOwner`, `byExpiresAt` | Fast listing of saved packages, byte sizes, download state, SHA-256 checksum & expiry |
| `SyncHistory` | `syncRunId` | `byOwner` | Local audit history of synchronisation runs (`SUCCESS`, `PARTIAL`, `FAILED`, `AUTH_EXPIRED`) |

## 2. Source-Specific Freshness & Expiry Policy (8 Data Categories)

| Category | Offline Permitted | Recommended Refresh | Hard Suppression | Stale / Offline Behavior |
|---|---|---|---|---|
| `STATIC_GEOMETRY` | Yes | 30 days (`720 h`) | None | `LABEL_STALE_AND_OFFER_REFRESH` (safe to finish active journey) |
| `MAPPED_INFRASTRUCTURE` | Yes | 14 days (`336 h`) | 60 days (`1440 h`) | `LABEL_STALE_AND_OFFER_REFRESH` |
| `VERIFIED_REGULATORY_DATA` | Yes | 7 days (`168 h`) | 30 days (`720 h`) | `LABEL_STALE_ADVISORY_ONLY` |
| `HISTORICAL_TRAFFIC` | Yes | 30 days (`720 h`) | 90 days (`2160 h`) | `HISTORICAL_CONTEXT_ONLY` (never labelled live) |
| `LIVE_TRAFFIC` | **No** | 3 min (`0.05 h`) | 15 min (`0.25 h`) | `SUPPRESS_MARK_UNAVAILABLE` offline |
| `WEATHER` | Short TTL | 1 hour | 3 hours | `SUPPRESS_MARK_UNAVAILABLE` after 3 h offline |
| `INCIDENT` | **No** | 15 min (`0.25 h`) | 30 min (`0.5 h`) | `SUPPRESS_MARK_UNAVAILABLE` offline |
| `USER_OBSERVATION` | Yes | 7 days (`168 h`) | None | Retained locally until confirmed server sync or explicit user deletion |

## 3. Integrity, Quota, Eviction & Privacy Guarantees
- **Atomic Integrity Commit:** `saveVerifiedOfflinePackage()` verifies the package's SHA-256 checksum via Web Crypto (`crypto.subtle.digest('SHA-256', ...)`) BEFORE opening a single multi-store readwrite transaction. Incomplete or tampered downloads are rejected and never marked `READY`.
- **Quota & Private Browsing Honesty:** Calls `navigator.storage.estimate()` and `navigator.storage.persisted()` when supported. Refuses download with a clear error when available storage is insufficient, warns when storage is best-effort/evictable, and degrades gracefully if IndexedDB is blocked in private mode.
- **Active Journey Protection:** `removeSavedJourneyPackage()` refuses deletion of the currently active guiding package, and expired packages never auto-delete mid-journey.
- **Zero Credential Persistence:** Passwords and JWT tokens are NEVER written to IndexedDB or offline packages (`Authorization` tokens stay strictly in-memory via `useAppStore`).
- **Consent-First Telemetry:** Raw GPS journey history is NOT persisted by default; capturing an offline field observation requires explicit opt-in consent (`consentGranted === true`).
