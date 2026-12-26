/**
 * SpeedTwin V10 Isolated UI Preview Fixtures & Honest Scientific Defaults
 *
 * STRICT HONESTY RULES:
 * - Every fixture here is explicitly tagged with provenance ('UI_PREVIEW_DEMO' or 'SIMULATED_JOURNEY').
 * - All 7 Scientific Validation domains honestly report NOT_EVALUATED (0 independent samples).
 * - Self-Learning Digital Twin honestly states NO genuine empirical learning has occurred yet.
 * - No fabricated empirical crash reductions, no fabricated AI accuracy, no fabricated lux readings.
 */

// Curated Tamil Nadu destination directory for immediate autocomplete when live geocode backend is offline
export const TAMIL_NADU_PLACES = [
  { id: 'tn-ambattur', name: 'Ambattur', subtitle: 'Ambattur Industrial & Town Centre, Chennai', district: 'Chennai / Tiruvallur', coord: [80.1548, 13.1143], source: 'tn_directory' },
  { id: 'tn-tiruvallur', name: 'Tiruvallur', subtitle: 'Tiruvallur District Headquarters (NH-716)', district: 'Tiruvallur', coord: [79.9089, 13.1439], source: 'tn_directory' },
  { id: 'tn-avadi', name: 'Avadi', subtitle: 'Avadi Town Junction, NH-716', district: 'Tiruvallur', coord: [80.1018, 13.1147], source: 'tn_directory' },
  { id: 'tn-poonamallee', name: 'Poonamallee', subtitle: 'Poonamallee Bypass / NH-48', district: 'Tiruvallur', coord: [80.1101, 13.0473], source: 'tn_directory' },
  { id: 'tn-sriperumbudur', name: 'Sriperumbudur', subtitle: 'NH-48 Industrial Corridor', district: 'Kanchipuram', coord: [79.9419, 12.9675], source: 'tn_directory' },
  { id: 'tn-tindivanam', name: 'Tindivanam', subtitle: 'NH-32 / NH-332 Junction', district: 'Villupuram', coord: [79.6558, 12.2305], source: 'tn_directory' },
  { id: 'tn-villupuram', name: 'Villupuram', subtitle: 'Villupuram NH-332 / NH-38 Corridor', district: 'Villupuram', coord: [79.4861, 11.9401], source: 'tn_directory' },
  { id: 'tn-puducherry', name: 'Puducherry', subtitle: 'NH-332 Coastal Approach', district: 'Puducherry', coord: [79.8083, 11.9416], source: 'tn_directory' },
  { id: 'tn-chengalpattu', name: 'Chengalpattu', subtitle: 'GST Road / SH-58 Approach', district: 'Chengalpattu', coord: [79.9765, 12.6921], source: 'tn_directory' },
  { id: 'tn-kanchipuram', name: 'Kanchipuram', subtitle: 'SH-58 / NH-48 Heritage Town', district: 'Kanchipuram', coord: [79.7036, 12.8342], source: 'tn_directory' },
  { id: 'tn-vellore', name: 'Vellore', subtitle: 'NH-48 / NH-38 Junction', district: 'Vellore', coord: [79.1325, 12.9165], source: 'tn_directory' },
  { id: 'tn-thiruthani', name: 'Thiruthani', subtitle: 'NH-716 Western Approach', district: 'Tiruvallur', coord: [79.6122, 13.1748], source: 'tn_directory' },
  { id: 'tn-maduranthakam', name: 'Maduranthakam', subtitle: 'NH-32 Rural Highway Town', district: 'Chengalpattu', coord: [79.8861, 12.5096], source: 'tn_directory' },
  { id: 'tn-redhills', name: 'Red Hills (Puzhal)', subtitle: 'NH-16 Northern Corridor', district: 'Tiruvallur', coord: [80.1846, 13.1912], source: 'tn_directory' },
  { id: 'tn-guindy', name: 'Guindy, Chennai', subtitle: 'Kathipara / NH-48 Gateway', district: 'Chennai', coord: [80.2206, 13.0067], source: 'tn_directory' },
  { id: 'tn-walajapet', name: 'Walajapet', subtitle: 'NH-48 / NH-40 Corridor', district: 'Ranipet', coord: [79.3667, 12.9277], source: 'tn_directory' },
];

