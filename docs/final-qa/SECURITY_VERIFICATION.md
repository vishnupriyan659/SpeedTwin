# SpeedTwin — Security & Database Verification Report

**Audit Date:** 2026-12-20  
**Scope:** Local application authentication, authorization, session isolation, input validation, rate limiting, credential hygiene, and database integrity.

## 1. Authentication & Authorization Verification

| Security Control | Tested Scenario | Expected Result | Observed Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Password Hashing** | `hashPassword()` / `verifyPassword()` (`crypto.scryptSync` + 16-byte random salt + `timingSafeEqual`) | Unique salt per password; wrong password rejected | Verified in `masterPhases0to9.test.js` | `PASS` |
| **Sensitive Response Fields** | Inspect `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` | `passwordHash` MUST NOT appear (`select: false`) | Verified `undefined` in `finalQaAuditRegressions.test.js` | `PASS` |
| **Self-Registration Privilege Escalation (`BUG-QA-01`)** | Public `POST /api/auth/register` requesting `role: "engineer"` or `role: "admin"` without admin Bearer token or bootstrap key | `403 Forbidden` | Fixed & verified `403` (`finalQaAuditRegressions.test.js`) | `PASS` |
| **Default Public Role** | Public `POST /api/auth/register` omitting `role` | `201 Created`, `user.role === "viewer"` | Verified (`finalQaAuditRegressions.test.js`) | `PASS` |
| **Viewer Write Blocking** | `viewer` Bearer JWT calling `POST /api/v10/self-learning/interventions` | `403 Forbidden` | Verified (`finalQaAuditRegressions.test.js`) | `PASS` |
| **Token Tampering & Expiry** | Modified JWT signature or `exp < now` on `GET /api/auth/me` | `401 Unauthorized` | Verified (`masterPhases0to9.test.js` & `finalQaAuditRegressions.test.js`) | `PASS` |
| **Production Header Spoofing** | `NODE_ENV=production`, `x-speedtwin-role: engineer` WITHOUT Bearer JWT | `401 Unauthorized` | Verified (`finalQaAuditRegressions.test.js`) | `PASS` |
| **Journey & Session Ownership** | Cross-session `POST /api/v10/field/sessions/:id/stop` and `GET/DELETE /api/live/journeys/:id` with mismatched `x-speedtwin-session` | `403` / `404` denied | Verified (`phase0AuditRegressions.test.js` & `journeyController.js`) | `PASS` |
| **Rate Limiting & Upload Bounds** | `apiRateLimiter` (`300 req/min`), CSV/JSON `MAX_UPLOAD_MB`, image `5 MB` MIME/ext filter | Configured in `server/src/middleware/security.js` | Verified in source & middleware stack | `PASS` |
| **Credential Hygiene** | Inspect Postman exports, docs, test logs, Git status | Zero `.env` secrets, API keys, or Atlas URIs committed | Verified (`.env` excluded by `.gitignore`) | `PASS` |

## 2. Database Integrity & Cloud Blocker Status

- **Schema & Index Integrity:** `RoadSegment` (`2dsphere` + compound `{corridorId, sequenceIndex}`), `NavigationRoute` (`2dsphere` + `routeId` unique), `InterventionTracker` (`trackerCode` unique), `EffectivenessKnowledgeBase` (`knowledgeKey` unique), `AdaptiveModelCandidate` (`candidateCode` unique), `ModelConfiguration` (now declares `calibrationVersion` + `adaptivePriors`), and `AuditLog` (required `eventType` + `summary` now persisted across all Phase 4 & 8 workflows).
- **Cloud Database Blocker (`BLOCKED_BY_EXTERNAL_DEPENDENCY`):**
  - Primary MongoDB Atlas cluster URI in `.env` fails server selection from the current workstation IP (`IP address not whitelisted in Atlas Network Access`).
  - **Honest Health Reporting (`BUG-QA-03`):** `GET /api/health` explicitly reports `database.mode: "embedded_mongodb_server"`, `database.cloudPrimaryConnected: false`, and `database.isFallbackDatabase: true`.
  - **Production Guardrail:** `server/src/config/database.js` strictly refuses embedded MongoDB fallback when `NODE_ENV=production`.
  - **Limitation:** Data written to `embedded_mongodb_server` does NOT persist across full server restarts until Atlas IP whitelisting (or local persistent `mongod`) is active.
