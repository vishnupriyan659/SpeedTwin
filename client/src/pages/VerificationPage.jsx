import React, { useEffect, useState } from 'react';
import { ClipboardCheck, CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.js';
import { verificationApi } from '../api/client.js';
import { DECISION_META } from '../utils/formatters.js';

export default function VerificationPage() {
  const { activeCorridorId, fetchMapBundle } = useAppStore();
  const [tasks, setTasks] = useState([]);
  const [summary, setSummary] = useState({ pending: 0, confirmed: 0, dismissed: 0 });
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [loading, setLoading] = useState(false);

  const [activeTask, setActiveTask] = useState(null);
  const [selectedValue, setSelectedValue] = useState('');
  const [confirmedBy, setConfirmedBy] = useState('Authorised Highway Safety Engineer');
  const [evidenceNote, setEvidenceNote] = useState('Field walkover / imagery verification');
  const [submitting, setSubmitting] = useState(false);
  const [lastTransition, setLastTransition] = useState(null);

  const loadTasks = async () => {
    if (!activeCorridorId) return;
    setLoading(true);
    try {
      const res = await verificationApi.list({
        corridorId: activeCorridorId,
        status: statusFilter
      });
      setTasks(res.tasks || []);
      setSummary(res.summary || { pending: 0, confirmed: 0, dismissed: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, [activeCorridorId, statusFilter]);

  const openConfirmModal = (task) => {
    setActiveTask(task);
    const firstOpt = task.candidateOptions?.[0]?.value;
    setSelectedValue(firstOpt !== undefined ? String(firstOpt) : '');
  };

  const handleConfirmSubmit = async (e) => {
    e.preventDefault();
    if (!activeTask) return;
    setSubmitting(true);
    try {
      const numCandidate = Number(selectedValue);
      const parsedVal =
        selectedValue !== '' &&
        !Number.isNaN(numCandidate) &&
        typeof activeTask.candidateOptions?.[0]?.value === 'number'
          ? numCandidate
          : selectedValue;

      const res = await verificationApi.confirm(activeTask._id, {
        confirmedValue: parsedVal,
        confirmedBy,
        evidenceSourceNote: evidenceNote
      });
      setLastTransition({
        segmentCode: res.segment?.segmentCode,
        attribute: activeTask.missingAttribute,
        confirmedValue: parsedVal,
        before: res.beforeSnapshot,
        after: res.afterSnapshot
      });
      setActiveTask(null);
      await loadTasks();
      await fetchMapBundle(activeCorridorId);
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismiss = async (taskId) => {
    try {
      await verificationApi.dismiss(taskId, 'Deferred by highway engineer');
      await loadTasks();
    } catch (err) {
      alert(err.response?.data?.error || err.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-xl p-4">
        <div>
          <h1 className="text-base font-bold text-slate-50 flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-amber-400" />
            Intelligent Verification Queue (Value-of-Information Ranked)
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Confirming an attribute executes a live 7-step backend recalculation of Evidence Ledger, Safe-Speed
            Benchmark, Dual Risk, Monte Carlo quantiles, and Selective Decision.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {['PENDING', 'CONFIRMED', 'DISMISSED', 'ALL'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg border font-medium transition ${
                statusFilter === st
                  ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Live Before vs After Transition Card */}
      {lastTransition && (
        <div className="rounded-xl border border-emerald-500/50 bg-emerald-950/30 p-4 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Verified {lastTransition.attribute} = {String(lastTransition.confirmedValue)} on{' '}
              {lastTransition.segmentCode} — Live Recalculation Complete
            </span>
            <button
              onClick={() => setLastTransition(null)}
              className="text-slate-400 hover:text-slate-200 underline"
            >
              Hide
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
            <DiffBox
              label="Decision Class"
              before={lastTransition.before?.decisionClass}
              after={lastTransition.after?.decisionClass}
            />
            <DiffBox
              label="Safety Priority Score"
              before={lastTransition.before?.safetyPriorityScore}
              after={lastTransition.after?.safetyPriorityScore}
            />
            <DiffBox
              label="Candidate Benchmark"
              before={`${lastTransition.before?.candidateBenchmarkKmh} km/h`}
              after={`${lastTransition.after?.candidateBenchmarkKmh} km/h`}
            />
            <DiffBox
              label="Evidence Completeness"
              before={`${Math.round((lastTransition.before?.evidenceCompleteness || 0) * 100)}%`}
              after={`${Math.round((lastTransition.after?.evidenceCompleteness || 0) * 100)}%`}
            />
          </div>
        </div>
      )}

      {/* Task List */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800 text-xs text-slate-400 flex items-center justify-between">
          <span>Showing {tasks.length} verification tasks</span>
          <span>
            Pending: {summary.pending} · Confirmed: {summary.confirmed} · Dismissed: {summary.dismissed}
          </span>
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading verification queue...</div>
        ) : tasks.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No verification tasks match the current filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {tasks.slice(0, 80).map((t) => (
              <div
                key={t._id}
                className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-800/30"
              >
                <div className="space-y-1 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-100">
                      {t.segmentCode}
                    </span>
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      {t.missingAttribute}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      VoI Score: <strong>{t.verificationPriorityScore}</strong>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      P(Decision Change): {Math.round((t.probDecisionChange || 0) * 100)}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{t.reasonForVerification}</p>
                  <p className="text-[11px] text-slate-500">Suggested Method: {t.suggestedMethod}</p>
                  {t.status === 'CONFIRMED' && t.resolution && (
                    <p className="text-[11px] text-emerald-300">
                      Confirmed: {String(t.resolution.confirmedValue)} by {t.resolution.confirmedBy} (
                      {t.resolution.beforeSnapshot?.decisionClass} →{' '}
                      {t.resolution.afterSnapshot?.decisionClass})
                    </p>
                  )}
                </div>

                {t.status === 'PENDING' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => openConfirmModal(t)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                    >
                      Verify &amp; Recalculate
                    </button>
                    <button
                      onClick={() => handleDismiss(t._id)}
                      title="Dismiss Task"
                      className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-red-300 hover:border-red-500/40"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {activeTask && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-lg w-full p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Confirm Field Evidence — {activeTask.segmentCode} ({activeTask.missingAttribute})
              </h3>
              <p className="text-xs text-slate-400 mt-1">{activeTask.reasonForVerification}</p>
            </div>
            <form onSubmit={handleConfirmSubmit} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Verified Attribute Value</label>
                {activeTask.candidateOptions?.length > 0 ? (
                  <select
                    value={selectedValue}
                    onChange={(e) => setSelectedValue(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                  >
                    {activeTask.candidateOptions.map((opt) => (
                      <option key={String(opt.value)} value={String(opt.value)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    value={selectedValue}
                    onChange={(e) => setSelectedValue(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Confirmed By</label>
                <input
                  required
                  value={confirmedBy}
                  onChange={(e) => setConfirmedBy(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Evidence Source Note</label>
                <input
                  required
                  value={evidenceNote}
                  onChange={(e) => setEvidenceNote(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTask(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {submitting ? 'Recalculating Pipeline...' : 'Confirm & Recalculate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function DiffBox({ label, before, after }) {
  return (
    <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="flex items-center gap-1.5 text-xs font-mono mt-1">
        <span className="text-slate-400">{before ?? 'N/A'}</span>
        <ArrowRight className="w-3 h-3 text-emerald-400" />
        <span className="font-bold text-emerald-300">{after ?? 'N/A'}</span>
      </div>
    </div>
  );
}
