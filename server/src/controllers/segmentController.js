import {
  RoadSegment,
  EvidenceRecord,
  RiskAssessment,
  UncertaintyResult,
  VerificationTask,
  SpeedObservation
} from '../models/index.js';
import { loadCountryPack } from '../config/countryPack.js';
import { getOrCreateActiveModelConfig } from '../services/corridorPipelineService.js';
import { recommendSegmentInterventions } from '../services/interventions/interventionService.js';

export async function getSegmentDetails(req, res, next) {
  try {
    const segment = await RoadSegment.findById(req.params.id).lean();
    if (!segment) {
      return res.status(404).json({ success: false, error: 'Road segment not found' });
    }

    const activeConfig = await getOrCreateActiveModelConfig();
    const countryPack = loadCountryPack(activeConfig.countryPack || 'india');

    const [
      evidenceRecords,
      riskAssessment,
      uncertaintyResult,
      verificationTasks,
      speedObservations
    ] = await Promise.all([
      EvidenceRecord.find({ segmentId: segment._id }).sort({ attribute: 1 }).lean(),
      segment.latestRiskId
        ? RiskAssessment.findById(segment.latestRiskId).lean()
        : RiskAssessment.findOne({ segmentId: segment._id }).sort({ createdAt: -1 }).lean(),
      segment.latestUncertaintyId
        ? UncertaintyResult.findById(segment.latestUncertaintyId).lean()
        : UncertaintyResult.findOne({ segmentId: segment._id }).sort({ createdAt: -1 }).lean(),
      VerificationTask.find({ segmentId: segment._id })
        .sort({ status: 1, verificationPriorityScore: -1 })
        .lean(),
      SpeedObservation.find({ segmentId: segment._id, acceptedForAnalysis: true })
        .sort({ timestamp: -1 })
        .limit(50)
        .lean()
    ]);

    const recommendedInterventions = recommendSegmentInterventions(segment, countryPack);

    res.json({
      success: true,
      segment,
      evidenceRecords,
      riskAssessment,
      uncertaintyResult,
      verificationTasks,
      recommendedInterventions,
      speedObservationCount: speedObservations.length,
      speedObservationsSample: speedObservations.slice(0, 15)
    });
  } catch (err) {
    next(err);
  }
}
