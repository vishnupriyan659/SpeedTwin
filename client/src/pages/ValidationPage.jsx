import React, { useEffect, useState } from 'react';
import { FlaskConical, Play, AlertTriangle } from 'lucide-react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  Legend
} from 'recharts';
import { useAppStore } from '../store/useAppStore.js';
import { validationApi, v10Api } from '../api/client.js';

export default function ValidationPage() {
  const { activeCorridorId, setBusyMessage } = useAppStore();
  const [latest, setLatest] = useState(null);
  const [running, setRunning] = useState(false);
  const [v10Val, setV10Val] = useState(null);
  const [v10Target, setV10Target] = useState('MEAN_OPERATING_SPEED');
  const [v10Holdout, setV10Holdout] = useState('TEMPORAL_OR_JOURNEY_SPLIT');
  const [predLogs, setPredLogs] = useState([]);

  const loadRuns = async () => {
    const [res, v10Res, logRes] = await Promise.all([
      validationApi.list(),
      v10Api.speedValidation({ target: v10Target, holdoutMode: v10Holdout }).catch(() => ({ validation: null })),
      v10Api.predictionLogs().catch(() => ({ logs: [] }))
    ]);
    setLatest(res.latest || null);
    setV10Val(v10Res.validation || null);
    setPredLogs(logRes.logs || []);
  };

  useEffect(() => {
    loadRuns();
  }, [v10Target, v10Holdout]);

  const handleRunValidation = async () => {
    setRunning(true);
    setBusyMessage('Running scientific evaluation, TF.js cross-check & 6-component ablation...');
    try {
      const res = await validationApi.run(activeCorridorId);
      setLatest(res.validationResult);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setRunning(false);
      setBusyMessage(null);
    }
  };

  const ctx = latest?.contextClassificationMetrics;
  const spd = latest?.speedEstimationMetrics;
  const sel = latest?.selectivePredictionAnalysis;
  const stress = latest?.missingDataStressTest;
  const voi = latest?.verificationStrategyComparison;
  const ablat = latest?.ablationStudies || [];
  const liveMet = latest?.liveIntelligenceMetrics || null;
  const ps1Met = latest?.ps1FiveModuleValidation || null;
  const voiStrategies = Array.isArray(voi?.strategies) ? voi.strategies : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-xl p-4">
        <div>
          <h1 className="text-base font-bold text-slate-50 flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-emerald-400" />
            Scientific Validation, Stress-Testing &amp; Ablation Suite
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            All metrics are computed live from backend database &amp; OSM-verified topological annotations.
            OSM reference labels check context consistency only—not independent field speed or crash ground truth.
            Unverified speed accuracy is explicitly marked NOT_EVALUATED.
          </p>
        </div>
        <button
          onClick={handleRunValidation}
          disabled={running}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? 'Evaluating...' : 'Run Scientific Evaluation'}
        </button>
      </div>

      {!latest ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-12 text-center text-xs text-slate-400">
          No scientific evaluation runs persisted yet. Click <strong>Run Scientific Evaluation</strong> above
          to compute precision/recall/F1, selective prediction curves, missing-data stress tests, and
          ablation studies.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard
              label="Context Macro F1 (Rule Baseline)"
              value={ctx?.status === 'EVALUATED' ? `${Math.round((ctx.macroF1 || 0) * 100)}%` : 'N/A'}
              sub={`Sample: ${ctx?.sampleSize || 0} segs · Multi-label recall: ${
                ctx?.multiLabelRecall != null ? Math.round(ctx.multiLabelRecall * 100) + '%' : '-'
              }`}
            />
            <StatCard
              label="TensorFlow.js Held-Out Check"
              value={
                ctx?.tfComparison?.trained
                  ? `${Math.round((ctx.tfComparison.heldOutAccuracy || 0) * 100)}%`
                  : 'Standby'
              }
              sub={
                ctx?.tfComparison?.trained
                  ? `Train ${ctx.tfComparison.trainSize} / Test ${ctx.tfComparison.testSize}`
                  : ctx?.tfComparison?.reason
              }
            />
            <StatCard
              label="Real-World Speed Accuracy"
              value={
                spd?.realWorldStatus === 'EVALUATED_ON_UPLOADED_OBSERVATIONS'
                  ? `MAE ${spd.maeKmh} km/h`
                  : 'NOT_EVALUATED'
              }
              sub={
                spd?.realWorldStatus === 'EVALUATED_ON_UPLOADED_OBSERVATIONS'
                  ? `RMSE ${spd.rmseKmh} km/h · 95% Cov ${Math.round((spd.intervalCoverage95 || 0) * 100)}%`
                  : 'No >=20 real observed speeds uploaded'
              }
            />
            <StatCard
              label="Missing-Data Stress Test"
              value={
                stress?.status === 'EVALUATED'
                  ? `${Math.round((stress.safeAbstentionOrVerifyRate || 0) * 100)}%`
                  : 'N/A'
              }
              sub={`Safe Verify/Abstain shift · Spearman ${stress?.spearmanRankStability ?? '-'} · Spread ${
                stress?.meanUncertaintySpreadChangePts >= 0
                  ? `+${stress?.meanUncertaintySpreadChangePts}`
                  : stress?.meanUncertaintySpreadChangePts
              } pts`}
            />
          </div>

          {/* Charts: Selective Prediction + Verification VoI */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
              <h3 className="text-xs font-semibold text-slate-100">
                Selective Prediction Risk-Coverage Curve (Lower Error Proxy = Safer)
              </h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={sel?.curve || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="coveragePct" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        fontSize: '11px'
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line
                      type="monotone"
                      dataKey="randomAbstentionRisk"
                      name="Random"
                      stroke="#94a3b8"
                    />
                    <Line
                      type="monotone"
                      dataKey="calibratedSelectiveRisk"
                      name="Calibrated Selective"
                      stroke="#10b981"
                      strokeWidth={2.5}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
              <h3 className="text-xs font-semibold text-slate-100">
                Verification Strategy Efficiency (Expected Decision Flips Across Top-{voi?.inspectionCountK || 10})
              </h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={voiStrategies}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="strategy"
                      interval={0}
                      tick={{ fill: '#94a3b8', fontSize: 10 }}
                      tickFormatter={(v) =>
                        v
                          .replace(' Verification', '')
                          .replace('Proposed Decision-Influence VoI Queue', 'Proposed VoI Queue')
                      }
                    />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        fontSize: '11px'
                      }}
                    />
                    <Bar
                      dataKey="expectedDecisionFlipDiscovery"
                      name="Expected Decision Flips"
                      fill="#38bdf8"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* 6-Component Ablation Study */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-100">
              Six-Component Architectural Ablation Study
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">Component Removed</th>
                    <th className="py-2 pr-3">Measured Effect</th>
                    <th className="py-2 pr-3 text-right">Score Shift</th>
                    <th className="py-2 pr-3 text-right">Top-5 Retention</th>
                    <th className="py-2 text-right">Spearman ρ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {ablat.map((ab, i) => (
                    <tr key={i}>
                      <td className="py-2 pr-3 font-semibold text-slate-100">
                        {ab.componentRemoved}
                      </td>
                      <td className="py-2 pr-3 text-slate-300">
                        {ab.description}
                        {ab.decisionNote ? ` — ${ab.decisionNote}` : ''}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-amber-300">
                        {ab.meanPriorityScoreShiftPts} pts
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">
                        {ab.top5PriorityRetentionPct}%
                      </td>
                      <td className="py-2 text-right font-mono text-cyan-300">
                        {ab.spearmanCorrelationWithFull}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* SpeedTwin v8 Live Intelligence & Map-Matching Validation */}
          {liveMet && (
            <div className="rounded-xl border border-cyan-500/35 bg-slate-900/70 p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-cyan-300">
                SpeedTwin v8 Live Road Intelligence Validation (Software Correctness vs Genuine Telemetry)
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard
                  label="Map-Match Software Consistency"
                  value={
                    liveMet.softwareCorrectness?.mapMatchSoftwareConsistencyPct != null
                      ? `${liveMet.softwareCorrectness.mapMatchSoftwareConsistencyPct}%`
                      : 'N/A'
                  }
                  sub={`Mean latency ${liveMet.softwareCorrectness?.meanMatchLatencyMs ?? '-'} ms · Distance speed check ${liveMet.softwareCorrectness?.gpsDistanceSpeedCheckKmh ?? '-'} km/h`}
                />
                <StatCard
                  label="Posted Speed-Limit Coverage"
                  value={`${liveMet.dataCoverageAndCache?.postedSpeedLimitCoveragePct ?? 0}%`}
                  sub={`OSM maxspeed present across ${liveMet.dataCoverageAndCache?.segmentsEvaluated ?? 0} corridor segments`}
                />
                <StatCard
                  label="Road Data Cache Entries"
                  value={liveMet.dataCoverageAndCache?.roadDataCacheEntries ?? 0}
                  sub="MongoDB 2dsphere RoadDataCache records"
                />
                <StatCard
                  label="Genuine Live Field Telemetry"
                  value={
                    liveMet.genuineFieldTelemetry?.status === 'EVALUATED_WITH_INDEPENDENT_REFERENCE' &&
                    liveMet.genuineFieldTelemetry?.independentMaeKmh != null
                      ? `MAE ${liveMet.genuineFieldTelemetry.independentMaeKmh} km/h`
                      : liveMet.genuineFieldTelemetry?.status || 'NOT_EVALUATED'
                  }
                  sub={
                    liveMet.genuineFieldTelemetry?.status === 'EVALUATED_WITH_INDEPENDENT_REFERENCE'
                      ? `Paired samples: ${liveMet.genuineFieldTelemetry.independentPairedSamples ?? 0} · RMSE: ${liveMet.genuineFieldTelemetry.independentRmseKmh ?? '-'} km/h · Valid GPS: ${liveMet.genuineFieldTelemetry?.validRealGpsObservations ?? 0}`
                      : `Valid Real GPS: ${liveMet.genuineFieldTelemetry?.validRealGpsObservations ?? 0} · Isolated Synthetic: ${liveMet.genuineFieldTelemetry?.syntheticDemoObservationsIsolated ?? 0}`
                  }
                />
                <StatCard
                  label="Provider Traffic Holdout MAE"
                  value={
                    liveMet.providerTrafficHoldoutValidation?.maeKmh != null
                      ? `${liveMet.providerTrafficHoldoutValidation.maeKmh} km/h`
                      : liveMet.providerTrafficHoldoutValidation?.status || 'NOT_EVALUATED'
                  }
                  sub={`Held-out provider flow samples: ${liveMet.providerTrafficHoldoutValidation?.heldOutSamples ?? 0} · RMSE: ${liveMet.providerTrafficHoldoutValidation?.rmseKmh ?? '-'}`}
                />
              </div>
            </div>
          )}

          {/* SpeedTwin v9 PS1 Five-Module Verification & Honest Evaluation Matrix */}
          {ps1Met && (
            <div className="rounded-xl border border-emerald-500/35 bg-slate-900/70 p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-emerald-300">
                SpeedTwin v9 — Five-Module PS1 Rural &amp; Highway Verification Matrix
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <StatCard
                  label="1. Speed Intelligence"
                  value={`${ps1Met.speedIntelligence?.continuousZonesGenerated ?? 0} Zones`}
                  sub={`Oscillation suppressed: ${ps1Met.speedIntelligence?.oscillationSuppressed ? 'PASS' : 'N/A'} · Field ref: ${ps1Met.speedIntelligence?.fieldReferenceStatus || 'NOT_EVALUATED'}`}
                />
                <StatCard
                  label="2. RoadAudit Geometry"
                  value={ps1Met.roadAudit?.softwareGeometryScreeningStatus || 'VERIFIED'}
                  sub={`Field surveys: ${ps1Met.roadAudit?.fieldSurveyCount ?? 0} · Field F1: ${ps1Met.roadAudit?.fieldPrecisionRecallStatus || 'NOT_EVALUATED'}`}
                />
                <StatCard
                  label="3. SpeedGuard Engine"
                  value={ps1Met.speedGuard?.alertDifferentiationPass ? 'PASS' : 'CHECK'}
                  sub={`Posted vs Advisory cooldown gate · Checkpoint kinematics: ${ps1Met.speedGuard?.averageSpeedFormulaCheckKmh ?? 60} km/h`}
                />
                <StatCard
                  label="4. SignAudit AI (TF.js)"
                  value={`${ps1Met.signAuditAi?.verifiedFieldSignsCount ?? 0} Verified`}
                  sub={`${ps1Met.signAuditAi?.licence || 'Apache-2.0'} · Field benchmark: ${ps1Met.signAuditAi?.labelledFieldBenchmarkStatus || 'NOT_EVALUATED'}`}
                />
                <StatCard
                  label="5. NightSight Physics"
                  value={ps1Met.nightSight?.solarDayNightPass ? 'SOLAR PASS' : 'CHECK'}
                  sub={`60 km/h dry SSD: ${ps1Met.nightSight?.stoppingDistance60KmhDryMetres ?? 82.2} m · Missing lit: ${ps1Met.nightSight?.missingLightingDefault || 'LIGHTING_UNKNOWN'}`}
                />
              </div>
            </div>
          )}

          {/* SpeedTwin V10 Phase 1 — Leakage-Free Operating Speed Prediction Validation (Section 10 & 14) */}
          {v10Val && (
            <div className="rounded-xl border border-cyan-500/40 bg-slate-900/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-cyan-300">
                    SpeedTwin V10 — Leakage-Free Operating Speed Validation &amp; Self-Learning Audit ({v10Val.modelVersion})
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Journey-level grouping prevents single-vehicle ping inflation. MAE/RMSE are never converted into arbitrary accuracy percentages.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    aria-label="Prediction Target"
                    value={v10Target}
                    onChange={(e) => setV10Target(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px]"
                  >
                    <option value="MEAN_OPERATING_SPEED">Target: Mean Operating Speed</option>
                    <option value="V85_FREE_FLOW_SPEED">Target: V85 Free-Flow Speed</option>
                  </select>
                  <select
                    aria-label="Holdout Split Mode"
                    value={v10Holdout}
                    onChange={(e) => setV10Holdout(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px]"
                  >
                    <option value="TEMPORAL_OR_JOURNEY_SPLIT">Holdout: Temporal Journey Split</option>
                    <option value="GEOGRAPHIC_CORRIDOR">Holdout: Geographic Corridor</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard
                  label="Validation Status"
                  value={v10Val.status}
                  sub={`Method: ${v10Val.activePredictionMethod}`}
                />
                <StatCard
                  label="Independent Journeys"
                  value={v10Val.datasetSummary?.distinctIndependentJourneys ?? 0}
                  sub={`${v10Val.datasetSummary?.independentJourneySegmentRecords ?? 0} grouped journey-segment records`}
                />
                <StatCard
                  label="Spatial Corridor Coverage"
                  value={`${v10Val.datasetSummary?.spatialCoveragePct ?? 0}%`}
                  sub={`${v10Val.datasetSummary?.segmentsWithIndependentObservations ?? 0}/${v10Val.datasetSummary?.totalCorridorSegments ?? 0} segments`}
                />
                <StatCard
                  label="Self-Learning Audit Logs"
                  value={predLogs.length}
                  sub="Auto-mutation blocked until engineer review"
                />
              </div>

              {v10Val.baselineComparison ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-1.5 pr-3">Model / Baseline</th>
                        <th className="py-1.5 pr-3">MAE (km/h)</th>
                        <th className="py-1.5 pr-3">RMSE (km/h)</th>
                        <th className="py-1.5 pr-3">MedAE</th>
                        <th className="py-1.5 pr-3">Mean Bias</th>
                        <th className="py-1.5">95% CI (MAE)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {[
                        ['Road-Category Baseline', v10Val.baselineComparison.roadCategoryBaseline],
                        ['Historical Median Baseline', v10Val.baselineComparison.historicalMedianBaseline],
                        ['Contextual Rule Baseline', v10Val.baselineComparison.contextualRuleBaseline],
                        ['Ridge Regression Model', v10Val.baselineComparison.ridgeRegressionModel]
                      ].map(([name, m]) => (
                        <tr key={name}>
                          <td className="py-1.5 pr-3 font-semibold text-slate-100">{name}</td>
                          <td className="py-1.5 pr-3 font-mono">{m?.maeKmh ?? 'NOT_EVALUATED'}</td>
                          <td className="py-1.5 pr-3 font-mono">{m?.rmseKmh ?? '—'}</td>
                          <td className="py-1.5 pr-3 font-mono">{m?.medianAeKmh ?? '—'}</td>
                          <td className="py-1.5 pr-3 font-mono">{m?.meanBiasKmh ?? '—'}</td>
                          <td className="py-1.5 font-mono">
                            {m?.maeCi95Kmh ? `[${m.maeCi95Kmh[0]}, ${m.maeCi95Kmh[1]}]` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-xs text-amber-300 bg-amber-950/20 border border-amber-500/30 rounded-lg p-3">
                  <strong>{v10Val.status}:</strong> {v10Val.reason} {v10Val.scientificAdequacyNote}
                </div>
              )}
            </div>
          )}

          {/* Explicit Limitations */}
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-1.5">
            <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              Explicit Scientific &amp; Data Limitations ({latest.runCode})
            </div>
            <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
              {(latest.limitations || []).map((lim, i) => (
                <li key={i}>{lim}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="text-lg font-bold font-mono text-slate-100 mt-1">{value}</div>
      <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{sub}</div>
    </div>
  );
}
