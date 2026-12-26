import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ClipboardCheck,
  MapPin,
  Search,
  AlertTriangle,
  CheckCircle2,
  ArrowUpRight,
  ChevronRight,
  X,
  FileText,
  Compass,
  EyeOff,
} from 'lucide-react';
import { DECISION_META } from '../../../adapters/previewDataAdapter.js';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { useAppStore } from '../../../store/useAppStore.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { MOTION_EASE } from '../../../motion/motionTokens.js';
import { EvidenceStatusGlyph } from '../ReportsIllustrations.jsx';
import AppModuleFooter from '../../AppModuleFooter.jsx';

const FILTER_OPTIONS = [
  { id: 'all', label: 'All segments' },
  { id: 'verify_required', label: 'Field verification required' },
  { id: 'unverified_limit', label: 'Unverified posted limit' },
  { id: 'unassessed', label: 'Sparse / unassessed' },
  { id: 'verified_limit', label: 'Recorded posted limit' },
];

function classifySegmentEvidenceState(seg) {
  if (seg.decision === 'CANNOT_ASSESS' || seg.evidenceCompletenessPct < 55) {
    return {
      glyph: 'sparse',
      label: 'Sparse — survey required',
      tone: 'text-[#64748B]',
    };
  }
  if (
    seg.decision === 'VERIFY_FIRST' ||
    seg.recordedPostedLimitKmh === null ||
    seg.evidenceCompletenessPct < 65
  ) {
    return {
      glyph: 'verify',
      label: 'Field verification required',
      tone: 'text-[#9A5209]',
    };
  }
  return {
    glyph: 'ready',
    label: 'Preliminary screening complete',
    tone: 'text-[#0D9488]',
  };
}

