# SpeedTwin V11

**Detect the Risk. Adapt the Speed. Prevent the Crash.**

Rural Road & Highway Safety Digital Twin

**Team KRATOS · Chennai Institute of Technology · Road Safety Hackathon 2027 · Track 01**

[Open SpeedTwin](https://speedtwin.vercel.app/) · [Watch the demo and view the pitch deck](https://drive.google.com/drive/folders/148xAmVhR5P6To7gVRfGlT2j2PMKDwqxF) · [Testing guide](docs/V11_FINAL_MANUAL_TESTING_GUIDE.md)

A driver approaching a school needs an early warning. A road engineer needs to know why that stretch deserves a closer look. SpeedTwin gives both of them a view of the same road segment.

<p align="center">
  <img src="./speedtwin-preview.gif" width="100%" alt="SpeedTwin V11 animated application introduction">
</p>

## 1. Theme and problem

An open highway can become a village street within a few hundred metres. A bend, a bus stop or children crossing near a school can change how much time a driver has to react. A single posted speed limit cannot describe every change along that journey.

For road agencies, the challenge is deciding which locations to inspect first when speed observations, signs and road design records are incomplete or held separately.

## 2. Solution overview

SpeedTwin divides a journey into short sections. Drivers can see upcoming hazards, while engineers can inspect the evidence behind a flag and compare possible improvements.

| Feature | What users can do |
| --- | --- |
| Speed Intelligence and Live Drive | Compare speed guidance with available limit data and receive upcoming hazard alerts in Tamil or English. |
| RoadAudit | Flag curves, junctions and sight-distance concerns for inspection. |
| SpeedGuard | Review aggregate speed patterns and prioritise monitoring locations. |
| SignAudit AI | Review detected signs and check missing or uncertain readings. |
| NightSight | Compare estimated visibility with the distance needed to stop. |
| Budget Optimiser | Compare intervention plans within a spending limit. |
| Digital Twin | Save a baseline, track proposed changes and require evidence and reviewer approval before updating the model. |

### Prototype showcase

The screenshots below show the current SpeedTwin interface, including demonstration and preview modes.

**1. Explore a road corridor.** View colour-coded segments and mapped schools, junctions and other roadside features in the Overview workspace.

![NH-332 overview with colour-coded segments, schools, a village junction and the Valavanur market entrance](./speedtwin-overview.webp)

**2. Inspect a school approach.** Select SH-58 and open Segment 23. The screen shows a school frontage and bus stop. The recorded limit is missing, so the 40 km/h figure is labelled as a preliminary benchmark.

![SH-58 Segment 23 showing the priority review flag and separate speed fields](./speedtwin-segment.webp)

**3. Replay a journey.** Open Live Drive and choose Demo on NH-332. Watch the distance to the bus stop change as the simulated vehicle approaches.

![Live Drive simulation showing a bus stop warning 121 metres ahead](./speedtwin-drive.webp)

**4. Review a proposed change.** Open Strategy → Digital Twin. The preview shows how a proposal moves from risk identification to review, implementation and follow-up observations.

![Digital Twin preview showing the eleven steps and the satellite map](./speedtwin-twin.webp)

## 3. System Architecture and Methodology

### System Architecture

```mermaid
flowchart TD
    U["Drivers and Road Safety Engineers"] --> F["React Frontend + MapLibre"]
    F <--> A["Node.js and Express API"]
    D["OSM, TomTom and Open-Meteo"] --> A
    A <--> S["Road Safety Intelligence Engine"]
    S <--> M["MongoDB Atlas"]
    S --> V["Scientific Validation and Digital Twin"]
    F <--> O["Offline Navigation and IndexedDB"]
```

### Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, TypeScript |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas |
| Geospatial visualisation | MapLibre, OpenStreetMap |
| Routing and traffic | TomTom |
| Weather intelligence | Open-Meteo |
| Real-time communication | Socket.IO |
| Offline functionality | PWA, Service Workers, IndexedDB |
| Automated testing | Vitest, Playwright |

### Methodology

1. **Route generation:** Generate a route using the user's origin and destination.

2. **Dynamic segmentation:** Divide roads into short segments of approximately 100 metres, adjusted where necessary.

3. **Data enrichment:** Collect available road geometry, traffic, weather and roadside hazard information.

4. **Risk assessment:** Analyse speed references, curves, junctions, schools, signage and stopping-distance concerns.

5. **Predictive guidance:** Generate context-aware speed advisories and upcoming hazard warnings using route and position information.

6. **Intervention planning:** Recommend potential engineering improvements and compare treatment strategies within a defined budget.

7. **Scientific evaluation:** Compare baseline and proposed methods using reproducible simulations, statistical metrics and uncertainty assessment.

8. **Governed learning:** Use independently verified field outcomes and human approval to support future model improvements.

## 4. Setup and run

Use Git, Node.js 22.12 or later in the Node 22 series, and npm. For a fresh installation in Windows PowerShell, run the following commands.

```powershell
git clone https://github.com/vishnupriyan659/SpeedTwin.git
Set-Location SpeedTwin
npm.cmd install
npm.cmd install --prefix final-frontend
Copy-Item .env.example .env
Copy-Item final-frontend/.env.example final-frontend/.env
```

Keep existing environment files if you already have them. Set `MONGODB_URI` in the root `.env` for your own MongoDB database and `TOMTOM_API_KEY` for live TomTom routing. Keep credentials out of Git and the frontend. For a local demo, check the database mode at the health endpoint to see whether the embedded fallback is active.

```powershell
npm.cmd run dev
```

Open [the app](http://localhost:3000/) and [API health](http://localhost:5000/api/health). The current interface is in `final-frontend/`.

To run automated checks, stop the development servers first and use a test configuration.

```powershell
npm.cmd run test
npx.cmd playwright install chromium
npm.cmd run test:e2e:final
npm.cmd run test:offline
npm.cmd run test:field-validation
npm.cmd run test:intervention-learning
```

## 5. Data and geographic coverage

SpeedTwin supports origin-to-destination searches across **Tamil Nadu** wherever routing data is available. Segment detail varies with local map coverage. The two stored pilot corridors give reviewers repeatable examples.

| Pilot corridor | Length | Stored segments |
| --- | ---: | ---: |
| NH-332 · Koliyanur to Valavanur | 7.43 km | 76 |
| SH-58 · Chengalpattu to Thirukazhukundram | 10.454 km | 106 |
| **Total** | **17.884 km** | **182** |

The same approach can extend to other Indian states as local coverage and engineering checks become available.

- **OpenStreetMap contributors** provide road geometry and mapped features such as schools and junctions.
- **TomTom** supplies routing and traffic data when configured. **Open-Meteo** supplies weather information.
- **Esri satellite imagery** provides visual context in the illustrated satellite views.
- [Cached datasets](datasets/cached/) and [demo scenarios](datasets/demo/) support repeatable demonstrations.

## 6. Results and validation

The [integration report](docs/V11_FINAL_INTEGRATION_REPORT.md) records 215 registered API endpoints and the following test results.

| Check | Result | Conditions |
| --- | ---: | --- |
| Backend unit and integration tests | 143/143 passed | Isolated in-memory MongoDB |
| Frontend integration | 4/4 passed | Four journeys, navigation sessions and desktop, tablet and mobile layouts |
| Specialist browser tests | 4/4 passed | Two offline tests, one field-data workflow and one intervention workflow |

### How did the warning system compare?

The [navigation benchmark](docs/V11_NAVIGATION_BENCHMARK_RESULTS.md) replayed 44 simulated GPS positions across ten scenarios.

| Measure | Baseline | SpeedTwin |
| --- | ---: | ---: |
| Correct road matches | 40/44 using the nearest road | 44/44 |
| Warnings meeting the lead-time target | 0% with a fixed 150 m trigger | 60% |

**What still needs testing.** Some simulated warnings still came too late. The next step is to check warning timing and speed estimates on real journeys. All seven field-validation domains await evidence. Guidance is advisory, and the tests do not establish a reduction in crashes.
### Core Novelty and Innovation

SpeedTwin brings progressive speed guidance, road infrastructure assessment and intervention planning together through a shared road-segment digital twin.

- Predictive hazard warnings give drivers advance notice of upcoming risks.
- Context-aware speed guidance considers road geometry, traffic, weather and roadside activity.
- Offline navigation supports rural areas with inconsistent internet connectivity.
- Evidence-aware assessments distinguish verified information, estimated values and missing data.
- Budget optimisation helps road authorities prioritise practical safety improvements.
- A governed learning workflow allows verified intervention outcomes to inform future recommendations.

The key innovation is connecting immediate driver safety with long-term infrastructure improvement through the same platform.

### Road Safety Impact and Scientific Evaluation

SpeedTwin aims to reduce unsafe approach speeds and improve safety around schools, village junctions, sharp curves and pedestrian conflict zones.

| Safety indicator | Evaluation method |
| --- | --- |
| Operating speed | Compare observed 85th-percentile speeds before and after interventions |
| Hazard warning effectiveness | Measure warning distance, lead time and missed alerts |
| Speed compliance | Compare observed speeds against verified speed limits |
| Pedestrian safety | Measure yielding behaviour and approach speeds near crossings |
| Intervention effectiveness | Compare treated and comparable untreated road segments |
| Crash and injury reduction | Evaluate authorised crash records and traffic exposure over longer monitoring periods |

The prototype has demonstrated improved map matching and warning timing in controlled simulations. Its field-research workflow supports independent observation review, baseline comparisons, uncertainty estimation and statistical evaluation.

Historical crash evidence and its geographic limitations are documented in the [Crash Evidence Report](docs/V11_HISTORICAL_CRASH_EVIDENCE.md). The [Field Data Collection Protocol](docs/V11_FIELD_DATA_COLLECTION_PROTOCOL.md) provides the methodology for subsequent physical validation.

### Feasibility, Pilot Readiness and Scalability

SpeedTwin is designed for deployment by highway departments, district road safety authorities, transport planners and research institutions.

The proposed deployment begins with selected rural corridors, followed by field verification, prioritised engineering treatments and monitored evaluation.

Its software-first architecture uses existing smartphones, geospatial datasets and cloud infrastructure, reducing the need for specialised roadside hardware.

The budget optimiser supports demonstration intervention budgets from ₹50,000 to ₹10 lakh and custom budgets. Actual deployment and infrastructure costs depend on local requirements and engineering approval.

The platform supports route analysis across Tamil Nadu wherever suitable routing data is available. Its reusable architecture provides a practical path towards wider adoption across India.

Relevant methodology: [Budget Optimisation](docs/V11_PHASE6_BUDGET_OPTIMISATION.md).

## 7. Demo and pitch

- [Demo video and pitch deck in Google Drive](https://drive.google.com/drive/folders/148xAmVhR5P6To7gVRfGlT2j2PMKDwqxF)
- [Open the hosted prototype](https://speedtwin.vercel.app/)
- [Explore the API collection](docs/postman/SpeedTwin_V11_Master_Complete.postman_collection.json)

## 8. Team contributions

| Team KRATOS | Contribution |
| --- | --- |
| Harshini V | Frontend design, user experience and interactive maps |
| Vishnu Priyan P | Backend architecture, safety algorithms, integration and testing |
| Varun M | Deployment, research and dataset preparation |
| Sayeeda Banu S | Problem research, idea development, documentation and pitch deck |
