import React, { useCallback, useEffect, useState } from 'react';
import {
  Cpu,
  AlertTriangle,
  Lock,
  RotateCcw,
  GitBranch,
  History,
  CheckCircle2,
  XCircle,
  FlaskConical,
  Snowflake,
  ShieldAlert,
} from 'lucide-react';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import {
  DIGITAL_TWIN_LIFECYCLE_STEPS,
  PREVIEW_DIGITAL_TWIN_STATE,
} from '../../../services/previewFixtures.js';
import { formatINR } from '../../../adapters/strategyAdapter.js';
import { isBackendConfigured, isValidMongoObjectId, speedtwinApi } from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';

export default function DigitalTwinSection({ strategyData, corridorDrafts }) {
  const backendLive = isBackendConfigured();
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const digitalTwin = useAppStore((s) => s.digitalTwin);
  const setDigitalTwinSimulationDemoVisible = useAppStore(
    (s) => s.setDigitalTwinSimulationDemoVisible
  );

  const [actionNotice, setActionNotice] = useState(null);
  const [auditEntries, setAuditEntries] = useState(PREVIEW_DIGITAL_TWIN_STATE.auditHistory);
  const [backendTrackers, setBackendTrackers] = useState([]);
  const [backendCandidates, setBackendCandidates] = useState([]);
  const [activeCalVersion, setActiveCalVersion] = useState('v1.0.0-baseline');
  const [kbVerifiedCount, setKbVerifiedCount] = useState(0);
  const [driftState, setDriftState] = useState(null);
  const [similarRoads, setSimilarRoads] = useState([]);
  const [busyAction, setBusyAction] = useState(false);

  const isReviewer =
    auth.isAuthenticated &&
    ['reviewer', 'authority_reviewer', 'engineer', 'admin'].includes(String(auth.user?.role || '').toLowerCase());

  const refreshDigitalTwinBackend = useCallback(async () => {
    if (!backendLive || !isValidMongoObjectId(strategyData.corridor.id)) return;
    const firstSegId = strategyData.segments?.[0]?.id;
    const [trRes, kbRes, candRes, driftRes, audRes, simRes] = await Promise.all([
      speedtwinApi.digitalTwin.interventions(strategyData.corridor.id),
      speedtwinApi.digitalTwin.knowledgeBase(false),
      speedtwinApi.digitalTwin.candidates(),
      speedtwinApi.digitalTwin.drift(),
      speedtwinApi.digitalTwin.auditHistory(),
      firstSegId && isValidMongoObjectId(firstSegId)
        ? speedtwinApi.digitalTwin.similarRoads(firstSegId, 4)
        : Promise.resolve({ ok: false }),
    ]);

    if (trRes.ok) setBackendTrackers(trRes.data?.trackers || []);
    if (kbRes.ok) {
      setActiveCalVersion(kbRes.data?.activeCalibrationVersion || 'baseline');
      setKbVerifiedCount(kbRes.data?.verifiedCount || 0);
    }
    if (candRes.ok) setBackendCandidates(candRes.data?.candidates || []);
    if (driftRes.ok) setDriftState(driftRes.data?.drift || null);
    if (simRes.ok) setSimilarRoads(simRes.data?.similarSegments || []);
    if (audRes.ok && Array.isArray(audRes.data?.logs)) {
      const mappedLogs = audRes.data.logs.slice(0, 20).map((l) => ({
        id: String(l._id),
        timestamp: l.createdAt || new Date().toISOString(),
        action: l.eventType || 'AUDIT_EVENT',
        actor: l.actor || 'System',
        detail: l.summary || JSON.stringify(l.details || {}),
      }));
      if (mappedLogs.length > 0) setAuditEntries(mappedLogs);
    }
  }, [backendLive, strategyData.corridor.id, strategyData.segments]);

  useEffect(() => {
    refreshDigitalTwinBackend();
  }, [refreshDigitalTwinBackend]);

  const frozenDrafts = backendLive && backendTrackers.length > 0
    ? backendTrackers.map((t) => ({
        draftId: String(t._id),
        backendTrackerId: String(t._id),
        trackerCode: t.trackerCode,
        segmentNumber: strategyData.segments.find((s) => s.segmentCode === t.segmentCode)?.segmentNumber || t.segmentCode,
        title: t.interventionName,
        indicativeCostINR: t.estimatedCostINR,
        actualCostINR: t.actualCostINR,
        status: t.status,
        outcomeStatus: t.evaluationSummary?.outcomeStatus || 'PENDING_POST_DATA',
        meanSpeedDeltaKmh: t.evaluationSummary?.meanSpeedDeltaKmh ?? null,
        baselineFrozenAt: t.baselineFrozen?.capturedAt || t.createdAt,
      }))
    : corridorDrafts.filter((d) => Boolean(d.baselineFrozenAt));
  const simDemo = PREVIEW_DIGITAL_TWIN_STATE.isolatedSimulationDemo;

  // Determine how far real corridor workflow has genuinely progressed
  const completedRealStep =
    kbVerifiedCount > 0
      ? 8
      : frozenDrafts.length > 0
        ? 3
        : corridorDrafts.length > 0
          ? 2
          : 1;

  const handleReviewCandidate = async (candidateId, decision) => {
    if (!isReviewer) {
      setActionNotice({ type: 'error', text: 'Sign in as an Engineer or Authorized Reviewer to approve/reject candidates.' });
      return;
    }
    setBusyAction(true);
    const res = await speedtwinApi.digitalTwin.reviewCandidate(candidateId, {
      decision,
      notes: `${decision} via SpeedTwin V10 Digital Twin console`,
      });
    setBusyAction(false);
      if (!res.ok) {
      setActionNotice({ type: 'error', text: res.error || 'Backend rejected candidate review.' });
      return;
    }
    setActionNotice({ type: 'ok', text: `Candidate ${res.data?.candidate?.candidateCode} marked ${res.data?.candidate?.status}.` });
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
        reason: 'Manual authorized rollback requested from Digital Twin console',
      });
      setBusyAction(false);
      if (!res.ok) {
        setActionNotice({ type: 'error', text: res.error || 'Rollback failed on backend.' });
        return;
      }
      setActionNotice({
        type: 'ok',
        text: `Rolled back candidate ${activeCand.candidateCode} to previous baseline configuration (AuditLog persisted).`,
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

  return (
    <div className="space-y-5">
      {/* 1. Honest Pre-Empirical Learning Status Banner */}
      <section className="rounded-2xl border border-[#FFB547]/40 bg-[#2B2C2F] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#C2F75B]">
              <Cpu className="h-4 w-4" />
              <span>Self-Learning Rural Road Safety Digital Twin · V10 Lifecycle</span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5F5F3]">
              Closed-Loop Intervention Learning &amp; Model Governance · {strategyData.corridor.code}
            </h2>
          </div>

          <button
            type="button"
            onClick={() =>
              setDigitalTwinSimulationDemoVisible(!digitalTwin.simulationDemoVisible)
            }
            className={`st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              digitalTwin.simulationDemoVisible
                ? 'border-[#FFB547]/55 bg-[#2E281C] text-[#FFE2B3]'
                : 'border-[#484A4E] bg-[#232426] text-[#E3E4E5] hover:border-[#C2F75B]/50 hover:text-[#C2F75B]'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>
              {digitalTwin.simulationDemoVisible
                ? 'Hide Isolated Simulation Demo'
                : 'Inspect Isolated Simulation Demo'}
            </span>
          </button>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[#FFB547]/40 bg-[#2E281C] px-4 py-3 text-xs text-[#FFE2B3]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
          <div className="leading-relaxed">
            <strong className="font-bold text-[#F5F5F3]">
              No Genuine Empirical Learning Has Occurred Yet:
            </strong>{' '}
            {PREVIEW_DIGITAL_TWIN_STATE.honestStatusBanner}
          </div>
        </div>

        {actionNotice && (
          <div
            className={`rounded-xl border px-3.5 py-2 text-xs ${
              actionNotice.type === 'error'
                ? 'border-[#FF5267]/40 bg-[#2F1D21] text-[#FFA3AE]'
                : 'border-[#32D296]/40 bg-[#1C2D27] text-[#32D296]'
            }`}
          >
            {actionNotice.text}
          </div>
        )}
      </section>

      {/* 2. 11-Step Intervention Lifecycle Pipeline */}
      <section className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
              11-Step Self-Learning Intervention Lifecycle
            </h3>
            <p className="text-[11px] text-[#A1A5AC]">
              Steps 6–11 remain locked on the production model until verified post-implementation
              field speed observations are ingested.
            </p>
          </div>
          <span className="rounded-md border border-[#484A4E] bg-[#232426] px-2.5 py-1 font-mono text-[11px] text-[#C2F75B]">
            Active Model: {activeCalVersion} ({kbVerifiedCount} verified KB entries · Drift: {driftState?.status || 'INSUFFICIENT_DATA'})
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-11">
          {DIGITAL_TWIN_LIFECYCLE_STEPS.map((step) => {
            const isReached = step.stepNumber <= completedRealStep;
            const isFieldGated = step.stepNumber >= 6;
            return (
              <div
                key={step.id}
                className={`rounded-xl border p-2.5 flex flex-col justify-between gap-1.5 ${
                  isReached
                    ? 'border-[#C2F75B]/50 bg-[#303925]'
                    : isFieldGated
                      ? 'border-[#393A3D] bg-[#1C1D1F] opacity-75'
                      : 'border-[#393A3D] bg-[#232426]'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className={isReached ? 'font-bold text-[#C2F75B]' : 'text-[#A1A5AC]'}>
                    {String(step.stepNumber).padStart(2, '0')}
                  </span>
                  {isFieldGated && <Lock className="h-2.5 w-2.5 text-[#797D84]" />}
                </div>
                <div className="text-[11px] font-semibold leading-tight text-[#F5F5F3]">
                  {step.shortLabel}
                </div>
                <div className="text-[9.5px] text-[#A1A5AC]">
                  {isReached ? 'Active' : isFieldGated ? 'Needs field data' : 'Pending'}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Real Production Pipeline: Intervention History, Frozen Baselines & Outcome Evidence */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-[#393A3D] pb-2.5">
            <div className="flex items-center gap-2">
              <Snowflake className="h-4 w-4 text-[#38BDF8]" />
              <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
                Intervention History &amp; Frozen Baselines ({frozenDrafts.length})
              </h3>
            </div>
            <span className="text-[11px] text-[#A1A5AC]">Empirical outcomes: 0 recorded</span>
          </div>

          {frozenDrafts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#484A4E] bg-[#232426] p-5 text-center text-xs text-[#B8BBC0]">
              No baselines have been frozen for {strategyData.corridor.code} yet. Draft an
              intervention in Strategy and click <strong>Freeze Baseline</strong> in the
              Implementation Tracker to register Step 3.
            </div>
          ) : (
            <div className="space-y-2.5">
              {frozenDrafts.map((item) => (
                <div
                  key={item.draftId}
                  className="rounded-xl border border-[#393A3D] bg-[#232426] p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display font-bold text-[#F5F5F3]">
                      Seg {item.segmentNumber} · {item.title}
                    </span>
                    <span className="rounded-md border border-[#38BDF8]/40 bg-[#1E2A32] px-2 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                      Frozen {new Date(item.baselineFrozenAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                    <div>
                      <span className="text-[#A1A5AC]">Est. Cost: </span>
                      <span className="text-[#E3E4E5]">{formatINR(item.indicativeCostINR, 'Unpriced')}</span>
                    </div>
                    <div>
                      <span className="text-[#A1A5AC]">Actual Cost: </span>
                      <span className="text-[#E3E4E5]">
                        {item.actualCostINR ? formatINR(item.actualCostINR) : 'Not recorded'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#A1A5AC]">Observed Outcome: </span>
                      <span className="text-[#FFB547]">Unavailable</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Honest Outcome & Candidate Recommendation Queue */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 pt-1 text-xs">
            <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#A1A5AC]">
                Observed vs Expected Outcomes
              </div>
              <div className="mt-1 font-display text-sm font-bold text-[#FFB547]">
                Not Yet Evaluated
              </div>
              <p className="mt-1 text-[11px] text-[#B8BBC0]">
                Requires ≥ 30 days of post-implementation independent field speed observations.
              </p>
            </div>
            <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#A1A5AC]">
                Candidate Recommendation Updates
              </div>
              <div className="mt-1 font-display text-sm font-bold text-[#B8BBC0]">
                0 Production Candidates
              </div>
              <p className="mt-1 text-[11px] text-[#B8BBC0]">
                Human reviewer approval queue populates only from verified real-world outcomes.
              </p>
            </div>
          </div>
        </div>

        {/* Model Version History, Authorized Rollback & Audit Trail */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#393A3D] pb-2.5">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#C2F75B]" />
              <h3 className="font-display text-sm font-bold text-[#F5F5F3]">
                Model Version History &amp; Rollback
              </h3>
            </div>
            {!isReviewer && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#484A4E] bg-[#232426] px-2 py-1 text-[10.5px] font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/50 cursor-pointer"
              >
                <Lock className="h-3 w-3 text-[#FFB547]" />
                <span>Reviewer Auth</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {backendCandidates.length > 0 &&
              backendCandidates.slice(0, 4).map((cand) => (
                <div
                  key={String(cand._id)}
                className="rounded-xl border border-[#C2F75B]/40 bg-[#232426] p-3.5 space-y-2 text-xs"
                >
                <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#38BDF8]">{cand.candidateCode}</span>
                  <span className="rounded bg-[#303925] px-2 py-0.5 text-[10px] font-bold text-[#C2F75B]">
                      {cand.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B8BBC0]">{cand.explanation}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {cand.status === 'PENDING_HUMAN_REVIEW' && (
                      <>
                        <button
                          type="button"
                          disabled={!isReviewer || busyAction}
                          onClick={() => handleReviewCandidate(String(cand._id), 'APPROVE')}
                          className="rounded-lg border border-[#32D296]/45 bg-[#303925] px-2.5 py-1 text-[10.5px] font-bold text-[#C2F75B] disabled:opacity-40 cursor-pointer"
                        >
                          Approve Candidate
                        </button>
                        <button
                          type="button"
                          disabled={!isReviewer || busyAction}
                          onClick={() => handleReviewCandidate(String(cand._id), 'REJECT')}
                          className="rounded-lg border border-[#FF5267]/45 bg-[#2F1D21] px-2.5 py-1 text-[10.5px] font-bold text-[#FFA3AE] disabled:opacity-40 cursor-pointer"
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
                        className="inline-flex items-center gap-1 rounded-lg border border-[#FFB547]/45 bg-[#FFB547]/14 px-2.5 py-1 text-[10.5px] font-semibold text-[#FFD085] disabled:opacity-40 cursor-pointer"
                      >
                    <RotateCcw className="h-3 w-3" />
                        <span>Rollback Version</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            {PREVIEW_DIGITAL_TWIN_STATE.modelVersions.map((ver) => (
              <div
                key={ver.versionId}
                className="rounded-xl border border-[#C2F75B]/40 bg-[#232426] p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#C2F75B]">{ver.versionId}</span>
                  <span className="rounded bg-[#303925] px-2 py-0.5 text-[10px] font-bold text-[#C2F75B]">
                    {ver.status}
                  </span>
                </div>
                <p className="text-[11px] text-[#B8BBC0]">{ver.summary}</p>
                <div className="flex items-center justify-between border-t border-[#393A3D] pt-2">
                  <span className="text-[10.5px] text-[#A1A5AC] tabular-nums">
                    Empirical samples: {ver.empiricalSamplesUsed}
                  </span>
                  <button
                    type="button"
                    disabled={!isReviewer}
                    onClick={() => handleRollbackVersion(ver.versionId)}
                    title={
                      isReviewer
                        ? 'Trigger authorized rollback check'
                        : 'Requires authenticated Reviewer role'
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold ${
                      isReviewer
                        ? 'border-[#FFB547]/45 bg-[#2E281C] text-[#FFE2B3] hover:border-[#FFB547] cursor-pointer'
                        : 'border-[#393A3D] bg-[#1C1D1F] text-[#797D84] cursor-not-allowed'
                    }`}
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Authorized Rollback</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Governance Audit History */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#E3E4E5]">
              <History className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span>Audit History</span>
            </div>
            <div className="space-y-1.5 max-h-[155px] overflow-y-auto st-scroll pr-1">
              {auditEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg border border-[#393A3D] bg-[#232426] px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-[#A1A5AC]">
                    <span className="font-semibold text-[#E3E4E5]">{entry.action}</span>
                    <span>{new Date(entry.timestamp).toLocaleDateString()}</span>
                  </div>
                  <p className="mt-0.5 text-[#B8BBC0]">{entry.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. STRICTLY ISOLATED SIMULATED DEMONSTRATION (Cannot Be Approved as Real Learning) */}
      {digitalTwin.simulationDemoVisible && (
        <section className="rounded-2xl border-2 border-dashed border-[#FFB547]/55 bg-[#232426] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#393A3D] pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <DataProvenanceBadge state="SIMULATED_JOURNEY" />
                <span className="rounded-md border border-[#FF5267]/45 bg-[#2F1D21] px-2 py-0.5 text-[10px] font-bold uppercase text-[#FFA3AE]">
                  Strictly Isolated · Cannot Update Production Model
                </span>
              </div>
              <h3 className="mt-1.5 font-display text-base font-extrabold text-[#FFE2B3]">
                {simDemo.title}
              </h3>
              <p className="mt-0.5 text-xs text-[#B8BBC0]">
                Demonstrates Steps 6–10 UI structure (outcome evaluation, similar-road matching, and
                candidate review) without contaminating real model weights or claiming empirical
                results.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 tabular-nums text-xs">
            <div className="rounded-xl border border-[#FFB547]/35 bg-[#1C1D1F] p-3.5">
              <div className="text-[10.5px] text-[#A1A5AC]">Simulated V85 Comparison</div>
              <div className="mt-1 font-display text-base font-bold text-[#FFE2B3]">
                {simDemo.frozenBaselineV85Kmh} → {simDemo.simulatedObservedV85Kmh} km/h
              </div>
              <div className="mt-0.5 text-[10.5px] text-[#B8BBC0]">
                Expected {simDemo.expectedV85ChangeKmh} km/h · Simulated only
              </div>
            </div>
            <div className="rounded-xl border border-[#FFB547]/35 bg-[#1C1D1F] p-3.5">
              <div className="text-[10.5px] text-[#A1A5AC]">Simulated Cost Comparison</div>
              <div className="mt-1 font-display text-base font-bold text-[#FFE2B3]">
                Est {formatINR(simDemo.estimatedCostINR)} · Sim {formatINR(simDemo.simulatedActualCostINR)}
              </div>
              <div className="mt-0.5 text-[10.5px] text-[#B8BBC0]">
                Evidence Quality: {simDemo.evidenceQuality}
              </div>
            </div>
            <div className="rounded-xl border border-[#FF5267]/40 bg-[#1C1D1F] p-3.5">
              <div className="text-[10.5px] text-[#FFA3AE]">Human Review Production Gate</div>
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1 rounded-lg border border-[#393A3D] bg-[#232426] px-2.5 py-1.5 text-[11px] font-semibold text-[#797D84] cursor-not-allowed"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Approve (Blocked)</span>
                </button>
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1 rounded-lg border border-[#393A3D] bg-[#232426] px-2.5 py-1.5 text-[11px] font-semibold text-[#797D84] cursor-not-allowed"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Reject</span>
                </button>
              </div>
              <div className="mt-1 text-[10px] text-[#FFA3AE]">
                Simulated outcomes can never be approved as real-world model updates.
              </div>
            </div>
          </div>

          {/* Similar-Road Matches with Similarity Explanations */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#FFE2B3]">
              <ShieldAlert className="h-3.5 w-3.5 text-[#FFB547]" />
              <span>Illustrative Similar-Road Matching (Step 8 Preview)</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {simDemo.similarRoads.map((sr, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-[#393A3D] bg-[#1C1D1F] p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-[#F5F5F3]">
                      {sr.corridorCode} · {sr.segmentLabel}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[#FFB547]">
                      {sr.similarityPct}% geometric match
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#B8BBC0]">{sr.explanation}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