export default function EvidenceVerificationSection({ reportContext }) {
  const reducedMotion = useReducedMotionPref();
  const openCorridorInOverview = useAppStore((s) => s.openCorridorInOverview);
  const setReportType = useAppStore((s) => s.setReportType);
  const setReportsTab = useAppStore((s) => s.setReportsTab);

  const [filterMode, setFilterMode] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedSegmentId, setSelectedSegmentId] = useState(null);

  const { corridor, analytics } = reportContext;
  const backendLive = isBackendConfigured() && isValidMongoObjectId(corridor?.id);
  const [liveTasks, setLiveTasks] = useState([]);
  const [taskSummary, setTaskSummary] = useState(null);
  const [enrichmentCoverage, setEnrichmentCoverage] = useState(null);
  const [datasetCount, setDatasetCount] = useState(null);
  const [taskActionMsg, setTaskActionMsg] = useState(null);
  const [busyTaskId, setBusyTaskId] = useState(null);

  // Close inspection sheet when corridor changes or Escape is pressed
  useEffect(() => {
    setSelectedSegmentId(null);
  }, [corridor?.id]);

  useEffect(() => {
    if (!selectedSegmentId) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedSegmentId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedSegmentId]);

  useEffect(() => {
    setLiveTasks([]);
    setTaskSummary(null);
    setEnrichmentCoverage(null);
    setDatasetCount(null);
    if (!backendLive) return undefined;
    let active = true;
    Promise.all([
      speedtwinApi.verification.list(corridor.id),
      speedtwinApi.v11Phase2.enrichmentCoverage(corridor.id),
      speedtwinApi.v11Phase2.datasets(),
    ]).then(([res, enrRes, dsRes]) => {
      if (!active) return;
      if (res.ok && res.data) {
        setLiveTasks(Array.isArray(res.data.tasks) ? res.data.tasks : []);
        setTaskSummary(res.data.summary || null);
      }
      if (enrRes.ok && enrRes.data) {
        setEnrichmentCoverage(enrRes.data.coverage || enrRes.data);
      }
      if (dsRes.ok && dsRes.data) {
        const list = Array.isArray(dsRes.data.datasets) ? dsRes.data.datasets : [];
        setDatasetCount(list.length);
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
      setTaskActionMsg({
        type: 'error',
        text: res.error || 'Confirmation failed (Engineer sign-in required).',
      });
      return;
    }
    setLiveTasks((prev) =>
      prev.map((t) => (t._id === task._id ? { ...t, status: 'CONFIRMED' } : t))
    );
    setTaskSummary((prev) =>
      prev
        ? {
            ...prev,
            pending: Math.max(0, (prev.pending || 1) - 1),
            confirmed: (prev.confirmed || 0) + 1,
          }
        : prev
    );
    setTaskActionMsg({
      type: 'ok',
      text: `Confirmed ${task.missingAttribute} on ${task.segmentCode} as ${value}.`,
    });
  };

  const handleDismissTask = async (task) => {
    setBusyTaskId(task._id);
    setTaskActionMsg(null);
    const res = await speedtwinApi.verification.dismiss(task._id, {
      reason: 'Deferred during corridor verification review',
    });
    setBusyTaskId(null);
    if (!res.ok) {
      setTaskActionMsg({
        type: 'error',
        text: res.error || 'Dismissal failed (Engineer sign-in required).',
      });
      return;
    }
    setLiveTasks((prev) =>
      prev.map((t) => (t._id === task._id ? { ...t, status: 'DISMISSED' } : t))
    );
    setTaskSummary((prev) =>
      prev
        ? {
            ...prev,
            pending: Math.max(0, (prev.pending || 1) - 1),
            dismissed: (prev.dismissed || 0) + 1,
          }
        : prev
    );
    setTaskActionMsg({
      type: 'ok',
      text: `Dismissed verification task on ${task.segmentCode}.`,
    });
  };

  const allSegments = analytics.segments || [];

  const breakdown = useMemo(() => {
    let strong = 0;
    let moderate = 0;
    let sparse = 0;
    let unverifiedPosted = 0;
    let fieldVerifyRequired = 0;

    allSegments.forEach((s) => {
      if (s.evidenceCompletenessPct >= 75) strong += 1;
      else if (s.evidenceCompletenessPct >= 55) moderate += 1;
      else sparse += 1;

      if (s.recordedPostedLimitKmh === null) unverifiedPosted += 1;
      if (
        s.decision === 'VERIFY_FIRST' ||
        s.recordedPostedLimitKmh === null ||
        s.evidenceCompletenessPct < 65
      ) {
        fieldVerifyRequired += 1;
      }
    });

    const total = Math.max(1, allSegments.length);
    return {
      total: allSegments.length,
      strong,
      moderate,
      sparse,
      strongPct: (strong / total) * 100,
      moderatePct: (moderate / total) * 100,
      sparsePct: (sparse / total) * 100,
      unverifiedPosted,
      verifiedPosted: allSegments.length - unverifiedPosted,
      fieldVerifyRequired,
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

  const selectedSegment = useMemo(
    () => allSegments.find((s) => s.id === selectedSegmentId) || null,
    [allSegments, selectedSegmentId]
  );

  const inspectionDetails = useMemo(() => {
    if (!selectedSegment) return null;
    const s = selectedSegment;

    const available = [
      `OpenStreetMap highway centerline (${s.startKm.toFixed(2)}–${s.endKm.toFixed(2)} km)`,
      `Road context classification: ${s.roadContext || 'Recorded'}`,
    ];
    if (s.operatingSpeedKmh !== null) {
      available.push(`Preliminary 85th-percentile operating speed: ${s.operatingSpeedKmh} km/h`);
    }
    if (s.preliminaryBenchmarkKmh !== null) {
      available.push(`Preliminary engineering benchmark: ${s.preliminaryBenchmarkKmh} km/h`);
    }
    if (s.recordedPostedLimitKmh !== null) {
      available.push(`Recorded posted speed limit attribute: ${s.recordedPostedLimitKmh} km/h`);
    }

    const missing = [];
    if (s.recordedPostedLimitKmh === null) {
      missing.push('Statutory posted speed limit sign (unverified in OSM/screening records)');
    }
    if (s.evidenceCompletenessPct < 65) {
      missing.push(
        `Roadside & cross-section completeness is ${s.evidenceCompletenessPct}% (below 65% screening threshold)`
      );
    }
    missing.push('SignAudit physical regulatory & warning sign inventory');
    missing.push('NightSight street-lighting illuminance & retroreflectivity readings');
    missing.push('Authorised historical crash records (not connected in demonstration mode)');

    const requirements = [
      'Confirm physical presence and legibility of speed-limit and warning signage at segment entry.',
      'Verify carriageway width, paved shoulder continuity, and active pedestrian/frontage crossings.',
    ];
    if (s.decision === 'PRIORITY_REVIEW') {
      requirements.unshift(
        'Priority engineering site walk required before speed management or geometric intervention.'
      );
    }
    if (s.recordedPostedLimitKmh === null) {
      requirements.push('Record legal posted speed limit (or confirm absence of regulatory signage).');
    }

    const actions = [
      'Capture georeferenced approach photographs from both travel directions.',
      'Log spot-speed radar or calibrated GNSS traversal samples for independent verification.',
      'Reconcile observed roadside frontage against preliminary screening context.',
    ];

    return { available, missing, requirements, actions };
  }, [selectedSegment]);

  const handleGeneratePacket = () => {
    setReportType('field_verification');
    setReportsTab('studio');
  };

  return (
    <div className="relative h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1160px] space-y-6">
        {/* Clean Editorial Header + Primary Field Verification Packet CTA */}
        <div className="flex flex-col gap-4 border-b border-[#E3A7AF]/65 pb-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-serif text-[26px] font-semibold tracking-tight text-[#452637]">
              Evidence &amp; Verification — {corridor.code}
            </h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#6E4458]">
              Inspect attribute coverage across every highway segment, identify unverified posted
              speed limits, and open any row for a full site-verification checklist.
            </p>
          </div>

          <button
            type="button"
            data-sparkle-variant="reports"
            onClick={handleGeneratePacket}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#B83F59] px-4 py-2.5 text-[12.5px] font-bold text-[#FFFDF9] shadow-[0_8px_18px_rgba(184,63,89,0.2)] transition-all hover:bg-[#9E324A] shrink-0 cursor-pointer"
          >
            <ClipboardCheck className="h-4 w-4" />
            <span>Field Verification Packet</span>
          </button>
        </div>

        {/* Proportionate Segmented Evidence Summary Bar (Replaces 5 KPI Cards + 3 Filler Cards) */}
        <section className="rounded-2xl border border-[#E3A7AF]/75 bg-[#FFFEFD] p-5 shadow-[0_8px_24px_rgba(69,38,55,0.05)] space-y-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-[15.5px] font-semibold text-[#452637]">
              Corridor Evidence Coverage Distribution
            </h2>
            <span className="font-mono text-[12px] font-semibold text-[#6E4458] tabular-nums">
              {breakdown.total} segments · {corridor.lengthKm} km
            </span>
          </div>

          {/* Segmented Horizontal Proportion Bar */}
          <div
            className="flex h-3 w-full overflow-hidden rounded-full bg-[#F4E6E9]"
            role="img"
            aria-label={`Evidence coverage: ${breakdown.strong} strong, ${breakdown.moderate} moderate, ${breakdown.sparse} sparse`}
          >
            {breakdown.strong > 0 && (
              <div
                style={{ width: `${breakdown.strongPct}%` }}
                className="h-full bg-[#0D9488] transition-all duration-300"
                title={`Strong evidence (≥75%): ${breakdown.strong} segments`}
              />
            )}
            {breakdown.moderate > 0 && (
              <div
                style={{ width: `${breakdown.moderatePct}%` }}
                className="h-full bg-[#D97706] transition-all duration-300"
                title={`Moderate evidence (55–74%): ${breakdown.moderate} segments`}
              />
            )}
            {breakdown.sparse > 0 && (
              <div
                style={{ width: `${breakdown.sparsePct}%` }}
                className="h-full bg-[#B83F59] transition-all duration-300"
                title={`Sparse evidence (<55%): ${breakdown.sparse} segments`}
              />
            )}
          </div>

          {/* Quiet Unboxed Proportional Legend & Key Verification Counts */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#6E4458] tabular-nums">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0D9488]" />
                <span>
                  Strong (≥75%): <strong className="font-mono text-[#452637]">{breakdown.strong}</strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" />
                <span>
                  Moderate (55–74%): <strong className="font-mono text-[#452637]">{breakdown.moderate}</strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#B83F59]" />
                <span>
                  Sparse (&lt;55%): <strong className="font-mono text-[#452637]">{breakdown.sparse}</strong>
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
              <span>
                Verify required:{' '}
                <strong className="font-mono text-[#9A5209]">{breakdown.fieldVerifyRequired}</strong>
              </span>
              <span className="text-[#D4A373]">·</span>
              <span>
                Unverified posted limits:{' '}
                <strong className="font-mono text-[#9A5209]">{breakdown.unverifiedPosted}</strong>
              </span>
              <span className="text-[#D4A373]">·</span>
              <span>
                SignAudit &amp; crash logs:{' '}
                <strong className="text-[#6E4458]">
                  {backendLive ? `${taskSummary?.pending ?? liveTasks.length} live tasks` : 'Not connected'}
                </strong>
              </span>
            </div>
          </div>
        </section>

        {/* Live Backend Verification Queue (when connected) */}
        {backendLive && liveTasks.length > 0 && (
          <section className="rounded-2xl border border-[#B83F59]/45 bg-[#FFFEFD] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3A7AF]/55 pb-2.5">
              <div>
                <h3 className="font-serif text-[15px] font-semibold text-[#452637]">
                  Live Priority Verification Queue (
                  {liveTasks.filter((t) => t.status === 'PENDING').length} pending)
                </h3>
                <p className="text-[11.5px] text-[#6E4458]">
                  Value-of-Information queue from connected SpeedTwin backend. Confirming updates
                  segment records and recalculates risk.
                </p>
              </div>
              {taskActionMsg && (
                <span
                  className={`text-[12px] font-semibold ${
                    taskActionMsg.type === 'error' ? 'text-[#B83F59]' : 'text-[#0D9488]'
                  }`}
                >
                  {taskActionMsg.text}
                </span>
              )}
            </div>
            <div className="divide-y divide-[#EFE3E6] max-h-[260px] overflow-y-auto">
              {liveTasks
                .filter((t) => t.status === 'PENDING')
                .slice(0, 12)
                .map((task) => {
                  const firstOpt = task.candidateOptions?.[0];
                  return (
                    <div
                      key={task._id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#B83F59]">
                            {task.segmentCode}
                          </span>
                          <span className="font-semibold text-[#452637]">
                            {task.missingAttribute}
                          </span>
                          <span className="font-mono text-[11px] text-[#9A5209] tabular-nums">
                            VoI {task.verificationPriorityScore}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11.5px] text-[#6E4458] line-clamp-1">
                          {task.reasonForVerification}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {firstOpt && (
                          <button
                            type="button"
                            disabled={busyTaskId === task._id}
                            onClick={() => handleConfirmTask(task, firstOpt.value)}
                            className="rounded-xl border border-[#B83F59]/45 bg-[#FFF2EE] px-3 py-1 text-[11.5px] font-semibold text-[#B83F59] hover:bg-[#FFE4DE] disabled:opacity-50 cursor-pointer"
                          >
                            Confirm: {String(firstOpt.value)}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyTaskId === task._id}
                          onClick={() => handleDismissTask(task)}
                          className="rounded-xl border border-[#E3A7AF]/75 bg-[#FFFBF9] px-3 py-1 text-[11.5px] font-semibold text-[#6E4458] hover:text-[#452637] disabled:opacity-50 cursor-pointer"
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

        {/* Clean Filter & Search Controls */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1 border-b border-[#E3A7AF]/45 pb-1 sm:border-b-0 sm:pb-0">
            {FILTER_OPTIONS.map((opt) => {
              const active = filterMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterMode(opt.id)}
                  className={`rounded-xl px-3 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FFE8E5] text-[#B83F59]'
                      : 'text-[#6E4458] hover:bg-[#FFF9F7] hover:text-[#452637]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A687A]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search segment # or road context…"
              className="w-full rounded-xl border border-[#E3A7AF]/75 bg-[#FFFEFD] pl-8.5 pr-3 py-2 text-[12.5px] text-[#452637] placeholder-[#9A687A] focus:border-[#B83F59] focus:outline-none"
            />
          </div>
        </div>

        {/* Clean Verification Queue Table — Clicking Any Row Opens Separate Evidence Inspection Sheet */}
        <section className="overflow-hidden rounded-2xl border border-[#E3A7AF]/75 bg-[#FFFEFD] shadow-[0_8px_24px_rgba(69,38,55,0.05)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-[#E3A7AF]/65 bg-[#FFF5F2] text-[10.5px] font-bold uppercase tracking-wider text-[#6E4458]">
                  <th className="px-4 py-3">Segment</th>
                  <th className="px-4 py-3">Chainage</th>
                  <th className="px-4 py-3">Road Context</th>
                  <th className="px-4 py-3">Verification Status</th>
                  <th className="px-4 py-3">Evidence</th>
                  <th className="px-4 py-3">Posted Limit</th>
                  <th className="px-4 py-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE3E6]">
                {filteredSegments.map((seg) => {
                  const evState = classifySegmentEvidenceState(seg);
                  const isSelected = selectedSegmentId === seg.id;
                  return (
                    <tr
                      key={seg.id}
                      data-evidence-segment={seg.id}
                      onClick={() => setSelectedSegmentId(seg.id)}
                      className={`transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#FFF0EC]' : 'hover:bg-[#FFF9F7]'
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-[#B83F59] tabular-nums">
                        #{seg.segmentNumber}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#6E4458] tabular-nums whitespace-nowrap">
                        {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                      </td>
                      <td className="px-4 py-3 font-medium text-[#452637]">{seg.roadContext}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-2 text-[12px] font-semibold ${evState.tone}`}>
                          <EvidenceStatusGlyph status={evState.glyph} className="h-4 w-4" />
                          <span>{seg.verificationStatus || evState.label}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#F2E6E9]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${seg.evidenceCompletenessPct}%`,
                                backgroundColor:
                                  seg.evidenceCompletenessPct >= 75
                                    ? '#0D9488'
                                    : seg.evidenceCompletenessPct >= 55
                                      ? '#D97706'
                                      : '#B83F59',
                              }}
                            />
                          </div>
                          <span className="font-mono text-[11.5px] font-semibold text-[#452637] tabular-nums">
                            {seg.evidenceCompletenessPct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {seg.recordedPostedLimitKmh !== null ? (
                          <span className="font-mono font-semibold text-[#452637] tabular-nums">
                            {seg.recordedPostedLimitKmh} km/h
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#9A5209]">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Unverified</span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#B83F59]">
                          <span>Checklist</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {filteredSegments.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#6E4458]">
                      No corridor segments match this verification filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <AppModuleFooter moduleContext="Reports · Evidence & Field Verification" />
      </div>

      {/* SEPARATE SPACIOUS EVIDENCE INSPECTION SHEET */}
      <AnimatePresence>
        {selectedSegment && inspectionDetails && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
            onClick={() => setSelectedSegmentId(null)}
            className="fixed inset-0 z-50 flex justify-end bg-[#452637]/25 backdrop-blur-[2px]"
          >
            <motion.aside
              role="dialog"
              aria-label={`Evidence Inspection Sheet for Segment ${selectedSegment.segmentNumber}`}
              data-evidence-sheet="true"
              initial={reducedMotion ? false : { x: 420 }}
              animate={{ x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { x: 420 }}
              transition={{ duration: reducedMotion ? 0 : 0.24, ease: MOTION_EASE.gentle }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-[460px] flex-col border-l border-[#E3A7AF]/85 bg-[#FFFEFD] shadow-[-16px_0_48px_rgba(69,38,55,0.16)]"
            >
              {/* Inspection Sheet Header */}
              <div className="flex items-start justify-between gap-3 border-b border-[#E3A7AF]/60 bg-[#FFF9F7] px-5 py-4 shrink-0">
                <div>
                  <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#B83F59]">
                    <span>{corridor.code}</span>
                    <span>·</span>
                    <span>Segment #{selectedSegment.segmentNumber}</span>
                  </div>
                  <h2 className="mt-0.5 font-serif text-[19px] font-semibold text-[#452637]">
                    {selectedSegment.roadContext}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] text-[#6E4458] tabular-nums">
                    <span>
                      KM {selectedSegment.startKm.toFixed(2)}–{selectedSegment.endKm.toFixed(2)}
                    </span>
                    <span>·</span>
                    <span>Evidence {selectedSegment.evidenceCompletenessPct}%</span>
                    {Array.isArray(selectedSegment.gpsMid) && (
                      <>
                        <span>·</span>
                        <span>
                          {selectedSegment.gpsMid[1].toFixed(4)}°N,{' '}
                          {selectedSegment.gpsMid[0].toFixed(4)}°E
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSegmentId(null)}
                  aria-label="Close inspection sheet"
                  className="rounded-lg p-1.5 text-[#6E4458] hover:bg-[#FFE8E5] hover:text-[#452637] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Illustrated Inspection Checklist */}
              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 text-[12.5px]">
                {/* Available Evidence */}
                <section className="space-y-2">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#0D9488]">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Available Evidence</span>
                  </div>
                  <ul className="space-y-1.5 rounded-xl border border-[#E3A7AF]/55 bg-[#FFFBF9] p-3.5 text-[#452637]">
                    {inspectionDetails.available.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0D9488]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                {/* Missing Evidence */}
                <section className="space-y-2">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#9A5209]">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Missing Evidence</span>
                  </div>
                  <ul className="space-y-1.5 rounded-xl border border-[#E5C596]/70 bg-[#FFF9EC] p-3.5 text-[#5C3A4C]">
                    {inspectionDetails.missing.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D97706]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                {/* Verification Requirements */}
                <section className="space-y-2">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#B83F59]">
                    <ClipboardCheck className="h-4 w-4" />
                    <span>Verification Requirements</span>
                  </div>
                  <ul className="space-y-2 text-[#452637]">
                    {inspectionDetails.requirements.map((req) => (
                      <li
                        key={req}
                        className="flex items-start gap-2.5 rounded-xl border border-[#E3A7AF]/45 bg-[#FFFEFD] px-3 py-2"
                      >
                        <span className="mt-0.5 h-4 w-4 shrink-0 rounded border border-[#D4A373] bg-[#FFF9F7]" />
                        <span>{req}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                {/* Existing Field Observations (Honest Empty State) */}
                <section className="space-y-2">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#6E4458]">
                    <EyeOff className="h-4 w-4" />
                    <span>Existing Field Observations</span>
                  </div>
                  <div className="rounded-xl border border-dashed border-[#DFC4CA] bg-[#FFFBF9] px-3.5 py-3 text-[12px] leading-relaxed text-[#6E4458]">
                    No verified on-site field observations are recorded for Segment #
                    {selectedSegment.segmentNumber} in demonstration mode. Sign-offs remain locked
                    until authorised field surveys are uploaded.
                  </div>
                </section>

                {/* Data Sources & Recommended Actions */}
                <section className="space-y-2 border-t border-[#E3A7AF]/45 pt-4">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#6E4458]">
                    <Compass className="h-4 w-4" />
                    <span>Data Sources &amp; Recommended Inspection Actions</span>
                  </div>
                  <div className="text-[11.5px] text-[#7A5365]">
                    Sources: OpenStreetMap highway centerline (WGS-84) · Preliminary SpeedTwin
                    corridor screening dataset · Risk classification:{' '}
                    <strong className="text-[#452637]">
                      {DECISION_META[selectedSegment.decision]?.label || selectedSegment.decision}
                    </strong>
                    .
                  </div>
                  <ol className="list-decimal space-y-1 pl-4 text-[12px] text-[#452637]">
                    {inspectionDetails.actions.map((act) => (
                      <li key={act}>{act}</li>
                    ))}
                  </ol>
                </section>
              </div>

              {/* Action Footer */}
              <div className="flex items-center gap-2.5 border-t border-[#E3A7AF]/60 bg-[#FFF9F7] px-5 py-3.5 shrink-0">
                <button
                  type="button"
                  data-sparkle-variant="highway"
                  onClick={() => {
                    const id = selectedSegment.id;
                    setSelectedSegmentId(null);
                    openCorridorInOverview(corridor.id, id);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#B83F59] px-4 py-2.5 text-[12.5px] font-bold text-[#FFFDF9] hover:bg-[#9E324A] cursor-pointer"
                >
                  <MapPin className="h-4 w-4" />
                  <span>Locate on Map</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSegmentId(null);
                    handleGeneratePacket();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E3A7AF]/80 bg-[#FFFEFD] px-3.5 py-2.5 text-[12px] font-semibold text-[#452637] hover:border-[#B83F59]/60 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-[#B83F59]" />
                  <span>Packet</span>
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
