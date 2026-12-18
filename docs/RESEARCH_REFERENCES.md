# SpeedTwin v9 — Verified Research & Methodological References

All methodological inspirations used in SpeedTwin v9 were verified for publication provenance, scope, and licensing. SpeedTwin v9 adapts underlying engineering principles within an original MERN architecture without claiming external awards, proprietary datasets, or official certifications.

---

## 1. Speed Management (Module 1: Speed Intelligence)

1. **Team 5S (Kentaro Iio, Vivek Gupta et al.)** — *1st Place & Audience Choice Award, Asian Development Bank (ADB) "AI for Safer Roads: Safer Speeds" Innovation Challenge*.  
   - **Reference:** https://challenges.adb.org/en/challenges/ai4saferroads/pages/challenge-results?lang=en  
   - **Methodological Adaptation:** Combining open geospatial context indicators with proactive speed-management screening in data-scarce LMIC road networks.
2. **Coropulis, S., Intini, P., Introcaso, N., & Ranieri, V. (2025)** — *"Credible Variable Speed Limits for Improving Road Safety: A Case Study Based on Italian Two-Lane Rural Roads"*, **Sustainability**, 17(11), 4833.  
   - **Reference:** https://www.mdpi.com/2071-1050/17/11/4833 (`doi:10.3390/su17114833`)  
   - **Methodological Adaptation:** Grouping 100 m analysis segments into coherent continuous speed zones and credible highway-to-settlement transition zones rather than oscillating speed recommendations every 100 metres.

---

## 2. Road Design & Settlement Exposure (Module 2: RoadAudit)

3. **International Road Assessment Programme (iRAP / AiRAP / AusRAP)** — *iRAP Road Safety Toolkit & AiRAP Automated Infrastructure Assessment*.  
   - **References:** https://irap.org/airap/ and https://toolkit.irap.org/  
   - **Methodological Adaptation:** Attribute-based screening of carriageways (median separation, curvature, junction density, paved shoulders, pedestrian facilities) and treatment countermeasures.  
   - **Disclaimer:** SpeedTwin v9 is an academic/hackathon screening prototype and **does not claim official iRAP accreditation or certified Star Ratings**.
4. **Rural Highway Pedestrian Fatality & Population Exposure Research (Haryana, India)** — *"Estimation of pedestrian fatality rates along high-speed rural roads using high-resolution population density mapping in Haryana, India"*.  
   - **Note on Citation Verification:** While referenced in hackathon briefing materials under URL `pubmed.ncbi.nlm.nih.gov/41052409/`, direct public index resolution of that numeric ID was unconfirmed during offline/online verification; therefore, SpeedTwin cites the verified research methodology (high-resolution settlement frontage and rural ribbon-development pedestrian exposure along Indian highways) without fabricating bibliometric claims.

---

## 3. Low-Cost Enforcement & Smartphone ISA (Module 3: SpeedGuard)

5. **GUARDIA (Shubham Balasaheb Kumbhar)** — *Winner, ThinkSafe – A Road Safety Ideathon (MoRTH & CoERS, IIT Madras / MyGov)*.  
   - **Reference:** https://blog.mygov.in/winner-announcement-for-thinksafe-a-road-safety-ideathon/  
   - **Methodological Adaptation:** Low-cost software-driven safety patrol prioritisation and driver hazard awareness without expensive gantry hardware.
6. **Etika, A. A., Merat, N., & Carsten, O. (2021)** — *"Evaluating the effectiveness of a Smartphone speed limit advisory application: An on-road study in Port-Harcourt, Nigeria"*, **IATSS Research**, 45(2), 190–197.  
   - **Reference:** https://www.sciencedirect.com/science/article/pii/S0386111220300753 (`doi:10.1016/j.iatssr.2020.09.003`)  
   - **Methodological Adaptation:** Cooldown-gated smartphone Intelligent Speed Assistance (ISA) alerts distinguishing legal posted speed limits from advisory benchmarks to prevent driver alert fatigue.

---

## 4. Signage Inspection & Computer Vision (Module 4: SignAudit AI)

7. **Ertler, C., Mislej, J., Ollmann, T., Porzi, L., Neuhold, G., & Kuang, Y. (2020)** — *"The Mapillary Traffic Sign Dataset for Detection and Classification on a Global Scale"*, **ECCV 2020** (`mapillary.com/dataset/trafficsign`).  
   - **Licensing Safeguard:** MTSD carries a **CC-BY-NC-SA 4.0** non-commercial research licence. SpeedTwin v9 uses MTSD and **IRC:67** strictly as **taxonomic and methodological references** and runs **Apache-2.0 licensed** `@tensorflow-models/coco-ssd` (`lite_mobilenet_v2`) + `tesseract.js` v5 at runtime, paired with a mandatory human engineer verification gate.

---

## 5. Night Visibility & Passive Rural Delineation (Module 5: NightSight)

8. **Paul, A. B., & Arkatkar, S. (2025)** — *"Do Passive Traffic Safety Measures Influence Driver Compliance on Low-Volume Rural Roads? An Implementation Case Study from Gujarat, India"*, **Transportation Research Record**, 2679(6), 247–264.  
   - **Reference:** https://doi.org/10.1177/03611981251315694  
   - **Methodological Adaptation:** Prioritising cost-effective passive nighttime delineation (retroreflective curve chevrons, bi-directional reflective pavement studs, thermoplastic edge lines, and solar junction markers) alongside IRC:73 level-road Stopping Sight Distance (`d = v*t_r + v^2/(2*g*f)`) screening.
