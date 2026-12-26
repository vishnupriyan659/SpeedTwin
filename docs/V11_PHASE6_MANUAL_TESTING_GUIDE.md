# SpeedTwin V11 — Phase 6: Manual Verification & QA Testing Guide

## 1. Prerequisites & Local Startup

1. Ensure Node.js $\ge 20.0.0$ is installed.
2. Start the full MERN stack locally (or use isolated embedded MongoDB via `FORCE_MEMORY_DB=true`):
   ```powershell
   npm.cmd run dev
   ```
   - Backend API: `http://localhost:5000` (`GET /api/health` $\rightarrow$ `registeredEndpointsCount: 215`)
   - Frontend UI: `http://localhost:3000`
   - Isolated Phase 6 Research Workspace: `http://localhost:3000/intervention-learning`

---

## 2. Step-by-Step Interactive Verification Checklist

### Test 1 — Baseline Empirical Honesty Verification
1. Open `http://localhost:3000/intervention-learning`.
2. Inspect the top **Empirical Honesty Status Bar**:
   - Confirm `Real Implemented Interventions = 0`, `Independently Evaluated (Real) = 0`, `Approved Learning Outcomes = 0`, and `Active Production Model = speedtwin-v11.6.0-baseline`.
3. Inspect the **Context-Aware Evidence-Informed Intervention Ranking** table for any NH-332 or SH-58 segment:
   - Confirm `Orig. Rank === Adj. Rank` and every row displays:
     *"No independently verified local effectiveness evidence is currently available. This recommendation is based on engineering screening and requires professional review."*

### Test 2 — Closed-Loop Lifecycle, Self-Approval Block & SHA-256 Baseline Freeze
1. Keep **Active Governance Role** set to `Engineer A — Proposal Creator (engineer)`.
2. Click **Create Intervention Proposal** $\rightarrow$ verify status becomes `INTERVENTION_RECOMMENDED`.
3. Click **1. Submit Engineering Review** $\rightarrow$ status transitions to `UNDER_ENGINEERING_REVIEW`.
4. While still set to `Engineer A`, click **2. Approve (Independent Reviewer)** $\rightarrow$ verify a red security banner appears:
   **`SELF_APPROVAL_PROHIBITED: The creator cannot self-approve transition to "APPROVED"`** (`HTTP 403`).
5. Switch **Active Governance Role** to `Reviewer B — Independent Safety Auditor (admin)` and click **2. Approve** $\rightarrow$ status transitions to `APPROVED`.
6. Click **3. Freeze SHA-256 Baseline** $\rightarrow$ status transitions to `BASELINE_FROZEN` and displays the 64-hex SHA-256 checksum (`v1`).
7. Complete steps **4. Start Implementation** $\rightarrow$ **5. Mark Implemented** $\rightarrow$ **6. Verify Physical Implementation** $\rightarrow$ **7. Record Post-Monitoring & Evaluate DiD**:
   - Confirm status reaches `EFFECTIVENESS_EVALUATED`, displays `METHOD_C_DIFFERENCE_IN_DIFFERENCES`, 95% confidence interval, matched untreated control segment code, Recharts Pre-vs-Post bar chart, and `ELIGIBLE_FOR_SHADOW_LEARNING`.

### Test 3 — Read-Only Viewer RBAC Enforcement
1. Switch **Active Governance Role** to `Public Read-Only Viewer (viewer — write blocked)`.
2. Click **Create Intervention Proposal** $\rightarrow$ verify HTTP `403` error banner (`Read-only viewer role is not authorised to modify engineering evidence or configuration`).

### Test 4 — 3-Scenario Isolated Hackathon Demonstration
1. Click **Tab 2: 3-Scenario Hackathon Demo (Isolated)**.
2. Verify the prominent amber warning banner:
   **`SIMULATED RESEARCH DEMONSTRATION — NOT REAL-WORLD INTERVENTION EVIDENCE`**.
3. Verify all three scenarios execute live:
   - **Scenario A (Beneficial):** Negative DiD speed delta, `ELIGIBLE_FOR_SHADOW_LEARNING` in shadow preview, `Production Promotion Blocked: YES`.
   - **Scenario B (Insufficient, $n=8$, 7 days):** `INSUFFICIENT_EVIDENCE`.
   - **Scenario C (Adverse + Nearby Roadworks):** Positive speed delta (`ADVERSE_OUTCOME`), `REQUIRES_REVIEW`, and demoted in shadow ranking preview.

### Test 5 — 5-Strategy Budget, What-If Simulator, Governance & Anonymised Export
1. Open **Tab 3**: Toggle budgets (`₹50,000`, `₹1,00,000`, `₹5,00,000`, `₹10,00,000`) and verify the Recharts grouped bar chart updates Expected vs Conservative Lower-CI indices; click **Simulate Selected Bundle** and confirm `HYPOTHETICAL_SCENARIO` classification.
2. Open **Tab 4**: Inspect candidate model shadow evaluation, promotion/rollback buttons, 6-state Drift Monitor (`automaticWeightUpdateExecuted: FALSE`), and Top-15 Active Field Inspection Queue.
3. Open **Tab 5**: Click **Run Experiments A–L** and **Export Anonymised JSON / CSV**; open the downloaded file and confirm zero personal names or emails appear.
