# SpeedTwin V11 — Phase 6: 5-Domain PS1 Rural Road Safety Intervention Knowledge Library

## 1. Overview & Cost / Effectiveness Honesty Policy

The Phase 6 Intervention Knowledge Library (`PHASE6_INTERVENTION_LIBRARY` in `server/src/services/v11/phase6/interventionLibraryAndLifecycleService.js`, exposed via `GET /api/v11/digital-twin/library`) structures **19 rural road and highway countermeasures** across all **five Track 1 (PS1) domains**:

1. **Speed Management** (`SPEED_MANAGEMENT` — 5 treatments)
2. **Road Design & Infrastructure** (`ROAD_DESIGN` — 5 treatments)
3. **Low-Cost Enforcement** (`LOW_COST_ENFORCEMENT` — 3 treatments)
4. **Road Signage & Maintenance** (`SIGNAGE` — 3 treatments)
5. **Night Visibility & Stopping Sight Distance** (`NIGHT_VISIBILITY` — 3 treatments)

> [!IMPORTANT]
> **Strict Scientific & Cost Honesty Rules:**
> 1. **Zero Fabricated Crash Modification Factors (CMFs):** No unverified numerical crash or fatality reduction percentage is stored in the library. Initial evidence status is explicitly tagged `ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET` (or `SIMULATED_BENCHMARK_ONLY_REQUIRES_FIELD_TRIAL` for software-only advance alerts).
> 2. **Explicit Cost Provenance:** Every default `estimatedCostINR` carries `estimatedCostSource: 'HYPOTHETICAL_DEMO'` until replaced by an authority `SOURCED_SCHEDULE_OF_RATES` or `USER_SUPPLIED` DPR estimate.
> 3. **Statutory Engineering Authority:** Physical civil, speed-limit, and signage modifications explicitly set `requiresQualifiedEngineeringReview: true` and cite applicable Indian Roads Congress (IRC), WHO, and FHWA standards.

---

## 2. Complete Catalogue of Structured Interventions

### Domain A — Speed Management (`SPEED_MANAGEMENT`)

| ID | Treatment Name | Target Hazards | Measurable Indicators | Demo Cost (INR) | Primary References |
|---|---|---|---|---:|---|
| `P6_SPD_TRANSITION_ZONE` | Rural Speed Transition Zone (Step-Down Corridor) | Village entrance, Settlement approach, Speed transition | `meanOperatingSpeedKmh`, `p85OperatingSpeedKmh`, `verifiedSpeedCompliancePct` | ₹3,50,000 | IRC:99-2018; WHO Managing Speed (2017) |
| `P6_SPD_VILLAGE_GATEWAY` | Village Entrance Gateway & Transverse Bar Markings | Village entrance, Residential area, Pedestrian crossing | `meanOperatingSpeedKmh`, `p85OperatingSpeedKmh`, `speedVariance` | ₹4,20,000 | IRC:99-2018 Sec. 5; FHWA Rural Speed Management |
| `P6_SPD_SCHOOL_ZONE_PACKAGE` | School Approach Speed Management Package | School proximity, School crossing | `meanOperatingSpeedKmh`, `p85OperatingSpeedKmh`, `verifiedSpeedCompliancePct` | ₹3,80,000 | IRC:67-2022; IRC:99-2018; WHO Safe School Zones |
| `P6_SPD_FEEDBACK_SIGN` | Solar Driver Speed Feedback Sign (DSFS) | Village entrance, School, Sharp curve, Speed transition, Major junction | `meanOperatingSpeedKmh`, `p85OperatingSpeedKmh`, `verifiedSpeedCompliancePct` | ₹2,60,000 | FHWA Speed Feedback Sign Evaluations |
| `P6_SPD_CONTEXT_GUIDANCE` | Digital Twin Context-Sensitive Driver Advance Warnings | School, Village, Sharp curve, Major junction | `meanOperatingSpeedKmh`, `warningLeadTimeSec` | ₹25,000 | IRC:73-1980; AASHTO Green Book (2018) |

### Domain B — Road Design (`ROAD_DESIGN`)

| ID | Treatment Name | Target Hazards | Measurable Indicators | Demo Cost (INR) | Primary References |
|---|---|---|---|---:|---|
| `P6_DES_CURVE_DELINEATION` | Horizontal Curve Delineation & Super-Elevation Audit | Sharp curve candidate | `meanOperatingSpeedKmh`, `p85OperatingSpeedKmh`, `measuredSightDistanceM` | ₹2,20,000 | IRC:73-1980; IRC:67-2022; IRC:SP:88 |
| `P6_DES_SHOULDER_IMPROVEMENT` | Paved Shoulder Sealing & Edge Drop-Off Correction | Narrow road, Sharp curve, Village entrance | `verifiedDeficiencyCorrectionPct`, `meanOperatingSpeedKmh` | ₹12,00,000 | IRC:73-1980; IRC:SP:84/87 |
| `P6_DES_JUNCTION_CHANNELISATION` | Rural Junction Channelisation & Minor-Road Stop Control | Major junction, Roundabout | `meanOperatingSpeedKmh`, `measuredSightDistanceM` | ₹6,50,000 | IRC:SP:41 (At-Grade Intersections) |
| `P6_DES_PEDESTRIAN_REFUGE` | Raised Pedestrian Refuge Island & Marked Crossing | Pedestrian crossing, School crossing, Bus stop | `meanOperatingSpeedKmh`, `verifiedSpeedCompliancePct` | ₹4,80,000 | IRC:103-2022 (Pedestrian Facilities) |
| `P6_DES_SIGHT_DISTANCE_CLEARANCE` | Sight-Triangle Vegetation & Encroachment Clearance | Sharp curve, Major junction, Pedestrian crossing | `measuredSightDistanceM` | ₹75,000 | IRC:73-1980 Sight Distance |

