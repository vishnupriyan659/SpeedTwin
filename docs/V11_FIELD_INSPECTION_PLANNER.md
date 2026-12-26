# SpeedTwin V11 — Phase 2 Automated Field Inspection Prioritisation Planner

**Engine:** `server/src/services/v11/fieldInspectionPlannerService.js`  
**Endpoints:** `GET /api/v11/phase2/inspection-planner` (`?format=json|csv&budgetMinutes=240&maxSites=25`)  
**Evidence Category:** `MODELLED_INSPECTION_SIMULATION`

---

## 1. Objective & Epistemic Rule
Road safety agencies have limited inspection personnel, radar guns, laser distometers, and calibrated lux meters. This planner ranks all `182` segments across NH-332 and SH-58 to target the highest-value missing evidence gaps first while bundling nearby tasks within `500 m`.

**Critical Distinction:** High inspection priority reflects **missing high-impact evidence, uncertainty, and VRU exposure proxies** — NEVER confirmed crash risk.

---

## 2. Transparent Prioritisation Formula
Each segment's `inspectionPriorityScore` (0–100) combines four documented criteria:
- **Evidence Uncertainty (`34%`):** $(1 - \text{evidenceCompleteness}) \times 75 + \min(25, \text{MC Spread} \times 0.8)$
- **VRU Exposure Proxy (`30%`):** Mapped school zone (`+40`), hospital (`+25`), building count (`<=30`), bus stops (`<=20`), junction count (`+15`)
- **Screening Hazard Severity Proxy (`22%`):** $\max(\text{vruRisk}, \text{openHighwayRisk}, \text{safetyPriorityScore})$
- **Weighted Missing Evidence Gap Sum (`14%`):** Weighted sum of missing posted speed limit (`18`), operating speed (`16`), pedestrian separation (`20`), crossing (`14`), school gate audit (`18`), lighting (`12`), shoulder (`10`), median (`10`), tag conflict (`15`).

---

## 3. Modelled 4-Hour Shift Baseline Comparison (`EXP-07`, 240 Minutes, 30 km/h Transit)

| Strategy | Sites Covered | Evidence Gaps Targeted | High-VRU Sites Covered | Cumulative Priority Value | Est. Travel Distance (km) | Gaps Targeted / Hour |
|---|---:|---:|---:|---:|---:|---:|
| **Sequential First-in-List** (`NH332K-S001..S006`) | `6` | `18` | `0` | `167.6` | `0.49` | `4.98` |
| **Nearest-Neighbour Geographic** | `5` | `21` | `2` | `185.6` | `0.62` | `5.80` |
| **Pure / Clustered Evidence-Gap VoI** (`NH332K-S016, S015, S018, S031`) | `4` | **`24`** | **`3`** | **`224.1`** | `1.47` | **`6.24`** |

- **Key Result (Modelled Simulation):** Under a 4-hour rural shift, Evidence-Gap VoI targets **`+33.3%` more missing evidence gaps** (`24` vs `18`) and covers **`3` high-VRU school/settlement zones vs `0`** for sequential chainage inspection.
- **Limitation:** Transit speed (`30 km/h`) and per-task inspection minutes are planning assumptions; real field timing logs are needed to calibrate field productivity.
- **Reproduction Command:** `node scripts/runPhase2Experiments.mjs --experiment=EXP-07`
