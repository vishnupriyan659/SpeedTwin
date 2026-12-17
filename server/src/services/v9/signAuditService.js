import {
  TrafficSignObservation,
  SignageAudit,
  SignageMaintenanceTask,
  RoadImageEvidence,
  RoadSegment,
  PostedSpeedLimit,
  AuditLog
} from '../../models/index.js';
import { CV_MODEL_REGISTRY, runRoadImageInference } from './cvDetectionService.js';
import { clamp, roundTo } from '../../utils/stats.js';

/**
 * MODULE 4 — SIGNAUDIT AI (PS1 Focus Area 4: Signage Inspection, Pretrained CV + OCR & Gap Screening)
 *
 * Implements:
 *  9.1-9.3 Geotagged road sign upload + legitimate TF.js COCO-SSD & Tesseract OCR inference
 *  9.4 Sign condition assessment (FADED, DAMAGED, TILTED, OBSTRUCTED, UNREADABLE, POORLY_POSITIONED, GOOD)
 *  9.5 Geospatial sign inventory
 *  9.6 Signage gap analysis (SIGN_VERIFIED, POSSIBLE_SIGNAGE_GAP, SIGN_CONDITION_REVIEW, SIGN_NOT_OBSERVED, INSUFFICIENT_SURVEY_COVERAGE)
 *  9.8 Prioritised signage maintenance task workflow
 */

