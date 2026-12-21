import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import {
  connectDatabase,
  disconnectDatabase,
  getPublicDatabaseStatus
} from '../server/src/config/database.js';
import { loadCountryPack } from '../server/src/config/countryPack.js';
import { env } from '../server/src/config/env.js';
import {
  Corridor,
  RoadSegment,
  EvidenceRecord,
  SpeedObservation,
  FieldSpeedObservation,
  ModelConfiguration,
  DatasetSource,
  RiskAssessment,
  UncertaintyResult,
  VerificationTask
} from '../server/src/models/index.js';
import { computeDescriptiveStats, roundTo } from '../server/src/utils/stats.js';

/**
 * SpeedTwin V11 — Phase 0.6 Read-Only Risk Classification Consistency Audit Script
 *
 * Strictly READ-ONLY: never modifies, seeds, deletes, or overwrites database records.
 * Strictly PRIVACY-SAFE: never prints or exports credentials, URIs, tokens, or PII.
 *
 * Usage:
 *   node scripts/auditRiskClassification.mjs
 *   node scripts/auditRiskClassification.mjs --out=docs/risk-audit-summary.json
 */

function getGitMetadata() {
  try {
    const commit = execSync('git rev-parse --short HEAD', { cwd: env.ROOT_DIR, encoding: 'utf8' }).trim();
    const branch = execSync('git branch --show-current', { cwd: env.ROOT_DIR, encoding: 'utf8' }).trim();
    return { commit, branch };
  } catch {
    return { commit: 'UNAVAILABLE', branch: 'UNAVAILABLE' };
  }
}

function sha256Hex(payload) {
  return crypto.createHash('sha256').update(typeof payload === 'string' ? payload : JSON.stringify(payload)).digest('hex');
}

function hashCachedDatasets() {
  const cachedDir = path.join(env.ROOT_DIR, 'datasets', 'cached');
  const files = [
    'tn_nh36_koliyanur_valavanur.osm.json',
    'tn_sh58_chengalpattu_thirukazhukundram.osm.json'
  ];
  const result = {};
  for (const fname of files) {
    const fpath = path.join(cachedDir, fname);
    if (fs.existsSync(fpath)) {
      const buf = fs.readFileSync(fpath);
      result[fname] = {
        exists: true,
        bytes: buf.length,
        sha256: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16)
      };
    } else {
      result[fname] = { exists: false };
    }
  }
  return result;
}

function classifyReasonBreakdown(segment, risk, unc, thresholds) {
  const qs = segment.quickSummary || {};
  const decision = qs.decisionClass || risk?.decisionClass || 'UNKNOWN';
  const score = qs.safetyPriorityScore ?? risk?.safetyPriorityScore ?? null;
  const comp = qs.evidenceCompleteness ?? risk?.evidenceCompleteness ?? 0;
  const spread = unc?.interdecileSpread ?? (qs.uncertaintyUpper != null && qs.uncertaintyLower != null ? qs.uncertaintyUpper - qs.uncertaintyLower : null);
  const probExceed = unc?.probExceedReviewThreshold ?? null;
  const robustness = unc?.robustnessLabel ?? qs.robustnessLabel ?? null;
  const isSynthetic = segment.speedEstimate?.provenanceStatus === 'SYNTHETIC';

  const reasons = [];
  if (decision === 'CANNOT_ASSESS') {
    if (score === null) reasons.push('SCORE_WITHHELD_NULL');
    if (comp < thresholds.minCompletenessForAssessment) reasons.push(`COMPLETENESS_LT_${thresholds.minCompletenessForAssessment}`);
  } else if (decision === 'PRIORITY_REVIEW') {
    reasons.push('MET_ALL_PRIORITY_REVIEW_GATES');
  } else if (decision === 'VERIFY_FIRST') {
    if (comp < thresholds.minCompletenessForDecision) reasons.push(`COMPLETENESS_LT_${thresholds.minCompletenessForDecision}`);
    if (score != null && score >= thresholds.verifyFirstScoreMin) reasons.push(`SCORE_GE_${thresholds.verifyFirstScoreMin}`);
    if (probExceed != null && probExceed >= 0.35) reasons.push('PROB_EXCEED_GE_0.35');
    if (spread != null && spread >= thresholds.highUncertaintySpreadMin) reasons.push(`SPREAD_GE_${thresholds.highUncertaintySpreadMin}`);
    if (robustness === 'CONTESTED') reasons.push('ROBUSTNESS_CONTESTED');
    if (isSynthetic) reasons.push('SYNTHETIC_SPEED_BLOCKED_FROM_PRIORITY');
    if (reasons.length === 0) reasons.push('OTHER_VERIFY_FIRST');
  } else if (decision === 'MONITOR') {
    reasons.push('BELOW_VERIFY_FIRST_THRESHOLDS_AND_COMPLETENESS_OK');
  } else {
    reasons.push('UNCLASSIFIED');
  }
  return reasons;
}

