# SpeedTwin V11 — Phase 3.5 Adaptive Warning & Kinematic Lookahead Methodology

**Configuration Version:** `speedtwin-v11-phase35-adaptive-1.0.0` (`ADAPTIVE_WARNING_CONFIG` in `server/src/services/v11/navigation/predictiveHazardAndGuidanceService.js`)

## 1. Authoritative Engineering References
- **IRC:73-1980** (*Geometric Design Standards for Rural (Non-Urban) Highways*) — perception-reaction time ($t_r = 2.5\text{ s}$) and level-road Stopping Sight Distance formulation.
- **IRC:67-2022** (*Code of Practice for Road Signs*) — advance warning placement concepts for rural highway transitions.
- **AASHTO Green Book (2018)** — comfortable deceleration rates ($a_{\text{comf}}$), vehicle-class braking adjustments, and wet-surface friction reduction.

## 2. Explicit Separation of Physical Quantities (Zero Substitution)
Every call to `computePredictiveSpeedTransition()` computes and exposes each physical quantity separately in consistent SI units (metres, seconds, m/s, m/s²):

1. **Perception-Reaction Distance:** $d_r = v_0 \cdot t_r$ ($t_r = 2.5\text{ s}$ daytime, $2.7\text{ s}$ twilight/nighttime).
2. **Deceleration Distance ($d_{\text{dec}}$):**
   - For stop-capable hazards (`RAILWAY_CROSSING`, `ROAD_CLOSURE`, `PEDESTRIAN_CROSSING`, `SCHOOL_CROSSING`): $d_{\text{dec}} = \frac{v_0^2}{2 a_{\text{comf}}}$.
   - For verified speed-limit transitions (`VERIFIED_SPEED_LIMIT_TRANSITION`): $d_{\text{dec}} = \frac{\max(0, v_0^2 - v_t^2)}{2 a_{\text{comf}}}$.
   - For general rural hazards (`SCHOOL_PROXIMITY`, `VILLAGE_ENTRANCE`, `SHARP_CURVE_CANDIDATE`, `MAJOR_JUNCTION`, `ROADWORKS`, etc.): relative speed-reduction deceleration $v_t = \rho_h \cdot v_0$ ($\rho_h \in [0.50, 0.70]$ used **solely** to compute advance-warning distance — **never** emitted as a hardcoded legal limit or speed rule!).
3. **Required Stopping Sight Distance (SSD):** $SSD = v_0 t_r + \frac{v_0^2}{2 g (f \pm G)}$, where gradient $G$ is included **only** when independently field-surveyed.
4. **Available Sight Distance:** Strictly `null` unless independently measured in the field (never equated to Open-Meteo atmospheric visibility!).
5. **GPS Sampling Interval Compensation:** $d_{\text{samp}} = 0.75 \cdot v_0 \cdot \Delta t_{\text{GPS}}$, where $\Delta t_{\text{GPS}} \in [0.5\text{ s}, 10.0\text{ s}]$ is estimated from consecutive valid GPS timestamps.
6. **Warning Processing & Voice Onset Latency Distance:** $d_{\text{proc}} = v_0 \cdot t_{\text{proc}}$ ($t_{\text{proc}} = 2.0\text{ s}$).
7. **Advance Warning Distance ($D_{\text{warn}}$):**
$$D_{\text{warn}} = \text{clamp}\!\Big(d_r + d_{\text{dec}} + d_{\text{samp}} + d_{\text{proc}} + d_{\text{GPS}} + d_{\text{env}} + d_{\text{class}},\; 160\text{ m},\; \min(750\text{ m},\; v_0 \cdot T_{\max,\text{tier}})\Big)$$
where $T_{\max,\text{tier}} \in \{28\text{ s (CRITICAL)},\; 25\text{ s (HIGH)},\; 22\text{ s (MEDIUM)},\; 16\text{ s (INFO)}\}$ prevents excessively early / premature warnings.

## 3. Multi-Hazard Critical Precedence & Alert Fatigue Controls
- Critical hazards (`RAILWAY_CROSSING`, `ROAD_CLOSURE`, `VERIFIED_SPEED_LIMIT_TRANSITION`, `SCHOOL_CROSSING`) are **never** merged behind lower-priority informational hazards and receive `INTERRUPT_LOWER_PRIORITY` speech precedence.
- Non-critical hazards within `90 m` consecutive gap (`<= 180 m` span) cluster via single-linkage grouping (`MSG_GROUPED_HAZARDS`) with member-level cooldown inheritance.
- Opposite-carriageway hazards (`relevantDirection === 'OPPOSITE'`) are excluded before alert evaluation.
- Missing speed or map-matching uncertainty suppresses numerical advisories and emits qualitative `CAUTION_ONLY` messages.
