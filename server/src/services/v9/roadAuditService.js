import {
  RoadSurvey,
  RoadInfrastructureObservation,
  RoadImageEvidence,
  RoadDesignAssessment,
  RoadSegment,
  EvidenceRecord,
  AuditLog,
  InterventionScenario
} from '../../models/index.js';
import { loadCountryPack } from '../../config/countryPack.js';
import {
  recommendSegmentInterventions,
  simulateHypotheticalScenario
} from '../interventions/interventionService.js';
import { runRoadImageInference } from './cvDetectionService.js';
import { clamp, roundTo } from '../../utils/stats.js';

/**
 * MODULE 2 — ROADAUDIT (PS1 Focus Area 2: Road Design & Infrastructure Screening)
 *
 * Implements:
 *  7.1 Road geometry analysis (sharp curves, successive curves, hairpin candidates, T/4-way/village junctions,
 *      and April 2025 NH-332 4-lane bypass vs bypassed Koliyanur-Valavanur settlement alignment distinction)
 *  7.2 Infrastructure assessment (explicit presence vs confirmed absence vs unknown)
 *  7.3 Rural settlement & agricultural mixed-traffic exposure
 *  7.4 Geotagged infrastructure survey + photo / video-frame upload
 *  7.5 Genuine TF.js COCO-SSD CV detection integration
 *  7.8 Before-and-after Road Design Simulator (HYPOTHETICAL ENGINEERING SCENARIO)
 */

export function classifySegmentAlignmentRole(segment = {}, corridor = {}) {
  const hw = String(segment.roadClassification || 'primary').toLowerCase();
  const name = String(segment.highwayName || corridor.name || '').toLowerCase();
  const divided = segment.infrastructure?.medianAvailable === 'YES';

  if (
    (hw === 'trunk' || hw === 'primary') &&
    (name.includes('puravazhi') || name.includes('bypass') || (divided && (segment.infrastructure?.laneCount || 0) >= 4))
  ) {
    return 'CURRENT_NH332_4LANE_BYPASS';
  }
  if (
    (name.includes('koliyanur') || name.includes('valavanur') || name.includes('villupuram - puducherry') ||
      String(corridor.slug || '').includes('nh332')) &&
    !divided
  ) {
    return 'BYPASSED_OLD_HIGHWAY_SETTLEMENT';
  }
  if (String(corridor.highwayRef || '').includes('SH') || hw === 'secondary') {
    return 'STATE_HIGHWAY_UNDIVIDED';
  }
  if (hw === 'tertiary') {
    return 'RURAL_VILLAGE_CONNECTOR';
  }
  if (['unclassified', 'residential', 'service'].includes(hw)) {
    return 'VILLAGE_INTERNAL_HABITATION';
  }
  return 'GENERAL_HIGHWAY_CORRIDOR';
}

