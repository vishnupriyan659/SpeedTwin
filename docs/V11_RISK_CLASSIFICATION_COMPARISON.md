# SpeedTwin V11 — Phase 0.6 Risk Classification Consistency Comparison

**Audit Date:** 2026-12-21  
**Audit Tool:** `scripts/auditRiskClassification.mjs` (strictly read-only, zero credentials exposed)  
**Git Commit Audited:** `251702d` (Phase 0.5 checkpoint)  
**Algorithm Version:** `v7.0.0` (`countryPackVersion: 7.0.0`, `monteCarloIterations: 1000`, `randomSeed: 42`)

---

## 1. Summary Comparison Matrix (Four Observed States)

| Environment / Source | NH-332 (76 segs) `PR / VF / M / CA` | SH-58 (106 segs) `PR / VF / M / CA` | Confirmed Tasks (NH-332 / SH-58) | Reproducible Input / Output SHA-256 (NH-332 \| SH-58) |
|---|---|---|---|---|
| **1. MongoDB Atlas (`external_mongodb`, DB `test`, read-only audit)** | **`0 / 3 / 73 / 0`** | **`0 / 103 / 3 / 0`** | `3 / 0` | NH-332: `02dad70d…` / `64b40da4…` \| SH-58: `04a26715…` / `1eae2d6b…` |
| **2. Fresh Isolated Seed (`in_memory_mongodb`, `seedDemoCorridors.mjs`)** | **`0 / 2 / 74 / 0`** | **`0 / 103 / 3 / 0`** | `0 / 0` | NH-332: `249a48b8…` / `36472542…` \| SH-58: `04a26715…` / `1eae2d6b…` |
| **3. Teammate Reported (Embedded MongoDB — unconfirmed locally)** | `0 / 2 / 74 / 0` | `0 / 103 / 3 / 0` | *Unconfirmed (teammate DB not accessible)* | *Teammate should run `auditRiskClassification.mjs` to confirm fingerprints* |
| **4. Earlier Demonstration Figures (`previewDataAdapter.js` static fixtures)** | `3 / 11 / 60 / 2` | `7 / 9 / 87 / 3` | N/A (hardcoded preview JS) | Hardcoded in `new-frontend/src/adapters/previewDataAdapter.js` L397–448 |
| *(Reference)* Local Stale Embedded DB (`%TEMP%\speedtwin-mongodb-data`, last analysed `2026-12-15`) | `0 / 3 / 73 / 0` | `0 / 0 / 106 / 0` | `4 / 0` | Analysed prior to commit `594edd6` completeness gate update |

*(Legend: `PR` = `PRIORITY_REVIEW`, `VF` = `VERIFY_FIRST`, `M` = `MONITOR`, `CA` = `CANNOT_ASSESS` / Unassessed)*

---

## 2. Exact Root-Cause Forensic Explanation

### A. Why Earlier Demonstration Figures (`3/11/60/2` and `7/9/87/3`) Differ Completely
Those earlier figures were **never produced by the Express backend or MongoDB risk engine**. They are hardcoded static UI preview assignments inside `new-frontend/src/adapters/previewDataAdapter.js` (lines 397–448), rendered when `VITE_SPEEDTWIN_API_BASE_URL` is unset (such as on `https://speed-twin.vercel.app/`):
- **NH-332 hardcoded preview rules:** `PRIORITY_REVIEW` on segments `{17, 18, 67}` (3); `VERIFY_FIRST` on `{14, 16, 19, 40..44, 59, 65, 66}` (11); `CANNOT_ASSESS` on `{31, 54}` (2); remaining `MONITOR` (60).
- **SH-58 hardcoded preview rules:** `PRIORITY_REVIEW` on `{23..25, 93..96}` (7); `VERIFY_FIRST` on `{41, 42, 56..60, 76, 77}` (9); `CANNOT_ASSESS` on `{15, 49, 83}` (3); remaining `MONITOR` (87).

These preview numbers are **NOT ground truth** and must never be treated as a target for threshold tuning.

### B. Why Backend SH-58 Classifies 103 Segments as `VERIFY_FIRST` and 3 as `MONITOR` (Identical on Atlas & Fresh Seed)
- **Bit-for-bit match:** Atlas SH-58 and Fresh Seed SH-58 share the exact same `inputAttributesSha256` (`04a26715490bf1d2d8639f68`) and `outputClassificationsSha256` (`1eae2d6bcd8ca26d87b5c0df`).
- **Missing OSM attributes:** On all `106` SH-58 segments, `postedSpeedKmh`, `operatingSpeedKmh`, `pavedShoulder`, `pedestrianSeparation`, and `crossingFacility` are `MISSING`/`UNKNOWN`. On `103` of those `106` segments, `medianAvailable` is also `UNKNOWN`, resulting in an evidence completeness score of **`0.33`** — strictly below `minCompletenessForDecision = 0.42`.
- **Epistemic integrity rule working as designed:** `classifySelectiveDecision()` in `server/src/services/risk/dualRiskService.js` refuses to clear segments with completeness `< 0.42` as `MONITOR`, routing all **103** low-completeness segments to `VERIFY_FIRST` (with `ROBUSTNESS_CONTESTED`).
- The remaining **3** segments have an OSM dual-carriageway/median observation (`medianAvailable: YES`), raising completeness to **`0.43 >= 0.42`**; because their Tier-0 partial contextual score is `<= 33` (`< verifyFirstScoreMin = 40`), they classify as `MONITOR`.

### C. Why NH-332 Shows `0 / 3 / 73 / 0` on Atlas vs `0 / 2 / 74 / 0` on Fresh Seed (and `0` `PRIORITY_REVIEW` on Both)
- **Why `PRIORITY_REVIEW = 0` at Tier 0:** Both NH-332 and SH-58 have **0 observed operating speed records** (`operatingSpeedKmh: MISSING` on all 182 segments, `scoreType = PARTIAL_CONTEXTUAL_SCORE`). Without operating-speed mismatch evidence, NH-332 partial contextual scores peak at `51.2` (below `priorityReviewScoreMin = 58`).
- **Why NH-332 has `0` segments below `0.42` completeness:** Unlike SH-58, all `76` NH-332 segments carry an OSM `maxspeed` tag (`postedSpeedKmh: OBSERVED`), lifting minimum completeness to **`0.43 >= 0.42`**.
- **Why Atlas NH-332 has `3` `VERIFY_FIRST` instead of `2`:** Read-only Atlas inspection shows **`3` previously confirmed `VerificationTask` records** on NH-332 (`pedestrianSeparation` confirmed on 2 segments, `medianAvailable: NO` on 1 segment), whereas a fresh seed starts with `0` confirmed tasks. Confirming `pedestrianSeparation = CONFIRMED_ABSENT` replaces the `+9` unknown penalty with the `+16` confirmed-absent VRU risk term, moving 1 additional segment across `verifyFirstScoreMin = 40` (`2 → 3`).

### D. Teammate Database Confirmation Status
Because the teammate's local embedded MongoDB instance is not directly accessible from this workstation, **direct confirmation on their machine remains UNCONFIRMED** until they execute the read-only export script below and compare `reproducibleFingerprints` against Section 1:

```powershell
node scripts/auditRiskClassification.mjs --out=risk-audit-teammate.json
```

### E. Decision on Thresholds
No logic error exists in `dualRiskService.js`. In strict accordance with scientific integrity rules, **classification thresholds were NOT modified** and **existing Atlas classifications were NOT overwritten**.
