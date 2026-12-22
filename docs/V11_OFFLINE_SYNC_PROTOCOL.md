# SpeedTwin V11 — Phase 4 Secure Offline Synchronisation Protocol

**Protocol Version:** `speedtwin-v11-offline-sync-1.0`  
**Endpoint:** `POST /api/v11/offline/sync/observations`

## 1. Observation Sync Lifecycle States
- `PENDING_SYNC` — Saved locally in IndexedDB awaiting connectivity.
- `SYNCING` — Upload batch currently in flight (deduplicated against concurrent triggers).
- `SYNCED` — Accepted by backend (`PENDING_REVIEW` on server) or idempotently matched an existing `clientObservationId`.
- `SYNC_FAILED` — Failed due to network drop, `401 AUTH_EXPIRED`, missing consent, or ownership error; retained locally for safe retry.
- `REQUIRES_REVIEW` — Uploaded and awaiting human safety engineer verification.
- `CONFLICT_DETECTED` — Uploaded observation disagreed with an existing reviewer-approved `VERIFIED` record; original verified record preserved intact and incoming observation stored separately as `ADJUDICATION_REQUIRED`.

## 2. Security, Idempotency & Scientific Integrity Guarantees
1. **User Ownership Verification:** Every queued observation carries `ownerUserId`. Both IndexedDB queries (`byOwner` index) and the server sync controller reject cross-user mismatches (`OWNER_MISMATCH_CROSS_USER_BLOCKED`), ensuring logout or account switching never uploads one user's records under another account.
2. **Expired Authentication Safety (`HTTP 401 AUTH_EXPIRED`):** If a Bearer JWT expires while the user was offline, the server returns `401` with `code: "AUTH_EXPIRED"`. The browser client marks items `SYNC_FAILED`, records `AUTH_EXPIRED` in `SyncHistory`, preserves every queued observation in IndexedDB without data loss, and prompts re-sign-in before retry.
3. **Idempotent Deduplication:** Every item has a client-generated `clientObservationId`. Retrying an interrupted or duplicate batch checks `structuredPayload.clientObservationId` and SHA-256 `dedupeHash`, returning `idempotentDuplicate: true` with `0` duplicate database rows created.
4. **Reviewer-Approved Conflict Protection:** Before persisting, the server checks for an existing `VERIFIED` record on the same `stableSegmentCode + observationType` with a different measurement value. When found, the reviewer-approved record is **never overwritten**; the new observation is stored separately with `verificationStatus: "ADJUDICATION_REQUIRED"` and `syncStatus: "CONFLICT_DETECTED"`.
5. **Simulation Isolation:** Demo/synthetic observations (`isSimulatedDemo: true` or `isSyntheticExample: true`) are strictly stored as `evidenceCategory: "DEMONSTRATION_FIXTURE"` with `isEmpiricalEligible: false` and can never contaminate empirical validation metrics.
6. **Foreground vs Background Sync Disclosure:** SpeedTwin triggers automatic foreground synchronisation when connectivity returns (`online` event + verified `/api/health`) and supports explicit manual retry. Because Background Sync API (`SyncManager`) is not uniformly supported across iOS Safari and all mobile WebViews, SpeedTwin does **not** claim guaranteed background execution while the browser is closed.