export async function inspectAndRecordTrafficSign({
  corridorId = null,
  segmentId = null,
  latitude,
  longitude,
  direction = 'FORWARD',
  userSelectedSignType = null,
  userObservedValue = null,
  condition = 'GOOD',
  imageBuffer = null,
  mimeType = 'image/jpeg',
  isSampleDemo = false,
  notes = '',
  actor = 'SignAudit Inspector'
}) {
  const segment = segmentId ? await RoadSegment.findById(segmentId).lean() : null;
  const targetCorridorId = corridorId || segment?.corridorId || null;
  const coords = [
    Number(longitude ?? segment?.centroid?.coordinates?.[0] ?? 79.546),
    Number(latitude ?? segment?.centroid?.coordinates?.[1] ?? 11.926)
  ];

  let cvOutput = null;
  let imageDoc = null;

  if (imageBuffer && Buffer.isBuffer(imageBuffer) && imageBuffer.length > 0) {
    cvOutput = await runRoadImageInference(imageBuffer, { mimeType, runDigitOcr: true });
    const thumbDataUrl =
      imageBuffer.length <= 240 * 1024
        ? `data:${mimeType};base64,${imageBuffer.toString('base64')}`
        : null;

    imageDoc = await RoadImageEvidence.create({
      evidenceCode: `SGNIMG-${Date.now().toString(36).toUpperCase()}`,
      corridorId: isSampleDemo ? null : targetCorridorId,
      segmentId: isSampleDemo ? null : segment?._id || null,
      segmentCode: isSampleDemo ? 'SAMPLE_BENCHMARK_ISOLATED' : segment?.segmentCode || null,
      mediaKind: isSampleDemo ? 'SAMPLE_BENCHMARK_IMAGE' : 'PHOTO',
      mimeType,
      imageWidth: cvOutput.imageWidth,
      imageHeight: cvOutput.imageHeight,
      thumbnailDataUrl: thumbDataUrl,
      location: { type: 'Point', coordinates: coords },
      travelDirection: direction,
      cvExecution: {
        executed: cvOutput.executed,
        status: cvOutput.status,
        modelName: cvOutput.modelName,
        modelVersion: cvOutput.modelVersion,
        licence: cvOutput.licence,
        inferenceLatencyMs: cvOutput.inferenceLatencyMs,
        detections: cvOutput.detections,
        limitations: cvOutput.limitations
      },
      isSampleDemo: Boolean(isSampleDemo),
      provenanceStatus: isSampleDemo ? 'SYNTHETIC_DEMO' : 'OBSERVED',
      notes
    });
  }

  // Determine detected sign class & speed-limit digits honestly
  const stopDet = cvOutput?.detections?.find((d) => d.className === 'stop sign');
  const ocrSpeed = cvOutput?.ocrResult?.candidateSpeedLimitKmh ?? null;

  let inferredType = userSelectedSignType || 'OTHER_SAFETY_SIGN';
  let detectionMethod = 'MANUAL_ENGINEER_SURVEY';
  let confidence = null;
  let observedVal = userObservedValue || null;

  if (stopDet && !userSelectedSignType) {
    inferredType = 'STOP';
    detectionMethod = 'TFJS_COCO_SSD';
    confidence = stopDet.confidence;
  } else if (ocrSpeed != null && (!userSelectedSignType || userSelectedSignType === 'SPEED_LIMIT')) {
    inferredType = 'SPEED_LIMIT';
    detectionMethod = 'TESSERACT_OCR_ASSISTED';
    confidence = cvOutput?.ocrResult?.ocrConfidence ?? 0.6;
    if (!observedVal) observedVal = String(ocrSpeed);
  } else if (cvOutput?.executed) {
    detectionMethod = 'TFJS_COCO_SSD';
    confidence = cvOutput.detections?.[0]?.confidence ?? null;
  }

  const numericSpeed =
    inferredType === 'SPEED_LIMIT' && observedVal && /\d+/.test(String(observedVal))
      ? Number(String(observedVal).match(/(\d+)/)[1])
      : null;

  // Do NOT attach sample demo photographs to real rural road segments!
  const signDoc = await TrafficSignObservation.create({
    signCode: `SGN-${Date.now().toString(36).toUpperCase()}`,
    corridorId: isSampleDemo ? null : targetCorridorId,
    segmentId: isSampleDemo ? null : segment?._id || null,
    segmentCode: isSampleDemo ? null : segment?.segmentCode || null,
    imageEvidenceId: imageDoc?._id || null,
    location: { type: 'Point', coordinates: coords },
    direction,
    signType: inferredType,
    observedValue: observedVal,
    numericSpeedLimitKmh: numericSpeed,
    condition,
    detectionConfidence: confidence,
    detectionMethod,
    modelMetadata: cvOutput
      ? {
          objectDetector: CV_MODEL_REGISTRY.objectDetector,
          ocrResult: cvOutput.ocrResult,
          inferenceLatencyMs: cvOutput.inferenceLatencyMs,
          status: cvOutput.status
        }
      : null,
    source: isSampleDemo ? 'Isolated Sample Sign Inference Demo' : `Road Sign Survey (${actor})`,
    // Mandatory human verification before treating detected speed limit as legally applicable!
    verificationStatus: 'PENDING_HUMAN_VERIFICATION',
    isSampleDemo: Boolean(isSampleDemo),
    notes
  });

  // Create maintenance task if damaged/faded/obstructed/tilted on a real rural segment
  if (
    !isSampleDemo &&
    targetCorridorId &&
    segment &&
    ['FADED', 'DAMAGED', 'TILTED', 'OBSTRUCTED', 'UNREADABLE', 'POORLY_POSITIONED'].includes(condition)
  ) {
    await SignageMaintenanceTask.create({
      taskCode: `SMNT-${Date.now().toString(36).toUpperCase()}`,
      corridorId: targetCorridorId,
      segmentId: segment._id,
      segmentCode: segment.segmentCode,
      signObservationId: signDoc._id,
      priorityScore: roundTo(clamp((segment.quickSummary?.safetyPriorityScore || 45) + 18, 25, 98), 1),
      issueCategory: ['OBSTRUCTED', 'TILTED', 'POORLY_POSITIONED'].includes(condition)
        ? 'OBSTRUCTED_OR_TILTED_SIGN'
        : 'FADED_OR_DAMAGED_SIGN',
      recommendedAction: `Field maintenance for ${inferredType} sign (${condition}): restore visibility/mounting & check IRC:67 retroreflective sheeting.`
    }).catch(() => {});
  }

  return {
    signObservation: signDoc.toObject(),
    cvExecution: cvOutput,
    modelRegistry: CV_MODEL_REGISTRY
  };
}

/**
 * Human verification gate (9.2): Only after authorised reviewer confirms SIGN_VERIFIED
 * does a SPEED_LIMIT sign update the segment's verified PostedSpeedLimit record.
 */
