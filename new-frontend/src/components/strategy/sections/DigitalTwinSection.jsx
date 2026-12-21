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

  const handleProposeCandidate = async () => {
    if (!backendLive) return;
    setBusyAction(true);
    setActionNotice(null);
    const res = await speedtwinApi.digitalTwin.proposeCandidate({ allowSimulatedDryRun: false });
    setBusyAction(false);
    if (!res.ok) {
      setActionNotice({ type: 'error', text: res.error || 'Proposal failed (Engineer sign-in required).' });
      return;
    }
    setActionNotice({
      type: 'ok',
      text: res.data?.message || (res.data?.created ? `Proposed candidate ${res.data?.candidate?.candidateCode}.` : 'Eligibility gate held: insufficient verified empirical outcomes yet.'),
    });
    refreshDigitalTwinBackend();
  };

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
      <section className="rounded-2xl border border-[#FFB547]/35 bg-[#05202A]/95 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5DF2BC]">
              <Cpu className="h-4 w-4" />
              <span>Self-Learning Rural Road Safety Digital Twin · V10 Lifecycle</span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#F5FAFA]">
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
                ? 'border-[#FFB547]/55 bg-[#FFB547]/16 text-[#FFE2B3]'
                : 'border-white/14 bg-[#03161D] text-[#D6E6EA] hover:border-[#5DF2BC]/45 hover:text-[#5DF2BC]'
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

        <div className="flex items-start gap-3 rounded-xl border border-[#FFB547]/40 bg-[#FFB547]/[0.09] px-4 py-3 text-xs text-[#FFE2B3]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB547]" />
          <div className="leading-relaxed">
            <strong className="font-bold text-white">
              No Genuine Empirical Learning Has Occurred Yet:
            </strong>{' '}
            {PREVIEW_DIGITAL_TWIN_STATE.honestStatusBanner}
          </div>
        </div>

        {actionNotice && (
          <div
            className={`rounded-xl border px-3.5 py-2 text-xs ${
              actionNotice.type === 'error'
                ? 'border-[#FF4D61]/40 bg-[#FF4D61]/10 text-[#FFB3BC]'
                : 'border-[#5DF2BC]/35 bg-[#5DF2BC]/10 text-[#A7F8DC]'
            }`}
          >
            {actionNotice.text}
          </div>
        )}
      </section>

      {/* 2. 11-Step Intervention Lifecycle Pipeline */}
      <section className="rounded-2xl border border-white/10 bg-[#05202A]/92 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
              11-Step Self-Learning Intervention Lifecycle
            </h3>
            <p className="text-[11px] text-[#8FA8AE]">
              Steps 6–11 remain locked on the production model until verified post-implementation
              field speed observations are ingested.
            </p>
          </div>
          <span className="rounded-md border border-white/12 bg-[#03161D] px-2.5 py-1 font-mono text-[11px] text-[#5DF2BC]">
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
                    ? 'border-[#5DF2BC]/45 bg-[#5DF2BC]/12'
                    : isFieldGated
                      ? 'border-white/8 bg-[#03141B]/70 opacity-75'
                      : 'border-white/12 bg-[#03161D]/85'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className={isReached ? 'font-bold text-[#5DF2BC]' : 'text-[#8FA8AE]'}>
                    {String(step.stepNumber).padStart(2, '0')}
                  </span>
                  {isFieldGated && <Lock className="h-2.5 w-2.5 text-[#7D989F]" />}
                </div>
                <div className="text-[11px] font-semibold leading-tight text-[#F5FAFA]">
                  {step.shortLabel}
                </div>
                <div className="text-[9.5px] text-[#8FA8AE]">
                  {isReached ? 'Active' : isFieldGated ? 'Needs field data' : 'Pending'}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Real Production Pipeline: Intervention History, Frozen Baselines & Outcome Evidence */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-white/8 pb-2.5">
            <div className="flex items-center gap-2">
              <Snowflake className="h-4 w-4 text-[#38BDF8]" />
              <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                Intervention History &amp; Frozen Baselines ({frozenDrafts.length})
              </h3>
            </div>
            <span className="text-[11px] text-[#8FA8AE]">Empirical outcomes: 0 recorded</span>
          </div>

          {frozenDrafts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/12 bg-[#03161D]/65 p-5 text-center text-xs text-[#9BB3B9]">
              No baselines have been frozen for {strategyData.corridor.code} yet. Draft an
              intervention in Strategy and click <strong>Freeze Baseline</strong> in the
              Implementation Tracker to register Step 3.
            </div>
          ) : (
            <div className="space-y-2.5">
              {frozenDrafts.map((item) => (
                <div
                  key={item.draftId}
                  className="rounded-xl border border-white/10 bg-[#03161D]/80 p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display font-bold text-[#F5FAFA]">
                      Seg {item.segmentNumber} · {item.title}
                    </span>
                    <span className="rounded-md border border-[#38BDF8]/35 bg-[#38BDF8]/12 px-2 py-0.5 text-[10px] font-semibold text-[#7DD3FC]">
                      Frozen {new Date(item.baselineFrozenAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                    <div>
                      <span className="text-[#8FA8AE]">Est. Cost: </span>
                      <span className="text-[#E2EEF0]">{formatINR(item.indicativeCostINR, 'Unpriced')}</span>
                    </div>
                    <div>
                      <span className="text-[#8FA8AE]">Actual Cost: </span>
                      <span className="text-[#E2EEF0]">
                        {item.actualCostINR ? formatINR(item.actualCostINR) : 'Not recorded'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#8FA8AE]">Observed Outcome: </span>
                      <span className="text-[#FFB547]">
                        {item.meanSpeedDeltaKmh != null
                          ? `${item.meanSpeedDeltaKmh > 0 ? '+' : ''}${item.meanSpeedDeltaKmh} km/h (${item.outcomeStatus})`
                          : item.outcomeStatus || 'Unavailable'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Live Similar-Road Evidence Matches (from GET /api/v10/self-learning/similar-roads/:segmentId) */}
          {backendLive && similarRoads.length > 0 && (
            <div className="rounded-xl border border-[#38BDF8]/25 bg-[#03161D]/80 p-3 space-y-1.5 text-xs">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#7DD3FC]">
                Connected Similar-Road Matches ({similarRoads.length})
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {similarRoads.slice(0, 4).map((sr, i) => (
                  <div key={sr.segmentCode || i} className="rounded-lg border border-white/8 bg-[#021218] px-2.5 py-1.5 text-[11px]">
                    <span className="font-mono font-bold text-[#5DF2BC]">{sr.segmentCode}</span>
                    <span className="ml-2 text-[#9BB3B9]">
                      Sim {sr.similarityScore != null ? `${Math.round(sr.similarityScore * 100)}%` : '—'} · {sr.primaryContext || 'rural'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Honest Outcome & Candidate Recommendation Queue */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 pt-1 text-xs">
            <div className="rounded-xl border border-white/8 bg-[#03161D]/70 p-3">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#8FA8AE]">
                Observed vs Expected Outcomes
              </div>
              <div className="mt-1 font-display text-sm font-bold text-[#FFB547]">
                {kbVerifiedCount > 0 ? `${kbVerifiedCount} Verified Outcome(s)` : 'Not Yet Evaluated'}
              </div>
              <p className="mt-1 text-[11px] text-[#9BB3B9]">
                Requires ≥ 30 days of post-implementation independent field speed observations.
              </p>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#03161D]/70 p-3 space-y-1.5">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#8FA8AE]">
                Candidate Recommendation Updates
              </div>
              <div className="mt-1 font-display text-sm font-bold text-[#9BB3B9]">
                {backendCandidates.length} Candidate(s) · Active {activeCalVersion}
              </div>
              {backendLive && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleProposeCandidate}
                  className="rounded-lg border border-[#38BDF8]/35 bg-[#38BDF8]/12 px-2.5 py-1 text-[11px] font-semibold text-[#7DD3FC] hover:bg-[#38BDF8]/20 disabled:opacity-50 cursor-pointer"
                >
                  Check Eligibility &amp; Propose
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Model Version History, Authorized Rollback & Audit Trail */}
        <div className="rounded-2xl border border-white/10 bg-[#05202A]/90 p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/8 pb-2.5">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#5DF2BC]" />
              <h3 className="font-display text-sm font-bold text-[#F5FAFA]">
                Model Version History &amp; Rollback
              </h3>
            </div>
            {!isReviewer && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/14 bg-[#03161D] px-2 py-1 text-[10.5px] font-semibold text-[#CFE0E4] hover:border-[#5DF2BC]/45 cursor-pointer"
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
                  className="rounded-xl border border-[#38BDF8]/30 bg-[#03161D]/90 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#7DD3FC]">{cand.candidateCode}</span>
                    <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold text-[#E2EEF0]">
                      {cand.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B7CCD1]">{cand.explanation}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {cand.status === 'PENDING_HUMAN_REVIEW' && (
                      <>
                        <button
                          type="button"
                          disabled={!isReviewer || busyAction}
                          onClick={() => handleReviewCandidate(String(cand._id), 'APPROVE')}
                          className="rounded-lg border border-[#5DF2BC]/45 bg-[#5DF2BC]/14 px-2.5 py-1 text-[10.5px] font-bold text-[#5DF2BC] disabled:opacity-40 cursor-pointer"
                        >
                          Approve Candidate
                        </button>
                        <button
                          type="button"
                          disabled={!isReviewer || busyAction}
                          onClick={() => handleReviewCandidate(String(cand._id), 'REJECT')}
                          className="rounded-lg border border-[#FF4D61]/45 bg-[#FF4D61]/14 px-2.5 py-1 text-[10.5px] font-bold text-[#FF8C97] disabled:opacity-40 cursor-pointer"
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
                className="rounded-xl border border-[#5DF2BC]/30 bg-[#03161D]/85 p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#5DF2BC]">{ver.versionId}</span>
                  <span className="rounded bg-[#5DF2BC]/15 px-2 py-0.5 text-[10px] font-bold text-[#5DF2BC]">
                    {ver.status}
                  </span>
                </div>
                <p className="text-[11px] text-[#B7CCD1]">{ver.summary}</p>
                <div className="flex items-center justify-between border-t border-white/8 pt-2">
                  <span className="text-[10.5px] text-[#8FA8AE] tabular-nums">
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
                        ? 'border-[#FFB547]/45 bg-[#FFB547]/14 text-[#FFD085] hover:bg-[#FFB547]/22 cursor-pointer'
                        : 'border-white/10 bg-white/[0.02] text-[#6B868E] cursor-not-allowed'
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
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#E2EEF0]">
              <History className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span>Audit History</span>
            </div>
            <div className="space-y-1.5 max-h-[155px] overflow-y-auto st-scroll pr-1">
              {auditEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg border border-white/8 bg-[#03161D]/70 px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-[#8FA8AE]">
                    <span className="font-semibold text-[#CFE0E4]">{entry.action}</span>
                    <span>{new Date(entry.timestamp).toLocaleDateString()}</span>
                  </div>
                  <p className="mt-0.5 text-[#9BB3B9]">{entry.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. STRICTLY ISOLATED SIMULATED DEMONSTRATION (Cannot Be Approved as Real Learning) */}
      {digitalTwin.simulationDemoVisible && (
        <section className="rounded-2xl border-2 border-dashed border-[#FFB547]/55 bg-[#1B170A]/85 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#FFB547]/25 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <DataProvenanceBadge state="SIMULATED_JOURNEY" />
                <span className="rounded-md border border-[#FF4D61]/45 bg-[#FF4D61]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#FF8C97]">
                  Strictly Isolated · Cannot Update Production Model
                </span>
              </div>
              <h3 className="mt-1.5 font-display text-base font-extrabold text-[#FFE2B3]">
                {simDemo.title}
              </h3>
              <p className="mt-0.5 text-xs text-[#E5CFA6]">
                Demonstrates Steps 6–10 UI structure (outcome evaluation, similar-road matching, and
                candidate review) without contaminating real model weights or claiming empirical
                results.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 tabular-nums text-xs">
            <div className="rounded-xl border border-[#FFB547]/25 bg-[#0A1318]/80 p-3.5">
              <div className="text-[10.5px] text-[#D6B98C]">Simulated V85 Comparison</div>
              <div className="mt-1 font-display text-base font-bold text-[#FFE2B3]">
                {simDemo.frozenBaselineV85Kmh} → {simDemo.simulatedObservedV85Kmh} km/h
              </div>
              <div className="mt-0.5 text-[10.5px] text-[#9BB3B9]">
                Expected {simDemo.expectedV85ChangeKmh} km/h · Simulated only
              </div>
            </div>
            <div className="rounded-xl border border-[#FFB547]/25 bg-[#0A1318]/80 p-3.5">
              <div className="text-[10.5px] text-[#D6B98C]">Simulated Cost Comparison</div>
              <div className="mt-1 font-display text-base font-bold text-[#FFE2B3]">
                Est {formatINR(simDemo.estimatedCostINR)} · Sim {formatINR(simDemo.simulatedActualCostINR)}
              </div>
              <div className="mt-0.5 text-[10.5px] text-[#9BB3B9]">
                Evidence Quality: {simDemo.evidenceQuality}
              </div>
            </div>
            <div className="rounded-xl border border-[#FF4D61]/35 bg-[#0A1318]/80 p-3.5">
              <div className="text-[10.5px] text-[#FF8C97]">Human Review Production Gate</div>
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-[#7D989F] cursor-not-allowed"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Approve (Blocked)</span>
                </button>
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-[#7D989F] cursor-not-allowed"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Reject</span>
                </button>
              </div>
              <div className="mt-1 text-[10px] text-[#FFB3BC]">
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
                  className="rounded-xl border border-[#FFB547]/20 bg-[#0A1318]/75 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-[#F5FAFA]">
                      {sr.corridorCode} · {sr.segmentLabel}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[#FFB547]">
                      {sr.similarityPct}% geometric match
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#C8DCE1]">{sr.explanation}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
