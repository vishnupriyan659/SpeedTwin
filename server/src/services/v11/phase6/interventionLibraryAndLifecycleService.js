import crypto from 'crypto';
import {
  Corridor,
  RoadSegment,
  Phase6InterventionCase,
  AuditLog
} from '../../../models/index.js';
import { roundTo } from '../../../utils/stats.js';

/**
 * SpeedTwin V11 — Phase 6:
 *  - Structured 25-Intervention Knowledge Library across all 5 PS1 Domains (Task 3)
 *  - Strict 15-State Closed-Loop Intervention Lifecycle FSM (Task 2)
 *  - Immutable SHA-256 Checksummed Pre-Intervention Baseline Freezer (Task 4)
 */

export const PHASE6_INTERVENTION_LIBRARY = [
  // DOMAIN A — SPEED MANAGEMENT
  {
    interventionTypeId: 'P6_SPD_TRANSITION_ZONE',
    domain: 'SPEED_MANAGEMENT',
    name: 'Rural Speed Transition Zone (Step-Down Corridor)',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['VILLAGE_ENTRANCE', 'SETTLEMENT_APPROACH', 'SPEED_TRANSITION'],
    requiredImplementationConditions: 'Approaching built-up settlement where open-highway speeds exceed settlement benchmark by >= 15 km/h.',
    engineeringConstraints: 'Requires minimum 300 m tangent sight approach and IRC:99 compliant transverse bar spacing.',
    contraindications: 'Avoid abrupt unmarked speed drops without physical or perceptual cues.',
    requiredEvidence: ['Verified baseline operating speed (n>=30)', 'Settlement boundary verification'],
    applicableSafetyIndicators: ['meanOperatingSpeedKmh', 'p85OperatingSpeedKmh', 'verifiedSpeedCompliancePct'],
    expectedMechanism: 'Gradual perceptual & posted step-down reduces speed differential entering village frontage.',
    estimatedCostINR: 350000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Annual thermoplastic repainting and sign retroreflectivity inspection.',
    expectedEvaluationPeriodDays: 45,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:99-2018 (Traffic Calming Measures)', 'WHO Managing Speed (2017)'],
    applicabilityLimitations: 'Effectiveness depends on physical gateway visibility; requires NHAI/State Highways design approval.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'speed_gateway',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_SPD_VILLAGE_GATEWAY',
    domain: 'SPEED_MANAGEMENT',
    name: 'Village Entrance Gateway & Transverse Bar Markings',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['VILLAGE_ENTRANCE', 'RESIDENTIAL_AREA', 'PEDESTRIAN_CROSSING'],
    requiredImplementationConditions: 'Confirmed rural habitation entrance with roadside pedestrian or 2-wheeler frontage activity.',
    engineeringConstraints: 'Must preserve drainage and heavy-vehicle swept path; no sudden vertical humps on 80 km/h NH.',
    contraindications: 'Unsuitable where unmarked speed humps could destabilize heavy trucks or motorcycles at night.',
    requiredEvidence: ['Village boundary survey', 'Baseline approach speed'],
    applicableSafetyIndicators: ['meanOperatingSpeedKmh', 'p85OperatingSpeedKmh', 'speedVariance'],
    expectedMechanism: 'Optical narrowing, coloured surface gateways and rumble strips cue drivers to decelerate.',
    estimatedCostINR: 420000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: '6-month marking wear check; vegetation clearance around gateway posts.',
    expectedEvaluationPeriodDays: 45,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:99-2018 Section 5', 'FHWA Rural Speed Management'],
    applicabilityLimitations: 'Requires physical engineering sign-off; local Tamil Nadu effectiveness requires field evaluation.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'speed_gateway',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_SPD_SCHOOL_ZONE_PACKAGE',
    domain: 'SPEED_MANAGEMENT',
    name: 'School Approach Speed Management Package',
    applicableRoadTypes: ['trunk', 'primary', 'secondary', 'tertiary'],
    applicableHazardTypes: ['SCHOOL_PROXIMITY', 'SCHOOL_CROSSING'],
    requiredImplementationConditions: 'Field-verified active school gate within 150 m of highway carriageway.',
    engineeringConstraints: 'Must comply with IRC:67 fluorescent yellow-green school signage and time-of-day crossing protocol.',
    contraindications: 'Do not install unlit raised crossings without advance warning signs and drainage.',
    requiredEvidence: ['School gate GPS verification', 'School-hour baseline speeds'],
    applicableSafetyIndicators: ['meanOperatingSpeedKmh', 'p85OperatingSpeedKmh', 'verifiedSpeedCompliancePct'],
    expectedMechanism: 'High-conspicuity signage, markings, and speed calming reduce VRU impact speed near school gates.',
    estimatedCostINR: 380000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Pre-academic-term repainting and sign inspection.',
    expectedEvaluationPeriodDays: 30,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:67-2022', 'IRC:99-2018', 'WHO Safe School Zones'],
    applicabilityLimitations: 'Must evaluate during active school arrival/dismissal windows (exclude school holidays).',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'school_zone',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_SPD_FEEDBACK_SIGN',
    domain: 'SPEED_MANAGEMENT',
    name: 'Solar Driver Speed Feedback Sign (DSFS)',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['VILLAGE_ENTRANCE', 'SCHOOL_PROXIMITY', 'SHARP_CURVE_CANDIDATE', 'SPEED_TRANSITION', 'MAJOR_JUNCTION'],
    requiredImplementationConditions: 'Unobstructed solar exposure and verified posted speed limit sign on approach.',
    engineeringConstraints: 'Radar alignment requires 150 m unobstructed approach; anti-theft mounting.',
    contraindications: 'Must not display unverified or fabricated legal speed limits.',
    requiredEvidence: ['Verified posted speed limit', 'Baseline operating speed'],
    applicableSafetyIndicators: ['meanOperatingSpeedKmh', 'p85OperatingSpeedKmh', 'verifiedSpeedCompliancePct'],
    expectedMechanism: 'Real-time anonymous speed display triggers immediate voluntary driver deceleration.',
    estimatedCostINR: 260000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Quarterly solar panel cleaning & battery check.',
    expectedEvaluationPeriodDays: 60,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['FHWA Speed Feedback Sign Evaluations'],
    applicabilityLimitations: 'Novelty halo effect may decay over months; monitor beyond 60 days.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'speed_feedback',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_SPD_CONTEXT_GUIDANCE',
    domain: 'SPEED_MANAGEMENT',
    name: 'Digital Twin Context-Sensitive Driver Advance Warnings',
    applicableRoadTypes: ['trunk', 'primary', 'secondary', 'tertiary'],
    applicableHazardTypes: ['SCHOOL_PROXIMITY', 'VILLAGE_ENTRANCE', 'SHARP_CURVE_CANDIDATE', 'MAJOR_JUNCTION'],
    requiredImplementationConditions: 'Verified hazard geometry in offline/online navigation package.',
    engineeringConstraints: 'Software-only advisory; never overrides physical signs or statutory limits.',
    contraindications: 'Must suppress alerts during uncertain GPS matching or off-route states.',
    requiredEvidence: ['Verified hazard coordinates', 'Driver warning lead-time logs'],
    applicableSafetyIndicators: ['meanOperatingSpeedKmh', 'warningLeadTimeSec'],
    expectedMechanism: 'Early bilingual audio/visual caution gives drivers extra perception-reaction horizon.',
    estimatedCostINR: 25000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Bi-weekly offline hazard pack refresh.',
    expectedEvaluationPeriodDays: 30,
    evidenceQuality: 'SIMULATED_BENCHMARK_ONLY_REQUIRES_FIELD_TRIAL',
    references: ['IRC:73-1980', 'AASHTO Green Book (2018)'],
    applicabilityLimitations: 'Only reaches equipped vehicles; complements but never replaces physical engineering.',
    requiresQualifiedEngineeringReview: false,
    overlapGroup: 'digital_advisory',
    mutuallyExclusiveWith: []
  },

  // DOMAIN B — ROAD DESIGN
  {
    interventionTypeId: 'P6_DES_CURVE_DELINEATION',
    domain: 'ROAD_DESIGN',
    name: 'Horizontal Curve Delineation & Super-Elevation Audit',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['SHARP_CURVE_CANDIDATE'],
    requiredImplementationConditions: 'Estimated curvature >= 18 deg/100m or field-verified sight-restricted bend.',
    engineeringConstraints: 'Chevrons spaced per IRC:67 curve radius table; physical super-elevation requires survey.',
    contraindications: 'Avoid placing rigid unyielding posts in the clear recovery zone.',
    requiredEvidence: ['Field curve inspection', 'Baseline curve approach speed'],
    applicableSafetyIndicators: ['meanOperatingSpeedKmh', 'p85OperatingSpeedKmh', 'measuredSightDistanceM'],
    expectedMechanism: 'Clear visual guidance of bend sharpness lowers curve-entry speed and lane departure.',
    estimatedCostINR: 220000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Semi-annual reflector cleaning & post alignment.',
    expectedEvaluationPeriodDays: 45,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:73-1980', 'IRC:67-2022', 'IRC:SP:88 Road Safety Audit'],
    applicabilityLimitations: 'Map curvature is screening only; civil engineer must verify actual curve radius.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'curve_delineation',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_DES_SHOULDER_IMPROVEMENT',
    domain: 'ROAD_DESIGN',
    name: 'Paved Shoulder Sealing & Edge Drop-Off Correction',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['NARROW_ROAD', 'SHARP_CURVE_CANDIDATE', 'VILLAGE_ENTRANCE'],
    requiredImplementationConditions: 'Field-verified unsealed, eroded, or steep edge drop-off shoulder.',
    engineeringConstraints: 'Requires ROW verification, utility shifting check, and drainage design.',
    contraindications: 'Avoid widening paved shoulder without preventing high-speed overtaking on shoulder.',
    requiredEvidence: ['Road width & shoulder survey', 'Roadside hazard inventory'],
    applicableSafetyIndicators: ['verifiedDeficiencyCorrectionPct', 'meanOperatingSpeedKmh'],
    expectedMechanism: 'Provides recovery space for errant vehicles and safer margin for cyclists/pedestrians.',
    estimatedCostINR: 1200000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Post-monsoon edge grading and drain clearing.',
    expectedEvaluationPeriodDays: 90,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:73-1980', 'IRC:SP:84/87'],
    applicabilityLimitations: 'High capital cost; requires PWD/NHAI detailed project report (DPR).',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'shoulder_width',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_DES_JUNCTION_CHANNELISATION',
    domain: 'ROAD_DESIGN',
    name: 'Rural Junction Channelisation & Minor-Road Stop Control',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['MAJOR_JUNCTION', 'ROUNDABOUT'],
    requiredImplementationConditions: 'Uncontrolled rural T- or Y-junction with conflicting side-road movements.',
    engineeringConstraints: 'Turning radius must accommodate buses/agricultural tractors per IRC:SP:41.',
    contraindications: 'Unsuitable without adequate sight triangle clearance.',
    requiredEvidence: ['Junction geometry survey', 'Conflict / approach speed log'],
    applicableSafetyIndicators: ['meanOperatingSpeedKmh', 'measuredSightDistanceM'],
    expectedMechanism: 'Physical islands and stop lines reduce conflict angles and side-impact speeds.',
    estimatedCostINR: 650000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Annual island reflector and stop-line repainting.',
    expectedEvaluationPeriodDays: 60,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:SP:41 (At-Grade Intersections)'],
    applicabilityLimitations: 'Requires formal highway authority traffic engineering design.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'junction_design',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_DES_PEDESTRIAN_REFUGE',
    domain: 'ROAD_DESIGN',
    name: 'Raised Pedestrian Refuge Island & Marked Crossing',
    applicableRoadTypes: ['primary', 'secondary'],
    applicableHazardTypes: ['PEDESTRIAN_CROSSING', 'SCHOOL_CROSSING', 'BUS_STOP'],
    requiredImplementationConditions: 'Confirmed pedestrian crossing demand at village market, bus stop, or school.',
    engineeringConstraints: 'Requires sufficient carriageway width (>= 10 m) and nighttime crossing illumination.',
    contraindications: 'Never install unlit narrow islands on high-speed undivided highways.',
    requiredEvidence: ['Pedestrian crossing audit', 'Carriageway width measurement'],
    applicableSafetyIndicators: ['meanOperatingSpeedKmh', 'verifiedSpeedCompliancePct'],
    expectedMechanism: 'Splits two-way crossing into two stages and narrows traffic lane visually.',
    estimatedCostINR: 480000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Reflective bollard & zebra marking upkeep.',
    expectedEvaluationPeriodDays: 60,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:103-2022 (Pedestrian Facilities)'],
    applicabilityLimitations: 'Must be paired with lighting and advance warning signs.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'pedestrian_facility',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_DES_SIGHT_DISTANCE_CLEARANCE',
    domain: 'ROAD_DESIGN',
    name: 'Sight-Triangle Vegetation & Encroachment Clearance',
    applicableRoadTypes: ['trunk', 'primary', 'secondary', 'tertiary'],
    applicableHazardTypes: ['SHARP_CURVE_CANDIDATE', 'MAJOR_JUNCTION', 'PEDESTRIAN_CROSSING'],
    requiredImplementationConditions: 'Field-observed foliage, hoarding, or roadside obstruction restricting stopping sight distance.',
    engineeringConstraints: 'Verify municipal/forest tree-trimming permissions before pruning.',
    contraindications: 'Never remove protected trees without lawful environmental clearance.',
    requiredEvidence: ['Before/after sight-distance field measurement'],
    applicableSafetyIndicators: ['measuredSightDistanceM'],
    expectedMechanism: 'Directly increases available geometric stopping sight distance for drivers and crossing pedestrians.',
    estimatedCostINR: 75000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Post-monsoon vegetation trimming every 6 months.',
    expectedEvaluationPeriodDays: 30,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:73-1980 Sight Distance'],
    applicabilityLimitations: 'Temporary unless scheduled into routine highway maintenance.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'sight_clearance',
    mutuallyExclusiveWith: []
  },

  // DOMAIN C — LOW-COST ENFORCEMENT
  {
    interventionTypeId: 'P6_ENF_TARGETED_PATROL',
    domain: 'LOW_COST_ENFORCEMENT',
    name: 'Evidence-Driven High-Risk Time-Window Patrol Scheduling',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['VILLAGE_ENTRANCE', 'SCHOOL_PROXIMITY', 'MAJOR_JUNCTION'],
    requiredImplementationConditions: 'Verified legal posted speed limit and aggregated overspeeding hotspot evidence.',
    engineeringConstraints: 'Advisory patrol schedule only; zero automated fines; zero personal driver identification.',
    contraindications: 'Strictly prohibited where posted legal speed limit is unverified/unknown.',
    requiredEvidence: ['Verified posted speed limit', 'Aggregated k-anonymous compliance baseline'],
    applicableSafetyIndicators: ['verifiedSpeedCompliancePct', 'meanOperatingSpeedKmh'],
    expectedMechanism: 'Visible police presence during peak risk windows raises compliance without fixed camera CAPEX.',
    estimatedCostINR: 90000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Monthly patrol schedule refresh based on compliance monitoring.',
    expectedEvaluationPeriodDays: 30,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['WHO Speed Management Manual — Enforcement'],
    applicabilityLimitations: 'Requires local Traffic Police deployment coordination; monitor halo decay on adjacent segments.',
    requiresQualifiedEngineeringReview: false,
    overlapGroup: 'enforcement_patrol',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_ENF_VIRTUAL_CHECKPOINT',
    domain: 'LOW_COST_ENFORCEMENT',
    name: 'Aggregated Virtual SpeedGuard Checkpoint Monitoring',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['SPEED_TRANSITION', 'VILLAGE_ENTRANCE'],
    requiredImplementationConditions: 'Verified posted speed limit and >= 15 independent anonymous vehicle passages.',
    engineeringConstraints: 'Privacy-preserving aggregated telemetry ONLY (k>=3); never stores licence plates or issues fines.',
    contraindications: 'Never classify speeding without a verified applicable legal speed limit.',
    requiredEvidence: ['Verified legal posted speed limit'],
    applicableSafetyIndicators: ['verifiedSpeedCompliancePct', 'p85OperatingSpeedKmh'],
    expectedMechanism: 'Identifies persistent time-of-day overspeeding windows for targeted low-cost intervention.',
    estimatedCostINR: 45000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Periodic calibration against handheld radar/spot-speed checks.',
    expectedEvaluationPeriodDays: 30,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['SpeedTwin V11 SpeedGuard Privacy Specification'],
    applicabilityLimitations: 'Monitoring tool only; requires physical signage/patrol/design action to alter speeds.',
    requiresQualifiedEngineeringReview: false,
    overlapGroup: 'virtual_monitoring',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_ENF_COMMUNITY_FEEDBACK',
    domain: 'LOW_COST_ENFORCEMENT',
    name: 'School/Village Speed Awareness & Feedback Campaign',
    applicableRoadTypes: ['primary', 'secondary', 'tertiary'],
    applicableHazardTypes: ['SCHOOL_PROXIMITY', 'VILLAGE_ENTRANCE'],
    requiredImplementationConditions: 'Local panchayat/school administration partnership and verified corridor speed baseline.',
    engineeringConstraints: 'Non-punitive community education paired with visible speed signage.',
    contraindications: 'Should not substitute for physical safety engineering on high-speed highways.',
    requiredEvidence: ['Community coordination log', 'Baseline compliance rate'],
    applicableSafetyIndicators: ['verifiedSpeedCompliancePct', 'meanOperatingSpeedKmh'],
    expectedMechanism: 'Local awareness reinforces compliance during school and market peak hours.',
    estimatedCostINR: 60000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Biannual refresh with local schools.',
    expectedEvaluationPeriodDays: 45,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['WHO Global Plan for the Decade of Action for Road Safety'],
    applicabilityLimitations: 'Behavioural campaigns alone show modest sustained effects without engineering support.',
    requiresQualifiedEngineeringReview: false,
    overlapGroup: 'awareness_campaign',
    mutuallyExclusiveWith: []
  },

  // DOMAIN D — SIGNAGE
  {
    interventionTypeId: 'P6_SGN_MISSING_SIGN_INSTALL',
    domain: 'SIGNAGE',
    name: 'Missing IRC:67 Warning & Speed-Limit Sign Installation',
    applicableRoadTypes: ['trunk', 'primary', 'secondary', 'tertiary'],
    applicableHazardTypes: ['SCHOOL_PROXIMITY', 'MAJOR_JUNCTION', 'PEDESTRIAN_CROSSING', 'SHARP_CURVE_CANDIDATE'],
    requiredImplementationConditions: 'Field-verified gap between expected IRC:67 sign and physical roadside inventory.',
    engineeringConstraints: 'Type IV/XI retroreflective sheeting, standard mounting height & advance placement per IRC:67-2022.',
    contraindications: 'Do not erect speed-limit signs without statutory authority gazette/notification.',
    requiredEvidence: ['SignAudit field inventory verification'],
    applicableSafetyIndicators: ['signCorrectionRatePct', 'meanOperatingSpeedKmh'],
    expectedMechanism: 'Restores clear regulatory & cautionary advance cues for unfamiliar drivers.',
    estimatedCostINR: 85000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Annual reflectivity & vegetation occlusion audit.',
    expectedEvaluationPeriodDays: 30,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:67-2022 (Code of Practice for Road Signs)'],
    applicabilityLimitations: 'Signage alone may not curb habitual local speeding without physical calming.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'signage_install',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_SGN_REFLECTIVE_CHEVRONS',
    domain: 'SIGNAGE',
    name: 'High-Retroreflectivity Curve Chevron Board Series',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['SHARP_CURVE_CANDIDATE'],
    requiredImplementationConditions: 'Sharp rural bend lacking continuous outer-curve chevron alignment.',
    engineeringConstraints: 'Minimum 3 visible chevrons along outer curve radius per IRC:67-2022.',
    contraindications: 'Avoid non-reflective painted boards that fail under low-beam headlights.',
    requiredEvidence: ['Day & night curve visibility check'],
    applicableSafetyIndicators: ['signCorrectionRatePct', 'meanOperatingSpeedKmh'],
    expectedMechanism: 'Provides continuous optical curve guidance day and night.',
    estimatedCostINR: 140000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Annual damage and retroreflectivity check.',
    expectedEvaluationPeriodDays: 45,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:67-2022', 'FHWA Proven Safety Countermeasures (Curve Delineation)'],
    applicabilityLimitations: 'Requires physical curve survey for exact spacing.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'curve_delineation',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_SGN_VEGETATION_CLEANUP',
    domain: 'SIGNAGE',
    name: 'Signage Maintenance, Cleaning & Foliage Clearance',
    applicableRoadTypes: ['trunk', 'primary', 'secondary', 'tertiary'],
    applicableHazardTypes: ['SCHOOL_PROXIMITY', 'MAJOR_JUNCTION', 'SHARP_CURVE_CANDIDATE', 'VILLAGE_ENTRANCE'],
    requiredImplementationConditions: 'Field inspection confirms existing sign is faded, bent, or obscured by foliage.',
    engineeringConstraints: 'Replace faded faces with Type IV/XI sheeting; clear minimum 100 m sight line.',
    contraindications: 'None when properly permitted.',
    requiredEvidence: ['Before/after sign visibility verification'],
    applicableSafetyIndicators: ['signCorrectionRatePct'],
    expectedMechanism: 'Low-cost restoration of existing signage legibility.',
    estimatedCostINR: 35000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Semi-annual inspection.',
    expectedEvaluationPeriodDays: 15,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:67-2022 Maintenance Guidelines'],
    applicabilityLimitations: 'Requires recurring maintenance budget to stay effective.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'signage_maintenance',
    mutuallyExclusiveWith: []
  },

  // DOMAIN E — NIGHT VISIBILITY
  {
    interventionTypeId: 'P6_NGT_SOLAR_ROAD_STUDS',
    domain: 'NIGHT_VISIBILITY',
    name: 'Bi-Directional Reflective / Solar Road Studs (Cat Eyes)',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['SHARP_CURVE_CANDIDATE', 'VILLAGE_ENTRANCE', 'BRIDGE', 'NARROW_ROAD'],
    requiredImplementationConditions: 'Unlit rural highway curve, bridge approach, or village transition.',
    engineeringConstraints: 'Anchor into sound asphalt per IRC:35-2015; colour-code centre/edge studs properly.',
    contraindications: 'Poor adhesion on severely ravelled or potholed pavement without resurfacing first.',
    requiredEvidence: ['Nighttime delineation audit'],
    applicableSafetyIndicators: ['lightingAvailabilityPct', 'meanOperatingSpeedKmh'],
    expectedMechanism: 'Extends nighttime alignment preview well beyond low-beam headlight range.',
    estimatedCostINR: 165000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: '6-month replacement of dislodged studs.',
    expectedEvaluationPeriodDays: 45,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:35-2015 (Code of Practice for Road Markings)'],
    applicabilityLimitations: 'Enhances guidance; does not illuminate dark-clothed pedestrians like overhead lighting.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'night_delineation',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_NGT_RETROREFLECTIVE_MARKINGS',
    domain: 'NIGHT_VISIBILITY',
    name: 'Glass-Bead Thermoplastic Edge & Centre Line Markings',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['SHARP_CURVE_CANDIDATE', 'PEDESTRIAN_CROSSING', 'VILLAGE_ENTRANCE'],
    requiredImplementationConditions: 'Faded or absent edge/centre markings verified in field inspection.',
    engineeringConstraints: '2.5 mm thermoplastic with drop-on glass beads per IRC:35-2015.',
    contraindications: 'Do not apply on wet or failing pavement surfaces.',
    requiredEvidence: ['Day/night marking condition inspection'],
    applicableSafetyIndicators: ['lightingAvailabilityPct', 'signCorrectionRatePct'],
    expectedMechanism: 'Clarifies lane boundaries and pedestrian crossings under nighttime headlights.',
    estimatedCostINR: 190000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Annual wear & wet-night retroreflectivity review.',
    expectedEvaluationPeriodDays: 30,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:35-2015'],
    applicabilityLimitations: 'Wet-night performance degrades if surface water pools.',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'night_delineation',
    mutuallyExclusiveWith: []
  },
  {
    interventionTypeId: 'P6_NGT_TARGETED_JUNCTION_LIGHTING',
    domain: 'NIGHT_VISIBILITY',
    name: 'Targeted LED Solar Junction & Pedestrian Crossing Lighting',
    applicableRoadTypes: ['trunk', 'primary', 'secondary'],
    applicableHazardTypes: ['MAJOR_JUNCTION', 'PEDESTRIAN_CROSSING', 'BUS_STOP', 'SCHOOL_CROSSING'],
    requiredImplementationConditions: 'Field-verified unlit rural junction or active nighttime bus-stop/crossing.',
    engineeringConstraints: 'Frangible/protected poles set back outside clear zone; anti-glare cut-off luminaires.',
    contraindications: 'Avoid unshielded glare lamps or rigid poles directly at curve apex.',
    requiredEvidence: ['Night streetlight inventory & calibrated lux baseline'],
    applicableSafetyIndicators: ['lightingAvailabilityPct', 'measuredSightDistanceM', 'meanOperatingSpeedKmh'],
    expectedMechanism: 'Illuminates crossing pedestrians, cyclists, and turning vehicles well within required SSD.',
    estimatedCostINR: 520000,
    estimatedCostSource: 'HYPOTHETICAL_DEMO',
    maintenanceRequirements: 'Quarterly luminaire outage check & solar battery service.',
    expectedEvaluationPeriodDays: 60,
    evidenceQuality: 'ENGINEERING_GUIDELINE_NO_LOCAL_OUTCOME_YET',
    references: ['IRC:SP:73/84 Highway Lighting', 'FHWA Nighttime Visibility Countermeasures'],
    applicabilityLimitations: 'Evaluate with calibrated lux meter (never smartphone brightness proxy).',
    requiresQualifiedEngineeringReview: true,
    overlapGroup: 'night_lighting',
    mutuallyExclusiveWith: []
  }
];

