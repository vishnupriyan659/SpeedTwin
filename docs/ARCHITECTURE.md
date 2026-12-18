# SpeedTwin v9 — Unified MERN Geospatial & Computer Vision Architecture

## 1. Architectural Philosophy

SpeedTwin v9 is a unified **MERN (MongoDB, Express.js, React.js + Vite, Node.js)** system designed for **PS1: Safer Speeds on Rural Roads and Highways**. Rather than building five isolated widgets, all five PS1 safety intelligence modules operate over a shared 100-metre road-segment backbone (`RoadSegment`), shared evidence ledger (`EvidenceRecord`), shared uncertainty model (`UncertaintyResult`), and a **De-Correlated Unified Risk Engine** (`unifiedRiskEngineService.js`).

```mermaid
flowchart TD
    subgraph DataLayer["1. Genuine Open & Field Data Sources"]
        OSM["OpenStreetMap & Overpass API (962 Villupuram Roads · 324.88 km)"]
        TT["TomTom Flow v4 & Incidents v5 (Audited Rural Coverage 72.2%)"]
        OM["Open-Meteo Weather API v1 (CC-BY 4.0 · 30m MongoDB Cache)"]
        GPS["Browser Geolocation API & Consented Smartphone Journeys"]
        SRV["Geotagged RoadAudit & SignAudit Field Photos / Surveys"]
        CRH["Authorised Historical Crash Register Imports"]
    end

    subgraph Backend["2. Node.js + Express + Mongoose Analytical Core"]
        M1["Module 1: Speed Intelligence (6 Speed Categories · Continuous & Transition Zones)"]
        M2["Module 2: RoadAudit (April 2025 NH-332 Roles · Curves/Junctions · Design Simulator)"]
        M3["Module 3: SpeedGuard (Cooldown Alerts · Virtual Checkpoints · Patrol Optimiser · Offline Pack)"]
        M4["Module 4: SignAudit AI (TF.js COCO-SSD + Tesseract OCR · Human Gate · Gap Screening)"]
        M5["Module 5: NightSight (NOAA Solar · Lighting Honesty · IRC:73 SSD Kinematics)"]
        URE["De-Correlated Unified Risk Engine & 5-Category MCKP Budget Solver"]
    end

    subgraph Frontend["3. React + Vite + MapLibre GL + IndexedDB Client"]
        CC["Villupuram Rural Command Centre (5 GIS Layers + 5-Tab Segment Drawer)"]
        LD["Live Drive Mode (SpeedGuard HUD + NightSight + IndexedDB Offline Fallback)"]
        CHEN["Secondary Urban Scalability Demo (/chennai — 8 Hubs + Flow Tiles)"]
    end

    DataLayer --> M1 & M2 & M3 & M4 & M5
    M1 & M2 & M3 & M4 & M5 --> URE
    URE --> CC & LD & CHEN
```

---

## 2. De-Correlated Unified Risk Fusion

A common failure in multi-module safety scoring is counting the same underlying road feature (such as village building density or horizontal curvature) multiple times across modules. SpeedTwin v9 prevents double-counting:

1. **Base Dual-Risk Anchor:** Curvature, settlement density, school/pedestrian frontage, and road classification are evaluated once in the base Dual-Risk & Bayesian Speed-Mismatch model (`basePriorityScore`).
2. **Orthogonal Module Deltas (`orthogonalModuleDelta`, bounded):**
   - **Module 3 (SpeedGuard):** Adds weight only when independent `REAL_GPS` journeys (`n >= 3`) confirm recurring empirical speeding (`pctJourneysExceedingBenchmark >= 50%`).
   - **Module 4 (SignAudit AI):** Adds weight only for surveyed `POSSIBLE_SIGNAGE_GAP` or degraded physical sign condition (`FADED`, `DAMAGED`, `OBSTRUCTED`).
   - **Module 5 (NightSight):** Adds context-conditional nighttime weight only during `TWILIGHT`/`NIGHTTIME` when unverified/absent lighting coincides with geometric/VRU conflict and low-beam SSD deficit (never a blanket nighttime multiplier).
   - **Historical Crash Corroboration:** Adds bounded retrospective corroboration weight when authorised crash coordinates snap within `<= 120 m` of the segment.

---

## 3. Database Collections (35 Mongoose Models)

- **Core v7/v8 Collections (18):** `Corridor`, `RoadSegment`, `EvidenceRecord`, `SpeedObservation`, `RiskAssessment`, `UncertaintyResult`, `VerificationTask`, `Intervention`, `SafetyZone`, `Scenario`, `BudgetPlan`, `ValidationResult`, `AuditLog`, `ModelConfiguration`, `DatasetSource`, `User`, `TrafficObservation`, `ChennaiIncident`.
- **Live Telemetry Collections (9):** `GPSJourney`, `GPSObservation`, `RoadMatch`, `DynamicCorridor`, `PostedSpeedLimit`, `RoadSafetyAlert`, `RoadDataCache`, `OperatingSpeedStatistics`, `UserConsent`.
- **SpeedTwin v9 PS1 Collections (17):** `RoadSurvey`, `RoadInfrastructureObservation`, `RoadImageEvidence`, `RoadDesignAssessment`, `TransitionZone`, `VirtualSpeedCheckpoint`, `SpeedComplianceObservation`, `SpeedComplianceStatistics`, `EnforcementPlan`, `TrafficSignObservation`, `SignageAudit`, `SignageMaintenanceTask`, `NightVisibilityAssessment`, `WeatherObservation`, `RoadMarkingObservation`, `HistoricalCrashRecord`, `InterventionScenario`.
