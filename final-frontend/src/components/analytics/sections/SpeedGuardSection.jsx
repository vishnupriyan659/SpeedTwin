import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Lock, Plus, ShieldAlert, X } from 'lucide-react';
import DataProvenanceBadge from '../../DataProvenanceBadge.jsx';
import { buildPreviewSpeedGuardData } from '../../../services/previewFixtures.js';
import {
  isBackendConfigured,
  isValidMongoObjectId,
  speedtwinApi,
} from '../../../services/speedtwinApiClient.js';
import { MOTION_EASE } from '../../../motion/motionTokens.js';
import { useReducedMotionPref } from '../../MotionPrimitives.jsx';
import { useAnalyticsStudio } from '../AnalyticsContext.jsx';
import { VirtualCheckpointRoadTrack } from '../AnalyticsGraphics.jsx';
import {
  CloseInstrumentButton,
  CompareLanesButton,
  HangingDetailTab,
  LocateMapButton,
} from '../AnalyticsControls.jsx';

/**
 * Stateful Detail Sheet: Aggregated Compliance Heatmap & Withheld Privacy Windows
 */
function SpeedGuardHeatmapSheet({ cells, initialRanges }) {
  const [timeBandFilter, setTimeBandFilter] = useState('ALL');
  const [segmentFilter, setSegmentFilter] = useState('ALL');

  const filtered = useMemo(() => {
    return cells.filter((c) => {
      if (timeBandFilter !== 'ALL' && c.timeBand !== timeBandFilter) return false;
      if (segmentFilter !== 'ALL' && c.segmentRange !== segmentFilter) return false;
      return true;
    });
  }, [cells, timeBandFilter, segmentFilter]);

  const sufficient = filtered.filter(
    (c) => c.observationCount >= c.minRequired && c.compliancePct !== null
  );
  const suppressed = filtered.filter(
    (c) => !(c.observationCount >= c.minRequired && c.compliancePct !== null)
  );

  return (
    <div className="space-y-4 tabular-nums">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E3A7AF]/50 pb-3">
        <select
          aria-label="Filter heatmap by time band"
          value={timeBandFilter}
          onChange={(e) => setTimeBandFilter(e.target.value)}
          className="st-focus-ring rounded-[8px] border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-1.5 text-[12px] text-[#452637] cursor-pointer"
        >
          <option value="ALL">All Time Bands</option>
          {Array.from(new Set(cells.map((c) => c.timeBand).filter(Boolean))).map((tb) => (
            <option key={tb} value={tb}>
              {tb}
            </option>
          ))}
          <option value="10:00–16:00">10:00–16:00 (Midday)</option>
          <option value="16:00–20:00">16:00–20:00 (Evening Peak)</option>
          <option value="20:00–06:00">20:00–06:00 (Night)</option>
        </select>

        <select
          aria-label="Filter heatmap by road stretch"
          value={segmentFilter}
          onChange={(e) => setSegmentFilter(e.target.value)}
          className="st-focus-ring rounded-[8px] border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-1.5 text-[12px] text-[#452637] cursor-pointer"
        >
          <option value="ALL">All Road Stretches</option>
          {initialRanges.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      {sufficient.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#0E7A56]">
            Published Compliance Windows ({sufficient.length})
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {sufficient.map((cell) => (
              <div
                key={cell.id}
                className="rounded-[10px] border border-[#A7F3D0] bg-[#ECFDF5]/60 p-3"
              >
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-mono font-semibold text-[#452637]">{cell.segmentRange}</span>
                  <span className="text-[#6E4458]">{cell.timeBand}</span>
                </div>
                <div className="mt-1 font-mono text-[20px] font-semibold text-[#0E7A56]">
                  {cell.compliancePct}%
                </div>
                <div className="text-[11.5px] text-[#6E4458]">
                  {cell.observationCount} independent observations
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {suppressed.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#B45309]">
            Withheld Below k-Anonymity Gate ({suppressed.length})
          </div>
          <p className="text-[12.5px] text-[#6E4458]">
            Windows below the minimum independent journey threshold remain hidden to protect driver
            privacy and avoid small-sample bias.
          </p>
          <div className="divide-y divide-[#E3A7AF]/45 border-t border-[#E3A7AF]/45">
            {suppressed.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 py-2.5 text-[12.5px]">
                <div>
                  <span className="font-mono font-semibold text-[#452637]">{c.segmentRange}</span>
                  <span className="ml-2 text-[#6E4458]">{c.timeBand}</span>
                </div>
                <span className="font-mono font-semibold text-[#B45309]">
                  {c.observationCount} / {c.minRequired} obs.
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Stateful Detail Sheet: Patrol Resource Planning & Live Backend Optimiser
 */
function SpeedGuardPatrolSheet({
  corridorId,
  corridorCode,
  patrolPlans,
  backendLive,
  liveSgAnalytics,
}) {
  const [comparePatrols, setComparePatrols] = useState(true);
  const [optimising, setOptimising] = useState(false);
  const [patrolError, setPatrolError] = useState(null);
  const [livePlan, setLivePlan] = useState(null);

  const handleOptimise = async () => {
    if (!backendLive || !isValidMongoObjectId(corridorId)) return;
    setOptimising(true);
    setPatrolError(null);
    const res = await speedtwinApi.speedGuard.optimiseEnforcement({
      corridorId,
      patrolUnits: 3,
    });
    setOptimising(false);
    if (!res.ok) {
      setPatrolError(res.error || 'Patrol optimisation failed (sign in as Engineer if required).');
      return;
    }
    setLivePlan(res.data?.plan || res.data?.enforcementPlan || res.data);
  };

  const shownPlans = comparePatrols ? patrolPlans : patrolPlans.slice(0, 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3A7AF]/50 pb-3">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-[#0284C7]">
          Advisory Deployment · Not Live Telemetry
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {backendLive && isValidMongoObjectId(corridorId) && (
            <button
              type="button"
              disabled={optimising}
              onClick={handleOptimise}
              className="st-focus-ring rounded-[8px] border border-[#B83F59]/50 bg-[#FFF5F2] px-2.5 py-1 text-[12px] font-semibold text-[#B83F59] hover:bg-[#FFE5E5] disabled:opacity-50 cursor-pointer"
            >
              {optimising ? 'Optimising…' : 'Run Backend Optimiser'}
            </button>
          )}
          <CompareLanesButton
            compact
            active={comparePatrols}
            label={comparePatrols ? 'Plan A vs B' : 'Compare Plans'}
            onClick={() => setComparePatrols((v) => !v)}
          />
        </div>
      </div>

      {liveSgAnalytics && (
        <div className="border-b border-[#E3A7AF]/45 pb-3 text-[12.5px] text-[#452637] tabular-nums">
          <strong className="text-[#0284C7]">Backend Telemetry:</strong>{' '}
          {liveSgAnalytics.totalValidObservations ?? liveSgAnalytics.validObservationsCount ?? 0}{' '}
          valid observations · {liveSgAnalytics.independentJourneysCount ?? 0} independent journeys ·{' '}
          <span className="font-mono">{liveSgAnalytics.status || 'CONNECTED'}</span>
        </div>
      )}

      {patrolError && <p className="text-[12.5px] font-medium text-[#D12E47]">{patrolError}</p>}

      {livePlan && (
        <div className="rounded-[12px] border border-[#B83F59]/50 bg-[#FFF5F2] p-3.5 space-y-1 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-editorial text-[16px] font-semibold text-[#B83F59]">
              Backend Optimised Plan ({livePlan.planCode || 'Optimised'})
            </span>
            <span className="font-mono text-[12px] text-[#6E4458] tabular-nums">
              {livePlan.patrolUnits ?? livePlan.selectedZones?.length ?? 3} Units
            </span>
          </div>
          <div className="text-[#452637]">
            Allocated:{' '}
            {(livePlan.allocations || livePlan.selectedZones || [])
              .slice(0, 6)
              .map((z) => z.segmentCode || z.zoneCode || z.name)
              .join(' · ') || `${corridorCode} corridor coverage`}
          </div>
        </div>
      )}

      <div className="divide-y divide-[#E3A7AF]/45">
        {shownPlans.map((plan) => (
          <div key={plan.id} className="py-3.5 first:pt-0 space-y-1.5 text-[13px]">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="font-editorial text-[17px] font-semibold text-[#452637]">{plan.name}</h4>
              <span className="font-mono text-[12px] font-semibold text-[#0284C7] tabular-nums">
                {plan.patrolUnits} Units
              </span>
            </div>
            <div className="text-[#6E4458]">
              <strong className="text-[#452637]">Window:</strong> {plan.focusWindow}
            </div>
            <div className="text-[#6E4458]">
              <strong className="text-[#452637]">Priority zones:</strong>{' '}
              {plan.priorityZones.join(' · ')}
            </div>
            <div className="text-[#6E4458]">
              <strong className="text-[#B83F59]">Field method:</strong> {plan.enforcementMode}
            </div>
            <p className="text-[12px] text-[#8F6074]">{plan.coverageNote}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function SpeedGuardSection({ analytics }) {
  const reducedMotion = useReducedMotionPref();
  const { speedGuard, corridor, segments } = analytics;
  const { locateOnMap, openDetailPanel, detailPanel } = useAnalyticsStudio();
  const {
    minRequiredJourneys,
    independentJourneyCount,
    sufficientCoverage,
    participatingSampleDisclosure,
    observedSummary,
  } = speedGuard;

  const backendLive = isBackendConfigured();
  const coverageRatio = Math.min(
    100,
    Math.round((independentJourneyCount / Math.max(1, minRequiredJourneys)) * 100)
  );

  const initialData = useMemo(
    () => buildPreviewSpeedGuardData(corridor.id, corridor.code),
    [corridor.id, corridor.code]
  );

  const [checkpointsByCorridor, setCheckpointsByCorridor] = useState({});
  const [liveHeatmapCells, setLiveHeatmapCells] = useState(null);
  const [liveSgAnalytics, setLiveSgAnalytics] = useState(null);
  const [activeCheckpointIdx, setActiveCheckpointIdx] = useState(0);

  const [showCpForm, setShowCpForm] = useState(false);
  const [cpName, setCpName] = useState('');
  const [cpStartKm, setCpStartKm] = useState('2.0');
  const [cpEndKm, setCpEndKm] = useState('4.5');
  const [cpPostedLimit, setCpPostedLimit] = useState('');
  const [cpStatusMsg, setCpStatusMsg] = useState(null);

  useEffect(() => {
    setActiveCheckpointIdx(0);
  }, [corridor.id]);

  useEffect(() => {
    if (!backendLive || !isValidMongoObjectId(corridor.id)) return undefined;
    let active = true;
    Promise.all([
      speedtwinApi.speedGuard.checkpoints(corridor.id),
      speedtwinApi.speedGuard.heatmap(corridor.id),
      speedtwinApi.speedGuard.analytics(corridor.id),
    ]).then(([cpRes, hmRes, anRes]) => {
      if (!active) return;
      if (anRes.ok && anRes.data) {
        setLiveSgAnalytics(anRes.data.analytics || anRes.data);
      }
      if (cpRes.ok) {
        const mappedCps = (cpRes.data?.checkpoints || []).map((c) => ({
          id: String(c._id),
          corridorId: String(c.corridorId),
          name: c.name || c.checkpointCode,
          startKm: Number(c.startChainageKm || 0),
          endKm: Number(c.endChainageKm || (c.sectionDistanceMetres || 0) / 1000),
          sectionLengthKm: Number(((c.sectionDistanceMetres || 0) / 1000).toFixed(2)),
          verifiedPostedLimitKmh: c.applicableVerifiedSpeedLimitKmh ?? null,
          validCrossingsCount: c.validTraversalCount ?? 0,
          rejectedCrossingsCount: 0,
          minSampleRequired: 3,
          avgSectionSpeedKmh: null,
          compliancePct: null,
          status: (c.validTraversalCount ?? 0) >= 3 ? 'ACTIVE' : 'INSUFFICIENT_SAMPLE',
          provenance: 'CONNECTED_BACKEND',
        }));
        setCheckpointsByCorridor((prev) => ({ ...prev, [corridor.id]: mappedCps }));
      }
      if (hmRes.ok && Array.isArray(hmRes.data?.heatmap?.cells)) {
        const cells = hmRes.data.heatmap.cells;
        const bands = [];
        for (let i = 0; i < cells.length; i += 10) {
          const slice = cells.slice(i, i + 10);
          const totalJourneys = slice.reduce((a, c) => a + (c.independentJourneyCount || 0), 0);
          const unSuppressed = slice.filter((c) => !c.suppressedForPrivacyAndSampleSize);
          bands.push({
            id: `live-hm-${i}`,
            segmentRange: `Seg ${i + 1}–${Math.min(cells.length, i + 10)}`,
            timeBand: 'All hours (k ≥ 3)',
            observationCount: totalJourneys,
            minRequired: hmRes.data.heatmap.minimumAggregationThresholdJourneys || 3,
            status: unSuppressed.length > 0 ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
            compliancePct:
              unSuppressed.length > 0
                ? Math.round(
                    100 -
                      unSuppressed.reduce((a, c) => a + (c.exceedanceRatePct || 0), 0) /
                        unSuppressed.length
                  )
                : null,
          });
        }
        setLiveHeatmapCells(bands);
      }
    });
    return () => {
      active = false;
    };
  }, [backendLive, corridor.id]);

  const checkpoints =
    checkpointsByCorridor[corridor.id] || (backendLive ? [] : initialData.checkpoints);
  const activeHeatmapCells = backendLive ? liveHeatmapCells || [] : initialData.heatmapCells;
  const activeCp = checkpoints[activeCheckpointIdx] || checkpoints[0] || null;

  const handleLocateCheckpoint = (cp) => {
    if (!cp) return;
    const matched = (segments || []).filter(
      (s) => s.endKm >= Number(cp.startKm) && s.startKm <= Number(cp.endKm)
    );
    const ids = matched.length > 0 ? matched.map((s) => s.id) : segments?.[0] ? [segments[0].id] : [];
    locateOnMap({
      segmentIds: ids,
      visualMode: 'exceedance',
      title: cp.name,
      contextNote: `Km ${Number(cp.startKm).toFixed(1)} → Km ${Number(cp.endKm).toFixed(1)} (${cp.sectionLengthKm} km · ${ids.length} segments)`,
    });
  };

  const handleCreateCheckpoint = async (e) => {
    e.preventDefault();
    const startKm = Number(cpStartKm);
    const endKm = Number(cpEndKm);
    if (!cpName.trim() || !Number.isFinite(startKm) || !Number.isFinite(endKm) || endKm <= startKm) {
      setCpStatusMsg({
        type: 'error',
        text: 'Enter a checkpoint name and valid start/end chainage (endKm > startKm).',
      });
      return;
    }

    const segs = analytics.segments || [];
    const entrySeg = segs.find((s) => s.startKm >= startKm) || segs[0];
    const exitSeg =
      [...segs].reverse().find((s) => s.endKm <= endKm) ||
      segs[Math.min(segs.length - 1, (entrySeg?.segmentNumber || 1) + 4)];

    const payload = {
      corridorId: corridor.id,
      name: cpName.trim(),
      entrySegmentCode: entrySeg?.segmentCode,
      exitSegmentCode:
        exitSeg?.segmentCode !== entrySeg?.segmentCode
          ? exitSeg?.segmentCode
          : segs[Math.min(segs.length - 1, 3)]?.segmentCode,
      startKm,
      endKm,
      sectionLengthKm: Number((endKm - startKm).toFixed(2)),
      verifiedLimitOverrideKmh: cpPostedLimit ? Number(cpPostedLimit) : null,
      verifiedPostedLimitKmh: cpPostedLimit ? Number(cpPostedLimit) : null,
    };

    if (backendLive) {
      const res = await speedtwinApi.speedGuard.createCheckpoint(payload);
      if (!res.ok) {
        setCpStatusMsg({
          type: 'error',
          text:
            res.error ||
            'Failed to create checkpoint on backend (sign in as Engineer/Police if required).',
        });
        return;
      }
      const c = res.data?.checkpoint || {};
      const created = {
        ...payload,
        id: String(c._id || `cp-live-${Date.now()}`),
        sectionLengthKm: Number(
          ((c.sectionDistanceMetres || (endKm - startKm) * 1000) / 1000).toFixed(2)
        ),
        validCrossingsCount: 0,
        rejectedCrossingsCount: 0,
        minSampleRequired: 3,
        avgSectionSpeedKmh: null,
        compliancePct: null,
        status: 'INSUFFICIENT_SAMPLE',
        provenance: 'CONNECTED_BACKEND',
      };
      setCheckpointsByCorridor((prev) => ({
        ...prev,
        [corridor.id]: [created, ...(prev[corridor.id] || [])],
      }));
      setActiveCheckpointIdx(0);
      setCpStatusMsg({
        type: 'ok',
        text: `Virtual checkpoint "${created.name}" persisted (${c.checkpointCode || created.id}).`,
      });
    } else {
      const previewCp = {
        ...payload,
        id: `cp-preview-${Date.now()}`,
        validCrossingsCount: 0,
        rejectedCrossingsCount: 0,
        minSampleRequired: 3,
        avgSectionSpeedKmh: null,
        compliancePct: null,
        status: 'INSUFFICIENT_SAMPLE',
        provenance: 'UI_PREVIEW_DEMO',
      };
      setCheckpointsByCorridor((prev) => ({
        ...prev,
        [corridor.id]: [previewCp, ...(prev[corridor.id] || initialData.checkpoints)],
      }));
      setActiveCheckpointIdx(0);
      setCpStatusMsg({
        type: 'info',
        text: 'Virtual checkpoint drafted locally. Live crossings require connected backend.',
      });
    }

    setCpName('');
    setCpPostedLimit('');
    setShowCpForm(false);
  };

  const openAllCheckpointsSheet = () => {
    openDetailPanel({
      id: `speedguard-checkpoints-${corridor.id}`,
      eyebrow: `SpeedGuard · ${corridor.code}`,
      title: 'All Virtual Checkpoint Pairs',
      subtitle: `${checkpoints.length} paired entry/exit gates on ${corridor.code}`,
      tone: 'rose',
      content: (
        <div className="divide-y divide-[#E3A7AF]/45 tabular-nums">
          {checkpoints.map((cp, idx) => (
            <div key={cp.id} className="py-3.5 first:pt-0 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <button
                    type="button"
                    onClick={() => setActiveCheckpointIdx(idx)}
                    className="font-editorial text-[16.5px] font-semibold text-[#452637] hover:text-[#B83F59] text-left cursor-pointer"
                  >
                    {cp.name}
                  </button>
                  <div className="font-mono text-[12px] text-[#8F6074]">
                    Km {Number(cp.startKm).toFixed(1)} → Km {Number(cp.endKm).toFixed(1)} ({cp.sectionLengthKm} km)
                  </div>
                </div>
                <LocateMapButton compact label="Locate" onClick={() => handleLocateCheckpoint(cp)} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-[#6E4458]">
                <span>
                  Crossings:{' '}
                  <strong className="font-mono text-[#452637]">
                    {cp.validCrossingsCount}/{cp.minSampleRequired}
                  </strong>
                </span>
                <span>
                  Noise rejected:{' '}
                  <strong className="font-mono text-[#452637]">{cp.rejectedCrossingsCount}</strong>
                </span>
                <span>
                  Posted:{' '}
                  <strong className="font-mono text-[#452637]">
                    {cp.verifiedPostedLimitKmh ? `${cp.verifiedPostedLimitKmh} km/h` : 'Unverified'}
                  </strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      ),
    });
  };

  const openHeatmapSheet = () => {
    openDetailPanel({
      id: `speedguard-heatmap-${corridor.id}`,
      eyebrow: `SpeedGuard · Privacy Gate`,
      title: 'Compliance Heatmap & Withheld Windows',
      subtitle: `${activeHeatmapCells.length} monitored stretch-time windows on ${corridor.code}`,
      tone: 'amber',
      wide: true,
      content: (
        <SpeedGuardHeatmapSheet
          cells={activeHeatmapCells}
          initialRanges={Array.from(
            new Set(initialData.heatmapCells.map((c) => c.segmentRange).filter(Boolean))
          )}
        />
      ),
    });
  };

  const openPatrolSheet = () => {
    openDetailPanel({
      id: `speedguard-patrol-${corridor.id}`,
      eyebrow: `SpeedGuard · Field Presence`,
      title: 'Patrol Resource Planning & Comparison',
      subtitle: `Visible safety presence plans for ${corridor.code}`,
      tone: 'rose',
      wide: true,
      content: (
        <SpeedGuardPatrolSheet
          corridorId={corridor.id}
          corridorCode={corridor.code}
          patrolPlans={initialData.patrolPlans}
          backendLive={backendLive}
          liveSgAnalytics={liveSgAnalytics}
        />
      ),
    });
  };

  return (
    <div className="space-y-8">
      {/* 1. Unboxed Top Bar: Title, Checkpoint Pair Tabs & Create Action */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-[#B83F59]">
                SpeedGuard · Average-Speed Section Gates
              </span>
              <DataProvenanceBadge
                state={backendLive ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                compact
              />
            </div>
            <h2 className="font-editorial text-[24px] sm:text-[27px] font-semibold text-[#452637] leading-tight">
              Virtual Checkpoint Journey · {corridor.code}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowCpForm((v) => !v)}
            className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-[9px] bg-[#B83F59] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#FFFDFB] hover:bg-[#9E324A] cursor-pointer"
          >
            {showCpForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{showCpForm ? 'Close Form' : 'Create Checkpoint'}</span>
          </button>
        </div>

        {/* Clean Underline Checkpoint Switcher */}
        {checkpoints.length > 1 && (
          <div className="flex flex-wrap items-center gap-5 border-b border-[#E3A7AF]/55 pb-2.5">
            {checkpoints.map((cp, idx) => {
              const active = idx === activeCheckpointIdx;
              return (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => setActiveCheckpointIdx(idx)}
                  className={`relative pb-2 text-[13.5px] font-semibold transition-colors cursor-pointer ${
                    active ? 'text-[#B83F59]' : 'text-[#6E4458] hover:text-[#452637]'
                  }`}
                >
                  <span>{cp.name}</span>
                  <span className="ml-1.5 font-mono text-[11px] font-normal text-[#8F6074] tabular-nums">
                    ({cp.sectionLengthKm} km)
                  </span>
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[11px] h-[2.5px] rounded-full bg-[#B83F59]" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {cpStatusMsg && (
          <p
            className={`text-[13px] font-medium ${
              cpStatusMsg.type === 'error' ? 'text-[#D12E47]' : 'text-[#0E7A56]'
            }`}
          >
            {cpStatusMsg.text}
          </p>
        )}

        <AnimatePresence>
          {showCpForm && (
            <motion.form
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: MOTION_EASE.gentle }}
              onSubmit={handleCreateCheckpoint}
              className="rounded-[16px] border border-[#B83F59]/50 bg-[#FFFDFB] p-5 space-y-4 shadow-[0_12px_28px_rgba(69,38,55,0.08)]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#E3A7AF]/50 pb-2.5">
                <h3 className="font-editorial text-[18px] font-semibold text-[#452637]">
                  Register Virtual Checkpoint Pair
                </h3>
                <CloseInstrumentButton
                  ariaLabel="Close checkpoint form"
                  onClick={() => setShowCpForm(false)}
                />
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-[12px] font-semibold text-[#452637] mb-1">
                    Checkpoint Pair Name
                  </label>
                  <input
                    type="text"
                    required
                    value={cpName}
                    onChange={(e) => setCpName(e.target.value)}
                    placeholder="e.g., Gate E → Gate F (Market Stretch)"
                    className="st-focus-ring w-full rounded-[9px] border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 text-[13.5px] text-[#452637] placeholder-[#9A687A]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#452637] mb-1">
                    Entry – Exit Chainage (km)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.1"
                      value={cpStartKm}
                      onChange={(e) => setCpStartKm(e.target.value)}
                      className="st-focus-ring w-1/2 rounded-[9px] border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-2 font-mono text-[13.5px] text-[#452637] tabular-nums"
                    />
                    <input
                      type="number"
                      step="0.1"
                      value={cpEndKm}
                      onChange={(e) => setCpEndKm(e.target.value)}
                      className="st-focus-ring w-1/2 rounded-[9px] border border-[#E3A7AF] bg-[#FFF9F6] px-2.5 py-2 font-mono text-[13.5px] text-[#452637] tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#452637] mb-1">
                    Verified Limit (optional)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={100}
                    value={cpPostedLimit}
                    onChange={(e) => setCpPostedLimit(e.target.value)}
                    placeholder="Unverified if blank"
                    className="st-focus-ring w-full rounded-[9px] border border-[#E3A7AF] bg-[#FFF9F6] px-3 py-2 font-mono text-[13.5px] text-[#452637] placeholder-[#9A687A] tabular-nums"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCpForm(false)}
                  className="rounded-[9px] border border-[#E3A7AF] bg-[#FFFDFB] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#6E4458] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-[9px] bg-[#B83F59] px-4 py-1.5 text-[12.5px] font-semibold text-[#FFFDFB] hover:bg-[#9E324A] cursor-pointer"
                >
                  Register Checkpoint
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </section>

      {/* 2. Dominant Centerpiece: Full-Width Interactive Checkpoint Journey Track */}
      {activeCp ? (
        <section aria-label="Interactive checkpoint journey stage">
          <VirtualCheckpointRoadTrack
            key={activeCp.id}
            name={activeCp.name}
            startKm={activeCp.startKm}
            endKm={activeCp.endKm}
            sectionLengthKm={activeCp.sectionLengthKm}
            validCount={activeCp.validCrossingsCount}
            minRequired={activeCp.minSampleRequired}
            avgSectionSpeedKmh={activeCp.avgSectionSpeedKmh}
            verifiedPostedLimitKmh={activeCp.verifiedPostedLimitKmh}
            onLocate={() => handleLocateCheckpoint(activeCp)}
          />
        </section>
      ) : (
        <p className="py-6 text-[14px] text-[#6E4458]">
          No virtual checkpoints registered for {corridor.code} yet. Create a paired entry/exit gate
          above.
        </p>
      )}

      {/* 3. Unboxed Coverage & Privacy Gate Scale */}
      <section className="border-t border-[#E3A7AF]/60 pt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-start tabular-nums">
        <div className="lg:col-span-5 space-y-2.5">
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#8F6074]">
            Independent Valid GPS Journeys
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-[30px] font-semibold leading-none text-[#452637]">
              {independentJourneyCount}
            </span>
            <span className="font-mono text-[14px] text-[#8F6074]">
              / {minRequiredJourneys} minimum required
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFE0E3]">
            <div
              className="h-full rounded-full bg-[#B83F59] transition-all duration-300"
              style={{ width: `${coverageRatio}%` }}
            />
          </div>
          <div className="flex items-center gap-1.5 text-[12.5px]">
            {!sufficientCoverage || !observedSummary ? (
              <>
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                <span className="text-[#B45309]">
                  Compliance rates withheld below {minRequiredJourneys} independent journeys (Demo Drive excluded).
                </span>
              </>
            ) : (
              <span className="font-semibold text-[#0E7A56]">
                Coverage threshold satisfied — aggregated compliance published.
              </span>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 lg:border-l lg:border-[#E3A7AF]/55 lg:pl-7 space-y-2.5 text-[13.5px] leading-relaxed text-[#6E4458]">
          <p>{participatingSampleDisclosure}</p>
          <p className="flex items-start gap-2 text-[12.5px] text-[#452637]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B83F59]" />
            <span>
              <strong>Aggregated Patterns Only · Zero Automated Fines:</strong> Individual vehicles
              are never exposed and Analytics never activates device GPS.
            </span>
          </p>
        </div>
      </section>

      {/* 4. Secondary Records, Heatmap & Patrol Plans Shifted into Hanging Engineering Tabs */}
      <section
        aria-label="SpeedGuard detail sheets"
        className="border-t border-[#E3A7AF]/60 pt-5 flex flex-wrap items-center gap-3"
      >
        <HangingDetailTab
          title="All Checkpoint Records"
          meta={`${checkpoints.length} pairs`}
          active={detailPanel?.id === `speedguard-checkpoints-${corridor.id}`}
          onClick={openAllCheckpointsSheet}
        />
        <HangingDetailTab
          title="Compliance Heatmap & Windows"
          meta={`${activeHeatmapCells.length} windows`}
          tone="amber"
          active={detailPanel?.id === `speedguard-heatmap-${corridor.id}`}
          onClick={openHeatmapSheet}
        />
        <HangingDetailTab
          title="Patrol Resource Planning"
          meta="Plan A vs B"
          active={detailPanel?.id === `speedguard-patrol-${corridor.id}`}
          onClick={openPatrolSheet}
        />
      </section>
    </div>
  );
}
