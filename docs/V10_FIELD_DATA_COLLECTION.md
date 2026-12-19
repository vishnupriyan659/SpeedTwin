# SpeedTwin V10 — Field Data Collection Workspace & CSV Protocol

**Workspace Location:** `Module 1: Speed Intelligence -> Field Data Collection Workspace` (`/speed-intelligence`)  
**API Base:** `/api/v10/field/*`  
**Models:** `FieldObservationSession`, `FieldSpeedObservation`

---

## 1. Privacy, Consent & Anonymisation Safeguards

1. **Mandatory Explicit Consent:** `POST /api/v10/field/sessions/start` rejects any session where `consentGranted !== true` (`HTTP 400`).
2. **Zero Personal Identities:** Observations are keyed strictly to an anonymous browser session token (`x-speedtwin-session`) and anonymous `journey_id`. Never enter driver names, phone numbers, or licence plates.
3. **1-Click Journey Deletion:** `DELETE /api/v10/field/journeys/:journeyId` permanently removes all observations for that anonymous journey owned by the caller's session.

---

## 2. Automated Data Quality & Deduplication Gates

Every manual, live GPS, or CSV-imported row passes `validateFieldObservationRow` and SHA-256 `dedupeHash` checking:
- **Invalid Coordinates:** Rejected (`INVALID_COORDINATES`) if latitude outside `[-90, 90]` or longitude outside `[-180, 180]`.
- **Implausible Speeds:** Rejected (`SPEED_OUT_OF_PLAUSIBLE_RANGE_3_165_KMH`) if `< 3 km/h` or `> 165 km/h`.
- **Poor GPS Accuracy:** Rejected (`POOR_GPS_ACCURACY_GT_120M`) if horizontal accuracy exceeds `120 m`.
- **Duplicate Observations:** Rejected (`DUPLICATE_OBSERVATION`) if `(journeyId, timestamp, lat, lng, speed)` matches an existing record.
- **Single-Vehicle Deduplication:** Multiple valid pings from one vehicle sharing the same `journey_id` are grouped into **1 independent vehicle journey** per segment during validation.

---

## 3. Documented CSV Template (`/api/v10/field/template.csv`)

| Column | Required | Description & Allowed Values |
| :--- | :---: | :--- |
| `journey_id` | Yes | Anonymous trip identifier (all pings from one vehicle trip must share the same `journey_id`) |
| `timestamp_iso` | Yes | ISO-8601 timestamp with timezone (e.g. `2026-12-19T10:15:00+05:30`) |
| `latitude` | Yes | WGS84 decimal latitude (`-90` to `90`) |
| `longitude` | Yes | WGS84 decimal longitude (`-180` to `180`) |
| `observed_speed_kmh` | Yes | Observed vehicle speed in km/h (`3` to `165`) |
| `manual_ref_speed_kmh` | No | Independent radar gun or stopwatch trap reference speed in km/h |
| `vehicle_category` | No | `TWO_WHEELER`, `AUTO_RICKSHAW`, `CAR_LMV`, `LCV`, `BUS_TRUCK`, `TRACTOR_AGRI`, `UNKNOWN` |
| `gps_accuracy_m` | No | Horizontal GPS accuracy in metres (`<= 120` accepted) |
| `source_type` | No | `CONSENTED_SMARTPHONE_GPS`, `INDEPENDENT_TRAFFIC_SURVEY`, `AUTHORISED_RADAR`, `HISTORICAL_SPEED_DATASET` |
| `daylight_condition` | No | `DAYTIME`, `TWILIGHT`, `NIGHTTIME`, `UNKNOWN` |
| `weather_condition` | No | `DRY_CLEAR`, `RAIN_WET`, `FOG_LOW_VIS`, `UNKNOWN` |

---

## 4. Field Data Recommended From the Team

To move the V10 Scientific Speed Validation panel from `NOT_EVALUATED` to full empirical evaluation across Villupuram & SH-58:
1. Collect **at least 20–30 distinct independent vehicle journeys** (or radar spot-speed pairs) across **NH-332**, **Koliyanur–Valavanur settlement**, and **SH-58** covering both **daytime** and **nighttime** conditions.
2. Include at least **2–3 distinct vehicle categories** (`TWO_WHEELER`, `CAR_LMV`, `BUS_TRUCK`) and record physical roadside speed-limit signs in SignAudit AI while stationary or as a passenger.
