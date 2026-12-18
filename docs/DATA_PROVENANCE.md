# SpeedTwin v9 — Data Provenance, Licensing & Evidence Integrity Ledger

SpeedTwin v9 enforces strict programmatic and visual separation across seven provenance states:
1. `OBSERVED` — Direct physical measurement or consented `REAL_GPS` device telemetry.
2. `PROVIDER_REPORTED` — External commercial/open API observation (TomTom Flow v4, Open-Meteo v1) with timestamp & cache TTL.
3. `FIELD_VERIFIED` — Human engineer-confirmed RoadAudit survey, verified roadside sign (`SIGN_VERIFIED`), or verification-task confirmation.
4. `MODEL_INFERRED` — Bayesian speed prior, preliminary Safe System benchmark, or kinematic SSD screening calculation.
5. `CONFLICTING` — Divergent posted speed-limit signs or conflicting map vs field tags flagged for review.
6. `MISSING` — Explicitly represented (`LIVE_TRAFFIC_UNAVAILABLE`, `UNKNOWN_LIMIT`, `LIGHTING_UNKNOWN`, `SIGN_NOT_OBSERVED`, `NOT_EVALUATED`).
7. `SYNTHETIC_DEMO` — Clearly bannered indoor replay or isolated CV pipeline test (`isSampleDemo: true`), strictly excluded from real analytics.

---

## Source Attribution & Licensing Matrix

| Dataset / Feed | Scope in SpeedTwin v9 | Licence / Terms | Offline Caching Policy |
| :--- | :--- | :--- | :--- |
| **OpenStreetMap & Overpass API** | 962 Villupuram regional roads (`324.88 km`), NH-332 (`76` segs), SH-58 (`106` segs), 8 Chennai hubs, POIs, `street_lamp` & `traffic_signals` | **ODbL 1.0** (`© OpenStreetMap contributors`) | Permitted & included in IndexedDB Offline Rural Safety Packs with ODbL attribution |
| **TomTom Traffic Flow v4, Incidents v5 & Flow Tiles v4** | Audited rural segment spot-checks (`zoom=14`, `<= 90 m` snap) & Chennai urban scalability demo | TomTom Developer Free-Tier Terms (API key protected in server `.env`) | Short-TTL server RAM/DB cache only; **strictly excluded** from offline IndexedDB packs |
| **Open-Meteo Forecast API v1** | Villupuram rural precipitation, rain, WMO weather code, wind, and atmospheric visibility | **CC-BY 4.0** (`open-meteo.com`) | Cached for 30 minutes in `WeatherObservation` with `CURRENT_MODELLED_OBSERVATION` vs `HOURLY_FORECAST` labels |
| **TensorFlow.js COCO-SSD (`lite_mobilenet_v2`)** | Server-side object detection on uploaded RoadAudit / SignAudit photographs (`stop sign`, `traffic light`, `person`, vehicles) | **Apache-2.0** | Open-source runtime weights |
| **Tesseract.js v5** | Numeric speed-limit OCR assistance (`20–120 km/h`) gated by mandatory human confirmation | **Apache-2.0** | Open-source runtime weights |
| **Mapillary Traffic Sign Dataset (MTSD)** | Taxonomic & methodological reference for sign condition/class design only | CC-BY-NC-SA 4.0 (research reference only; **zero MTSD weights or images bundled**) | N/A |
| **Consented Smartphone GPS Journeys** | Anonymous session-scoped `GPSJourney` & `GPSObservation` records | Explicit opt-in user consent (`UserConsent`) with configurable retention & 1-click deletion | Queued locally in IndexedDB during rural signal loss and synced upon reconnection |