export async function verifyTrafficSignObservation({ signId, action = 'verify', confirmedValue = null, actor = 'Safety Engineer' }) {
  const sign = await TrafficSignObservation.findById(signId);
  if (!sign) throw new Error('TrafficSignObservation not found.');

  if (action === 'dismiss') {
    sign.verificationStatus = 'DISMISSED';
    await sign.save();
    return sign.toObject();
  }

  sign.verificationStatus = 'SIGN_VERIFIED';
  if (confirmedValue != null) {
    sign.observedValue = String(confirmedValue);
    const m = String(confirmedValue).match(/(\d+)/);
    if (m && sign.signType === 'SPEED_LIMIT') sign.numericSpeedLimitKmh = Number(m[1]);
  }
  await sign.save();

  if (!sign.isSampleDemo && sign.signType === 'SPEED_LIMIT' && sign.numericSpeedLimitKmh != null && sign.segmentId) {
    const seg = await RoadSegment.findById(sign.segmentId);
    if (seg) {
      const roadKey = seg.osmWayIds?.[0] || seg.segmentCode;
      await PostedSpeedLimit.findOneAndUpdate(
        { roadKey, direction: sign.direction },
        {
          $set: {
            roadKey,
            maxspeedKmh: sign.numericSpeedLimitKmh,
            provenanceClass: 'FIELD_VERIFIED_LIMIT',
            sourceTag: `Human-verified SignAudit record (${sign.signCode})`,
            direction: sign.direction,
            verifiedBy: actor,
            verifiedAt: new Date()
          }
        },
        { upsert: true }
      );
      seg.infrastructure.postedSpeedKmh = sign.numericSpeedLimitKmh;
      seg.infrastructure.speedSignObserved = true;
      await seg.save();
    }
  }

  await AuditLog.create({
    actor,
    role: 'engineer',
    action: 'SIGNAUDIT_OBSERVATION_VERIFIED',
    entityType: 'TrafficSignObservation',
    entityId: String(sign._id),
    details: { signCode: sign.signCode, signType: sign.signType, value: sign.observedValue }
  }).catch(() => {});

  return sign.toObject();
}

/**
 * 9.6 & 9.8 Signage Gap Screening across Corridor
 * Never concludes a physical sign is missing merely because no survey image exists!
 */