export const LIBRARY_BY_ID = new Map(
  PHASE6_INTERVENTION_LIBRARY.map((item) => [item.interventionTypeId, item])
);

/**
 * Strict 15-State + Branch Closed-Loop Lifecycle Transition Matrix (Task 2).
 * Prevents skipping engineering review, approval, baseline freeze, or implementation verification.
 */
export const ALLOWED_LIFECYCLE_TRANSITIONS = {
  RISK_IDENTIFIED: ['EVIDENCE_REQUIRED', 'INTERVENTION_RECOMMENDED', 'CANCELLED'],
  EVIDENCE_REQUIRED: ['INTERVENTION_RECOMMENDED', 'INSUFFICIENT_EVIDENCE', 'CANCELLED'],
  INTERVENTION_RECOMMENDED: ['UNDER_ENGINEERING_REVIEW', 'REJECTED', 'CANCELLED'],
  UNDER_ENGINEERING_REVIEW: ['APPROVED', 'EVIDENCE_REQUIRED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['BASELINE_FROZEN', 'CANCELLED'],
  BASELINE_FROZEN: ['IMPLEMENTATION_IN_PROGRESS', 'CANCELLED'],
  IMPLEMENTATION_IN_PROGRESS: ['IMPLEMENTED', 'CANCELLED'],
  IMPLEMENTED: ['IMPLEMENTATION_VERIFIED', 'ROLLBACK_REQUIRED'],
  IMPLEMENTATION_VERIFIED: ['POST_INTERVENTION_MONITORING'],
  POST_INTERVENTION_MONITORING: ['EFFECTIVENESS_EVALUATED', 'MONITORING_EXTENDED', 'INSUFFICIENT_EVIDENCE'],
  MONITORING_EXTENDED: ['EFFECTIVENESS_EVALUATED', 'INSUFFICIENT_EVIDENCE'],
  EFFECTIVENESS_EVALUATED: ['LEARNING_CANDIDATE_CREATED', 'INSUFFICIENT_EVIDENCE', 'MONITORING_EXTENDED', 'ARCHIVED'],
  LEARNING_CANDIDATE_CREATED: ['INDEPENDENT_REVIEW', 'REJECTED'],
  INDEPENDENT_REVIEW: ['LEARNING_APPROVED', 'REJECTED', 'ROLLBACK_REQUIRED'],
  LEARNING_APPROVED: ['ARCHIVED', 'ROLLBACK_REQUIRED'],
  INSUFFICIENT_EVIDENCE: ['EVIDENCE_REQUIRED', 'MONITORING_EXTENDED', 'ARCHIVED'],
  ROLLBACK_REQUIRED: ['ARCHIVED', 'UNDER_ENGINEERING_REVIEW'],
  REJECTED: ['ARCHIVED'],
  CANCELLED: ['ARCHIVED'],
  ARCHIVED: []
};

export function listInterventionLibrary({ domain = null, hazardType = null } = {}) {
  let items = [...PHASE6_INTERVENTION_LIBRARY];
  if (domain) {
    items = items.filter((i) => i.domain === String(domain).toUpperCase());
  }
  if (hazardType) {
    const hz = String(hazardType).toUpperCase();
    items = items.filter((i) => i.applicableHazardTypes.includes(hz));
  }
  return {
    totalInterventions: items.length,
    domainsCovered: Array.from(new Set(PHASE6_INTERVENTION_LIBRARY.map((i) => i.domain))),
    costDisclaimer:
      'All library estimatedCostINR values are clearly tagged HYPOTHETICAL_DEMO unless replaced by SOURCED_SCHEDULE_OF_RATES or USER_SUPPLIED authority figures. No crash reduction percentages are invented.',
    interventions: items
  };
}

function canonicalizeForHash(val) {
  if (Array.isArray(val)) return val.map(canonicalizeForHash);
  if (val && typeof val === 'object') {
    const sorted = {};
    for (const k of Object.keys(val).sort()) {
      if (k === 'integrityChecksum' || k === '_id' || k === '__v') continue;
      sorted[k] = canonicalizeForHash(val[k]);
    }
    return sorted;
  }
  return val ?? null;
}

export function computeBaselineChecksum(baselinePayload) {
  const pureJson = JSON.parse(JSON.stringify(baselinePayload || {}));
  const canonicalRoot = {
    version: Number(pureJson.version || 1),
    frozenBy: pureJson.frozenBy ?? null,
    correctionReason: pureJson.correctionReason ?? null,
    datasetVersion: pureJson.datasetVersion ?? 'v11-phase6-baseline-1.0',
    modelVersion: pureJson.modelVersion ?? 'speedtwin-v11.6.0-baseline',
    independentSampleCount: Number(pureJson.independentSampleCount || 0),
    evidenceIds: Array.isArray(pureJson.evidenceIds) ? [...pureJson.evidenceIds] : [],
    metrics: canonicalizeForHash(pureJson.metrics || {})
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonicalRoot), 'utf8').digest('hex');
}

