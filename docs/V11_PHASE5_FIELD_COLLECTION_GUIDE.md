# SpeedTwin V11 — Phase 5 Field Collection Guide & Operational Safety Protocol

## 1. Non-Negotiable Road Safety Rules
1. **Never Driver-Operated:** A moving vehicle's driver MUST NEVER tap, read, photograph, or interact with `/field-validation`. All interactions are performed either by a dedicated **non-driving passenger** or by a **stationary roadside researcher** standing safely off the carriageway.
2. **No Unsafe Driving:** Never exceed posted speed limits, brake abruptly, or stage hazards to test warnings.
3. **Emergency Stop:** Any recording session may be paused or stopped instantaneously with one tap (`Pause` / `Stop & Save Session`).

## 2. Smartphone & Browser Hardware Limitations (Honest Disclosure)
- **HTTPS Requirement:** Browsers enforce secure contexts (`https://` or `http://localhost`) for `navigator.geolocation.watchPosition` and Service Workers. Use Vercel HTTPS or an authenticated TLS tunnel for real outdoor smartphone testing.
- **Background GPS Throttling:** Mobile OSes (Android Chrome & iOS Safari) throttle or suspend JavaScript `watchPosition` callbacks when the screen locks or the browser moves to the background. Keep `/field-validation` in the foreground on the passenger's handset with screen wake enabled.
- **GNSS Multipath:** Dense roadside foliage, flyovers, and narrow village streets degrade horizontal accuracy (`>25 m`); SpeedTwin surfaces degraded accuracy warnings live and flags `>55 m` fixes non-destructively in QC.

## 3. Data Provenance Categories (11 Explicit Labels)
Every experiment and observation uses one of: `FIELD_OBSERVED`, `FIELD_VERIFIED`, `AUTHORITY_VERIFIED`, `INDEPENDENT_REFERENCE`, `PROVIDER_OBSERVED`, `OPEN_DATA`, `MODEL_ESTIMATED`, `SIMULATED`, `SYNTHETIC`, `UNVERIFIED_USER_REPORT`, `UNAVAILABLE`.
- Simulated/synthetic data is strictly excluded from empirical evaluation by default.
- Having GPS coordinates never auto-verifies an observation: every field record enters `PENDING_REVIEW` and requires an **independent second reviewer** (self-approval returns HTTP `403 SELF_APPROVAL_PROHIBITED`).