export async function runCorridorSignageGapAudit(corridorId) {
  const [segments, signs, images] = await Promise.all([
    RoadSegment.find({ corridorId }).sort({ sequenceIndex: 1 }).lean(),
    TrafficSignObservation.find({ corridorId, isSampleDemo: false, verificationStatus: { $ne: 'DISMISSED' } }).lean(),
    RoadImageEvidence.find({ corridorId, isSampleDemo: false }).lean()
  ]);

  const signsBySeg = new Map();
  for (const s of signs) {
    if (!s.segmentCode) continue;
    if (!signsBySeg.has(s.segmentCode)) signsBySeg.set(s.segmentCode, []);
    signsBySeg.get(s.segmentCode).push(s);
  }
  const surveyedSegs = new Set(images.map((i) => i.segmentCode).filter(Boolean));

  const audits = [];
  const newTasks = [];

  for (const seg of segments) {
    const ctx = seg.contexts || [];
    const expected = [];
    if (ctx.includes('sharp_curve')) expected.push('CURVE_WARNING', 'CHEVRON_ALIGNMENT');
    if (ctx.includes('school_zone')) expected.push('SCHOOL_ZONE', 'SPEED_LIMIT');
    if (ctx.includes('village_entrance') || ctx.includes('village_core')) expected.push('VILLAGE_GATEWAY', 'SPEED_LIMIT');
    if (ctx.includes('junction')) expected.push('JUNCTION_WARNING');

    const segSigns = signsBySeg.get(seg.segmentCode) || [];
    const hasSurvey = surveyedSegs.has(seg.segmentCode) || segSigns.length > 0;
    const degraded = segSigns.filter((s) =>
      ['FADED', 'DAMAGED', 'TILTED', 'OBSTRUCTED', 'UNREADABLE', 'POORLY_POSITIONED'].includes(s.condition)
    );
    const speedValues = Array.from(
      new Set(segSigns.filter((s) => s.signType === 'SPEED_LIMIT' && s.numericSpeedLimitKmh != null).map((s) => s.numericSpeedLimitKmh))
    );

    let auditLabel = 'INSUFFICIENT_SURVEY_COVERAGE';
    const notes = [];

    if (speedValues.length > 1) {
      auditLabel = 'SIGN_CONDITION_REVIEW';
      notes.push(`Conflicting observed speed-limit signs on segment: ${speedValues.join(' vs ')} km/h.`);
    } else if (degraded.length > 0) {
      auditLabel = 'SIGN_CONDITION_REVIEW';
      notes.push(`${degraded.length} observed sign(s) require maintenance (${degraded.map((d) => d.condition).join(', ')}).`);
    } else if (expected.length === 0 && segSigns.some((s) => s.verificationStatus === 'SIGN_VERIFIED')) {
      auditLabel = 'SIGN_VERIFIED';
    } else if (expected.length > 0) {
      const coveredExpected = expected.filter((exp) => segSigns.some((s) => s.signType === exp));
      if (coveredExpected.length === expected.length && segSigns.every((s) => s.verificationStatus === 'SIGN_VERIFIED')) {
        auditLabel = 'SIGN_VERIFIED';
      } else if (hasSurvey && coveredExpected.length < expected.length) {
        auditLabel = 'POSSIBLE_SIGNAGE_GAP';
        const unobs = expected.filter((e) => !coveredExpected.includes(e));
        notes.push(
          `Segment has survey evidence, yet expected hazard sign(s) [${unobs.join(', ')}] were not observed — inspect physical sign presence.`
        );
        if ((seg.quickSummary?.safetyPriorityScore || 0) >= 42) {
          newTasks.push({
            taskCode: `SGAP-${seg.segmentCode}`,
            corridorId,
            segmentId: seg._id,
            segmentCode: seg.segmentCode,
            priorityScore: roundTo(clamp((seg.quickSummary?.safetyPriorityScore || 45) + 12, 30, 95), 1),
            issueCategory: 'UNOBSERVED_HAZARD_WARNING_SIGN',
            recommendedAction: `Field check for [${unobs.join(', ')}] on ${seg.primaryContext} (${seg.segmentCode}).`
          });
        }
      } else if (!hasSurvey) {
        auditLabel = 'SIGN_NOT_OBSERVED';
        notes.push(
          `Expected [${expected.join(', ')}] for ${seg.primaryContext}, but no street-level survey image is uploaded yet (cannot conclude physical absence).`
        );
      } else {
        auditLabel = 'SIGN_CONDITION_REVIEW';
        notes.push('Observed sign awaiting human engineer verification.');
      }
    } else if (!hasSurvey) {
      auditLabel = 'INSUFFICIENT_SURVEY_COVERAGE';
      notes.push('No street-level sign survey recorded on this tangent segment.');
    }

    audits.push({
      corridorId,
      segmentId: seg._id,
      segmentCode: seg.segmentCode,
      auditLabel,
      expectedSignCategories: expected,
      observedSignCodes: segSigns.map((s) => s.signCode),
      deficiencyNotes: notes,
      confidence: hasSurvey ? 0.8 : 0.3
    });
  }

  await SignageAudit.deleteMany({ corridorId }).catch(() => {});
  if (audits.length > 0) await SignageAudit.insertMany(audits).catch(() => {});

  for (const t of newTasks.slice(0, 25)) {
    await SignageMaintenanceTask.findOneAndUpdate(
      { taskCode: t.taskCode },
      { $setOnInsert: t },
      { upsert: true }
    ).catch(() => {});
  }

  const tasks = await SignageMaintenanceTask.find({ corridorId }).sort({ priorityScore: -1 }).lean();
  const labelSummary = {};
  for (const a of audits) labelSummary[a.auditLabel] = (labelSummary[a.auditLabel] || 0) + 1;

  return {
    corridorId,
    totalSegmentsAudited: audits.length,
    totalObservedSigns: signs.length,
    labelSummary,
    audits,
    maintenanceTasks: tasks,
    modelRegistry: CV_MODEL_REGISTRY
  };
}