export async function runReadOnlyRiskAudit({ skipDbConnect = false } = {}) {
  if (!skipDbConnect) {
    await connectDatabase();
  }

  const dbStatus = getPublicDatabaseStatus();
  const gitMeta = getGitMetadata();
  const countryPack = loadCountryPack('india');
  const activeConfig = await ModelConfiguration.findOne({ active: true }).lean()
    || await ModelConfiguration.findOne().sort({ updatedAt: -1 }).lean();

  const effectiveThresholds = {
    ...(countryPack?.riskModelConfig?.decisionThresholds || {}),
    ...(activeConfig?.decisionThresholds || {})
  };
  const effectiveWeights = {
    ...(countryPack?.riskModelConfig?.scoreWeights || {}),
    ...(activeConfig?.scoreWeights || {})
  };

  const [corridors, datasetSources, totalSpeedObs, totalFieldSpeedObs] = await Promise.all([
    Corridor.find().sort({ slug: 1 }).lean(),
    DatasetSource.find().sort({ sourceKey: 1 }).lean(),
    SpeedObservation.countDocuments(),
    FieldSpeedObservation.countDocuments()
  ]);

  const corridorAudits = [];

  for (const corr of corridors) {
    const [segments, evRecords, riskDocs, uncDocs, speedObsCount, pendingTasksCount, confirmedTasksCount] =
      await Promise.all([
        RoadSegment.find({ corridorId: corr._id }).sort({ sequenceIndex: 1 }).lean(),
        EvidenceRecord.find({ corridorId: corr._id }).lean(),
        RiskAssessment.find({ corridorId: corr._id }).lean(),
        UncertaintyResult.find({ corridorId: corr._id }).lean(),
        SpeedObservation.countDocuments({ corridorId: corr._id }),
        VerificationTask.countDocuments({ corridorId: corr._id, status: 'PENDING' }),
        VerificationTask.countDocuments({ corridorId: corr._id, status: 'CONFIRMED' })
      ]);

    const riskBySeg = new Map(riskDocs.map((r) => [String(r.segmentId), r]));
    const uncBySeg = new Map(uncDocs.map((u) => [String(u.segmentId), u]));

    const classificationDistribution = {
      PRIORITY_REVIEW: 0,
      VERIFY_FIRST: 0,
      MONITOR: 0,
      CANNOT_ASSESS: 0
    };
    const scoreTypeCounts = {};
    const primaryContextCounts = {};
    const reasonCounts = {};
    const completenessValues = [];
    const scoreValues = [];
    const vruValues = [];
    const hwyValues = [];
    const spreadValues = [];

    const missingInfrastructureCounts = {
      postedSpeedKmh: 0,
      laneCount: 0,
      medianAvailable_UNKNOWN: 0,
      medianAvailable_NO: 0,
      medianAvailable_YES: 0,
      pavedShoulder_UNKNOWN: 0,
      pedestrianSeparation_UNKNOWN: 0,
      crossingFacility_UNKNOWN: 0,
      operatingSpeedKmh_MISSING: 0
    };

    const inputFingerprintRows = [];
    const outputFingerprintRows = [];

    for (const seg of segments) {
      const qs = seg.quickSummary || {};
      const inf = seg.infrastructure || {};
      const risk = riskBySeg.get(String(seg._id)) || null;
      const unc = uncBySeg.get(String(seg._id)) || null;
      const dec = qs.decisionClass || 'CANNOT_ASSESS';
      classificationDistribution[dec] = (classificationDistribution[dec] || 0) + 1;

      const sType = qs.scoreType || risk?.scoreType || 'UNKNOWN';
      scoreTypeCounts[sType] = (scoreTypeCounts[sType] || 0) + 1;

      const pCtx = seg.primaryContext || 'unknown';
      primaryContextCounts[pCtx] = (primaryContextCounts[pCtx] || 0) + 1;

      if (typeof qs.evidenceCompleteness === 'number') completenessValues.push(qs.evidenceCompleteness);
      if (typeof qs.safetyPriorityScore === 'number') scoreValues.push(qs.safetyPriorityScore);
      if (typeof qs.vruRisk === 'number') vruValues.push(qs.vruRisk);
      if (typeof qs.openHighwayRisk === 'number') hwyValues.push(qs.openHighwayRisk);
      if (unc?.interdecileSpread != null) spreadValues.push(unc.interdecileSpread);

      if (inf.postedSpeedKmh == null) missingInfrastructureCounts.postedSpeedKmh += 1;
      if (inf.laneCount == null) missingInfrastructureCounts.laneCount += 1;
      if (inf.medianAvailable === 'UNKNOWN' || !inf.medianAvailable) missingInfrastructureCounts.medianAvailable_UNKNOWN += 1;
      else if (inf.medianAvailable === 'NO') missingInfrastructureCounts.medianAvailable_NO += 1;
      else if (inf.medianAvailable === 'YES') missingInfrastructureCounts.medianAvailable_YES += 1;
      if (inf.pavedShoulder === 'UNKNOWN' || !inf.pavedShoulder) missingInfrastructureCounts.pavedShoulder_UNKNOWN += 1;
      if (inf.pedestrianSeparation === 'UNKNOWN' || !inf.pedestrianSeparation) missingInfrastructureCounts.pedestrianSeparation_UNKNOWN += 1;
      if (inf.crossingFacility === 'UNKNOWN' || !inf.crossingFacility) missingInfrastructureCounts.crossingFacility_UNKNOWN += 1;
      if (seg.speedEstimate?.centralEstimateKmh == null) missingInfrastructureCounts.operatingSpeedKmh_MISSING += 1;

      const reasons = classifyReasonBreakdown(seg, risk, unc, effectiveThresholds);
      for (const r of reasons) {
        reasonCounts[r] = (reasonCounts[r] || 0) + 1;
      }

      inputFingerprintRows.push({
        code: seg.segmentCode,
        cls: seg.roadClassification,
        ctx: seg.primaryContext,
        lanes: inf.laneCount ?? null,
        med: inf.medianAvailable || 'UNKNOWN',
        ped: inf.pedestrianSeparation || 'UNKNOWN',
        sh: inf.pavedShoulder || 'UNKNOWN',
        maxspd: inf.postedSpeedKmh ?? null,
        opSpd: seg.speedEstimate?.centralEstimateKmh ?? null,
        opProv: seg.speedEstimate?.provenanceStatus || 'MISSING'
      });

      outputFingerprintRows.push({
        code: seg.segmentCode,
        score: qs.safetyPriorityScore ?? null,
        comp: qs.evidenceCompleteness ?? null,
        dec,
        rob: qs.robustnessLabel ?? null
      });
    }

    const evidenceStatusByAttribute = {};
    for (const ev of evRecords) {
      if (!evidenceStatusByAttribute[ev.attribute]) {
        evidenceStatusByAttribute[ev.attribute] = {
          OBSERVED: 0,
          INFERRED: 0,
          MISSING: 0,
          CONFLICTING: 0,
          SYNTHETIC: 0
        };
      }
      evidenceStatusByAttribute[ev.attribute][ev.status] =
        (evidenceStatusByAttribute[ev.attribute][ev.status] || 0) + 1;
    }

    const belowDecisionGate = completenessValues.filter((v) => v < effectiveThresholds.minCompletenessForDecision).length;
    const belowAssessmentGate = completenessValues.filter((v) => v < effectiveThresholds.minCompletenessForAssessment).length;

    corridorAudits.push({
      slug: corr.slug,
      name: corr.name,
      highwayRef: corr.highwayRef,
      provenanceMode: corr.provenanceMode,
      evidenceTier: corr.evidenceTier,
      totalLengthKm: corr.totalLengthKm,
      storedSummaryCounts: corr.summaryCounts,
      recomputedSegmentCounts: {
        totalSegments: segments.length,
        classificationDistribution
      },
      storedVsSegmentCountMismatch:
        JSON.stringify(corr.summaryCounts || {}) !== JSON.stringify(classificationDistribution),
      analysisModelVersion: corr.analysisStatus?.modelVersion || 'UNKNOWN',
      lastAnalysedAt: corr.analysisStatus?.lastRunAt || null,
      speedObservationCount: speedObsCount,
      verificationTasks: {
        pending: pendingTasksCount,
        confirmed: confirmedTasksCount
      },
      evidenceCompletenessStats: {
        ...computeDescriptiveStats(completenessValues),
        countBelowDecisionGate: belowDecisionGate,
        decisionGateThreshold: effectiveThresholds.minCompletenessForDecision,
        countBelowAssessmentGate: belowAssessmentGate,
        assessmentGateThreshold: effectiveThresholds.minCompletenessForAssessment
      },
      safetyPriorityScoreStats: computeDescriptiveStats(scoreValues),
      vruRiskStats: computeDescriptiveStats(vruValues),
      openHighwayRiskStats: computeDescriptiveStats(hwyValues),
      monteCarloSpreadStats: computeDescriptiveStats(spreadValues),
      scoreTypeCounts,
      primaryContextCounts,
      missingInfrastructureCounts,
      evidenceStatusByAttribute,
      classificationReasonCounts: reasonCounts,
      reproducibleFingerprints: {
        inputAttributesSha256: sha256Hex(inputFingerprintRows).slice(0, 24),
        outputClassificationsSha256: sha256Hex(outputFingerprintRows).slice(0, 24)
      }
    });
  }

  const summary = {
    schemaVersion: 'speedtwin-v11-risk-audit-1.0.0',
    generatedAt: new Date().toISOString(),
    readOnlyAudit: true,
    privacyNotice: 'Contains zero database credentials, URIs, API keys, or personal identifiers.',
    environment: {
      nodeVersion: process.version,
      databaseMode: dbStatus.mode,
      databaseProvider: dbStatus.provider,
      cloudPrimaryConnected: dbStatus.cloudPrimaryConnected,
      isFallbackDatabase: dbStatus.isFallbackDatabase,
      databaseName: dbStatus.databaseName
    },
    versioning: {
      gitCommit: gitMeta.commit,
      gitBranch: gitMeta.branch,
      algorithmVersion: activeConfig?.versionTag || 'v7.0.0',
      calibrationVersion: activeConfig?.calibrationVersion || 'baseline',
      countryPackVersion: countryPack?.packVersion || '7.0.0',
      monteCarloIterations: activeConfig?.monteCarloIterations || env.MONTE_CARLO_ITERATIONS,
      randomSeed: activeConfig?.randomSeed || env.RANDOM_SEED,
      scoreWeights: effectiveWeights,
      decisionThresholds: effectiveThresholds
    },
    datasetVersions: {
      cachedOsmSnapshots: hashCachedDatasets(),
      databaseDatasetSources: datasetSources.map((d) => ({
        sourceKey: d.sourceKey,
        category: d.category,
        provenanceMode: d.provenanceMode,
        recordCount: d.recordCount,
        accessDate: d.accessDate
      }))
    },
    totals: {
      corridorCount: corridors.length,
      totalSegments: corridorAudits.reduce((s, c) => s + c.recomputedSegmentCounts.totalSegments, 0),
      totalSpeedObservations: totalSpeedObs,
      totalFieldSpeedObservations: totalFieldSpeedObs
    },
    corridors: corridorAudits
  };

  if (!skipDbConnect) {
    await disconnectDatabase();
  }
  return summary;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  const outPath = outArg ? outArg.slice('--out='.length) : null;
  runReadOnlyRiskAudit()
    .then((report) => {
      const json = JSON.stringify(report, null, 2);
      if (outPath) {
        const resolved = path.resolve(process.cwd(), outPath);
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        fs.writeFileSync(resolved, json, 'utf8');
        console.log(`[RiskAudit] Privacy-safe comparison summary written to ${resolved}`);
      } else {
        console.log(json);
      }
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[RiskAudit] Failed:', err.message);
      await disconnectDatabase().catch(() => {});
      process.exit(1);
    });
}