// 7 Scientific Validation Domains (All 7 honestly NOT_EVALUATED until independent field data is uploaded)
export const SCIENTIFIC_VALIDATION_DOMAINS = [
  {
    id: 'operating_speed',
    domainName: 'Operating Speed Prediction Validation',
    status: 'NOT_EVALUATED',
    independentSamples: 0,
    dataSources: ['Pending independent spot-speed radar / pneumatic tube field surveys'],
    modelVersion: 'SpeedTwin-V10-PreValidation',
    missingEvidence: 'No independent field-measured V85 operating speed samples have been matched to corridor segments yet.',
    requiredFieldData: 'Minimum 100 free-flow vehicle spot speeds per homogeneous segment (radar gun or video trap) with weather and vehicle class tags.',
    csvTemplateKey: 'operating_speed_validation',
    csvTemplateFilename: 'speedtwin_template_01_operating_speed_validation.csv',
    csvHeaders: ['corridor_id', 'segment_id', 'chainage_km', 'survey_date_iso', 'vehicle_class', 'measured_speed_kmh', 'free_flow_flag', 'surface_condition', 'instrument_type', 'observer_id'],
    sampleRow: ['NH-332', 'SEG-014', '6.40', '2026-04-12T09:15:00+05:30', 'passenger_car', '68', 'true', 'dry', 'radar_gun', 'FIELD_TEAM_A'],
  },
  {
    id: 'gps_validation',
    domainName: 'GPS Trajectory & SpeedGuard Validation',
    status: 'NOT_EVALUATED',
    independentSamples: 0,
    dataSources: ['Pending ≥ 3 independent calibrated GPS probe drives per corridor'],
    modelVersion: 'SpeedGuard-V10-PreValidation',
    missingEvidence: 'Simulated demo drives are excluded; zero independent calibrated field GPS journeys have completed validation.',
    requiredFieldData: '1 Hz GNSS logs (HDOP ≤ 2.5, accuracy ≤ 15 m) with timestamp, latitude, longitude, speed_mps, and verified ground-truth checkpoints.',
    csvTemplateKey: 'gps_journey_validation',
    csvTemplateFilename: 'speedtwin_template_02_gps_validation.csv',
    csvHeaders: ['journey_id', 'corridor_id', 'timestamp_iso', 'latitude', 'longitude', 'gps_speed_kmh', 'accuracy_m', 'heading_deg', 'vehicle_category', 'checkpoint_ref'],
    sampleRow: ['JRN-001', 'NH-332', '2026-04-12T09:20:00+05:30', '11.94120', '79.52140', '54.2', '6.5', '84', 'passenger_car', 'CP-01'],
  },
  {
    id: 'road_geometry',
    domainName: 'Road Geometry & RoadAudit Validation',
    status: 'NOT_EVALUATED',
    independentSamples: 0,
    dataSources: ['Pending field carriageway width, shoulder, curve radius, and gradient survey'],
    modelVersion: 'RoadAudit-V10-PreValidation',
    missingEvidence: 'OSM centreline curvature and DEM elevation remain unverified terrain proxies until physical road measurements are recorded.',
    requiredFieldData: 'Measured carriageway width (m), paved/unpaved shoulder width (m), horizontal curve radius (m), superelevation, and clinometer gradient (%).',
    csvTemplateKey: 'road_geometry_validation',
    csvTemplateFilename: 'speedtwin_template_03_road_geometry_validation.csv',
    csvHeaders: ['corridor_id', 'segment_id', 'chainage_km', 'carriageway_width_m', 'left_shoulder_m', 'right_shoulder_m', 'measured_curve_radius_m', 'measured_gradient_pct', 'junction_type', 'survey_method'],
    sampleRow: ['NH-332', 'SEG-014', '6.40', '7.0', '1.5', '1.2', '185', '2.1', 'T_junction_uncontrolled', 'tape_and_inclinometer'],
  },
  {
    id: 'signage_validation',
    domainName: 'Signage Inventory & SignAudit AI Validation',
    status: 'NOT_EVALUATED',
    independentSamples: 0,
    dataSources: ['Pending geotagged IRC:67 manual field sign audit ground truth'],
    modelVersion: 'SignAudit-COCO-Tesseract-V10',
    missingEvidence: 'Generic COCO-SSD + Tesseract OCR pipeline has not been benchmarked against ground-truth IRC:67 rural Tamil Nadu signage.',
    requiredFieldData: 'Geotagged sign coordinates, IRC:67 sign code, posted speed value, physical condition (good/faded/damaged/obstructed/missing), and image reference.',
    csvTemplateKey: 'signage_audit_validation',
    csvTemplateFilename: 'speedtwin_template_04_signage_validation.csv',
    csvHeaders: ['corridor_id', 'segment_id', 'latitude', 'longitude', 'irc67_code', 'posted_speed_kmh', 'manual_condition', 'mounting_side', 'visibility_distance_m', 'photo_filename'],
    sampleRow: ['NH-332', 'SEG-014', '11.94150', '79.52210', 'IRC67-14.22', '40', 'FADED', 'left', '65', 'IMG_0412_SEG14.jpg'],
  },
  {
    id: 'night_visibility',
    domainName: 'Night Visibility & NightSight Validation',
    status: 'NOT_EVALUATED',
    independentSamples: 0,
    dataSources: ['Pending calibrated lux meter, retroreflectometer, and stopping sight distance measurements'],
    modelVersion: 'NightSight-V10-PreValidation',
    missingEvidence: 'Atmospheric visibility and image pixel brightness are preliminary proxies only; no field lux or sight-distance readings exist yet.',
    requiredFieldData: 'Measured pavement illuminance (lux), sign/marking retroreflectivity (mcd/m²/lx), independently measured stopping sight distance (m), and streetlight status.',
    csvTemplateKey: 'night_visibility_validation',
    csvTemplateFilename: 'speedtwin_template_05_night_visibility_validation.csv',
    csvHeaders: ['corridor_id', 'segment_id', 'survey_time_iso', 'ambient_condition', 'measured_lux', 'measured_ssd_m', 'marking_retroreflectivity', 'streetlights_working_count', 'weather_note', 'auditor_id'],
    sampleRow: ['NH-332', 'SEG-014', '2026-04-12T20:15:00+05:30', 'night', '3.2', '62', 'low_worn', '0', 'clear_dry', 'AUDIT_NIGHT_01'],
  },
  {
    id: 'historical_crash_risk',
    domainName: 'Historical Crash Risk Calibration Validation',
    status: 'NOT_EVALUATED',
    independentSamples: 0,
    dataSources: ['Pending georeferenced iRAD / Tamil Nadu Police FIR crash records'],
    modelVersion: 'RiskScreen-V10-PreValidation',
    missingEvidence: 'Multi-year georeferenced fatal/injury crash records have not yet been linked to corridor segments for statistical calibration.',
    requiredFieldData: 'Anonymised multi-year crash records with lat/lon, date/time, severity (fatal/grievous/minor), road user type, and collision configuration.',
    csvTemplateKey: 'historical_crash_validation',
    csvTemplateFilename: 'speedtwin_template_06_historical_crash_validation.csv',
    csvHeaders: ['crash_ref_id', 'corridor_id', 'segment_id', 'crash_date_iso', 'light_condition', 'severity', 'vru_involved', 'collision_type', 'latitude', 'longitude'],
    sampleRow: ['IRAD-ANON-001', 'NH-332', 'SEG-014', '2025-11-04T18:45:00+05:30', 'dusk', 'grievous_injury', 'true', 'pedestrian_crossing', '11.94120', '79.52140'],
  },
  {
    id: 'intervention_effectiveness',
    domainName: 'Intervention Effectiveness & Digital Twin Validation',
    status: 'NOT_EVALUATED',
    independentSamples: 0,
    dataSources: ['Pending before-and-after empirical speed & safety outcome monitoring'],
    modelVersion: 'DigitalTwin-Learning-V10-Untrained',
    missingEvidence: 'No real-world intervention has completed before/after observation; genuine empirical learning has not occurred yet.',
    requiredFieldData: 'Intervention ID, frozen baseline V85, installation completion date, actual cost (INR), post-implementation V85 (≥ 30 days after), and post-audit notes.',
    csvTemplateKey: 'intervention_effectiveness_validation',
    csvTemplateFilename: 'speedtwin_template_07_intervention_effectiveness.csv',
    csvHeaders: ['intervention_id', 'corridor_id', 'segment_id', 'treatment_type', 'baseline_v85_kmh', 'implementation_date', 'actual_cost_inr', 'post_v85_kmh', 'post_sample_size', 'evaluator_id'],
    sampleRow: ['INT-001', 'NH-332', 'SEG-014', 'school_zone_gateway_rumble', '64.5', '2026-06-01', '385000', '', '0', 'REV_ENG_01'],
  },
];