export function evaluateSegmentRoadAudit(segment, allSegments = [], corridor = {}, countryPack = null) {
  const pack = countryPack || loadCountryPack('india');
  const cf = segment.contextualFeatures || {};
  const inf = segment.infrastructure || {};
  const ctx = segment.contexts || [];

  const alignmentRole = classifySegmentAlignmentRole(segment, corridor);

  // 7.1 Horizontal Curve & Successive Curve Screening
  const curv = cf.curvatureDegPer100m || 0;
  const prevSeg = allSegments.find((s) => s.sequenceIndex === segment.sequenceIndex - 1);
  const nextSeg = allSegments.find((s) => s.sequenceIndex === segment.sequenceIndex + 1);
  const adjCurved =
    ((prevSeg?.contextualFeatures?.curvatureDegPer100m || 0) >= 15 ||
      (nextSeg?.contextualFeatures?.curvatureDegPer100m || 0) >= 15) &&
    curv >= 15;

  let curveClassification = 'TANGENT_OR_GENTLE';
  if (curv >= 55) curveClassification = 'HAIRPIN_CANDIDATE';
  else if (adjCurved) curveClassification = 'SUCCESSIVE_REVERSE_CURVES';
  else if (curv >= 20 || ctx.includes('sharp_curve')) curveClassification = 'SHARP_CURVE';
  else if (curv >= 10) curveClassification = 'MODERATE_CURVE';

  // 7.1 Junction Topology Screening
  const jCount = cf.junctionCount75m || 0;
  let junctionClassification = 'NO_MAPPED_JUNCTION';
  if (jCount >= 2 && cf.majorJunctionNearby) junctionClassification = 'CROSSROAD_4WAY';
  else if (cf.majorJunctionNearby && alignmentRole === 'CURRENT_NH332_4LANE_BYPASS')
    junctionClassification = 'BYPASS_INTERCHANGE_MERGE';
  else if (jCount >= 1 && (ctx.includes('village_core') || ctx.includes('village_entrance')))
    junctionClassification = 'VILLAGE_ACCESS_JUNCTION';
  else if (jCount >= 1) junctionClassification = 'T_JUNCTION_3WAY';

  // 7.3 Agricultural & Mixed Rural Exposure Proxy (independent of urban traffic signals!)
  let agriculturalExposureProxy = 'LOW';
  if (
    ['BYPASSED_OLD_HIGHWAY_SETTLEMENT', 'STATE_HIGHWAY_UNDIVIDED', 'RURAL_VILLAGE_CONNECTOR'].includes(alignmentRole) &&
    (cf.buildingCount120m || 0) <= 18
  ) {
    agriculturalExposureProxy = 'HIGH';
  } else if (inf.medianAvailable !== 'YES') {
    agriculturalExposureProxy = 'MODERATE';
  }

  // 7.2 Explicit Presence vs Confirmed Absence vs Unknown Missing
  const concerns = [];
  const evidence = [];
  const missing = [];
  const inspections = [];
  let designScore = 0;

  if (alignmentRole === 'BYPASSED_OLD_HIGHWAY_SETTLEMENT') {
    evidence.push(
      'Classified as bypassed settlement corridor (post-April 2025 NH-332 4-lane upgrade) carrying mixed local two-wheelers, buses, agricultural vehicles & through traffic'
    );
  } else if (alignmentRole === 'CURRENT_NH332_4LANE_BYPASS') {
    evidence.push('Classified as upgraded 4-lane NH-332 alignment; focus on median openings, underpass approaches & high-speed runoff');
  }

  if (curveClassification !== 'TANGENT_OR_GENTLE') {
    designScore += curveClassification === 'HAIRPIN_CANDIDATE' || curveClassification === 'SUCCESSIVE_REVERSE_CURVES' ? 28 : 20;
    concerns.push(`${curveClassification.replace(/_/g, ' ')} (${curv}°/100m; OSM vertex proxy — confirm actual radius & superelevation)`);
    inspections.push('Field horizontal curve radius, superelevation & stopping sight distance check');
  }

  if (junctionClassification !== 'NO_MAPPED_JUNCTION') {
    designScore += cf.majorJunctionNearby ? 24 : 16;
    concerns.push(`Uncontrolled/at-grade ${junctionClassification.replace(/_/g, ' ')} (${jCount} OSM junction node(s) within 75m)`);
    inspections.push('Junction sight-triangle & minor-road approach control inspection (IRC:SP:41)');
  }

  if (inf.medianAvailable === 'NO') {
    designScore += ['trunk', 'primary'].includes(segment.roadClassification) ? 24 : 14;
    concerns.push('Confirmed undivided carriageway — opposing traffic head-on overtaking exposure');
    evidence.push('Median separation: CONFIRMED_ABSENT');
  } else if (inf.medianAvailable === 'UNKNOWN') {
    designScore += 10;
    missing.push('medianAvailable');
    inspections.push('Verify median barrier / physical divider presence');
  } else {
    evidence.push('Median separation: CONFIRMED_PRESENT');
  }

  if (inf.pavedShoulder === 'NO') {
    designScore += 14;
    concerns.push('Confirmed absence of paved shoulder — narrow recovery & slow agricultural/2W margin');
  } else if (inf.pavedShoulder === 'UNKNOWN') {
    missing.push('pavedShoulder');
    inspections.push('Measure paved & earthen shoulder width (IRC:SP:73)');
  }

  const isSettlement =
    ctx.includes('village_core') ||
    ctx.includes('village_entrance') ||
    ctx.includes('school_zone') ||
    ctx.includes('market_zone') ||
    (cf.buildingCount60m || 0) >= 4;

  if (isSettlement) {
    if (inf.pedestrianSeparation === 'CONFIRMED_ABSENT' || inf.footpathAvailable === 'NO') {
      designScore += 20;
      concerns.push('Active rural village/school frontage with confirmed absence of pedestrian footpath/separation');
    } else if (inf.pedestrianSeparation === 'UNKNOWN') {
      designScore += 12;
      missing.push('pedestrianSeparation');
      inspections.push('Inspect village footpath, drain cover & school/bus-stop crossing points');
    }
  }

  if (inf.crossingFacility === 'UNKNOWN' && isSettlement) {
    missing.push('crossingFacility');
  }

  const candidateTreatments = recommendSegmentInterventions(segment, pack).slice(0, 5);
  const confidence = roundTo(clamp(0.85 - missing.length * 0.14, 0.25, 0.95), 2);

  return {
    corridorId: segment.corridorId,
    segmentId: segment._id,
    segmentCode: segment.segmentCode,
    alignmentRole,
    curveClassification,
    junctionClassification,
    agriculturalExposureProxy,
    designRiskScore: roundTo(clamp(designScore, 0, 100), 1),
    identifiedConcerns: concerns,
    supportingEvidence: evidence,
    missingInfrastructureData: missing,
    recommendedFieldInspections: Array.from(new Set(inspections)),
    candidateEngineeringTreatments: candidateTreatments,
    confidence
  };
}

