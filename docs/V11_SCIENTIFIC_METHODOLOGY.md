# SpeedTwin V11 — Scientific Validation Methodology & Research Governance

**Implementation:** `server/src/services/v11/validationMethodologyService.js` (`speedtwin-v11-methodology-1.0.0`)

---

## 1. Four-Category Evidence Segregation Principle

SpeedTwin V11 enforces strict separation across four fundamentally distinct evidence classes and **never merges them into a single overall accuracy percentage**:

1. **`SOFTWARE TEST RESULTS`**: Unit, integration, formula-verification, and synthetic exact-solver checks confirming code correctness (e.g., AASHTO/IRC:73 SSD arithmetic, MCKP constraint enforcement).
2. **`SIMULATION RESULTS`**: Seeded Monte Carlo propagation, 9-factor parameter sensitivity analysis, and corridor budget allocation comparisons under explicit planning assumptions.
3. **`EMPIRICAL FIELD RESULTS`**: Statistical evaluation metrics computed strictly on verified field observations (`VERIFIED_FIELD_OBSERVATION`) and authoritative external records (`AUTHORITATIVE_DATA`), excluding all simulated, demo, predicted, and unverified records.
4. **`PROPOSED FUTURE EVALUATION`**: Transparent roadmap of pending field campaigns required to advance domains from `NOT_EVALUATED` / `INSUFFICIENT_EVIDENCE` to `EVALUATED`.

---

## 2. Five-State V11 Evaluation Status Taxonomy

Every validation domain reports one of five canonical statuses (`V11_EVALUATION_STATUSES`):
- **`NOT_EVALUATED`**: Zero eligible empirical ground-truth observations exist.
- **`INSUFFICIENT_EVIDENCE`**: Some empirical observations exist, but sample size or independent cluster count falls below the domain's documented preliminary threshold.
- **`PRELIMINARY_EVALUATION`**: Meets preliminary thresholds, allowing exploratory metrics with wide uncertainty caveats, but does not yet meet full multi-site / multi-journey statistical adequacy.
- **`EVALUATED`**: Meets full domain-specific minimum observations, independent groups/journeys, and spatial segment coverage requirements without unresolved anomalies.
- **`REQUIRES_INDEPENDENT_REVIEW`**: Meets volume thresholds but exhibits reviewer disagreements (`ADJUDICATION_REQUIRED`), severe calibration drift, or anomalous residual behaviour requiring independent peer audit.

**Certification Distinction:** Achieving `EVALUATED` indicates statistical evaluation within a research prototype (`certificationStatus: RESEARCH_PROTOTYPE_NOT_CERTIFIED_OR_GAZETTED`). It does **NOT** constitute government approval, statutory speed-limit gazetting, or automated enforcement certification.

---

## 3. Leakage Prevention & Reproducible Holdout Protocols

`buildLeakageFreeHoldoutSplit()` enforces five deterministic seeded split strategies (`seedrandom`):
1. **`GROUPED_JOURNEY_HOLDOUT`**: All observations sharing a `journeyId` are assigned atomically to either training or evaluation (`journeyOverlapCount === 0`), preventing repeated GPS pings from the same vehicle from inflating accuracy.
2. **`SPATIAL_SEGMENT_HOLDOUT`**: All observations on a given `stableSegmentCode` stay in one partition (`segmentOverlapCount === 0`), measuring spatial generalisation to unseen road segments.
3. **`SPATIAL_CORRIDOR_HOLDOUT`**: Holds out an entire rural corridor (e.g., train on NH-332, evaluate on SH-58) when $\ge 2$ corridors have data; cleanly discloses fallback to segment holdout when only 1 corridor is populated.
4. **`TEMPORAL_HOLDOUT`**: Orders distinct journeys chronologically by earliest timestamp and places the earliest 70% into training and latest 30% into evaluation without splitting any single journey across the temporal boundary.
5. **`INDEPENDENT_HOLDOUT`**: Deterministic seeded split for genuinely independent site surveys.

Every split emits a `leakageAudit` verifying:
- Zero duplicate observation ID overlap (`duplicateIdOverlapCount === 0`)
- Zero model-input contamination (`usedAsModelInput === true` records are rejected from ground-truth evaluation so provider inputs are never evaluated against themselves)
- Zero journey/segment leakage matching the active split strategy.

---

## 4. Authoritative Research & Standards References

| Ref ID | Title | Organisation | Year | Applicability & Caveat |
|---|---|---|---|---|
| `IRC_73_SSD` | Geometric Design Standards for Rural (Non-Urban) Highways (IRC:73) | Indian Roads Congress | 1980 *(2023 rev. not locally archived)* | Kinematic SSD baseline (`0.278Vt + V^2/(254(f±G))`); verify local 2023 revision before statutory design |
| `AASHTO_GREEN_BOOK_SSD` | A Policy on Geometric Design of Highways and Streets (7th Ed.) | AASHTO | 2018 | Ch. 3 Eq. 3-2/3-3 SSD verification (`t=2.5s, a=3.4 m/s^2`) |
| `MORTH_SO_1522E` | Notification S.O. 1522(E) — Maximum Speed Limits | MoRTH, Govt. of India | 2018 | National statutory upper speed ceilings only; local gazetted signage prevails |
| `WHO_MANAGING_SPEED` | Managing Speed | World Health Organization | 2017 | Safe System biomechanical benchmarks (30/50/70 km/h); engineering guidance, NOT legal limits |
| `IRC_67_SIGNS` | Code of Practice for Road Signs (IRC:67-2022) | Indian Roads Congress | 2022 | Reference sign taxonomy for SignAudit manual verification |
| `IRC_99_TRAFFIC_CALMING` | Guidelines for Traffic Calming Measures in Urban and Rural Areas | Indian Roads Congress | 2018 | Rural settlement gateway & school-zone intervention catalogue |
| `FHWA_HSM_EVALUATION` | Highway Safety Manual (1st Ed.) & CMF Development Guide | AASHTO / FHWA | 2010 | Observational before-after, comparison-group / DiD, and RTM bias control |
