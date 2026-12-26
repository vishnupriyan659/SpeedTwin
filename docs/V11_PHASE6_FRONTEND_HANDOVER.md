# SpeedTwin V11 — Phase 6: Teammate Frontend Integration & Handover Guide

## 1. Zero-Conflict Guarantee

To protect your independent frontend redesign (`graphite-lime-theme` / `frontend-redesign`):

- **Zero existing visual components were modified in Phase 6:**
  - `DashboardPage.jsx` — untouched
  - `DashboardNavigation.jsx` — untouched
  - `OpeningSequence.jsx` — untouched
  - `LiveDriveView.jsx` — untouched
  - `CorridorMap.jsx` — untouched
  - Existing CSS themes, typography, animations, and workspace layouts — untouched
- **Additive Files Only:**
  1. `new-frontend/src/intervention-learning/digitalTwinClient.ts` — Strongly typed API client for all 21 Phase 6 endpoints.
  2. `new-frontend/src/intervention-learning/InterventionLearningWorkspacePage.tsx` — Standalone self-contained Phase 6 Research Workspace with Recharts charts and 2-person governance controls.
  3. `new-frontend/src/App.tsx` — Single lazy `<Route path="/intervention-learning" ... />` entry.
  4. `new-frontend/src/services/apiContracts.ts` — Added `API_ENDPOINTS.digitalTwinPhase6` block.

---

## 2. Integrating Phase 6 into the Redesigned Main Dashboard

Whenever you are ready to wire Phase 6 capabilities into your redesigned Strategy / Digital Twin tabs, import functions directly from `new-frontend/src/intervention-learning/digitalTwinClient.ts`:

```ts
import {
  fetchPhase6Recommendations,
  fetchPhase6Library,
  fetchPhase6Interventions,
  createPhase6Intervention,
  freezePhase6Baseline,
  appendPhase6Monitoring,
  evaluatePhase6Intervention,
  comparePhase6Budget,
  simulatePhase6Scenario,
  fetchPhase6Models,
  fetchPhase6Drift,
  fetchPhase6InspectionPriorities,
  fetchPhase6HackathonDemo,
} from '../intervention-learning/digitalTwinClient';
```

---

## 3. Critical UI Compliance Rules When Integrating

1. **Display Both Original & Evidence-Adjusted Ranks:**
   `fetchPhase6Recommendations(segmentCode)` returns `originalRank`, `evidenceAdjustedRank`, `rankDelta`, `originalScore`, `evidenceAdjustedScore`, and `explanation`. Always render `explanation` verbatim so users know when a ranking is unlearned vs empirically backed.
2. **Cost Provenance Badge:**
   Always render `estimatedCostSource` (`HYPOTHETICAL_DEMO`, `SOURCED_SCHEDULE_OF_RATES`, or `USER_SUPPLIED`) next to `estimatedCostINR`.
3. **Permanent Simulation Banner on Demo Scenarios:**
   Whenever displaying `fetchPhase6HackathonDemo()`, display `demo.banner` (`SIMULATED RESEARCH DEMONSTRATION — NOT REAL-WORLD INTERVENTION EVIDENCE`) prominently in amber/warning styling so judges never confuse demonstration scenarios with physical highway deployments.
4. **Two-Person Governance Error Handling:**
   Surface HTTP `403` (`SELF_APPROVAL_PROHIBITED`, `SIMULATED_MODEL_PROMOTION_BLOCKED`), HTTP `400` (`INVALID_LIFECYCLE_TRANSITION`, `IMMUTABLE_BASELINE_GUARD`), and HTTP `409` (`CONCURRENCY_CONFLICT`, `BASELINE_INTEGRITY_VIOLATION`) messages directly in toast/alert banners so reviewers understand why an unsafe governance action was blocked.
