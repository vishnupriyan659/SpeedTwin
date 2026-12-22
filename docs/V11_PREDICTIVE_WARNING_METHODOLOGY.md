# SpeedTwin V11 — Phase 3 Predictive Warning & Speed Transition Methodology

## 1. Strict Six-Category Speed Separation
SpeedTwin never merges legal regulations, map tags, traffic speeds, and experimental models. Every `driverGuidance` payload reports six distinct fields:
1. `currentSpeedKmh` — Vehicle device GPS speed (or speed derived from consecutive valid GPS fixes).
2. `verifiedPostedLimitKmh` — Authority-verified or human field-verified legal speed limit (never fabricated; `null` when unverified).
3. `mappedSpeedLimitKmh` — OpenStreetMap `maxspeed` tag (explicitly treated as unverified map metadata, never enforceable law).
4. `observedTrafficSpeedKmh` — Live traffic probe speed (e.g. TomTom Flow v4; prevailing traffic is NEVER proof that a speed is safe).
5. `predictedOperatingSpeedKmh` — Modelled operating-speed central estimate.
6. `experimentalBenchmarkKmh` — Experimental Safe System screening benchmark (NOT a legally enforceable limit and NOT certified safe).

## 2. Kinematic Advance Warning Model
Advance warning distance $D_{\text{warn}}$ is computed dynamically from vehicle speed $v_0 = V / 3.6$ (m/s), target reference speed $v_t = V_t / 3.6$ (when verified or experimental reference exists), vehicle category, surface condition, solar daylight state, weather, and GPS accuracy:

$$d_r = v_0 \cdot t_r$$
$$d_{\text{dec}} = \begin{cases} \dfrac{v_0^2 - v_t^2}{2 a_{\text{comf}}} & \text{if } v_0 > v_t \\ \dfrac{v_0^2}{2 g (f \pm G)} & \text{if no lower } v_t \text{ is defined} \end{cases}$$
$$D_{\text{warn}} = \text{clamp}\!\left(d_r + d_{\text{dec}} + d_{\text{GPS}} + d_{\text{env}},\; 160\text{ m},\; 750\text{ m}\right)$$

### Documented Parameter Assumptions (IRC:73 / AASHTO Screening Basis)
- **Perception-Reaction Time ($t_r$):** `2.5 s` daytime; `2.7 s` twilight/nighttime.
- **Comfortable Deceleration ($a_{\text{comf}}$):** `1.80 m/s²` (car), `1.70 m/s²` (motorcycle), `1.35 m/s²` (bus), `1.25 m/s²` (truck), scaled by `0.78` on wet pavement (`rainMm > 0.3`).
- **Stopping Sight Distance Friction ($f$):** `0.35` dry asphalt, `0.25` wet asphalt, `0.20` distressed/gravel; gradient $G$ is included **only** when field-verified (terrain elevation proxies are never substituted for surveyed road grade).
- **GPS Uncertainty Buffer ($d_{\text{GPS}}$):** $\text{clamp}(1.5 \times \text{accuracyMetres},\; 20\text{ m},\; 90\text{ m})$.
- **Environmental Margin ($d_{\text{env}}$):** `60 m` during nighttime/fog/rain (`>0.5 mm`); `25 m` in clear daylight.
- **No Hardcoded Universal Rules:** SpeedTwin does NOT hardcode rules such as "school = 30 km/h" or "village = 40 km/h". When numerical inputs or road evidence are insufficient, or when `matchStatus !== 'MATCHED'`, numeric guidance is suppressed and qualitative `CAUTION_ONLY` guidance is returned.

## 3. Map Matching & Ambiguity Scoring
Each candidate route segment $s_i$ receives a composite score combining Gaussian lateral emission likelihood, directional heading alignment, and forward-chainage transition continuity:

$$S(s_i) = 0.48 \exp\!\left(-\left(\frac{d_\perp}{\sigma}\right)^{1.7}\right) + 0.22 \max\!\left(0.05,\, 1 - \frac{\Delta\theta}{120^\circ}\right) + 0.30 \, T(s_i \mid s_{t-1})$$

- $\sigma = \max(16\text{ m},\; 0.9 \times \text{accuracyMetres})$.
- $T(s_i \mid s_{t-1})$ rewards plausible forward movement $\Delta s \in [-25\text{ m}, v_{\max}\Delta t + 75\text{ m}]$ and strongly penalises backward jumps or distant loop-leg jumps.
- **Explicit 6-State Gate:** `GPS_UNAVAILABLE` (denied/lost), `STALE_LOCATION` (`age > 20 s`), `LOW_CONFIDENCE` (`accuracy > 55 m` or high lateral/heading error), `OFF_ROUTE` (`d_\perp > 75 m`), `AMBIGUOUS` (competing parallel road or loop leg within `22 m` and score margin `< 0.12`), and `MATCHED`.

## 4. Alert Prioritisation & Fatigue Prevention
- **Priority Hierarchy:** `GPS_UNAVAILABLE_NOTIFICATION (100)` > `VERIFIED_REGULATORY_REMINDER (90)` > `NAVIGATION_INSTRUCTION (85)` > `APPROACHING_HAZARD (75)` > `DATA_QUALITY_WARNING (65)` > `ADVANCE_CAUTION (55)` > `INFORMATIONAL (30)`.
- **Grouping & Member-Level Cooldown:** Closely spaced hazards within `90 m` are merged into one cluster alert (`MSG_GROUPED_HAZARDS`), and every constituent `hazardId` inherits the cluster cooldown (`35 s`) so passing the first hazard in a cluster cannot trigger duplicate voice spam for the remaining members.
- **Route Version Cancellation:** Rerouting increments `routeVersion`, automatically cancelling all pending alerts from the superseded route.
- **Queue Cap:** Maximum `3` active alerts per GPS update; every emitted, suppressed, and cancelled decision is recorded with an explicit reason code.

## 5. NightSight & Weather Honesty Rules
- Solar phase (`DAYTIME`, `TWILIGHT`, `NIGHTTIME`) is calculated locally via NOAA solar declination equations (`nightSightService.js`).
- Atmospheric visibility from Open-Meteo is **never** equated to geometric roadway Stopping Sight Distance (SSD).
- Unmapped road lighting remains `LIGHTING_UNKNOWN` (never assumed unlit).
