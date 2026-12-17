import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import * as turf from '@turf/turf';
import { env } from '../config/env.js';
import {
  Corridor,
  RoadSegment,
  RoadSurvey,
  RoadImageEvidence,
  VirtualSpeedCheckpoint,
  TrafficSignObservation,
  SignageMaintenanceTask,
  RoadMarkingObservation,
  HistoricalCrashRecord,
  TransitionZone,
  AuditLog
} from '../models/index.js';
import {
  getRuralTrafficCoverageAudit,
  generateContinuousSpeedZones,
  generateAndPersistTransitionZones
} from '../services/v9/speedIntelligenceService.js';
import {
  evaluateSegmentRoadAudit,
  submitRoadAuditSurvey,
  runBeforeAfterDesignSimulation
} from '../services/v9/roadAuditService.js';
import {
  evaluateSpeedComplianceAlert,
  computeSpeedSensitiveWarningDistance,
  createVirtualCheckpointSection,
  evaluateCheckpointTraversal,
  computeCorridorComplianceAnalytics,
  optimiseEnforcementAllocation,
  buildOfflineRuralCorridorPackage,
  compareBeforeAfterCompliance
} from '../services/v9/speedGuardService.js';
import {
  inspectAndRecordTrafficSign,
  verifyTrafficSignObservation,
  runCorridorSignageGapAudit
} from '../services/v9/signAuditService.js';
import {
  computeSolarDaylightState,
  fetchRuralWeatherIntelligence,
  calculateStoppingSightDistance
} from '../services/v9/nightSightService.js';
import {
  buildUnifiedSegmentAssessment,
  buildRuralCommandCentreBundle
} from '../services/v9/unifiedRiskEngineService.js';
import { CV_MODEL_REGISTRY, runRoadImageInference } from '../services/v9/cvDetectionService.js';

export async function getCommandCentreController(req, res, next) {
  try {
    const corridorId = req.query.corridorId || null;
    const daylightScenario = req.query.daylightScenario || 'ACTUAL';
    const bundle = await buildRuralCommandCentreBundle(corridorId, { daylightScenario });
    res.json({ success: true, ...bundle });
  } catch (err) {
    next(err);
  }
}

export async function getVillupuramRuralNetworkController(_req, res, next) {
  try {
    const file = path.join(env.ROOT_DIR, 'datasets', 'cached', 'tn_villupuram_rural_pilot.osm.json');
    if (!fs.existsSync(file)) {
      return res.json({
        success: true,
        available: false,
        roads: [],
        message: 'Expanded Villupuram rural network cache not found.'
      });
    }
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    // Return major + village connector roads + sampled habitation roads so browser GeoJSON renders smoothly
    const prioritized = [
      ...raw.roads.filter((r) => r.alignmentRole !== 'VILLAGE_INTERNAL_HABITATION'),
      ...raw.roads.filter((r) => r.alignmentRole === 'VILLAGE_INTERNAL_HABITATION').slice(0, 260)
    ];
    res.json({
      success: true,
      available: true,
      pilotName: raw.pilotName,
      retrievedAt: raw.retrievedAt,
      attribution: raw.attribution,
      provenanceMode: raw.provenanceMode,
      bbox: raw.bbox,
      totalMappedRoadsInBbox: raw.roads.length,
      totalNetworkLengthKm: raw.totalNetworkLengthKm,
      alignmentRoleLengthsKm: raw.alignmentRoleLengthsKm,
      settlements: raw.settlements,
      streetLampsCount: raw.streetLampsCount,
      roads: prioritized
    });
  } catch (err) {
    next(err);
  }
}

