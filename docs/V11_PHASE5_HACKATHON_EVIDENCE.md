# SpeedTwin V11 — IIT Madras Road Safety Hackathon Evidence Summary (Track 1)

**Problem Statement:** Track 1 — Safer Speeds on Rural Roads and Highways  
**Primary Pilot Corridors:** NH-332 (Koliyanur–Valavanur, `7.43 km`, `76` segments) & SH-58 (Chengalpattu–Thirukazhukundram, `10.45 km`, `106` segments)

| Judging Criterion | Evidence Delivered in SpeedTwin V11 (Phases 0–5) | Honest Evidence Level |
|---|---|---|
| **Road Safety Impact (25%)** | Addresses all 5 PS1 domains (Speed Management, RoadAudit, SpeedGuard, SignAudit AI, NightSight) + Budget Optimiser + Offline Predictive Rural Navigation; 5-level impact framework prevents inflated claims | Level 1–2 software & controlled benchmarks verified; Level 3–5 field trials planned |
| **Proof of Concept (20%)** | Full working MERN + React + MapLibre + Offline PWA stack (`194` registered API endpoints, real Service Worker + 9-store IndexedDB + `/offline` + `/field-validation`, zero-tile SVG offline fallback) | `IMPLEMENTED_AND_VERIFIED` |
| **Novelty & Innovation (10%)** | Adaptive per-hazard kinematic lookahead (IRC:73/67/AASHTO), uncertainty-gated selective decisions (proven by Config 7 ablation: prevents falsely clearing `103` unverified SH-58 segments), offline-first rural PWA + passenger field validation studio | `IMPLEMENTED_AND_VERIFIED` |
| **Technical Soundness (10%)** | `194` API endpoints, Wilson CIs, paired Wilcoxon signed-rank tests, Cohen's `κ`, cluster-bootstrap CIs, 1-to-1 hazard matching, 14-check non-destructive QC, self-approval block (`403`), SHA-256 package integrity, 7 automated test suites | `IMPLEMENTED_AND_VERIFIED` |
| **Problem Understanding & Evidence (10%)** | 182 real OSM rural segments enriched without fabricating missing attributes; 6 public dataset sources audited with strict circularity prevention; transparent disclosure of rural speed/lighting data gaps | `IMPLEMENTED_AND_VERIFIED` |
| **Feasibility & Pilot Readiness (10%)** | Zero paid hardware required (ordinary smartphone browser); licence-clean ODbL 1.0 offline packs (`~26–85 KB`); 4 step-by-step Tamil Nadu pilot plans (CIT Kundrathur → NH-332 → SH-58) + CSV templates | `IMPLEMENTED_REQUIRES_FIELD_VALIDATION` |
| **Demo Video (10%)** | Repeatable 2-minute offline NH-332 demo script + `/field-validation` intermittent-connectivity workflow with permanent `SIMULATED JOURNEY` honesty badge | Ready for recording |
| **Scalability & Cost (5%)** | Open-source MERN + ODbL 1.0 + zero third-party tile bulk downloads + lightweight `<100 KB` corridor packages scale across Tamil Nadu districts at minimal hosting cost | `IMPLEMENTED_AND_VERIFIED` |
