import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  Gauge,
  ShieldCheck,
  Activity,
  FileSearch
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import { segmentApi, verificationApi } from '../api/client.js';
import { DECISION_META, formatContextLabel, formatINR } from '../utils/formatters.js';

export default function SegmentInspectorDrawer({ segmentId, onClose, onVerified }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [verifyingTaskId, setVerifyingTaskId] = useState(null);

  useEffect(() => {
    if (!segmentId) return;
    let cancelled = false;
    setLoading(true);
    segmentApi
      .getDetails(segmentId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [segmentId]);

  if (!segmentId) return null;

  const seg = data?.segment;
  const risk = data?.riskAssessment;
  const unc = data?.uncertaintyResult;
  const evidence = data?.evidenceRecords || [];
  const tasks = data?.verificationTasks || [];
  const interventions = data?.recommendedInterventions || [];

  const handleQuickVerify = async (task, option) => {
    setVerifyingTaskId(task._id);
    try {
      await verificationApi.confirm(task._id, {
        confirmedValue: option.value,
        confirmedBy: 'Corridor Map Engineer',
        evidenceSourceNote: `Inspector confirmation: ${option.label}`
      });
      const updated = await segmentApi.getDetails(segmentId);
      setData(updated);
      if (onVerified) onVerified();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setVerifyingTaskId(null);
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-[560px] bg-slate-950 border-l border-slate-800 shadow-2xl flex flex-col">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-900/90 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-100 font-mono">
              {seg?.segmentCode || 'Loading segment...'}
            </h2>
            {seg?.quickSummary?.decisionClass && (
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                  DECISION_META[seg.quickSummary.decisionClass]?.bgClass
                }`}
              >
                {DECISION_META[seg.quickSummary.decisionClass]?.label}
              </span>
            )}
          </div>
          {seg && (
            <p className="text-[11px] text-slate-400 mt-0.5">
              km {seg.chainageStartKm} – {seg.chainageEndKm} ({seg.lengthMetres}m) · {seg.indiaClass}
            </p>
          )}
        </div>
        <button
          onClick={onClose}
          aria-label="Close Segment Inspector"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-5 border-b border-slate-800 flex gap-3 text-xs bg-slate-900/50">
        {[
          { id: 'overview', label: 'Risk & Benchmark' },
          { id: 'uncertainty', label: 'Uncertainty' },
          { id: 'evidence', label: `Evidence (${evidence.length})` },
          { id: 'actions', label: `Verify & Treatments` }
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`py-2.5 border-b-2 font-medium transition ${
              activeTab === t.id
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {loading || !seg ? (
          <div className="text-xs text-slate-400 py-8 text-center">
            Loading segment diagnostics...
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <div className="space-y-4">
                {/* Key Scores Grid */}
                <div className="grid grid-cols-3 gap-2.5">
                  <MetricBox
                    label="Priority Score"
                    value={seg.quickSummary?.safetyPriorityScore ?? 'Withheld'}
                    sub={`P10–P90: ${seg.quickSummary?.uncertaintyLower ?? '-'}–${
                      seg.quickSummary?.uncertaintyUpper ?? '-'
                    }`}
                  />
                  <MetricBox
                    label="Safe Benchmark"
                    value={
                      seg.benchmark?.candidateBenchmarkKmh != null
                        ? `${seg.benchmark.candidateBenchmarkKmh} km/h`
                        : 'N/A'
                    }
                    sub={`Sep: ${seg.infrastructure?.pedestrianSeparation}`}
                  />
                  <MetricBox
                    label="Operating Speed"
                    value={
                      seg.speedEstimate?.centralEstimateKmh != null
                        ? `${seg.speedEstimate.centralEstimateKmh} km/h`
                        : 'Unobserved'
                    }
                    sub={seg.speedEstimate?.provenanceStatus || 'MISSING'}
                  />
                </div>

                {/* Explanation */}
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
                  <div className="font-semibold text-slate-100 mb-1 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Selective Decision Rationale ({seg.quickSummary?.scoreType})
                  </div>
                  {seg.quickSummary?.explanation}
                </div>

                {/* Multi-label Contexts */}
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-200">
                    Coexisting Road Contexts
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(seg.contexts || []).map((c) => (
                      <span
                        key={c}
                        className={`text-[11px] px-2 py-0.5 rounded border ${
                          c === seg.primaryContext
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-semibold'
                            : 'bg-slate-800 border-slate-700 text-slate-300'
                        }`}
                      >
                        {formatContextLabel(c)}
                      </span>
                    ))}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Buildings (60m): {seg.contextualFeatures?.buildingCount60m} · Junctions (75m):{' '}
                    {seg.contextualFeatures?.junctionCount75m} · Curvature:{' '}
                    {seg.contextualFeatures?.curvatureDegPer100m}°/100m
                    {seg.contextualFeatures?.nearestSchoolDistM != null &&
                      ` · Nearest School: ${seg.contextualFeatures.nearestSchoolDistM}m (${seg.contextualFeatures.nearestSchoolName})`}
                  </div>
                </div>

                {/* Dual Risk Modules */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-3">
                    <div className="flex justify-between items-center mb-1.5">
                      <span className="text-xs font-semibold text-sky-300">Module A: VRU Risk</span>
                      <span className="font-mono text-sm font-bold text-slate-100">
                        {risk?.vruModule?.relativeRiskIndicator ?? seg.quickSummary?.vruRisk}
                      </span>
                    </div>
                    <ul className="text-[11px] text-slate-400 space-y-1 list-disc pl-3.5">
                      {(risk?.vruModule?.contributingFactors || ['No major VRU triggers']).map(
                        (f, i) => (
                          <li key={i}>{f}</li>
                        )
                      )}
                    </ul>
                  </div>

                  <div className="rounded-lg bg-slate-900 border border-slate-800 p-3">
                    <div className="flex justify-between items-center mb-1.5">
                      <span className="text-xs font-semibold text-amber-300">
                        Module B: Open-Hwy Risk
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-100">
                        {risk?.openHighwayModule?.relativeRiskIndicator ??
                          seg.quickSummary?.openHighwayRisk}
                      </span>
                    </div>
                    <ul className="text-[11px] text-slate-400 space-y-1 list-disc pl-3.5">
                      {(
                        risk?.openHighwayModule?.contributingFactors || [
                          'No open-highway hazards flagged'
                        ]
                      ).map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Personal vs Collective Harm + Separation Branching */}
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-3 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Personal Risk (per-user severity):</span>
                    <span className="font-mono font-semibold text-slate-100">
                      {seg.quickSummary?.personalRisk} / 100
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Collective Harm (exposure-weighted):</span>
                    <span className="font-mono font-semibold text-slate-100">
                      {seg.quickSummary?.collectiveHarm} / 100 (Exposure Index:{' '}
                      {seg.exposure?.relativeExposureIndex})
                    </span>
                  </div>
                  {seg.benchmark?.alternativeScenarios?.ifPedestrianSeparatedKmh != null && (
                    <div className="pt-1.5 border-t border-slate-800 text-[11px] text-amber-300">
                      Separation Branching: Unseparated ={' '}
                      {seg.benchmark.alternativeScenarios.ifPedestrianUnseparatedKmh} km/h vs
                      Separated = {seg.benchmark.alternativeScenarios.ifPedestrianSeparatedKmh} km/h
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'uncertainty' && unc && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <MetricBox
                    label="Robustness"
                    value={unc.robustnessLabel}
                    sub={`P(>=Review): ${Math.round((unc.probExceedReviewThreshold || 0) * 100)}%`}
                  />
                  <MetricBox
                    label="P10 – P90 Spread"
                    value={`${unc.p10Score} – ${unc.p90Score}`}
                    sub={`Width: ${unc.interdecileSpread} pts`}
                  />
                  <MetricBox
                    label="Rank Interval"
                    value={`#${unc.rankInterval?.[0] ?? '-'} – #${unc.rankInterval?.[1] ?? '-'}`}
                    sub={`${unc.iterations} seeded draws`}
                  />
                </div>

                {/* Monte Carlo Histogram */}
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-3">
                  <div className="text-xs font-semibold text-slate-200 mb-2 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-emerald-400" />
                    Monte Carlo Priority Score Distribution
                  </div>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={unc.histogramBins || []}>
                        <XAxis dataKey="binLabel" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                        <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: '#334155',
                            fontSize: '11px'
                          }}
                        />
                        <Bar dataKey="count" fill="#10b981" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Three-Layer Uncertainty */}
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-3 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-200">
                    Three-Layer Uncertainty Decomposition (Dominant:{' '}
                    <span className="text-amber-300">{unc.threeLayerUncertainty?.dominantSource}</span>)
                  </div>
                  {[
                    ['Data Uncertainty (missingness)', unc.threeLayerUncertainty?.dataUncertainty, 'bg-amber-400'],
                    ['Model Uncertainty (speed/exposure proxy)', unc.threeLayerUncertainty?.modelUncertainty, 'bg-sky-400'],
                    ['Structural Uncertainty (benchmark assumptions)', unc.threeLayerUncertainty?.structuralUncertainty, 'bg-purple-400']
                  ].map(([label, val, barColor]) => (
                    <div key={label} className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>{label}</span>
                        <span className="font-mono">{Math.round((val || 0) * 100)}%</span>
                      </div>
                      <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${barColor}`}
                          style={{ width: `${Math.round((val || 0) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Sensitivity Swing */}
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-200">
                    Conditional Attribute Sensitivity (Score Swing)
                  </div>
                  {(unc.attributeSensitivity || []).map((a) => {
                    const attrLabels = {
                      operatingSpeedKmh: 'Operating Speed Calibration',
                      pedestrianSeparation: 'Pedestrian Separation Status',
                      medianAvailable: 'Physical Median / Divided Status'
                    };
                    return (
                      <div
                        key={a.attribute}
                        className="flex justify-between items-center text-xs border-b border-slate-800/70 pb-1"
                      >
                        <span className="text-slate-300">
                          {attrLabels[a.attribute] || a.attribute}{' '}
                          <span className="text-[10px] text-slate-500 font-mono">({a.status})</span>
                        </span>
                        <span className="font-mono text-amber-300">
                          ±{a.meanScoreSwing ?? a.scoreSwingPoints ?? 0} pts
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'evidence' && (
              <div className="space-y-2.5">
                <div className="text-xs text-slate-400 flex items-center gap-1.5">
                  <FileSearch className="w-3.5 h-3.5 text-cyan-400" />
                  Evidence Completeness: {Math.round((seg.quickSummary?.evidenceCompleteness || 0) * 100)}%
                  (Missing tags are never assumed absent)
                </div>
                {evidence.map((ev) => (
                  <div
                    key={ev._id}
                    className="rounded-lg bg-slate-900 border border-slate-800 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-100">{ev.attribute}</span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          ev.status === 'OBSERVED'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : ev.status === 'SYNTHETIC'
                              ? 'bg-purple-500/20 text-purple-200 border-purple-500/40'
                              : ev.status === 'MISSING'
                                ? 'bg-red-500/15 text-red-300 border-red-500/40'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {ev.status}
                      </span>
                    </div>
                    <div className="text-slate-200">
                      Value: <strong>{ev.value != null ? String(ev.value) : 'Missing / Unverified'}</strong>{' '}
                      {ev.unit || ''}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Source: {ev.source || 'None'} · {ev.processingMethod}
                    </div>
                    {ev.knownLimitations && (
                      <div className="text-[11px] text-slate-500 italic">{ev.knownLimitations}</div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'actions' && (
              <div className="space-y-4">
                <div>
                  <h4 className="text-xs font-semibold text-slate-200 mb-2">
                    Pending Field Verification Tasks ({tasks.filter((t) => t.status === 'PENDING').length})
                  </h4>
                  {tasks.length === 0 ? (
                    <p className="text-xs text-slate-400">No verification tasks on this segment.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {tasks.map((t) => (
                        <div
                          key={t._id}
                          className="rounded-lg bg-slate-900 border border-slate-800 p-3 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-semibold text-amber-300">
                              {t.missingAttribute}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              Status: <strong>{t.status}</strong> · VoI: {t.verificationPriorityScore}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300">{t.reasonForVerification}</p>
                          {t.status === 'PENDING' && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {(t.candidateOptions || []).map((opt) => (
                                <button
                                  key={String(opt.value)}
                                  disabled={verifyingTaskId === t._id}
                                  onClick={() => handleQuickVerify(t, opt)}
                                  className="px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-200 text-[11px] transition disabled:opacity-50"
                                >
                                  Confirm: {opt.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-200 mb-2">
                    Eligible IRC Countermeasures (Illustrative Screening)
                  </h4>
                  {interventions.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No context-triggered structural treatments flagged for this segment.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {interventions.map((trt) => (
                        <div
                          key={trt.treatmentId}
                          className="rounded-lg bg-slate-900 border border-slate-800 p-3 text-xs space-y-1"
                        >
                          <div className="flex justify-between items-start gap-2">
                            <span className="font-semibold text-slate-100">{trt.name}</span>
                            <span className="font-mono text-emerald-300 shrink-0">
                              {formatINR(trt.estimatedCostINR)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Est. Relative Benefit: {trt.estimatedRelativeBenefit} (range{' '}
                            {trt.benefitUncertaintyRange?.join('–')}) ·{' '}
                            {(trt.guidelineReferences || []).join(' | ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function MetricBox({ label, value, sub }) {
  return (
    <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
      <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
      <div className="text-sm font-bold text-slate-100 mt-0.5 truncate">{value}</div>
      <div className="text-[10px] text-slate-400 truncate mt-0.5">{sub}</div>
    </div>
  );
}
