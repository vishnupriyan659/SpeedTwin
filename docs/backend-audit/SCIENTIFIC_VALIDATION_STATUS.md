# Scientific Validation Status (`docs/backend-audit/SCIENTIFIC_VALIDATION_STATUS.md`)

## 1. Software Verification vs Genuine Scientific Validation
- **Software Verification (Verified):**
  - MAE, RMSE, MedAE, Mean Bias, and 95% CI formulas verified on controlled numeric fixtures (`tests/unit/v10Phase1Speed.test.js`).
  - Pure-JS Ridge Regression `(X^T X + λI)w = X^T y` verified on exact linear synthetic test fixtures.
  - Journey-level grouping & disjoint temporal/geographic holdout splits verified with `leakageViolationCount === 0` (`tests/integration/v10Phase1Api.test.js`).
  - Duplicate rejection, GPS accuracy filtering (`> 120 m`), solar geometry, and IRC:73 SSD kinematics verified.
- **Genuine Empirical Field Validation (Current Status: `NOT_EVALUATED`):**
  - Live MongoDB currently holds **`0` genuine field speed journeys** (`fieldspeedobservations: 0`, `gpsobservations: 0`, `speedobservations: 0`).
  - Consequently, `/api/v10/validation/speed` and `/api/validation/run` honestly return **`NOT_EVALUATED`** for real-world rural operating-speed MAE/RMSE, Indian IRC:67 sign recognition F1, and post-intervention crash reduction.

## 2. Field Datasets Needed From the Team
1. **20–30+ independent rural vehicle journeys** (or radar spot speeds) across NH-332, Koliyanur–Valavanur, and SH-58 spanning daytime, nighttime, and 2–3 vehicle categories (`TWO_WHEELER`, `CAR_LMV`, `BUS_TRUCK`).
2. **Labelled rural Tamil Nadu traffic sign photos** (`>= 50` geotagged photos across speed-limit, curve, school, and village gateway signs) to benchmark SignAudit AI.
3. **Authorised district police / MoRTH historical crash coordinates** for Villupuram NH-332 & SH-58.