### Domain C — Low-Cost Enforcement (`LOW_COST_ENFORCEMENT`)

| ID | Treatment Name | Target Hazards | Measurable Indicators | Demo Cost (INR) | Primary References |
|---|---|---|---|---:|---|
| `P6_ENF_TARGETED_PATROL` | Evidence-Driven High-Risk Time-Window Patrol Scheduling | Village entrance, School proximity, Major junction | `verifiedSpeedCompliancePct`, `meanOperatingSpeedKmh` | ₹90,000 | WHO Speed Management Manual — Enforcement |
| `P6_ENF_VIRTUAL_CHECKPOINT` | Aggregated Virtual SpeedGuard Checkpoint Monitoring | Speed transition, Village entrance | `verifiedSpeedCompliancePct`, `p85OperatingSpeedKmh` | ₹45,000 | SpeedTwin V11 SpeedGuard Privacy Spec (`k>=3`) |
| `P6_ENF_COMMUNITY_FEEDBACK` | School/Village Speed Awareness & Feedback Campaign | School proximity, Village entrance | `verifiedSpeedCompliancePct`, `meanOperatingSpeedKmh` | ₹60,000 | WHO Global Plan for Decade of Action |

### Domain D — Road Signage (`SIGNAGE`)

| ID | Treatment Name | Target Hazards | Measurable Indicators | Demo Cost (INR) | Primary References |
|---|---|---|---|---:|---|
| `P6_SGN_MISSING_SIGN_INSTALL` | Missing IRC:67 Warning & Speed-Limit Sign Installation | School, Junction, Crossing, Sharp curve | `signCorrectionRatePct`, `meanOperatingSpeedKmh` | ₹85,000 | IRC:67-2022 (Code of Practice for Road Signs) |
| `P6_SGN_REFLECTIVE_CHEVRONS` | High-Retroreflectivity Curve Chevron Board Series | Sharp curve candidate | `signCorrectionRatePct`, `meanOperatingSpeedKmh` | ₹1,40,000 | IRC:67-2022; FHWA Curve Delineation |
| `P6_SGN_VEGETATION_CLEANUP` | Signage Maintenance, Cleaning & Foliage Clearance | School, Junction, Sharp curve, Village entrance | `signCorrectionRatePct` | ₹35,000 | IRC:67-2022 Maintenance Guidelines |

### Domain E — Night Visibility (`NIGHT_VISIBILITY`)

| ID | Treatment Name | Target Hazards | Measurable Indicators | Demo Cost (INR) | Primary References |
|---|---|---|---|---:|---|
| `P6_NGT_SOLAR_ROAD_STUDS` | Bi-Directional Reflective / Solar Road Studs (Cat Eyes) | Sharp curve, Village entrance, Bridge, Narrow road | `lightingAvailabilityPct`, `meanOperatingSpeedKmh` | ₹1,65,000 | IRC:35-2015 (Road Markings) |
| `P6_NGT_RETROREFLECTIVE_MARKINGS` | Glass-Bead Thermoplastic Edge & Centre Line Markings | Sharp curve, Pedestrian crossing, Village entrance | `lightingAvailabilityPct`, `signCorrectionRatePct` | ₹1,90,000 | IRC:35-2015 |
| `P6_NGT_TARGETED_JUNCTION_LIGHTING` | Targeted LED Solar Junction & Pedestrian Crossing Lighting | Major junction, Pedestrian crossing, Bus stop, School crossing | `lightingAvailabilityPct`, `measuredSightDistanceM`, `meanOperatingSpeedKmh` | ₹5,20,000 | IRC:SP:73/84; FHWA Nighttime Visibility |

---

## 3. Contraindications & Non-Punitive Privacy Guarantees

- **No Unverified Legal Speed Enforcement:** `P6_ENF_TARGETED_PATROL`, `P6_ENF_VIRTUAL_CHECKPOINT`, and `P6_SPD_FEEDBACK_SIGN` explicitly prohibit deployment where the statutory posted speed limit is unverified (`postedSpeedKmh == null`).
- **Privacy by Design:** Virtual checkpoints operate strictly on anonymised, `k >= 3` aggregated vehicle passage counts; SpeedTwin never captures licence plates, never identifies individual drivers, and never issues automated traffic fines.