/**
 * 7.4 & 7.5: Creates a geotagged RoadSurvey + optional photo/video-frame RoadImageEvidence with real TF.js CV inference
 * and propagates confirmed attributes directly into the shared RoadSegment & EvidenceRecord ledger.
 */
export async function submitRoadAuditSurvey({
  corridorId,
  segmentId,
  latitude,
  longitude,
  manuallyCorrected = false,
  travelDirection = 'BOTH',
  observedFeatures = {},
  notes = '',
  imageBuffer = null,
  mimeType = 'image/jpeg',
  mediaKind = 'PHOTO',
  frameTimestampSec = null,
  lightingContext = 'DAYTIME',
  actor = 'Field Safety Engineer'
}) {
  const segment = segmentId ? await RoadSegment.findById(segmentId) : null;
  const targetCorridorId = corridorId || segment?.corridorId;
  if (!targetCorridorId) {
    throw new Error('Valid corridorId or segmentId is required for RoadAudit survey.');
  }

  const coords = [
    Number(longitude ?? segment?.centroid?.coordinates?.[0] ?? 79.546),
    Number(latitude ?? segment?.centroid?.coordinates?.[1] ?? 11.926)
  ];

  const surveyCode = `SRV-${Date.now().toString(36).toUpperCase()}`;
  const survey = await RoadSurvey.create({
    surveyCode,
    corridorId: targetCorridorId,
    segmentId: segment?._id || null,
    segmentCode: segment?.segmentCode || null,
    surveyDate: new Date(),
    travelDirection,
    location: { type: 'Point', coordinates: coords },
    manuallyCorrected: Boolean(manuallyCorrected),
    observedFeatures,
    notes,
    provenanceStatus: 'FIELD_VERIFIED',
    verificationStatus: 'CONFIRMED',
    surveyorActor: actor
  });

  let imageEvidence = null;
  if (imageBuffer && Buffer.isBuffer(imageBuffer) && imageBuffer.length > 0) {
    const cvResult = await runRoadImageInference(imageBuffer, { mimeType, runDigitOcr: true });
    const maxThumbBytes = 240 * 1024;
    const thumbDataUrl =
      imageBuffer.length <= maxThumbBytes
        ? `data:${mimeType};base64,${imageBuffer.toString('base64')}`
        : null;

    imageEvidence = await RoadImageEvidence.create({
      evidenceCode: `IMG-${Date.now().toString(36).toUpperCase()}`,
      corridorId: targetCorridorId,
      segmentId: segment?._id || null,
      segmentCode: segment?.segmentCode || null,
      surveyId: survey._id,
      mediaKind,
      frameTimestampSec,
      mimeType,
      imageWidth: cvResult.imageWidth || null,
      imageHeight: cvResult.imageHeight || null,
      thumbnailDataUrl: thumbDataUrl,
      lightingContext,
      travelDirection,
      location: { type: 'Point', coordinates: coords },
      cvExecution: {
        executed: cvResult.executed,
        status: cvResult.status,
        modelName: cvResult.modelName,
        modelVersion: cvResult.modelVersion,
        licence: cvResult.licence,
        inferenceLatencyMs: cvResult.inferenceLatencyMs,
        detections: cvResult.detections || [],
        limitations: cvResult.limitations || []
      },
      isSampleDemo: false,
      provenanceStatus: 'FIELD_VERIFIED',
      notes
    });
  }

  // Update shared RoadSegment infrastructure & EvidenceRecord ledger if confirmed attributes were supplied
  if (segment) {
    let modified = false;
    if (observedFeatures.laneCount != null) {
      segment.infrastructure.laneCount = Number(observedFeatures.laneCount);
      modified = true;
    }
    if (observedFeatures.medianType && observedFeatures.medianType !== 'UNKNOWN') {
      segment.infrastructure.medianAvailable =
        observedFeatures.medianType === 'NONE_CONFIRMED' ? 'NO' : 'YES';
      modified = true;
    }
    if (observedFeatures.shoulderType && observedFeatures.shoulderType !== 'UNKNOWN') {
      segment.infrastructure.pavedShoulder =
        observedFeatures.shoulderType === 'PAVED' ? 'YES' : 'NO';
      modified = true;
    }
    if (observedFeatures.pedestrianFacility && observedFeatures.pedestrianFacility !== 'UNKNOWN') {
      const hasPed = ['SEGREGATED_FOOTPATH', 'SERVICE_ROAD'].includes(observedFeatures.pedestrianFacility);
      segment.infrastructure.pedestrianSeparation = hasPed ? 'CONFIRMED_PRESENT' : 'CONFIRMED_ABSENT';
      segment.infrastructure.footpathAvailable = hasPed ? 'YES' : 'NO';
      modified = true;
    }

    if (modified) {
      await segment.save();
      await RoadInfrastructureObservation.create({
        corridorId: targetCorridorId,
        segmentId: segment._id,
        segmentCode: segment.segmentCode,
        surveyId: survey._id,
        attributeKey: 'fieldSurveyBundle',
        attributeValue: observedFeatures,
        presenceState: 'CONFIRMED_PRESENT',
        provenanceStatus: 'FIELD_VERIFIED',
        confidence: 0.95,
        sourceDescription: `Geotagged RoadAudit Survey ${surveyCode}`
      });
      await EvidenceRecord.create({
        corridorId: targetCorridorId,
        segmentId: segment._id,
        segmentCode: segment.segmentCode,
        attributeName: 'roadAuditFieldSurvey',
        value: observedFeatures,
        status: 'OBSERVED',
        sourceName: `Field RoadAudit Survey (${surveyCode})`,
        confidence: 0.95,
        freshnessTimestamp: new Date()
      }).catch(() => {});
    }
  }

  await AuditLog.create({
    actor,
    role: 'engineer',
    action: 'ROADAUDIT_SURVEY_SUBMITTED',
    entityType: 'RoadSurvey',
    entityId: String(survey._id),
    details: { surveyCode, segmentCode: segment?.segmentCode, hasImage: Boolean(imageEvidence) }
  }).catch(() => {});

  return {
    survey: survey.toObject(),
    imageEvidence: imageEvidence ? imageEvidence.toObject() : null
  };
}