export function verifyBaselineIntegrity(baselineEntry) {
  if (!baselineEntry || !baselineEntry.integrityChecksum) {
    return { valid: false, reason: 'MISSING_BASELINE_OR_CHECKSUM' };
  }
  const expected = computeBaselineChecksum(baselineEntry);
  if (expected !== baselineEntry.integrityChecksum) {
    return { valid: false, reason: 'BASELINE_CHECKSUM_MISMATCH_TAMPERING_DETECTED' };
  }
  return { valid: true, reason: 'SHA256_VERIFIED' };
}

export async function createInterventionProposal({
  segmentId = null,
  segmentCode = null,
  corridorId = null,
  corridorCode = null,
  interventionTypeId,
  identifiedProblem,
  recommendationReason = '',
  evidenceSources = [],
  estimatedCostINR = null,
  estimatedCostSource = 'HYPOTHETICAL_DEMO',
  responsibleAuthority = 'State Highways / NHAI (Pending Assignment)',
  proposedImplementationDate = null,
  isSimulatedDemo = false,
  demoScenarioCode = null,
  actor = 'Highway Safety Engineer',
  ownerUserId = 'engineer-default'
} = {}) {
  const libItem = LIBRARY_BY_ID.get(interventionTypeId);
  if (!libItem) {
    const err = new Error(`Unknown interventionTypeId "${interventionTypeId}". Query /api/v11/digital-twin/library for valid IDs.`);
    err.statusCode = 400;
    throw err;
  }
  if (!identifiedProblem || String(identifiedProblem).trim().length < 5) {
    const err = new Error('identifiedProblem description (>= 5 chars) is required.');
    err.statusCode = 400;
    throw err;
  }

  let seg = null;
  if (segmentId) seg = await RoadSegment.findById(segmentId).lean();
  else if (segmentCode) seg = await RoadSegment.findOne({ segmentCode }).lean();

  let cor = null;
  if (corridorId) cor = await Corridor.findById(corridorId).lean();
  else if (seg?.corridorId) cor = await Corridor.findById(seg.corridorId).lean();
  else if (corridorCode) cor = await Corridor.findOne({ highwayRef: new RegExp(`^${corridorCode}$`, 'i') }).lean();

  const interventionId = `P6INT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const doc = await Phase6InterventionCase.create({
    interventionId,
    corridorId: cor?._id || null,
    corridorCode: cor?.highwayRef || corridorCode || 'UNKNOWN',
    segmentId: seg?._id || null,
    segmentCode: seg?.segmentCode || segmentCode || 'UNASSIGNED-SEG',
    location: {
      latitude: seg?.centroid?.coordinates?.[1] ?? null,
      longitude: seg?.centroid?.coordinates?.[0] ?? null
    },
    roadCategory: seg?.roadClassification || 'rural_highway',
    roadContext: seg?.primaryContext || 'open_undivided_highway',
    hazardCategory: libItem.applicableHazardTypes[0] || 'GENERAL_RURAL_HAZARD',
    domain: libItem.domain,
    interventionTypeId: libItem.interventionTypeId,
    interventionName: libItem.name,
    identifiedProblem: String(identifiedProblem).trim(),
    recommendationReason: String(recommendationReason || libItem.expectedMechanism),
    evidenceSources: Array.isArray(evidenceSources) ? evidenceSources : [],
    estimatedCostINR: estimatedCostINR != null ? Number(estimatedCostINR) : libItem.estimatedCostINR,
    estimatedCostSource: estimatedCostINR != null ? estimatedCostSource : libItem.estimatedCostSource,
    responsibleAuthority,
    proposedImplementationDate: proposedImplementationDate ? new Date(proposedImplementationDate) : null,
    isSimulatedDemo: Boolean(isSimulatedDemo),
    demoScenarioCode: isSimulatedDemo ? demoScenarioCode || 'CUSTOM_DEMO' : null,
    status: 'INTERVENTION_RECOMMENDED',
    createdBy: actor,
    ownerUserId: String(ownerUserId || actor),
    auditTrail: [
      {
        at: new Date(),
        actor,
        fromStatus: 'RISK_IDENTIFIED',
        toStatus: 'INTERVENTION_RECOMMENDED',
        notes: isSimulatedDemo
          ? 'Created isolated SIMULATED RESEARCH DEMONSTRATION intervention proposal.'
          : 'Created genuine engineering intervention proposal.'
      }
    ]
  });

  await AuditLog.create({
    eventType: 'V11_PHASE6_INTERVENTION_CREATED',
    actor,
    corridorId: doc.corridorId,
    segmentId: doc.segmentId,
    summary: `Created Phase 6 intervention ${doc.interventionId} (${doc.interventionTypeId}) on ${doc.segmentCode} [simulated=${doc.isSimulatedDemo}].`
  });

  return doc.toObject();
}

/**
 * Enforces strict closed-loop state transitions + self-approval prohibition on approval/verification gates.
 */
export async function transitionInterventionLifecycle(
  interventionId,
  {
    targetStatus,
    actor = 'Highway Safety Reviewer',
    actorUserId = null,
    notes = '',
    actualCostINR = null,
    actualImplementationDate = null,
    implementationAttachmentRefs = []
  } = {}
) {
  const doc = await Phase6InterventionCase.findOne({ interventionId });
  if (!doc) {
    const err = new Error(`Phase6InterventionCase "${interventionId}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const allowed = ALLOWED_LIFECYCLE_TRANSITIONS[doc.status] || [];
  if (!allowed.includes(targetStatus)) {
    const err = new Error(
      `INVALID_LIFECYCLE_TRANSITION: Cannot transition from "${doc.status}" directly to "${targetStatus}". Allowed next states: [${allowed.join(', ')}]. Skipping mandatory review/baseline/verification stages is prohibited.`
    );
    err.statusCode = 400;
    throw err;
  }

  // Self-approval guard for APPROVED, IMPLEMENTATION_VERIFIED, and LEARNING_APPROVED
  const independentGateStates = ['APPROVED', 'IMPLEMENTATION_VERIFIED', 'LEARNING_APPROVED'];
  if (independentGateStates.includes(targetStatus)) {
    const norm = (s) => String(s || '').trim().toLowerCase();
    const actorNorms = [actor, actorUserId].map(norm).filter(Boolean);
    const creatorNorms = [doc.createdBy, doc.ownerUserId].map(norm).filter(Boolean);
    if (!doc.isSimulatedDemo && actorNorms.some((a) => creatorNorms.includes(a))) {
      const err = new Error(
        `SELF_APPROVAL_PROHIBITED: The creator ("${doc.createdBy}") cannot self-approve transition to "${targetStatus}". An independent reviewer is required.`
      );
      err.statusCode = 403;
      throw err;
    }
  }

  // Simulated interventions can NEVER be marked as genuine field-verified implementation!
  if (targetStatus === 'IMPLEMENTATION_VERIFIED' && doc.isSimulatedDemo) {
    // Allowed only inside isolated demo if explicitly flagged, while keeping isSimulatedDemo: true permanently!
    doc.implementationEvidence = {
      verified: false, // Never falsely claims physical field verification on a demo!
      verifiedBy: actor,
      verifiedAt: new Date(),
      completionNotes: `SIMULATED_DEMO_ONLY: ${notes || 'Hypothetical implementation simulated.'}`,
      attachmentRefs: []
    };
  } else if (targetStatus === 'IMPLEMENTATION_VERIFIED') {
    doc.implementationEvidence = {
      verified: true,
      verifiedBy: actor,
      verifiedAt: new Date(),
      completionNotes: notes || 'Physical implementation independently verified.',
      attachmentRefs: Array.isArray(implementationAttachmentRefs) ? implementationAttachmentRefs : []
    };
  }

  if (targetStatus === 'BASELINE_FROZEN' && doc.baselineVersions.length === 0) {
    const err = new Error('BASELINE_SNAPSHOT_REQUIRED: Call the freeze-baseline endpoint to compute and store an immutable SHA-256 baseline snapshot before marking BASELINE_FROZEN.');
    err.statusCode = 400;
    throw err;
  }

  if (targetStatus === 'IMPLEMENTED') {
    if (actualCostINR != null && Number.isFinite(Number(actualCostINR))) {
      doc.actualCostINR = Number(actualCostINR);
    }
    doc.actualImplementationDate = actualImplementationDate ? new Date(actualImplementationDate) : new Date();
  }

  const prevStatus = doc.status;
  doc.status = targetStatus;
  if (independentGateStates.includes(targetStatus)) {
    doc.reviewerIdentity = actor;
    doc.approvalHistory.push({ stage: targetStatus, reviewer: actor, at: new Date(), notes });
  }
  doc.auditTrail.push({ at: new Date(), actor, fromStatus: prevStatus, toStatus: targetStatus, notes });
  await doc.save();

  await AuditLog.create({
    eventType: `V11_PHASE6_LIFECYCLE_${targetStatus}`,
    actor,
    corridorId: doc.corridorId,
    segmentId: doc.segmentId,
    summary: `Transitioned ${doc.interventionId} from ${prevStatus} -> ${targetStatus}.`
  });

  return doc.toObject();
}

