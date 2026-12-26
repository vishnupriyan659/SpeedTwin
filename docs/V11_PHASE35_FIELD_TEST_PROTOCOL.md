# SpeedTwin V11 — Phase 3.5 Voluntary Passenger-Operated Manual Field Test Protocol

> **Physical Validation Status:** `REQUIRES_PHYSICAL_VALIDATION` — Zero physical highway field observations have been fabricated or recorded yet.

## 1. Non-Negotiable Road Safety & Privacy Rules
1. **Passenger-Operated ONLY:** The vehicle driver must **NEVER** hold, tap, read, or operate a smartphone while the vehicle is in motion. All SpeedTwin observations must be recorded exclusively by a seated front/rear passenger or a stationary roadside observer safely off the carriageway.
2. **Traffic Law Precedence:** Physical roadside speed limits, traffic police instructions, and real-world road conditions ALWAYS override SpeedTwin experimental benchmarks and alerts.
3. **Zero Personal Data Collection:** Do not record driver names, phone numbers, home addresses, or vehicle registration plates. Use anonymous journey codes (e.g., `FLD-NH332-001`).

## 2. Exportable Field Observation CSV Schema
Template location: `datasets/templates/v11_phase35_field_navigation_template.csv`

Columns:
`test_journey_id, route_name, device_category, gps_accuracy_m, timestamp_iso, reference_road, matched_road, expected_hazard, observed_warning, warning_timestamp_iso, warning_distance_m, missed_warning_flag, duplicate_warning_flag, language, voice_playback_outcome, reviewer_comments`

## 3. Step-by-Step Passenger Field Protocol (NH-332 & SH-58)
1. **Pre-Departure:** Select NH-332 (Koliyanur→Valavanur) or SH-58 (Chengalpattu→Thirukazhukundram) in SpeedTwin, verify explicit GPS consent (`consentGranted: true`), choose language (`ta-IN` or `en-IN`), and mount/hold phone only by the passenger.
2. **Independent Hazard Logging:** Before entering each physical school entrance, village gateway, sharp bend, junction, speed breaker, or crossing, the passenger notes the physical feature (`expected_hazard`) and physical posted speed signboard (if present).
3. **Warning & Latency Recording:** When SpeedTwin emits a banner or voice cue, log `observed_warning`, `warning_timestamp_iso`, approximate `warning_distance_m` ahead of the physical feature, and whether the warning was timely, late, missed (`missed_warning_flag=true`), or repeated (`duplicate_warning_flag=true`).
4. **GPS Matching Error Logging:** Whenever `matched_road` disagrees with `reference_road` (e.g., snapping to a parallel service lane or underpass), log `gps_accuracy_m`, `reference_road`, and `matched_road`.
5. **Tamil & English Voice Playback Audit:** Log `voice_playback_outcome` as one of: `PLAYED_TAMIL_NATIVE`, `TAMIL_VOICE_UNAVAILABLE_FALLBACK_ENGLISH`, `TAMIL_CAPTION_ONLY_MUTED`, `PLAYED_ENGLISH_NATIVE`, or `AUDIO_FAILED`.
6. **Post-Drive Review & Ingestion:** Review the CSV offline to confirm zero PII, then import into Phase 1/2 scientific validation endpoints under `UNVERIFIED_FIELD_OBSERVATION` for independent reviewer verification.
