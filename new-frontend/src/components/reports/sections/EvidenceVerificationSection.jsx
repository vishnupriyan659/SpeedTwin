import React, { useMemo, useState } from 'react';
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
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-[#393A3D] pb-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#C2F75B]">
              Evidence Completeness &amp; Field Verification
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F3]">
              Verification Readiness — {corridor.code}
            </h2>
            <p className="mt-1 text-xs text-[#B8BBC0]">
              Review available screening attributes, unverified posted speed limits, and missing
              field surveys before relying on corridor outputs for engineering design or enforcement.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerateChecklist}
            className="st-interactive st-focus-ring inline-flex items-center justify-center gap-2 rounded-xl bg-[#C2F75B] px-4 py-2.5 font-display text-xs font-extrabold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] shrink-0 cursor-pointer"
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
            className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-3.5"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#C2F75B]">
              Preliminary Screening
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#F5F5F3] tabular-nums">
              <AnimatedNumber value={metrics.total} duration={560} animateOnMount />
            </div>
            <div className="text-[10.5px] text-[#A1A5AC]">Corridor segments screened</div>
          </motion.div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.34, delay: 0.04, ease: MOTION_EASE.gentle }}
            className="rounded-2xl border border-[#FFB547]/40 bg-[#2E281C] p-3.5"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFB547]">
              Field Verification Req.
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#FFE2B3] tabular-nums">
              <AnimatedNumber value={metrics.fieldVerifyCount} duration={560} animateOnMount />
            </div>
            <div className="text-[10.5px] text-[#FFD085]">
              {metrics.unverifiedPostedCount} missing posted limits
            </div>
          </motion.div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.34, delay: 0.08, ease: MOTION_EASE.gentle }}
            className="rounded-2xl border border-[#32D296]/40 bg-[#1C2D27] p-3.5"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#32D296]">
              Recorded Posted Limit
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#F5F5F3] tabular-nums">
              <AnimatedNumber value={metrics.verifiedPostedCount} duration={560} animateOnMount />
            </div>
            <div className="text-[10.5px] text-[#B8BBC0]">Preview screening attribute</div>
          </motion.div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.34, delay: 0.12, ease: MOTION_EASE.gentle }}
            className="rounded-2xl border border-[#484A4E] bg-[#2B2C2F] p-3.5"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#98A2B3]">
              Unassessed / Sparse
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-[#F5F5F3] tabular-nums">
              <AnimatedNumber value={metrics.unassessedCount} duration={560} animateOnMount />
            </div>
            <div className="text-[10.5px] text-[#A1A5AC]">Insufficient attributes</div>
          </motion.div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.34, delay: 0.16, ease: MOTION_EASE.gentle }}
            className="rounded-2xl border border-[#393A3D] bg-[#232426] p-3.5 col-span-2 lg:col-span-1"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A5AC]">
              Field Audit Surveys
            </div>
            <div className="mt-1 text-sm font-bold text-[#FFE2B3]">Unavailable</div>
            <div className="text-[10.5px] text-[#A1A5AC]">Signage, markings &amp; crash logs</div>
          </motion.div>
        </div>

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
              className="st-interactive-card rounded-2xl border border-[#393A3D] bg-[#2B2C2F] p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#F5F5F3]">{card.title}</span>
                {card.tone === 'available' ? (
                  <CheckCircle2 className="h-4 w-4 text-[#32D296] shrink-0" />
                ) : card.tone === 'unavailable' ? (
                  <FileWarning className="h-4 w-4 text-[#FFB547] shrink-0" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-[#98A2B3] shrink-0" />
                )}
              </div>
              <div
                className={`text-[11px] font-semibold ${
                  card.tone === 'available' ? 'text-[#32D296]' : 'text-[#FFE2B3]'
                }`}
              >
                {card.status}
              </div>
              <p className="text-[11px] leading-relaxed text-[#B8BBC0]">{card.detail}</p>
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
                    ? 'border-[#C2F75B]/50 bg-[#303925] text-[#C2F75B]'
                    : 'border-[#393A3D] bg-[#232426] text-[#B8BBC0] hover:border-[#484A4E] hover:text-[#F5F5F3]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#797D84]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search segment # or context..."
              className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] pl-8 pr-3 py-1.5 text-xs text-[#F5F5F3] placeholder-[#797D84] focus:border-[#C2F75B] focus:outline-none"
            />
          </div>
        </div>

        {/* Segment Evidence Register Table */}
        <div className="rounded-2xl border border-[#393A3D] bg-[#2B2C2F] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#393A3D] bg-[#232426] text-[10.5px] uppercase tracking-wider text-[#A1A5AC]">
                  <th className="px-4 py-2.5">Segment</th>
                  <th className="px-4 py-2.5">Chainage</th>
                  <th className="px-4 py-2.5">Context</th>
                  <th className="px-4 py-2.5">Posted Speed Limit</th>
                  <th className="px-4 py-2.5">Evidence Score</th>
                  <th className="px-4 py-2.5">Verification Status</th>
                  <th className="px-4 py-2.5 text-right">Map Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#393A3D]">
                {filteredSegments.map((seg) => {
                  const needsVerify =
                    seg.decision === 'VERIFY_FIRST' ||
                    seg.recordedPostedLimitKmh === null ||
                    seg.evidenceCompletenessPct < 65;
                  return (
                    <tr key={seg.id} className="hover:bg-[#323336]">
                      <td className="px-4 py-2.5 font-mono font-bold text-[#C2F75B]">
                        #{seg.segmentNumber}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#B8BBC0]">
                        {seg.startKm.toFixed(2)}–{seg.endKm.toFixed(2)} km
                      </td>
                      <td className="px-4 py-2.5 text-[#E3E4E5]">{seg.roadContext}</td>
                      <td className="px-4 py-2.5">
                        {seg.recordedPostedLimitKmh !== null ? (
                          <span className="font-mono font-semibold text-[#32D296]">
                            {seg.recordedPostedLimitKmh} km/h
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-[#FFB547]/40 bg-[#2E281C] px-1.5 py-0.5 text-[10px] font-semibold text-[#FFE2B3]">
                            <AlertTriangle className="h-3 w-3" />
                            Unverified
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 rounded-full bg-[#393A3D] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${seg.evidenceCompletenessPct}%`,
                                backgroundColor:
                                  seg.evidenceCompletenessPct >= 75
                                    ? '#32D296'
                                    : seg.evidenceCompletenessPct >= 55
                                      ? '#FFB547'
                                      : '#FF5267',
                              }}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-[#E3E4E5]">
                            {seg.evidenceCompletenessPct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                            needsVerify ? 'text-[#FFE2B3]' : 'text-[#32D296]'
                          }`}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: DECISION_META[seg.decision]?.color || '#98A2B3',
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
                          className="st-interactive st-focus-ring inline-flex items-center gap-1 rounded-lg border border-[#484A4E] bg-[#232426] px-2.5 py-1 text-[11px] font-semibold text-[#E3E4E5] hover:border-[#C2F75B]/50 hover:text-[#C2F75B] cursor-pointer"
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
                    <td colSpan={7} className="px-4 py-8 text-center text-[#A1A5AC]">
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
