# SpeedTwin V11 — Phase 5 Ground-Truth Collection & 14-Check Quality Control Protocol

## 1. Strict Six-Category Speed Separation
Throughout backend models, APIs, offline packages, and `/field-validation`, these six values NEVER merge:
1. **Verified Legal Posted Speed Limit** (`POSTED_SPEED_LIMIT`, physically confirmed roadside sign or gazetted authority order)
2. **OpenStreetMap `maxspeed` Tag** (`MAP_DERIVED_DATA`, map tag only — never legally authoritative on its own)
3. **Predicted Operating Speed** (`MODEL_ESTIMATED`, contextual/ridge operating speed estimate)
4. **Actual Vehicle GPS Speed** (`DEVICE_GPS_SPEED` or explicitly labelled `POSITION_DERIVED_ESTIMATE`)
5. **Aggregated Observed Traffic Speed** (`PROVIDER_OBSERVED` / independent multi-vehicle spot speeds)
6. **Experimental Safety Advisory Benchmark** (`MODEL_ESTIMATED`, WHO/IRC Safe System screening reference — NOT legal limit)

## 2. 14 Non-Destructive Quality Control Checks (`PHASE5_QC_THRESHOLDS`)
Raw observations are **never silently discarded**; every record preserves original fields plus `qcFlags[]` and `exclusionReasons[]`:

| # | QC Check | Configurable Threshold | Scientific Justification |
|---|---|---|---|
| 1 | Missing coordinates | `lat == null \|\| lng == null` | Unlocatable observation cannot bind to road segment |
| 2 | Invalid coordinates | Out of `[-90,90]/[-180,180]` or `(0,0)` | Rejects null-island/corrupt parser values |
| 3 | Poor GPS accuracy | `>25 m` degraded / `>55 m` excluded | Standard GNSS 95% CEP is 5–15 m; `>55 m` cannot separate 100 m segments or service roads |
| 4 | Duplicate record | Exact `(lat,lng,ts,type)` hash | Prevents double-counting identical uploads |
| 5 | Out-of-order timestamp | `dt <= 0` | Rejects clock regression or replayed packets |
| 6 | Implausible location jump | `>=80 m` & implied speed `>180 km/h` | Eliminates GNSS multipath teleport spikes |
| 7 | Physically implausible speed | `<0` or `>160 km/h` | Above realistic rural NH/SH passenger-vehicle envelope |
| 8 | Stale sensor value | Age `>20 s` (realtime mode) | Vehicle moves `>270 m` in 20 s at 50 km/h |
| 9 | Corridor bbox mismatch | Outside corridor bbox `+0.05°` | Prevents assigning urban test trips to NH-332/SH-58 |
| 10 | Travel direction mismatch | Opposite expected direction | Prevents opposite-carriageway contamination |
| 11 | Missing evidence metadata | Missing source/method | Flags incomplete audit provenance |
| 12 | Conflict with verified GT | Differs from `VERIFIED` value | Preserves original verified record; queues human adjudication |
| 13 | Reviewer disagreement | `ADJUDICATION_REQUIRED` | Tracks unresolved inter-reviewer conflict |
| 14 | Same-journey clustering | Repeated `journeyId` | Marks intra-journey dependence so cluster bootstrap CIs are applied |