/**
 * 7.8 Before-and-After Road Design Simulator (persists InterventionScenario clearly labelled HYPOTHETICAL)
 */
export async function runBeforeAfterDesignSimulation({
  segmentId,
  name = 'Proposed Rural Safety Upgrade',
  proposedModifications = {},
  selectedTreatmentIds = [],
  effectivenessPosition = 0.5
}) {
  const segment = await RoadSegment.findById(segmentId).lean();
  if (!segment) {
    const err = new Error('RoadSegment not found for design simulation.');
    err.statusCode = 404;
    throw err;
  }
  const countryPack = loadCountryPack('india');
  const evaluation = simulateHypotheticalScenario({
    segment,
    modifications: proposedModifications,
    selectedTreatmentIds,
    effectivenessPosition,
    countryPack
  });

  const scenarioDoc = await InterventionScenario.create({
    scenarioCode: `SIM-${Date.now().toString(36).toUpperCase()}`,
    corridorId: segment.corridorId,
    segmentId: segment._id,
    segmentCode: segment.segmentCode,
    name,
    ps1FocusAreas: ['SPEED_MANAGEMENT', 'ROAD_DESIGN', 'SIGNAGE', 'NIGHT_VISIBILITY'],
    existingConditions: {
      infrastructure: segment.infrastructure,
      benchmarkKmh: segment.benchmark?.candidateBenchmarkKmh,
      quickSummary: segment.quickSummary
    },
    proposedModifications,
    selectedTreatmentIds,
    hypotheticalEvaluation: evaluation
  });

  return {
    scenarioBanner: 'HYPOTHETICAL ENGINEERING SCENARIO',
    scenario: scenarioDoc.toObject(),
    evaluation
  };
}
