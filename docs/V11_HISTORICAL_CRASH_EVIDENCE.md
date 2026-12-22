# SpeedTwin V11 — Phase 2 Historical Crash Evidence & Contextual Intelligence Report

**Service:** `server/src/services/v11/phase2DomainDataService.js`  
**Endpoint:** `GET /api/v11/phase2/crashes/intelligence`  
**Audit Date:** 2026-12-21

---

## 1. Verified State-Level Contextual Evidence (`CONTEXTUAL_EVIDENCE_ONLY`)

Published by the **Ministry of Road Transport and Highways (MoRTH), Transport Research Wing** (*Road Accidents in India*, 2022 & 2023 editions; `https://morth.nic.in/road-accident-in-india`):

| Year | State | Total Road Accidents | National Rank (Accidents) | Total Fatalities | National Rank (Fatalities) | Notable Official Detail |
|---:|---|---:|---:|---:|---:|---|
| **2022** | Tamil Nadu | **64,105** | **1st** | **17,884** | **2nd** | **18,972** crashes on National Highways (highest among all Indian states) |
| **2023** | Tamil Nadu | **67,213** | **1st** | **18,347** | **2nd** | Overspeeding cited in **13,363** crashes and **3,932** fatalities in the state |

**Corridor Contextual Relevance:**
- **NH-332 (Villupuram–Puducherry corridor)** and **SH-58 (Chengalpattu–Kancheepuram–Thiruttani arterial)** are documented in MoRTH, TNRSP-II, and Tamil Nadu Highways planning literature as major mixed-traffic corridors with heavy two-wheeler, commuter, and rural settlement conflicts.
- **Strict Non-Allocation Rule:** State and district aggregate totals are **NEVER** distributed or allocated onto individual 100 m NH-332 or SH-58 road segments. Any imported record carrying `locationPrecision: "DISTRICT_AGGREGATE_ONLY"` is automatically excluded from segment-level crash counts and tracked in `rejectedDistrictAggregateFromSegmentAllocation`.

---

## 2. Segment-Level Georeferenced Crash Data Availability

| Source | Segment-Level GPS Availability | Status | Reason |
|---|---|---|---|
| **iRAD / eDAR (MoRTH / NIC / TN Police)** | Yes (internal portal) | `REQUIRES_PERMISSION` | Authorisation-gated police/highways portal; not publicly downloadable without formal government/IITM CoERS approval |
| **IIT Madras CoERS *Sanjaya*** | Yes (institutional platform) | `REQUIRES_PERMISSION` | Restricted academic/government dashboard |
| **data.gov.in / MoRTH Annual Reports** | No (state/district aggregates only) | `CONTEXTUAL_EVIDENCE_ONLY` | Lacks 100 m chainage/GPS coordinates |
| **Atlas `HistoricalCrashRecord` Collection** | **0 verified records** | `NO_AUTHORISED_SEGMENT_CRASH_RECORDS_IMPORTED` | Zero fabricated crash coordinates inserted |

---

## 3. Four-Tier Risk & Blackspot Distinction Enforced in Code

`buildHistoricalCrashIntelligenceReport()` strictly separates every segment into four mutually exclusive categories:
1. **`OFFICIALLY_DECLARED_BLACKSPOT`**: Only when backed by an authoritative `PUBLIC_BLACKSPOT_RECORD` / `officiallyDeclaredBlackspot: true` government entry (**currently `0`**).
2. **`OBSERVED_CRASH_CLUSTER`**: Only when $\ge 3$ verified georeferenced crashes snap to the segment (**currently `0`**).
3. **`MODEL_IDENTIFIED_RISK`**: Model screening signal (`PRIORITY_REVIEW` or `safetyPriorityScore >= 40`) without authoritative crash confirmation (**currently `2` on fresh seed / `3` on Atlas NH-332**).
4. **`INSUFFICIENT_EVIDENCE`**: Remaining segments lacking verified segment-level crash data.

**Exposure-Adjusted Rates:** Explicitly marked `exposureAdjustedRateComputed: false` until verified AADT / vehicle-km counts are ingested. **PII Exclusion:** Driver/victim names, FIR complainant contacts, and vehicle registration numbers are strictly rejected.
