import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Lock,
  RotateCcw,
  CheckCircle2,
  XCircle,
  FlaskConical,
  Snowflake,
  ArrowUpRight,
} from 'lucide-react';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import {
  DIGITAL_TWIN_LIFECYCLE_STEPS,
  PREVIEW_DIGITAL_TWIN_STATE,
} from '../../../services/previewFixtures.js';
import { formatINR } from '../../../adapters/strategyAdapter.js';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useStrategyStudio } from '../StrategyContext.jsx';
import {
  LocateMapButton,
  FitSurveyButton,
  ApprovalStampButton,
  HangingDetailTab,
} from '../StrategyControls.jsx';

export default function DigitalTwinSection({ strategyData, corridorDrafts }) {
  const { locateOnMap, triggerFit, openDetailPanel, detailPanel } = useStrategyStudio();
  const backendLive = isBackendConfigured();
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const setStrategyTab = useAppStore((s) => s.setStrategyTab);

  const [actionNotice, setActionNotice] = useState(null);
  const [auditEntries, setAuditEntries] = useState(() =>
    backendLive ? [] : PREVIEW_DIGITAL_TWIN_STATE.auditHistory
  );
  const [backendTrackers, setBackendTrackers] = useState([]);
  const [backendCandidates, setBackendCandidates] = useState([]);
  const [phase6Models, setPhase6Models] = useState([]);
  const [phase6Demo, setPhase6Demo] = useState(null);
  const [phase6Drift, setPhase6Drift] = useState(null);
  const [activeCalVersion, setActiveCalVersion] = useState('v1.0.0-baseline');
  const [kbVerifiedCount, setKbVerifiedCount] = useState(0);
  const [driftState, setDriftState] = useState(null);
  const [similarRoads, setSimilarRoads] = useState([]);
  const [busyAction, setBusyAction] = useState(false);

  const isReviewer =
    auth.isAuthenticated &&
    ['reviewer', 'authority_reviewer', 'engineer', 'admin'].includes(
      String(auth.user?.role || '').toLowerCase()
    );

  const refreshDigitalTwinBackend = useCallback(async () => {
    if (!backendLive || !isValidMongoObjectId(strategyData.corridor.id)) return;
    const firstSegId = strategyData.segments?.[0]?.id;
    const [trRes, kbRes, candRes, driftRes, audRes, simRes, p6ModelsRes, p6DriftRes] =
      await Promise.all([
        speedtwinApi.digitalTwin.interventions(strategyData.corridor.id),
        speedtwinApi.digitalTwin.knowledgeBase(false),
        speedtwinApi.digitalTwin.candidates(),
        speedtwinApi.digitalTwin.drift(),
        speedtwinApi.digitalTwin.auditHistory(),
        firstSegId && isValidMongoObjectId(firstSegId)
          ? speedtwinApi.digitalTwin.similarRoads(firstSegId, 4)
          : Promise.resolve({ ok: false }),
        speedtwinApi.digitalTwinPhase6.models(true),
        speedtwinApi.digitalTwinPhase6.drift(),
      ]);

    if (trRes.ok) setBackendTrackers(trRes.data?.trackers || []);
    if (kbRes.ok) {
      setActiveCalVersion(kbRes.data?.activeCalibrationVersion || 'baseline');
      setKbVerifiedCount(kbRes.data?.verifiedCount || 0);
    }
    if (candRes.ok) setBackendCandidates(candRes.data?.candidates || []);
    if (driftRes.ok) setDriftState(driftRes.data?.drift || null);
    if (simRes.ok) setSimilarRoads(simRes.data?.similarSegments || []);
    if (p6ModelsRes.ok && p6ModelsRes.data) {
      const modelsList = Array.isArray(p6ModelsRes.data.models) ? p6ModelsRes.data.models : [];
      setPhase6Models(modelsList);
      if (p6ModelsRes.data.activeProductionVersion) {
        setActiveCalVersion(p6ModelsRes.data.activeProductionVersion);
      }
    }
    if (p6DriftRes.ok && p6DriftRes.data) {
      setPhase6Drift(p6DriftRes.data.drift || p6DriftRes.data);
    }
    if (audRes.ok && Array.isArray(audRes.data?.logs)) {
      const mappedLogs = audRes.data.logs.slice(0, 20).map((l) => ({
        id: String(l._id),
        timestamp: l.createdAt || new Date().toISOString(),
        action: l.eventType || 'AUDIT_EVENT',
        actor: l.actor || 'System',
        detail: l.summary || JSON.stringify(l.details || {}),
      }));
      setAuditEntries(mappedLogs);
    }
  }, [backendLive, strategyData.corridor.id, strategyData.segments]);

  useEffect(() => {
    refreshDigitalTwinBackend();
  }, [refreshDigitalTwinBackend]);

  const frozenDrafts =
    backendLive && backendTrackers.length > 0
      ? backendTrackers.map((t) => {
          const matchedSeg = strategyData.segments.find((s) => s.segmentCode === t.segmentCode);
          return {
            draftId: String(t._id),
            backendTrackerId: String(t._id),
            trackerCode: t.trackerCode,
            segmentId: matchedSeg?.id || null,
            segmentNumber: matchedSeg?.segmentNumber || t.segmentCode,
            title: t.interventionName,
            indicativeCostINR: t.estimatedCostINR,
            actualCostINR: t.actualCostINR,
            status: t.status,
            outcomeStatus: t.evaluationSummary?.outcomeStatus || 'PENDING_POST_DATA',
            meanSpeedDeltaKmh: t.evaluationSummary?.meanSpeedDeltaKmh ?? null,
            baselineFrozenAt: t.baselineFrozen?.capturedAt || t.createdAt,
          };
        })
      : corridorDrafts.filter((d) => Boolean(d.baselineFrozenAt));

  const simDemo = PREVIEW_DIGITAL_TWIN_STATE.isolatedSimulationDemo;

  const completedRealStep =
    kbVerifiedCount > 0
      ? 8
      : frozenDrafts.length > 0
        ? 3
        : corridorDrafts.length > 0
          ? 2
          : 1;

  const handleProposeCandidate = async () => {
    if (!backendLive) return;
    setBusyAction(true);
    setActionNotice(null);
    const res = await speedtwinApi.digitalTwin.proposeCandidate({ allowSimulatedDryRun: false });
    setBusyAction(false);
    if (!res.ok) {
      setActionNotice({
        type: 'error',
        text: res.error || 'Proposal failed (Engineer sign-in required).',
      });
      return;
    }
    setActionNotice({
      type: 'ok',
      text:
        res.data?.message ||
        (res.data?.created
          ? `Proposed candidate ${res.data?.candidate?.candidateCode}.`
          : 'Eligibility gate held: insufficient verified empirical outcomes yet.'),
    });
    refreshDigitalTwinBackend();
  };

  const handleReviewCandidate = async (candidateId, decision) => {
    if (!isReviewer) {
      setActionNotice({
        type: 'error',
        text: 'Sign in as an Engineer or Authorized Reviewer to approve/reject candidates.',
      });
      return;
    }
    setBusyAction(true);
    const res = await speedtwinApi.digitalTwin.reviewCandidate(candidateId, {
      decision,
      notes: `${decision} via SpeedTwin V10 Digital Twin studio`,
    });
    setBusyAction(false);
    if (!res.ok) {
      setActionNotice({ type: 'error', text: res.error || 'Backend rejected candidate review.' });
      return;
    }
    setActionNotice({
      type: 'ok',
      text: `Candidate ${res.data?.candidate?.candidateCode} marked ${res.data?.candidate?.status}.`,
    });
    await refreshDigitalTwinBackend();
  };

  const handleRollbackVersion = async (candidateOrVersionId) => {
    if (!isReviewer) {
      setActionNotice({
        type: 'error',
        text: 'Only an authenticated Reviewer/Engineer can execute a model version rollback (enforced by backend RBAC).',
      });
      return;
    }

    if (backendLive) {
      const activeCand = backendCandidates.find(
        (c) => String(c._id) === candidateOrVersionId || c.status === 'APPROVED_ACTIVE'
      );
      if (!activeCand) {
        setActionNotice({
          type: 'ok',
          text: `Active model is already on clean baseline (${activeCalVersion}); no active empirical override to roll back.`,
        });
        return;
      }
      setBusyAction(true);
      const res = await speedtwinApi.digitalTwin.rollbackVersion(String(activeCand._id), {
        reason: 'Manual authorized rollback requested from Digital Twin studio',
      });
      setBusyAction(false);
      if (!res.ok) {
        setActionNotice({ type: 'error', text: res.error || 'Rollback failed on backend.' });
        return;
      }
      setActionNotice({
        type: 'ok',
        text: `Rolled back candidate ${activeCand.candidateCode} to previous baseline configuration.`,
      });
      await refreshDigitalTwinBackend();
      return;
    }

    const newEntry = {
      id: `aud-${Date.now()}`,
      timestamp: new Date().toISOString(),
      action: 'ROLLBACK_CHECKED',
      actor: auth.user?.name || 'Authenticated Reviewer',
      detail: `Verified active baseline ${candidateOrVersionId}; zero unapproved empirical updates present.`,
    };
    setAuditEntries((prev) => [newEntry, ...prev]);
    setActionNotice({ type: 'ok', text: `Verified rollback baseline ${candidateOrVersionId}.` });
  };

  const openStepSheet = (step) => {
    const isReached = step.stepNumber <= completedRealStep;
    const isFieldGated = step.stepNumber >= 6;
    openDetailPanel({
      id: `dt-step-${step.id}`,
      kicker: `Step ${String(step.stepNumber).padStart(2, '0')} of 11 · Self-Learning Lifecycle`,
      title: step.shortLabel,
      subtitle: isReached
        ? 'Reached on current corridor workflow'
        : isFieldGated
          ? 'Locked pending genuine post-implementation field data'
          : 'Awaiting upstream engineering step',
      render: () => (
        <div className="space-y-3 text-xs text-[#6E4458]">
          <p className="text-[#452637]">{step.description || step.label || step.shortLabel}</p>
          {isFieldGated && (
            <div className="rounded-xl border border-[#E8C47C] bg-[#FFF7E6] p-3 text-[#92400E]">
              Production calibration updates require verified post-implementation speed surveys
              (≥ 30 days after works) and human reviewer sign-off.
            </div>
          )}
        </div>
      ),
    });
  };

  const openBaselineItemSheet = (item) => {
    if (item.segmentId) {
      locateOnMap(item.segmentId, {
        title: `Digital Twin · Segment ${item.segmentNumber}`,
        note: `Inspecting frozen baseline for ${item.title}`,
      });
    }
    openDetailPanel({
      id: `dt-baseline-${item.draftId}`,
      kicker: `Frozen Baseline · Seg ${item.segmentNumber}`,
      title: item.title,
      subtitle: `Frozen ${new Date(item.baselineFrozenAt).toLocaleDateString()}`,
      render: () => (
        <div className="space-y-4 tabular-nums">
          <div className="grid grid-cols-2 gap-4 border-b border-[#E3A7AF]/60 pb-3.5">
            <div>
              <div className="text-[11px] text-[#9A687A]">Estimated Cost</div>
              <div className="mt-0.5 font-mono font-bold text-[#452637]">
                {formatINR(item.indicativeCostINR, 'Unpriced')}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9A687A]">Actual Cost Logged</div>
              <div className="mt-0.5 font-mono font-bold text-[#452637]">
                {item.actualCostINR ? formatINR(item.actualCostINR) : 'Not recorded'}
              </div>
            </div>
            <div className="col-span-2">
              <div className="text-[11px] text-[#9A687A]">Post-Implementation Observed Outcome</div>
              <div className="mt-0.5 font-semibold text-[#B45309]">
                {item.meanSpeedDeltaKmh != null
                  ? `${item.meanSpeedDeltaKmh > 0 ? '+' : ''}${item.meanSpeedDeltaKmh} km/h (${item.outcomeStatus})`
                  : item.outcomeStatus || 'Pending ≥ 30 days post-works field data'}
              </div>
            </div>
          </div>
          <p className="text-[11.5px] text-[#6E4458]">
            Once post-implementation speeds are recorded and verified, this record feeds the
            counterfactual outcome evaluator without altering historical baseline snapshots.
          </p>
        </div>
      ),
    });
  };

  const openGovernanceSheet = () => {
    openDetailPanel({
      id: 'dt-governance',
      wide: true,
      kicker: `Active Model · ${activeCalVersion}`,
      title: 'Model Governance, Versions & Authorized Rollback',
      subtitle: `${kbVerifiedCount} verified empirical KB entries · Drift: ${driftState?.status || 'INSUFFICIENT_DATA'}`,
      render: () => (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3A7AF]/60 pb-3">
            <span className="text-xs text-[#6E4458]">
              {isReviewer
                ? `Signed in as ${auth.user?.name || 'Authorized Reviewer'}`
                : 'Engineer or Reviewer sign-in required for approval & rollback'}
            </span>
            <div className="flex items-center gap-2">
              {!isReviewer && (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E3A7AF] bg-[#FFF5F2] px-2.5 py-1 text-[11px] font-semibold text-[#452637] hover:border-[#B83F59] cursor-pointer"
                >
                  <Lock className="h-3 w-3 text-[#B83F59]" />
                  <span>Reviewer Sign-In</span>
                </button>
              )}
              {backendLive && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleProposeCandidate}
                  className="rounded-lg border border-[#452637] bg-[#452637] px-2.5 py-1 text-[11px] font-semibold text-[#FFFDFB] disabled:opacity-45 cursor-pointer"
                >
                  Check Eligibility &amp; Propose
                </button>
              )}
            </div>
          </div>

          {backendCandidates.length > 0 && (
            <div className="space-y-2.5">
              <div className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#B83F59]">
                Candidate Recommendation Updates ({backendCandidates.length})
              </div>
              {backendCandidates.slice(0, 4).map((cand) => (
                <div
                  key={String(cand._id)}
                  className="rounded-xl border border-[#E3A7AF]/80 bg-[#FFF9F6] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#452637]">{cand.candidateCode}</span>
                    <span className="font-mono text-[10.5px] font-semibold text-[#B83F59]">
                      {cand.status}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#6E4458]">{cand.explanation}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {cand.status === 'PENDING_HUMAN_REVIEW' && (
                      <>
                        <ApprovalStampButton
                          locked={!isReviewer}
                          disabled={busyAction}
                          label="Approve Candidate"
                          onClick={() => handleReviewCandidate(String(cand._id), 'APPROVE')}
                        />
                        <button
                          type="button"
                          disabled={!isReviewer || busyAction}
                          onClick={() => handleReviewCandidate(String(cand._id), 'REJECT')}
                          className="rounded-lg border border-[#E3A7AF] px-2.5 py-1.5 text-[11px] font-semibold text-[#D12E47] disabled:opacity-40 cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {cand.status === 'APPROVED_ACTIVE' && (
                      <button
                        type="button"
                        disabled={!isReviewer || busyAction}
                        onClick={() => handleRollbackVersion(String(cand._id))}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E8C47C] bg-[#FFF7E6] px-2.5 py-1.5 text-[11px] font-semibold text-[#92400E] disabled:opacity-40 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Rollback Version</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2.5">
            <div className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#6E4458]">
              Version Ledger {backendLive ? '(Live Phase 6 Registry)' : '(Preview)'}
            </div>
            {(backendLive
              ? phase6Models.map((m) => ({
                  versionId: m.version || m.modelId,
                  status: m.status || 'ACTIVE',
                  summary:
                    (Array.isArray(m.changeReasons) && m.changeReasons[0]) ||
                    `Phase 6 Digital Twin model (${m.modelId}) · ${m.isSimulatedShadow ? 'Isolated shadow' : 'Production baseline'}`,
                  empiricalSamplesUsed: m.evidenceSummary?.eligibleEmpiricalCount ?? 0,
                }))
              : PREVIEW_DIGITAL_TWIN_STATE.modelVersions
            ).map((ver) => (
              <div
                key={ver.versionId}
                className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFFDFB] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#B83F59]">{ver.versionId}</span>
                  <span className="font-mono text-[10.5px] font-semibold text-[#452637]">
                    {ver.status}
                  </span>
                </div>
                <p className="text-[11.5px] text-[#6E4458]">{ver.summary}</p>
                <div className="flex items-center justify-between border-t border-[#E3A7AF]/50 pt-2">
                  <span className="font-mono text-[11px] text-[#6E4458] tabular-nums">
                    Empirical samples: {ver.empiricalSamplesUsed}
                  </span>
                  <button
                    type="button"
                    disabled={!isReviewer}
                    onClick={() => handleRollbackVersion(ver.versionId)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                      isReviewer
                        ? 'border-[#E8C47C] bg-[#FFF7E6] text-[#92400E] hover:bg-[#F5D9A6]/50 cursor-pointer'
                        : 'border-[#E3A7AF]/75 bg-[#FFF5F2] text-[#9A687A] cursor-not-allowed'
                    }`}
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Authorized Rollback</span>
                  </button>
                </div>
              </div>
            ))}
            {backendLive && phase6Models.length === 0 && (
              <p className="text-xs text-[#6E4458]">
                Active baseline version {activeCalVersion} · No shadow or promoted learning updates recorded yet.
              </p>
            )}
            {phase6Drift?.status && (
              <p className="text-[11px] text-[#6E4458]">
                Phase 6 Drift Monitor: <strong className="font-mono">{phase6Drift.status}</strong>
              </p>
            )}
          </div>
        </div>
      ),
    });
  };

  const openSimilarRoadsSheet = () => {
    openDetailPanel({
      id: 'dt-similar',
      kicker: 'Counterfactual & Outcome Evidence',
      title: 'Similar-Road Matches & Empirical Status',
      subtitle: `${kbVerifiedCount} verified outcome(s) recorded`,
      render: () => (
        <div className="space-y-4">
          <div className="border-b border-[#E3A7AF]/60 pb-3">
            <div className="text-[11px] text-[#9A687A]">Observed vs Expected Outcomes</div>
            <div className="mt-0.5 font-serif text-base font-semibold text-[#B45309]">
              {kbVerifiedCount > 0 ? `${kbVerifiedCount} Verified Outcome(s)` : 'Not Yet Evaluated'}
            </div>
            <p className="mt-1 text-xs text-[#6E4458]">
              Requires ≥ 30 days of post-implementation independent field speed observations on a
              frozen baseline segment.
            </p>
          </div>

          {backendLive && similarRoads.length > 0 ? (
            <div className="divide-y divide-[#E3A7AF]/50">
              {similarRoads.slice(0, 6).map((sr, i) => (
                <div key={sr.segmentCode || i} className="flex items-center justify-between py-2">
                  <span className="font-mono font-bold text-[#452637]">{sr.segmentCode}</span>
                  <span className="text-[11px] text-[#6E4458] tabular-nums">
                    {sr.similarityScore != null ? `${Math.round(sr.similarityScore * 100)}% match` : '—'} ·{' '}
                    {sr.primaryContext || 'rural'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#6E4458]">
              Live similar-road geometric matching populates when the Digital Twin backend is
              connected and baseline segments are indexed.
            </p>
          )}
        </div>
      ),
    });
  };

  const openAuditSheet = () => {
    openDetailPanel({
      id: 'dt-audit',
      kicker: 'Immutable Governance Log',
      title: `Digital Twin Audit History (${auditEntries.length})`,
      subtitle: 'All baseline freezes, candidate proposals, reviews, and rollback checks',
      render: () => (
        <div className="divide-y divide-[#E3A7AF]/55">
          {auditEntries.map((entry) => (
            <div key={entry.id} className="py-2.5 space-y-0.5">
              <div className="flex items-center justify-between font-mono text-[10.5px] text-[#9A687A]">
                <span className="font-bold text-[#B83F59]">{entry.action}</span>
                <span>{new Date(entry.timestamp).toLocaleDateString()}</span>
              </div>
              <p className="text-xs text-[#452637]">{entry.detail}</p>
              <div className="text-[10.5px] text-[#9A687A]">Actor: {entry.actor}</div>
            </div>
          ))}
        </div>
      ),
    });
  };

  const openIsolatedDemoSheet = async () => {
    let liveDemo = phase6Demo;
    if (backendLive && !liveDemo) {
      const res = await speedtwinApi.digitalTwinPhase6.demo();
      if (res.ok && res.data?.scenarios) {
        liveDemo = res.data;
        setPhase6Demo(liveDemo);
      }
    }
    openDetailPanel({
      id: 'dt-sim-demo',
      wide: true,
      tone: 'warning',
      kicker: 'STRICTLY ISOLATED · CANNOT UPDATE PRODUCTION MODEL',
      title: liveDemo
        ? 'Phase 6 Counterfactual Demonstration (Scenarios A, B & C)'
        : simDemo.title,
      subtitle: liveDemo
        ? 'Live backend DiD & Empirical-Bayes shadow computation — production model permanently locked'
        : 'Demonstrates Steps 6–10 structure without contaminating real weights or claiming empirical results',
      render: () => (
        <div className="space-y-4 tabular-nums">
          <div className="flex flex-wrap items-center gap-2">
            <DataProvenanceBadge state="SIMULATED_JOURNEY" />
            <span className="text-[11px] font-semibold text-[#D12E47]">
              Simulated only — production approval permanently blocked
            </span>
          </div>

          {liveDemo?.scenarios ? (
            <div className="space-y-2.5 border-y border-[#E8C47C] py-3.5">
              {[
                { key: 'scenarioA_beneficial', label: 'Scenario A · Beneficial Village Gateway' },
                { key: 'scenarioB_insufficient', label: 'Scenario B · Insufficient Evidence (Held)' },
                { key: 'scenarioC_adverseConfounded', label: 'Scenario C · Adverse / Confounded (Blocked)' },
              ].map(({ key, label }) => {
                const sc = liveDemo.scenarios[key];
                if (!sc) return null;
                return (
                  <div key={key} className="rounded-xl border border-[#E8C47C]/80 bg-[#FFFBF2] p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#452637]">{label}</span>
                      <span className="font-mono font-bold text-[#92400E]">
                        DiD: {sc.evaluation?.primaryEffectEstimate ?? '—'} km/h
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6E4458]">
                      Method: {sc.evaluation?.selectedMethod || 'DiD'} · Eligibility:{' '}
                      <strong className="font-mono">{sc.learningEligibility?.status || 'HELD'}</strong>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 border-y border-[#E8C47C] py-3.5 sm:grid-cols-2">
              <div>
                <div className="text-[11px] text-[#92400E]">Simulated V85 Comparison</div>
                <div className="mt-0.5 font-mono text-base font-bold text-[#452637]">
                  {simDemo.frozenBaselineV85Kmh} → {simDemo.simulatedObservedV85Kmh} km/h
                </div>
                <div className="text-[11px] text-[#6E4458]">
                  Expected {simDemo.expectedV85ChangeKmh} km/h · Simulated only
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#92400E]">Simulated Cost Comparison</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-[#452637]">
                  Est {formatINR(simDemo.estimatedCostINR)} · Sim {formatINR(simDemo.simulatedActualCostINR)}
                </div>
                <div className="text-[11px] text-[#6E4458]">
                  Evidence Quality: {simDemo.evidenceQuality}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="font-sign text-[11px] font-bold tracking-[0.06em] text-[#92400E]">
              Illustrative Similar-Road Matching (Step 8 Preview)
            </div>
            <div className="divide-y divide-[#E8C47C]/60">
              {simDemo.similarRoads.map((sr, i) => (
                <div key={i} className="py-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#452637]">
                      {sr.corridorCode} · {sr.segmentLabel}
                    </span>
                    <span className="font-mono font-bold text-[#92400E]">
                      {sr.similarityPct}% match
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#6E4458]">{sr.explanation}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#E8C47C] pt-3">
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1 rounded-lg border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-1.5 text-[11px] font-semibold text-[#9A687A] cursor-not-allowed"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Approve (Blocked)</span>
            </button>
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1 rounded-lg border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-1.5 text-[11px] font-semibold text-[#9A687A] cursor-not-allowed"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Reject (Blocked)</span>
            </button>
          </div>
        </div>
      ),
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Unboxed Digital Twin Header */}
      <section className="space-y-3 border-b border-[#E3A7AF]/65 pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-sign font-bold tracking-[0.06em] text-[#B83F59]">
                CLOSED-LOOP DIGITAL TWIN · {strategyData.corridor.code}
              </span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="font-serif text-xl font-semibold text-[#452637]">
              Intervention Lifecycle, Frozen Baselines &amp; Empirical Governance
            </h2>
            <p className="text-xs leading-relaxed text-[#6E4458]">
              Explore corridor interventions alongside the persistent geospatial twin. Select any
              frozen baseline below or segment on the map to inspect outcome readiness without
              duplicating Analytics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <FitSurveyButton onClick={triggerFit} label="Fit Corridor" />
            <LocateMapButton
              compact
              label="Focus Map"
              onClick={() =>
                locateOnMap(strategyData.prioritySegments[0]?.id || strategyData.segments[0]?.id)
              }
            />
            <a
              href="/intervention-learning"
              className="st-focus-ring inline-flex items-center gap-1 rounded-xl border border-[#E3A7AF] bg-[#FFFDFB] px-3 py-1.5 text-xs font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] transition-colors whitespace-nowrap"
            >
              <span>Research Workspace</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#B83F59]" />
            </a>
          </div>
        </div>

        {/* Honest Pre-Empirical Guardrail Line */}
        <div className="flex items-start gap-2.5 rounded-xl border border-[#E8C47C] bg-[#FFF7E6] px-4 py-2.5 text-xs text-[#92400E]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
          <div className="leading-relaxed">
            <strong className="font-semibold text-[#452637]">
              {kbVerifiedCount > 0
                ? `${kbVerifiedCount} Verified Empirical Outcome(s) Active:`
                : 'No Genuine Empirical Learning Has Occurred Yet:'}
            </strong>{' '}
            {PREVIEW_DIGITAL_TWIN_STATE.honestStatusBanner}
          </div>
        </div>

        {actionNotice && (
          <div
            className={`rounded-xl border px-4 py-2 text-xs ${
              actionNotice.type === 'error'
                ? 'border-[#FF4D61]/45 bg-[#FFF0F2] text-[#D12E47]'
                : 'border-[#B83F59]/45 bg-[#FFF5F2] text-[#B83F59]'
            }`}
          >
            {actionNotice.text}
          </div>
        )}
      </section>

      {/* 2. 11-Step Self-Learning Milepost Rail */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-semibold text-[#452637]">
              11-Step Self-Learning Lifecycle
            </h3>
            <p className="text-xs text-[#6E4458]">
              Click any step to inspect its verification gate. Steps 6–11 stay field-gated until
              post-implementation speeds are recorded.
            </p>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#6E4458]">
            Model {activeCalVersion} · {kbVerifiedCount} verified KB
          </span>
        </div>

        <div className="relative overflow-x-auto st-scroll pb-2">
          <div className="flex min-w-[740px] items-stretch gap-2">
            {DIGITAL_TWIN_LIFECYCLE_STEPS.map((step) => {
              const isReached = step.stepNumber <= completedRealStep;
              const isFieldGated = step.stepNumber >= 6;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => openStepSheet(step)}
                  className={`st-focus-ring flex flex-1 flex-col justify-between gap-1.5 rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                    isReached
                      ? 'border-[#452637] bg-[#452637] text-[#FFFDFB]'
                      : isFieldGated
                        ? 'border-[#E3A7AF]/70 bg-[#FFF9F6] text-[#9A687A] hover:border-[#B83F59]'
                        : 'border-[#E3A7AF] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59]'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className={isReached ? 'font-bold text-[#F5D9A6]' : 'font-semibold'}>
                      {String(step.stepNumber).padStart(2, '0')}
                    </span>
                    {isFieldGated && <Lock className="h-2.5 w-2.5 opacity-70" />}
                  </div>
                  <div className="text-[11px] font-semibold leading-tight">{step.shortLabel}</div>
                  <div
                    className={`text-[9.5px] ${
                      isReached ? 'text-[#F5D9A6]' : 'text-[#9A687A]'
                    }`}
                  >
                    {isReached ? 'Active' : isFieldGated ? 'Field-gated' : 'Pending'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Unboxed Frozen Baselines & Tracked Interventions List */}
      <section className="space-y-3 border-t border-[#E3A7AF]/65 pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <Snowflake className="h-4 w-4 text-[#B83F59]" />
            <h3 className="font-serif text-base font-semibold text-[#452637]">
              Frozen Baselines &amp; Tracked Works ({frozenDrafts.length})
            </h3>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#6E4458]">
            Empirical outcomes recorded: {kbVerifiedCount}
          </span>
        </div>

        {frozenDrafts.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-[#E3A7AF] bg-[#FFFDFB] px-5 py-6 text-xs text-[#6E4458]">
            <p className="max-w-xl">
              No intervention baselines have been frozen for {strategyData.corridor.code} yet. Draft
              an intervention in the Planner, then click <strong>Freeze Baseline</strong> inside the
              Implementation Plan to register Step 3.
            </p>
            <button
              type="button"
              onClick={() => setStrategyTab('plan')}
              className="st-focus-ring rounded-xl border border-[#452637] bg-[#452637] px-3.5 py-2 text-xs font-semibold text-[#FFFDFB] hover:bg-[#5B3249] cursor-pointer whitespace-nowrap"
            >
              Open Implementation Plan
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E3A7AF]/60 border-y border-[#E3A7AF]/60 tabular-nums">
            {frozenDrafts.map((item) => (
              <div
                key={item.draftId}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <button
                  type="button"
                  onClick={() => openBaselineItemSheet(item)}
                  className="min-w-0 flex-1 text-left group cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-sign text-xs font-bold text-[#B83F59]">
                      SEG {item.segmentNumber}
                    </span>
                    <span className="font-semibold text-[#452637] group-hover:text-[#B83F59]">
                      {item.title}
                    </span>
                    <span className="text-[11px] text-[#9A687A]">
                      · Frozen {new Date(item.baselineFrozenAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#6E4458]">
                    Est {formatINR(item.indicativeCostINR, 'Unpriced')} · Actual{' '}
                    {item.actualCostINR ? formatINR(item.actualCostINR) : 'Not logged'} · Outcome:{' '}
                    <span className="text-[#B45309]">
                      {item.meanSpeedDeltaKmh != null
                        ? `${item.meanSpeedDeltaKmh > 0 ? '+' : ''}${item.meanSpeedDeltaKmh} km/h`
                        : item.outcomeStatus || 'Pending post-data'}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {item.segmentId && (
                    <LocateMapButton
                      compact
                      label="Locate"
                      onClick={() => locateOnMap(item.segmentId)}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => openBaselineItemSheet(item)}
                    className="rounded-lg border border-[#E3A7AF] bg-[#FFFDFB] px-2.5 py-1.5 text-[11px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer"
                  >
                    Inspect
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Bottom Hanging Engineering Rail */}
      <section className="border-t border-[#E3A7AF]/65 pt-0">
        <div className="flex flex-wrap items-start gap-2.5">
          <HangingDetailTab
            label="Model Governance & Rollback"
            value={activeCalVersion}
            active={detailPanel?.id === 'dt-governance'}
            onClick={openGovernanceSheet}
          />
          <HangingDetailTab
            label="Similar-Road Matches & Outcomes"
            value={`${kbVerifiedCount} verified`}
            active={detailPanel?.id === 'dt-similar'}
            onClick={openSimilarRoadsSheet}
          />
          <HangingDetailTab
            label="Audit History"
            value={`${auditEntries.length}`}
            active={detailPanel?.id === 'dt-audit'}
            onClick={openAuditSheet}
          />
          <HangingDetailTab
            label="Isolated Simulation Demo"
            value={<FlaskConical className="inline h-3 w-3" />}
            active={detailPanel?.id === 'dt-sim-demo'}
            onClick={openIsolatedDemoSheet}
          />
        </div>
      </section>
    </div>
  );
}