export async function getUnifiedSegmentController(req, res, next) {
  try {
    const daylightScenario = req.query.daylightScenario || 'ACTUAL';
    const probeLiveTraffic = req.query.probeTraffic !== 'false';
    const result = await buildUnifiedSegmentAssessment(req.params.id, {
      daylightScenario,
      probeLiveTraffic
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

// --- MODULE 1: SPEED INTELLIGENCE ---
export async function getRuralTrafficCoverageController(req, res, next) {
  try {
    const liveProbeSample = req.query.live === 'true';
    let segments = [];
    if (req.query.corridorId) {
      segments = await RoadSegment.find({ corridorId: req.query.corridorId }).sort({ sequenceIndex: 1 }).lean();
    }
    const audit = await getRuralTrafficCoverageAudit({ liveProbeSample, segments });
    res.json({ success: true, audit });
  } catch (err) {
    next(err);
  }
}

export async function getSpeedZonesAndTransitionsController(req, res, next) {
  try {
    const { corridorId } = req.params;
    const segments = await RoadSegment.find({ corridorId }).sort({ sequenceIndex: 1 }).lean();
    const continuousZones = generateContinuousSpeedZones(segments);
    let transitionZones = await TransitionZone.find({ corridorId }).lean();
    if (transitionZones.length === 0 && segments.length > 0) {
      transitionZones = await generateAndPersistTransitionZones(corridorId, segments);
    }
    res.json({
      success: true,
      corridorId,
      continuousSpeedZones: continuousZones,
      transitionZones
    });
  } catch (err) {
    next(err);
  }
}

// --- MODULE 2: ROADAUDIT ---
export async function listRoadSurveysController(req, res, next) {
  try {
    const filter = {};
    if (req.query.corridorId) filter.corridorId = req.query.corridorId;
    if (req.query.segmentCode) filter.segmentCode = req.query.segmentCode;
    const [surveys, images] = await Promise.all([
      RoadSurvey.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
      RoadImageEvidence.find({ ...filter, isSampleDemo: false }).sort({ createdAt: -1 }).limit(50).lean()
    ]);
    res.json({ success: true, surveys, images, cvRegistry: CV_MODEL_REGISTRY });
  } catch (err) {
    next(err);
  }
}

export async function submitRoadSurveyController(req, res, next) {
  try {
    const body = req.body || {};
    const observedFeatures =
      typeof body.observedFeatures === 'string'
        ? JSON.parse(body.observedFeatures)
        : body.observedFeatures || {};

    let imageBuffer = req.file?.buffer || null;
    let mimeType = req.file?.mimetype || body.mimeType || 'image/jpeg';

    if (!imageBuffer && body.imageBase64) {
      const cleaned = String(body.imageBase64).replace(/^data:image\/\w+;base64,/, '');
      imageBuffer = Buffer.from(cleaned, 'base64');
    }

    const result = await submitRoadAuditSurvey({
      corridorId: body.corridorId || null,
      segmentId: body.segmentId || null,
      latitude: body.latitude != null ? Number(body.latitude) : undefined,
      longitude: body.longitude != null ? Number(body.longitude) : undefined,
      manuallyCorrected: body.manuallyCorrected === true || body.manuallyCorrected === 'true',
      travelDirection: body.travelDirection || 'BOTH',
      observedFeatures,
      notes: body.notes || '',
      imageBuffer,
      mimeType,
      mediaKind: body.mediaKind || 'PHOTO',
      frameTimestampSec: body.frameTimestampSec != null ? Number(body.frameTimestampSec) : null,
      lightingContext: body.lightingContext || 'DAYTIME',
      actor: req.actorName || 'Field Safety Engineer'
    });

    res.status(201).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function simulateDesignScenarioController(req, res, next) {
  try {
    const { segmentId, name, proposedModifications, selectedTreatmentIds, effectivenessPosition } = req.body || {};
    if (!segmentId) {
      return res.status(400).json({ success: false, error: 'segmentId is required.' });
    }
    const result = await runBeforeAfterDesignSimulation({
      segmentId,
      name,
      proposedModifications: proposedModifications || {},
      selectedTreatmentIds: selectedTreatmentIds || [],
      effectivenessPosition: effectivenessPosition ?? 0.5
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getRoadDesignAuditReportController(req, res, next) {
  try {
    const { corridorId } = req.params;
    const format = (req.query.format || 'json').toLowerCase();
    const [corridor, segments, surveys, images] = await Promise.all([
      Corridor.findById(corridorId).lean(),
      RoadSegment.find({ corridorId }).sort({ sequenceIndex: 1 }).lean(),
      RoadSurvey.find({ corridorId }).lean(),
      RoadImageEvidence.find({ corridorId, isSampleDemo: false }).lean()
    ]);
    if (!corridor) return res.status(404).json({ success: false, error: 'Corridor not found.' });

    const rows = segments.map((seg) => {
      const ra = evaluateSegmentRoadAudit(seg, segments, corridor);
      const segImgs = images.filter((i) => i.segmentCode === seg.segmentCode);
      const segSrvs = surveys.filter((s) => s.segmentCode === seg.segmentCode);
      return {
        segmentCode: seg.segmentCode,
        chainageKm: `${seg.chainageStartKm}–${seg.chainageEndKm}`,
        coordinates: seg.centroid?.coordinates,
        alignmentRole: ra.alignmentRole,
        curveClassification: ra.curveClassification,
        junctionClassification: ra.junctionClassification,
        designRiskScore: ra.designRiskScore,
        primaryConcern: ra.identifiedConcerns[0] || 'Routine screening',
        supportingImagesCount: segImgs.length,
        verificationStatus: segSrvs.length > 0 ? 'FIELD_SURVEYED' : 'UNVERIFIED_DESKTOP_SCREENING',
        confidence: ra.confidence,
        topCandidateTreatment: ra.candidateEngineeringTreatments[0]?.name || 'Targeted Field Inspection',
        estimatedCostINR: ra.candidateEngineeringTreatments[0]?.estimatedCostINR || null
      };
    });

    if (format === 'csv') {
      const header =
        'SegmentCode,ChainageKm,AlignmentRole,Curve,Junction,DesignRiskScore,VerificationStatus,Confidence,PrimaryConcern,CandidateTreatment,EstCostINR\n';
      const csvBody = rows
        .map((r) =>
          [
            r.segmentCode,
            r.chainageKm,
            r.alignmentRole,
            r.curveClassification,
            r.junctionClassification,
            r.designRiskScore,
            r.verificationStatus,
            r.confidence,
            `"${String(r.primaryConcern).replace(/"/g, '""')}"`,
            `"${String(r.topCandidateTreatment).replace(/"/g, '""')}"`,
            r.estimatedCostINR ?? ''
          ].join(',')
        )
        .join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="roadaudit-${corridor.slug}.csv"`);
      return res.send(header + csvBody);
    }

    res.json({ success: true, corridor: corridor.name, totalSegments: rows.length, rows });
  } catch (err) {
    next(err);
  }
}

// --- MODULE 3: SPEEDGUARD ---
export async function listVirtualCheckpointsController(req, res, next) {
  try {
    const filter = req.query.corridorId ? { corridorId: req.query.corridorId } : {};
    const checkpoints = await VirtualSpeedCheckpoint.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ success: true, checkpoints });
  } catch (err) {
    next(err);
  }
}

export async function createVirtualCheckpointController(req, res, next) {
  try {
    const { corridorId, name, entrySegmentCode, exitSegmentCode, direction, verifiedLimitOverrideKmh } = req.body || {};
    if (!corridorId || !entrySegmentCode || !exitSegmentCode) {
      return res.status(400).json({ success: false, error: 'corridorId, entrySegmentCode, and exitSegmentCode are required.' });
    }
    const checkpoint = await createVirtualCheckpointSection({
      corridorId,
      name,
      entrySegmentCode,
      exitSegmentCode,
      direction,
      verifiedLimitOverrideKmh
    });
    res.status(201).json({ success: true, checkpoint });
  } catch (err) {
    next(err);
  }
}

export async function evaluateVirtualCheckpointController(req, res, next) {
  try {
    const { journeyId, gpsPoints, provenanceMode, interventionEpoch } = req.body || {};
    const observation = await evaluateCheckpointTraversal({
      checkpointId: req.params.id,
      journeyId,
      gpsPoints,
      provenanceMode: provenanceMode || 'REAL_GPS',
      interventionEpoch: interventionEpoch || 'BEFORE'
    });
    res.json({ success: true, observation });
  } catch (err) {
    next(err);
  }
}

export async function checkComplianceAlertController(req, res) {
  const alert = evaluateSpeedComplianceAlert(req.body || {});
  const warningLead = computeSpeedSensitiveWarningDistance({
    currentSpeedKmh: req.body?.currentSpeedKmh,
    targetAdvisorySpeedKmh: req.body?.advisoryBenchmarkKmh
  });
  res.json({ success: true, alert, warningLead });
}

export async function getComplianceAnalyticsController(req, res, next) {
  try {
    const { corridorId } = req.params;
    const [analytics, beforeAfter] = await Promise.all([
      computeCorridorComplianceAnalytics(corridorId),
      compareBeforeAfterCompliance(corridorId)
    ]);
    res.json({ success: true, analytics, beforeAfter });
  } catch (err) {
    next(err);
  }
}

export async function optimiseEnforcementController(req, res, next) {
  try {
    const { corridorId, availableTeams, availableHoursPerShift } = req.body || {};
    if (!corridorId) return res.status(400).json({ success: false, error: 'corridorId is required.' });
    const result = await optimiseEnforcementAllocation({
      corridorId,
      availableTeams,
      availableHoursPerShift
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getOfflineCorridorPackController(req, res, next) {
  try {
    const corridor = await Corridor.findById(req.params.corridorId).lean();
    if (!corridor) return res.status(404).json({ success: false, error: 'Corridor not found.' });
    const pack = await buildOfflineRuralCorridorPackage(corridor._id, corridor);
    res.json({ success: true, offlinePack: pack });
  } catch (err) {
    next(err);
  }
}

// --- MODULE 4: SIGNAUDIT AI ---
export async function listSignInventoryController(req, res, next) {
  try {
    const filter = { isSampleDemo: req.query.includeDemo === 'true' ? { $in: [true, false] } : false };
    if (req.query.corridorId) filter.corridorId = req.query.corridorId;
    const [signs, tasks] = await Promise.all([
      TrafficSignObservation.find(filter).sort({ observedAt: -1 }).limit(120).lean(),
      SignageMaintenanceTask.find(req.query.corridorId ? { corridorId: req.query.corridorId } : {})
        .sort({ priorityScore: -1 })
        .limit(80)
        .lean()
    ]);
    res.json({ success: true, signs, maintenanceTasks: tasks, modelRegistry: CV_MODEL_REGISTRY });
  } catch (err) {
    next(err);
  }
}

export async function inspectSignImageController(req, res, next) {
  try {
    const body = req.body || {};
    let imageBuffer = req.file?.buffer || null;
    const mimeType = req.file?.mimetype || body.mimeType || 'image/jpeg';
    if (!imageBuffer && body.imageBase64) {
      const cleaned = String(body.imageBase64).replace(/^data:image\/\w+;base64,/, '');
      imageBuffer = Buffer.from(cleaned, 'base64');
    }

    const result = await inspectAndRecordTrafficSign({
      corridorId: body.corridorId || null,
      segmentId: body.segmentId || null,
      latitude: body.latitude != null ? Number(body.latitude) : undefined,
      longitude: body.longitude != null ? Number(body.longitude) : undefined,
      direction: body.direction || 'FORWARD',
      userSelectedSignType: body.signType || null,
      userObservedValue: body.observedValue || null,
      condition: body.condition || 'GOOD',
      imageBuffer,
      mimeType,
      isSampleDemo: body.isSampleDemo === true || body.isSampleDemo === 'true',
      notes: body.notes || '',
      actor: req.actorName || 'SignAudit Inspector'
    });
    res.status(201).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function verifySignController(req, res, next) {
  try {
    const updated = await verifyTrafficSignObservation({
      signId: req.params.id,
      action: req.body?.action || 'verify',
      confirmedValue: req.body?.confirmedValue ?? null,
      actor: req.actorName || 'Safety Engineer'
    });
    res.json({ success: true, signObservation: updated });
  } catch (err) {
    next(err);
  }
}

export async function getSignageGapAuditController(req, res, next) {
  try {
    const result = await runCorridorSignageGapAudit(req.params.corridorId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function resolveSignMaintenanceTaskController(req, res, next) {
  try {
    const status = ['CONFIRMED', 'RESOLVED', 'DISMISSED'].includes(req.body?.status)
      ? req.body.status
      : 'RESOLVED';
    const doc = await SignageMaintenanceTask.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          status,
          resolutionEvidenceNote: req.body?.note || '',
          resolvedBy: req.actorName || 'Safety Engineer',
          resolvedAt: new Date()
        }
      },
      { new: true }
    ).lean();
    if (!doc) return res.status(404).json({ success: false, error: 'Maintenance task not found.' });
    res.json({ success: true, task: doc });
  } catch (err) {
    next(err);
  }
}

export async function exportSignageAuditReportController(req, res, next) {
  try {
    const { corridorId, format } = req.params;
    const corridor = await Corridor.findById(corridorId).lean();
    if (!corridor) return res.status(404).json({ success: false, error: 'Corridor not found.' });

    const gapAudit = await runCorridorSignageGapAudit(corridorId);
    const signs = await TrafficSignObservation.find({ corridorId, isSampleDemo: false }).lean();

    if (format === 'csv') {
      const header = 'SegmentCode,AuditLabel,ExpectedSigns,ObservedSignCodes,Confidence,DeficiencyNotes\n';
      const lines = gapAudit.audits
        .map((a) =>
          [
            a.segmentCode,
            a.auditLabel,
            `"${(a.expectedSignCategories || []).join(';')}"`,
            `"${(a.observedSignCodes || []).join(';')}"`,
            a.confidence,
            `"${(a.deficiencyNotes || []).join(' | ').replace(/"/g, '""')}"`
          ].join(',')
        )
        .join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="signaudit-${corridor.slug}.csv"`);
      return res.send(header + lines);
    }

    // PDF Signage Audit Report
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="signaudit-${corridor.slug}.pdf"`);
    const doc = new PDFDocument({ margin: 45 });
    doc.pipe(res);
    doc.fontSize(15).text('SpeedTwin v9 — SignAudit AI Rural Signage Inspection Report', { underline: true });
    doc.moveDown(0.4);
    doc.fontSize(10).text(`Corridor: ${corridor.name} (${corridor.totalLengthKm} km)`);
    doc.text(`Generated: ${new Date().toISOString()} · Observed Real Signs: ${signs.length}`);
    doc.text(
      `Model Provenance: ${CV_MODEL_REGISTRY.objectDetector.modelName} (${CV_MODEL_REGISTRY.objectDetector.licence})`
    );
    doc.moveDown(0.6);
    doc.fontSize(11).text('Gap Screening Summary:', { underline: true });
    for (const [k, v] of Object.entries(gapAudit.labelSummary)) {
      doc.fontSize(9.5).text(` • ${k}: ${v} segments`);
    }
    doc.moveDown(0.6);
    doc.fontSize(11).text('Prioritised Maintenance & Inspection Tasks:', { underline: true });
    for (const t of gapAudit.maintenanceTasks.slice(0, 18)) {
      doc.fontSize(9).text(` [${t.status}] ${t.segmentCode} (Priority ${t.priorityScore}): ${t.recommendedAction}`);
    }
    doc.moveDown(0.8);
    doc.fontSize(8.5).text(
      'Engineering Disclaimer: Absence of sign detection in survey imagery does NOT prove physical sign absence on site. Ordinary photographs cannot certify IRC:67 retroreflectivity.'
    );
    doc.end();
  } catch (err) {
    next(err);
  }
}

// --- MODULE 5: NIGHTSIGHT ---
export async function getNightSightContextController(req, res, next) {
  try {
    const lat = Number(req.query.lat ?? 11.926);
    const lng = Number(req.query.lng ?? 79.546);
    const date = req.query.timestamp ? new Date(req.query.timestamp) : new Date();
    const solar = computeSolarDaylightState({ latitude: lat, longitude: lng, date });
    const weather = await fetchRuralWeatherIntelligence({
      latitude: lat,
      longitude: lng,
      corridorId: req.query.corridorId || null,
      forceRefresh: req.query.refresh === 'true'
    });
    res.json({ success: true, solar, weather });
  } catch (err) {
    next(err);
  }
}

export async function calculateStoppingDistanceController(req, res) {
  const result = calculateStoppingSightDistance(req.body || {});
  res.json({ success: true, stoppingDistance: result });
}

export async function submitRoadMarkingInspectionController(req, res, next) {
  try {
    const body = req.body || {};
    const segment = body.segmentId ? await RoadSegment.findById(body.segmentId).lean() : null;
    if (!segment) return res.status(400).json({ success: false, error: 'Valid segmentId is required.' });

    let imageId = null;
    if (req.file?.buffer) {
      const cv = await runRoadImageInference(req.file.buffer, { mimeType: req.file.mimetype });
      const imgDoc = await RoadImageEvidence.create({
        evidenceCode: `MRKIMG-${Date.now().toString(36).toUpperCase()}`,
        corridorId: segment.corridorId,
        segmentId: segment._id,
        segmentCode: segment.segmentCode,
        mimeType: req.file.mimetype,
        lightingContext: body.lightingContext || 'DAYTIME',
        location: segment.centroid,
        thumbnailDataUrl:
          req.file.buffer.length <= 240 * 1024
            ? `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`
            : null,
        cvExecution: {
          executed: cv.executed,
          status: cv.status,
          modelName: cv.modelName,
          detections: cv.detections,
          limitations: cv.limitations
        },
        provenanceStatus: 'FIELD_VERIFIED',
        notes: body.notes || 'Road marking visual inspection'
      });
      imageId = imgDoc._id;
    }

    const overall =
      body.centreLineVisibility === 'MISSING' || body.edgeLineVisibility === 'MISSING'
        ? 'MISSING_OR_OBSCURED'
        : body.centreLineVisibility === 'FADED' || body.edgeLineVisibility === 'FADED'
          ? 'POTENTIALLY_FADED'
          : body.centreLineVisibility === 'CLEAR' && body.edgeLineVisibility === 'CLEAR'
            ? 'CLEAR'
            : 'UNKNOWN';

    const obs = await RoadMarkingObservation.create({
      corridorId: segment.corridorId,
      segmentId: segment._id,
      segmentCode: segment.segmentCode,
      imageEvidenceId: imageId,
      lightingContext: body.lightingContext || 'DAYTIME',
      centreLineVisibility: body.centreLineVisibility || 'UNKNOWN',
      edgeLineVisibility: body.edgeLineVisibility || 'UNKNOWN',
      reflectiveRoadStuds: body.reflectiveRoadStuds || 'UNKNOWN',
      overallCondition: overall,
      notes: body.notes || ''
    });

    res.status(201).json({ success: true, markingObservation: obs.toObject() });
  } catch (err) {
    next(err);
  }
}

// --- SECTION 12: HISTORICAL CRASH INTELLIGENCE ---
export async function listHistoricalCrashesController(req, res, next) {
  try {
    const filter = { provenanceStatus: { $ne: 'SYNTHETIC_DEMO' } };
    if (req.query.corridorId) filter.corridorId = req.query.corridorId;
    const [crashes, segments] = await Promise.all([
      HistoricalCrashRecord.find(filter).sort({ occurredAt: -1 }).limit(200).lean(),
      req.query.corridorId ? RoadSegment.find({ corridorId: req.query.corridorId }).lean() : Promise.resolve([])
    ]);

    // Compare verified crash locations with SpeedTwin flagged segments
    const flaggedCodes = new Set(
      segments
        .filter((s) => ['PRIORITY_REVIEW', 'VERIFY_FIRST'].includes(s.quickSummary?.decisionClass))
        .map((s) => s.segmentCode)
    );
    const alignedWithFlagged = crashes.filter((c) => c.segmentCode && flaggedCodes.has(c.segmentCode)).length;

    res.json({
      success: true,
      crashes,
      comparison: {
        totalAuthorisedCrashRecords: crashes.length,
        coincidingWithFlaggedSegments: alignedWithFlagged,
        methodologicalNote:
          'Historical crash records serve as retrospective corroborating evidence only — NOT proof of future accident prediction. TomTom congestion/closures are excluded.'
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function importHistoricalCrashesController(req, res, next) {
  try {
    const { corridorId, records = [], sourceDataset = 'Authorised Crash Register Import' } = req.body || {};
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, error: 'Non-empty records array is required.' });
    }
    const segments = corridorId ? await RoadSegment.find({ corridorId }).lean() : [];

    const docs = [];
    for (const r of records.slice(0, 500)) {
      const lat = Number(r.latitude);
      const lng = Number(r.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      let matchedSeg = null;
      let minDistM = Infinity;
      for (const s of segments) {
        if (!s.geometry?.coordinates) continue;
        const dM =
          turf.pointToLineDistance(turf.point([lng, lat]), turf.lineString(s.geometry.coordinates), {
            units: 'kilometers'
          }) * 1000;
        if (dM < minDistM && dM <= 120) {
          minDistM = dM;
          matchedSeg = s;
        }
      }

      docs.push({
        crashCode: r.crashCode || `CRH-${Date.now().toString(36).toUpperCase()}-${docs.length + 1}`,
        corridorId: corridorId || matchedSeg?.corridorId || null,
        segmentId: matchedSeg?._id || null,
        segmentCode: matchedSeg?.segmentCode || null,
        location: { type: 'Point', coordinates: [lng, lat] },
        occurredAt: r.occurredAt ? new Date(r.occurredAt) : null,
        reportedSeverity: r.reportedSeverity || 'UNKNOWN',
        roadType: r.roadType || matchedSeg?.roadClassification || null,
        contributingFactors: Array.isArray(r.contributingFactors) ? r.contributingFactors : [],
        sourceDataset,
        geographicAccuracyMetres: Number(r.geographicAccuracyMetres || 50),
        provenanceStatus: 'AUTHORISED_IMPORT',
        notes: r.notes || ''
      });
    }

    if (docs.length > 0) {
      await HistoricalCrashRecord.insertMany(docs, { ordered: false }).catch(() => {});
    }
    await AuditLog.create({
      actor: req.actorName || 'Safety Engineer',
      role: 'engineer',
      action: 'HISTORICAL_CRASHES_IMPORTED',
      entityType: 'HistoricalCrashRecord',
      entityId: String(corridorId || 'global'),
      details: { importedCount: docs.length, sourceDataset }
    }).catch(() => {});

    res.status(201).json({ success: true, importedCount: docs.length });
  } catch (err) {
    next(err);
  }
}
