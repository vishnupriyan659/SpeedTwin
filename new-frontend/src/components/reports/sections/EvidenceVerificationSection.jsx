import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ClipboardCheck,
  MapPin,
  Search,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  FileWarning,
  ArrowUpRight,
} from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { AnimatedNumber, useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { MOTION_EASE } from '../../../motion/motionTokens.js';
import AppModuleFooter from '../../AppModuleFooter.jsx';

const FILTER_OPTIONS = [
  { id: 'all', label: 'All segments' },
  { id: 'verify_required', label: 'Field verification required' },
  { id: 'unverified_limit', label: 'Unverified posted speed limit' },
  { id: 'unassessed', label: 'Unassessed / low evidence' },
  { id: 'verified_limit', label: 'Recorded posted limit present' },
];

export default function EvidenceVerificationSection({ reportContext }) {
  const reducedMotion = useReducedMotionPref();
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);
  const setReportType = useAppStore((s) => s.setReportType);
  const setReportsTab = useAppStore((s) => s.setReportsTab);

  const [filterMode, setFilterMode] = useState('all');
  const [query, setQuery] = useState('');
  const { corridor, analytics } = reportContext;
  const backendLive = isBackendConfigured() && isValidMongoObjectId(corridor?.id);
  const [liveTasks, setLiveTasks] = useState([]);
  const [taskSummary, setTaskSummary] = useState(null);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [taskActionMsg, setTaskActionMsg] = useState(null);
  const [busyTaskId, setBusyTaskId] = useState(null);

  useEffect(() => {
    setLiveTasks([]);
    setTaskSummary(null);
    if (!backendLive) return undefined;
    let active = true;
    setLoadingTasks(true);
    speedtwinApi.verification.list(corridor.id).then((res) => {
      if (!active) return;
      setLoadingTasks(false);
      if (res.ok && res.data) {
        setLiveTasks(Array.isArray(res.data.tasks) ? res.data.tasks : []);
        setTaskSummary(res.data.summary || null);
      }
    });
    return () => {
      active = false;
    };
  }, [backendLive, corridor?.id]);

  const handleConfirmTask = async (task, value) => {
    setBusyTaskId(task._id);
    setTaskActionMsg(null);
    const res = await speedtwinApi.verification.confirm(task._id, {
      confirmedValue: value,
      evidenceSourceNote: 'Confirmed via SpeedTwin Verification Readiness console',
    });
    setBusyTaskId(null);
    if (!res.ok) {
      setTaskActionMsg({ type: 'error', text: res.error || 'Confirmation failed (Engineer sign-in required).' });
      return;
    }
    setLiveTasks((prev) => prev.map((t) => (t._id === task._id ? { ...t, status: 'CONFIRMED' } : t)));
    setTaskSummary((prev) =>
      prev ? { ...prev, pending: Math.max(0, (prev.pending || 1) - 1), confirmed: (prev.confirmed || 0) + 1 } : prev
    );
    setTaskActionMsg({ type: 'ok', text: `Confirmed ${task.missingAttribute} on ${task.segmentCode} as ${value}.` });
  };

  const handleDismissTask = async (task) => {
    setBusyTaskId(task._id);
    setTaskActionMsg(null);
    const res = await speedtwinApi.verification.dismiss(task._id, {
      reason: 'Deferred during corridor verification review',
    });
    setBusyTaskId(null);
    if (!res.ok) {
      setTaskActionMsg({ type: 'error', text: res.error || 'Dismissal failed (Engineer sign-in required).' });
      return;
    }
    setLiveTasks((prev) => prev.map((t) => (t._id === task._id ? { ...t, status: 'DISMISSED' } : t)));
    setTaskSummary((prev) =>
      prev ? { ...prev, pending: Math.max(0, (prev.pending || 1) - 1), dismissed: (prev.dismissed || 0) + 1 } : prev
    );
    setTaskActionMsg({ type: 'ok', text: `Dismissed verification task on ${task.segmentCode}.` });
  };

  const allSegments = analytics.segments || [];

  const metrics = useMemo(() => {
    let fieldVerifyCount = 0;
    let unverifiedPostedCount = 0;
    let verifiedPostedCount = 0;
    let unassessedCount = 0;

    allSegments.forEach((s) => {
      if (s.decision === 'VERIFY_FIRST' || s.recordedPostedLimitKmh === null || s.evidenceCompletenessPct < 65) {
        fieldVerifyCount += 1;
      }
      if (s.recordedPostedLimitKmh === null) unverifiedPostedCount += 1;
      else verifiedPostedCount += 1;
      if (s.decision === 'CANNOT_ASSESS' || s.evidenceCompletenessPct < 55) {
        unassessedCount += 1;
      }
    });

    return {
      total: allSegments.length,
      fieldVerifyCount,
      unverifiedPostedCount,
      verifiedPostedCount,
      unassessedCount,
    };
  }, [allSegments]);

  const filteredSegments = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allSegments.filter((seg) => {
      if (
        filterMode === 'verify_required' &&
        !(
          seg.decision === 'VERIFY_FIRST' ||
          seg.recordedPostedLimitKmh === null ||
          seg.evidenceCompletenessPct < 65
        )
      ) {
        return false;
      }
      if (filterMode === 'unverified_limit' && seg.recordedPostedLimitKmh !== null) return false;
      if (
        filterMode === 'unassessed' &&
        !(seg.decision === 'CANNOT_ASSESS' || seg.evidenceCompletenessPct < 55)
      ) {
        return false;
      }
      if (filterMode === 'verified_limit' && seg.recordedPostedLimitKmh === null) return false;

      if (!q) return true;
      return (
        String(seg.segmentNumber).includes(q) ||
        seg.id.toLowerCase().includes(q) ||
        (seg.roadContext || '').toLowerCase().includes(q) ||
        (seg.verificationStatus || '').toLowerCase().includes(q)
      );
    });
  }, [allSegments, filterMode, query]);

  const handleGenerateChecklist = () => {
    setReportType('field_verification');
    setReportsTab('studio');
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header + Primary Field Checklist CTA */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-white/10 pb-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#5DF2BC]">
              Evidence Completeness &amp; Field Verification
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              Verification Readiness — {corridor.code}
            </h2>
            <p className="mt-1 text-xs text-[#9AB8C0]">
              Review available screening attributes, unverified posted speed limits, and missing
              field surveys before relying on corridor outputs for engineering design or enforcement.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerateChecklist}
            className="st-interactive st-focus-ring inline-flex items-center justify-center gap-2 rounded-xl bg-[#35DFC0] px-4 py-2.5 font-display text-xs font-extrabold text-[#031C24] hover:bg-[#5EF0D3] shrink-0 cursor-pointer"
          >
            <ClipboardCheck className="h-4 w-4" />
            <span>Generate Field Checklist</span>
          </button>
        </div>

        {/* Explicit Five-State Evidence Taxonomy */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.34, delay: 0, ease: MOTION_EASE.gentle }}
            className="rounded-2xl border border-white/10 bg-[#06222C]/90 p-3.5"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#5DF2BC]">
              Preliminary Screening
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
              <AnimatedNumber value={metrics.total} duration={560} animateOnMount />
            </div>
            <div className="text-[10.5px] text-[#8EB0B8]">Corridor segments screened</div>
          </motion.div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.34, delay: 0.04, ease: MOTION_EASE.gentle }}
            className="rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3.5"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Field Verification Req.
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-amber-100 tabular-nums">
              <AnimatedNumber value={metrics.fieldVerifyCount} duration={560} animateOnMount />
            </div>
            <div className="text-[10.5px] text-amber-200/80">
              {metrics.unverifiedPostedCount} missing posted limits
            </div>
          </motion.div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.34, delay: 0.08, ease: MOTION_EASE.gentle }}
            className="rounded-2xl border border-emerald-400/20 bg-emerald-500/8 p-3.5"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              Recorded Posted Limit
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
              <AnimatedNumber value={metrics.verifiedPostedCount} duration={560} animateOnMount />
            </div>
            <div className="text-[10.5px] text-[#8EB0B8]">Preview screening attribute</div>
          </motion.div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.34, delay: 0.12, ease: MOTION_EASE.gentle }}
            className="rounded-2xl border border-slate-400/20 bg-white/[0.04] p-3.5"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Unassessed / Sparse
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
              <AnimatedNumber value={metrics.unassessedCount} duration={560} animateOnMount />
            </div>
            <div className="text-[10.5px] text-[#8EB0B8]">Insufficient attributes</div>
          </motion.div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.34, delay: 0.16, ease: MOTION_EASE.gentle }}
            className="rounded-2xl border border-white/10 bg-[#041820] p-3.5 col-span-2 lg:col-span-1"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#9AB8C0]">
              {backendLive ? 'Verification Queue' : 'Field Audit Surveys'}
            </div>
            <div className="mt-1 text-sm font-bold text-amber-200 tabular-nums">
              {backendLive
                ? loadingTasks
                  ? 'Loading...'
                  : `${taskSummary?.pending ?? liveTasks.filter((t) => t.status === 'PENDING').length} pending`
                : 'Unavailable'}
            </div>
            <div className="text-[10.5px] text-[#7FA2AB]">
              {backendLive
                ? `${taskSummary?.confirmed ?? 0} confirmed · ${taskSummary?.dismissed ?? 0} dismissed`
                : 'Signage, markings & crash logs'}
            </div>
          </motion.div>
        </div>

        {/* Live Backend Verification Task Queue (Phase 0.5 Integration) */}
        {backendLive && liveTasks.length > 0 && (
          <section className="rounded-2xl border border-[#35DFC0]/25 bg-[#06222C]/92 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  Live Priority Verification Queue ({liveTasks.filter((t) => t.status === 'PENDING').length} pending)
                </h3>
                <p className="text-[11px] text-[#9AB8C0]">
                  Ranked by Value-of-Information priority score from <code>GET /api/verification</code>. Confirming updates the corridor segment and recalculates risk.
                </p>
              </div>
              {taskActionMsg && (
                <span
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                    taskActionMsg.type === 'error'
                      ? 'bg-[#FF4D61]/15 text-[#FFB3BC]'
                      : 'bg-[#35DFC0]/15 text-[#5DF2BC]'
                  }`}
                >
                  {taskActionMsg.text}
                </span>
              )}
            </div>
            <div className="divide-y divide-white/8 max-h-[280px] overflow-y-auto st-scroll">
              {liveTasks
                .filter((t) => t.status === 'PENDING')
                .slice(0, 12)
                .map((task) => {
                  const firstOpt = task.candidateOptions?.[0];
                  return (
                    <div key={task._id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#5DF2BC]">{task.segmentCode}</span>
                          <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] text-[#E2EEF0]">
                            {task.missingAttribute}
                          </span>
                          <span className="text-[10.5px] text-amber-300 tabular-nums">
                            VoI {task.verificationPriorityScore}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#9AB8C0] line-clamp-1">
                          {task.reasonForVerification}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {firstOpt && (
                          <button
                            type="button"
                            disabled={busyTaskId === task._id}
                            onClick={() => handleConfirmTask(task, firstOpt.value)}
                            className="rounded-lg bg-[#35DFC0]/18 border border-[#35DFC0]/40 px-2.5 py-1 text-[11px] font-semibold text-[#5DF2BC] hover:bg-[#35DFC0]/28 disabled:opacity-50 cursor-pointer"
                          >
                            Confirm: {String(firstOpt.value)}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyTaskId === task._id}
                          onClick={() => handleDismissTask(task)}
                          className="rounded-lg border border-white/14 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-[#B7CCD1] hover:text-white disabled:opacity-50 cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>
        )}

        {/* Survey & Infrastructure Availability Matrix */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {[
            {
              title: 'Roadway Geometry & Chainage',
              status: 'Available (OpenStreetMap)',
              tone: 'available',
              detail:
                'Authentic corridor centerlines sliced into continuous ~100 m segments in WGS-84 coordinates.',
            },
            {
              title: 'Signage & Road Marking Inventory',
              status: 'Additional survey data required',
              tone: 'unavailable',
              detail:
                'Requires a physical roadside signage inventory and pavement marking audit along the corridor.',
            },
            {
              title: 'Verification Task Completion',
              status: 'Authorised Reviewers Only',
              tone: 'locked',
              detail:
                'Field verification sign-offs are disabled in demonstration mode and require authorised engineering inspection.',
            },
          ].map((card) => (
            <div
              key={card.title}
              className="st-interactive-card rounded-2xl border border-white/10 bg-[#06222C]/85 p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">{card.title}</span>
                {card.tone === 'available' ? (
                  <CheckCircle2 className="h-4 w-4 text-[#35DFC0] shrink-0" />
                ) : card.tone === 'unavailable' ? (
                  <FileWarning className="h-4 w-4 text-amber-400 shrink-0" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-slate-400 shrink-0" />
                )}
              </div>
              <div
                className={`text-[11px] font-semibold ${
                  card.tone === 'available' ? 'text-[#5DF2BC]' : 'text-amber-200'
                }`}
              >
                {card.status}
              </div>
              <p className="text-[11px] leading-relaxed text-[#9AB8C0]">{card.detail}</p>
            </div>
          ))}
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterMode(opt.id)}
                className={`st-interactive rounded-xl border px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                  filterMode === opt.id
                    ? 'border-[#35DFC0]/45 bg-[#0C3542] text-[#5DF2BC]'
                    : 'border-white/10 bg-white/[0.03] text-[#9AB8C0] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6D8F98]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search segment # or context..."
              className="w-full rounded-xl border border-white/12 bg-[#072631] pl-8 pr-3 py-1.5 text-xs text-white placeholder-[#6D8F98] focus:border-[#35DFC0] focus:outline-none"
            />
          </div>
        </div>

        {/* Segment Evidence Register Table */}
        <div className="rounded-2xl border border-white/10 bg-[#06222C]/90 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-[#041820] text-[10.5px] uppercase tracking-wider text-[#8EB0B8]">
                  <th className="px-4 py-2.5">Segment</th>
                  <th className="px-4 py-2.5">Chainage</th>
                  <th className="px-4 py-2.5">Context</th>
                  <th className="px-4 py-2.5">Posted Speed Limit</th>
                  <th className="px-4 py-2.5">Evidence Score</th>
                  <th className="px-4 py-2.5">Verification Status</th>
                  <th className="px-4 py-2.5 text-right">Map Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredSegments.map((seg) => {
                  const needsVerify =
                    seg.decision === 'VERIFY_FIRST' ||
                    seg.recordedPostedLimitKmh === null ||
                    seg.evidenceCompletenessPct < 65;
                  return (
                    <tr key={seg.id} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-2.5 font-mono font-bold text-[#5DF2BC]">
                        #{seg.segmentNumber}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#C8DCE1]">
                        {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                      </td>
                      <td className="px-4 py-2.5 text-[#E5F2F5]">{seg.roadContext}</td>
                      <td className="px-4 py-2.5">
                        {seg.recordedPostedLimitKmh !== null ? (
                          <span className="font-mono font-semibold text-[#5DF2BC]">
                            {seg.recordedPostedLimitKmh} km/h
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                            <AlertTriangle className="h-3 w-3" />
                            Unverified
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${seg.evidenceCompletenessPct}%`,
                                backgroundColor:
                                  seg.evidenceCompletenessPct >= 75
                                    ? '#35DFC0'
                                    : seg.evidenceCompletenessPct >= 55
                                      ? '#F59E0B'
                                      : '#E11D48',
                              }}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-[#D8EAEE]">
                            {seg.evidenceCompletenessPct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                            needsVerify ? 'text-amber-200' : 'text-[#A3D9CD]'
                          }`}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: DECISION_META[seg.decision]?.color || '#64748B',
                            }}
                          />
                          {seg.verificationStatus ||
                            (needsVerify ? 'Field verification required' : 'Preliminary screening')}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openCorridorInOverview(corridor.id, seg.id)}
                          className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg border border-white/14 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-[#D8EAEE] hover:border-[#35DFC0]/40 hover:text-[#5DF2BC] cursor-pointer"
                        >
                          <MapPin className="h-3 w-3" />
                          <span>Locate in Overview</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredSegments.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#8EB0B8]">
                      No corridor segments match this evidence filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <AppModuleFooter moduleContext="Reports · Evidence & Field Verification" />
      </div>
    </div>
  );
}
