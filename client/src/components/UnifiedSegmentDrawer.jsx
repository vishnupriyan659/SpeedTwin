import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Gauge,
  Compass,
  ShieldCheck,
  Signpost,
  Moon,
  CheckCircle2,
  AlertTriangle,
  ExternalLink
} from 'lucide-react';
import { v9Api, verificationApi } from '../api/client.js';
import { DECISION_META, formatContextLabel, formatINR } from '../utils/formatters.js';

const FIVE_TABS = [
  { id: 'speed', label: '1. Speed', icon: Gauge },
  { id: 'design', label: '2. Design', icon: Compass },
  { id: 'compliance', label: '3. Compliance', icon: ShieldCheck },
  { id: 'signage', label: '4. Signage', icon: Signpost },
  { id: 'night', label: '5. Night', icon: Moon }
];

export default function UnifiedSegmentDrawer({
  segmentId,
  daylightScenario = 'ACTUAL',
  onClose,
  onVerified
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('speed');
  const [verifyingId, setVerifyingId] = useState(null);

  const loadUnified = async () => {
    if (!segmentId) return;
    setLoading(true);
    try {
      const res = await v9Api.unifiedSegment(segmentId, { daylightScenario });
      setData(res);
    } catch {
      // ignore cancelled fetch
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUnified();
  }, [segmentId, daylightScenario]);

  if (!segmentId) return null;

  const seg = data?.segment;
  const uni = data?.unifiedAssessment;
  const tabs = data?.tabs || {};
  const tasks = data?.verificationTasks || [];
  const decMeta = DECISION_META[uni?.decisionClass || seg?.quickSummary?.decisionClass || 'VERIFY_FIRST'];

  const handleQuickVerify = async (task, valLabel) => {
    setVerifyingId(task._id);
    try {
      await verificationApi.confirm(task._id, {
        confirmedValue: valLabel,
        confirmedBy: 'Rural Safety Command Engineer',
        evidenceSourceNote: `Command Centre unified inspection: ${valLabel}`
      });
      await loadUnified();
      if (onVerified) onVerified();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setVerifyingId(null);
    }
  };

  const spdCats = tabs.speedIntelligence?.categories || {};
  const spdExplain = tabs.speedIntelligence?.explainability || null;
  const spdUnc = tabs.speedIntelligence?.uncertaintyAssessment || null;
  const rd = tabs.roadDesign || {};
  const comp = tabs.speedCompliance || {};
  const sig = tabs.signage || {};
  const night = tabs.nightVisibility || {};

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-[580px] bg-[#0B1220] border-l border-slate-800 shadow-2xl flex flex-col text-slate-100">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 bg-[#111C2E] flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-bold font-mono text-slate-50">
              {seg?.segmentCode || 'Loading segment...'}
            </h2>
            {decMeta && (
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${decMeta.bgClass}`}>
                {decMeta.label}
              </span>
            )}
            {rd.alignmentRole && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                {rd.alignmentRole}
              </span>
            )}
          </div>
          {seg && (
            <p className="text-[11px] text-slate-400 mt-0.5">
              km {seg.chainageStartKm}–{seg.chainageEndKm} ({seg.lengthMetres} m) · {formatContextLabel(seg.primaryContext)} ·
              Unified Score: <strong className="text-slate-100">{uni?.unifiedPriorityScore ?? '—'}</strong> ·
              Evidence: <strong className="text-emerald-300">{uni?.evidenceCompletenessPct ?? 0}%</strong>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Segment Inspector"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Five Unified PS1 Tabs */}
      <div className="px-3 border-b border-slate-800 bg-slate-950/60 flex items-center gap-1 overflow-x-auto">
        {FIVE_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-1 px-2.5 py-2.5 text-[11px] font-semibold border-b-2 whitespace-nowrap transition ${
              activeTab === id
                ? 'border-cyan-400 text-cyan-300 bg-cyan-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {loading || !seg ? (
          <div className="py-12 text-center text-slate-400">
            Assembling 5-module unified rural road safety record...
          </div>
        ) : (
          <>
            {/* Unified Selective Decision Rationale Banner */}
            <div className="rounded-xl border border-slate-800 bg-[#111C2E] p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-200">
                  Selective Decision Rationale &amp; De-Correlated Fusion
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  Conf: {Math.round((uni?.confidenceScore || 0) * 100)}%
                </span>
              </div>
              <p className="text-[11px] text-amber-200 font-medium">{uni?.primaryConcern}</p>
              {uni?.secondaryConcerns?.length > 0 && (
                <ul className="list-disc pl-4 text-[11px] text-slate-400 space-y-0.5">
                  {uni.secondaryConcerns.slice(0, 3).map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              )}
              <div className="text-[10px] text-slate-500 pt-0.5">{uni?.decorrelationNote}</div>
            </div>

            {/* TAB 1: SPEED INTELLIGENCE (6 SEPARATED CATEGORIES) */}
            {activeTab === 'speed' && (
              <div className="space-y-3">
                <div className="text-[11px] font-semibold text-cyan-300">
                  Six Strictly Separated Speed Intelligence Categories
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Box
                    title="1. Verified Legal Limit"
                    value={
                      spdCats.verifiedLegalPostedSpeedLimit?.valueKmh != null
                        ? `${spdCats.verifiedLegalPostedSpeedLimit.valueKmh} km/h`
                        : 'UNVERIFIED'
                    }
                    sub={spdCats.verifiedLegalPostedSpeedLimit?.status}
                  />
                  <Box
                    title="2. Map-Recorded Limit (OSM)"
                    value={
                      spdCats.mapRecordedSpeedLimit?.valueKmh != null
                        ? `${spdCats.mapRecordedSpeedLimit.valueKmh} km/h`
                        : 'MISSING_IN_OSM'
                    }
                    sub={spdCats.mapRecordedSpeedLimit?.source}
                  />
                  <Box
                    title="3. Live Smartphone GPS"
                    value={
                      spdCats.currentSmartphoneGpsSpeed?.valueKmh != null
                        ? `${spdCats.currentSmartphoneGpsSpeed.valueKmh} km/h`
                        : 'UNAVAILABLE'
                    }
                    sub="Active in Live Drive Mode"
                  />
                  <Box
                    title="4. Provider Traffic Speed"
                    value={
                      spdCats.providerReportedTrafficSpeed?.valueKmh != null
                        ? `${spdCats.providerReportedTrafficSpeed.valueKmh} km/h`
                        : 'LIVE_TRAFFIC_UNAVAILABLE'
                    }
                    sub={spdCats.providerReportedTrafficSpeed?.source}
                  />
                  <Box
                    title="5. Est. Operating Speed (v85)"
                    value={
                      spdCats.estimatedOperatingSpeedDistribution?.centralKmh != null
                        ? `${spdCats.estimatedOperatingSpeedDistribution.centralKmh} km/h`
                        : 'UNOBSERVED'
                    }
                    sub={`Provenance: ${spdCats.estimatedOperatingSpeedDistribution?.provenanceStatus || 'MISSING'}`}
                  />
                  <Box
                    title="6. Candidate Safety Benchmark"
                    value={`${spdCats.candidateSafetyBenchmark?.valueKmh ?? '—'} km/h`}
                    sub={`${spdCats.candidateSafetyBenchmark?.classification || 'ADVISORY'} · ${spdCats.candidateSafetyBenchmark?.dataFreshness || 'ON_DEMAND'}`}
                    highlight
                  />
                </div>

                {/* V10 Section 9: Model Uncertainty vs Evidence Completeness */}
                {spdUnc && (
                  <div
                    className={`rounded-lg border p-2.5 space-y-1 ${
                      spdUnc.confidenceClass === 'INSUFFICIENT_EVIDENCE'
                        ? 'border-red-500/50 bg-red-950/60'
                        : 'border-slate-800 bg-slate-900/70'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className={spdUnc.confidenceClass === 'INSUFFICIENT_EVIDENCE' ? 'text-red-300' : 'text-cyan-300'}>
                        {spdUnc.assessmentStatus}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        Conf: {spdUnc.confidenceClass}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-300">
                      <div>
                        Evidence Completeness: <strong>{Math.round((spdUnc.evidenceCompleteness || 0) * 100)}%</strong> (Road attrs: {Math.round((spdUnc.roadAttributeCompleteness || 0) * 100)}%)
                      </div>
                      <div>
                        Model Uncertainty: <strong className="font-mono">{spdUnc.modelUncertainty?.level}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* V10 Section 8: "Why this recommendation?" Explainable Speed Panel */}
                {spdExplain && (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1.5">
                    <div className="font-semibold text-slate-200 text-[11px]">
                      Why this recommendation?
                    </div>
                    <ul className="list-disc pl-4 text-[11px] text-slate-300 space-y-0.5">
                      {(spdExplain.contributingRiskFactors || []).slice(0, 5).map((f, i) => (
                        <li key={i}>
                          <strong>{f.factor}</strong>{' '}
                          <span className="text-slate-400">({f.evidenceBasis})</span>
                        </li>
                      ))}
                    </ul>
                    {(spdExplain.missingInformation || []).length > 0 && (
                      <div className="text-[10px] text-amber-300">
                        <strong>Missing (UNKNOWN):</strong> {spdExplain.missingInformation.slice(0, 4).join(' · ')}
                      </div>
                    )}
                    <div className="text-[10px] text-slate-400">
                      <strong>Sources:</strong> {(spdExplain.evidenceSources || []).join(' · ')}
                    </div>
                  </div>
                )}

                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1">
                  <div className="font-semibold text-slate-200 text-[11px]">Context-Aware Benchmark Reasons</div>
                  <ul className="list-disc pl-4 text-[11px] text-slate-400 space-y-0.5">
                    {(spdCats.candidateSafetyBenchmark?.supportingReasons || []).map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* TAB 2: ROAD DESIGN (ROADAUDIT) */}
            {activeTab === 'design' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Box title="Alignment Role" value={rd.alignmentRole || '—'} sub="April 2025 NH-332 distinction" />
                  <Box title="Curve Screening" value={rd.curveClassification || '—'} sub={`${seg.contextualFeatures?.curvatureDegPer100m || 0}°/100m`} />
                  <Box title="Junction Topology" value={rd.junctionClassification || '—'} sub={`${seg.contextualFeatures?.junctionCount75m || 0} junction(s)`} />
                  <Box title="Agricultural / Mixed VRU" value={rd.agriculturalExposureProxy || '—'} sub={`Buildings(60m): ${seg.contextualFeatures?.buildingCount60m || 0}`} />
                  <Box title="Median Separation" value={seg.infrastructure?.medianAvailable || 'UNKNOWN'} sub="Explicit vs Unknown" />
                  <Box title="Paved Shoulder / Footpath" value={`${seg.infrastructure?.pavedShoulder || 'UNK'} / ${seg.infrastructure?.footpathAvailable || 'UNK'}`} sub="Cross-section status" />
                </div>
                {rd.missingInfrastructureData?.length > 0 && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5 text-[11px] text-amber-200">
                    <strong>Missing Infrastructure Attributes:</strong> {rd.missingInfrastructureData.join(', ')}
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    Field Surveys: <strong>{rd.surveys?.length || 0}</strong> · Geotagged Photos: <strong>{rd.images?.length || 0}</strong>
                  </span>
                  <Link
                    to={`/roadaudit?segmentId=${seg._id}`}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:underline"
                  >
                    <span>Open RoadAudit &amp; Simulator</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            )}

            {/* TAB 3: SPEED COMPLIANCE (SPEEDGUARD) */}
            {activeTab === 'compliance' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Box
                    title="Independent Journeys"
                    value={comp.statistics?.independentJourneyCount ?? 0}
                    sub={comp.statistics?.sufficientCoverage ? 'Qualifying volunteer sample' : 'Insufficient (< 3 journeys)'}
                  />
                  <Box
                    title="85th Percentile Observed"
                    value={
                      comp.statistics?.v85ObservedSpeedKmh != null
                        ? `${comp.statistics.v85ObservedSpeedKmh} km/h`
                        : 'INSUFFICIENT_DATA'
                    }
                    sub="Neutral display when unobserved"
                  />
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1 text-[11px]">
                  <div className="font-semibold text-slate-200">Enforcement &amp; Patrol Recommendation</div>
                  <p className="text-slate-300">{uni?.enforcementRecommendation}</p>
                  <p className="text-[10px] text-slate-500">
                    Voluntary smartphone ISA &amp; patrol planning only — no automated fines or vehicle tracking.
                  </p>
                </div>
                <Link
                  to="/speedguard"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:underline"
                >
                  <span>Configure Virtual Checkpoints &amp; Patrol Optimiser</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            )}

            {/* TAB 4: SIGNAGE (SIGNAUDIT AI) */}
            {activeTab === 'signage' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Box title="Signage Gap Status" value={sig.auditLabel || 'SIGN_NOT_OBSERVED'} sub="Never assumes missing without survey" />
                  <Box title="Observed Real Signs" value={sig.observedSigns?.length || 0} sub={`Survey photos: ${sig.surveyImagesCount || 0}`} />
                </div>
                {sig.auditDetails?.deficiencyNotes?.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-[11px] text-slate-300">
                    {sig.auditDetails.deficiencyNotes.join(' ')}
                  </div>
                )}
                <Link
                  to={`/signaudit?segmentId=${seg._id}`}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:underline"
                >
                  <span>Upload Geotagged Sign Photo / Run TF.js CV Audit</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            )}

            {/* TAB 5: NIGHT VISIBILITY (NIGHTSIGHT) */}
            {activeTab === 'night' && (
              <div className="space-y-3">
                {data?.daylightContext?.isHypotheticalScenario && (
                  <div className="rounded border border-purple-500/40 bg-purple-950/30 px-2.5 py-1.5 text-[10px] font-semibold text-purple-200">
                    SCENARIO EXPLORATION ACTIVE: {data.daylightContext.effectiveCondition} (Actual live solar: {data.daylightContext.actualCondition})
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Box title="Lighting Evidence" value={night.lightingStatus || 'LIGHTING_UNKNOWN'} sub={night.lightingSource} />
                  <Box title="Night Attention Score" value={`${night.nightAttentionScore ?? 0} / 100`} sub="Multi-factor (no blanket multiplier)" />
                  <Box
                    title="Est. Stopping Distance"
                    value={`${night.stoppingDistanceEvaluation?.totalStoppingDistanceM ?? '—'} m`}
                    sub={`At ${night.stoppingDistanceEvaluation?.assumptions?.speedKmh ?? '—'} km/h (${night.stoppingDistanceEvaluation?.assumptions?.surfaceCondition || 'dry'})`}
                  />
                  <Box
                    title="Live Open-Meteo Weather"
                    value={data?.weather?.conditionLabel || 'Unavailable'}
                    sub={data?.weather?.rainMm != null ? `Rain: ${data.weather.rainMm} mm` : 'No fabricated weather'}
                  />
                </div>
                {night.candidateVisibilityInterventions?.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1 text-[11px]">
                    <div className="font-semibold text-slate-200">Candidate Night Visibility Measures</div>
                    <ul className="list-disc pl-4 text-slate-400 space-y-0.5">
                      {night.candidateVisibilityInterventions.map((v, idx) => (
                        <li key={idx}>{v}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Shared Candidate Interventions & Quick Field Verification */}
            <div className="pt-2 border-t border-slate-800 space-y-2.5">
              <div className="text-[11px] font-semibold text-slate-200">
                Top Candidate PS1 Interventions ({data?.allRecommendedInterventions?.length || 0})
              </div>
              {(data?.allRecommendedInterventions || []).slice(0, 3).map((trt) => (
                <div key={trt.treatmentId} className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-100 text-[11px]">{trt.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {trt.category} · Est. {formatINR(trt.estimatedCostINR)} · Screening benefit +{trt.estimatedRelativeBenefit}
                    </div>
                  </div>
                </div>
              ))}

              {tasks.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Pending Field Verification Tasks ({tasks.length})</span>
                  </div>
                  {tasks.slice(0, 2).map((t) => (
                    <div key={t._id} className="rounded-lg border border-slate-800 bg-slate-900/80 p-2 space-y-1.5">
                      <div className="text-[11px] text-slate-200">{t.question || `Verify ${t.attributeKey}`}</div>
                      <div className="flex flex-wrap gap-1">
                        {['YES', 'NO'].map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            disabled={verifyingId === t._id}
                            onClick={() => handleQuickVerify(t, opt)}
                            className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold"
                          >
                            Confirm {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Box({ title, value, sub, highlight = false }) {
  return (
    <div
      className={`rounded-lg border p-2.5 ${
        highlight ? 'border-emerald-500/45 bg-emerald-950/20' : 'border-slate-800 bg-[#111C2E]'
      }`}
    >
      <div className="text-[10px] text-slate-400">{title}</div>
      <div className={`text-xs font-bold font-mono mt-0.5 ${highlight ? 'text-emerald-300' : 'text-slate-100'}`}>
        {value}
      </div>
      {sub && (
        <div className="text-[10px] text-slate-500 mt-0.5 truncate" title={sub}>
          {sub}
        </div>
      )}
    </div>
  );
}