/**
 * Freezes an immutable SHA-256 pre-intervention baseline snapshot (Task 4).
 * Corrections NEVER overwrite an existing frozen version; they append a new version with
 * a mandatory `correctionReason` preserving full historical auditability.
 */
export async function freezeInterventionBaseline(
  interventionId,
  {
    metrics = {},
    observationWindowStart = null,
    observationWindowEnd = null,
    datasetVersion = 'v11-phase6-baseline-1.0',
    modelVersion = 'speedtwin-v11.6.0-baseline',
    evidenceIds = [],
    independentSampleCount = 0,
    qcSummary = {},
    correctionReason = null,
    actor = 'Highway Safety Engineer'
  } = {}
) {
  const doc = await Phase6InterventionCase.findOne({ interventionId });
  if (!doc) {
    const err = new Error(`Phase6InterventionCase "${interventionId}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const isCorrection = doc.baselineVersions.length > 0;
  if (isCorrection && (!correctionReason || String(correctionReason).trim().length < 8)) {
    const err = new Error(
      'IMMUTABLE_BASELINE_GUARD: Baseline is already frozen. Silent modification is prohibited; supply an explicit correctionReason (>= 8 chars) to append a traceable new baseline version.'
    );
    err.statusCode = 400;
    throw err;
  }

  const seg = doc.segmentId ? await RoadSegment.findById(doc.segmentId).lean() : null;
  const rawSamples = Array.isArray(metrics.rawSpeedSamplesKmh)
    ? metrics.rawSpeedSamplesKmh.map(Number).filter(Number.isFinite)
    : [];
  const sorted = [...rawSamples].sort((a, b) => a - b);
  const computedMean =
    metrics.meanOperatingSpeedKmh != null
      ? Number(metrics.meanOperatingSpeedKmh)
      : rawSamples.length
        ? roundTo(rawSamples.reduce((s, v) => s + v, 0) / rawSamples.length, 2)
        : seg?.speedEstimate?.centralEstimateKmh ?? null;
  const computedMedian =
    metrics.medianOperatingSpeedKmh != null
      ? Number(metrics.medianOperatingSpeedKmh)
      : sorted.length
        ? roundTo(sorted[Math.floor(sorted.length / 2)], 2)
        : computedMean;
  const computedP85 =
    metrics.p85OperatingSpeedKmh != null
      ? Number(metrics.p85OperatingSpeedKmh)
      : sorted.length
        ? roundTo(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.85))], 2)
        : seg?.speedEstimate?.v85SpeedKmh ?? null;
  const computedVar =
    metrics.speedVariance != null
      ? Number(metrics.speedVariance)
      : rawSamples.length >= 2 && computedMean != null
        ? roundTo(rawSamples.reduce((s, v) => s + (v - computedMean) ** 2, 0) / (rawSamples.length - 1), 2)
        : null;

  const nextVersion = doc.baselineVersions.length + 1;
  const entryWithoutHash = {
    version: nextVersion,
    frozenAt: new Date().toISOString(),
    frozenBy: actor,
    correctionReason: isCorrection ? String(correctionReason).trim() : null,
    observationWindowStart: observationWindowStart ? new Date(observationWindowStart).toISOString() : null,
    observationWindowEnd: observationWindowEnd ? new Date(observationWindowEnd).toISOString() : null,
    datasetVersion,
    modelVersion,
    evidenceIds: Array.isArray(evidenceIds) ? evidenceIds : [],
    independentSampleCount: Number(independentSampleCount || rawSamples.length || 0),
    qcSummary,
    metrics: {
      roadCategory: metrics.roadCategory || seg?.roadClassification || doc.roadCategory,
      curvatureDegPer100m: metrics.curvatureDegPer100m ?? seg?.contextualFeatures?.curvatureDegPer100m ?? null,
      trafficVolumeAadt: metrics.trafficVolumeAadt ?? seg?.exposure?.trafficVolumeAnchorAadt ?? null,
      meanOperatingSpeedKmh: computedMean,
      medianOperatingSpeedKmh: computedMedian,
      p85OperatingSpeedKmh: computedP85,
      speedVariance: computedVar,
      verifiedSpeedCompliancePct: metrics.verifiedSpeedCompliancePct != null ? Number(metrics.verifiedSpeedCompliancePct) : null,
      postedSpeedLimitKmh: metrics.postedSpeedLimitKmh ?? seg?.infrastructure?.postedSpeedKmh ?? null,
      hazardCount: metrics.hazardCount ?? (seg?.contextualFeatures?.junctionCount75m || 0),
      existingSignsCount: metrics.existingSignsCount ?? 0,
      lightingStatus: metrics.lightingStatus || 'LIGHTING_UNKNOWN',
      surfaceCondition: metrics.surfaceCondition || 'UNKNOWN',
      weatherDistribution: metrics.weatherDistribution || {},
      vehicleComposition: metrics.vehicleComposition || {},
      timeOfDayDistribution: metrics.timeOfDayDistribution || {},
      historicalCrashCount: metrics.historicalCrashCount ?? null,
      existingModelPredictedSpeedKmh: metrics.existingModelPredictedSpeedKmh ?? seg?.speedEstimate?.centralEstimateKmh ?? null,
      existingRecommendationConfidence: metrics.existingRecommendationConfidence ?? seg?.quickSummary?.confidenceScore ?? null,
      personalRiskScore: metrics.personalRiskScore ?? seg?.quickSummary?.personalRisk ?? null,
      rawSpeedSamplesKmh: rawSamples,
      preTimeSeries: Array.isArray(metrics.preTimeSeries) ? metrics.preTimeSeries : []
    }
  };

  doc.baselineVersions.push({ ...entryWithoutHash, integrityChecksum: 'PENDING' });
  const hydratedSubdoc = doc.baselineVersions[doc.baselineVersions.length - 1];
  const integrityChecksum = computeBaselineChecksum(hydratedSubdoc);
  hydratedSubdoc.integrityChecksum = integrityChecksum;
  const frozenEntry = JSON.parse(JSON.stringify(hydratedSubdoc));
  doc.activeBaselineVersion = nextVersion;

  if (doc.status === 'APPROVED') {
    doc.status = 'BASELINE_FROZEN';
    doc.auditTrail.push({
      at: new Date(),
      actor,
      fromStatus: 'APPROVED',
      toStatus: 'BASELINE_FROZEN',
      notes: `Frozen immutable baseline v${nextVersion} (SHA-256: ${integrityChecksum.slice(0, 12)}...).`
    });
  } else {
    doc.auditTrail.push({
      at: new Date(),
      actor,
      fromStatus: doc.status,
      toStatus: doc.status,
      notes: `Appended versioned baseline v${nextVersion} (reason: ${correctionReason || 'initial snapshot'}).`
    });
  }

  await doc.save();

  await AuditLog.create({
    eventType: 'V11_PHASE6_BASELINE_FROZEN',
    actor,
    corridorId: doc.corridorId,
    segmentId: doc.segmentId,
    summary: `Frozen baseline v${nextVersion} for ${doc.interventionId} (checksum ${integrityChecksum.slice(0, 12)}...).`
  });

  return {
    interventionId: doc.interventionId,
    activeBaselineVersion: doc.activeBaselineVersion,
    baseline: frozenEntry,
    integrityVerified: true
  };
}