// Build RFC 4180 CSV template string (header + single clearly-labelled example comment/row)
export function buildValidationCsvTemplate(domain) {
  const esc = (v) => {
    const s = String(v ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const headerLine = domain.csvHeaders.map(esc).join(',');
  const exampleLine = domain.sampleRow.map(esc).join(',');
  return `${headerLine}\n${exampleLine}\n`;
}

// 11-Step Self-Learning Digital Twin Lifecycle Definition
export const DIGITAL_TWIN_LIFECYCLE_STEPS = [
  { stepNumber: 1, id: 'identify_risk', label: 'Identify Risk', shortLabel: 'Identify Risk' },
  { stepNumber: 2, id: 'recommend_treatment', label: 'Recommend Treatment', shortLabel: 'Recommend' },
  { stepNumber: 3, id: 'freeze_baseline', label: 'Freeze Baseline', shortLabel: 'Freeze Base' },
  { stepNumber: 4, id: 'review_approve', label: 'Review and Approve', shortLabel: 'Approve' },
  { stepNumber: 5, id: 'record_implementation', label: 'Record Implementation', shortLabel: 'Implement' },
  { stepNumber: 6, id: 'collect_observations', label: 'Collect Observations', shortLabel: 'Observe' },
  { stepNumber: 7, id: 'evaluate_outcome', label: 'Evaluate Outcome', shortLabel: 'Evaluate' },
  { stepNumber: 8, id: 'compare_similar', label: 'Compare Similar Roads', shortLabel: 'Similar Roads' },
  { stepNumber: 9, id: 'propose_update', label: 'Propose Improved Recommendation', shortLabel: 'Propose' },
  { stepNumber: 10, id: 'human_review', label: 'Human Review', shortLabel: 'Human Review' },
  { stepNumber: 11, id: 'model_version_update', label: 'Model Version Update', shortLabel: 'Version Update' },
];

// Isolated Preview RoadAudit assessments (clearly labelled UI_PREVIEW_DEMO)
export function buildPreviewRoadAudits(corridorId, corridorCode) {
  return [
    {
      id: `preview-ra-${corridorId}-1`,
      corridorId,
      corridorCode,
      segmentNumber: 14,
      title: `${corridorCode} Village Approach Geometry & Shoulder Screening`,
      status: 'PENDING_INSPECTION',
      createdAt: '2026-04-08T10:30:00Z',
      createdBy: 'Preview Screening Queue',
      curvatureDegPer100m: 26.4,
      alignmentSummary: 'Reverse curve approaching uncontrolled village T-junction',
      junctionCount: 2,
      narrowingEvidence: 'Unverified OSM width tag; potential shoulder encroachment near culvert',
      estimatedTerrainGradientPct: 2.3,
      widthShoulderEvidence: 'Field tape verification required (no measured width on record)',
      evidenceGaps: [
        'Measured carriageway & paved shoulder width missing',
        'Posted speed signage unverified in field',
        'No measured superelevation or sight-distance triangle',
      ],
      recommendedImprovements: [
        'Field geometry and width verification survey',
        'Install reflective chevron alignment signs on curve outer radius',
        'Add transverse rumble strips and village gateway markings',
      ],
      provenance: 'UI_PREVIEW_DEMO',
    },
    {
      id: `preview-ra-${corridorId}-2`,
      corridorId,
      corridorCode,
      segmentNumber: 28,
      title: `${corridorCode} School Frontage & Crossing Sight-Line Review`,
      status: 'IN_REVIEW',
      createdAt: '2026-04-10T14:15:00Z',
      createdBy: 'Preview Screening Queue',
      curvatureDegPer100m: 11.2,
      alignmentSummary: 'Tangent highway section entering school & bus-bay frontage',
      junctionCount: 1,
      narrowingEvidence: 'Unpaved verge used by pedestrians; no segregated footpath observed in aerial imagery',
      estimatedTerrainGradientPct: 0.8,
      widthShoulderEvidence: '2-lane undivided rural cross-section inferred from OSM metadata',
      evidenceGaps: [
        'Pedestrian peak-hour crossing volume unrecorded',
        'Retroreflectivity of school warning signage unverified',
      ],
      recommendedImprovements: [
        'Install IRC:67 school zone advance warning and 30 km/h advisory signage',
        'Raised pedestrian crossing with solar flashing beacon after field sign-off',
      ],
      provenance: 'UI_PREVIEW_DEMO',
    },
  ];
}

// Isolated Preview SpeedGuard Checkpoints & Aggregated Heatmap (low-sample cells strictly suppressed)
export function buildPreviewSpeedGuardData(corridorId, corridorCode) {
  return {
    provenance: 'UI_PREVIEW_DEMO',
    checkpoints: [
      {
        id: `cp-${corridorId}-1`,
        corridorId,
        name: `${corridorCode} Gate A → Gate B (Village Entry)`,
        startKm: 4.2,
        endKm: 6.8,
        sectionLengthKm: 2.6,
        verifiedPostedLimitKmh: null,
        validCrossingsCount: 1,
        rejectedCrossingsCount: 0,
        minSampleRequired: 3,
        avgSectionSpeedKmh: null,
        compliancePct: null,
        status: 'INSUFFICIENT_SAMPLE',
        provenance: 'UI_PREVIEW_DEMO',
      },
      {
        id: `cp-${corridorId}-2`,
        corridorId,
        name: `${corridorCode} Gate C → Gate D (School Stretch)`,
        startKm: 10.5,
        endKm: 12.1,
        sectionLengthKm: 1.6,
        verifiedPostedLimitKmh: 40,
        validCrossingsCount: 0,
        rejectedCrossingsCount: 0,
        minSampleRequired: 3,
        avgSectionSpeedKmh: null,
        compliancePct: null,
        status: 'INSUFFICIENT_SAMPLE',
        provenance: 'UI_PREVIEW_DEMO',
      },
    ],
    heatmapCells: [
      { id: 'hm-1', segmentRange: 'Seg 1–10', timeBand: '06:00–10:00', observationCount: 1, minRequired: 5, status: 'INSUFFICIENT_DATA', compliancePct: null },
      { id: 'hm-2', segmentRange: 'Seg 11–20', timeBand: '06:00–10:00', observationCount: 2, minRequired: 5, status: 'INSUFFICIENT_DATA', compliancePct: null },
      { id: 'hm-3', segmentRange: 'Seg 21–30', timeBand: '10:00–16:00', observationCount: 0, minRequired: 5, status: 'INSUFFICIENT_DATA', compliancePct: null },
      { id: 'hm-4', segmentRange: 'Seg 31–40', timeBand: '16:00–20:00', observationCount: 1, minRequired: 5, status: 'INSUFFICIENT_DATA', compliancePct: null },
      { id: 'hm-5', segmentRange: 'Seg 41–50', timeBand: '20:00–06:00', observationCount: 0, minRequired: 5, status: 'INSUFFICIENT_DATA', compliancePct: null },
    ],
    patrolPlans: [
      {
        id: 'patrol-plan-a',
        name: 'Plan A · School & Village Peak Presence',
        patrolUnits: 2,
        focusWindow: '07:30–10:00 & 15:30–18:00',
        priorityZones: ['School crossing frontage', 'Uncontrolled village T-junction'],
        enforcementMode: 'Advisory visibility & manual speed verification (no automated fines)',
        coverageNote: 'Prioritised using geometric screening risk pending ≥ 5 independent SpeedGuard observations per cell.',
      },
      {
        id: 'patrol-plan-b',
        name: 'Plan B · Corridor Transition & Curve Monitoring',
        patrolUnits: 3,
        focusWindow: '06:00–21:00 Rotational',
        priorityZones: ['High-speed rural-to-town transitions', 'Sharp curvature approaches'],
        enforcementMode: 'Mobile patrol checkpoints with calibrated handheld radar verification',
        coverageNote: 'Covers broader chainage; requires verified posted signage before enforcement citations.',
      },
    ],
  };
}

// Isolated Preview SignAudit AI Inventory
export function buildPreviewSignAuditInventory(corridorId, segments = []) {
  const sampleSegs = segments.length >= 3 ? [segments[4] || segments[0], segments[14] || segments[1], segments[24] || segments[2]] : [];
  return sampleSegs.map((seg, idx) => ({
    id: `sign-prev-${corridorId}-${idx + 1}`,
    corridorId,
    segmentNumber: seg.segmentNumber,
    coord: seg.coordinates?.[0] || [79.515, 11.933],
    expectedSignType: idx === 0 ? 'School Zone Warning (IRC:67)' : idx === 1 ? 'Posted Speed Limit (40 km/h)' : 'Sharp Curve Chevron (IRC:67)',
    observedSignType: idx === 1 && seg.recordedPostedLimitKmh ? `Speed Limit ${seg.recordedPostedLimitKmh} km/h (OSM tag)` : null,
    ocrExtractedDigits: null,
    aiConfidence: null, // Never invented
    manualCondition: idx === 1 ? 'UNINSPECTED' : 'MISSING',
    conflictAlert: idx === 1 && seg.recordedPostedLimitKmh && seg.preliminaryBenchmarkKmh && seg.recordedPostedLimitKmh > seg.preliminaryBenchmarkKmh
      ? `OSM limit (${seg.recordedPostedLimitKmh} km/h) exceeds preliminary screening benchmark (${seg.preliminaryBenchmarkKmh} km/h) — field verification required.`
      : null,
    reviewStatus: 'PENDING',
    boundingBox: null,
    provenance: 'UI_PREVIEW_DEMO',
  }));
}

// Isolated Preview Digital Twin Model History (Strictly Untrained / Pre-Empirical Baseline)
export const PREVIEW_DIGITAL_TWIN_STATE = {
  empiricalLearningOccurred: false,
  honestStatusBanner:
    'No genuine empirical learning has occurred yet. SpeedTwin V10 is running on its pre-validation engineering baseline (v1.0.0-baseline). Real model version updates require verified field implementation, post-treatment speed observations, and authorized human reviewer sign-off.',
  modelVersions: [
    {
      versionId: 'v1.0.0-baseline',
      createdAt: '2026-03-01T00:00:00Z',
      status: 'ACTIVE_BASELINE',
      empiricalSamplesUsed: 0,
      summary: 'Initial IRC / Safe System screening ruleset. Zero empirical learning updates applied.',
      approvedBy: 'System Baseline',
    },
  ],
  auditHistory: [
    {
      id: 'aud-base-1',
      timestamp: '2026-03-01T00:00:00Z',
      action: 'BASELINE_INITIALIZED',
      actor: 'SpeedTwin V10 Baseline',
      detail: 'Initialized pre-validation screening baseline. Empirical learning gate locked until field outcomes are recorded.',
    },
  ],
  // Strictly isolated simulation demo — explicitly cannot be approved as a real model improvement
  isolatedSimulationDemo: {
    id: 'sim-demo-dt-01',
    provenance: 'SIMULATED_JOURNEY',
    isSimulatedOnly: true,
    canApproveForProductionModel: false,
    title: 'Simulated Demonstration · School Zone Gateway Treatment (Illustrative Only)',
    frozenBaselineV85Kmh: 62,
    expectedV85ChangeKmh: -14,
    simulatedObservedV85Kmh: 50,
    estimatedCostINR: 420000,
    simulatedActualCostINR: 445000,
    evidenceQuality: 'SIMULATED_NON_EMPIRICAL',
    similarRoads: [
      {
        corridorCode: 'SH-58',
        segmentLabel: 'Segment 12 · School Frontage',
        similarityPct: 84,
        explanation: 'Matched on 2-lane undivided cross-section, school frontage context, and rural-to-settlement transition geometry.',
      },
      {
        corridorCode: 'NH-332',
        segmentLabel: 'Segment 41 · Village Approach',
        similarityPct: 77,
        explanation: 'Matched on tangent approach length, unsegregated pedestrian verge, and mixed two-wheeler/bus volume.',
      },
    ],
    candidateProposal: {
      id: 'cand-sim-01',
      parameter: 'School gateway expected operating speed reduction weight',
      proposedDelta: 'Illustrative adjustment only (blocked from production approval)',
      status: 'SIMULATED_ONLY_CANNOT_APPROVE',
    },
  },
};
